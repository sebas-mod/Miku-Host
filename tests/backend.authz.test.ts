import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { buildApp } from "../backend/src/app";
import { loadConfig } from "../backend/src/config";
import { signAccessToken } from "../backend/src/security";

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
});
