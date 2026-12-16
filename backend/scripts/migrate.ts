import { config as loadDotenv } from "dotenv";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

loadDotenv({ path: resolve(process.cwd(), "backend/.env") });

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is required for migrations");
  const pool = new Pool({ connectionString, max: 1, ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined });
  const client = await pool.connect();
  try {
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const version = "0001_stage2_core";
    const existing = await client.query("SELECT 1 FROM schema_migrations WHERE version = $1", [version]);
    if (existing.rowCount) {
      console.log(`Migration ${version} already applied`);
      return;
    }
    const sql = await readFile(resolve(process.cwd(), "backend/migrations/0001_stage2_core.sql"), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(version) VALUES ($1)", [version]);
      await client.query("COMMIT");
      console.log(`Applied ${version}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Migration failed", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
