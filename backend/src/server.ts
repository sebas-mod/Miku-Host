import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";
import { Pool } from "pg";
import { assertProductionConfig, loadConfig } from "./config";
import { buildApp } from "./app";

loadDotenv({ path: resolve(process.cwd(), "backend/.env") });

async function main() {
  const config = loadConfig();
  assertProductionConfig(config);
  if (!config.DATABASE_URL) throw new Error("DATABASE_URL is required to start Miku Host API");
  if (!config.JWT_SECRET || config.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters");

  const pool = new Pool({
    connectionString: config.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: config.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  });
  pool.on("error", () => console.error("[miku-api] PostgreSQL pool error"));

  try {
    await pool.query("SELECT 1");
  } catch {
    await pool.end();
    throw new Error("PostgreSQL readiness check failed");
  }

  const app = await buildApp({ pool, config });
  const shutdown = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info({ port: config.PORT }, "Miku Host API listening");
}

main().catch((error: unknown) => {
  console.error("[miku-api] Startup failed", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
