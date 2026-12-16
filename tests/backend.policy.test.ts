import { describe, expect, it } from "vitest";
import { sanitizeAuditMetadata } from "../backend/src/audit";
import { assertPasswordShape, hashOpaqueToken, hashPassword, issueOpaqueToken, verifyPassword } from "../backend/src/security";
import { grantSchema, isGrantWithinPolicy, maxGrantForRole, registerSchema } from "../backend/src/validation";

describe("credit grant policy", () => {
  it("caps owner and sub-admin grants at their per-transfer limit", () => {
    expect(maxGrantForRole("OWNER")).toBe(10_000);
    expect(maxGrantForRole("SUB_ADMIN")).toBe(1_000);
    expect(maxGrantForRole("USER")).toBe(0);
  });

  it("enforces positive integer amounts and the sub-admin daily cap", () => {
    expect(isGrantWithinPolicy({ role: "SUB_ADMIN", amount: 100, grantedToday: 100, dailyCap: 200 })).toBe(true);
    expect(isGrantWithinPolicy({ role: "SUB_ADMIN", amount: 101, grantedToday: 100, dailyCap: 200 })).toBe(false);
    expect(isGrantWithinPolicy({ role: "SUB_ADMIN", amount: 0, grantedToday: 0, dailyCap: 200 })).toBe(false);
    expect(isGrantWithinPolicy({ role: "SUB_ADMIN", amount: 5, grantedToday: 0, dailyCap: null })).toBe(false);
    expect(isGrantWithinPolicy({ role: "OWNER", amount: 10_000, grantedToday: 99_000, dailyCap: null })).toBe(true);
  });

  it("rejects zero, fractional and over-limit grants before database work", () => {
    expect(grantSchema.safeParse({ username: "miku_user", amount: 0 }).success).toBe(false);
    expect(grantSchema.safeParse({ username: "miku_user", amount: 1.5 }).success).toBe(false);
    expect(grantSchema.safeParse({ username: "miku_user", amount: 10_001 }).success).toBe(false);
  });
});

describe("registration", () => {
  it("reserves the owner bootstrap username", () => {
    expect(registerSchema.safeParse({ username: "SebasMD", password: "A-long-valid-password-77" }).success).toBe(false);
    expect(registerSchema.safeParse({ username: "ordinary_user", password: "A-long-valid-password-77" }).success).toBe(true);
  });
});

describe("credential handling", () => {
  it("rejects weak and bcrypt-oversized passwords", () => {
    expect(() => assertPasswordShape("short")).toThrow();
    expect(() => assertPasswordShape("x".repeat(73))).toThrow();
    expect(() => assertPasswordShape("correct horse battery staple")).not.toThrow();
  });

  it("hashes passwords and compares only against the hash", async () => {
    const hash = await hashPassword("A-long-valid-password-77");
    expect(hash).not.toContain("A-long-valid-password-77");
    expect(await verifyPassword("A-long-valid-password-77", hash)).toBe(true);
    expect(await verifyPassword("different-password-77", hash)).toBe(false);
  });

  it("issues refresh secrets whose persisted form is a digest", () => {
    const token = issueOpaqueToken();
    const digest = hashOpaqueToken(token);
    expect(token.length).toBeGreaterThan(40);
    expect(digest).toHaveLength(32);
    expect(digest.toString("base64url")).not.toBe(token);
  });
});

describe("audit redaction", () => {
  it("drops secret-bearing keys and bounds user-controlled text", () => {
    const clean = sanitizeAuditMetadata({ username: "Pollito", password: "do-not-store", github_token: "hidden", reason: "x".repeat(700) });
    expect(clean).toEqual({ username: "Pollito", reason: "x".repeat(500) });
  });

  it("redacts sensitive keys recursively inside objects and arrays", () => {
    const clean = sanitizeAuditMetadata({
      details: { sessionId: "private", note: "safe", items: [{ password: "hidden", value: "kept" }, { nested: { api_key: "hidden", label: "ok" } }] },
    });
    expect(clean).toEqual({ details: { note: "safe", items: [{ value: "kept" }, { nested: { label: "ok" } }] } });
  });
});
