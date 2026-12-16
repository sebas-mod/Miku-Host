import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { buildApp } from "../backend/src/app";
import { loadConfig } from "../backend/src/config";

const config = loadConfig({ NODE_ENV: "test", JWT_SECRET: "unit-test-secret-with-at-least-32-characters-long" });

describe("database readiness health", () => {
  it("reports connected only after a successful read-only database probe", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }], rowCount: 1 });
    const app = await buildApp({ pool: { query } as unknown as Pool, config });
    try {
      const response = await app.inject({ method: "GET", url: "/health" });
      expect(query).toHaveBeenCalledWith("SELECT 1");
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ ok: true, service: "miku-host-api", database: "connected" });
    } finally {
      await app.close();
    }
  });

  it("returns 503 without leaking connection details when the database probe fails", async () => {
    const query = vi.fn().mockRejectedValue(new Error("private connection detail"));
    const app = await buildApp({ pool: { query } as unknown as Pool, config });
    try {
      const response = await app.inject({ method: "GET", url: "/health" });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ ok: false, service: "miku-host-api", database: "unavailable" });
      expect(response.body).not.toContain("private connection detail");
    } finally {
      await app.close();
    }
  });
});
