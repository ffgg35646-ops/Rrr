import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

type PublicVariant = Record<string, unknown> & {
  id: string; off?: boolean; price?: number; color?: string; size?: string; model?: string;
  stock?: Record<string, number>;
};
type PublicItem = Record<string, unknown> & {
  id: string; n?: string; off?: boolean; price?: number; cost?: number;
  stock?: Record<string, number>; variants?: PublicVariant[]; description?: string; imageDataUrl?: string;
};

function isWithinMenuHours(menu: Record<string, unknown>, now = new Date()) {
  if (menu.scheduleEnabled !== true) return true;
  const parse = (value: unknown) => { const match = /^(\d{2}):(\d{2})$/.exec(String(value || "")); return match ? Number(match[1]) * 60 + Number(match[2]) : null; };
  const open = parse(menu.openingTime), close = parse(menu.closingTime);
  if (open === null || close === null) return false;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: String(menu.timeZone || "Africa/Cairo"), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const hour = Number(parts.find((part) => part.type === "hour")?.value || 0);
    const minute = Number(parts.find((part) => part.type === "minute")?.value || 0);
    const current = hour * 60 + minute;
    return open <= close ? current >= open && current <= close : current >= open || current <= close;
  } catch { return false; }
}

function selectedBranch(snapshot: { branches?: Array<Record<string, unknown>> }, menu: Record<string, unknown>) {
  const branches = (snapshot.branches || []).filter((branch) => !branch.off);
  const configuredId = String(menu.branchId || "");
  return branches.find((branch) => branch.id === configuredId) ||
    branches.find((branch) => branch.primary) || branches[0];
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
  const { slug } = await context.params;
  const db = await getDb();
  const menu = await db.collection("public_menus").findOne({ slug });
  if (!menu) return NextResponse.json({ error: "المنيو غير متاح." }, { status: 404 });
  const orderId = new URL(request.url).searchParams.get("orderId");
  if (menu.enabled === false && !orderId) return NextResponse.json({ error: "المنيو غير متاح." }, { status: 404 });
  if (orderId) {
    const order = await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").findOne({ _id: orderId, storeId: String(menu.storeId) }, { projection: { status: 1, updatedAt: 1, rejectionReason: 1, driver: 1 } });
    if (!order) return NextResponse.json({ error: "الطلب غير موجود." }, { status: 404 });
    const labels: Record<string, string> = { "جديد": "اتبعث", "مقبول": "اتقبل", "قيد التجهيز": "بيتحضر", "جاهز": "جاهز", "تم التسليم": "اتسلم", "ملغي": "ملغي" };
    return NextResponse.json({ status: labels[String(order.status)] || String(order.status), rejectionReason: order.rejectionReason || "", driver: order.driver || "", updatedAt: order.updatedAt || null }, { headers: { "Cache-Control": "no-store" } });
  }
  const state = await db.collection<{ _id: string; snapshot?: Record<string, unknown> }>("shop_state").findOne({ _id: String(menu.storeId) });
  const snapshot = (state?.snapshot || {}) as {
    items?: PublicItem[]; categories?: string[]; branches?: Array<Record<string, unknown>>;
    systemSettings?: { preferences?: { baseCurrency?: string } };
  };
  const branch = selectedBranch(snapshot, menu);
  if (!branch) return NextResponse.json({ error: "لا يوجد فرع نشط لاستقبال الطلبات." }, { status: 409 });
  const branchId = String(branch.id);
  const menuItems = (menu.menuItems || {}) as Record<string, Record<string, unknown>>;
  const categoryOrder = Array.isArray(menu.categoryOrder) ? menu.categoryOrder.map(String) : [];
  const items = (snapshot.items || []).filter((item) => {
    const settings = menuItems[String(item.id)] || {};
    return !item.off && settings.visible !== false && (!item.variants?.length || item.variants.some((variant) => !variant.off));
  }).map((item) => {
    const settings = menuItems[String(item.id)] || {};
    return ({
    id: String(item.id),
    name: String(item.n || ""),
    description: String(settings.description || item.description || ""),
    imageUrl: String(settings.imageUrl || item.imageDataUrl || item.image || ""),
    available: settings.available !== false,
    addons: Array.isArray(settings.addons) ? settings.addons.filter((addon: Record<string, unknown>) => addon.active !== false).map((addon: Record<string, unknown>) => ({ id: String(addon.id), name: String(addon.name), price: Math.max(0, Number(addon.price || 0)) })) : [],
    sortOrder: Number(settings.sortOrder || 0),
    category: String(item.cat || "عام"),
    price: Number(item.price || 0),
    unit: String(item.unit || "قطعة"),
    variants: Array.isArray(item.variants) ? item.variants.filter((variant) => !variant.off).map((variant) => ({
      id: String(variant.id),
      name: [variant.color, variant.size, variant.model].filter(Boolean).join(" · "),
      price: Number(variant.price ?? item.price ?? 0),
      stock: Number(variant.stock?.[branchId] || 0)
    })) : [],
    stock: Number(item.stock?.[branchId] || 0)
  }); }).sort((a, b) => {
    const categoryIndex = (value: string) => { const index = categoryOrder.indexOf(value); return index < 0 ? 9999 : index; };
    return categoryIndex(a.category) - categoryIndex(b.category) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "ar");
  });
  return NextResponse.json({
    menu: {
      title: menu.title, phone: menu.phone || "", address: menu.address || "", branchId,
      branchName: String(branch.n || ""), currencyCode: String(snapshot.systemSettings?.preferences?.baseCurrency || "EGP"),
      logoUrl: menu.logoUrl || "", coverUrl: menu.coverUrl || "", primaryColor: menu.primaryColor || "#6d28d9",
      language: menu.language || "ar", acceptingOrders: menu.acceptingOrders !== false,
      openingHours: menu.openingHours || "", openingTime: menu.openingTime || "", closingTime: menu.closingTime || "", scheduleEnabled: menu.scheduleEnabled === true,
      serviceModes: menu.serviceModes || { dineIn: true, pickup: true, delivery: true },
      tables: (menu.tables || []).filter((table: Record<string, unknown>) => table.active !== false),
      deliveryZones: (menu.deliveryZones || []).filter((zone: Record<string, unknown>) => zone.active !== false),
      promotions: (menu.promotions || []).filter((promo: Record<string, unknown>) => promo.active !== false)
    },
    categories: (snapshot.categories || []).filter((category) => items.some((item) => item.category === category)).sort((a, b) => {
      const ai = categoryOrder.indexOf(a), bi = categoryOrder.indexOf(b);
      return (ai < 0 ? 9999 : ai) - (bi < 0 ? 9999 : bi);
    }),
    items
  }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[menu/public-get] request failed", error);
    return NextResponse.json({ error: "تعذر تحميل المنيو الآن، يمكنك المحاولة لاحقًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
  const { slug } = await context.params;
  const retryAfter = await rateLimitExceeded([
    { scope: "public-menu-order-ip", identity: requestIp(request), limit: 30, windowMs: 60 * 1000 },
    { scope: "public-menu-order-menu", identity: slug, limit: 120, windowMs: 60 * 1000 }
  ]);
  if (retryAfter) return NextResponse.json(
    { error: "وصلت طلبات كثيرة من هذا الاتصال. حاول مرة أخرى بعد قليل." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
  const parsedBody = await request.json().catch(() => ({}));
  const body = parsedBody && typeof parsedBody === "object" ? parsedBody as Record<string, unknown> : {};
  const db = await getDb();
  const menu = await db.collection("public_menus").findOne({ slug, enabled: true });
  if (!menu) return NextResponse.json({ error: "المنيو غير متاح." }, { status: 404 });
  const action = String(body.action || "");
  if (action === "waiter-call" || action === "request-bill" || action === "rate-order") {
    const orderId = String(body.orderId || "").slice(0, 80);
    const order = orderId ? await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").findOne({ _id: orderId, storeId: String(menu.storeId) }) : null;
    if (!order) return NextResponse.json({ error: "الطلب غير موجود." }, { status: 404 });
    if ((action === "waiter-call" || action === "request-bill") && order.serviceType !== "dineIn") return NextResponse.json({ error: "الخدمة متاحة لطلبات الصالة فقط." }, { status: 409 });
    if (action === "waiter-call" || action === "request-bill") {
      const field = action === "waiter-call" ? "waiterCalledAt" : "billRequestedAt";
      await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").updateOne({ _id: orderId, storeId: String(menu.storeId) }, { $set: { [field]: new Date(), updatedAt: new Date() } });
      return NextResponse.json({ ok: true, message: action === "waiter-call" ? "تم إرسال نداء الويتر." : "تم إرسال طلب الحساب." });
    }
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return NextResponse.json({ error: "اختر تقييمًا من نجمة إلى خمس نجوم." }, { status: 400 });
    const rated = await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").updateOne({ _id: orderId, storeId: String(menu.storeId), status: "تم التسليم" }, { $set: { rating, review: String(body.review || "").slice(0, 500), ratedAt: new Date() } });
    if (!rated.matchedCount) return NextResponse.json({ error: "يمكن تقييم الطلب بعد تسليمه فقط." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  const state = await db.collection<{ _id: string; snapshot?: Record<string, unknown> }>("shop_state").findOne({ _id: String(menu.storeId) });
  const snapshot = (state?.snapshot || {}) as { items?: PublicItem[]; branches?: Array<Record<string, unknown>> };
  const serviceType = ["dineIn", "pickup", "delivery"].includes(String(body.serviceType)) ? String(body.serviceType) : "pickup";
  const serviceModes = (menu.serviceModes || { dineIn: true, pickup: true, delivery: true }) as Record<string, boolean>;
  if (menu.acceptingOrders === false || serviceModes[serviceType] === false) {
    return NextResponse.json({ error: "استقبال هذا النوع من الطلبات متوقف حاليًا." }, { status: 409 });
  }
  if (!isWithinMenuHours(menu)) return NextResponse.json({ error: "استقبال الطلبات مغلق حاليًا حسب مواعيد العمل المحددة." }, { status: 409 });
  const tableId = String(body.tableId || "").slice(0, 80);
  const table = serviceType === "dineIn" ? (menu.tables || []).find((entry: Record<string, unknown>) => entry.id === tableId && entry.active !== false) : null;
  if (serviceType === "dineIn" && !table) return NextResponse.json({ error: "اختر رقم الطاولة من القائمة." }, { status: 400 });
  const zoneId = String(body.zoneId || "").slice(0, 80);
  const zone = serviceType === "delivery" ? (menu.deliveryZones || []).find((entry: Record<string, unknown>) => entry.id === zoneId && entry.active !== false) : null;
  if (serviceType === "delivery" && !zone) return NextResponse.json({ error: "اختر منطقة التوصيل." }, { status: 400 });
  if (serviceType === "delivery" && String(body.address || "").trim().length < 5) return NextResponse.json({ error: "اكتب عنوان التوصيل بالتفصيل." }, { status: 400 });
  const branch = selectedBranch(snapshot, menu);
  if (!branch) return NextResponse.json({ error: "لا يوجد فرع نشط لاستقبال الطلبات." }, { status: 409 });
  const branchId = String(branch.id);
  const requested = Array.isArray(body.lines) ? body.lines.slice(0, 50) : [];
  if (!requested.length) return NextResponse.json({ error: "السلة فارغة." }, { status: 400 });

  const menuItems = (menu.menuItems || {}) as Record<string, Record<string, unknown>>;
  const lines: Array<{ itemId: string; variantId?: string; name: string; quantity: number; price: number; extraPrice: number; addons: Array<{id:string;name:string;price:number}>; note: string }> = [];
  const totals = new Map<string, number>();
  for (const raw of requested) {
    const line = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const itemId = String(line.itemId || "");
    const item = (snapshot.items || []).find((entry) => entry.id === itemId && !entry.off);
    const quantity = Number(line.quantity);
    if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return NextResponse.json({ error: "راجع الأصناف والكميات المطلوبة." }, { status: 400 });
    }
    const itemSettings = menuItems[itemId] || {};
    if (itemSettings.visible === false || itemSettings.available === false) return NextResponse.json({ error: "أحد الأصناف غير متاح حاليًا." }, { status: 409 });
    const variantId = String(line.variantId || "");
    const variant = Array.isArray(item.variants) ? item.variants.find((entry) => entry.id === variantId && !entry.off) : null;
    if (variantId && !variant) return NextResponse.json({ error: "أحد متغيرات المنتج لم يعد متاحًا." }, { status: 400 });
    if (item.variants?.length && !variant) {
      return NextResponse.json({ error: "اختر المقاس أو اللون المطلوب لهذا الصنف." }, { status: 400 });
    }
    const key = itemId + "::" + variantId;
    totals.set(key, (totals.get(key) || 0) + quantity);
    const stock = Number(variant ? variant.stock?.[branchId] || 0 : item.stock?.[branchId] || 0);
    const price = Number(variant?.price ?? item.price ?? 0);
    if (!Number.isFinite(price) || price < 0) return NextResponse.json({ error: "سعر أحد الأصناف غير صحيح." }, { status: 400 });
    const allowedAddons = Array.isArray(itemSettings.addons) ? itemSettings.addons as Array<Record<string, unknown>> : [];
    const requestedAddons = Array.isArray(line.addons) ? line.addons.slice(0, 20) : [];
    const addons: Array<{id:string;name:string;price:number}> = [];
    for (const requestedAddon of requestedAddons) {
      const addonId = String((requestedAddon as Record<string, unknown>)?.id || "");
      const allowed = allowedAddons.find((entry) => String(entry.id) === addonId && entry.active !== false);
      if (!allowed) return NextResponse.json({ error: "إحدى الإضافات لم تعد متاحة." }, { status: 400 });
      addons.push({ id: addonId, name: String(allowed.name || ""), price: Math.max(0, Number(allowed.price || 0)) });
    }
    const extraPrice = addons.reduce((sum, addon) => sum + addon.price, 0);
    lines.push({
      itemId,
      ...(variantId ? { variantId } : {}),
      name: String(item.n || "") + (variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""),
      quantity,
      price,
      extraPrice,
      addons,
      note: String(line.note || "").trim().slice(0, 300)
    });
    if (!Number.isFinite(stock) || stock < 0) return NextResponse.json({ error: "رصيد أحد الأصناف غير صحيح." }, { status: 409 });
  }
  for (const [key, quantity] of totals) {
    const [itemId, variantId] = key.split("::");
    const item = (snapshot.items || []).find((entry) => entry.id === itemId)!;
    const variant = variantId ? item.variants?.find((entry) => entry.id === variantId && !entry.off) : undefined;
    const available = Number(variant ? variant.stock?.[branchId] || 0 : item.stock?.[branchId] || 0);
    if (available < quantity) return NextResponse.json({ error: "الكمية المطلوبة غير متاحة حاليًا في فرع " + String(branch.n || "") + "." }, { status: 409 });
  }
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * (line.price + line.extraPrice), 0);
  const deliveryFee = zone ? Number(zone.fee || 0) : 0;
  const minimum = zone ? Number(zone.minimum || 0) : 0;
  if (serviceType === "delivery" && subtotal < minimum) return NextResponse.json({ error: "الحد الأدنى للطلب في هذه المنطقة هو " + minimum + "." }, { status: 400 });
  const couponCode = String(body.couponCode || "").trim().toUpperCase();
  const promotion = couponCode ? (menu.promotions || []).find((entry: Record<string, unknown>) => entry.active !== false && String(entry.code || "").toUpperCase() === couponCode) : null;
  if (couponCode && !promotion) return NextResponse.json({ error: "كود الخصم غير صحيح أو غير فعال." }, { status: 400 });
  const discount = promotion ? Math.min(subtotal, promotion.kind === "fixed" ? Number(promotion.value || 0) : subtotal * Math.min(100, Number(promotion.value || 0)) / 100) : 0;
  const total = Math.max(0, subtotal - discount + deliveryFee);
  if (!Number.isFinite(total) || total <= 0) return NextResponse.json({ error: "إجمالي الطلب يجب أن يكون أكبر من صفر." }, { status: 400 });
  const order = {
    _id: randomUUID(),
    storeId: String(menu.storeId),
    branchId,
    customerName: String(body.customerName || "").trim().slice(0, 100),
    phone: String(body.phone || "").trim().slice(0, 40),
    address: String(body.address || "").trim().slice(0, 250),
    note: String(body.note || "").trim().slice(0, 500),
    serviceType,
    tableId: table ? String(table.id) : "",
    tableName: table ? String(table.name || "") : "",
    zoneId: zone ? String(zone.id) : "",
    zoneName: zone ? String(zone.name || "") : "",
    deliveryFee: Math.round(deliveryFee * 100) / 100,
    subtotal: Math.round(subtotal * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    couponCode,
    lines,
    total: Math.round(total * 100) / 100,
    status: "جديد",
    paymentStatus: "لم يتم التحصيل",
    createdAt: new Date()
  };
  const phoneDigits = [...order.phone].filter((character) => character >= "0" && character <= "9").join("");
  if (order.customerName.length < 2 || phoneDigits.length < 7 || phoneDigits.length > 15) {
    return NextResponse.json({ error: "اكتب اسم العميل ورقم هاتف صحيحًا لاستلام الطلب." }, { status: 400 });
  }
  const result = await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").insertOne(order);
  return NextResponse.json({ ok: true, orderId: String(result.insertedId), branchName: String(branch.n || ""), total: order.total });
  } catch (error) {
    console.error("[menu/public-order] request failed", error);
    return NextResponse.json({ error: "تعذر استقبال الطلب الآن، يمكنك المحاولة لاحقًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
