import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[a-f0-9]{48}$/.test(token)) return NextResponse.json({ error: "رابط الفاتورة غير صالح." }, { status: 404 });
  const invoice = await (await getDb()).collection("public_invoices").findOne({ token, expiresAt: { $gt: new Date() } }, { projection: { _id: 0, storeId: 0, token: 0, expiresAt: 0 } });
  if (!invoice) return NextResponse.json({ error: "الفاتورة غير موجودة أو انتهت صلاحية الرابط." }, { status: 404 });
  return NextResponse.json({ invoice });
}