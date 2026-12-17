import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";
import { normalisePlatformCatalog, type PlatformCatalog } from "@/lib/platform-catalog";

export const runtime = "nodejs";

const SETTINGS_ID = "owner-global";
type OwnerSettingsRecord = Document & { _id: string; whatsapp?: string; systemCatalog?: PlatformCatalog; trialDuration?: { value: number; unit: "hours" | "days" }; updatedAt?: Date };

export async function GET(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const record = await (await getDb()).collection<OwnerSettingsRecord>("owner_admin_settings").findOne({ _id: SETTINGS_ID });
    return NextResponse.json({ whatsapp: String(record?.whatsapp || ""), systemCatalog: normalisePlatformCatalog(record?.systemCatalog), trialDuration: record?.trialDuration || { value: 1000, unit: "days" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل إعدادات لوحة المالك حاليًا." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const body = await request.json() as { whatsapp?: string; systemCatalog?: unknown; trialDuration?: { value?: number; unit?: string } };
    const whatsapp = body.whatsapp === undefined ? undefined : String(body.whatsapp || "").replace(/[^0-9]/g, "");
    if (whatsapp && (whatsapp.length < 8 || whatsapp.length > 15)) {
      return NextResponse.json({ error: "أدخل رقم واتساب مع مفتاح الدولة، من 8 إلى 15 رقمًا." }, { status: 400 });
    }
    let trialDuration: { value: number; unit: "hours" | "days" } | undefined;
    if (body.trialDuration !== undefined) {
      const value = Number(body.trialDuration.value);
      const unit = body.trialDuration.unit;
      if (!Number.isSafeInteger(value) || value < 1 || value > 876000 || (unit !== "hours" && unit !== "days")) {
        return NextResponse.json({ error: "مدة التجربة يجب أن تكون رقمًا صحيحًا من 1 إلى 876000، والوحدة ساعات أو أيام." }, { status: 400 });
      }
      trialDuration = { value, unit };
    }
    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (whatsapp !== undefined) update.whatsapp = whatsapp;
    if (body.systemCatalog !== undefined) update.systemCatalog = normalisePlatformCatalog(body.systemCatalog);
    if (trialDuration) update.trialDuration = trialDuration;
    await (await getDb()).collection<OwnerSettingsRecord>("owner_admin_settings").updateOne(
      { _id: SETTINGS_ID }, { $set: update }, { upsert: true }
    );
    return NextResponse.json({ ok: true, ...(whatsapp !== undefined ? { whatsapp } : {}), ...(body.systemCatalog !== undefined ? { systemCatalog: update.systemCatalog } : {}), ...(trialDuration ? { trialDuration } : {}) });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ رقم واتساب حاليًا." }, { status: 503 });
  }
}
