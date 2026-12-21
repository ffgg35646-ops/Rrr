import { randomUUID } from "node:crypto";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { createDefaultSnapshot, type ShopSnapshot } from "@/lib/shop-data";
import { nextDataResetVersion, RESET_EVENT_DEVICE_ID } from "@/lib/data-reset-policy";

export type BusinessDomainProfile = {
  businessDomainKey: string;
  businessDomainName: string;
  businessStoreName: string;
  businessSpecialization: string;
};

export type DomainTenantResetResult = {
  storeId: string;
  cursor: number;
  snapshot: ShopSnapshot;
};

export async function resetTenantForBusinessDomainChange(input: {
  db: Db;
  client: MongoClient;
  accountId: string;
  oldStoreId: string;
  actorId: ObjectId;
  legacyOwner?: boolean;
  profile: BusinessDomainProfile;
}): Promise<DomainTenantResetResult> {
  const { db, client, accountId, oldStoreId, actorId, profile } = input;
  const legacyOwner = Boolean(input.legacyOwner);
  const users = db.collection("users");
  const privilegedUsers = await users.find({
    accountId,
    storeId: oldStoreId,
    $or: [{ role: { $in: ["owner", "admin"] } }, { legacyOwner: true }]
  }, { projection: { _id: 1 } }).toArray();

  const preservedIds = new Map<string, ObjectId>();
  for (const user of privilegedUsers) {
    if (user._id instanceof ObjectId) preservedIds.set(String(user._id), user._id);
  }
  if (!preservedIds.has(String(actorId))) {
    const actor = await users.findOne({ _id: actorId, accountId, storeId: oldStoreId, active: { $ne: false } }, { projection: { _id: 1 } });
    if (actor?._id instanceof ObjectId) preservedIds.set(String(actor._id), actor._id);
  }
  if (!preservedIds.size || !preservedIds.has(String(actorId))) {
    throw new Error("لم يتم العثور على حساب مالك أو مدير يمكن الاحتفاظ به؛ لم تُحذف أي بيانات.");
  }

  const newStoreId = randomUUID();
  const mongoSession = client.startSession();
  let resetSnapshot = createDefaultSnapshot();
  let nextVersion = 1;
  const now = new Date();

  try {
    await mongoSession.withTransaction(async () => {
      const states = db.collection<{ _id: string; version?: number; snapshot?: unknown; createdAt?: Date; updatedAt?: Date }>("shop_state");
      const current = await states.findOne({ _id: oldStoreId }, { session: mongoSession });
      const legacyCurrent = !current && legacyOwner
        ? await states.findOne({ _id: "main" }, { session: mongoSession })
        : null;
      const previous = current || legacyCurrent;
      const previousMarker = await db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: oldStoreId }, { session: mongoSession });
      const oldVersion = Math.max(Number(previous?.version || 1), Number(previousMarker?.version || 0));
      nextVersion = nextDataResetVersion(oldVersion);
      resetSnapshot = {
        ...createDefaultSnapshot(),
        version: nextVersion,
        businessDomainKey: profile.businessDomainKey,
        businessDomainName: profile.businessDomainName,
        businessStoreName: profile.businessStoreName,
        businessSpecialization: profile.businessSpecialization
      };

      if (current) {
        const deleted = await states.deleteOne(
          { _id: oldStoreId, ...(current.version === undefined ? { version: { $exists: false } } : { version: current.version }) },
          { session: mongoSession }
        );
        if (deleted.deletedCount !== 1) throw new Error("تغيرت بيانات المنشأة أثناء تغيير المجال. أعد المحاولة.");
      }
      if (legacyCurrent) await states.deleteOne({ _id: "main" }, { session: mongoSession });

      await states.insertOne({
        _id: newStoreId,
        version: nextVersion,
        snapshot: resetSnapshot,
        createdAt: now,
        updatedAt: now,
        createdForDomainAt: now,
        previousStoreId: oldStoreId
      }, { session: mongoSession });

      const events = db.collection<{ _id: string; tenantId?: string; type?: string; baseVersion?: number; sequence?: number; deviceId?: string; createdAt?: Date }>("shop_events");
      await events.deleteMany(
        legacyOwner
          ? { $or: [{ tenantId: oldStoreId }, { tenantId: { $exists: false } }] }
          : { tenantId: oldStoreId },
        { session: mongoSession }
      );
      await events.insertOne({
        _id: newStoreId + ":domain-reset:" + nextVersion,
        tenantId: newStoreId,
        type: "snapshot.replace",
        baseVersion: oldVersion,
        sequence: nextVersion,
        deviceId: RESET_EVENT_DEVICE_ID,
        createdAt: now
      }, { session: mongoSession });

      const markers = db.collection<{ _id: string; version?: number; resetAt?: Date; accountId?: string }>("data_reset_markers");
      await markers.deleteOne({ _id: oldStoreId }, { session: mongoSession });
      await markers.insertOne({ _id: newStoreId, version: nextVersion, resetAt: now, accountId }, { session: mongoSession });

      for (const collectionName of ["api_clients", "public_menus", "menu_orders", "public_invoices", "sync_transfer_requests"]) {
        await db.collection(collectionName).deleteMany({ storeId: oldStoreId }, { session: mongoSession });
      }
      await db.collection("sync_modes").deleteOne({ _id: oldStoreId }, { session: mongoSession });
      await db.collection("sync_modes").insertOne({
        _id: newStoreId,
        mode: "manual",
        ownerSide: null,
        ownerClientId: null,
        intervalSeconds: 60,
        lastRunAt: null,
        updatedAt: now,
        updatedBy: "web"
      }, { session: mongoSession });

      const keepIds = [...preservedIds.values()];
      await users.deleteMany({
        accountId,
        storeId: oldStoreId,
        _id: { $nin: keepIds }
      }, { session: mongoSession });
      const userUpdate = await users.updateMany(
        { accountId, storeId: oldStoreId, _id: { $in: keepIds } },
        {
          $set: {
            storeId: newStoreId,
            ...profile,
            businessDomainUpdatedAt: now
          }
        },
        { session: mongoSession }
      );
      if (userUpdate.matchedCount < 1) throw new Error("تعذر نقل حساب المالك إلى قاعدة البيانات الجديدة.");

      // Keep each activated license and linked Windows device, but point it at
      // the new tenant so subscription and activation are not reset.
      await db.collection("license_devices").updateMany(
        { accountId, storeId: oldStoreId },
        { $set: { storeId: newStoreId } },
        { session: mongoSession }
      );
      await db.collection("device_links").updateMany(
        { accountId, storeId: oldStoreId },
        { $set: { storeId: newStoreId } },
        { session: mongoSession }
      );
      const activationCodes = db.collection("activation_codes");
      await activationCodes.updateMany(
        { linkedStoreId: oldStoreId },
        { $set: { linkedStoreId: newStoreId } },
        { session: mongoSession }
      );
      await activationCodes.updateMany(
        { "uses.web.storeId": oldStoreId },
        { $set: { "uses.web.storeId": newStoreId } },
        { session: mongoSession }
      );
      await activationCodes.updateMany(
        { "uses.windows.storeId": oldStoreId },
        { $set: { "uses.windows.storeId": newStoreId } },
        { session: mongoSession }
      );
    });
  } finally {
    await mongoSession.endSession();
  }

  return { storeId: newStoreId, cursor: nextVersion, snapshot: resetSnapshot };
}
