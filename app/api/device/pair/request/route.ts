import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { deviceId?: string; deviceSecret?: string };
    const deviceId = String(body.deviceId || "");
    const deviceSecret = String(body.deviceSecret || "");
    if (!/^[a-zA-Z0-9_-]{12,120}$/.test(deviceId) || deviceSecret.length < 32 || deviceSecret.length > 180) {
      return NextResponse.json({ error: "بيانات الجهاز غير صالحة." }, { status: 400 });
    }
    const retryAfter = await rateLimitExceeded([
      { scope: "device-pair-request-ip", identity: requestIp(request), limit: 20, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json(
      { error: "طلبات ربط كثيرة من هذا الاتصال. حاول مرة أخرى بعد انتهاء المهلة." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    const db = await getDb();
    const codes = db.collection("device_pairing_codes");
    await codes.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    const recent = await codes.countDocuments({ deviceId, createdAt: { $gt: new Date(Date.now() - 60 * 60 * 1000) } });
    if (recent >= 5) return NextResponse.json({ error: "تم تجاوز عدد طلبات الربط. حاول بعد ساعة." }, { status: 429 });
    await codes.updateMany({ deviceId, status: "pending" }, { $set: { status: "superseded", supersededAt: new Date() } });
    const code = randomBytes(20).toString("hex").toUpperCase();
    const now = new Date();
    await codes.insertOne({
      codeHash: hashSecret(code), deviceId, deviceSecretHash: hashSecret(deviceSecret),
      status: "pending", createdAt: now, expiresAt: new Date(now.getTime() + 15 * 60 * 1000)
    });
    return NextResponse.json({ code, expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString() });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء كود الربط." }, { status: 503 });
  }
}
