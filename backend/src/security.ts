import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

const encoder = new TextEncoder();
const BCRYPT_COST = 12;

export async function hashPassword(password: string): Promise<string> {
  assertPasswordShape(password);
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function assertPasswordShape(password: string): void {
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password must be at least 12 characters and no more than 72 UTF-8 bytes");
  }
}

export async function signAccessToken(input: {
  userId: string;
  sessionId: string;
  jwtSecret: string;
  mustChangePassword?: boolean;
}): Promise<string> {
  return new SignJWT({ sid: input.sessionId, pwc: Boolean(input.mustChangePassword) })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(input.userId)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(encoder.encode(input.jwtSecret));
}

export async function verifyAccessToken(token: string, jwtSecret: string) {
  const { payload } = await jwtVerify(token, encoder.encode(jwtSecret), { algorithms: ["HS256"] });
  if (typeof payload.sub !== "string" || typeof payload.sid !== "string") {
    throw new Error("Invalid token claims");
  }
  return { userId: payload.sub, sessionId: payload.sid, mustChangePassword: payload.pwc === true };
}

export function issueOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}
