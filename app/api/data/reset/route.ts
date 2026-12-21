import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { createDefaultSnapshot } from "@/lib/shop-data";
import { isResetPrivilegedRole, nextDataResetVersion, RESET_EVENT_DEVICE_ID } from "@/lib/data-reset-policy";

export const runtime = "nodejs";

type ResetIdentity = {
  accountId: string;
  storeId: string;
  actorId?: ObjectId;
  legacyOwner?: boolean;
};

async function resolveResetIdentity(request: Request): Promise<ResetIdentity | null> {
  const token = bearerToken(request);
  const session = verifySession(token);
  if (session?.storeId) {
    if (!ObjectId.isValid(session.sub) || !session.accountId) return null;
    const db = await getDb();
    const actorId = new ObjectId(session.sub);
    const actor = await db.collection("users").findOne({
      _id: actorId,
      accountId: String(session.accountId),
      storeId: String(session.storeId)
    });
    if (!actor || actor.active === false || !isResetPrivilegedRole(actor.role, Boolean(session.legacyOwner || actor.legacyOwner))) {
      return null;
    }
    return {
      accountId: String(session.accountId),
      storeId: String(session.storeId),
      actorId,
      legacyOwner: Boolean(session.legacyOwner || actor.legacyOwner)
    };
  }

  const device = await getActiveDevice(request);
  if (!device?.accountId || !device?.storeId || !device.deviceId) return null;
  const db = await getDb();
  const activeAdmins = await db.collection("users").find({
    accountId: String(device.accountId),
    storeId: String(device.storeId),
    active: { $ne: false },
    $or: [{ role: { $in: ["owner", "admin"] } }, { legacyOwner: true }]
  }, { projection: { _id: 1, legacyOwner: 1 } }).limit(20).toArray();
  if (!activeAdmins.length) return null;
  return { accountId: String(device.accountId), storeId: String(device.storeId), legacyOwner: activeAdmins.some(user => Boolean(user.legacyOwner)) };
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { confirm?: string };
    if (body.confirm !== "RESTORE_DEFAULT_DATA") {
      return NextResponse.json({ error: "تأكيد عملية الاستعادة غير صالح." }, { status: 400 });
    }

    const identity = await resolveResetIdentity(request);
    if (!identity) {
      return NextResponse.json({ error: "استعادة البيانات الافتراضية متاحة لمالك المنشأة أو مديرها فقط. سجّل الدخول بالحساب المصرح أو استخدم جهاز Windows المرتبط." }, { status: 403 });
    }

    const db = await getDb();
    const users = db.collection("users");
    const privilegedUsers = await users.find({
      accountId: identity.accountId,
      storeId: identity.storeId,
      $or: [{ role: { $in: ["owner", "admin"] } }, { legacyOwner: true }]
    }, { projection: { _id: 1 } }).toArray();
    const preservedIds = new Map<string, ObjectId>();
    for (const user of privilegedUsers) preservedIds.set(String(user._id), user._id as ObjectId);
    if (identity.actorId) preservedIds.set(String(identity.actorId), identity.actorId);
    if (!preservedIds.size) {
      return NextResponse.json({ error: "لم يتم العثور على حساب مالك أو مدير يمكن الاحتفاظ به؛ لم تُحذف أي بيانات." }, { status: 409 });
    }

    const client = await getMongoClient();
    const mongoSession = client.startSession();
    let resetSnapshot = createDefaultSnapshot();
    let nextVersion = 1;
    const now = new Date();

    try {
      await mongoSession.withTransaction(async () => {
        const states = db.collection<{ _id: string; version?: number; snapshot?: unknown; createdAt?: Date; updatedAt?: Date; restoredAt?: Date }>("shop_state");
        const current = await states.findOne({ _id: identity.storeId }, { session: mongoSession });
        const currentVersion = Number(current?.version || 1);
        const previousMarker = await db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: identity.storeId }, { session: mongoSession });
        nextVersion = nextDataResetVersion(Math.max(currentVersion, Number(previousMarker?.version || 0)));
        resetSnapshot = createDefaultSnapshot();
        resetSnapshot.version = nextVersion;

        if (current) {
          const deleted = await states.deleteOne(
            { _id: identity.storeId, ...(current.version === undefined ? { version: { $exists: false } } : { version: current.version }) },
            { session: mongoSession }
          );
          if (deleted.deletedCount !== 1) throw new Error("تغيرت بيانات المنشأة أثناء الاستعادة. أعد المحاولة.");
        }
        await states.insertOne({
          _id: identity.storeId,
          version: nextVersion,
          snapshot: resetSnapshot,
          createdAt: current?.createdAt || now,
          updatedAt: now,
          restoredAt: now
        }, { session: mongoSession });

        const events = db.collection<{ _id: string; tenantId?: string; type?: string; baseVersion?: number; sequence?: number; deviceId?: string; createdAt?: Date }>("shop_events");
        await events.deleteMany(identity.legacyOwner ? { $or: [{ tenantId: identity.storeId }, { tenantId: { $exists: false } }] } : { tenantId: identity.storeId }, { session: mongoSession });
        if (identity.legacyOwner) await states.deleteOne({ _id: "main" }, { session: mongoSession });
        await events.insertOne({
          _id: identity.storeId + ":reset:" + nextVersion,
          tenantId: identity.storeId,
          type: "snapshot.replace",
          baseVersion: currentVersion,
          sequence: nextVersion,
          deviceId: RESET_EVENT_DEVICE_ID,
          createdAt: now
        }, { session: mongoSession });

        await db.collection<{ _id: string; version?: number; resetAt?: Date; accountId?: string }>("data_reset_markers").updateOne({ _id: identity.storeId }, { $set: { version: nextVersion, resetAt: now, accountId: identity.accountId } }, { upsert: true, session: mongoSession });
        await db.collection("api_clients").deleteMany({ accountId: identity.accountId, storeId: identity.storeId }, { session: mongoSession });
        await db.collection("public_menus").deleteMany({ storeId: identity.storeId }, { session: mongoSession });
        await db.collection("menu_orders").deleteMany({ storeId: identity.storeId }, { session: mongoSession });
        await db.collection("public_invoices").deleteMany({ storeId: identity.storeId }, { session: mongoSession });
        await db.collection("sync_transfer_requests").deleteMany({ storeId: identity.storeId }, { session: mongoSession });

        await db.collection<{ _id: string; mode?: string; ownerSide?: string | null; ownerClientId?: string | null; intervalSeconds?: number; lastRunAt?: Date | null; updatedAt?: Date }>("sync_modes").updateOne(
          { _id: identity.storeId },
          { $set: { mode: "manual", ownerSide: null, ownerClientId: null, intervalSeconds: 60, lastRunAt: null, updatedAt: now } },
          { upsert: true, session: mongoSession }
        );

        const keepIds = [...preservedIds.values()];
        await users.deleteMany({
          accountId: identity.accountId,
          storeId: identity.storeId,
          _id: { $nin: keepIds }
        }, { session: mongoSession });
        await users.updateMany(
          { accountId: identity.accountId, storeId: identity.storeId, _id: { $in: keepIds } },
          { $unset: {
            businessDomainKey: "",
            businessDomainName: "",
            businessStoreName: "",
            businessSpecialization: ""
          } },
          { session: mongoSession }
        );
      });
    } finally {
      await mongoSession.endSession();
    }

    return NextResponse.json({
      ok: true,
      reset: true,
      snapshot: resetSnapshot,
      cursor: nextVersion,
      preserved: ["حالة الاشتراك والتفعيل", "ربط أجهزة Windows والموقع", "حسابات المالك والمدير", "إعدادات مالك المنصة"]
    });
  } catch (error) {
    console.error("[data/reset] failed", error);
    return NextResponse.json({
      error: error instanceof Error && /تغيرت بيانات المنشأة/.test(error.message)
        ? error.message
        : "تعذر استعادة البيانات الافتراضية الآن؛ لم تكتمل العملية. حاول مرة أخرى."
    }, { status: 503 });
  }
}
