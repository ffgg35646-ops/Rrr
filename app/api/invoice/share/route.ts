import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { licenseJson, licenseOptions } from "@/lib/license-cors";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

export function OPTIONS(request: Request) {
  return licenseOptions(request);
}

const SHARE_TTL_DAYS = 30;
const INVOICE_NAMES = new Set(["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"]);

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {
      invoiceId?: string;
      invoice?: {
        id?: string; name?: string; code?: string; date?: string; total?: number; disc?: number;
        partyId?: string; partyName?: string; storeName?: string; currencyCode?: string; branchId?: string; deletedAt?: string | null;
        cart?: Array<{ itemId?: string; description?: string; q?: number; p?: number }>;
      };
    } | null;
    const invoiceId = String(body?.invoiceId || "").trim().slice(0, 160);
    if (!invoiceId || !body?.invoice || String(body.invoice.id || "") !== invoiceId) {
      return licenseJson(request, { error: "بيانات الفاتورة غير مكتملة." }, { status: 400 });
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
        _id: new ObjectId(session.sub), accountId, storeId
      }) as Record<string, unknown> | null;
      if (!user || user.active === false) {
        return licenseJson(request, { error: "جلسة المستخدم غير صالحة أو تم إيقاف الحساب." }, { status: 401 });
      }
      username = String(user.username || session.username || "");
    } else {
      const device = await getActiveDevice(request);
      if (!device?.storeId || !device.accountId) {
        return licenseJson(request, { error: "سجّل الدخول واتصل بالإنترنت لإنشاء رابط الفاتورة." }, { status: 401 });
      }
      storeId = String(device.storeId);
      accountId = String(device.accountId);
      user = await db.collection("users").findOne({
        accountId, storeId, role: { $in: ["owner", "admin"] }, active: { $ne: false }
      }) as Record<string, unknown> | null;
      if (!user) return licenseJson(request, { error: "لم يتم العثور على حساب إدارة نشط للمنشأة." }, { status: 403 });
      username = String(user.username || device.username || "");
    }

    const role = String(user.role || "").trim().toLowerCase();
    const privileged = role === "owner" || role === "admin" || session?.legacyOwner === true;
    const state = await db.collection<{ _id: string; snapshot?: unknown }>("shop_state").findOne(
      { _id: storeId }, { projection: { snapshot: 1 } }
    );
    const snapshot = state?.snapshot as {
      docs?: Array<Record<string, unknown>>;
      items?: Array<Record<string, unknown>>;
      parties?: Array<Record<string, unknown>>;
      businessStoreName?: string;
      systemSettings?: { preferences?: { baseCurrency?: string; general?: { companyName?: string } } };
    } | undefined;
    const invoice = body.invoice;
    if (!invoice || invoice.deletedAt || !INVOICE_NAMES.has(String(invoice.name || ""))) {
      return licenseJson(request, { error: "بيانات الفاتورة غير صالحة للمشاركة." }, { status: 400 });
    }

    const branchId = String(invoice.branchId || "");
    const userBranchId = String(user.branchId || "");
    if (!privileged && (!userBranchId || userBranchId !== branchId)) {
      return licenseJson(request, { error: "لا تملك صلاحية مشاركة فاتورة هذا الفرع." }, { status: 403 });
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
    const storeName = String(body.invoice.storeName || snapshot?.systemSettings?.preferences?.general?.companyName || snapshot?.businessStoreName || "فاتورة").trim();
    const currencyCode = String(body.invoice.currencyCode || snapshot?.systemSettings?.preferences?.baseCurrency || "EGP");

    await db.collection("public_invoices").insertOne({
      token, storeId, accountId, invoiceId, username, storeName, code,
      date: String(invoice.date || ""),
      total: Number(invoice.total || 0),
      discount: Number(invoice.disc || 0),
      customer: String(body.invoice.partyName || party?.n || "عميل نقدي"),
      currencyCode, lines,
      createdAt: new Date(), expiresAt
    });

    const url = new URL("/invoice/" + token, request.url).toString();
    return licenseJson(request, { url, expiresAt: expiresAt.toISOString() }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    console.error("[invoice/share] create failed", error);
    return licenseJson(request, { error: "تعذر إنشاء رابط مشاركة الفاتورة الآن." }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }
}
