import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { ownerAdminFromRequest } from "@/lib/owner-admin";

export const runtime = "nodejs";

function validDeviceId(value: unknown) {
  return typeof value === "string" && /^dev_[a-f0-9]{32}$/i.test(value);
}

export async function POST(request: Request) {
  try {
    const device = await getActiveDevice(request);
    if (!device) return NextResponse.json({ error: "الجهاز غير مرتبط بترخيص نشط." }, { status: 401 });

    const raw = await request.text();
    if (raw.length > 900_000) return NextResponse.json({ error: "تقرير التشخيص أكبر من الحد المسموح." }, { status: 413 });
    let body: { deviceId?: unknown; report?: unknown };
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "بيانات التقرير غير صالحة." }, { status: 400 }); }
    if (!validDeviceId(body.deviceId) || body.deviceId !== device.deviceId ||
        !body.report || typeof body.report !== "object" || Array.isArray(body.report)) {
      return NextResponse.json({ error: "هوية الجهاز أو التقرير غير مطابق." }, { status: 400 });
    }

    const report = body.report as Record<string, unknown>;
    const checkedAt = new Date(String(report.checkedAt || ""));
    if (!Number.isFinite(checkedAt.getTime())) return NextResponse.json({ error: "وقت الفحص غير صالح." }, { status: 400 });
    const db = await getDb();
    const now = new Date();
    await db.collection("scale_device_inventory").updateOne(
      { accountId: device.accountId, storeId: device.storeId, deviceId: device.deviceId },
      {
        $set: {
          accountId: device.accountId,
          storeId: device.storeId,
          deviceId: device.deviceId,
          username: device.username,
          platform: "windows",
          report,
          checkedAt,
          lastSeenAt: now,
          updatedAt: now
        },
        $setOnInsert: { createdAt: now }
      },
      { upsert: true }
    );
    return NextResponse.json({ ok: true, checkedAt: now.toISOString() });
  } catch (error) {
    console.error("[scale-inventory/report] failed", error);
    return NextResponse.json({ error: "تعذر حفظ تقرير أجهزة الميزان." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const url = new URL(request.url);
    const deviceId = String(url.searchParams.get("deviceId") || "");
    const filter = deviceId ? { deviceId } : {};
    const records = await (await getDb()).collection("scale_device_inventory")
      .find(filter)
      .sort({ lastSeenAt: -1 })
      .limit(500)
      .toArray();
    return NextResponse.json({
      reports: records.map((record) => ({
        deviceId: record.deviceId,
        username: record.username || "—",
        checkedAt: record.checkedAt,
        lastSeenAt: record.lastSeenAt,
        report: record.report
      }))
    });
  } catch (error) {
    console.error("[scale-inventory] read failed", error);
    return NextResponse.json({ error: "تعذر تحميل جرد أجهزة الميزان." }, { status: 503 });
  }
}
