import { randomBytes } from "node:crypto";
import { Binary, ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

const MAX_PDF_BYTES = 3 * 1024 * 1024;
const SHARE_TTL_DAYS = 30;
const INVOICE_NAMES = new Set(["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"]);

export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 4_400_000) {
      return NextResponse.json({ error: "حجم ملف PDF أكبر من الحد المسموح." }, { status: 413 });
    }

    const body = await request.json().catch(() => null) as { invoiceId?: string; pdfBase64?: string; invoice?: { id?: string; name?: string; code?: string; date?: string; total?: number; disc?: number; partyId?: string; branchId?: string; deletedAt?: string | null; cart?: Array<{ itemId?: string; description?: string; q?: number; p?: number }> } } | null;
    const invoiceId = String(body?.invoiceId || "").trim().slice(0, 160);
    const pdfBase64 = String(body?.pdfBase64 || "");
    if (!invoiceId || !pdfBase64 || pdfBase64.length > 4_200_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(pdfBase64)) {
      return NextResponse.json({ error: "بيانات ملف الفاتورة غير مكتملة." }, { status: 400 });
    }

    const pdfBytes = Buffer.from(pdfBase64, "base64");
    if (pdfBytes.byteLength < 8 || pdfBytes.byteLength > MAX_PDF_BYTES || pdfBytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return NextResponse.json({ error: "ملف الفاتورة ليس PDF صالحًا أو تجاوز الحجم المسموح." }, { status: 400 });
    }

    const session = verifySession(bearerToken(request));
    const db = await getDb();
    let storeId = "";
    let accountId = "";
    let username = "";
    let user: Record<string, unknown> | null = null;

    if (session?.storeId && session.accountId && ObjectId.isValid(session.sub)) {
      storeId = String(session.storeId);
      accountId = String(session.accountId);
      user = await db.collection("users").findOne({
        _id: new ObjectId(session.sub),
        accountId,
        storeId
      }) as Record<string, unknown> | null;
      if (!user || user.active === false) {
        return NextResponse.json({ error: "جلسة المستخدم غير صالحة أو تم إيقاف الحساب." }, { status: 401 });
      }
      username = String(user.username || session.username || "");
    } else {
      const device = await getActiveDevice(request);
      if (!device?.storeId || !device.accountId) {
        return NextResponse.json({ error: "سجّل الدخول واتصل بالإنترنت لإنشاء رابط الفاتورة." }, { status: 401 });
      }
      storeId = String(device.storeId);
      accountId = String(device.accountId);
      user = await db.collection("users").findOne({
        accountId,
        storeId,
        role: { $in: ["owner", "admin"] },
        active: { $ne: false }
      }) as Record<string, unknown> | null;
      if (!user) return NextResponse.json({ error: "لم يتم العثور على حساب إدارة نشط للمنشأة." }, { status: 403 });
      username = String(user.username || device.username || "");
    }

    const role = String(user.role || "").trim().toLowerCase();
    const privileged = role === "owner" || role === "admin" || session?.legacyOwner === true;
    const state = await db.collection<{ _id: string; snapshot?: unknown }>("shop_state").findOne(
      { _id: storeId },
      { projection: { snapshot: 1 } }
    );
    const snapshot = state?.snapshot as {
      docs?: Array<Record<string, unknown>>;
      items?: Array<Record<string, unknown>>;
      parties?: Array<Record<string, unknown>>;
      businessStoreName?: string;
      systemSettings?: { preferences?: { baseCurrency?: string; general?: { companyName?: string } } };
    } | undefined;
    const savedInvoice = snapshot?.docs?.find((entry) => String(entry.id || "") === invoiceId);
    // The invoice PDF is generated from the open invoice in the client. Offline-first
    // data may not have reached shop_state yet, so accept its minimal metadata as a
    // fallback while keeping authentication and branch authorization server-side.
    const suppliedInvoice = body?.invoice && String(body.invoice.id || "") === invoiceId ? body.invoice : null;
    const invoice = savedInvoice || suppliedInvoice;
    if (!invoice || invoice.deletedAt || !INVOICE_NAMES.has(String(invoice.name || ""))) {
      return NextResponse.json({ error: "بيانات الفاتورة غير صالحة للمشاركة." }, { status: 400 });
    }

    const branchId = String(invoice.branchId || "");
    const userBranchId = String(user.branchId || "");
    if (!privileged && (!userBranchId || userBranchId !== branchId)) {
      return NextResponse.json({ error: "لا تملك صلاحية مشاركة فاتورة هذا الفرع." }, { status: 403 });
    }

    const party = snapshot?.parties?.find((entry) => String(entry.id || "") === String(invoice.partyId || ""));
    const lines = Array.isArray(invoice.cart) ? invoice.cart.map((rawLine) => {
      const line = rawLine as Record<string, unknown>;
      const item = snapshot?.items?.find((entry) => String(entry.id || "") === String(line.itemId || ""));
      return {
        name: String(line.description || item?.n || "صنف"),
        quantity: Number(line.q || 0),
        price: Number(line.p || 0)
      };
    }) : [];
    const code = String(invoice.code || invoice.id || invoiceId);
    const token = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + SHARE_TTL_DAYS * 24 * 60 * 60 * 1000);
    const storeName = String(
      snapshot?.systemSettings?.preferences?.general?.companyName ||
      snapshot?.businessStoreName ||
      "فاتورة"
    ).trim();
    const currencyCode = String(snapshot?.systemSettings?.preferences?.baseCurrency || "EGP");
    const safeCode = code.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 64) || "invoice";
    const fileName = "invoice-" + safeCode + ".pdf";

    await db.collection("public_invoices").insertOne({
      token,
      storeId,
      accountId,
      invoiceId,
      username,
      fileName,
      pdf: new Binary(pdfBytes),
      storeName,
      code,
      date: String(invoice.date || ""),
      total: Number(invoice.total || 0),
      discount: Number(invoice.disc || 0),
      customer: String(party?.n || "عميل نقدي"),
      currencyCode,
      lines,
      createdAt: new Date(),
      expiresAt
    });

    const url = new URL("/api/invoice/" + token + "/pdf", request.url).toString();
    return NextResponse.json({ url, expiresAt: expiresAt.toISOString() }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    console.error("[invoice/share] create failed", error);
    return NextResponse.json({ error: "تعذر إنشاء رابط PDF للفاتورة الآن." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
}
