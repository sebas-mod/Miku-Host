import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { buildApp } from "../backend/src/app";
import { loadConfig } from "../backend/src/config";
import { hashOpaqueToken, issueOpaqueToken, signAccessToken } from "../backend/src/security";

const secret = "unit-test-secret-with-at-least-32-characters-long";

afterEach(() => vi.restoreAllMocks());

describe("server-side authorization", () => {
  it("does not trust an OWNER role claim when PostgreSQL says USER", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "user-1", username: "pollito", role: "USER", must_change_password: false }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const pool = { query } as unknown as Pool;
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "user-1", sessionId: "session-1", jwtSecret: secret });
      const response = await app.inject({
        method: "GET",
        url: "/admin/audit",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: "FORBIDDEN" });
      expect(query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO audit_log"))).toBe(true);
    } finally {
      await app.close();
    }
  });

  it("blocks all non-password-change endpoints while bootstrap password change is required", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "owner-1", username: "SebasMD", role: "OWNER", must_change_password: true }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "owner-1", sessionId: "session-1", jwtSecret: secret, mustChangePassword: true });
      const response = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${token}` } });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    } finally {
      await app.close();
    }
  });

  it("scopes transaction history to the authenticated user and blocks admin transaction access", async () => {
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "user-1", username: "pollito", role: "USER", must_change_password: false }], rowCount: 1 };
      }
      if (sql.includes('SELECT t.id AS "transactionId"') && sql.includes("WHERE a.user_id = $1 AND t.id = $2")) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('SELECT t.id AS "transactionId"') && sql.includes("WHERE a.user_id = $1")) {
        expect(values?.[0]).toBe("user-1");
        return { rows: [{ transactionId: "txn-1", amountMk: 25, actorUsername: "owner" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "user-1", sessionId: "session-1", jwtSecret: secret });
      const headers = { authorization: `Bearer ${token}` };
      const list = await app.inject({ method: "GET", url: "/credits/transactions", headers });
      expect(list.statusCode).toBe(200);
      expect(list.json().transactions).toEqual([{ transactionId: "txn-1", amountMk: 25, actorUsername: "owner" }]);

      const foreignDetail = await app.inject({ method: "GET", url: "/credits/transactions/00000000-0000-4000-8000-000000000001", headers });
      expect(foreignDetail.statusCode).toBe(404);
      expect(foreignDetail.json()).toMatchObject({ code: "TRANSACTION_NOT_FOUND" });

      const adminList = await app.inject({ method: "GET", url: "/admin/credits/transactions", headers });
      expect(adminList.statusCode).toBe(403);
      expect(adminList.json()).toMatchObject({ code: "FORBIDDEN" });

      const adjust = await app.inject({
        method: "POST", url: "/admin/credits/adjust", headers: { ...headers, "idempotency-key": "adjust-request-0001" },
        payload: { username: "pollito", direction: "CREDIT", amount: 5, reason: "corrección" },
      });
      expect(adjust.statusCode).toBe(403);
      expect(adjust.json()).toMatchObject({ code: "FORBIDDEN" });
      expect(query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO ledger_txns"))).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("replays an identical credit adjustment even when JSONB metadata keys arrive in another order", async () => {
    const existingMetadata = {
      reason: "corrección", amount: 5, direction: "CREDIT", recipientUserId: "user-2", actorUserId: "owner-1",
    };
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "owner-1", username: "owner", role: "OWNER", must_change_password: false }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql.includes("SELECT role FROM users")) return { rows: [{ role: "OWNER" }], rowCount: 1 };
      if (sql.includes("SELECT id FROM users WHERE username")) return { rows: [{ id: "user-2" }], rowCount: 1 };
      if (sql.includes("SELECT id, created_by, metadata FROM ledger_txns")) {
        return { rows: [{ id: "txn-1", created_by: "owner-1", metadata: existingMetadata }], rowCount: 1 };
      }
      if (sql.includes("SELECT balance FROM accounts WHERE user_id")) return { rows: [{ balance: "40" }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const pool = { query, connect: vi.fn(async () => ({ query: clientQuery, release: vi.fn() })) } as unknown as Pool;
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "owner-1", sessionId: "session-1", jwtSecret: secret });
      const headers = { authorization: `Bearer ${token}`, "idempotency-key": "adjust-request-0001" };
      const replay = await app.inject({
        method: "POST", url: "/admin/credits/adjust", headers,
        payload: { username: "pollito", direction: "CREDIT", amount: 5, reason: "corrección" },
      });
      expect(replay.statusCode).toBe(200);
      expect(replay.json()).toMatchObject({ duplicate: true, transactionId: "txn-1", balanceMk: 40 });

      const conflict = await app.inject({
        method: "POST", url: "/admin/credits/adjust", headers,
        payload: { username: "pollito", direction: "CREDIT", amount: 5, reason: "otra razón" },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    } finally {
      await app.close();
    }
  });

  it("applies parameterized username and transaction-kind filters to the OWNER listing", async () => {
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "owner-1", username: "owner", role: "OWNER", must_change_password: false }], rowCount: 1 };
      }
      if (sql.includes('AS "entryCount"')) {
        expect(sql).toContain("filter_user.username = $1");
        expect(sql).toContain("t.kind = $2");
        expect(values).toEqual(["pollito", "ADJUSTMENT", 25, 10]);
        return { rows: [{ transactionId: "txn-1", kind: "ADJUSTMENT", entries: [] }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "owner-1", sessionId: "session-1", jwtSecret: secret });
      const response = await app.inject({
        method: "GET", url: "/admin/credits/transactions?username=pollito&kind=ADJUSTMENT&limit=25&offset=10",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().transactions[0]).toMatchObject({ transactionId: "txn-1", kind: "ADJUSTMENT" });
    } finally {
      await app.close();
    }
  });

  it("blocks non-owner access to global admin overview and sub-admin roster", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "user-1", username: "pollito", role: "USER", must_change_password: false }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "user-1", sessionId: "session-1", jwtSecret: secret });
      const headers = { authorization: `Bearer ${token}` };
      const overview = await app.inject({ method: "GET", url: "/admin/overview", headers });
      const admins = await app.inject({ method: "GET", url: "/admin/sub-admins", headers });
      expect(overview.statusCode).toBe(403);
      expect(admins.statusCode).toBe(403);
      expect(query.mock.calls.some(([sql]) => String(sql).includes('AS "userCount"'))).toBe(false);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("LEFT JOIN user_permissions p"))).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("returns Owner overview and sub-admin permissions from the authenticated database context", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "owner-1", username: "owner", role: "OWNER", must_change_password: false }], rowCount: 1 };
      }
      if (sql.includes('AS "userCount"')) {
        return { rows: [{ userCount: "8", subAdminCount: "2", creditsGrantedTodayMk: "150" }], rowCount: 1 };
      }
      if (sql.includes("LEFT JOIN user_permissions p")) {
        return { rows: [{ id: "admin-1", username: "mod", displayName: "Moderador", dailyGrantCap: 200, permissions: ["VIEW_USERS"] }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "owner-1", sessionId: "session-1", jwtSecret: secret });
      const headers = { authorization: `Bearer ${token}` };
      const overview = await app.inject({ method: "GET", url: "/admin/overview", headers });
      const admins = await app.inject({ method: "GET", url: "/admin/sub-admins", headers });
      expect(overview.statusCode).toBe(200);
      expect(overview.json()).toEqual({ userCount: 8, subAdminCount: 2, creditsGrantedTodayMk: 150 });
      expect(admins.statusCode).toBe(200);
      expect(admins.json().admins[0]).toMatchObject({ id: "admin-1", username: "mod", dailyGrantCap: 200, permissions: ["VIEW_USERS"] });
    } finally {
      await app.close();
    }
  });
});

describe("VPS node control-plane authorization", () => {
  it("blocks non-Owner node listing and enrollment before any node data query", async () => {
    const query = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) return { rows: [{ id: "user-1", username: "pollito", role: "USER", must_change_password: false }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const token = await signAccessToken({ userId: "user-1", sessionId: "session-1", jwtSecret: secret });
      const headers = { authorization: `Bearer ${token}` };
      expect((await app.inject({ method: "GET", url: "/admin/nodes?token=never-audit-this", headers })).statusCode).toBe(403);
      expect((await app.inject({ method: "POST", url: "/admin/nodes/enrollments", headers, payload: { name: "node" } })).statusCode).toBe(403);
      expect(query.mock.calls.some(([sql]) => /FROM nodes|INSERT INTO node_enrollments/.test(String(sql)))).toBe(false);
      const deniedAudit = query.mock.calls.find(([sql, values]) => String(sql).includes("INSERT INTO audit_log") && (values as unknown[] | undefined)?.[3] === "nodes.manage");
      expect(deniedAudit?.[1]?.[5]).toBe("/admin/nodes");
      expect(JSON.stringify(deniedAudit?.[1])).not.toContain("never-audit-this");
    } finally { await app.close(); }
  });

  it("rejects invalid or absent node bearer credentials without attempting a heartbeat", async () => {
    const query = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) return { rows: [{ id: "owner-1", username: "owner", role: "OWNER", must_change_password: false }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      expect((await app.inject({ method: "POST", url: "/nodes/heartbeat", payload: { agentVersion: "test" } })).statusCode).toBe(401);
      const rejectedToken = "x".repeat(48);
      expect((await app.inject({ method: "POST", url: "/nodes/heartbeat", headers: { authorization: `Bearer ${rejectedToken}` }, payload: { agentVersion: "test" } })).statusCode).toBe(401);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("UPDATE nodes SET agent_version"))).toBe(false);
      const deniedAudits = query.mock.calls.filter(([sql]) => String(sql).includes("INSERT INTO audit_log"));
      expect(deniedAudits.length).toBe(2);
      expect(deniedAudits.every(([, values]) => !JSON.stringify(values).includes(rejectedToken))).toBe(true);
    } finally { await app.close(); }
  });

  it("accepts a valid hashed node credential and returns JSON heartbeat acknowledgement", async () => {
    const nodeToken = issueOpaqueToken();
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("UPDATE node_credentials c SET last_used_at")) {
        expect(Buffer.isBuffer(values?.[0])).toBe(true);
        expect((values?.[0] as Buffer).equals(hashOpaqueToken(nodeToken))).toBe(true);
        return { rows: [{ id: "node-1" }], rowCount: 1 };
      }
      if (sql.includes("UPDATE nodes SET agent_version")) {
        expect(values).toEqual(["1.0.0", 12.5, 512, 2048, "node-1"]);
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const response = await app.inject({
        method: "POST", url: "/nodes/heartbeat", headers: { authorization: `Bearer ${nodeToken}` },
        payload: { agentVersion: "1.0.0", cpuPercent: 12.5, memoryUsedMb: 512, memoryTotalMb: 2048 },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ok: true });
    } finally { await app.close(); }
  });

  it("validates heartbeat metrics before token lookup", async () => {
    const query = vi.fn(async (sql: string) => sql.includes("FROM users u JOIN refresh_tokens")
      ? { rows: [{ id: "owner-1", username: "owner", role: "OWNER", must_change_password: false }], rowCount: 1 }
      : { rows: [], rowCount: 0 });
    const app = await buildApp({ pool: { query } as unknown as Pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: secret }) });
    try {
      const response = await app.inject({ method: "POST", url: "/nodes/heartbeat", headers: { authorization: `Bearer ${"x".repeat(48)}` }, payload: { agentVersion: "v1", cpuPercent: 20, memoryUsedMb: 20, memoryTotalMb: 10 } });
      expect(response.statusCode).toBe(400);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("UPDATE node_credentials"))).toBe(false);
    } finally { await app.close(); }
  });
});
