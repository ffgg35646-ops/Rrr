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
  stock?: Record<string, number>; variants?: PublicVariant[];
};

function selectedBranch(snapshot: { branches?: Array<Record<string, unknown>> }, menu: Record<string, unknown>) {
  const branches = (snapshot.branches || []).filter((branch) => !branch.off);
  const configuredId = String(menu.branchId || "");
  return branches.find((branch) => branch.id === configuredId) ||
    branches.find((branch) => branch.primary) || branches[0];
}

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
  const { slug } = await context.params;
  const db = await getDb();
  const menu = await db.collection("public_menus").findOne({ slug, enabled: true });
  if (!menu) return NextResponse.json({ error: "المنيو غير متاح." }, { status: 404 });
  const state = await db.collection<{ _id: string; snapshot?: Record<string, unknown> }>("shop_state").findOne({ _id: String(menu.storeId) });
  const snapshot = (state?.snapshot || {}) as {
    items?: PublicItem[]; categories?: string[]; branches?: Array<Record<string, unknown>>;
    systemSettings?: { preferences?: { baseCurrency?: string } };
  };
  const branch = selectedBranch(snapshot, menu);
  if (!branch) return NextResponse.json({ error: "لا يوجد فرع نشط لاستقبال الطلبات." }, { status: 409 });
  const branchId = String(branch.id);
  const items = (snapshot.items || []).filter((item) =>
    !item.off && (!item.variants?.length || item.variants.some((variant) => !variant.off))
  ).map((item) => ({
    id: String(item.id),
    name: String(item.n || ""),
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
  }));
  return NextResponse.json({
    menu: { title: menu.title, phone: menu.phone || "", address: menu.address || "", branchId, branchName: String(branch.n || ""), currencyCode: String(snapshot.systemSettings?.preferences?.baseCurrency || "EGP") },
    categories: snapshot.categories || [],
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
  const state = await db.collection<{ _id: string; snapshot?: Record<string, unknown> }>("shop_state").findOne({ _id: String(menu.storeId) });
  const snapshot = (state?.snapshot || {}) as { items?: PublicItem[]; branches?: Array<Record<string, unknown>> };
  const branch = selectedBranch(snapshot, menu);
  if (!branch) return NextResponse.json({ error: "لا يوجد فرع نشط لاستقبال الطلبات." }, { status: 409 });
  const branchId = String(branch.id);
  const requested = Array.isArray(body.lines) ? body.lines.slice(0, 50) : [];
  if (!requested.length) return NextResponse.json({ error: "السلة فارغة." }, { status: 400 });

  const lines: Array<{ itemId: string; variantId?: string; name: string; quantity: number; price: number }> = [];
  const totals = new Map<string, number>();
  for (const raw of requested) {
    const line = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const itemId = String(line.itemId || "");
    const item = (snapshot.items || []).find((entry) => entry.id === itemId && !entry.off);
    const quantity = Number(line.quantity);
    if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return NextResponse.json({ error: "راجع الأصناف والكميات المطلوبة." }, { status: 400 });
    }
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
    lines.push({
      itemId,
      ...(variantId ? { variantId } : {}),
      name: String(item.n || "") + (variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""),
      quantity,
      price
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
  const total = lines.reduce((sum, line) => sum + line.quantity * line.price, 0);
  if (!Number.isFinite(total) || total <= 0) return NextResponse.json({ error: "إجمالي الطلب يجب أن يكون أكبر من صفر." }, { status: 400 });
  const order = {
    _id: randomUUID(),
    storeId: String(menu.storeId),
    branchId,
    customerName: String(body.customerName || "").trim().slice(0, 100),
    phone: String(body.phone || "").trim().slice(0, 40),
    address: String(body.address || "").trim().slice(0, 250),
    note: String(body.note || "").trim().slice(0, 500),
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
  return NextResponse.json({ ok: true, orderId: String(result.insertedId), branchName: String(branch.n || "") });
  } catch (error) {
    console.error("[menu/public-order] request failed", error);
    return NextResponse.json({ error: "تعذر استقبال الطلب الآن، يمكنك المحاولة لاحقًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
