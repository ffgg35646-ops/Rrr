import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { normalisePlatformCatalog, pagesForDomain } from "@/lib/platform-catalog";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  try {
    const session = verifySession(bearerToken(request));
    if (!session?.sub || !session.accountId || !session.storeId || !ObjectId.isValid(session.sub)) {
      return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
    }
    const body = await request.json().catch(() => ({})) as { domainKey?: string; customDomainName?: string; businessStoreName?: string; businessSpecialization?: string };
    const domainKey = String(body.domainKey || "").trim();
    const customDomainName = String(body.customDomainName || "").trim().slice(0, 100);
    const businessStoreName = String(body.businessStoreName || "").trim().slice(0, 120);
    const businessSpecialization = String(body.businessSpecialization || "").trim().slice(0, 120);
    if (!businessStoreName) return NextResponse.json({ error: "اكتب اسم النشاط." }, { status: 400 });
    if (!businessSpecialization) return NextResponse.json({ error: "اكتب التخصص." }, { status: 400 });
    const db = await getDb();
    const users = db.collection("users");
    const user = await users.findOne({
      _id: new ObjectId(session.sub), accountId: session.accountId, storeId: session.storeId, active: { $ne: false }
    });
    if (!user) return NextResponse.json({ error: "الحساب غير موجود أو موقوف." }, { status: 403 });
    if (!session.legacyOwner && !["owner", "admin"].includes(String(user.role || "").trim().toLowerCase())) {
      return NextResponse.json({ error: "تغيير نظام المنشأة متاح للمالك أو المدير فقط." }, { status: 403 });
    }
    const settings = await db.collection<{ _id: string; systemCatalog?: unknown }>("owner_admin_settings").findOne({ _id: "owner-global" });
    const catalog = normalisePlatformCatalog(settings?.systemCatalog);
    if (domainKey === "custom") {
      if (!customDomainName) return NextResponse.json({ error: "اكتب اسم المجال." }, { status: 400 });
      // An unmapped custom domain is accepted, but will see no specialised pages until the platform owner maps it.
    } else if (!catalog.systems.some((item) => item.enabled && item.key === domainKey)) {
      return NextResponse.json({ error: "هذا النظام غير متاح حاليًا. تواصل مع الإدارة." }, { status: 403 });
    }
    const update = { businessDomainKey: domainKey, businessDomainName: domainKey === "custom" ? customDomainName : String(catalog.systems.find((item) => item.key === domainKey)?.name || ""), businessStoreName, businessSpecialization, businessDomainUpdatedAt: new Date() };
    await users.updateMany({ accountId: session.accountId, storeId: session.storeId }, { $set: update });
    return NextResponse.json({ success: true, ...update, businessDomainUpdatedAt: update.businessDomainUpdatedAt.toISOString(), allowedPageIds: [...pagesForDomain(catalog, domainKey, customDomainName)] });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ مجال الحساب." }, { status: 503 });
  }
}
