import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[a-f0-9]{48}$/.test(token)) return NextResponse.json({ error: "رابط الفاتورة غير صالح." }, { status: 404 });
    const invoice = await (await getDb()).collection("public_invoices").findOne(
      { token, expiresAt: { $gt: new Date() } },
      { projection: { _id: 0, storeName: 1, code: 1, date: 1, total: 1, discount: 1, customer: 1, currencyCode: 1, lines: 1 } }
    );
    if (!invoice) return NextResponse.json({ error: "الفاتورة غير موجودة أو انتهت صلاحية الرابط." }, { status: 404 });
    return NextResponse.json({ invoice }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[invoice/public] read failed", error);
    return NextResponse.json({ error: "تعذر تحميل الفاتورة الآن، يمكنك المحاولة لاحقًا." }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }
}
