import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type MikuRole = "OWNER" | "SUB_ADMIN" | "USER";

export type MikuUser = {
  id: string;
  username: string;
  displayName?: string;
  email?: string | null;
  role: MikuRole;
  status?: "ACTIVE" | "SUSPENDED";
  mustChangePassword: boolean;
  balanceMk?: number;
  createdAt?: string;
};

export type MikuTransaction = {
  transactionId: string;
  kind: string;
  amountMk?: number;
  reason?: string | null;
  createdAt: string;
  createdBy?: string | null;
  actorUsername?: string | null;
  entryCount?: number;
  entries?: Array<{ accountType: string; username?: string | null; amountMk: number }>;
};

export type MikuAdminUser = Pick<MikuUser, "id" | "username" | "displayName" | "role" | "status" | "createdAt" | "balanceMk">;
export type MikuSubAdmin = {
  id: string;
  username: string;
  displayName: string;
  dailyGrantCap: number;
  permissions: Array<"GRANT_CREDITS" | "VIEW_USERS" | "SUSPEND_BOTS">;
  createdAt: string;
};
export type MikuAdminOverview = { userCount: number; subAdminCount: number; creditsGrantedTodayMk: number };
export type MikuNodeStatus = "PENDING" | "CONNECTED" | "DISCONNECTED" | "REVOKED";
export type MikuNode = {
  id: string;
  name: string;
  status: MikuNodeStatus;
  agentVersion: string | null;
  lastHeartbeatAt: string | null;
  cpuPercent: number | null;
  memoryUsedMb: number | null;
  memoryTotalMb: number | null;
  createdAt: string;
};
export type MikuNodeEnrollment = { enrollmentToken: string; expiresAt: string };
export type MikuHostBotCredential = {
  id: string;
  name: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};
export type MikuHostBotEnrollment = { enrollmentToken: string; expiresAt: string };
export type MikuAuditEvent = {
  id: number;
  requestId: string;
  actorUserId?: string | null;
  actorRole?: MikuRole | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  result: "OK" | "DENIED" | "ERROR";
  metadata?: Record<string, unknown>;
  createdAt: string;
};

export type MikuApiErrorBody = { error?: string; code?: string; requestId?: string };

export class MikuApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "MikuApiError";
  }
}

type TokenResponse = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  mustChangePassword: boolean;
  user: { id: string; role: MikuRole };
};

type ApiStorage = {
  persistent: boolean;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
};

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  authenticated?: boolean;
};

const REFRESH_TOKEN_KEY = "miku_host.refresh_token.v1";
const DEVICE_ID_KEY = "miku_host.device_id.v1";
const REMEMBERED_USERNAME_KEY = "miku_host.remembered_username.v1";

export const DEFAULT_MIKU_API_BASE_URL = "https://miku-host-api.onrender.com";

const nativeSecureStorage: ApiStorage = {
  persistent: Platform.OS !== "web",
  getItem: (key) => Platform.OS === "web" ? Promise.resolve(null) : SecureStore.getItemAsync(key),
  setItem: async (key, value) => {
    if (Platform.OS !== "web") await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  deleteItem: async (key) => {
    if (Platform.OS !== "web") await SecureStore.deleteItemAsync(key);
  },
};

export function resolveMikuApiBaseUrl(publicEnvValue: unknown, expoExtraValue: unknown): string {
  for (const value of [publicEnvValue, expoExtraValue]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return DEFAULT_MIKU_API_BASE_URL;
}

function configuredApiUrl(): string {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  return resolveMikuApiBaseUrl(process.env.EXPO_PUBLIC_MIKU_API_BASE_URL, extra?.mikuApiBaseUrl);
}

function baseUrlFrom(raw: string): string {
  const input = raw.trim();
  if (!input) throw new MikuApiError("La URL del backend Miku no está configurada.", "API_NOT_CONFIGURED", 0);
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new MikuApiError("La URL configurada para el backend no es válida.", "API_URL_INVALID", 0);
  }
  const isDev = typeof __DEV__ !== "undefined" && __DEV__;
  const localHosts = new Set(["localhost", "127.0.0.1", "10.0.2.2"]);
  const localHttpAllowed = isDev && parsed.protocol === "http:" && localHosts.has(parsed.hostname);
  if (parsed.protocol !== "https:" && !localHttpAllowed) {
    throw new MikuApiError("El backend debe usar HTTPS fuera del desarrollo local.", "HTTPS_REQUIRED", 0);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new MikuApiError("La URL del backend no puede incluir credenciales, consulta ni fragmento.", "API_URL_INVALID", 0);
  }
  return parsed.toString().replace(/\/+$/, "");
}

function decodeError(text: string, status: number): MikuApiError {
  let body: MikuApiErrorBody = {};
  try { body = JSON.parse(text) as MikuApiErrorBody; } catch { /* non-JSON proxy response */ }
  return new MikuApiError(
    typeof body.error === "string" ? body.error : `Error de API (${status}).`,
    typeof body.code === "string" ? body.code : "HTTP_ERROR",
    status,
    typeof body.requestId === "string" ? body.requestId : undefined,
  );
}

export class MikuApiClient {
  private accessToken: string | null = null;
  private refreshTokenInMemory: string | null = null;
  private deviceIdInMemory: string | null = null;
  private refreshInFlight: Promise<boolean> | null = null;

  constructor(
    private readonly baseUrl = configuredApiUrl(),
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
    private readonly storage: ApiStorage = nativeSecureStorage,
  ) {}

  get isConfigured(): boolean {
    try { baseUrlFrom(this.baseUrl); return true; } catch { return false; }
  }

  async getRememberedUsername(): Promise<string> {
    if (!this.storage.persistent) return "";
    return (await this.storage.getItem(REMEMBERED_USERNAME_KEY))?.trim() ?? "";
  }

  private async saveRememberedUsername(username: string, remember: boolean): Promise<void> {
    if (!this.storage.persistent) return;
    if (remember) await this.storage.setItem(REMEMBERED_USERNAME_KEY, username.trim());
    else await this.storage.deleteItem(REMEMBERED_USERNAME_KEY);
  }

  private async send(path: string, options: RequestOptions, accessToken?: string): Promise<Response> {
    const base = baseUrlFrom(this.baseUrl);
    const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    let response: Response;
    try {
      response = await this.fetcher(new URL(path.replace(/^\//, ""), `${base}/`), {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new MikuApiError("No se pudo conectar con el backend Miku.", "NETWORK_ERROR", 0);
    }
    return response;
  }

  private async readResponse<T>(response: Response): Promise<T> {
    const text = await response.text();
    if (!response.ok) throw decodeError(text, response.status);
    if (!text) return undefined as T;
    try { return JSON.parse(text) as T; } catch {
      throw new MikuApiError("El backend devolvió una respuesta inválida.", "INVALID_RESPONSE", response.status);
    }
  }

  private async storedRefreshToken(): Promise<string | null> {
    if (this.refreshTokenInMemory) return this.refreshTokenInMemory;
    if (!this.storage.persistent) return null;
    return this.storage.getItem(REFRESH_TOKEN_KEY);
  }

  private async saveTokenResponse(tokens: TokenResponse, remember: boolean): Promise<void> {
    this.accessToken = tokens.accessToken;
    this.refreshTokenInMemory = tokens.refreshToken;
    if (remember && this.storage.persistent) await this.storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    else if (!remember && this.storage.persistent) await this.storage.deleteItem(REFRESH_TOKEN_KEY);
  }

  private async getDeviceId(): Promise<string> {
    if (this.deviceIdInMemory) return this.deviceIdInMemory;
    const stored = this.storage.persistent ? await this.storage.getItem(DEVICE_ID_KEY) : null;
    if (stored) {
      this.deviceIdInMemory = stored;
      return stored;
    }
    const deviceId = Crypto.randomUUID();
    this.deviceIdInMemory = deviceId;
    if (this.storage.persistent) await this.storage.setItem(DEVICE_ID_KEY, deviceId);
    return deviceId;
  }

  private async performRefresh(): Promise<boolean> {
    const refreshToken = await this.storedRefreshToken();
    if (!refreshToken) return false;
    try {
      const response = await this.send("/auth/refresh", { method: "POST", body: { refreshToken } });
      if (response.status === 401) {
        await this.clearSession();
        return false;
      }
      const tokens = await this.readResponse<TokenResponse>(response);
      await this.saveTokenResponse(tokens, this.storage.persistent);
      return true;
    } catch (error) {
      if (error instanceof MikuApiError && error.status === 401) {
        await this.clearSession();
        return false;
      }
      throw error;
    }
  }

  private async refreshSession(): Promise<boolean> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.performRefresh().finally(() => { this.refreshInFlight = null; });
    }
    return this.refreshInFlight;
  }

  private async ensureAccessToken(): Promise<string | null> {
    if (this.accessToken) return this.accessToken;
    return await this.refreshSession() ? this.accessToken : null;
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const authenticated = options.authenticated ?? false;
    const accessToken = authenticated ? await this.ensureAccessToken() : null;
    if (authenticated && !accessToken) throw new MikuApiError("Inicia sesión para continuar.", "UNAUTHENTICATED", 401);
    let response = await this.send(path, options, accessToken ?? undefined);
    if (authenticated && response.status === 401) {
      const refreshed = await this.refreshSession();
      if (!refreshed || !this.accessToken) {
        await this.clearSession();
        throw decodeError(await response.text(), 401);
      }
      response = await this.send(path, options, this.accessToken);
      if (response.status === 401) await this.clearSession();
    }
    return this.readResponse<T>(response);
  }

  async login(username: string, password: string, remember = true): Promise<{ user: TokenResponse["user"]; mustChangePassword: boolean }> {
    const deviceId = await this.getDeviceId();
    const tokens = await this.request<TokenResponse>("/auth/login", {
      method: "POST",
      body: { username: username.trim(), password, deviceId, deviceName: Platform.OS === "android" ? "Android" : Platform.OS },
    });
    await this.saveTokenResponse(tokens, remember);
    await this.saveRememberedUsername(username, remember);
    return { user: tokens.user, mustChangePassword: tokens.mustChangePassword };
  }

  async register(input: { username: string; displayName: string; email?: string; password: string }, remember = true): Promise<{ user: TokenResponse["user"]; mustChangePassword: boolean }> {
    const deviceId = await this.getDeviceId();
    const tokens = await this.request<TokenResponse>("/auth/register", {
      method: "POST",
      body: { ...input, username: input.username.trim(), displayName: input.displayName.trim(), deviceId, deviceName: Platform.OS === "android" ? "Android" : Platform.OS },
    });
    await this.saveTokenResponse(tokens, remember);
    await this.saveRememberedUsername(input.username, remember);
    return { user: tokens.user, mustChangePassword: tokens.mustChangePassword };
  }

  async restoreSession(): Promise<MikuUser | null> {
    if (this.accessToken) return this.getMe();
    if (!await this.refreshSession()) return null;
    return this.getMe();
  }

  async getMe(): Promise<MikuUser> {
    return this.request<MikuUser>("/me", { authenticated: true });
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const response = await this.request<{ accessToken: string }>("/auth/change-password", {
      method: "POST", body: { currentPassword, newPassword }, authenticated: true,
    });
    this.accessToken = response.accessToken;
  }

  async logout(): Promise<void> {
    try {
      if (!this.accessToken) await this.ensureAccessToken();
      if (this.accessToken) await this.request<void>("/auth/logout", { method: "POST", authenticated: true });
    } finally {
      await this.clearSession();
    }
  }

  async clearSession(): Promise<void> {
    this.accessToken = null;
    this.refreshTokenInMemory = null;
    if (this.storage.persistent) await this.storage.deleteItem(REFRESH_TOKEN_KEY);
  }

  async getBalance(): Promise<number> {
    const result = await this.request<{ balanceMk: number }>("/credits/balance", { authenticated: true });
    return Number(result.balanceMk);
  }

  async listTransactions(limit = 20, offset = 0): Promise<MikuTransaction[]> {
    const query = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, Math.floor(limit)))), offset: String(Math.max(0, Math.min(10000, Math.floor(offset)))) });
    const result = await this.request<{ transactions: MikuTransaction[] }>(`/credits/transactions?${query.toString()}`, { authenticated: true });
    return result.transactions;
  }

  async listAdminTransactions(options: { username?: string; kind?: string; limit?: number; offset?: number } = {}): Promise<MikuTransaction[]> {
    const query = new URLSearchParams();
    if (options.username) query.set("username", options.username);
    if (options.kind) query.set("kind", options.kind);
    query.set("limit", String(Math.max(1, Math.min(100, Math.floor(options.limit ?? 20)))));
    query.set("offset", String(Math.max(0, Math.min(10000, Math.floor(options.offset ?? 0)))));
    const result = await this.request<{ transactions: MikuTransaction[] }>(`/admin/credits/transactions?${query.toString()}`, { authenticated: true });
    return result.transactions;
  }

  async listAdminUsers(limit = 50): Promise<MikuAdminUser[]> {
    const query = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, Math.floor(limit)))) });
    const result = await this.request<{ users: MikuAdminUser[] }>(`/admin/users?${query.toString()}`, { authenticated: true });
    return result.users;
  }

  async getAdminOverview(): Promise<MikuAdminOverview> {
    return this.request("/admin/overview", { authenticated: true });
  }

  async listSubAdmins(): Promise<MikuSubAdmin[]> {
    const result = await this.request<{ admins: MikuSubAdmin[] }>("/admin/sub-admins", { authenticated: true });
    return result.admins;
  }

  async assignSubAdmin(input: { username: string; permissions: MikuSubAdmin["permissions"]; dailyGrantCap?: number }): Promise<{ ok: boolean; userId: string; permissions: MikuSubAdmin["permissions"]; dailyGrantCap: number }> {
    return this.request("/admin/sub-admins", { method: "POST", body: input, authenticated: true });
  }

  async removeSubAdmin(userId: string): Promise<{ ok: boolean }> {
    return this.request(`/admin/sub-admins/${encodeURIComponent(userId)}`, { method: "DELETE", authenticated: true });
  }

  async listAdminNodes(): Promise<MikuNode[]> {
    const result = await this.request<{ nodes: MikuNode[] }>("/admin/nodes", { authenticated: true });
    return result.nodes;
  }

  async createNodeEnrollment(name: string): Promise<MikuNodeEnrollment> {
    return this.request("/admin/nodes/enrollments", {
      method: "POST", body: { name: name.trim() }, authenticated: true,
    });
  }

  async revokeNode(nodeId: string): Promise<{ ok: boolean }> {
    return this.request(`/admin/nodes/${encodeURIComponent(nodeId)}/revoke`, {
      method: "POST", body: {}, authenticated: true,
    });
  }

  async listHostBotCredentials(): Promise<MikuHostBotCredential[]> {
    const result = await this.request<{ credentials: MikuHostBotCredential[] }>("/admin/host-bot/credentials", { authenticated: true });
    return result.credentials;
  }

  async createHostBotEnrollment(name: string): Promise<MikuHostBotEnrollment> {
    return this.request("/admin/host-bot/enrollments", {
      method: "POST", body: { name: name.trim() }, authenticated: true,
    });
  }

  async revokeHostBotCredential(credentialId: string): Promise<{ ok: boolean }> {
    return this.request(`/admin/host-bot/credentials/${encodeURIComponent(credentialId)}/revoke`, {
      method: "POST", authenticated: true,
    });
  }

  async grantCredits(input: { username: string; amount: number; reason?: string }, idempotencyKey = Crypto.randomUUID()): Promise<{ ok: boolean; duplicate?: boolean; transactionId: string; amountMk: number; balanceMk: number }> {
    return this.request("/admin/credits/grant", {
      method: "POST", body: input, headers: { "Idempotency-Key": idempotencyKey }, authenticated: true,
    });
  }

  async listAdminAudit(limit = 100): Promise<MikuAuditEvent[]> {
    const query = new URLSearchParams({ limit: String(Math.max(1, Math.min(500, Math.floor(limit)))) });
    const result = await this.request<{ events: MikuAuditEvent[] }>(`/admin/audit?${query.toString()}`, { authenticated: true });
    return result.events;
  }

  async adjustCredits(input: { username: string; direction: "CREDIT" | "DEBIT"; amount: number; reason: string }, idempotencyKey = Crypto.randomUUID()): Promise<{ ok: boolean; duplicate?: boolean; transactionId: string; amountMk: number; balanceMk: number }> {
    return this.request("/admin/credits/adjust", {
      method: "POST", body: input, headers: { "Idempotency-Key": idempotencyKey }, authenticated: true,
    });
  }

  async claimDailyReward(): Promise<unknown> {
    return this.request("/credits/daily-reward", { method: "POST", body: {}, authenticated: true });
  }
}

export const mikuApi = new MikuApiClient();
