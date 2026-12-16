import type { Pool, PoolClient } from "pg";

type Queryable = Pick<Pool | PoolClient, "query">;
const SENSITIVE_KEY = /(pass(word)?|token|secret|authorization|api[-_]?key|credential)/i;

export function sanitizeAuditMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (typeof raw === "string") out[key] = raw.slice(0, 500);
    else if (typeof raw === "number" || typeof raw === "boolean" || raw === null) out[key] = raw;
    else if (Array.isArray(raw)) out[key] = raw.slice(0, 50).map((item) => typeof item === "string" ? item.slice(0, 100) : item);
  }
  return out;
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
