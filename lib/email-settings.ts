import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Document } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { ownerAdminSecret } from "@/lib/owner-admin";

const SETTINGS_ID = "owner-global";

async function databaseEncryptionKey() {
  const collection = (await getDb()).collection<Document & { _id: string; gmailEncryptionKey?: string }>("owner_admin_settings");
  await collection.updateOne(
    { _id: SETTINGS_ID },
    { $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );

  const generated = randomBytes(32).toString("base64url");
  await collection.updateOne(
    { _id: SETTINGS_ID, gmailEncryptionKey: { $exists: false } },
    { $set: { gmailEncryptionKey: generated } }
  );

  const record = await collection.findOne({ _id: SETTINGS_ID }, { projection: { gmailEncryptionKey: 1 } });
  const stored = record?.gmailEncryptionKey;
  if (typeof stored !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(stored)) {
    throw new Error("تعذر تجهيز مفتاح تشفير Gmail المحفوظ في قاعدة البيانات.");
  }
  return Buffer.from(stored, "base64url");
}

function legacyEncryptionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("تعذر فك إعداد Gmail القديم. أعد حفظ إعدادات Gmail من لوحة المالك.");
  }
  return createHash("sha256").update("rrr:gmail-settings:v1:").update(secret).digest();
}

function previousEncryptionKey() {
  return createHash("sha256")
    .update("rrr:gmail-settings:v2:")
    .update(ownerAdminSecret())
    .digest();
}

export async function encryptEmailSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await databaseEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v3", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export async function decryptEmailSecret(value: string) {
  const parts = value.split(".");
  const version = parts.length === 4 ? parts[0] : "v1";
  const [ivPart, tagPart, encryptedPart] = version === "v1" ? parts : parts.slice(1);
  if (!["v1", "v2", "v3"].includes(version) || !ivPart || !tagPart || !encryptedPart) {
    throw new Error("بيانات App Password المشفرة غير صالحة.");
  }
  const key = version === "v3"
    ? await databaseEncryptionKey()
    : version === "v2"
      ? previousEncryptionKey()
      : legacyEncryptionKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedPart, "base64url")), decipher.final()]).toString("utf8");
}
