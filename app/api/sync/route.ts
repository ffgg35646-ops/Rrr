import { NextResponse } from "next/server";
import { ObjectId, type Document } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { isAppendOnlyOperation } from "@/lib/sync-policy";
import { canPerformSyncOperation, canViewSyncOperation, projectSnapshotForRole } from "@/lib/permissions";
import {
  applyShopOperation,
  createDefaultSnapshot,
  normaliseSnapshot,
  type ShopOperation,
  type ShopSnapshot
} from "@/lib/shop-data";

export const runtime = "nodejs";

type ShopStateRecord = Document & { _id: string; version?: number; snapshot?: unknown };
type ShopEventRecord = Document & { _id: string; type?: string; baseVersion?: number | null; createdAt?: Date; sequence?: number; deviceId?: string; createdBy?: string; operation?: ShopOperation };

async function authorized(request: Request) {
  const session = verifySession(bearerToken(request));
  const requestedDeviceId = String(request.headers.get("x-rrr-device-id") || "").trim().slice(0, 120);
  if (session?.storeId && session.accountId) {
    let userId: ObjectId;
    try { userId = new ObjectId(session.sub); } catch { return null; }
    const db = await getDb();
    const user = await db.collection("users").findOne({
      _id: userId,
      accountId: session.accountId,
      storeId: session.storeId,
      active: { $ne: false }
    });
    if (!user) return null;

    // A Windows staff session is valid only while this exact desktop remains
    // paired to the same account. Unlinking the device therefore revokes both
    // its owner token and any staff session cached inside that Windows profile.
    if (requestedDeviceId) {
      const link = await db.collection("device_links").findOne({
        accountId: session.accountId,
        storeId: session.storeId,
        deviceId: requestedDeviceId,
        status: "active",
        revokedAt: { $exists: false }
      });
      if (!link) return null;
      await db.collection("device_links").updateOne(
        { _id: link._id, status: "active" },
        { $set: { lastSeenAt: new Date() } }
      );
    }

    return {
      accountId: String(user.accountId),
      storeId: String(user.storeId),
      username: String(user.username),
      role: String(user.role || "owner"),
      branchId: String(user.branchId || ""),
      legacyOwner: Boolean(user.legacyOwner),
      deviceId: requestedDeviceId || undefined
    };
  }
  const device = await getActiveDevice(request);
  if (device && requestedDeviceId && device.deviceId !== requestedDeviceId) return null;
  return device ? {
    ...device,
    username: String(device.username || "owner"),
    role: "owner",
    branchId: "",
    legacyOwner: false
  } : null;
}

async function ensureState(storeId: string, legacyOwner = false) {
  const db = await getDb();
  const states = db.collection<ShopStateRecord>("shop_state");
  const existing = await states.findOne({ _id: storeId });
  if (!existing) {
    const legacy = legacyOwner ? await states.findOne({ _id: "main" }) : null;
    await states.updateOne(
      { _id: storeId },
      { $setOnInsert: {
        version: Number(legacy?.version || 1),
        snapshot: legacy?.snapshot || (legacy ? normaliseSnapshot(legacy) : createDefaultSnapshot()),
        updatedAt: new Date(),
        migratedFromLegacy: Boolean(legacy)
      } },
      { upsert: true }
    );
    if (legacy) {
      await db.collection<ShopEventRecord>("shop_events").updateMany(
        { tenantId: { $exists: false } },
        { $set: { tenantId: storeId } }
      );
    }
  }
  return states;
}


async function readSnapshot(storeId: string, legacyOwner = false): Promise<ShopSnapshot> {
  const states = await ensureState(storeId, legacyOwner);
  const state = await states.findOne({ _id: storeId });
  const stored = state?.snapshot || state;
  const snapshot = normaliseSnapshot(stored);
  snapshot.version = Number(state?.version || snapshot.version || 1);

  // Preserve quick-entry transactions written by the initial REE prototype
  // before the expanded snapshot format was introduced.
  const storedTransactions = typeof stored === "object" && stored !== null && "transactions" in stored
    ? (stored as { transactions?: unknown }).transactions
    : undefined;
  if (!Array.isArray(storedTransactions) || storedTransactions.length === 0) {
    const legacyEvents = await (await getDb()).collection<ShopEventRecord>("shop_events")
      .find({ tenantId: storeId, type: { $in: ["sale", "purchase", "expense"] } })
      .sort({ createdAt: -1 })
      .limit(60)
      .toArray();
    if (legacyEvents.length) {
      snapshot.transactions = legacyEvents.map((event) => ({
        id: String(event._id),
        type: String(event.type || ""),
        note: String(event.note || ""),
        account: Number(event.account || 0),
        amount: Number(event.amount || 0),
        createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : String(event.createdAt || new Date().toISOString())
      }));
    }
  }
  return snapshot;
}

export async function GET(request: Request) {
  try {
    const identity = await authorized(request);
    if (!identity) {
      return NextResponse.json({ error: "انتهت جلسة الدخول أو الحساب غير مرتبط بمحل." }, { status: 401 });
    }

    const storeId = identity.storeId!;
    const states = await ensureState(storeId, identity.legacyOwner);
    const state = await states.findOne({ _id: storeId });
    const cursor = Number(state?.version || 1);
    const url = new URL(request.url);

    if (url.searchParams.get("bootstrap") === "1" || !url.searchParams.has("since")) {
      const snapshot = projectSnapshotForRole(
        await readSnapshot(storeId, identity.legacyOwner),
        String(identity.role || ""),
        String(identity.username || ""),
        String(identity.branchId || "")
      );
      return NextResponse.json({
        snapshot,
        cursor: Number(snapshot.version || cursor),
        principal: { username: identity.username, role: identity.role, branchId: identity.branchId },
        roleDefinitions: snapshot.systemSettings.roles,
        serverTime: new Date().toISOString()
      });
    }

    const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
    const events = await (await getDb()).collection<ShopEventRecord>("shop_events")
      .find({ tenantId: storeId, sequence: { $gt: since } })
      .sort({ sequence: 1 })
      .limit(500)
      .toArray();

    const lastSequence = events.length ? Number(events[events.length - 1].sequence || since) : since;
    const expectedCount = Math.min(Math.max(cursor - since, 0), 500);
    const complete = events.length === expectedCount &&
      events.every((event, index) => Number(event.sequence) === since + index + 1);
    const nextCursor = events.length === 500 ? lastSequence : cursor;

    const visibilitySnapshot = await readSnapshot(storeId, identity.legacyOwner);
    const visibleEvents = events.filter(event =>
      !event.operation || canViewSyncOperation(visibilitySnapshot, String(identity.role || ""), event.operation, String(identity.username || ""), String(event.createdBy || ""), String(identity.branchId || ""))
    );
    return NextResponse.json({
      events: visibleEvents.map((event) => ({
        id: String(event._id),
        sequence: Number(event.sequence || 0),
        deviceId: String(event.deviceId || ""),
        operation: event.operation || null
      })),
      // Role permissions are lightweight metadata. Send the current definitions
      // on every pull so staff clients receive revocations and grants even when
      // the settings event itself is not visible to them.
      roleDefinitions: visibilitySnapshot.systemSettings.roles,
      principal: { username: identity.username, role: identity.role, branchId: identity.branchId },
      cursor: nextCursor,
      complete,
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر قراءة البيانات.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await authorized(request);
    if (!identity) {
      return NextResponse.json({ error: "انتهت جلسة الدخول أو الحساب غير مرتبط بمحل." }, { status: 401 });
    }

    const storeId = identity.storeId!;
    const body = await request.json() as { ops?: ShopOperation[]; deviceId?: string };
    const ops = Array.isArray(body.ops) ? body.ops.slice(0, 100) : [];
    const deviceId = String(body.deviceId || identity.deviceId || "unknown-device").slice(0, 120);
    if (identity.deviceId && deviceId !== identity.deviceId) {
      return NextResponse.json({ error: "معرّف الجهاز لا يطابق جهاز الربط." }, { status: 403 });
    }
    const db = await getDb();
    const states = await ensureState(storeId, identity.legacyOwner);
    const appliedIds: string[] = [];
    const rejected: Array<{ id: string; reason: string; retryable?: boolean }> = [];

    for (const originalOperation of ops) {
      const operation = originalOperation;
      const id = String(operation?.id || "");
      if (!id || id.length > 120 || !String(operation?.type || "")) {
        rejected.push({ id: id || "unknown", reason: "بيانات المزامنة غير صالحة." });
        continue;
      }

      let rejection = "";
      let duplicate = false;

      const client = await getMongoClient();
      const session = client.startSession();

      try {
        await session.withTransaction(async () => {
          const events = db.collection<ShopEventRecord>("shop_events");
          const eventId = storeId + ":" + id;
          const existing = await events.findOne({ _id: eventId, tenantId: storeId }, { session });
          if (existing) {
            duplicate = true;
            return;
          }

          const current = await states.findOne({ _id: storeId }, { session });
          const currentVersion = Number(current?.version || 1);
          const currentSnapshot = normaliseSnapshot(current?.snapshot || current);
          currentSnapshot.version = currentVersion;

          if (!canPerformSyncOperation(
            currentSnapshot,
            String(identity.role || ""),
            operation,
            String(identity.username || ""),
            String(identity.branchId || "")
          )) {
            rejection = "ليس لديك صلاحية لتنفيذ هذه العملية. راجع مدير المؤسسة لتحديث دورك.";
            return;
          }

          // Append-only transactions can be safely replayed against the latest
          // state. Absolute edits must be rejected when another device changed
          // the shared state after this device's base revision.
          const baseVersion = Number(operation.baseVersion || 0);
          if (!isAppendOnlyOperation(currentSnapshot, operation) && baseVersion < currentVersion) {
            const externalChanges = await events.countDocuments({
              tenantId: storeId,
              sequence: { $gt: baseVersion, $exists: true },
              deviceId: { $ne: deviceId }
            }, { session });
            if (externalChanges > 0) {
              rejection = "تعارض: تم تعديل بيانات مشتركة من جهاز آخر بعد آخر مزامنة. لم نطبق هذا التعديل ولم نحذف نسختك المحلية.";
              return;
            }
          }

          const actor = String(identity.username || "");
          const stampedOperation: ShopOperation = { ...operation, payload: { ...(operation.payload || {}) } };
          const stampedPayload = stampedOperation.payload!;
          if (stampedOperation.type === "note.save") {
            const note = stampedPayload.note as Record<string, unknown> | undefined;
            if (note) stampedPayload.note = { ...note, ownerId: actor };
          } else if (stampedOperation.type === "note.delete") {
            stampedPayload.ownerId = actor;
          } else if (stampedOperation.type === "business.record.save" || stampedOperation.type === "hrms.save") {
            const key = stampedOperation.type === "business.record.save" ? "record" : "record";
            const record = stampedPayload[key] as Record<string, unknown> | undefined;
            if (record) stampedPayload[key] = { ...record, createdBy: identity.deviceId ? String(record.createdBy || actor) : actor };
          } else {
            const nestedKey = stampedOperation.type === "invoice.create" ? "invoice"
              : stampedOperation.type === "voucher.create" ? "voucher"
              : stampedOperation.type === "party.save" ? "party"
              : stampedOperation.type === "item.save" ? "item"
              : stampedOperation.type === "quote.save" ? "quote"
              : stampedOperation.type === "purchaseOrder.save" ? "purchaseOrder"
              : stampedOperation.type === "user.save" ? "user"
              : stampedOperation.type === "branch.save" ? "branch"
              : stampedOperation.type === "seller.save" ? "seller"
              : "";
            if (nestedKey) {
              const record = stampedPayload[nestedKey] as Record<string, unknown> | undefined;
              if (record) stampedPayload[nestedKey] = { ...record, createdBy: String(record.createdBy || actor) };
            }
            if (stampedOperation.type === "expense.create" || stampedOperation.type === "stock.request") {
              stampedPayload.createdBy = actor;
            }
          }
          if (stampedOperation.type === "invoice.create") {
            const invoice = stampedPayload.invoice as { cart?: Array<{ itemId: string; cost?: number }> } | undefined;
            if (invoice && Array.isArray(invoice.cart)) {
              invoice.cart = invoice.cart.map(line => {
                const item = currentSnapshot.items.find(entry => entry.id === line.itemId);
                return { ...line, cost: Number(line.cost || 0) > 0 ? Number(line.cost) : Number(item?.cost || 0) };
              });
            }
          }
          const nextSnapshot = applyShopOperation(currentSnapshot, stampedOperation);
          const nextVersion = currentVersion + 1;
          nextSnapshot.version = nextVersion;

          const result = await states.updateOne(
            { _id: storeId, version: currentVersion },
            { $set: { snapshot: nextSnapshot, updatedAt: new Date() }, $inc: { version: 1 } },
            { session }
          );

          if (result.modifiedCount !== 1) {
            throw new Error("حدث تحديث متزامن. أعد المزامنة للحصول على أحدث البيانات.");
          }

          await events.insertOne({
            _id: eventId,
            tenantId: storeId,
            type: operation.type,
            baseVersion: operation.baseVersion ?? null,
            sequence: nextVersion,
            deviceId,
            createdBy: String(identity.username || ""),
            operation: stampedOperation,
            createdAt: operation.createdAt ? new Date(operation.createdAt) : new Date(),
            syncedAt: new Date()
          }, { session });
        });

        if (rejection) rejected.push({ id, reason: rejection });
        else {
          appliedIds.push(id);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "تعذر تطبيق العملية على قاعدة البيانات.";
        const retryable = message.includes("حدث تحديث متزامن") ||
          message.includes("WriteConflict") ||
          message.includes("TransientTransactionError") ||
          message.includes("UnknownTransactionCommitResult");
        rejected.push({ id, reason: message, ...(retryable ? { retryable: true } : {}) });
      } finally {
        await session.endSession();
      }
    }

    const snapshot = projectSnapshotForRole(
      await readSnapshot(storeId, identity.legacyOwner),
      String(identity.role || ""),
      String(identity.username || ""),
      String(identity.branchId || "")
    );
    return NextResponse.json({
      snapshot,
      roleDefinitions: snapshot.systemSettings.roles,
      principal: { username: identity.username, role: identity.role, branchId: identity.branchId },
      appliedIds,
      rejected,
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذرت المزامنة.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
