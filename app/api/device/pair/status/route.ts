import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { deviceId?: string; deviceSecret?: string };
    const deviceId = String(body.deviceId || ""), deviceSecret = String(body.deviceSecret || "");
    if (!deviceId || deviceSecret.length < 32) return NextResponse.json({ error: "بيانات الجهاز غير صالحة." }, { status: 400 });
    const link = await (await getDb()).collection("device_links").findOne({
      deviceId, deviceSecretHash: hashSecret(deviceSecret), status: "active", revokedAt: { $exists: false }
    });
    return NextResponse.json({ linked: Boolean(link) });
  } catch {
    return NextResponse.json({ error: "تعذر التحقق من حالة الجهاز." }, { status: 503 });
  }
}
