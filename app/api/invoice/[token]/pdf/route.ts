import { Binary } from "mongodb";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[a-f0-9]{48}$/.test(token)) {
      return new Response("رابط ملف الفاتورة غير صالح.", { status: 404 });
    }

    const record = await (await getDb()).collection("public_invoices").findOne(
      { token, expiresAt: { $gt: new Date() } },
      { projection: { _id: 0, pdf: 1, fileName: 1 } }
    );
    if (!record?.pdf) {
      return new Response("ملف الفاتورة غير موجود أو انتهت صلاحية الرابط.", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }

    const stored = record.pdf;
    const bytes = stored instanceof Binary
      ? stored.value(true)
      : Buffer.isBuffer(stored)
        ? stored
        : Buffer.from(stored as Uint8Array);
    const fileName = String(record.fileName || "invoice.pdf").replace(/[\r\n"]/g, "_");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": "inline; filename=\"invoice.pdf\"; filename*=UTF-8''" + encodeURIComponent(fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    console.error("[invoice/public-pdf] read failed", error);
    return new Response("تعذر تحميل ملف الفاتورة الآن.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
}
