import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import {
  applyShopOperation,
  createDefaultSnapshot,
  normaliseSnapshot,
  type ShopOperation,
  type ShopSnapshot
} from "@/lib/shop-data";

export const runtime = "nodejs";

type ShopStateRecord = Document & { _id: string; version?: number; snapshot?: unknown };
type ShopEventRecord = Document & { _id: string; type?: string; baseVersion?: number | null; createdAt?: Date };

async function authorized(request: Request) {
  return verifySession(bearerToken(request));
}

async function ensureState() {
  const db = await getDb();
  const states = db.collection<ShopStateRecord>("shop_state");
  await states.updateOne(
    { _id: "main" },
    { $setOnInsert: { version: 1, snapshot: createDefaultSnapshot(), updatedAt: new Date() } },
    { upsert: true }
  );
  return states;
}

function isOverwriteOperation(operation: ShopOperation, snapshot: ShopSnapshot) {
  const payload = operation.payload || {};
  if (operation.type === "rename" || operation.type === "balances.set") return true;
  if (operation.type === "stock.adjust") return payload.mode === "set" || payload.mode === "opening";
  if (operation.type === "stock.count.save") return true;
  if (operation.type === "item.save") {
    const item = payload.item as { id?: string } | undefined;
    return snapshot.items.some((entry) => entry.id === String(item?.id || ""));
  }
  if (operation.type === "party.save") {
    const party = payload.party as { id?: string } | undefined;
    return snapshot.parties.some((entry) => entry.id === String(party?.id || ""));
  }
  if (operation.type === "branch.save") {
    const branch = payload.branch as { id?: string } | undefined;
    return snapshot.branches.some((entry) => entry.id === String(branch?.id || ""));
  }
  if (operation.type === "seller.save") {
    const seller = payload.seller as { id?: string } | undefined;
    return snapshot.sellers.some((entry) => entry.id === String(seller?.id || ""));
  }
  if (operation.type === "user.save") {
    const user = payload.user as { id?: string } | undefined;
    return snapshot.users.some((entry) => entry.id === String(user?.id || ""));
  }
  return [
    "item.toggle", "party.toggle", "branch.toggle",
    "seller.toggle", "user.toggle"
  ].includes(operation.type);
}

async function readSnapshot(): Promise<ShopSnapshot> {
  const states = await ensureState();
  const state = await states.findOne({ _id: "main" });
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
      .find({ type: { $in: ["sale", "purchase", "expense"] } })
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
    if (!(await authorized(request))) {
      return NextResponse.json({ error: "انتهت جلسة الدخول. اتصل بالإنترنت وسجل الدخول مجددًا." }, { status: 401 });
    }
    return NextResponse.json({ snapshot: await readSnapshot(), serverTime: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر قراءة البيانات.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    if (!(await authorized(request))) {
      return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
    }

    const body = await request.json() as { ops?: ShopOperation[] };
    const ops = Array.isArray(body.ops) ? body.ops.slice(0, 100) : [];
    const db = await getDb();
    const states = await ensureState();
    const appliedIds: string[] = [];
    const rejected: Array<{ id: string; reason: string; retryable?: boolean }> = [];
    let acceptedInBatch = 0;

    for (const operation of ops) {
      const id = String(operation?.id || "");
      if (!id || id.length > 120 || !String(operation?.type || "")) {
        rejected.push({ id: id || "unknown", reason: "بيانات المزامنة غير صالحة." });
        continue;
      }

      let rejection = "";
      let duplicate = false;
      let duplicateBaseVersion: number | null = null;
      const client = await getMongoClient();
      const session = client.startSession();

      try {
        await session.withTransaction(async () => {
          const events = db.collection<ShopEventRecord>("shop_events");
          const existing = await events.findOne({ _id: id }, { session });
          if (existing) {
            duplicate = true;
            duplicateBaseVersion = Number.isFinite(Number(existing.baseVersion)) ? Number(existing.baseVersion) : null;
            return;
          }

          const current = await states.findOne({ _id: "main" }, { session });
          const currentVersion = Number(current?.version || 1);
          const currentSnapshot = normaliseSnapshot(current?.snapshot || current);
          currentSnapshot.version = currentVersion;

          // Absolute edits are accepted only if their source revision is still
          // the one expected after earlier operations from this same sync batch.
          // Append-only and delta operations can still apply to the latest snapshot.
          if (operation.baseVersion !== undefined && isOverwriteOperation(operation, currentSnapshot)) {
            const expectedVersion = Number(operation.baseVersion) + acceptedInBatch;
            if (!Number.isFinite(expectedVersion) || expectedVersion !== currentVersion) {
              rejection = "تعارض: توجد نسخة أونلاين أحدث لهذا العنصر. تم الاحتفاظ بتحديث الأونلاين.";
              return;
            }
          }

          const nextSnapshot = applyShopOperation(currentSnapshot, operation);
          const nextVersion = currentVersion + 1;
          nextSnapshot.version = nextVersion;

          const result = await states.updateOne(
            { _id: "main", version: currentVersion },
            { $set: { snapshot: nextSnapshot, updatedAt: new Date() }, $inc: { version: 1 } },
            { session }
          );

          if (result.modifiedCount !== 1) {
            throw new Error("حدث تحديث متزامن. أعد المزامنة للحصول على أحدث البيانات.");
          }

          await events.insertOne({
            _id: id,
            type: operation.type,
            baseVersion: operation.baseVersion ?? null,
            createdAt: operation.createdAt ? new Date(operation.createdAt) : new Date(),
            syncedAt: new Date()
          }, { session });
        });

        if (rejection) rejected.push({ id, reason: rejection });
        else {
          appliedIds.push(id);
          if (!duplicate || duplicateBaseVersion === Number(operation.baseVersion)) acceptedInBatch += 1;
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

    const snapshot = await readSnapshot();
    return NextResponse.json({
      snapshot,
      appliedIds,
      rejected,
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذرت المزامنة.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
