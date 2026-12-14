import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

async function identity(request: Request) {
  const session = verifySession(bearerToken(request));
  return session?.storeId ? session : null;
}

export async function GET(request: Request) {
  const session = await identity(request);
  if (!session) return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
  const db = await getDb();
  const [menu, orders] = await Promise.all([
    db.collection("public_menus").findOne({ storeId: session.storeId }),
    db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").find({ storeId: session.storeId }).sort({ createdAt: -1 }).limit(100).toArray()
  ]);
  return NextResponse.json({
    menu: menu ? { slug: menu.slug, title: menu.title, enabled: menu.enabled, phone: menu.phone || "", address: menu.address || "" } : null,
    orders: orders.map(({ _id, storeId, ...order }) => ({ id: String(_id), ...order }))
  });
}

export async function POST(request: Request) {
  const session = await identity(request);
  if (!session) return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const db = await getDb();
  if (action === "save-menu") {
    const slug = String(body.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").slice(0, 48);
    const title = String(body.title || "").trim().slice(0, 100);
    if (slug.length < 3 || !title) return NextResponse.json({ error: "أدخل رابطًا من 3 أحرف على الأقل واسم المنيو." }, { status: 400 });
    const conflict = await db.collection("public_menus").findOne({ slug, storeId: { $ne: session.storeId } });
    if (conflict) return NextResponse.json({ error: "الرابط مستخدم بالفعل." }, { status: 409 });
    await db.collection("public_menus").updateOne({ storeId: session.storeId }, { $set: {
      storeId: session.storeId, slug, title, enabled: body.enabled !== false,
      phone: String(body.phone || "").slice(0, 40), address: String(body.address || "").slice(0, 200), updatedAt: new Date()
    } }, { upsert: true });
    return NextResponse.json({ ok: true, slug });
  }
  if (action === "order-status") {
    const id = String(body.id || "");
    const status = String(body.status || "");
    if (!["جديد", "قيد التجهيز", "جاهز", "تم التسليم", "ملغي"].includes(status)) return NextResponse.json({ error: "حالة الطلب غير صحيحة." }, { status: 400 });
    const result = await db.collection<{ _id: string; storeId: string } & Record<string, unknown>>("menu_orders").updateOne({ _id: id, storeId: session.storeId }, { $set: { status, updatedAt: new Date() } });
    if (!result.matchedCount) return NextResponse.json({ error: "الطلب غير موجود." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  if (action === "share-invoice") {
    const invoiceId = String(body.invoiceId || "");
    const state = await db.collection<{ _id: string; snapshot?: Record<string, unknown> }>("shop_state").findOne({ _id: session.storeId });
    const snapshot = (state?.snapshot || {}) as { docs?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>>; parties?: Array<Record<string, unknown>>; name?: string };
    const doc = (snapshot.docs || []).find((entry) => entry.id === invoiceId && entry.name === "المبيعات");
    if (!doc) return NextResponse.json({ error: "فاتورة البيع غير موجودة." }, { status: 404 });
    const token = randomBytes(24).toString("hex");
    const lines = Array.isArray(doc.cart) ? doc.cart as Array<Record<string, unknown>> : [];
    const invoice = {
      token, storeId: session.storeId, storeName: snapshot.name || "فاتورة بيع",
      code: doc.code || "", date: doc.date || "", total: Number(doc.total || 0), discount: Number(doc.disc || 0),
      customer: (snapshot.parties || []).find((p) => p.id === doc.partyId)?.n || "عميل نقدي",
      lines: lines.map((line) => {
        const item = (snapshot.items || []).find((entry) => entry.id === line.itemId);
        return { name: item?.n || "صنف", quantity: Number(line.q || 0), price: Number(line.p || 0) };
      }), createdAt: new Date(), expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 365)
    };
    await db.collection("public_invoices").insertOne(invoice);
    return NextResponse.json({ ok: true, token });
  }
  return NextResponse.json({ error: "الطلب غير مدعوم." }, { status: 400 });
}
