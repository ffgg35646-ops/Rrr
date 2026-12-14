import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";

export const runtime = "nodejs";

const SETTINGS_ID = "owner-global";
type OwnerSettingsRecord = Document & { _id: string; whatsapp?: string; updatedAt?: Date };

export async function GET(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const record = await (await getDb()).collection<OwnerSettingsRecord>("owner_admin_settings").findOne({ _id: SETTINGS_ID });
    return NextResponse.json({ whatsapp: String(record?.whatsapp || "") });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر تحميل الإعدادات.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const body = await request.json() as { whatsapp?: string };
    const whatsapp = String(body.whatsapp || "").replace(/[^0-9]/g, "");
    if (whatsapp && (whatsapp.length < 8 || whatsapp.length > 15)) {
      return NextResponse.json({ error: "أدخل رقم واتساب مع مفتاح الدولة، من 8 إلى 15 رقمًا." }, { status: 400 });
    }
    await (await getDb()).collection<OwnerSettingsRecord>("owner_admin_settings").updateOne(
      { _id: SETTINGS_ID },
      { $set: { whatsapp, updatedAt: new Date() } },
      { upsert: true }
    );
    return NextResponse.json({ ok: true, whatsapp });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر حفظ رقم واتساب.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
