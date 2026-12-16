import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type LocalLogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";
export type LocalBotLog = { id: number; botId: string; level: LocalLogLevel; message: string; createdAt: string };

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function database(): Promise<SQLite.SQLiteDatabase> {
  if (Platform.OS === "web") throw new Error("El almacenamiento SQLite de Miku requiere un dispositivo nativo.");
  if (!databasePromise) databasePromise = SQLite.openDatabaseAsync("miku-host.db");
  return databasePromise;
}

function assertSafeSettingKey(key: string): void {
  if (!/^[a-z][a-z0-9_.-]{0,79}$/i.test(key)) throw new Error("Clave de ajuste inválida.");
  if (/(token|secret|password|credential|pairing|auth|session)/i.test(key)) {
    throw new Error("Los secretos y datos de sesión no se guardan en SQLite.");
  }
}

function redactLog(message: string): string {
  return message
    .replace(/(authorization\s*[:=]\s*bearer\s+)[^\s,;]+/gi, "$1[redacted]")
    .replace(/\b(password|token|secret|access[_-]?key|refresh[_-]?token)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/(pairing|linking|verification)\s+(code\s*[:=]?\s*)[A-Z0-9-]{6,12}/gi, "$1 $2[redacted]")
    .slice(0, 4000);
}

export async function initializeLocalStore(): Promise<void> {
  const db = await database();
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS local_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bot_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bot_id TEXT NOT NULL,
      level TEXT NOT NULL CHECK (level IN ('DEBUG','INFO','WARN','ERROR')),
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bot_logs_bot_date ON bot_logs(bot_id, created_at DESC);
    PRAGMA user_version = 1;
  `);
}

export async function getLocalSetting<T>(key: string): Promise<T | undefined> {
  assertSafeSettingKey(key);
  await initializeLocalStore();
  const db = await database();
  const row = await db.getFirstAsync<{ value_json: string }>("SELECT value_json FROM local_settings WHERE key = ?", key);
  if (!row) return undefined;
  return JSON.parse(row.value_json) as T;
}

export async function setLocalSetting(key: string, value: unknown): Promise<void> {
  assertSafeSettingKey(key);
  const serialized = JSON.stringify(value);
  if (typeof serialized !== "string" || serialized.length > 16000) throw new Error("El ajuste local es inválido o demasiado grande.");
  await initializeLocalStore();
  const db = await database();
  await db.runAsync(
    `INSERT INTO local_settings(key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    key, serialized, new Date().toISOString(),
  );
}

export async function appendBotLog(input: { botId: string; level: LocalLogLevel; message: string }): Promise<void> {
  if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(input.botId)) throw new Error("Identificador de bot inválido.");
  if (!(["DEBUG", "INFO", "WARN", "ERROR"] as string[]).includes(input.level)) throw new Error("Nivel de log inválido.");
  await initializeLocalStore();
  const db = await database();
  await db.runAsync("INSERT INTO bot_logs(bot_id, level, message, created_at) VALUES (?, ?, ?, ?)", input.botId, input.level, redactLog(input.message), new Date().toISOString());
}

export async function listBotLogs(botId: string, limit = 100): Promise<LocalBotLog[]> {
  if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(botId)) throw new Error("Identificador de bot inválido.");
  await initializeLocalStore();
  const db = await database();
  return db.getAllAsync<LocalBotLog>(
    "SELECT id, bot_id AS botId, level, message, created_at AS createdAt FROM bot_logs WHERE bot_id = ? ORDER BY id DESC LIMIT ?",
    botId, Math.max(1, Math.min(500, Math.floor(limit))),
  );
}

export async function clearBotLogs(botId: string): Promise<void> {
  if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(botId)) throw new Error("Identificador de bot inválido.");
  await initializeLocalStore();
  const db = await database();
  await db.runAsync("DELETE FROM bot_logs WHERE bot_id = ?", botId);
}

function secureSecretKey(botId: string, name: string): string {
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(botId) || !/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(name)) {
    throw new Error("Identificador de secreto inválido.");
  }
  return `miku.bot.${botId}.secret.${name}`;
}

export async function setBotSecret(botId: string, name: string, value: string): Promise<void> {
  if (Platform.OS === "web") throw new Error("El almacenamiento seguro de secretos requiere Android/iOS.");
  if (value.length > 4096) throw new Error("El secreto es demasiado largo.");
  await SecureStore.setItemAsync(secureSecretKey(botId, name), value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function getBotSecret(botId: string, name: string): Promise<string | null> {
  if (Platform.OS === "web") return null;
  return SecureStore.getItemAsync(secureSecretKey(botId, name));
}

export async function deleteBotSecret(botId: string, name: string): Promise<void> {
  if (Platform.OS === "web") return;
  await SecureStore.deleteItemAsync(secureSecretKey(botId, name));
}
