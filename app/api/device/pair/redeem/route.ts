import { NextResponse } from "next/server";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";
import { getAccountOwner } from "@/lib/owner-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const owner = await getAccountOwner(request);
    if (!owner) return NextResponse.json({ error: "ربط أجهزة Windows متاح لمالك المؤسسة أو المدير فقط." }, { status: 403 });
    const session = owner.session;
    const username = owner.user.username;
    const body = await request.json() as { code?: string };
    const code = String(body.code || "").replace(/\s/g, "").toUpperCase();
    if (!/^[A-Z0-9]{40}$/.test(code)) return NextResponse.json({ error: "كود الربط يجب أن يتكون من 40 حرفًا." }, { status: 400 });

    const db = await getDb();
    const codes = db.collection("device_pairing_codes");
    const links = db.collection("device_links");
    // Migrate the legacy one-device-per-account indexes. Device IDs stay unique,
    // while a single account may now have multiple active Windows devices.
    const existingIndexes = await links.listIndexes().toArray();
    for (const index of existingIndexes) {
      const keys = index.key && typeof index.key === "object" ? index.key as Record<string, unknown> : {};
      if (index.unique && (Object.prototype.hasOwnProperty.call(keys, "accountId") || Object.prototype.hasOwnProperty.call(keys, "accountLock"))) {
        await links.dropIndex(String(index.name));
      }
    }
    await links.createIndex({ accountId: 1, status: 1 });
    await links.createIndex({ deviceLock: 1 }, { unique: true, partialFilterExpression: { deviceLock: { $exists: true } } });

    // Claiming the one-time code and creating the pending device link must be
    // atomic. Otherwise a failed insert can permanently consume a valid code.
    const client = await getMongoClient();
    const transaction = client.startSession();
    const outcome: { rejection: { error: string; status: number } | null } = { rejection: null };

    try {
      await transaction.withTransaction(async () => {
        outcome.rejection = null;
        const pairing = await codes.findOne({
          codeHash: hashSecret(code),
          status: "pending",
          expiresAt: { $gt: new Date() }
        }, { session: transaction });

        if (!pairing) {
          outcome.rejection = { error: "الكود غير صالح أو منتهي أو تم استخدامه.", status: 404 };
          return;
        }

        const deviceExisting = await links.findOne({
          deviceId: pairing.deviceId,
          status: { $in: ["active", "pending"] },
          revokedAt: { $exists: false }
        }, { session: transaction });
        if (deviceExisting) {
          outcome.rejection = { error: "هذا البرنامج مرتبط بالفعل بحساب آخر. افصل الربط السابق أولًا.", status: 409 };
          return;
        }

        const claimed = await codes.updateOne({
          _id: pairing._id,
          status: "pending",
          expiresAt: { $gt: new Date() }
        }, {
          $set: {
            status: "claimed",
            claimedAt: new Date(),
            accountId: session.accountId,
            storeId: session.storeId,
            username
          }
        }, { session: transaction });

        if (claimed.modifiedCount !== 1) {
          outcome.rejection = { error: "تم استخدام الكود بالفعل.", status: 409 };
          return;
        }

        await links.insertOne({
          accountId: session.accountId,
          storeId: session.storeId,
          username,
          deviceId: pairing.deviceId,
          deviceLock: pairing.deviceId,
          deviceSecretHash: pairing.deviceSecretHash,
          status: "pending",
          createdAt: new Date(),
          pairingCodeId: pairing._id
        }, { session: transaction });
      });
    } finally {
      await transaction.endSession();
    }

    if (outcome.rejection) return NextResponse.json({ error: outcome.rejection.error }, { status: outcome.rejection.status });
    return NextResponse.json({ ok: true, message: "تم قبول الكود. افتح البرنامج ليكمل تأكيد الربط." });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && Number((error as { code?: unknown }).code) === 11000) {
      return NextResponse.json({ error: "الحساب أو البرنامج مرتبط بالفعل بجهاز آخر." }, { status: 409 });
    }
    return NextResponse.json({ error: "تعذر إتمام ربط الجهاز." }, { status: 503 });
  }
}
