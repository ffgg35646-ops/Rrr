import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/mongodb";

export const hashSecret = (value: string) => createHash("sha256").update(value).digest("hex");
export const newSecret = (bytes = 32) => randomBytes(bytes).toString("base64url");

export async function getActiveDevice(request: Request) {
  const value = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!value || value.length > 256) return null;
  const tokenHash = hashSecret(value);
  const db = await getDb();
  const link = await db.collection("device_links").findOne({
    tokenHash, status: "active", revokedAt: { $exists: false }
  });
  if (link && link.accountId && link.storeId && link.deviceId) {
    const ownerFilter = {
      accountId: String(link.accountId),
      storeId: String(link.storeId),
      active: { $ne: false }
    };
    const owner = await db.collection("users").findOne(
      { ...ownerFilter, role: "owner" },
      { projection: { username: 1 } }
    );
    const admin = owner ? null : await db.collection("users").findOne(
      { ...ownerFilter, role: "admin" },
      { projection: { username: 1 } }
    );
    const username = String(owner?.username || admin?.username || link.username || "admin");
    await db.collection("device_links").updateOne(
      { _id: link._id, status: "active" },
      { $set: { lastSeenAt: new Date(), username } }
    );
    return { accountId: String(link.accountId), storeId: String(link.storeId), deviceId: String(link.deviceId), username };
  }

  // Windows sync bearer for devices linked by activating the same lifetime
  // license code on both platforms. The raw token is only sent to Windows;
  // only its hash is stored.
  const licensed = await db.collection("license_devices").findOne({
    syncTokenHash: tokenHash,
    platform: "windows",
    status: "active",
    linkStatus: "linked",
    activatedAt: { $exists: true },
    blockedAt: { $exists: false }
  });
  if (!licensed || !licensed.accountId || !licensed.storeId || !licensed.deviceId) return null;
  const ownerFilter = {
    accountId: String(licensed.accountId),
    storeId: String(licensed.storeId),
    active: { $ne: false }
  };
  const owner = await db.collection("users").findOne(
    { ...ownerFilter, role: "owner" },
    { projection: { username: 1 } }
  );
  const admin = owner ? null : await db.collection("users").findOne(
    { ...ownerFilter, role: "admin" },
    { projection: { username: 1 } }
  );
  const username = String(owner?.username || admin?.username || licensed.username || "admin");
  await db.collection("license_devices").updateOne(
    { _id: licensed._id, syncTokenHash: tokenHash },
    { $set: { lastSeenAt: new Date(), username } }
  );
  return { accountId: String(licensed.accountId), storeId: String(licensed.storeId), deviceId: String(licensed.deviceId), username };
  const ownerFilter = {
    accountId: String(link.accountId),
    storeId: String(link.storeId),
    active: { $ne: false }
  };
  const owner = await db.collection("users").findOne(
    { ...ownerFilter, role: "owner" },
    { projection: { username: 1 } }
  );
  const admin = owner ? null : await db.collection("users").findOne(
    { ...ownerFilter, role: "admin" },
    { projection: { username: 1 } }
  );
  const username = String(owner?.username || admin?.username || link.username || "admin");
  await db.collection("device_links").updateOne(
    { _id: link._id, status: "active" },
    { $set: { lastSeenAt: new Date(), username } }
  );
  return { accountId: String(link.accountId), storeId: String(link.storeId), deviceId: String(link.deviceId), username };
}

export function safeEqualHex(a: string, b: string) {
  try {
    const left = Buffer.from(a, "hex"), right = Buffer.from(b, "hex");
    return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
  } catch { return false; }
}
