import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ownerAdminSecret } from "@/lib/owner-admin";

function encryptionKey() {
  return createHash("sha256")
    .update("rrr:gmail-settings:v2:")
    .update(ownerAdminSecret())
    .digest();
}

function legacyEncryptionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("تعذر فك إعداد Gmail القديم. سجّل الدخول إلى لوحة المالك وأعد حفظ إعدادات Gmail.");
  }
  return createHash("sha256").update("rrr:gmail-settings:v1:").update(secret).digest();
}

export function encryptEmailSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v2", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptEmailSecret(value: string) {
  const parts = value.split(".");
  const version = parts.length === 4 ? parts[0] : "v1";
  const [ivPart, tagPart, encryptedPart] = version === "v2" ? parts.slice(1) : parts;
  if ((version !== "v1" && version !== "v2") || !ivPart || !tagPart || !encryptedPart) {
    throw new Error("بيانات App Password المشفرة غير صالحة.");
  }
  const key = version === "v2" ? encryptionKey() : legacyEncryptionKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedPart, "base64url")), decipher.final()]).toString("utf8");
}
