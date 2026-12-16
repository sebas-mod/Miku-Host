import { z } from "zod";

export const usernameSchema = z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/);
export const permissionSchema = z.enum(["GRANT_CREDITS", "VIEW_USERS", "SUSPEND_BOTS"]);

export const registerSchema = z.object({
  username: usernameSchema.refine((value) => value.toLowerCase() !== "sebasmd", "username reserved for bootstrap owner"),
  displayName: z.string().trim().max(80).default(""),
  email: z.string().trim().email().max(254).optional(),
  password: z.string().min(12).max(72),
  deviceId: z.string().max(120).optional(),
  deviceName: z.string().max(120).optional(),
}).strict();

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1).max(72),
  deviceId: z.string().max(120).optional(),
  deviceName: z.string().max(120).optional(),
}).strict();

export const grantSchema = z.object({
  username: usernameSchema,
  amount: z.number().int().positive().max(10_000),
  reason: z.string().trim().max(280).optional(),
}).strict();

export const adjustmentSchema = z.object({
  username: usernameSchema,
  direction: z.enum(["CREDIT", "DEBIT"]),
  amount: z.number().int().positive().max(10_000),
  reason: z.string().trim().min(3).max(280),
}).strict();

export const transactionListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  username: usernameSchema.optional(),
  kind: z.enum(["ADMIN_GRANT", "DAILY_REWARD", "REFERRAL_BONUS", "BOT_RENT", "ADJUSTMENT", "REFUND"]).optional(),
}).strict();

export const subAdminSchema = z.object({
  username: usernameSchema,
  permissions: z.array(permissionSchema).max(3),
  dailyGrantCap: z.number().int().positive().max(50_000).default(200),
}).strict();

export function maxGrantForRole(role: "OWNER" | "SUB_ADMIN" | "USER"): number {
  return role === "OWNER" ? 10_000 : role === "SUB_ADMIN" ? 1_000 : 0;
}

export function isGrantWithinPolicy(input: {
  role: "OWNER" | "SUB_ADMIN" | "USER";
  amount: number;
  grantedToday: number;
  dailyCap: number | null;
}): boolean {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > maxGrantForRole(input.role)) return false;
  if (input.role === "OWNER") return true;
  return input.role === "SUB_ADMIN" && input.dailyCap !== null && input.grantedToday + input.amount <= input.dailyCap;
}
