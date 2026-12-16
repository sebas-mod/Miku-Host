import type { Pool, PoolClient } from "pg";

type Queryable = Pick<Pool | PoolClient, "query">;
const SENSITIVE_KEY = /(pass(word)?|passwd|token|secret|authorization|api[-_]?key|credential|cookie|session)/i;
const MAX_DEPTH = 4;
const MAX_ENTRIES = 50;

export function sanitizeAuditMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return sanitizeRecord(value as Record<string, unknown>, 0, new WeakSet()) ?? {};
}

function sanitizeRecord(value: Record<string, unknown>, depth: number, seen: WeakSet<object>): Record<string, unknown> | undefined {
  if (depth > MAX_DEPTH || seen.has(value)) return undefined;
  seen.add(value);
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value).slice(0, MAX_ENTRIES)) {
    if (SENSITIVE_KEY.test(key)) continue;
    const clean = sanitizeValue(raw, depth + 1, seen);
    if (clean !== undefined) out[key] = clean;
  }
  seen.delete(value);
  return out;
}

function sanitizeValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return value.slice(0, 500);
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "boolean" || value === null) return value;
  if (depth > MAX_DEPTH || !value || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    if (seen.has(value)) return undefined;
    seen.add(value);
    const clean = value.slice(0, MAX_ENTRIES).map((item) => sanitizeValue(item, depth + 1, seen)).filter((item) => item !== undefined);
    seen.delete(value);
    return clean;
  }
  return sanitizeRecord(value as Record<string, unknown>, depth, seen);
}

export async function writeAudit(
  db: Queryable,
  entry: {
    requestId: string;
    actorId?: string | null;
    actorRole?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    result?: "OK" | "DENIED" | "ERROR";
    metadata?: unknown;
    ip?: string | null;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO audit_log(request_id, actor_user_id, actor_role, action, target_type, target_id, result, metadata, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [entry.requestId, entry.actorId ?? null, entry.actorRole ?? null, entry.action,
      entry.targetType ?? null, entry.targetId ?? null, entry.result ?? "OK",
      JSON.stringify(sanitizeAuditMetadata(entry.metadata)), entry.ip ?? null],
  );
}
