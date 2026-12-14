import { createHmac, pbkdf2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(pbkdf2);
const ITERATIONS = 310_000;

export async function makePasswordHash(password: string, salt: string) {
  const result = await deriveKey(password, salt, ITERATIONS, 32, "sha256") as Buffer;
  return result.toString("hex");
}

export function newPasswordSalt() {
  return randomBytes(16).toString("hex");
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return secret;
}

function signSession(claims: Record<string, unknown>) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return payload + "." + signature;
}

export function createSession(user: { id: string; username: string; accountId?: string; storeId?: string; legacyOwner?: boolean; deviceId?: string }) {
  return signSession({
    sub: user.id,
    username: user.username,
    accountId: user.accountId || user.id,
    storeId: user.storeId || "",
    legacyOwner: Boolean(user.legacyOwner),
    deviceId: user.deviceId || "",
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14
  });
}

export function createWindowsUserSession(user: {
  id: string; username: string; accountId: string; storeId: string; deviceId: string; authVersion: number;
}) {
  return signSession({
    sub: user.id,
    deviceUserId: user.id,
    sessionType: "windows-user",
    username: user.username,
    accountId: user.accountId,
    storeId: user.storeId,
    deviceId: user.deviceId,
    authVersion: user.authVersion,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8
  });
}

export function verifySession(token: string | null) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = createHmac("sha256", sessionSecret()).update(parts[0]).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(parts[1], "base64url");
  } catch {
    return null;
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      sub: string; username: string; accountId?: string; storeId?: string; legacyOwner?: boolean; deviceId?: string;
      sessionType?: string; deviceUserId?: string; authVersion?: number; exp: number;
    };
    if (!payload.sub || !payload.username || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function bearerToken(request: Request) {
  const value = request.headers.get("authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7) : null;
}