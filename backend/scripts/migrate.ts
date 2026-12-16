import { config as loadDotenv } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

loadDotenv({ path: resolve(process.cwd(), "backend/.env") });

const MIGRATION_LOCK_ID = 1_294_665_812;
const MIGRATION_FILE_PATTERN = /^\d{4,}_[a-z0-9_]+\.sql$/;

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is required for migrations");
  const migrationsDirectory = resolve(process.cwd(), "backend/migrations");
  const migrations = (await readdir(migrationsDirectory))
    .filter((file) => MIGRATION_FILE_PATTERN.test(file))
    .sort((left, right) => left.localeCompare(right, "en"));
  if (migrations.length === 0) throw new Error("No SQL migrations found");

  const pool = new Pool({
    connectionString,
    max: 1,
    ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  });
  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    lockAcquired = true;

    for (const migration of migrations) {
      const version = migration.slice(0, -4);
      const existing = await client.query("SELECT 1 FROM schema_migrations WHERE version = $1", [version]);
      if (existing.rowCount) {
        console.log(`Migration ${version} already applied`);
        continue;
      }

      const sql = await readFile(resolve(migrationsDirectory, migration), "utf8");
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
    }
  } finally {
    if (lockAcquired) await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Migration failed", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
