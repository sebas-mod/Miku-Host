import { describe, expect, it, vi } from "vitest";
import { DEFAULT_MIKU_API_BASE_URL, MikuApiClient, MikuApiError, resolveMikuApiBaseUrl } from "../lib/miku-api/client";

vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000000" }));
vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

type Store = { persistent: boolean; getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; deleteItem(key: string): Promise<void> };
function memoryStore(): Store & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    persistent: true,
    values,
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    deleteItem: async (key) => { values.delete(key); },
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("MikuApiClient", () => {
  it("uses the Render API fallback when Expo Web has no manifest extra and preserves public overrides", () => {
    expect(resolveMikuApiBaseUrl(undefined, undefined)).toBe(DEFAULT_MIKU_API_BASE_URL);
    expect(resolveMikuApiBaseUrl(undefined, " https://configured.example.test ")).toBe("https://configured.example.test");
    expect(resolveMikuApiBaseUrl("https://override.example.test", "https://configured.example.test")).toBe("https://override.example.test");
    expect(new MikuApiClient().isConfigured).toBe(true);
  });

  it("guarda el refresh token en el almacenamiento seguro y lo rota al renovar sesión", async () => {
    const storage = memoryStore();
    const calls: Array<{ url: string; authorization?: string; body?: string }> = [];
    let meCalls = 0;
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, authorization: headers.get("Authorization") ?? undefined, body: typeof init?.body === "string" ? init.body : undefined });
      if (url.endsWith("/auth/login")) return json({ accessToken: "access-1", refreshToken: "refresh-1", tokenType: "Bearer", expiresIn: 900, mustChangePassword: false, user: { id: "u1", role: "USER" } });
      if (url.endsWith("/auth/refresh")) return json({ accessToken: "access-2", refreshToken: "refresh-2", tokenType: "Bearer", expiresIn: 900, mustChangePassword: false, user: { id: "u1", role: "USER" } });
      if (url.endsWith("/me")) {
        meCalls += 1;
        return meCalls === 1 ? json({ error: "expired", code: "INVALID_SESSION" }, 401) : json({ id: "u1", username: "pollito", role: "USER", mustChangePassword: false });
      }
      return json({ error: "not found" }, 404);
    };
    const client = new MikuApiClient("https://api.example.test", fetcher, storage);
    await client.login("pollito", "a-test-password", true);
    expect(storage.values.get("miku_host.refresh_token.v1")).toBe("refresh-1");
    expect(storage.values.get("miku_host.remembered_username.v1")).toBe("pollito");
    expect(await client.getRememberedUsername()).toBe("pollito");
    expect([...storage.values.values()]).not.toContain("a-test-password");
    const user = await client.getMe();
    expect(user.username).toBe("pollito");
    expect(calls.filter((call) => call.url.endsWith("/me")).map((call) => call.authorization)).toEqual(["Bearer access-1", "Bearer access-2"]);
    expect(JSON.parse(calls.find((call) => call.url.endsWith("/auth/refresh"))?.body ?? "{}")).toEqual({ refreshToken: "refresh-1" });
    expect(storage.values.get("miku_host.refresh_token.v1")).toBe("refresh-2");
  });

  it("no conserva usuario ni refresh token si Recordarme está desactivado", async () => {
    const storage = memoryStore();
    storage.values.set("miku_host.remembered_username.v1", "usuario-anterior");
    const fetcher: typeof fetch = async (input) => String(input).endsWith("/auth/login")
      ? json({ accessToken: "access-once", refreshToken: "refresh-once", tokenType: "Bearer", expiresIn: 900, mustChangePassword: false, user: { id: "u1", role: "USER" } })
      : json({ error: "not found" }, 404);
    const client = new MikuApiClient("https://api.example.test", fetcher, storage);
    await client.login("usuario-nuevo", "a-never-store-this-password", false);
    expect(storage.values.has("miku_host.refresh_token.v1")).toBe(false);
    expect(storage.values.has("miku_host.remembered_username.v1")).toBe(false);
    expect([...storage.values.values()]).not.toContain("a-never-store-this-password");
  });

  it("rechaza credenciales de URL y obliga HTTPS fuera de localhost en desarrollo", async () => {
    const client = new MikuApiClient("http://api.example.test", fetch);
    await expect(client.login("user", "password")).rejects.toMatchObject({ code: "HTTPS_REQUIRED" });
  });

  it("reporta el API sin configurar con un error accionable", async () => {
    const client = new MikuApiClient("", fetch, memoryStore());
    await expect(client.login("user", "password")).rejects.toMatchObject({ code: "API_NOT_CONFIGURED" });
  });

  it("llama a las rutas de Owner con bearer y usa una clave de idempotencia estable", async () => {
    const calls: Array<{ url: string; method: string; authorization?: string; idempotencyKey?: string; body?: string }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, method: init?.method ?? "GET", authorization: headers.get("Authorization") ?? undefined, idempotencyKey: headers.get("Idempotency-Key") ?? undefined, body: typeof init?.body === "string" ? init.body : undefined });
      if (url.endsWith("/auth/login")) return json({ accessToken: "owner-access", refreshToken: "owner-refresh", tokenType: "Bearer", expiresIn: 900, mustChangePassword: false, user: { id: "owner-1", role: "OWNER" } });
      if (url.endsWith("/admin/overview")) return json({ userCount: 8, subAdminCount: 2, creditsGrantedTodayMk: 150 });
      if (url.endsWith("/admin/sub-admins") && init?.method === "GET") return json({ admins: [{ id: "admin-1", username: "mod", displayName: "Mod", dailyGrantCap: 200, permissions: ["VIEW_USERS"], createdAt: "2026-12-16T00:00:00.000Z" }] });
      if (url.endsWith("/admin/sub-admins") && init?.method === "POST") return json({ ok: true, userId: "admin-1", permissions: ["VIEW_USERS"], dailyGrantCap: 200 });
      if (url.endsWith("/admin/sub-admins/admin-1") && init?.method === "DELETE") return new Response(null, { status: 204 });
      if (url.endsWith("/admin/credits/grant")) return json({ ok: true, transactionId: "txn-1", amountMk: 50, balanceMk: 250 });
      return json({ error: "not found" }, 404);
    };
    const client = new MikuApiClient("https://api.example.test", fetcher, memoryStore());

    await client.login("owner", "secure-test-password");
    await expect(client.getAdminOverview()).resolves.toEqual({ userCount: 8, subAdminCount: 2, creditsGrantedTodayMk: 150 });
    await expect(client.listSubAdmins()).resolves.toHaveLength(1);
    await client.assignSubAdmin({ username: "mod", permissions: ["VIEW_USERS"], dailyGrantCap: 200 });
    await client.removeSubAdmin("admin-1");
    await client.grantCredits({ username: "pollito", amount: 50, reason: "recompensa" }, "grant-request-000001");

    expect(calls.filter((call) => call.url.includes("/admin/") && !call.url.endsWith("/auth/login")).every((call) => call.authorization === "Bearer owner-access")).toBe(true);
    const grant = calls.find((call) => call.url.endsWith("/admin/credits/grant"));
    expect(grant?.idempotencyKey).toBe("grant-request-000001");
    expect(JSON.parse(grant?.body ?? "{}")).toEqual({ username: "pollito", amount: 50, reason: "recompensa" });
  });

  it("consulta nodos y emite/revoca enrolamientos sólo con la sesión Owner", async () => {
    const calls: Array<{ url: string; method: string; authorization?: string; body?: string }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, method: init?.method ?? "GET", authorization: headers.get("Authorization") ?? undefined, body: typeof init?.body === "string" ? init.body : undefined });
      if (url.endsWith("/auth/login")) return json({ accessToken: "owner-access", refreshToken: "owner-refresh", tokenType: "Bearer", expiresIn: 900, mustChangePassword: false, user: { id: "owner-1", role: "OWNER" } });
      if (url.endsWith("/admin/nodes") && init?.method === "GET") return json({ nodes: [{ id: "node-1", name: "VPS principal", status: "CONNECTED", agentVersion: "0.1.0", lastHeartbeatAt: "2026-12-16T11:00:00.000Z", cpuPercent: 18.5, memoryUsedMb: 512, memoryTotalMb: 2048, createdAt: "2026-12-16T10:00:00.000Z" }] });
      if (url.endsWith("/admin/nodes/enrollments")) return json({ enrollmentToken: "one-time-enrollment", expiresAt: "2026-12-16T11:10:00.000Z" });
      if (url.endsWith("/admin/nodes/node-1/revoke")) return json({ ok: true });
      return json({ error: "not found" }, 404);
    };
    const client = new MikuApiClient("https://api.example.test", fetcher, memoryStore());
    await client.login("owner", "secure-test-password");

    await expect(client.listAdminNodes()).resolves.toMatchObject([{ id: "node-1", status: "CONNECTED", cpuPercent: 18.5 }]);
    await expect(client.createNodeEnrollment(" VPS nuevo ")).resolves.toEqual({ enrollmentToken: "one-time-enrollment", expiresAt: "2026-12-16T11:10:00.000Z" });
    await expect(client.revokeNode("node-1")).resolves.toEqual({ ok: true });

    expect(calls.filter((call) => call.url.includes("/admin/nodes")).every((call) => call.authorization === "Bearer owner-access")).toBe(true);
    expect(JSON.parse(calls.find((call) => call.url.endsWith("/admin/nodes/enrollments"))?.body ?? "{}")).toEqual({ name: "VPS nuevo" });
    expect(calls.find((call) => call.url.endsWith("/admin/nodes/node-1/revoke"))?.method).toBe("POST");
  });
});
