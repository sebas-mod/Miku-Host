import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import type { Pool, PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import type { BackendConfig } from "./config";
import { inTransaction } from "./db";
import { writeAudit } from "./audit";
import { assertPasswordShape, hashOpaqueToken, hashPassword, issueOpaqueToken, signAccessToken, verifyAccessToken, verifyPassword } from "./security";
import { adjustmentSchema, grantSchema, isGrantWithinPolicy, loginSchema, maxGrantForRole, registerSchema, subAdminSchema, transactionListSchema } from "./validation";
import { registerHostBotRoutes } from "./host-bot";

const DUMMY_HASH = "$2b$12$QZ6S8JYJwSMQ5gCEttYOE.lq30yQz04yxr.mZmFsPxGUayJzW3aN6";
const permissionForRole: Record<string, string> = {
  GRANT_CREDITS: "credits.grant",
  VIEW_USERS: "users.view",
  SUSPEND_BOTS: "bots.suspend",
};

type Principal = {
  userId: string;
  sessionId: string;
  username: string;
  role: "OWNER" | "SUB_ADMIN" | "USER";
  mustChangePassword: boolean;
  permissions: Set<string>;
};

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
}

export class ApiError extends Error {
  constructor(public statusCode: number, message: string, public errorCode?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export type AppOptions = { pool: Pool; config: BackendConfig; logger?: boolean };

function randomId() { return randomUUID(); }
function genericLoginFailure() { return new ApiError(401, "Usuario o contraseña incorrectos", "INVALID_CREDENTIALS"); }
function auditContext(request: FastifyRequest) {
  return { requestId: request.id, ip: request.ip };
}
function tokenResponse(user: { id: string; role: string; must_change_password: boolean }, sessionId: string, refreshToken: string, jwtSecret: string) {
  return signAccessToken({ userId: user.id, sessionId, jwtSecret, mustChangePassword: user.must_change_password }).then((accessToken) => ({
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    expiresIn: 900,
    mustChangePassword: user.must_change_password,
    user: { id: user.id, role: user.role },
  }));
}

function rowNumber(value: unknown, fallback: number): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

async function createSession(
  client: PoolClient,
  input: { userId: string; deviceId: string; deviceName?: string; ip: string },
) {
  const sessionId = randomId();
  const familyId = randomId();
  const refreshToken = issueOpaqueToken();
  await client.query(
    `INSERT INTO refresh_tokens(id, user_id, token_hash, family_id, device_id, device_name, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '30 days')`,
    [sessionId, input.userId, hashOpaqueToken(refreshToken), familyId, input.deviceId, input.deviceName ?? null, input.ip],
  );
  return { sessionId, refreshToken };
}

export async function buildApp({ pool, config, logger = false }: AppOptions): Promise<FastifyInstance> {
  if (!config.JWT_SECRET || config.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters");
  const app = Fastify({
    logger,
    genReqId: () => randomId(),
    bodyLimit: 64 * 1024,
    trustProxy: config.TRUST_PROXY_HOPS > 0
      ? (_address, hop) => hop < config.TRUST_PROXY_HOPS
      : false,
  });
  app.decorateRequest("principal", null);
  const configuredOrigins = config.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean);
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: config.NODE_ENV === "development" ? true : configuredOrigins,
    credentials: false,
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
  });
  await app.register(rateLimit, { max: 600, timeWindow: "15 minutes" });

  app.setErrorHandler(async (error, request, reply) => {
    const candidate = error as typeof error & { code?: string; validation?: unknown };
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({ error: error.message, code: error.errorCode ?? "REQUEST_FAILED", requestId: request.id });
    }
    if (candidate.validation) {
      return reply.code(400).send({ error: "Datos de entrada inválidos", code: "VALIDATION_ERROR", requestId: request.id });
    }
    if (candidate.code === "23505") {
      return reply.code(409).send({ error: "El valor ya está en uso", code: "CONFLICT", requestId: request.id });
    }
    if (candidate.code === "23514" || candidate.code === "P0001") {
      return reply.code(400).send({ error: "La operación no cumple las reglas de la cuenta", code: "POLICY_REJECTED", requestId: request.id });
    }
    request.log.error({ requestId: request.id, code: candidate.code }, "Unhandled API error");
    return reply.code(500).send({ error: "Error interno", code: "INTERNAL_ERROR", requestId: request.id });
  });

  const requireAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const raw = request.headers.authorization;
    const match = raw?.match(/^Bearer\s+(.+)$/i);
    if (!match) return reply.code(401).send({ error: "Autenticación requerida", code: "UNAUTHENTICATED" });
    let claims: Awaited<ReturnType<typeof verifyAccessToken>>;
    try {
      claims = await verifyAccessToken(match[1], config.JWT_SECRET!);
    } catch {
      return reply.code(401).send({ error: "Sesión inválida o vencida", code: "INVALID_SESSION" });
    }
    const result = await pool.query<{
      id: string; username: string; role: "OWNER" | "SUB_ADMIN" | "USER"; must_change_password: boolean;
    }>(
      `SELECT u.id, u.username, u.role, u.must_change_password
       FROM users u JOIN refresh_tokens s ON s.user_id = u.id
       WHERE u.id = $1 AND s.id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()
         AND u.status = 'ACTIVE' AND u.deleted_at IS NULL`,
      [claims.userId, claims.sessionId],
    );
    const user = result.rows[0];
    if (!user) return reply.code(401).send({ error: "Sesión revocada o cuenta inactiva", code: "INVALID_SESSION" });

    const permissionRows = user.role === "SUB_ADMIN"
      ? await pool.query<{ permission: string }>("SELECT permission FROM user_permissions WHERE user_id = $1", [user.id])
      : { rows: [] as { permission: string }[] };
    const permissions = new Set(permissionRows.rows.map((row) => permissionForRole[row.permission] ?? row.permission));
    if (user.role === "OWNER") {
      permissions.add("credits.grant");
      permissions.add("credits.adjust");
      permissions.add("users.view");
      permissions.add("roles.manage");
      permissions.add("audit.view");
      permissions.add("nodes.manage");
      permissions.add("host.manage");
      permissions.add("bots.suspend");
    }
    request.principal = {
      userId: user.id,
      sessionId: claims.sessionId,
      username: user.username,
      role: user.role,
      mustChangePassword: user.must_change_password,
      permissions,
    };
    if (user.must_change_password && !["/auth/change-password", "/auth/logout"].includes(request.url.split("?")[0])) {
      return reply.code(403).send({ error: "Debes cambiar tu contraseña antes de continuar", code: "PASSWORD_CHANGE_REQUIRED" });
    }
  };

  const requirePermission = (permission: string) => async (request: FastifyRequest, reply: FastifyReply) => {
    await requireAuth(request, reply);
    if (reply.sent) return;
    if (!request.principal?.permissions.has(permission)) {
      await writeAudit(pool, {
        ...auditContext(request), actorId: request.principal?.userId, actorRole: request.principal?.role,
        action: permission, result: "DENIED", targetType: "route", targetId: request.routeOptions?.url ?? request.url.split(/[?#]/, 1)[0],
      }).catch(() => undefined);
      return reply.code(403).send({ error: "No tienes permiso para esta acción", code: "FORBIDDEN" });
    }
  };

  registerHostBotRoutes(app, { pool, ownerGuard: requirePermission("host.manage") });

  // VPS node control plane. Tokens are always returned once and only their SHA-256 hashes are persisted.
  app.post<{ Body: unknown }>("/admin/nodes/enrollments", {
    preHandler: requirePermission("nodes.manage"),
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const body = request.body;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1
      || typeof (body as { name?: unknown }).name !== "string"
      || !(body as { name: string }).name.trim() || (body as { name: string }).name.length > 80) {
      throw new ApiError(400, "Se requiere únicamente {name} (1–80 caracteres)", "VALIDATION_ERROR");
    }
    const name = (body as { name: string }).name.trim();
    const token = issueOpaqueToken();
    const id = randomId();
    const expiry = await inTransaction(pool, async (client) => {
      await client.query("INSERT INTO node_enrollments(id, name, token_hash, expires_at, created_by) VALUES ($1, $2, $3, now() + interval '10 minutes', $4)", [id, name, hashOpaqueToken(token), request.principal!.userId]);
      const exp = await client.query<{ expiresAt: Date }>("SELECT expires_at AS \"expiresAt\" FROM node_enrollments WHERE id = $1", [id]);
      await writeAudit(client, { ...auditContext(request), actorId: request.principal!.userId, actorRole: "OWNER", action: "nodes.enrollment.create", targetType: "node_enrollment", targetId: id, metadata: { name } });
      return exp.rows[0].expiresAt;
    });
    reply.header("Cache-Control", "no-store").code(201);
    return { enrollmentId: id, enrollmentToken: token, expiresAt: expiry };
  });

  app.get("/admin/nodes", { preHandler: requirePermission("nodes.manage") }, async () => {
    const result = await pool.query(`SELECT id, name, agent_version AS "agentVersion", last_heartbeat_at AS "lastHeartbeatAt",
      cpu_percent::double precision AS "cpuPercent", memory_used_mb AS "memoryUsedMb", memory_total_mb AS "memoryTotalMb",
      created_at AS "createdAt", revoked_at AS "revokedAt",
      CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED' WHEN last_heartbeat_at IS NULL THEN 'PENDING'
           WHEN last_heartbeat_at > now() - interval '90 seconds' THEN 'CONNECTED' ELSE 'DISCONNECTED' END AS status
      FROM nodes ORDER BY created_at DESC, id`);
    return { nodes: result.rows };
  });

  app.post<{ Params: { nodeId: string } }>("/admin/nodes/:nodeId/revoke", { preHandler: requirePermission("nodes.manage") }, async (request) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.nodeId)) throw new ApiError(400, "Identificador de nodo inválido", "VALIDATION_ERROR");
    const actor = request.principal!;
    await inTransaction(pool, async (client) => {
      const result = await client.query("UPDATE nodes SET revoked_at = COALESCE(revoked_at, now()), updated_at = now() WHERE id = $1 RETURNING id", [request.params.nodeId]);
      if (!result.rowCount) throw new ApiError(404, "Nodo no encontrado", "NODE_NOT_FOUND");
      await client.query("UPDATE node_credentials SET revoked_at = COALESCE(revoked_at, now()) WHERE node_id = $1 AND revoked_at IS NULL", [request.params.nodeId]);
      await writeAudit(client, { ...auditContext(request), actorId: actor.userId, actorRole: "OWNER", action: "nodes.revoke", targetType: "node", targetId: request.params.nodeId });
    });
    return { ok: true };
  });

  app.post<{ Body: unknown }>("/nodes/enroll", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const b = request.body as { enrollmentToken?: unknown; agentVersion?: unknown } | null;
    if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).length !== 2 || typeof b.enrollmentToken !== "string" || b.enrollmentToken.length < 32 || b.enrollmentToken.length > 128 || typeof b.agentVersion !== "string" || !b.agentVersion.trim() || b.agentVersion.length > 64) throw new ApiError(400, "Datos de enrolamiento inválidos", "VALIDATION_ERROR");
    const nodeToken = issueOpaqueToken();
    const outcome = await inTransaction(pool, async (client) => {
      const enrollment = await client.query<{ id: string; name: string; createdBy: string }>("SELECT id, name, created_by AS \"createdBy\" FROM node_enrollments WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > now() FOR UPDATE", [hashOpaqueToken(b.enrollmentToken as string)]);
      if (!enrollment.rows[0]) {
        await writeAudit(client, { ...auditContext(request), action: "nodes.enroll.denied", result: "DENIED", targetType: "node_enrollment", metadata: { reason: "INVALID_OR_EXPIRED" } });
        return { nodeId: null };
      }
      await client.query("UPDATE node_enrollments SET consumed_at = now() WHERE id = $1", [enrollment.rows[0].id]);
      const node = await client.query<{ id: string }>("INSERT INTO nodes(name, agent_version) VALUES ($1, $2) RETURNING id", [enrollment.rows[0].name, (b.agentVersion as string).trim()]);
      await client.query("INSERT INTO node_credentials(node_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '365 days')", [node.rows[0].id, hashOpaqueToken(nodeToken)]);
      await writeAudit(client, { ...auditContext(request), actorId: enrollment.rows[0].createdBy, actorRole: "OWNER", action: "nodes.enroll", targetType: "node", targetId: node.rows[0].id, metadata: { agentVersion: (b.agentVersion as string).trim() } });
      return { nodeId: node.rows[0].id };
    });
    if (!outcome.nodeId) throw new ApiError(401, "Token de enrolamiento inválido o vencido", "INVALID_ENROLLMENT_TOKEN");
    reply.header("Cache-Control", "no-store").code(201);
    return { nodeId: outcome.nodeId, nodeToken };
  });

  app.post<{ Body: unknown }>("/nodes/heartbeat", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request, reply) => {
    const m = request.headers.authorization?.match(/^Bearer\s+(.+)$/i);
    if (!m || m[1].length < 32 || m[1].length > 128) {
      await writeAudit(pool, { ...auditContext(request), action: "nodes.heartbeat.denied", result: "DENIED", targetType: "node_credential", metadata: { reason: "INVALID_FORMAT" } }).catch(() => undefined);
      throw new ApiError(401, "Credencial de nodo inválida", "INVALID_NODE_TOKEN");
    }
    const b = request.body as { agentVersion?: unknown; cpuPercent?: unknown; memoryUsedMb?: unknown; memoryTotalMb?: unknown } | null;
    const validInt = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 2_147_483_647;
    if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some(k => !["agentVersion", "cpuPercent", "memoryUsedMb", "memoryTotalMb"].includes(k))
      || typeof b.agentVersion !== "string" || !b.agentVersion.trim() || b.agentVersion.length > 64
      || (b.cpuPercent !== undefined && (typeof b.cpuPercent !== "number" || !Number.isFinite(b.cpuPercent) || b.cpuPercent < 0 || b.cpuPercent > 100))
      || (b.memoryUsedMb !== undefined && !validInt(b.memoryUsedMb)) || (b.memoryTotalMb !== undefined && !validInt(b.memoryTotalMb))
      || ((b.memoryUsedMb !== undefined) !== (b.memoryTotalMb !== undefined))
      || (b.memoryUsedMb !== undefined && (b.memoryUsedMb as number) > (b.memoryTotalMb as number))) throw new ApiError(400, "Métricas de heartbeat inválidas", "VALIDATION_ERROR");
    const result = await pool.query(`UPDATE node_credentials c SET last_used_at = now() FROM nodes n
      WHERE c.node_id = n.id AND c.token_hash = $1 AND c.revoked_at IS NULL AND c.expires_at > now() AND n.revoked_at IS NULL RETURNING n.id`, [hashOpaqueToken(m[1])]);
    if (!result.rows[0]) {
      await writeAudit(pool, { ...auditContext(request), action: "nodes.heartbeat.denied", result: "DENIED", targetType: "node_credential", metadata: { reason: "INVALID_OR_REVOKED" } }).catch(() => undefined);
      throw new ApiError(401, "Credencial de nodo inválida o revocada", "INVALID_NODE_TOKEN");
    }
    await pool.query(`UPDATE nodes SET agent_version = $1, cpu_percent = $2, memory_used_mb = $3, memory_total_mb = $4, last_heartbeat_at = now(), updated_at = now() WHERE id = $5 AND revoked_at IS NULL`, [b.agentVersion, b.cpuPercent ?? null, b.memoryUsedMb ?? null, b.memoryTotalMb ?? null, result.rows[0].id]);
    return reply.send({ ok: true });
  });

  app.get("/health", async (_request, reply) => {
    try {
      await pool.query("SELECT 1");
      return { ok: true, service: "miku-host-api", database: "connected", timestamp: new Date().toISOString() };
    } catch {
      return reply.code(503).send({ ok: false, service: "miku-host-api", database: "unavailable" });
    }
  });

  app.post<{ Body: unknown }>("/auth/register", {
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Datos de registro inválidos", "VALIDATION_ERROR");
    try { assertPasswordShape(parsed.data.password); } catch { throw new ApiError(400, "La contraseña debe tener al menos 12 caracteres y máximo 72 bytes", "WEAK_PASSWORD"); }
    const passwordHash = await hashPassword(parsed.data.password);
    const user = await inTransaction(pool, async (client) => {
      const inserted = await client.query<{ id: string; role: "USER"; must_change_password: false }>(
        `INSERT INTO users(username, display_name, email, password_hash)
         VALUES ($1, $2, $3, $4) RETURNING id, role, must_change_password`,
        [parsed.data.username, parsed.data.displayName, parsed.data.email ?? null, passwordHash],
      );
      await client.query("INSERT INTO accounts(account_type, user_id) VALUES ('USER', $1)", [inserted.rows[0].id]);
      await writeAudit(client, { ...auditContext(request), actorId: inserted.rows[0].id, actorRole: "USER", action: "auth.register", targetType: "user", targetId: inserted.rows[0].id });
      return inserted.rows[0];
    });
    const session = await inTransaction(pool, (client) => createSession(client, {
      userId: user.id, deviceId: String((request.body as Record<string, unknown>).deviceId ?? "unassigned").slice(0, 120),
      deviceName: String((request.body as Record<string, unknown>).deviceName ?? "").slice(0, 120), ip: request.ip,
    }));
    reply.header("Cache-Control", "no-store").code(201);
    return tokenResponse(user, session.sessionId, session.refreshToken, config.JWT_SECRET!);
  });

  app.post<{ Body: unknown }>("/auth/login", {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "15 minutes",
        keyGenerator: (request) => {
          const login = (request.body as { username?: unknown } | null)?.username;
          const identity = typeof login === "string" ? login.trim().toLowerCase().slice(0, 32) : "invalid";
          return `${request.ip}:${identity}`;
        },
      },
    },
  }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success || Buffer.byteLength(parsed.data.password, "utf8") > 72) throw genericLoginFailure();
    const username = parsed.data.username.toLowerCase();
    const password = parsed.data.password;
    const deviceId = parsed.data.deviceId ?? "unassigned";
    const deviceName = parsed.data.deviceName;

    const found = await pool.query<{
      id: string; username: string; role: "OWNER" | "SUB_ADMIN" | "USER"; password_hash: string;
      status: string; must_change_password: boolean; locked_until: Date | null;
    }>("SELECT id, username, role, password_hash, status, must_change_password, locked_until FROM users WHERE username = $1 AND deleted_at IS NULL", [username]);
    const user = found.rows[0];
    const matches = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !matches || user.status !== "ACTIVE" || (user.locked_until && user.locked_until > new Date())) {
      await inTransaction(pool, async (client) => {
        await client.query("INSERT INTO login_attempts(identifier, ip, success) VALUES ($1, $2, false)", [username, request.ip]);
        if (user && user.status === "ACTIVE") {
          const locked = await client.query<{ locked_until: Date | null }>(
            "SELECT locked_until FROM users WHERE id = $1 FOR UPDATE", [user.id],
          );
          if (locked.rows[0]?.locked_until && locked.rows[0].locked_until > new Date()) {
            await writeAudit(client, { ...auditContext(request), actorId: user.id, actorRole: user.role, action: "auth.login.fail", result: "DENIED", targetType: "username", targetId: username });
            return;
          }
          const recentFailures = await client.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM login_attempts WHERE identifier = $1 AND success = false AND created_at > now() - interval '15 minutes'",
            [username],
          );
          const failureCount = Number(recentFailures.rows[0]?.count ?? 0);
          await client.query(
            `UPDATE users SET failed_login_count = LEAST($2, 32767),
             locked_until = CASE WHEN $2 >= 5 THEN now() + interval '15 minutes' ELSE NULL END
             WHERE id = $1`, [user.id, failureCount],
          );
        }
        await writeAudit(client, { ...auditContext(request), actorId: user?.id ?? null, actorRole: user?.role ?? null, action: "auth.login.fail", result: "DENIED", targetType: "username", targetId: username });
      });
      throw genericLoginFailure();
    }

    const session = await inTransaction(pool, async (client) => {
      await client.query("UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now(), updated_at = now() WHERE id = $1", [user.id]);
      await client.query("INSERT INTO login_attempts(identifier, ip, success) VALUES ($1, $2, true)", [username, request.ip]);
      const created = await createSession(client, { userId: user.id, deviceId, deviceName, ip: request.ip });
      await writeAudit(client, { ...auditContext(request), actorId: user.id, actorRole: user.role, action: "auth.login", targetType: "session", targetId: created.sessionId });
      return created;
    });
    reply.header("Cache-Control", "no-store");
    return tokenResponse(user, session.sessionId, session.refreshToken, config.JWT_SECRET!);
  });

  app.post<{ Body: { refreshToken?: string } }>("/auth/refresh", {
    config: { rateLimit: { max: 20, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const token = request.body?.refreshToken;
    if (typeof token !== "string" || token.length < 40 || token.length > 128) throw new ApiError(401, "Sesión inválida", "INVALID_REFRESH_TOKEN");
    const outcome = await inTransaction(pool, async (client) => {
      const result = await client.query<{
        id: string; user_id: string; family_id: string; device_id: string; device_name: string | null;
        expires_at: Date; revoked_at: Date | null; role: "OWNER" | "SUB_ADMIN" | "USER"; must_change_password: boolean;
        status: string; deleted_at: Date | null;
      }>(
        `SELECT s.id, s.user_id, s.family_id, s.device_id, s.device_name, s.expires_at, s.revoked_at,
                u.role, u.must_change_password, u.status, u.deleted_at
         FROM refresh_tokens s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 FOR UPDATE OF s`, [hashOpaqueToken(token)],
      );
      const current = result.rows[0];
      if (!current) return { error: true as const };
      if (current.revoked_at) {
        await client.query("UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1", [current.family_id]);
        await writeAudit(client, { ...auditContext(request), actorId: current.user_id, actorRole: current.role, action: "auth.refresh.reuse", result: "DENIED", targetType: "session_family", targetId: current.family_id });
        return { error: true as const, reuse: true as const };
      }
      if (current.expires_at <= new Date()) {
        await client.query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1", [current.id]);
        await writeAudit(client, { ...auditContext(request), actorId: current.user_id, actorRole: current.role, action: "auth.refresh.expired", result: "DENIED", targetType: "session", targetId: current.id });
        return { error: true as const };
      }
      if (current.status !== "ACTIVE" || current.deleted_at) {
        await client.query("UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL", [current.family_id]);
        await writeAudit(client, { ...auditContext(request), actorId: current.user_id, actorRole: current.role, action: "auth.refresh.inactive_account", result: "DENIED", targetType: "session_family", targetId: current.family_id });
        return { error: true as const };
      }
      const nextId = randomId();
      const nextToken = issueOpaqueToken();
      await client.query("UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2, last_used_at = now() WHERE id = $1", [current.id, nextId]);
      await client.query(
        `INSERT INTO refresh_tokens(id, user_id, token_hash, family_id, device_id, device_name, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '30 days')`,
        [nextId, current.user_id, hashOpaqueToken(nextToken), current.family_id, current.device_id, current.device_name, request.ip],
      );
      return { error: false as const, user: { id: current.user_id, role: current.role, must_change_password: current.must_change_password }, sessionId: nextId, refreshToken: nextToken };
    });
    if (outcome.error) throw new ApiError(401, "Sesión inválida o reutilizada", "INVALID_REFRESH_TOKEN");
    reply.header("Cache-Control", "no-store");
    return tokenResponse(outcome.user, outcome.sessionId, outcome.refreshToken, config.JWT_SECRET!);
  });

  app.post("/auth/logout", { preHandler: requireAuth }, async (request, reply) => {
    const principal = request.principal!;
    await pool.query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [principal.sessionId]);
    await writeAudit(pool, { ...auditContext(request), actorId: principal.userId, actorRole: principal.role, action: "auth.logout", targetType: "session", targetId: principal.sessionId });
    return reply.code(204).send();
  });

  app.post<{ Body: { currentPassword?: string; newPassword?: string } }>("/auth/change-password", {
    preHandler: requireAuth,
  }, async (request, reply) => {
    const principal = request.principal!;
    const currentPassword = request.body?.currentPassword;
    const newPassword = request.body?.newPassword;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") throw new ApiError(400, "Faltan contraseñas", "VALIDATION_ERROR");
    try { assertPasswordShape(newPassword); } catch { throw new ApiError(400, "La nueva contraseña debe tener al menos 12 caracteres y máximo 72 bytes", "WEAK_PASSWORD"); }
    const row = await pool.query<{ password_hash: string; role: "OWNER" | "SUB_ADMIN" | "USER" }>("SELECT password_hash, role FROM users WHERE id = $1", [principal.userId]);
    if (!row.rows[0] || !(await verifyPassword(currentPassword, row.rows[0].password_hash))) throw new ApiError(400, "La contraseña actual no coincide", "CURRENT_PASSWORD_INVALID");
    const updatedHash = await hashPassword(newPassword);
    await inTransaction(pool, async (client) => {
      await client.query("UPDATE users SET password_hash = $1, must_change_password = false, updated_at = now() WHERE id = $2", [updatedHash, principal.userId]);
      await client.query("UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL", [principal.userId, principal.sessionId]);
      await writeAudit(client, { ...auditContext(request), actorId: principal.userId, actorRole: row.rows[0].role, action: "auth.password.change", targetType: "user", targetId: principal.userId });
    });
    const accessToken = await signAccessToken({ userId: principal.userId, sessionId: principal.sessionId, jwtSecret: config.JWT_SECRET!, mustChangePassword: false });
    reply.header("Cache-Control", "no-store");
    return { accessToken, tokenType: "Bearer", expiresIn: 900 };
  });

  app.get("/me", { preHandler: requireAuth }, async (request) => {
    const principal = request.principal!;
    const result = await pool.query(
      `SELECT u.id, u.username, u.display_name AS "displayName", u.email, u.role, u.status,
              u.must_change_password AS "mustChangePassword", u.created_at AS "createdAt",
              a.balance AS "balanceMk"
       FROM users u LEFT JOIN accounts a ON a.user_id = u.id
       WHERE u.id = $1 AND u.deleted_at IS NULL`, [principal.userId],
    );
    return result.rows[0];
  });

  app.get("/admin/overview", { preHandler: requirePermission("audit.view") }, async (request) => {
    if (request.principal!.role !== "OWNER") throw new ApiError(403, "Solo el owner puede consultar el resumen global", "FORBIDDEN");
    const result = await pool.query<{
      userCount: string; subAdminCount: string; creditsGrantedTodayMk: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM users WHERE deleted_at IS NULL) AS "userCount",
         (SELECT count(*)::text FROM users WHERE role = 'SUB_ADMIN' AND deleted_at IS NULL) AS "subAdminCount",
         COALESCE((
           SELECT sum(e.amount)::text
           FROM ledger_entries e
           JOIN ledger_txns t ON t.id = e.txn_id
           JOIN accounts a ON a.id = e.account_id
           WHERE a.account_type = 'USER' AND e.amount > 0 AND t.kind = 'ADMIN_GRANT'
             AND t.created_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
         ), '0') AS "creditsGrantedTodayMk"`,
    );
    const row = result.rows[0];
    return {
      userCount: Number(row?.userCount ?? 0),
      subAdminCount: Number(row?.subAdminCount ?? 0),
      creditsGrantedTodayMk: Number(row?.creditsGrantedTodayMk ?? 0),
    };
  });

  app.get("/admin/sub-admins", { preHandler: requirePermission("roles.manage") }, async (request) => {
    if (request.principal!.role !== "OWNER") throw new ApiError(403, "Solo el owner puede consultar el equipo administrativo", "FORBIDDEN");
    const result = await pool.query(
      `SELECT u.id, u.username, u.display_name AS "displayName", u.daily_grant_cap AS "dailyGrantCap",
              u.created_at AS "createdAt",
              COALESCE(array_agg(p.permission) FILTER (WHERE p.permission IS NOT NULL), ARRAY[]::text[]) AS permissions
       FROM users u
       LEFT JOIN user_permissions p ON p.user_id = u.id
       WHERE u.role = 'SUB_ADMIN' AND u.deleted_at IS NULL
       GROUP BY u.id
       ORDER BY u.created_at DESC, u.id`,
    );
    return { admins: result.rows };
  });

  app.get("/admin/users", { preHandler: requirePermission("users.view") }, async (request) => {
    const query = request.query as { limit?: string; cursor?: string };
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100);
    const result = await pool.query(
      `SELECT u.id, u.username, u.display_name AS "displayName", u.role, u.status, u.created_at AS "createdAt",
              a.balance AS "balanceMk"
       FROM users u LEFT JOIN accounts a ON a.user_id = u.id
       WHERE u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT $1`, [limit],
    );
    return { users: result.rows };
  });

  app.post<{ Body: unknown }>("/admin/sub-admins", { preHandler: requirePermission("roles.manage") }, async (request) => {
    const parsed = subAdminSchema.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Datos de sub-admin inválidos", "VALIDATION_ERROR");
    const actor = request.principal!;
    return inTransaction(pool, async (client) => {
      const owner = await client.query("SELECT role FROM users WHERE id = $1 FOR UPDATE", [actor.userId]);
      if (owner.rows[0]?.role !== "OWNER") throw new ApiError(403, "Solo el owner puede asignar sub-admins", "FORBIDDEN");
      const target = await client.query<{ id: string; role: string }>("SELECT id, role FROM users WHERE username = $1 AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE", [parsed.data.username]);
      if (!target.rows[0] || target.rows[0].role === "OWNER") throw new ApiError(404, "Usuario no disponible", "USER_NOT_FOUND");
      const targetId = target.rows[0].id;
      await client.query("UPDATE users SET role = 'SUB_ADMIN', daily_grant_cap = $1, updated_at = now() WHERE id = $2", [parsed.data.dailyGrantCap, targetId]);
      await client.query("DELETE FROM user_permissions WHERE user_id = $1", [targetId]);
      for (const permission of new Set(parsed.data.permissions)) {
        await client.query("INSERT INTO user_permissions(user_id, permission, granted_by) VALUES ($1, $2, $3)", [targetId, permission, actor.userId]);
      }
      await writeAudit(client, { ...auditContext(request), actorId: actor.userId, actorRole: actor.role, action: "roles.assign_sub_admin", targetType: "user", targetId, metadata: { permissions: [...new Set(parsed.data.permissions)], dailyGrantCap: parsed.data.dailyGrantCap } });
      return { ok: true, userId: targetId, permissions: [...new Set(parsed.data.permissions)], dailyGrantCap: parsed.data.dailyGrantCap };
    });
  });

  app.delete<{ Params: { userId: string } }>("/admin/sub-admins/:userId", { preHandler: requirePermission("roles.manage") }, async (request) => {
    const actor = request.principal!;
    return inTransaction(pool, async (client) => {
      const owner = await client.query("SELECT role FROM users WHERE id = $1 FOR UPDATE", [actor.userId]);
      if (owner.rows[0]?.role !== "OWNER") throw new ApiError(403, "Solo el owner puede quitar sub-admins", "FORBIDDEN");
      const target = await client.query<{ id: string }>("UPDATE users SET role = 'USER', daily_grant_cap = NULL, updated_at = now() WHERE id = $1 AND role = 'SUB_ADMIN' RETURNING id", [request.params.userId]);
      if (!target.rows[0]) throw new ApiError(404, "Sub-admin no encontrado", "USER_NOT_FOUND");
      await client.query("DELETE FROM user_permissions WHERE user_id = $1", [request.params.userId]);
      await writeAudit(client, { ...auditContext(request), actorId: actor.userId, actorRole: actor.role, action: "roles.remove_sub_admin", targetType: "user", targetId: request.params.userId });
      return { ok: true };
    });
  });

  app.post<{ Body: unknown }>("/admin/credits/grant", { preHandler: requirePermission("credits.grant") }, async (request) => {
    const parsed = grantSchema.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Datos de crédito inválidos", "VALIDATION_ERROR");
    const actor = request.principal!;
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 200) {
      throw new ApiError(400, "Idempotency-Key debe tener entre 16 y 200 caracteres", "IDEMPOTENCY_KEY_INVALID");
    }
    const key = idempotencyKey;
    try {
      return await inTransaction(pool, async (client) => {
        const currentActor = await client.query<{ role: "OWNER" | "SUB_ADMIN" | "USER"; daily_grant_cap: number | null }>("SELECT role, daily_grant_cap FROM users WHERE id = $1 AND status = 'ACTIVE' FOR UPDATE", [actor.userId]);
        const actorRow = currentActor.rows[0];
        if (!actorRow || (actorRow.role !== "OWNER" && actorRow.role !== "SUB_ADMIN")) throw new ApiError(403, "No autorizado", "FORBIDDEN");
        if (actorRow.role === "SUB_ADMIN") {
          const p = await client.query("SELECT 1 FROM user_permissions WHERE user_id = $1 AND permission = 'GRANT_CREDITS'", [actor.userId]);
          if (!p.rowCount) throw new ApiError(403, "No autorizado", "FORBIDDEN");
        }
        const configuredMax = await client.query<{ value: unknown }>("SELECT value FROM platform_settings WHERE key = $1", [actorRow.role === "OWNER" ? "max_grant_per_txn_owner" : "max_grant_per_txn_subadmin"]);
        const maxAmount = Math.min(maxGrantForRole(actorRow.role), rowNumber(configuredMax.rows[0]?.value, maxGrantForRole(actorRow.role)));
        if (parsed.data.amount > maxAmount) throw new ApiError(400, `El máximo por envío es ${maxAmount} MK`, "GRANT_LIMIT_EXCEEDED");

        if (key) {
          const existing = await client.query<{ id: string; created_by: string; metadata: Record<string, unknown> }>(
            "SELECT id, created_by, metadata FROM ledger_txns WHERE idempotency_key = $1 AND created_by = $2", [key, actor.userId],
          );
          if (existing.rows[0]) {
            const data = existing.rows[0].metadata ?? {};
            const requestedRecipient = await client.query<{ id: string }>("SELECT id FROM users WHERE username = $1", [parsed.data.username]);
            const sameOperation = existing.rows[0].created_by === actor.userId
              && requestedRecipient.rows[0]?.id === data.recipientUserId
              && parsed.data.amount === data.amount;
            if (!sameOperation) throw new ApiError(409, "La clave de idempotencia ya se usó para otra operación", "IDEMPOTENCY_CONFLICT");
            const balance = await client.query<{ balance: string }>("SELECT balance FROM accounts WHERE user_id = $1", [data.recipientUserId]);
            return { ok: true, duplicate: true, transactionId: existing.rows[0].id, amountMk: parsed.data.amount, balanceMk: Number(balance.rows[0]?.balance ?? 0) };
          }
        }
        const target = await client.query<{ id: string; role: string }>("SELECT id, role FROM users WHERE username = $1 AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE", [parsed.data.username]);
        if (!target.rows[0]) throw new ApiError(404, "Usuario destino no encontrado", "USER_NOT_FOUND");
        if (actorRow.role === "SUB_ADMIN" && target.rows[0].id === actor.userId) {
          throw new ApiError(400, "Un sub-admin no puede enviarse créditos a sí mismo", "SELF_GRANT_FORBIDDEN");
        }
        if (actorRow.role === "SUB_ADMIN") {
          const grantToday = await client.query<{ total_granted: string }>("SELECT total_granted FROM admin_grant_daily WHERE actor_id = $1 AND day = (now() AT TIME ZONE 'UTC')::date FOR UPDATE", [actor.userId]);
          const alreadyGranted = Number(grantToday.rows[0]?.total_granted ?? 0);
          if (!isGrantWithinPolicy({ role: actorRow.role, amount: parsed.data.amount, grantedToday: alreadyGranted, dailyCap: actorRow.daily_grant_cap })) {
            throw new ApiError(400, "El envío supera el tope diario del sub-admin", "DAILY_CAP_EXCEEDED");
          }
        }
        const targetAccount = await client.query<{ id: string }>("SELECT id FROM accounts WHERE user_id = $1", [target.rows[0].id]);
        const mintAccount = await client.query<{ id: string }>("SELECT id FROM accounts WHERE account_type = 'SYSTEM_MINT'");
        if (!targetAccount.rows[0] || !mintAccount.rows[0]) throw new ApiError(500, "Faltan cuentas contables del sistema", "LEDGER_NOT_READY");
        const txn = await client.query<{ id: string }>(
          `INSERT INTO ledger_txns(kind, created_by, reason, metadata, idempotency_key, request_id)
           VALUES ('ADMIN_GRANT', $1, $2, $3::jsonb, $4, $5) RETURNING id`,
          [actor.userId, parsed.data.reason ?? null, JSON.stringify({ actorUserId: actor.userId, recipientUserId: target.rows[0].id, amount: parsed.data.amount }), key, request.id],
        );
        await client.query("INSERT INTO ledger_entries(txn_id, account_id, amount) VALUES ($1, $2, $3), ($1, $4, $5)",
          [txn.rows[0].id, mintAccount.rows[0].id, -parsed.data.amount, targetAccount.rows[0].id, parsed.data.amount]);
        if (actorRow.role === "SUB_ADMIN") {
          await client.query(
            `INSERT INTO admin_grant_daily(actor_id, day, total_granted)
             VALUES ($1, (now() AT TIME ZONE 'UTC')::date, $2)
             ON CONFLICT (actor_id, day) DO UPDATE
             SET total_granted = admin_grant_daily.total_granted + EXCLUDED.total_granted, updated_at = now()`,
            [actor.userId, parsed.data.amount],
          );
        }
        await writeAudit(client, { ...auditContext(request), actorId: actor.userId, actorRole: actorRow.role, action: "credits.grant", targetType: "user", targetId: target.rows[0].id, metadata: { amount: parsed.data.amount, reason: parsed.data.reason ?? null, transactionId: txn.rows[0].id } });
        const balance = await client.query<{ balance: string }>("SELECT balance FROM accounts WHERE id = $1", [targetAccount.rows[0].id]);
        return { ok: true, transactionId: txn.rows[0].id, username: parsed.data.username, amountMk: parsed.data.amount, balanceMk: Number(balance.rows[0].balance) };
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505" && key) {
        const existing = await pool.query<{ id: string; created_by: string; metadata: Record<string, unknown> }>(
          "SELECT id, created_by, metadata FROM ledger_txns WHERE idempotency_key = $1 AND created_by = $2", [key, actor.userId],
        );
        const data = existing.rows[0]?.metadata ?? {};
        const requestedRecipient = await pool.query<{ id: string }>("SELECT id FROM users WHERE username = $1", [parsed.data.username]);
        if (existing.rows[0] && existing.rows[0].created_by === actor.userId
          && requestedRecipient.rows[0]?.id === data.recipientUserId && parsed.data.amount === data.amount) {
          const balance = await pool.query<{ balance: string }>("SELECT balance FROM accounts WHERE user_id = $1", [data.recipientUserId]);
          return { ok: true, duplicate: true, transactionId: existing.rows[0].id, amountMk: parsed.data.amount, balanceMk: Number(balance.rows[0]?.balance ?? 0) };
        }
        if (existing.rows[0]) throw new ApiError(409, "La clave de idempotencia ya se usó para otra operación", "IDEMPOTENCY_CONFLICT");
      }
      throw error;
    }
  });

  app.get("/credits/balance", { preHandler: requireAuth }, async (request) => {
    const result = await pool.query<{ balance: string }>("SELECT balance FROM accounts WHERE user_id = $1", [request.principal!.userId]);
    return { balanceMk: Number(result.rows[0]?.balance ?? 0) };
  });

  app.get("/credits/ledger", { preHandler: requireAuth }, async (request) => {
    const query = request.query as { limit?: string };
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100);
    const result = await pool.query(
      `SELECT t.id AS "transactionId", t.kind, e.amount, t.reason, t.created_at AS "createdAt"
       FROM accounts a JOIN ledger_entries e ON e.account_id = a.id JOIN ledger_txns t ON t.id = e.txn_id
       WHERE a.user_id = $1 ORDER BY e.created_at DESC LIMIT $2`, [request.principal!.userId, limit],
    );
    return { entries: result.rows };
  });

  app.get("/credits/transactions", { preHandler: requireAuth }, async (request) => {
    const parsed = transactionListSchema.safeParse(request.query);
    if (!parsed.success) throw new ApiError(400, "Filtros de transacción inválidos", "VALIDATION_ERROR");
    const result = await pool.query(
      `SELECT t.id AS "transactionId", t.kind, e.amount AS "amountMk", t.reason,
              t.created_at AS "createdAt", t.created_by AS "createdBy",
              actor.username AS "actorUsername"
       FROM accounts a
       JOIN ledger_entries e ON e.account_id = a.id
       JOIN ledger_txns t ON t.id = e.txn_id
       LEFT JOIN users actor ON actor.id = t.created_by
       WHERE a.user_id = $1
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT $2 OFFSET $3`,
      [request.principal!.userId, parsed.data.limit, parsed.data.offset],
    );
    return { transactions: result.rows, limit: parsed.data.limit, offset: parsed.data.offset };
  });

  app.get<{ Params: { transactionId: string } }>("/credits/transactions/:transactionId", { preHandler: requireAuth }, async (request) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.transactionId)) {
      throw new ApiError(400, "Identificador de transacción inválido", "VALIDATION_ERROR");
    }
    const result = await pool.query(
      `SELECT t.id AS "transactionId", t.kind, e.amount AS "amountMk", t.reason,
              t.created_at AS "createdAt", t.created_by AS "createdBy",
              actor.username AS "actorUsername"
       FROM accounts a
       JOIN ledger_entries e ON e.account_id = a.id
       JOIN ledger_txns t ON t.id = e.txn_id
       LEFT JOIN users actor ON actor.id = t.created_by
       WHERE a.user_id = $1 AND t.id = $2`,
      [request.principal!.userId, request.params.transactionId],
    );
    if (!result.rowCount) throw new ApiError(404, "Transacción no encontrada", "TRANSACTION_NOT_FOUND");
    return result.rows[0];
  });

  app.get("/admin/credits/transactions", { preHandler: requirePermission("audit.view") }, async (request) => {
    const parsed = transactionListSchema.safeParse(request.query);
    if (!parsed.success) throw new ApiError(400, "Filtros de transacción inválidos", "VALIDATION_ERROR");
    const values: unknown[] = [];
    const where: string[] = [];
    if (parsed.data.username) {
      values.push(parsed.data.username);
      where.push(`EXISTS (
        SELECT 1 FROM ledger_entries filter_entry
        JOIN accounts filter_account ON filter_account.id = filter_entry.account_id
        JOIN users filter_user ON filter_user.id = filter_account.user_id
        WHERE filter_entry.txn_id = t.id AND filter_user.username = $${values.length}
      )`);
    }
    if (parsed.data.kind) {
      values.push(parsed.data.kind);
      where.push(`t.kind = $${values.length}`);
    }
    values.push(parsed.data.limit, parsed.data.offset);
    const result = await pool.query(
      `SELECT t.id AS "transactionId", t.kind, t.reason, t.created_at AS "createdAt",
              t.created_by AS "createdBy", actor.username AS "actorUsername",
              count(e.id)::integer AS "entryCount",
              COALESCE(jsonb_agg(jsonb_build_object(
                'accountType', a.account_type,
                'username', account_user.username,
                'amountMk', e.amount
              ) ORDER BY e.id) FILTER (WHERE e.id IS NOT NULL), '[]'::jsonb) AS entries
       FROM ledger_txns t
       LEFT JOIN users actor ON actor.id = t.created_by
       LEFT JOIN ledger_entries e ON e.txn_id = t.id
       LEFT JOIN accounts a ON a.id = e.account_id
       LEFT JOIN users account_user ON account_user.id = a.user_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       GROUP BY t.id, actor.username
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return { transactions: result.rows, limit: parsed.data.limit, offset: parsed.data.offset };
  });

  app.get<{ Params: { transactionId: string } }>("/admin/credits/transactions/:transactionId", { preHandler: requirePermission("audit.view") }, async (request) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.transactionId)) {
      throw new ApiError(400, "Identificador de transacción inválido", "VALIDATION_ERROR");
    }
    const txn = await pool.query(
      `SELECT t.id AS "transactionId", t.kind, t.reason, t.created_at AS "createdAt",
              t.created_by AS "createdBy", actor.username AS "actorUsername", t.request_id AS "requestId"
       FROM ledger_txns t LEFT JOIN users actor ON actor.id = t.created_by WHERE t.id = $1`,
      [request.params.transactionId],
    );
    if (!txn.rowCount) throw new ApiError(404, "Transacción no encontrada", "TRANSACTION_NOT_FOUND");
    const entries = await pool.query(
      `SELECT a.account_type AS "accountType", u.username, e.amount AS "amountMk"
       FROM ledger_entries e JOIN accounts a ON a.id = e.account_id
       LEFT JOIN users u ON u.id = a.user_id
       WHERE e.txn_id = $1 ORDER BY e.id`, [request.params.transactionId],
    );
    return { ...txn.rows[0], entries: entries.rows };
  });

  app.post<{ Body: unknown }>("/admin/credits/adjust", { preHandler: requirePermission("credits.adjust") }, async (request) => {
    const parsed = adjustmentSchema.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Datos de ajuste inválidos", "VALIDATION_ERROR");
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 200) {
      throw new ApiError(400, "Idempotency-Key debe tener entre 16 y 200 caracteres", "IDEMPOTENCY_KEY_INVALID");
    }
    const actor = request.principal!;
    const directionAmount = parsed.data.direction === "CREDIT" ? parsed.data.amount : -parsed.data.amount;
    const metadata = (recipientUserId: string) => ({
      actorUserId: actor.userId, recipientUserId, direction: parsed.data.direction,
      amount: parsed.data.amount, reason: parsed.data.reason,
    });
    const replay = async (db: Pool | PoolClient, recipientUserId: string) => {
      const existing = await db.query<{ id: string; created_by: string; metadata: Record<string, unknown> }>(
        "SELECT id, created_by, metadata FROM ledger_txns WHERE idempotency_key = $1 AND created_by = $2",
        [idempotencyKey, actor.userId],
      );
      if (!existing.rows[0]) return null;
      const stored = existing.rows[0].metadata ?? {};
      const requested = metadata(recipientUserId);
      const same = existing.rows[0].created_by === actor.userId
        && stored.actorUserId === requested.actorUserId
        && stored.recipientUserId === requested.recipientUserId
        && stored.direction === requested.direction
        && Number(stored.amount) === requested.amount
        && stored.reason === requested.reason;
      if (!same) throw new ApiError(409, "La clave de idempotencia ya se usó para otro ajuste", "IDEMPOTENCY_CONFLICT");
      const balance = await db.query<{ balance: string }>("SELECT balance FROM accounts WHERE user_id = $1", [recipientUserId]);
      return { ok: true, duplicate: true, transactionId: existing.rows[0].id, balanceMk: Number(balance.rows[0]?.balance ?? 0) };
    };
    try {
      return await inTransaction(pool, async (client) => {
        const owner = await client.query<{ role: string }>("SELECT role FROM users WHERE id = $1 AND status = 'ACTIVE' FOR UPDATE", [actor.userId]);
        if (owner.rows[0]?.role !== "OWNER") throw new ApiError(403, "Solo el owner puede ajustar créditos", "FORBIDDEN");
        const target = await client.query<{ id: string }>("SELECT id FROM users WHERE username = $1 AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE", [parsed.data.username]);
        if (!target.rows[0]) throw new ApiError(404, "Usuario destino no encontrado", "USER_NOT_FOUND");
        const prior = await replay(client, target.rows[0].id);
        if (prior) return prior;
        const account = await client.query<{ id: string }>("SELECT id FROM accounts WHERE user_id = $1", [target.rows[0].id]);
        const mint = await client.query<{ id: string }>("SELECT id FROM accounts WHERE account_type = 'SYSTEM_MINT'");
        if (!account.rows[0] || !mint.rows[0]) throw new ApiError(500, "Faltan cuentas contables del sistema", "LEDGER_NOT_READY");
        const txn = await client.query<{ id: string }>(
          `INSERT INTO ledger_txns(kind, created_by, reason, metadata, idempotency_key, request_id)
           VALUES ('ADJUSTMENT', $1, $2, $3::jsonb, $4, $5) RETURNING id`,
          [actor.userId, parsed.data.reason, JSON.stringify(metadata(target.rows[0].id)), idempotencyKey, request.id],
        );
        const userEntry = directionAmount;
        await client.query(
          "INSERT INTO ledger_entries(txn_id, account_id, amount) VALUES ($1, $2, $3), ($1, $4, $5)",
          [txn.rows[0].id, mint.rows[0].id, -userEntry, account.rows[0].id, userEntry],
        );
        await writeAudit(client, { ...auditContext(request), actorId: actor.userId, actorRole: "OWNER", action: "credits.adjust", targetType: "user", targetId: target.rows[0].id, metadata: { amount: parsed.data.amount, direction: parsed.data.direction, reason: parsed.data.reason, transactionId: txn.rows[0].id } });
        const balance = await client.query<{ balance: string }>("SELECT balance FROM accounts WHERE id = $1", [account.rows[0].id]);
        return { ok: true, transactionId: txn.rows[0].id, username: parsed.data.username, amountMk: directionAmount, balanceMk: Number(balance.rows[0].balance) };
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        const target = await pool.query<{ id: string }>("SELECT id FROM users WHERE username = $1", [parsed.data.username]);
        if (target.rows[0]) {
          const prior = await replay(pool, target.rows[0].id);
          if (prior) return prior;
        }
      }
      throw error;
    }
  });

  app.post("/credits/daily-reward", { preHandler: requireAuth }, async (request) => {
    const userId = request.principal!.userId;
    return inTransaction(pool, async (client) => {
      const account = await client.query<{ id: string }>("SELECT id FROM accounts WHERE user_id = $1", [userId]);
      if (!account.rows[0]) throw new ApiError(404, "Cuenta no encontrada", "ACCOUNT_NOT_FOUND");
      const already = await client.query("SELECT 1 FROM daily_rewards WHERE user_id = $1 AND day = (now() AT TIME ZONE 'UTC')::date", [userId]);
      if (already.rowCount) throw new ApiError(409, "La recompensa diaria ya fue reclamada", "REWARD_ALREADY_CLAIMED");
      const configured = await client.query<{ value: unknown }>("SELECT value FROM platform_settings WHERE key = 'daily_reward_mk'");
      const reward = rowNumber(configured.rows[0]?.value, 25);
      const mint = await client.query<{ id: string }>("SELECT id FROM accounts WHERE account_type = 'SYSTEM_MINT'");
      if (!mint.rows[0]) throw new ApiError(500, "Cuenta contable no inicializada", "LEDGER_NOT_READY");
      const txn = await client.query<{ id: string }>("INSERT INTO ledger_txns(kind, metadata, request_id) VALUES ('DAILY_REWARD', $1::jsonb, $2) RETURNING id", [JSON.stringify({ userId, reward }), request.id]);
      await client.query("INSERT INTO ledger_entries(txn_id, account_id, amount) VALUES ($1, $2, $3), ($1, $4, $5)", [txn.rows[0].id, mint.rows[0].id, -reward, account.rows[0].id, reward]);
      await client.query("INSERT INTO daily_rewards(user_id, day, txn_id) VALUES ($1, (now() AT TIME ZONE 'UTC')::date, $2)", [userId, txn.rows[0].id]);
      await writeAudit(client, { ...auditContext(request), actorId: userId, actorRole: request.principal!.role, action: "credits.daily_reward", targetType: "ledger_txn", targetId: txn.rows[0].id, metadata: { amount: reward } });
      const balance = await client.query<{ balance: string }>("SELECT balance FROM accounts WHERE id = $1", [account.rows[0].id]);
      return { ok: true, amountMk: reward, balanceMk: Number(balance.rows[0].balance) };
    });
  });

  app.get("/admin/audit", { preHandler: requirePermission("audit.view") }, async (request) => {
    const query = request.query as { limit?: string };
    const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 500);
    const result = await pool.query(
      `SELECT id, request_id AS "requestId", actor_user_id AS "actorUserId", actor_role AS "actorRole",
              action, target_type AS "targetType", target_id AS "targetId", result, metadata, ip, created_at AS "createdAt"
       FROM audit_log ORDER BY id DESC LIMIT $1`, [limit],
    );
    return { events: result.rows };
  });

  return app;
}
