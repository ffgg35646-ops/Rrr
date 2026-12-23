import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[a-f0-9]{48}$/.test(token)) return NextResponse.json({ error: "رابط الفاتورة غير صالح." }, { status: 404 });
    const db = await getDb();
    const invoice = await db.collection<{ storeId?: string; currencyCode?: string } & Record<string, unknown>>("public_invoices").findOne(
      { token, expiresAt: { $gt: new Date() } },
      { projection: { _id: 0, storeId: 1, storeName: 1, code: 1, date: 1, total: 1, discount: 1, customer: 1, currencyCode: 1, lines: 1 } }
    );
    if (!invoice) return NextResponse.json({ error: "الفاتورة غير موجودة أو انتهت صلاحية الرابط." }, { status: 404 });
    const { storeId, currencyCode: savedCurrencyCode, ...publicInvoice } = invoice;
    const state = storeId
      ? await db.collection<{ _id: string; snapshot?: { systemSettings?: { preferences?: { baseCurrency?: string } } } }>("shop_state").findOne(
          { _id: String(storeId) },
          { projection: { "snapshot.systemSettings.preferences.baseCurrency": 1 } }
        )
      : null;
    const currencyCode = String(state?.snapshot?.systemSettings?.preferences?.baseCurrency || savedCurrencyCode || "EGP");
    return NextResponse.json({ invoice: { ...publicInvoice, currencyCode } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[invoice/public] read failed", error);
    return NextResponse.json({ error: "تعذر تحميل الفاتورة الآن، يمكنك المحاولة لاحقًا." }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }
}
