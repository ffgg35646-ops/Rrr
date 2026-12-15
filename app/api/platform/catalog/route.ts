import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { normalisePlatformCatalog } from "@/lib/platform-catalog";

export const runtime = "nodejs";

export async function GET() {
  try {
    const record = await (await getDb()).collection<{ _id: string; systemCatalog?: unknown }>("owner_admin_settings").findOne({ _id: "owner-global" });
    return NextResponse.json({ systemCatalog: normalisePlatformCatalog(record?.systemCatalog) }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل إعدادات الأنظمة." }, { status: 503 });
  }
}
