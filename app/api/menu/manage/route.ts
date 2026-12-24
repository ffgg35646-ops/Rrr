import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { randomBytes } from "node:crypto";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { canApplyOperation, canAccessBranchOperation, canViewOperation, type AccessContext } from "@/lib/access-control";
import {
  applyShopOperation,
  createDefaultSnapshot,
  normaliseSnapshot,
  type ShopOperation,
  type ShopSnapshot
} from "@/lib/shop-data";
import { transitionPublicMenuOrder, type MenuOrderStatus, type PublicMenuOrder } from "@/lib/menu-order-workflow";

export const runtime = "nodejs";

async function manager(request: Request) {
  const session = verifySession(bearerToken(request));
  if (!session?.storeId || !ObjectId.isValid(session.sub)) return null;
  const db = await getDb();
  const actor = await db.collection("users").findOne({ _id: new ObjectId(session.sub), accountId: session.accountId });
  if (!actor || actor.active === false) return null;
  const state = await db.collection<{ _id: string; snapshot?: Partial<ShopSnapshot> }>("shop_state").findOne({ _id: String(session.storeId) });
  const snapshot = normaliseSnapshot(state?.snapshot || (state as unknown as Partial<ShopSnapshot> | null) || createDefaultSnapshot());
  const privileged = Boolean(session.legacyOwner) || actor.role === "owner" || actor.role === "admin";
  const branchId = String(actor.branchId || "").trim();
  if (!privileged && !branchId) return null;
  const access: AccessContext = {
    privileged,
    roleName: String(actor.role || ""),
    branchId
  };
  return { session, db, snapshot, access, storeId: String(session.storeId) };
}

const permissionOperation = (type: string): ShopOperation => ({
  id: "public-menu-permission-check",
  type,
  payload: {},
  createdAt: new Date().toISOString()
});

function canManageMenu(snapshot: ShopSnapshot, access: AccessContext, type: string) {
  return canApplyOperation(snapshot, access, permissionOperation(type));
}

export async function GET(request: Request) {
  try {
  const context = await manager(request);
  if (!context) return NextResponse.json({ error: "انتهت جلسة الدخول أو الحساب غير نشط." }, { status: 401 });
  if (!canViewOperation(context.snapshot, context.access, permissionOperation("delivery.update"))) {
    return NextResponse.json({ error: "ليس لديك صلاحية عرض طلبات المنيو الإلكتروني." }, { status: 403 });
  }
  const [menu, orders] = await Promise.all([
    context.db.collection("public_menus").findOne({ storeId: context.storeId }),
    context.db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders")
      .find({ storeId: context.storeId, ...(context.access.privileged || context.access.branchId === "*" ? {} : { branchId: context.access.branchId }) })
      .sort({ createdAt: -1 }).limit(100).toArray()
  ]);
  const popularItems = new Map<string, number>();
  const busyHours = new Map<string, number>();
  for (const order of orders) {
    for (const line of (Array.isArray(order.lines) ? order.lines : []) as Array<Record<string, unknown>>) {
      const name = String(line.name || "صنف");
      popularItems.set(name, (popularItems.get(name) || 0) + Number(line.quantity || 0));
    }
    const date = order.createdAt instanceof Date ? order.createdAt : new Date(String(order.createdAt || ""));
    if (!Number.isNaN(date.getTime())) { const hour = String(date.getHours()).padStart(2, "0") + ":00"; busyHours.set(hour, (busyHours.get(hour) || 0) + 1); }
  }
  const analytics = {
    ordersCount: orders.length,
    ordersValue: orders.reduce((sum, order) => sum + Number(order.total || 0), 0),
    rejectedCount: orders.filter((order) => order.status === "ملغي").length,
    averageRating: orders.filter((order) => Number(order.rating) > 0).length ? orders.filter((order) => Number(order.rating) > 0).reduce((sum, order) => sum + Number(order.rating), 0) / orders.filter((order) => Number(order.rating) > 0).length : 0,
    popularItems: [...popularItems.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([name,count])=>({name,count})),
    busyHours: [...busyHours.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([hour,count])=>({hour,count}))
  };
  return NextResponse.json({
    analytics,
    menu: menu ? {
      slug: menu.slug, title: menu.title, enabled: menu.enabled,
      phone: menu.phone || "", address: menu.address || "", branchId: menu.branchId || "",
      logoUrl: menu.logoUrl || "", coverUrl: menu.coverUrl || "", primaryColor: menu.primaryColor || "#6d28d9",
      language: menu.language || "ar", acceptingOrders: menu.acceptingOrders !== false,
      serviceModes: menu.serviceModes || { dineIn: true, pickup: true, delivery: true },
      openingHours: menu.openingHours || "", openingTime: menu.openingTime || "", closingTime: menu.closingTime || "",
      scheduleEnabled: menu.scheduleEnabled === true, timeZone: menu.timeZone || "Africa/Cairo", tables: menu.tables || [], deliveryZones: menu.deliveryZones || [],
      promotions: menu.promotions || [], menuItems: menu.menuItems || {}, categoryOrder: menu.categoryOrder || [],
    } : null,
    orders: orders.map(({ _id, storeId, ...order }) => ({ id: String(_id), ...order }))
  }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[menu/manage-get] request failed", error);
    return NextResponse.json({ error: "تعذر تحميل إدارة المنيو والطلبات الآن، يمكنك المحاولة لاحقًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  try {
  const context = await manager(request);
  if (!context) return NextResponse.json({ error: "انتهت جلسة الدخول أو الحساب غير نشط." }, { status: 401 });
  const parsedBody = await request.json().catch(() => ({}));
  const body = parsedBody && typeof parsedBody === "object" ? parsedBody as Record<string, unknown> : {};
  const action = String(body.action || "");
  const { db, storeId, access } = context;

  if (action === "save-menu") {
    if (!canManageMenu(context.snapshot, access, "delivery.update")) {
      return NextResponse.json({ error: "ليس لديك صلاحية تعديل إعدادات المنيو الإلكتروني." }, { status: 403 });
    }
    const slug = String(body.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").slice(0, 48);
    const title = String(body.title || "").trim().slice(0, 100);
    if (slug.length < 3 || !title) return NextResponse.json({ error: "أدخل رابطًا من 3 أحرف على الأقل واسم المنيو." }, { status: 400 });
    const branchId = String(body.branchId || "");
    const branch = context.snapshot.branches.find((entry) => entry.id === branchId && !entry.off);
    if (!branch) return NextResponse.json({ error: "اختر فرعًا نشطًا لاستلام الطلبات." }, { status: 400 });
    if (!access.privileged && access.branchId !== "*" && access.branchId !== branchId) {
      return NextResponse.json({ error: "لا يمكنك ربط المنيو بفرع آخر." }, { status: 403 });
    }
    const conflict = await db.collection("public_menus").findOne({ slug, storeId: { $ne: storeId } });
    if (conflict) return NextResponse.json({ error: "الرابط مستخدم بالفعل." }, { status: 409 });
    await db.collection("public_menus").updateOne({ storeId }, { $set: {
      storeId, slug, title, branchId, enabled: body.enabled !== false,
      phone: String(body.phone || "").slice(0, 40), address: String(body.address || "").slice(0, 200),
      logoUrl: String(body.logoUrl || "").slice(0, 1000), coverUrl: String(body.coverUrl || "").slice(0, 1000),
      primaryColor: /^#[0-9a-fA-F]{6}$/.test(String(body.primaryColor || "")) ? String(body.primaryColor) : "#6d28d9",
      language: body.language === "en" ? "en" : "ar",
      acceptingOrders: body.acceptingOrders !== false,
      serviceModes: {
        dineIn: (body.serviceModes as Record<string, unknown> | undefined)?.dineIn !== false,
        pickup: (body.serviceModes as Record<string, unknown> | undefined)?.pickup !== false,
        delivery: (body.serviceModes as Record<string, unknown> | undefined)?.delivery !== false
      },
      openingHours: String(body.openingHours || "").slice(0, 300),
      openingTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.openingTime || "")) ? String(body.openingTime) : "",
      closingTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.closingTime || "")) ? String(body.closingTime) : "",
      scheduleEnabled: body.scheduleEnabled === true && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.openingTime || "")) && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.closingTime || "")),
      timeZone: String(body.timeZone || "Africa/Cairo").slice(0, 80),
      tables: Array.isArray(body.tables) ? (body.tables as Array<Record<string, unknown>>).slice(0, 200).map((table, index) => ({
        id: String(table.id || "table-" + index).slice(0, 80),
        name: String(table.name || "").trim().slice(0, 60),
        active: table.active !== false
      })).filter((table) => table.name) : [],
      deliveryZones: Array.isArray(body.deliveryZones) ? (body.deliveryZones as Array<Record<string, unknown>>).slice(0, 100).map((zone, index) => ({
        id: String(zone.id || "zone-" + index).slice(0, 80),
        name: String(zone.name || "").trim().slice(0, 80),
        fee: Math.max(0, Number(zone.fee || 0)),
        minimum: Math.max(0, Number(zone.minimum || 0)),
        active: zone.active !== false
      })).filter((zone) => zone.name && Number.isFinite(zone.fee) && Number.isFinite(zone.minimum)) : [],
      categoryOrder: Array.isArray(body.categoryOrder) ? body.categoryOrder.map((value) => String(value).slice(0, 80)).slice(0, 200) : [],
      menuItems: body.menuItems && typeof body.menuItems === "object" ? Object.fromEntries(Object.entries(body.menuItems as Record<string, unknown>).slice(0, 200).map(([itemId, raw]) => {
        const settings = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
        const addons = Array.isArray(settings.addons) ? settings.addons.slice(0, 30).map((addon, index) => {
          const value = addon && typeof addon === "object" ? addon as Record<string, unknown> : {};
          return { id: String(value.id || "addon-" + index).slice(0, 80), name: String(value.name || "").trim().slice(0, 80), price: Math.max(0, Number(value.price || 0)), active: value.active !== false };
        }).filter((addon) => addon.name && Number.isFinite(addon.price)) : [];
        return [String(itemId).slice(0, 100), {
          visible: settings.visible !== false, available: settings.available !== false,
          sortOrder: Number.isFinite(Number(settings.sortOrder)) ? Number(settings.sortOrder) : 0,
          description: String(settings.description || "").slice(0, 500), imageUrl: String(settings.imageUrl || "").slice(0, 1000), addons
        }];
      })) : {},
      promotions: Array.isArray(body.promotions) ? (body.promotions as Array<Record<string, unknown>>).slice(0, 100).map((promo, index) => ({
        id: String(promo.id || "promo-" + index).slice(0, 80),
        title: String(promo.title || "").trim().slice(0, 100),
        code: String(promo.code || "").trim().toUpperCase().slice(0, 30),
        kind: promo.kind === "fixed" ? "fixed" : "percent",
        value: Math.max(0, Number(promo.value || 0)),
        active: promo.active !== false
      })).filter((promo) => promo.title && Number.isFinite(promo.value)) : [],
      updatedAt: new Date()
    } }, { upsert: true });
    return NextResponse.json({ ok: true, slug, branchId });
  }

  if (action === "assign-driver") {
    if (!canManageMenu(context.snapshot, access, "delivery.update")) return NextResponse.json({ error: "ليس لديك صلاحية إدارة التوصيل." }, { status: 403 });
    const id = String(body.id || "");
    const driver = String(body.driver || "").trim().slice(0, 100);
    if (!id || !driver) return NextResponse.json({ error: "أدخل اسم الطيار." }, { status: 400 });
    const order = await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").findOne({ _id: id, storeId });
    if (!order) return NextResponse.json({ error: "الطلب غير موجود." }, { status: 404 });
    if (!access.privileged && access.branchId !== "*" && String(order.branchId || "") !== access.branchId) return NextResponse.json({ error: "لا يمكنك إدارة طلب تابع لفرع آخر." }, { status: 403 });
    await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").updateOne({ _id: id, storeId }, { $set: { driver, driverAssignedAt: new Date(), updatedAt: new Date() } });
    return NextResponse.json({ ok: true, driver });
  }

  if (action === "order-status") {
    if (!canManageMenu(context.snapshot, access, "delivery.update")) {
      return NextResponse.json({ error: "ليس لديك صلاحية تحديث طلبات المنيو الإلكتروني." }, { status: 403 });
    }
    const id = String(body.id || "");
    const status = String(body.status || "") as MenuOrderStatus;
    const validStatuses = ["جديد", "مقبول", "قيد التجهيز", "جاهز", "تم التسليم", "ملغي"];
    if (!id || id.length > 120 || !validStatuses.includes(status)) {
      return NextResponse.json({ error: "بيانات الطلب أو الحالة غير صحيحة." }, { status: 400 });
    }
    const paymentAccount = Number(body.paymentAccount ?? -1);
    const rejectionReason = String(body.rejectionReason || "").trim().slice(0, 300);
    if (status === "ملغي" && rejectionReason.length < 3) return NextResponse.json({ error: "اكتب سبب رفض أو إلغاء الطلب." }, { status: 400 });
    const client = await getMongoClient();
    const mongoSession = client.startSession();
    let response: Record<string, unknown> = { ok: false };
    let failure = "";
    let failureStatus = 400;
    try {
      await mongoSession.withTransaction(async () => {
        const orders = db.collection<{ _id: string; storeId: string; status: string } & Record<string, unknown>>("menu_orders");
        const orderRecord = await orders.findOne({ _id: id, storeId }, { session: mongoSession });
        if (!orderRecord) { failure = "الطلب غير موجود."; failureStatus = 404; return; }
        const branchId = String(orderRecord.branchId || context.snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || "");
        if (!access.privileged && access.branchId !== "*" && branchId !== access.branchId) {
          failure = "لا يمكنك تحديث طلب تابع لفرع آخر."; failureStatus = 403; return;
        }
        const states = db.collection<{ _id: string; version?: number; snapshot?: unknown }>("shop_state");
        await states.updateOne({ _id: storeId }, { $setOnInsert: { version: 1, snapshot: createDefaultSnapshot(), updatedAt: new Date() } }, { upsert: true, session: mongoSession });
        const current = await states.findOne({ _id: storeId }, { session: mongoSession });
        const currentVersion = Number(current?.version || 1);
        const currentSnapshot = normaliseSnapshot(current?.snapshot || current);
        currentSnapshot.version = currentVersion;
        const order: PublicMenuOrder = {
          id,
          branchId,
          customerName: String(orderRecord.customerName || ""),
          phone: String(orderRecord.phone || ""),
          address: String(orderRecord.address || ""),
          note: String(orderRecord.note || ""),
          lines: Array.isArray(orderRecord.lines) ? orderRecord.lines as PublicMenuOrder["lines"] : [],
          total: Number(orderRecord.total || 0),
          discount: Number(orderRecord.discount || 0),
          deliveryFee: Number(orderRecord.deliveryFee || 0),
          status: String(orderRecord.status || "جديد") as MenuOrderStatus,
          invoiceId: orderRecord.invoiceId ? String(orderRecord.invoiceId) : undefined,
          invoiceCode: orderRecord.invoiceCode ? String(orderRecord.invoiceCode) : undefined,
          paymentVoucherId: orderRecord.paymentVoucherId ? String(orderRecord.paymentVoucherId) : undefined,
          paymentStatus: orderRecord.paymentStatus ? String(orderRecord.paymentStatus) : undefined,
          rejectionReason: orderRecord.rejectionReason ? String(orderRecord.rejectionReason) : undefined
        };
        let transition;
        try {
          transition = transitionPublicMenuOrder(currentSnapshot, order, status, paymentAccount, {
            applyShopOperation,
            normaliseSnapshot
          });
        } catch (error) {
          failure = error instanceof Error ? error.message : "تعذر تغيير حالة الطلب.";
          failureStatus = 409;
          return;
        }
        if (status === "ملغي") transition.patch.rejectionReason = rejectionReason;
        for (const operation of transition.operations) {
          if (operation.type === "invoice.create" &&
              (!canApplyOperation(currentSnapshot, access, operation) || !canAccessBranchOperation(currentSnapshot, access, operation))) {
            failure = "لا تملك صلاحية إنشاء فاتورة المبيعات لهذا الطلب في الفرع المحدد."; failureStatus = 403; return;
          }
          if (operation.type === "voucher.create" &&
              (!canApplyOperation(currentSnapshot, access, operation) || !canAccessBranchOperation(currentSnapshot, access, operation))) {
            failure = "تسجيل التحصيل يتطلب صلاحية مركزية على الخزينة والبنك والمحفظة."; failureStatus = 403; return;
          }
        }
        if (transition.operations.length) {
          const nextVersion = currentVersion + transition.operations.length;
          transition.snapshot.version = nextVersion;
          const saved = await states.updateOne(
            { _id: storeId, version: currentVersion },
            { $set: { snapshot: transition.snapshot, updatedAt: new Date() }, $inc: { version: transition.operations.length } },
            { session: mongoSession }
          );
          if (saved.modifiedCount !== 1) throw new Error("حدث تحديث متزامن. حدّث البيانات وأعد المحاولة.");
          await db.collection<{
            _id: string; tenantId: string; type: string; baseVersion: number; sequence: number;
            deviceId: string; operation: ShopOperation; createdAt: Date; syncedAt: Date;
          }>("shop_events").insertMany(transition.operations.map((operation, index) => ({
            _id: storeId + ":" + operation.id,
            tenantId: storeId,
            type: operation.type,
            baseVersion: currentVersion + index,
            sequence: currentVersion + index + 1,
            deviceId: "public-menu",
            operation,
            createdAt: new Date(operation.createdAt || Date.now()),
            syncedAt: new Date()
          })), { session: mongoSession });
        }
        const updated = await orders.updateOne(
          { _id: id, storeId, status: order.status },
          { $set: transition.patch },
          { session: mongoSession }
        );
        if (updated.matchedCount !== 1) throw new Error("تم تحديث الطلب من جهاز آخر. حدّث القائمة قبل المحاولة.");
        response = {
          ok: true,
          status,
          invoiceId: transition.patch.invoiceId || order.invoiceId || "",
          invoiceCode: transition.patch.invoiceCode || order.invoiceCode || "",
          paymentStatus: transition.patch.paymentStatus || order.paymentStatus || ""
        };
      });
    } catch (error) {
      const technical = error instanceof Error && /(mongo|mongodb|writeconflict|transienttransaction|unknowntransactioncommitresult|timeout|timed out|server selection)/i.test(error.message);
      return NextResponse.json({ error: technical ? "تعذر إتمام العملية الآن، يمكنك المحاولة لاحقًا." : error instanceof Error ? error.message : "تعذر تحديث الطلب." }, { status: technical ? 503 : 409 });
    } finally {
      await mongoSession.endSession();
    }
    if (failure) return NextResponse.json({ error: failure }, { status: failureStatus });
    return NextResponse.json(response);
  }

  if (action === "share-invoice") {
    const invoiceId = String(body.invoiceId || "");
    const invoice = context.snapshot.docs.find((entry) => entry.id === invoiceId && entry.name === "المبيعات");
    if (!invoice) return NextResponse.json({ error: "فاتورة البيع غير موجودة." }, { status: 404 });
    if (!canViewOperation(context.snapshot, access, { ...permissionOperation("invoice.create"), payload: { invoice } })) {
      return NextResponse.json({ error: "ليس لديك صلاحية عرض فواتير المبيعات." }, { status: 403 });
    }
    if (!access.privileged && access.branchId !== "*" && invoice.branchId !== access.branchId) {
      return NextResponse.json({ error: "لا يمكنك مشاركة فاتورة تابعة لفرع آخر." }, { status: 403 });
    }
    const token = randomBytes(24).toString("hex");
    const lines = Array.isArray(invoice.cart) ? invoice.cart as Array<Record<string, unknown>> : [];
    const publicInvoice = {
      token, storeId, storeName: context.snapshot.name || "فاتورة بيع",
      code: invoice.code || "", date: invoice.date || "", total: Number(invoice.total || 0), discount: Number(invoice.disc || 0),
      customer: context.snapshot.parties.find((party) => party.id === invoice.partyId)?.n || "عميل نقدي",
      lines: lines.map((line) => {
        const item = context.snapshot.items.find((entry) => entry.id === line.itemId);
        const variant = item?.variants?.find((entry) => entry.id === line.variantId);
        return {
          name: String(item?.n || "صنف") + (variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""),
          quantity: Number(line.q || 0), price: Number(line.p || 0)
        };
      }),
      createdAt: new Date(), expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 365)
    };
    await db.collection("public_invoices").insertOne(publicInvoice);
    return NextResponse.json({ ok: true, token }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ error: "الطلب غير مدعوم." }, { status: 400 });
  } catch (error) {
    console.error("[menu/manage-post] request failed", error);
    return NextResponse.json({ error: "تعذر تنفيذ طلب المنيو الآن، يمكنك المحاولة لاحقًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
