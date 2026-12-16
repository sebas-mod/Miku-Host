export type BotExecutionMode = "LOCAL" | "VPS";
export type BotRuntimeState = "STOPPED" | "STARTING" | "ONLINE" | "STOPPING" | "ERROR" | "UNAVAILABLE";
export type BotStatus = {
  botId: string;
  mode: BotExecutionMode;
  state: BotRuntimeState;
  updatedAt: string;
  message?: string;
};
export type BotLog = { id: string; botId: string; level: "DEBUG" | "INFO" | "WARN" | "ERROR"; message: string; createdAt: string };
export type BotStartupConfig = {
  nodeVersion: string;
  entryFile: string;
  installCommand: string;
  startCommand: string;
  autoRestart: boolean;
  memoryLimitMb: number;
  environment: Record<string, string>;
};

export class BotRunnerError extends Error {
  constructor(message: string, public readonly code: "LOCAL_RUNTIME_UNAVAILABLE" | "REMOTE_API_UNAVAILABLE" | "BOT_NOT_FOUND" | "PERMISSION_DENIED") {
    super(message);
    this.name = "BotRunnerError";
  }
}

/** Shared contract used by UI/application flows; implementations may report unavailable, never fabricated online state. */
export interface BotRunner {
  readonly mode: BotExecutionMode;
  getStatus(botId: string): Promise<BotStatus>;
  start(botId: string): Promise<BotStatus>;
  stop(botId: string): Promise<BotStatus>;
  restart(botId: string): Promise<BotStatus>;
  getLogs(botId: string, limit?: number): Promise<BotLog[]>;
  saveStartupConfig(botId: string, config: BotStartupConfig): Promise<void>;
}

const localUnavailable = () => new BotRunnerError(
  "El runner local permanece deshabilitado hasta verificar en un APK nativo el runtime Node compatible, Baileys y el servicio foreground.",
  "LOCAL_RUNTIME_UNAVAILABLE",
);

const remoteUnavailable = () => new BotRunnerError(
  "El agente VPS solo reporta salud. La ejecución remota requiere tareas tipadas, aislamiento por bot y pruebas en un VPS.",
  "REMOTE_API_UNAVAILABLE",
);

export class LocalRunner implements BotRunner {
  readonly mode = "LOCAL" as const;
  getStatus(_botId: string): Promise<BotStatus> { return Promise.reject(localUnavailable()); }
  start(_botId: string): Promise<BotStatus> { return Promise.reject(localUnavailable()); }
  stop(_botId: string): Promise<BotStatus> { return Promise.reject(localUnavailable()); }
  restart(_botId: string): Promise<BotStatus> { return Promise.reject(localUnavailable()); }
  getLogs(_botId: string, _limit?: number): Promise<BotLog[]> { return Promise.reject(localUnavailable()); }
  saveStartupConfig(_botId: string, _config: BotStartupConfig): Promise<void> { return Promise.reject(localUnavailable()); }
}

/** Fail-closed adapter for the shared runner contract; no bot task API is available yet. */
export class RemoteRunner implements BotRunner {
  readonly mode = "VPS" as const;
  getStatus(_botId: string): Promise<BotStatus> { return Promise.reject(remoteUnavailable()); }
  start(_botId: string): Promise<BotStatus> { return Promise.reject(remoteUnavailable()); }
  stop(_botId: string): Promise<BotStatus> { return Promise.reject(remoteUnavailable()); }
  restart(_botId: string): Promise<BotStatus> { return Promise.reject(remoteUnavailable()); }
  getLogs(_botId: string, _limit?: number): Promise<BotLog[]> { return Promise.reject(remoteUnavailable()); }
  saveStartupConfig(_botId: string, _config: BotStartupConfig): Promise<void> { return Promise.reject(remoteUnavailable()); }
}
