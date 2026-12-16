import { describe, expect, it, vi } from "vitest";
import type { Pool, PoolClient } from "pg";
import { buildApp } from "../backend/src/app";
import { loadConfig } from "../backend/src/config";
import { hashOpaqueToken, signAccessToken } from "../backend/src/security";

const jwtSecret = "unit-test-secret-with-at-least-32-characters-long";

describe("VPS node control-plane lifecycle", () => {
  it("issues a hashed one-use enrollment, accepts a heartbeat, then revokes the node token", async () => {
    const state: {
      enrollmentId?: string;
      enrollmentName?: string;
      enrollmentHash?: Buffer;
      consumed: boolean;
      nodeId: string;
      nodeTokenHash?: Buffer;
      revoked: boolean;
      heartbeatSeen: boolean;
    } = { consumed: false, nodeId: "00000000-0000-4000-8000-000000000123", revoked: false, heartbeatSeen: false };
    const auditRows: unknown[][] = [];

    const transactionQuery = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql === "BEGIN" || sql.startsWith("SET LOCAL") || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [], rowCount: 0 };
      if (sql.includes("INSERT INTO node_enrollments")) {
        state.enrollmentId = String(values?.[0]);
        state.enrollmentName = String(values?.[1]);
        state.enrollmentHash = Buffer.from(values?.[2] as Buffer);
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("SELECT expires_at AS \"expiresAt\" FROM node_enrollments")) return { rows: [{ expiresAt: new Date("2026-12-16T12:00:00.000Z") }], rowCount: 1 };
      if (sql.includes("SELECT id, name, created_by AS \"createdBy\" FROM node_enrollments")) {
        const tokenHash = Buffer.from(values?.[0] as Buffer);
        return !state.consumed && state.enrollmentHash?.equals(tokenHash)
          ? { rows: [{ id: state.enrollmentId, name: state.enrollmentName, createdBy: "owner-1" }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes("UPDATE node_enrollments SET consumed_at")) { state.consumed = true; return { rows: [], rowCount: 1 }; }
      if (sql.includes("INSERT INTO nodes(name, agent_version)")) return { rows: [{ id: state.nodeId }], rowCount: 1 };
      if (sql.includes("INSERT INTO node_credentials")) { state.nodeTokenHash = Buffer.from(values?.[1] as Buffer); return { rows: [], rowCount: 1 }; }
      if (sql.includes("UPDATE nodes SET revoked_at")) {
        if (values?.[0] !== state.nodeId || state.revoked) return { rows: [], rowCount: 0 };
        state.revoked = true;
        return { rows: [{ id: state.nodeId }], rowCount: 1 };
      }
      if (sql.includes("UPDATE node_credentials SET revoked_at")) return { rows: [], rowCount: 1 };
      if (sql.includes("INSERT INTO audit_log")) { auditRows.push(values ?? []); return { rows: [], rowCount: 1 }; }
      throw new Error(`Unexpected transaction query: ${sql}`);
    });

    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.includes("FROM users u JOIN refresh_tokens")) {
        return { rows: [{ id: "owner-1", username: "owner", role: "OWNER", must_change_password: false }], rowCount: 1 };
      }
      if (sql.includes("UPDATE node_credentials c SET last_used_at")) {
        const providedHash = Buffer.from(values?.[0] as Buffer);
        return state.nodeTokenHash?.equals(providedHash) && !state.revoked
          ? { rows: [{ id: state.nodeId }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes("UPDATE nodes SET agent_version")) { state.heartbeatSeen = true; return { rows: [], rowCount: 1 }; }
      if (sql.includes("INSERT INTO audit_log")) { auditRows.push(values ?? []); return { rows: [], rowCount: 1 }; }
      throw new Error(`Unexpected pool query: ${sql}`);
    });
    const client = { query: transactionQuery, release: vi.fn() } as unknown as PoolClient;
    const pool = { query, connect: vi.fn(async () => client) } as unknown as Pool;
    const app = await buildApp({ pool, config: loadConfig({ NODE_ENV: "test", JWT_SECRET: jwtSecret }) });
    try {
      const ownerToken = await signAccessToken({ userId: "owner-1", sessionId: "session-1", jwtSecret });
      const ownerHeaders = { authorization: `Bearer ${ownerToken}` };
      const created = await app.inject({ method: "POST", url: "/admin/nodes/enrollments", headers: ownerHeaders, payload: { name: "VPS principal" } });
      expect(created.statusCode).toBe(201);
      expect(created.headers["cache-control"]).toBe("no-store");
      const enrollmentToken = created.json().enrollmentToken as string;
      expect(enrollmentToken).toHaveLength(43);
      expect(state.enrollmentHash?.equals(hashOpaqueToken(enrollmentToken))).toBe(true);
      expect(auditRows.some((row) => JSON.stringify(row).includes(enrollmentToken))).toBe(false);

      const enrolled = await app.inject({ method: "POST", url: "/nodes/enroll", payload: { enrollmentToken, agentVersion: "1.0.0" } });
      expect(enrolled.statusCode).toBe(201);
      const nodeToken = enrolled.json().nodeToken as string;
      expect(enrolled.json().nodeId).toBe(state.nodeId);
      expect(state.nodeTokenHash?.equals(hashOpaqueToken(nodeToken))).toBe(true);

      const replay = await app.inject({ method: "POST", url: "/nodes/enroll", payload: { enrollmentToken, agentVersion: "1.0.0" } });
      expect(replay.statusCode).toBe(401);
      const deniedEnrollmentAudit = auditRows.find((row) => row[3] === "nodes.enroll.denied");
      expect(deniedEnrollmentAudit).toBeDefined();
      expect(JSON.stringify(deniedEnrollmentAudit)).not.toContain(enrollmentToken);

      const heartbeat = await app.inject({ method: "POST", url: "/nodes/heartbeat", headers: { authorization: `Bearer ${nodeToken}` }, payload: { agentVersion: "1.0.0", cpuPercent: 12.5, memoryUsedMb: 512, memoryTotalMb: 2048 } });
      expect(heartbeat.statusCode).toBe(200);
      expect(heartbeat.json()).toEqual({ ok: true });
      expect(state.heartbeatSeen).toBe(true);

      const revoked = await app.inject({ method: "POST", url: `/admin/nodes/${state.nodeId}/revoke`, headers: ownerHeaders, payload: {} });
      expect(revoked.statusCode).toBe(200);
      expect(revoked.json()).toEqual({ ok: true });
      const rejectedHeartbeat = await app.inject({ method: "POST", url: "/nodes/heartbeat", headers: { authorization: `Bearer ${nodeToken}` }, payload: { agentVersion: "1.0.0" } });
      expect(rejectedHeartbeat.statusCode).toBe(401);
      expect(auditRows.length).toBeGreaterThanOrEqual(3);
    } finally {
      await app.close();
    }
  });
});
