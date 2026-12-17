import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export type OwnerAdminClaims = { sub: "owner-admin"; username: string; exp: number };

export function ownerAdminSecret() {
  const secret = process.env.OWNER_ADMIN_SECRET || process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("OWNER_ADMIN_SECRET أو SESSION_SECRET يجب أن يحتوي على 32 حرفًا على الأقل.");
  }
  return secret;
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashOwnerAdminPassword(password: string, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(password, salt, 64).toString("hex") };
}

export function verifyOwnerAdminPassword(password: string, salt: string, hash: string) {
  try {
    const expected = Buffer.from(hash, "hex");
    const actual = scryptSync(password, salt, 64);
    return expected.length === actual.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function verifyOwnerAdminCredentials(username: string, password: string) {
  const expectedUsername = process.env.OWNER_ADMIN_USERNAME || "";
  const expectedPassword = process.env.OWNER_ADMIN_PASSWORD || "";
  if (!expectedUsername || !expectedPassword) {
    throw new Error("إعداد دخول لوحة المالك غير مكتمل. أضف OWNER_ADMIN_USERNAME و OWNER_ADMIN_PASSWORD.");
  }
  return safeEqual(username, expectedUsername) && safeEqual(password, expectedPassword);
}

export function createOwnerAdminToken(username: string) {
  const payload = Buffer.from(JSON.stringify({
    sub: "owner-admin",
    username,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60
  } satisfies OwnerAdminClaims)).toString("base64url");
  const signature = createHmac("sha256", ownerAdminSecret()).update(payload).digest("base64url");
  return payload + "." + signature;
}

export function verifyOwnerAdminToken(token: string | null): OwnerAdminClaims | null {
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  try {
    const expected = createHmac("sha256", ownerAdminSecret()).update(payload).digest();
    const supplied = Buffer.from(signature, "base64url");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OwnerAdminClaims;
    if (claims.sub !== "owner-admin" || !claims.username || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function ownerAdminFromRequest(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : null;
  return verifyOwnerAdminToken(token);
}

export function hashOwnerCode(value: string) {
  return createHmac("sha256", ownerAdminSecret()).update("rrr-activation:" + value).digest("hex");
}

export function newActivationCode() {
  return randomBytes(20).toString("hex").toUpperCase();
}
