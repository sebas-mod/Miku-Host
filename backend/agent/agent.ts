import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readProtectedSecret } from "./credentials";

const VERSION = "1.0.0";
const INTERVAL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_CREDENTIALS_DIR = process.env.CREDENTIALS_DIRECTORY;
const stateFile = process.env.MIKU_AGENT_STATE_FILE ?? "/var/lib/miku-agent/node-token.enc";
let stopping = false;
let nodeToken: string | undefined;

function fail(message: string): never {
  console.error(`miku-agent: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

function credentialPath(envName: string, defaultName: string): string {
  const configured = process.env[envName];
  if (configured) return configured;
  if (DEFAULT_CREDENTIALS_DIR) return path.join(DEFAULT_CREDENTIALS_DIR, defaultName);
  return "";
}

async function readSecret(file: string, label: string): Promise<Buffer> {
  try {
    return await readProtectedSecret(file, label);
  } catch (error) {
    fail(error instanceof Error ? error.message : `no se pudo leer el archivo de ${label}`);
  }
}

function apiBase(): string {
  const value = process.env.MIKU_API_URL;
  if (!value) return fail("MIKU_API_URL es obligatorio");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail("MIKU_API_URL no es una URL válida");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local && process.env.NODE_ENV !== "production")) {
    return fail("MIKU_API_URL debe usar HTTPS (HTTP sólo para localhost en desarrollo)");
  }
  if (url.username || url.password || url.search || url.hash) return fail("MIKU_API_URL no debe incluir credenciales, consulta ni fragmento");
  return url.toString().replace(/\/$/, "");
}

function encryptionKey(): Promise<Buffer> {
  const file = credentialPath("MIKU_AGENT_ENCRYPTION_KEY_FILE", "miku-agent-key");
  return readSecret(file, "clave de cifrado").then((key) => {
    if (key.length !== 32) fail("la clave de cifrado debe tener exactamente 32 bytes");
    return key;
  });
}

async function readStoredToken(key: Buffer): Promise<string | undefined> {
  let file: Buffer;
  try {
    file = await readFile(stateFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    fail("no se pudo leer el estado cifrado del agente");
  }
  try {
    const envelope = JSON.parse(file!.toString("utf8")) as { v: number; iv: string; tag: string; data: string };
    if (envelope.v !== 1) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(envelope.data, "base64")), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plaintext) as { nodeToken?: unknown };
    if (typeof parsed.nodeToken !== "string" || parsed.nodeToken.length === 0) throw new Error();
    return parsed.nodeToken;
  } catch {
    fail("el estado cifrado del agente no es válido o no puede descifrarse");
  }
}

async function storeToken(key: Buffer, token: string): Promise<void> {
  const dir = path.dirname(stateFile);
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify({ nodeToken: token }), "utf8"), cipher.final()]);
    const envelope = JSON.stringify({ v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: encrypted.toString("base64") });
    const tmp = `${stateFile}.${randomBytes(8).toString("hex")}.tmp`;
    await writeFile(tmp, envelope, { mode: 0o600, flag: "wx" });
    await chmod(tmp, 0o600);
    await rename(tmp, stateFile);
    await chmod(stateFile, 0o600);
  } catch {
    fail("no se pudo guardar de forma segura el estado del agente");
  }
}

async function request(url: string, body: object, token?: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
      redirect: "error",
    });
    if (!response.ok) fail(`el servidor rechazó la solicitud (HTTP ${response.status})`);
    try { return await response.json(); } catch { return fail("respuesta inválida del servidor"); }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("el servidor rechazó")) throw error;
    fail("falló la solicitud de red o excedió el tiempo límite");
  } finally {
    clearTimeout(timeout);
  }
}

async function enroll(base: string, key: Buffer): Promise<string> {
  const secretFile = credentialPath("MIKU_ENROLLMENT_TOKEN_FILE", "miku-enrollment-token");
  const enrollmentToken = (await readSecret(secretFile, "token de enrolamiento")).toString("utf8").trim();
  if (!enrollmentToken) return fail("el archivo de token de enrolamiento está vacío");
  try {
    const result = await request(`${base}/nodes/enroll`, { enrollmentToken, agentVersion: VERSION }) as { nodeId?: unknown; nodeToken?: unknown };
    if (typeof result.nodeId !== "string" || typeof result.nodeToken !== "string" || !result.nodeToken) fail("respuesta de enrolamiento inválida");
    const token = result.nodeToken as string;
    await storeToken(key, token);
    return token;
  } finally {
    // La credencial de enrolamiento sólo existe transitoriamente en memoria.
  }
}

async function cpuPercent(): Promise<number> {
  const before = os.cpus().map((cpu) => cpu.times);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const after = os.cpus().map((cpu) => cpu.times);
  let idle = 0, total = 0;
  for (let i = 0; i < after.length; i++) {
    const a = before[i], b = after[i];
    const diffIdle = b.idle - a.idle;
    const diffTotal = Object.keys(b).reduce((sum, key) => sum + (b[key as keyof typeof b] - a[key as keyof typeof a]), 0);
    idle += diffIdle;
    total += diffTotal;
  }
  return total > 0 ? Math.round((1 - idle / total) * 10000) / 100 : 0;
}

async function heartbeat(base: string): Promise<void> {
  const totalMemoryMb = Math.round(os.totalmem() / 1024 / 1024);
  const usedMemoryMb = Math.round((os.totalmem() - os.freemem()) / 1024 / 1024);
  await request(`${base}/nodes/heartbeat`, {
    agentVersion: VERSION,
    cpuPercent: await cpuPercent(),
    memoryUsedMb: usedMemoryMb,
    memoryTotalMb: totalMemoryMb,
  }, nodeToken);
}

async function main(): Promise<void> {
  const base = apiBase();
  const key = await encryptionKey();
  nodeToken = await readStoredToken(key) ?? await enroll(base, key);
  while (!stopping) {
    await heartbeat(base);
    if (!stopping) await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, INTERVAL_MS);
      const stop = () => { clearTimeout(timer); resolve(); };
      process.once("SIGTERM", stop);
      process.once("SIGINT", stop);
    });
  }
  nodeToken = undefined;
}

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => { stopping = true; });
}

main().catch(() => {
  // Los errores y respuestas no se imprimen con contenido sensible.
  process.exitCode = 1;
});
