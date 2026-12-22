import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, createSession, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { normalisePlatformCatalog, pagesForDomain } from "@/lib/platform-catalog";
import { hasBusinessDomainChanged, isResetPrivilegedRole } from "@/lib/data-reset-policy";
import { resetTenantForBusinessDomainChange } from "@/lib/tenant-data-reset";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  try {
    const token = bearerToken(request);
    const session = verifySession(token);
    const db = await getDb();
    const users = db.collection("users");

    let actor: Record<string, unknown> | null = null;
    let accountId = "";
    let storeId = "";
    let actorId: ObjectId | null = null;
    let legacyOwner = false;

    if (session?.storeId && session.accountId && ObjectId.isValid(session.sub)) {
      accountId = String(session.accountId);
      storeId = String(session.storeId);
      actorId = new ObjectId(session.sub);
      actor = await users.findOne({
        _id: actorId,
        accountId,
        storeId,
        active: { $ne: false }
      });
      legacyOwner = Boolean(session.legacyOwner || (actor as { legacyOwner?: boolean } | null)?.legacyOwner);
    } else {
      const device = await getActiveDevice(request);
      if (!device?.accountId || !device?.storeId || !device.deviceId) {
        return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
      }
      accountId = String(device.accountId);
      storeId = String(device.storeId);
      const admins = await users.find({
        accountId,
        storeId,
        active: { $ne: false },
        $or: [{ role: { $in: ["owner", "admin"] } }, { legacyOwner: true }]
      }).toArray();
      const selected = admins.find(user => String(user.role || "").toLowerCase() === "owner") ||
        admins.find(user => String(user.role || "").toLowerCase() === "admin") || admins[0];
      if (selected && selected._id instanceof ObjectId) {
        actor = selected;
        actorId = selected._id;
        legacyOwner = Boolean(selected.legacyOwner);
      }
    }

    if (!actor || !actorId) return NextResponse.json({ error: "الحساب غير موجود أو موقوف." }, { status: 403 });
    if (!isResetPrivilegedRole(actor.role, legacyOwner)) {
      return NextResponse.json({ error: "تغيير نظام المنشأة متاح للمالك أو المدير فقط." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({})) as {
      domainKey?: string;
      customDomainName?: string;
      businessStoreName?: string;
      businessSpecialization?: string;
      confirmDataReset?: string;
    };
    const domainKey = String(body.domainKey || "").trim();
    const customDomainName = String(body.customDomainName || "").trim().slice(0, 100);
    const businessStoreName = String(body.businessStoreName || actor.businessStoreName || "").trim().slice(0, 120);
    const businessSpecialization = String(body.businessSpecialization || actor.businessSpecialization || "").trim().slice(0, 120);

    if (!domainKey) return NextResponse.json({ error: "اختر مجال النشاط." }, { status: 400 });
    if (!businessStoreName || !businessSpecialization) {
      return NextResponse.json({ error: "اكتب اسم النشاط والتخصص قبل المتابعة." }, { status: 400 });
    }

    const settings = await db.collection<{ _id: string; systemCatalog?: unknown }>("owner_admin_settings").findOne({ _id: "owner-global" });
    const catalog = normalisePlatformCatalog(settings?.systemCatalog);
    if (domainKey === "custom") {
      if (!customDomainName) return NextResponse.json({ error: "اكتب اسم المجال." }, { status: 400 });
    } else if (!catalog.systems.some(item => item.enabled && item.key === domainKey)) {
      return NextResponse.json({ error: "هذا النظام غير متاح حاليًا. تواصل مع الإدارة." }, { status: 403 });
    }

    const domainName = domainKey === "custom"
      ? customDomainName
      : String(catalog.systems.find(item => item.key === domainKey)?.name || "");
    const profile = {
      businessDomainKey: domainKey,
      businessDomainName: domainName,
      businessStoreName,
      businessSpecialization
    };
    const existingState = await db.collection<{ snapshot?: Record<string, unknown> }>("shop_state").findOne(
      { _id: storeId },
      { projection: { snapshot: 1 } }
    );
    const existingSnapshot = existingState?.snapshot || {};
    const currentDomainKey = actor.businessDomainKey || existingSnapshot.businessDomainKey;
    const currentDomainName = actor.businessDomainName || existingSnapshot.businessDomainName;

    const domainChanged = hasBusinessDomainChanged(
      currentDomainKey,
      currentDomainName,
      profile.businessDomainKey,
      profile.businessDomainName
    );

    if (domainChanged) {
      if (body.confirmDataReset !== "DELETE_CURRENT_BUSINESS_DATA") {
        return NextResponse.json({
          error: "سيتم حذف كل بيانات المجال الحالي نهائيًا وإنشاء قاعدة بيانات جديدة للمجال المختار. سيظل الاشتراك والترخيص محفوظين. يلزم تأكيد العملية للمتابعة.",
          requiresDataResetConfirmation: true
        }, { status: 409 });
      }

      const reset = await resetTenantForBusinessDomainChange({
        db,
        client: await getMongoClient(),
        accountId,
        oldStoreId: storeId,
        actorId,
        legacyOwner,
        profile
      });
      const refreshedActor = await users.findOne({ _id: actorId, accountId, storeId: reset.storeId });
      const nextToken = session && refreshedActor
        ? createSession({
            id: String(actorId),
            username: String(refreshedActor.username || session.username),
            accountId,
            storeId: reset.storeId,
            legacyOwner: Boolean(refreshedActor.legacyOwner || session.legacyOwner),
            deviceId: session.deviceId
          })
        : undefined;

      return NextResponse.json({
        success: true,
        reset: true,
        databaseRecreated: true,
        ...profile,
        storeId: reset.storeId,
        cursor: reset.cursor,
        dataResetVersion: reset.cursor,
        snapshot: reset.snapshot,
        ...(nextToken ? { token: nextToken } : {}),
        allowedPageIds: [...pagesForDomain(catalog, domainKey, customDomainName)]
      });
    }

    const update = {
      ...profile,
      businessDomainUpdatedAt: new Date()
    };
    await users.updateMany({ accountId, storeId }, { $set: update });
    return NextResponse.json({
      success: true,
      ...update,
      businessDomainUpdatedAt: update.businessDomainUpdatedAt.toISOString(),
      allowedPageIds: [...pagesForDomain(catalog, domainKey, customDomainName)]
    });
  } catch (error) {
    console.error("[auth/domain] failed", error);
    return NextResponse.json({
      error: error instanceof Error && /تغيرت بيانات المنشأة|لم يتم العثور على حساب|تعذر نقل حساب/.test(error.message)
        ? error.message
        : "تعذر حفظ مجال الحساب."
    }, { status: 503 });
  }
}
