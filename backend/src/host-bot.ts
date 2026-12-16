import type { FastifyInstance, FastifyRequest, RouteShorthandOptions } from "fastify";
import type { Pool, PoolClient } from "pg";
import { randomBytes } from "node:crypto";
import { inTransaction } from "./db";
import { writeAudit } from "./audit";
import { hashOpaqueToken, hashPassword, issueOpaqueToken } from "./security";
import { grantSchema, usernameSchema } from "./validation";
import { z } from "zod";

type OwnerGuard = NonNullable<RouteShorthandOptions["preHandler"]>;
type HostBotIdentity = { credentialId: string; ownerId: string; tokenHash: Buffer };
type AuthenticatedRequest = FastifyRequest & { principal?: { userId: string; role: string } };

const enrollmentSchema = z.object({ name: z.string().trim().min(2).max(80) }).strict();
const enrollBotSchema = z.object({ enrollmentToken: z.string().min(12).max(128) }).strict();
const createUserSchema = z.object({
  username: usernameSchema.refine((value) => value.toLowerCase() !== "sebasmd", "username reserved"),
  displayName: z.string().trim().min(1).max(80),
}).strict();

const identities = new WeakMap<FastifyRequest, HostBotIdentity>();

function auditContext(request: FastifyRequest) {
  return { requestId: request.id, ip: request.ip };
}

function ownerIdFrom(request: FastifyRequest): string | null {
  const principal = (request as AuthenticatedRequest).principal;
  return principal?.role === "OWNER" ? principal.userId : null;
}

function parseBearer(request: FastifyRequest): string | null {
  const raw = request.headers.authorization;
  const match = typeof raw === "string" ? raw.match(/^Bearer\s+(\S+)$/i) : null;
  return match?.[1] ?? null;
}

function failure(reply: { code: (status: number) => { send: (body: unknown) => unknown } }, status: number, message: string, code: string) {
  return reply.code(status).send({ error: message, code });
}

async function lockActiveBot(client: PoolClient, identity: HostBotIdentity) {
  const found = await client.query<{ ownerId: string }>(
    `SELECT c.owner_id AS "ownerId"
     FROM host_bot_credentials c
     JOIN users u ON u.id = c.owner_id
     WHERE c.id = $1 AND c.token_hash = $2 AND c.revoked_at IS NULL AND c.expires_at > now()
       AND u.role = 'OWNER' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
     FOR UPDATE OF c, u`,
    [identity.credentialId, identity.tokenHash],
  );
  if (!found.rows[0] || found.rows[0].ownerId !== identity.ownerId) return null;
  await client.query("UPDATE host_bot_credentials SET last_used_at = now() WHERE id = $1", [identity.credentialId]);
  return found.rows[0].ownerId;
}

export function registerHostBotRoutes(app: FastifyInstance, options: { pool: Pool; ownerGuard: OwnerGuard }) {
  const { pool, ownerGuard } = options;

  const requireHostBot = async (request: FastifyRequest, reply: { code: (status: number) => { send: (body: unknown) => unknown } }) => {
    const token = parseBearer(request);
    if (!token || token.length < 40 || token.length > 80) {
      return failure(reply, 401, "Credencial de integración requerida", "UNAUTHENTICATED");
    }
    const tokenHash = hashOpaqueToken(token);
    const found = await pool.query<{ credentialId: string; ownerId: string }>(
      `SELECT c.id AS "credentialId", c.owner_id AS "ownerId"
       FROM host_bot_credentials c
       JOIN users u ON u.id = c.owner_id
       WHERE c.token_hash = $1 AND c.revoked_at IS NULL AND c.expires_at > now()
         AND u.role = 'OWNER' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL`,
      [tokenHash],
    );
    if (!found.rows[0]) {
      await writeAudit(pool, {
        ...auditContext(request), actorId: null, actorRole: null,
        action: "host.bot.auth.denied", result: "DENIED", targetType: "route",
        targetId: request.routeOptions?.url ?? request.url.split(/[?#]/, 1)[0],
      }).catch(() => undefined);
      return failure(reply, 401, "Credencial de integración inválida o revocada", "INVALID_INTEGRATION_CREDENTIAL");
    }
    identities.set(request, { ...found.rows[0], tokenHash });
  };

  app.post<{ Body: unknown }>("/admin/host-bot/enrollments", {
    preHandler: ownerGuard,
    config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const ownerId = ownerIdFrom(request);
    if (!ownerId) return failure(reply, 403, "Solo Owner puede administrar la integración", "FORBIDDEN");
    const parsed = enrollmentSchema.safeParse(request.body);
    if (!parsed.success) return failure(reply, 400, "Datos de enrolamiento inválidos", "VALIDATION_ERROR");

    const enrollmentToken = `enr_${issueOpaqueToken()}`;
    const tokenHash = hashOpaqueToken(enrollmentToken);
    const created = await inTransaction(pool, async (client) => {
      const owner = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE id = $1 AND role = 'OWNER' AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE",
        [ownerId],
      );
      if (!owner.rows[0]) return null;
      const row = await client.query<{ id: string; expiresAt: Date }>(
        `INSERT INTO host_bot_enrollments(name, token_hash, expires_at, created_by)
         VALUES ($1, $2, now() + interval '10 minutes', $3)
         RETURNING id, expires_at AS "expiresAt"`,
        [parsed.data.name, tokenHash, ownerId],
      );
      await writeAudit(client, {
        ...auditContext(request), actorId: ownerId, actorRole: "OWNER", action: "host.bot.enrollment.create",
        targetType: "host_bot_enrollment", targetId: row.rows[0].id, metadata: { name: parsed.data.name },
      });
      return row.rows[0];
    });
    if (!created) return failure(reply, 403, "La cuenta Owner no está activa", "FORBIDDEN");
    reply.header("Cache-Control", "no-store").code(201);
    return { enrollmentId: created.id, enrollmentToken, expiresAt: new Date(created.expiresAt).toISOString() };
  });

  app.get("/admin/host-bot/credentials", { preHandler: ownerGuard }, async (request, reply) => {
    const ownerId = ownerIdFrom(request);
    if (!ownerId) return failure(reply, 403, "Solo Owner puede consultar la integración", "FORBIDDEN");
    const result = await pool.query(
      `SELECT id, name, created_at AS "createdAt", expires_at AS "expiresAt",
              last_used_at AS "lastUsedAt", revoked_at AS "revokedAt"
       FROM host_bot_credentials WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [ownerId],
    );
    return { credentials: result.rows };
  });

  app.post<{ Params: { credentialId: string } }>("/admin/host-bot/credentials/:credentialId/revoke", {
    preHandler: ownerGuard,
    config: { rateLimit: { max: 20, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const ownerId = ownerIdFrom(request);
    if (!ownerId) return failure(reply, 403, "Solo Owner puede revocar la integración", "FORBIDDEN");
    const result = await inTransaction(pool, async (client) => {
      const changed = await client.query<{ id: string }>(
        `UPDATE host_bot_credentials SET revoked_at = now()
         WHERE id = $1 AND owner_id = $2 AND revoked_at IS NULL RETURNING id`,
        [request.params.credentialId, ownerId],
      );
      if (!changed.rows[0]) return false;
      await writeAudit(client, {
        ...auditContext(request), actorId: ownerId, actorRole: "OWNER", action: "host.bot.credential.revoke",
        targetType: "host_bot_credential", targetId: request.params.credentialId,
      });
      return true;
    });
    if (!result) return failure(reply, 404, "Credencial activa no encontrada", "CREDENTIAL_NOT_FOUND");
    return { ok: true };
  });

  app.post<{ Body: unknown }>("/host-bot/enroll", {
    config: { rateLimit: { max: 8, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const parsed = enrollBotSchema.safeParse(request.body);
    if (!parsed.success) return failure(reply, 400, "Código de enrolamiento inválido", "VALIDATION_ERROR");
    const enrollmentHash = hashOpaqueToken(parsed.data.enrollmentToken);
    const credentialToken = `mhu_${issueOpaqueToken()}`;
    const credentialHash = hashOpaqueToken(credentialToken);
    const enrolled = await inTransaction(pool, async (client) => {
      const enrollment = await client.query<{ id: string; name: string; createdBy: string }>(
        `SELECT e.id, e.name, e.created_by AS "createdBy"
         FROM host_bot_enrollments e JOIN users u ON u.id = e.created_by
         WHERE e.token_hash = $1 AND e.consumed_at IS NULL AND e.expires_at > now()
           AND u.role = 'OWNER' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
         FOR UPDATE OF e, u`,
        [enrollmentHash],
      );
      if (!enrollment.rows[0]) return null;
      await client.query("UPDATE host_bot_enrollments SET consumed_at = now() WHERE id = $1", [enrollment.rows[0].id]);
      const credential = await client.query<{ id: string; expiresAt: Date }>(
        `INSERT INTO host_bot_credentials(name, owner_id, token_hash, expires_at)
         VALUES ($1, $2, $3, now() + interval '365 days') RETURNING id, expires_at AS "expiresAt"`,
        [enrollment.rows[0].name, enrollment.rows[0].createdBy, credentialHash],
      );
      await writeAudit(client, {
        ...auditContext(request), actorId: enrollment.rows[0].createdBy, actorRole: "OWNER", action: "host.bot.enroll",
        targetType: "host_bot_credential", targetId: credential.rows[0].id,
        metadata: { name: enrollment.rows[0].name },
      });
      return credential.rows[0];
    });
    if (!enrolled) {
      await writeAudit(pool, {
        ...auditContext(request), actorId: null, actorRole: null, action: "host.bot.enroll.denied",
        result: "DENIED", targetType: "host_bot_enrollment", targetId: "invalid_or_expired",
      }).catch(() => undefined);
      return failure(reply, 401, "Código de enrolamiento inválido, vencido o ya utilizado", "INVALID_ENROLLMENT_TOKEN");
    }
    reply.header("Cache-Control", "no-store").code(201);
    return { credentialId: enrolled.id, credentialToken, expiresAt: new Date(enrolled.expiresAt).toISOString() };
  });

  app.post<{ Body: unknown }>("/host-bot/users", {
    preHandler: requireHostBot,
    config: { rateLimit: { max: 20, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const identity = identities.get(request);
    if (!identity) return failure(reply, 401, "Credencial de integración inválida", "INVALID_INTEGRATION_CREDENTIAL");
    const parsed = createUserSchema.safeParse(request.body);
    if (!parsed.success) return failure(reply, 400, "Datos de usuario inválidos", "VALIDATION_ERROR");
    const temporaryPassword = randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(temporaryPassword);
    const created = await inTransaction(pool, async (client) => {
      const ownerId = await lockActiveBot(client, identity);
      if (!ownerId) return null;
      const inserted = await client.query<{ id: string; username: string; displayName: string }>(
        `INSERT INTO users(username, display_name, password_hash, must_change_password)
         VALUES ($1, $2, $3, true) RETURNING id, username, display_name AS "displayName"`,
        [parsed.data.username, parsed.data.displayName, passwordHash],
      );
      await client.query("INSERT INTO accounts(account_type, user_id) VALUES ('USER', $1)", [inserted.rows[0].id]);
      await writeAudit(client, {
        ...auditContext(request), actorId: ownerId, actorRole: "OWNER", action: "host.bot.user.create",
        targetType: "user", targetId: inserted.rows[0].id,
        metadata: { username: inserted.rows[0].username, integrationCredentialId: identity.credentialId },
      });
      return inserted.rows[0];
    });
    if (!created) return failure(reply, 401, "Credencial revocada o Owner inactivo", "INVALID_INTEGRATION_CREDENTIAL");
    reply.header("Cache-Control", "no-store").code(201);
    return { userId: created.id, username: created.username, displayName: created.displayName, temporaryPassword, mustChangePassword: true };
  });

  app.post<{ Body: unknown }>("/host-bot/credits/grant", {
    preHandler: requireHostBot,
    config: { rateLimit: { max: 60, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const identity = identities.get(request);
    if (!identity) return failure(reply, 401, "Credencial de integración inválida", "INVALID_INTEGRATION_CREDENTIAL");
    const parsed = grantSchema.safeParse(request.body);
    if (!parsed.success) return failure(reply, 400, "Datos de crédito inválidos", "VALIDATION_ERROR");
    const idempotencyKey = request.headers["idempotency-key"];
    if (typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 200) {
      return failure(reply, 400, "Idempotency-Key debe tener entre 16 y 200 caracteres", "IDEMPOTENCY_KEY_INVALID");
    }

    try {
      const outcome = await inTransaction(pool, async (client) => {
        const ownerId = await lockActiveBot(client, identity);
        if (!ownerId) return { kind: "unauthorized" as const };
        const configuredMax = await client.query<{ value: unknown }>("SELECT value FROM platform_settings WHERE key = $1", ["max_grant_per_txn_owner"]);
        const rawMax = configuredMax.rows[0]?.value;
        const maxAmount = Math.min(10_000, typeof rawMax === "number" ? rawMax : Number(rawMax ?? 10_000));
        if (!Number.isFinite(maxAmount) || parsed.data.amount > maxAmount) return { kind: "limit" as const, maxAmount };

        const existing = await client.query<{ id: string; metadata: Record<string, unknown> }>(
          "SELECT id, metadata FROM ledger_txns WHERE idempotency_key = $1 AND created_by = $2",
          [idempotencyKey, ownerId],
        );
        if (existing.rows[0]) {
          const metadata = existing.rows[0].metadata ?? {};
          const requestedRecipient = await client.query<{ id: string }>("SELECT id FROM users WHERE username = $1", [parsed.data.username]);
          if (requestedRecipient.rows[0]?.id !== metadata.recipientUserId || parsed.data.amount !== metadata.amount) {
            return { kind: "conflict" as const };
          }
          const balance = await client.query<{ balance: string }>("SELECT balance FROM accounts WHERE user_id = $1", [metadata.recipientUserId]);
          return { kind: "success" as const, duplicate: true, transactionId: existing.rows[0].id,
            username: parsed.data.username, amountMk: parsed.data.amount, balanceMk: Number(balance.rows[0]?.balance ?? 0) };
        }

        const target = await client.query<{ id: string; username: string }>(
          "SELECT id, username FROM users WHERE username = $1 AND status = 'ACTIVE' AND deleted_at IS NULL FOR UPDATE",
          [parsed.data.username],
        );
        if (!target.rows[0]) return { kind: "user_not_found" as const };
        const targetAccount = await client.query<{ id: string }>("SELECT id FROM accounts WHERE user_id = $1", [target.rows[0].id]);
        const mintAccount = await client.query<{ id: string }>("SELECT id FROM accounts WHERE account_type = 'SYSTEM_MINT'");
        if (!targetAccount.rows[0] || !mintAccount.rows[0]) throw new Error("LEDGER_NOT_READY");
        const txn = await client.query<{ id: string }>(
          `INSERT INTO ledger_txns(kind, created_by, reason, metadata, idempotency_key, request_id)
           VALUES ('ADMIN_GRANT', $1, $2, $3::jsonb, $4, $5) RETURNING id`,
          [ownerId, parsed.data.reason ?? null, JSON.stringify({ actorUserId: ownerId, recipientUserId: target.rows[0].id,
            amount: parsed.data.amount, integrationCredentialId: identity.credentialId, source: "Ai-miku" }),
            idempotencyKey, request.id],
        );
        await client.query("INSERT INTO ledger_entries(txn_id, account_id, amount) VALUES ($1, $2, $3), ($1, $4, $5)",
          [txn.rows[0].id, mintAccount.rows[0].id, -parsed.data.amount, targetAccount.rows[0].id, parsed.data.amount]);
        await writeAudit(client, {
          ...auditContext(request), actorId: ownerId, actorRole: "OWNER", action: "credits.grant.host_bot",
          targetType: "user", targetId: target.rows[0].id,
          metadata: { amount: parsed.data.amount, reason: parsed.data.reason ?? null, transactionId: txn.rows[0].id,
            integrationCredentialId: identity.credentialId },
        });
        const balance = await client.query<{ balance: string }>("SELECT balance FROM accounts WHERE id = $1", [targetAccount.rows[0].id]);
        return { kind: "success" as const, duplicate: false, transactionId: txn.rows[0].id,
          username: target.rows[0].username, amountMk: parsed.data.amount, balanceMk: Number(balance.rows[0].balance) };
      });
      if (outcome.kind === "unauthorized") return failure(reply, 401, "Credencial revocada o Owner inactivo", "INVALID_INTEGRATION_CREDENTIAL");
      if (outcome.kind === "limit") return failure(reply, 400, `El máximo por envío es ${outcome.maxAmount} MK`, "GRANT_LIMIT_EXCEEDED");
      if (outcome.kind === "conflict") return failure(reply, 409, "La clave de idempotencia ya se usó para otra operación", "IDEMPOTENCY_CONFLICT");
      if (outcome.kind === "user_not_found") return failure(reply, 404, "Usuario destino no encontrado", "USER_NOT_FOUND");
      return outcome;
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        return failure(reply, 409, "Conflicto de idempotencia; reintenta con la misma solicitud", "IDEMPOTENCY_CONFLICT");
      }
      throw error;
    }
  });
}
