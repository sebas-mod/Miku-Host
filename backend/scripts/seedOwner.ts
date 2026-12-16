import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";
import { Pool } from "pg";
import { hashPassword } from "../src/security";

loadDotenv({ path: resolve(process.cwd(), "backend/.env") });

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString, max: 1, ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const owner = await client.query("SELECT id FROM users WHERE role = 'OWNER' AND deleted_at IS NULL LIMIT 1");
    await client.query("INSERT INTO accounts(account_type) VALUES ('SYSTEM_MINT'), ('SYSTEM_FEE') ON CONFLICT DO NOTHING");
    if (owner.rowCount) {
      console.log("Owner already exists; system accounts verified");
      await client.query("COMMIT");
      return;
    }
    const password = process.env.OWNER_BOOTSTRAP_PASSWORD;
    if (!password) throw new Error("OWNER_BOOTSTRAP_PASSWORD is required when bootstrapping the owner");
    const passwordHash = await hashPassword(password);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO users(username, display_name, password_hash, role, must_change_password, daily_grant_cap)
       VALUES ('SebasMD', 'SebasMD', $1, 'OWNER', true, NULL) RETURNING id`, [passwordHash],
    );
    await client.query("INSERT INTO accounts(account_type, user_id) VALUES ('USER', $1)", [inserted.rows[0].id]);
    await client.query(
      `INSERT INTO audit_log(request_id, actor_user_id, actor_role, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'OWNER', 'OWNER_BOOTSTRAPPED', 'user', $3, '{}'::jsonb)`,
      [`bootstrap-${inserted.rows[0].id}`, inserted.rows[0].id, inserted.rows[0].id],
    );
    await client.query("COMMIT");
    console.log("Created initial owner. The first login must change the password.");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Owner bootstrap failed", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
