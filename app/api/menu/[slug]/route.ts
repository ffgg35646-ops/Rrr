import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const db = await getDb();
  const menu = await db.collection("public_menus").findOne({ slug, enabled: true });
  if (!menu) return NextResponse.json({ error: "المنيو غير متاح." }, { status: 404 });
  const state = await db.collection<{ _id: string; snapshot?: Record<string, unknown> }>("shop_state").findOne({ _id: String(menu.storeId) });
  const snapshot = (state?.snapshot || {}) as { items?: Array<Record<string, unknown>>; categories?: string[]; branches?: Array<Record<string, unknown>> };
  const items = (snapshot.items || []).filter((item) => !item.off).map((item) => ({
    id: String(item.id), name: String(item.n || ""), category: String(item.cat || "عام"),
    price: Number(item.price || 0), unit: String(item.unit || "قطعة"),
    variants: Array.isArray(item.variants) ? item.variants.filter((v: Record<string, unknown>) => !v.off).map((v: Record<string, unknown>) => ({
      id: String(v.id), name: [v.color, v.size, v.model].filter(Boolean).join(" · "), price: Number(v.price || item.price || 0),
      stock: Object.values((v.stock || {}) as Record<string, number>).reduce((a, b) => a + Number(b || 0), 0)
    })) : [],
    stock: Object.values((item.stock || {}) as Record<string, number>).reduce((a, b) => a + Number(b || 0), 0)
  }));
  return NextResponse.json({ menu: { title: menu.title, phone: menu.phone || "", address: menu.address || "" }, categories: snapshot.categories || [], items });
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const body = await request.json().catch(() => ({}));
  const db = await getDb();
  const menu = await db.collection("public_menus").findOne({ slug, enabled: true });
  if (!menu) return NextResponse.json({ error: "المنيو غير متاح." }, { status: 404 });
  const state = await db.collection("shop_state").findOne({ _id: menu.storeId });
  const snapshot = (state?.snapshot || {}) as { items?: Array<Record<string, unknown>> };
  const requested = Array.isArray(body.lines) ? body.lines.slice(0, 50) : [];
  if (!requested.length) return NextResponse.json({ error: "السلة فارغة." }, { status: 400 });
  const lines: Array<{ itemId: string; variantId?: string; name: string; quantity: number; price: number }> = [];
  for (const line of requested) {
    const item = (snapshot.items || []).find((entry) => entry.id === line.itemId && !entry.off);
    const quantity = Math.floor(Number(line.quantity));
    if (!item || quantity < 1 || quantity > 99) return NextResponse.json({ error: "راجع الأصناف والكميات المطلوبة." }, { status: 400 });
    const variantId = String(line.variantId || "");
    const variant = Array.isArray(item.variants) ? (item.variants as Array<Record<string, unknown>>).find((v) => v.id === variantId && !v.off) : null;
    if (variantId && !variant) return NextResponse.json({ error: "أحد متغيرات المنتج لم يعد متاحًا." }, { status: 400 });
    const stockMap = ((variant?.stock || item.stock || {}) as Record<string, number>);
    const stock = Object.values(stockMap).reduce((a, b) => a + Number(b || 0), 0);
    if (stock < quantity) return NextResponse.json({ error: "الكمية المطلوبة غير متاحة حاليًا." }, { status: 409 });
    lines.push({ itemId: String(item.id), ...(variantId ? { variantId } : {}), name: String(item.n || "") + (variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""), quantity, price: Number(variant?.price ?? item.price ?? 0) });
  }
  const order = {
    _id: randomUUID(), storeId: menu.storeId, customerName: String(body.customerName || "").trim().slice(0, 100),
    phone: String(body.phone || "").trim().slice(0, 40), address: String(body.address || "").trim().slice(0, 250),
    note: String(body.note || "").trim().slice(0, 500), lines,
    total: lines.reduce((sum, line) => sum + line.quantity * line.price, 0),
    status: "جديد", createdAt: new Date()
  };
  if (!order.customerName || !order.phone) return NextResponse.json({ error: "الاسم ورقم الهاتف مطلوبان." }, { status: 400 });
  const result = await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").insertOne(order);
  return NextResponse.json({ ok: true, orderId: String(result.insertedId) });
}
