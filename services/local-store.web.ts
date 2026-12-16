export type LocalLogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";
export type LocalBotLog = { id: number; botId: string; level: LocalLogLevel; message: string; createdAt: string };

const nativeOnly = () => new Error("Esta operación requiere el almacenamiento seguro nativo de Android/iOS.");

export async function initializeLocalStore(): Promise<void> { throw nativeOnly(); }
export async function getLocalSetting<T>(_key: string): Promise<T | undefined> { return undefined; }
export async function setLocalSetting(_key: string, _value: unknown): Promise<void> { throw nativeOnly(); }
export async function appendBotLog(_input: { botId: string; level: LocalLogLevel; message: string }): Promise<void> { throw nativeOnly(); }
export async function listBotLogs(_botId: string, _limit = 100): Promise<LocalBotLog[]> { return []; }
export async function clearBotLogs(_botId: string): Promise<void> { throw nativeOnly(); }
export async function setBotSecret(_botId: string, _name: string, _value: string): Promise<void> { throw nativeOnly(); }
export async function getBotSecret(_botId: string, _name: string): Promise<string | null> { return null; }
export async function deleteBotSecret(_botId: string, _name: string): Promise<void> { throw nativeOnly(); }
