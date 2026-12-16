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
});
