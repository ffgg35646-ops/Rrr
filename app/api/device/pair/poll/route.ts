import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { deviceId?: string; deviceSecret?: string };
    const deviceId = String(body.deviceId || ""), deviceSecret = String(body.deviceSecret || "");
    if (!/^[a-zA-Z0-9_-]{12,120}$/.test(deviceId) || deviceSecret.length < 32 || deviceSecret.length > 180) return NextResponse.json({ error: "بيانات الجهاز غير صالحة." }, { status: 400 });
    const db = await getDb();
    const links = db.collection("device_links");
    const link = await links.findOne({ deviceId, deviceSecretHash: hashSecret(deviceSecret), status: "pending" });
    if (!link) {
      const active = await links.findOne({ deviceId, deviceSecretHash: hashSecret(deviceSecret), status: "active" });
      if (active) {
        const recoveredToken = newSecret(48);
        await links.updateOne({ _id: active._id, status: "active" }, { $set: { tokenHash: hashSecret(recoveredToken), lastSeenAt: new Date() } });
        return NextResponse.json({ linked: true, alreadyLinked: true, deviceToken: recoveredToken, storeId: active.storeId, ownerUsername: String(active.username || "").trim().toLowerCase() });
      }
      return NextResponse.json({ linked: false });
    }
    const token = newSecret(48);
    const changed = await links.updateOne({ _id: link._id, status: "pending" }, {
      $set: { status: "active", tokenHash: hashSecret(token), activatedAt: new Date() }
    });
    if (changed.modifiedCount !== 1) return NextResponse.json({ error: "تعذر تأكيد الربط. أعد المحاولة." }, { status: 409 });
    await db.collection("device_pairing_codes").updateOne({ _id: link.pairingCodeId }, { $set: { status: "used", usedAt: new Date() } });
    return NextResponse.json({ linked: true, deviceToken: token, storeId: link.storeId, ownerUsername: String(link.username || "").trim().toLowerCase() });
  } catch {
    return NextResponse.json({ error: "تعذر التحقق من حالة الربط." }, { status: 503 });
  }
}
