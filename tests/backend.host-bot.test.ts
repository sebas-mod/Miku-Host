import { describe, expect, it, vi } from "vitest";
import type { Pool, PoolClient } from "pg";
import { buildApp } from "../backend/src/app";
import { loadConfig } from "../backend/src/config";
import { hashOpaqueToken, issueOpaqueToken, signAccessToken, verifyPassword } from "../backend/src/security";

const jwtSecret = "unit-test-secret-with-at-least-32-characters-long";
const ownerToken = () => signAccessToken({ userId: "owner-1", sessionId: "session-owner", jwtSecret });

function databaseMock() {
  const state = {
    enrollmentHash: null as Buffer | null,
    enrollmentConsumed: false,
    enrollmentId: "00000000-0000-4000-8000-000000000301",
    credentialId: "00000000-0000-4000-8000-000000000302",
    credentialTokenHash: null as Buffer | null,
    credentialRevoked: false,
    userId: "00000000-0000-4000-8000-000000000303",
    userInsert: null as unknown[] | null,
    userInsertSql: "",
    ledgerInsertCount: 0,
    ledgerEntriesCount: 0,
    balance: 75,
    audits: [] as unknown[][],
  };
  const transactionQuery = vi.fn(async (sql: string, values?: unknown[]) => {
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql) || sql.startsWith("SET LOCAL")) return { rows: [], rowCount: 0 };
    if (sql.includes("SELECT id FROM users WHERE id = $1")) return { rows: [{ id: "owner-1" }], rowCount: 1 };
    if (sql.includes("INSERT INTO host_bot_enrollments")) {
      state.enrollmentHash = Buffer.from(values?.[1] as Buffer);
      return { rows: [{ id: state.enrollmentId, expiresAt: new Date("2026-12-16T20:05:00.000Z") }], rowCount: 1 };
    }
    if (sql.includes("FROM host_bot_enrollments e JOIN users u")) {
      const provided = Buffer.from(values?.[0] as Buffer);
      return !state.enrollmentConsumed && state.enrollmentHash?.equals(provided)
        ? { rows: [{ id: state.enrollmentId, name: "Ai-miku", createdBy: "owner-1" }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }
    if (sql.includes("UPDATE host_bot_enrollments SET consumed_at")) { state.enrollmentConsumed = true; return { rows: [], rowCount: 1 }; }
    if (sql.includes("INSERT INTO host_bot_credentials")) {
      state.credentialTokenHash = Buffer.from(values?.[2] as Buffer);
      return { rows: [{ id: state.credentialId, expiresAt: new Date("2027-12-16T20:00:00.000Z") }], rowCount: 1 };
    }
    if (sql.includes("FROM host_bot_credentials c") && sql.includes("FOR UPDATE OF c, u")) {
      const provided = Buffer.from(values?.[1] as Buffer);
      return !state.credentialRevoked && state.credentialTokenHash?.equals(provided)
        ? { rows: [{ ownerId: "owner-1" }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }
    if (sql.includes("UPDATE host_bot_credentials SET last_used_at")) return { rows: [], rowCount: 1 };
    if (sql.includes("INSERT INTO users(username, display_name, password_hash, must_change_password)")) {
      state.userInsert = values ?? [];
      state.userInsertSql = sql;
      return { rows: [{ id: state.userId, username: values?.[0], displayName: values?.[1] }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO accounts(account_type, user_id)")) return { rows: [], rowCount: 1 };
    if (sql.includes("SELECT value FROM platform_settings")) return { rows: [{ value: 10_000 }], rowCount: 1 };
    if (sql.includes("SELECT id, metadata FROM ledger_txns WHERE idempotency_key")) {
      return state.ledgerInsertCount ? { rows: [{ id: "txn-1", metadata: { recipientUserId: state.userId, amount: 25 } }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (sql.includes("SELECT id FROM users WHERE username = $1")) return { rows: [{ id: state.userId }], rowCount: 1 };
    if (sql.includes("SELECT balance FROM accounts WHERE user_id = $1")) return { rows: [{ balance: String(state.balance) }], rowCount: 1 };
    if (sql.includes("SELECT id, username FROM users WHERE username = $1")) return { rows: [{ id: state.userId, username: "luna" }], rowCount: 1 };
    if (sql.includes("SELECT id FROM accounts WHERE user_id = $1")) return { rows: [{ id: "user-account-1" }], rowCount: 1 };
    if (sql.includes("SELECT id FROM accounts WHERE account_type = 'SYSTEM_MINT'")) return { rows: [{ id: "mint-account" }], rowCount: 1 };
    if (sql.includes("INSERT INTO ledger_txns(kind, created_by, reason, metadata, idempotency_key, request_id)")) {
      state.ledgerInsertCount += 1;
      return { rows: [{ id: "txn-1" }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO ledger_entries(txn_id, account_id, amount)")) {
      state.ledgerEntriesCount += 1;
      state.balance += Number(values?.[4] ?? 0);
      return { rows: [], rowCount: 2 };
    }
    if (sql.includes("SELECT balance FROM accounts WHERE id = $1")) return { rows: [{ balance: String(state.balance) }], rowCount: 1 };
    if (sql.includes("UPDATE host_bot_credentials SET revoked_at")) {
      if (state.credentialRevoked || values?.[0] !== state.credentialId || values?.[1] !== "owner-1") return { rows: [], rowCount: 0 };
      state.credentialRevoked = true;
      return { rows: [{ id: state.credentialId }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO audit_log")) { state.audits.push(values ?? []); return { rows: [], rowCount: 1 }; }
    throw new Error(`Unexpected transaction query: ${sql}`);
  });

  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (sql.includes("FROM users u JOIN refresh_tokens")) {
      const requestedId = String(values?.[0] ?? "owner-1");
      const isCreatedUser = requestedId === state.userId;
      const role = values?.[0] === "user-1" || isCreatedUser ? "USER" : "OWNER";
      return { rows: [{ id: requestedId, username: isCreatedUser ? "luna" : "owner", role, must_change_password: isCreatedUser }], rowCount: 1 };
    }
    if (sql.includes("FROM host_bot_credentials c") && !sql.includes("FOR UPDATE OF c, u")) {
      const supplied = Buffer.from(values?.[0] as Buffer);
      return !state.credentialRevoked && state.credentialTokenHash?.equals(supplied)
        ? { rows: [{ credentialId: state.credentialId, ownerId: "owner-1" }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }
    if (sql.includes("FROM host_bot_credentials WHERE owner_id")) return { rows: [{ id: state.credentialId, name: "Ai-miku", createdAt: "2026-12-16T19:00:00.000Z", expiresAt: "2027-12-16T19:00:00.000Z", lastUsedAt: null, revokedAt: null }], rowCount: 1 };
    if (sql.includes("INSERT INTO audit_log")) { state.audits.push(values ?? []); return { rows: [], rowCount: 1 }; }
    throw new Error(`Unexpected pool query: ${sql}`);
  });

  const client = { query: transactionQuery, release: vi.fn() } as unknown as PoolClient;
  const pool = { query, connect: vi.fn(async () => client) } as unknown as Pool;
  return { pool, state, query, transactionQuery };
}

describe("Ai-miku Host API", () => {
  it("creates and consumes an enrollment code once while storing only token hashes", async () => {
    const { pool, state } = databaseMock();
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: jwtSecret }) });
    try {
      const token = await ownerToken();
      const issued = await app.inject({ method: "POST", url: "/admin/host-bot/enrollments", headers: { authorization: `Bearer ${token}` }, payload: { name: "Ai-miku" } });
      expect(issued.statusCode).toBe(201);
      expect(issued.headers["cache-control"]).toBe("no-store");
      const enrollmentToken = issued.json().enrollmentToken as string;
      expect(enrollmentToken).toMatch(/^enr_[A-Za-z0-9_-]{43}$/);
      expect(state.enrollmentHash?.equals(hashOpaqueToken(enrollmentToken))).toBe(true);
      expect(JSON.stringify(state.audits)).not.toContain(enrollmentToken);

      const enrolled = await app.inject({ method: "POST", url: "/host-bot/enroll", payload: { enrollmentToken } });
      expect(enrolled.statusCode).toBe(201);
      expect(enrolled.headers["cache-control"]).toBe("no-store");
      const credentialToken = enrolled.json().credentialToken as string;
      expect(credentialToken).toMatch(/^mhu_[A-Za-z0-9_-]{43}$/);
      expect(state.credentialTokenHash?.equals(hashOpaqueToken(credentialToken))).toBe(true);
      expect(JSON.stringify(state.audits)).not.toContain(credentialToken);

      const replay = await app.inject({ method: "POST", url: "/host-bot/enroll", payload: { enrollmentToken } });
      expect(replay.statusCode).toBe(401);
      expect(replay.json()).toMatchObject({ code: "INVALID_ENROLLMENT_TOKEN" });
    } finally { await app.close(); }
  });

  it("creates a USER with a hashed temporary password and mandatory first-change flag", async () => {
    const { pool, state } = databaseMock();
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: jwtSecret }) });
    try {
      const token = issueOpaqueToken();
      state.credentialTokenHash = hashOpaqueToken(`mhu_${token}`);
      const credential = `mhu_${token}`;
      const result = await app.inject({ method: "POST", url: "/host-bot/users", headers: { authorization: `Bearer ${credential}` }, payload: { username: "luna", displayName: "Luna Bot" } });
      expect(result.statusCode).toBe(201);
      expect(result.headers["cache-control"]).toBe("no-store");
      expect(result.json()).toMatchObject({ username: "luna", displayName: "Luna Bot", mustChangePassword: true });
      expect(result.json().temporaryPassword).toHaveLength(24);
      expect(state.userInsert?.[0]).toBe("luna");
      expect(state.userInsertSql).toContain("VALUES ($1, $2, $3, true)");
      expect(await verifyPassword(result.json().temporaryPassword, String(state.userInsert?.[2]))).toBe(true);
      expect(String(state.userInsert?.[2])).not.toBe(result.json().temporaryPassword);
      const userToken = await signAccessToken({ userId: state.userId, sessionId: "new-user-session", jwtSecret, mustChangePassword: true });
      const blocked = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${userToken}` } });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json()).toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    } finally { await app.close(); }
  });

  it("grants credits once for a repeated idempotency key, then revokes access", async () => {
    const { pool, state } = databaseMock();
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: jwtSecret }) });
    try {
      const credential = `mhu_${issueOpaqueToken()}`;
      state.credentialTokenHash = hashOpaqueToken(credential);
      const headers = { authorization: `Bearer ${credential}`, "idempotency-key": "wa-chat-message-0001" };
      const payload = { username: "luna", amount: 25, reason: "bono inicial" };
      const first = await app.inject({ method: "POST", url: "/host-bot/credits/grant", headers, payload });
      expect(first.statusCode).toBe(200);
      expect(first.json()).toMatchObject({ duplicate: false, transactionId: "txn-1", username: "luna", amountMk: 25, balanceMk: 100 });
      const replay = await app.inject({ method: "POST", url: "/host-bot/credits/grant", headers, payload });
      expect(replay.statusCode).toBe(200);
      expect(replay.json()).toMatchObject({ duplicate: true, transactionId: "txn-1", balanceMk: 100 });
      expect(state.ledgerInsertCount).toBe(1);
      expect(state.ledgerEntriesCount).toBe(1);

      const owner = await ownerToken();
      const revoked = await app.inject({ method: "POST", url: `/admin/host-bot/credentials/${state.credentialId}/revoke`, headers: { authorization: `Bearer ${owner}` } });
      expect(revoked.statusCode).toBe(200);
      expect(revoked.json()).toEqual({ ok: true });
      const afterRevocation = await app.inject({ method: "POST", url: "/host-bot/credits/grant", headers, payload });
      expect(afterRevocation.statusCode).toBe(401);
      expect(afterRevocation.json()).toMatchObject({ code: "INVALID_INTEGRATION_CREDENTIAL" });
    } finally { await app.close(); }
  });

  it("denies non-Owner management and unauthenticated bot calls before performing writes", async () => {
    const { pool, query, transactionQuery } = databaseMock();
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: jwtSecret }) });
    try {
      const userToken = await signAccessToken({ userId: "user-1", sessionId: "session-user", jwtSecret });
      const denied = await app.inject({ method: "POST", url: "/admin/host-bot/enrollments", headers: { authorization: `Bearer ${userToken}` }, payload: { name: "Ai-miku" } });
      expect(denied.statusCode).toBe(403);
      expect(denied.json()).toMatchObject({ code: "FORBIDDEN" });
      expect(transactionQuery.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO host_bot_enrollments"))).toBe(false);

      const unauthenticated = await app.inject({ method: "POST", url: "/host-bot/users", payload: { username: "luna", displayName: "Luna Bot" } });
      expect(unauthenticated.statusCode).toBe(401);
      expect(transactionQuery.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO users(username, display_name, password_hash, must_change_password)"))).toBe(false);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO audit_log"))).toBe(true);
    } finally { await app.close(); }
  });
});
