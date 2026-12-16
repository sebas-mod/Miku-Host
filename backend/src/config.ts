import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1024).max(65535).default(3001),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  CORS_ORIGINS: z.string().default(""),
  DATABASE_URL: z.string().url().refine((value) => value.startsWith("postgres://") || value.startsWith("postgresql://"), "DATABASE_URL must use PostgreSQL").optional(),
  JWT_SECRET: z.string().min(32).optional(),
  OWNER_BOOTSTRAP_PASSWORD: z.string().optional(),
  DATA_ENCRYPTION_KEY: z.string().optional(),
});

export type BackendConfig = z.infer<typeof envSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): BackendConfig {
  return envSchema.parse(source);
}

export function assertProductionConfig(config: BackendConfig): void {
  if (config.NODE_ENV === "production") {
    const issues: string[] = [];
    if (!config.DATABASE_URL) issues.push("DATABASE_URL");
    if (!config.JWT_SECRET || config.JWT_SECRET.length < 48) issues.push("JWT_SECRET (48+ chars)");
    if (!config.DATA_ENCRYPTION_KEY) issues.push("DATA_ENCRYPTION_KEY");
    if (issues.length) throw new Error(`Missing production configuration: ${issues.join(", ")}`);
  }
  if (config.NODE_ENV !== "development" && config.JWT_SECRET && config.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }
}
