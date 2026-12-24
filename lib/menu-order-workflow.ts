import { createHash } from "node:crypto";
import type { InvoiceDoc, ShopOperation, ShopSnapshot } from "./shop-data";

export type MenuOrderWorkflowEngine = {
  applyShopOperation: typeof import("./shop-data").applyShopOperation;
  normaliseSnapshot: typeof import("./shop-data").normaliseSnapshot;
};

export type MenuOrderStatus = "جديد" | "مقبول" | "قيد التجهيز" | "جاهز" | "تم التسليم" | "ملغي";
export type MenuOrderLine = { itemId: string; variantId?: string; name: string; quantity: number; price: number; extraPrice?: number; addons?: Array<{id:string;name:string;price:number}>; note?: string };
export type PublicMenuOrder = {
  id: string;
  branchId?: string;
  customerName: string;
  phone: string;
  address?: string;
  note?: string;
  lines: MenuOrderLine[];
  total: number;
  discount?: number;
  deliveryFee?: number;
  status: MenuOrderStatus;
  invoiceId?: string;
  invoiceCode?: string;
  paymentVoucherId?: string;
  paymentStatus?: string;
  paymentAccount?: number;
  rejectionReason?: string;
};
export type MenuOrderTransition = {
  snapshot: ShopSnapshot;
  operations: ShopOperation[];
  patch: Partial<PublicMenuOrder> & { status: MenuOrderStatus; updatedAt: string };
};

const stableHash = (value: string) => createHash("sha256").update(value).digest("hex");
const normalisePhone = (value: string) => value.replace(/[^0-9+]/g, "");

export function transitionPublicMenuOrder(
  source: ShopSnapshot,
  order: PublicMenuOrder,
  nextStatus: MenuOrderStatus,
  paymentAccount: number,
  engine: MenuOrderWorkflowEngine,
  at: Date = new Date()
): MenuOrderTransition {
  const { applyShopOperation, normaliseSnapshot } = engine;
  const current = String(order.status || "جديد") as MenuOrderStatus;
  const allowed: Record<MenuOrderStatus, MenuOrderStatus[]> = {
    "جديد": ["مقبول", "قيد التجهيز", "ملغي"],
    "مقبول": ["قيد التجهيز", "ملغي"],
    "قيد التجهيز": ["جاهز"],
    "جاهز": ["تم التسليم"],
    "تم التسليم": [],
    "ملغي": []
  };
  const timestamp = at.toISOString();
  const patch: MenuOrderTransition["patch"] = { status: nextStatus, updatedAt: timestamp };
  let snapshot = normaliseSnapshot(source);
  const operations: ShopOperation[] = [];
  if (current === nextStatus) return { snapshot, operations, patch };
  if (!allowed[current]?.includes(nextStatus)) {
    throw new Error("لا يمكن نقل الطلب من حالة " + current + " إلى " + nextStatus + ".");
  }
  if (nextStatus === "ملغي") return { snapshot, operations, patch };

  const digest = stableHash(order.id);
  const addOperation = (type: string, payload: Record<string, unknown>, id: string) => {
    const operation: ShopOperation = { id, type, payload, createdAt: timestamp };
    snapshot = applyShopOperation(snapshot, operation);
    operations.push(operation);
  };

  if (nextStatus === "قيد التجهيز") {
    const branchId = String(order.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "");
    if (!branchId || !snapshot.branches.some((branch) => branch.id === branchId && !branch.off)) {
      throw new Error("الفرع المحدد لاستلام الطلب غير موجود أو غير نشط.");
    }
    if (!Array.isArray(order.lines) || !order.lines.length) throw new Error("الطلب لا يحتوي على أصناف.");

    let party = snapshot.parties.find((entry) =>
      entry.c === 1 && !entry.off && normalisePhone(String(entry.phone || "")) === normalisePhone(order.phone)
    );
    if (!party) {
      const partyId = "web-customer-" + digest.slice(0, 20);
      const existing = snapshot.parties.find((entry) => entry.id === partyId);
      if (existing) party = existing;
      else {
        const requiredFields = Array.isArray(snapshot.systemSettings.preferences?.customFields)
          ? snapshot.systemSettings.preferences.customFields as Array<{ id?: string; entity?: string; required?: boolean }>
          : [];
        const customData = Object.fromEntries(
          requiredFields.filter((field) => field.entity === "العملاء" && field.required)
            .map((field) => [String(field.id || ""), "طلب منيو إلكتروني"])
        );
        addOperation("party.save", {
          party: {
            id: partyId,
            n: String(order.customerName || "").trim(),
            phone: String(order.phone || "").trim(),
            c: 1,
            bal: 0,
            branchId,
            address1: String(order.address || "").trim(),
            notes: "عميل من الطلب الإلكتروني",
            customData
          }
        }, "menu-order:" + digest + ":party");
        party = snapshot.parties.find((entry) => entry.id === partyId);
      }
    }
    if (!party || party.c !== 1) throw new Error("تعذر إنشاء حساب العميل المرتبط بالطلب.");

    const cart = order.lines.map((line) => {
      const item = snapshot.items.find((entry) => entry.id === line.itemId && !entry.off);
      if (!item) throw new Error("أحد أصناف الطلب لم يعد متاحًا.");
      const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
      if (line.variantId && !variant) throw new Error("أحد متغيرات الطلب لم يعد متاحًا.");
      if (item.variants?.length && !variant) throw new Error("حدد المقاس واللون للصنف " + item.n + ".");
      const quantity = Number(line.quantity);
      const price = Number(line.price);
      const currentPrice = Number(variant?.price ?? item.price ?? 0);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error("كمية أحد أصناف الطلب غير صحيحة.");
      if (!Number.isFinite(price) || price < 0 || Math.abs(price - currentPrice) > 0.0001) {
        throw new Error("تغير سعر أحد الأصناف منذ إنشاء الطلب. راجع السعر مع العميل قبل التجهيز.");
      }
      return {
        itemId: item.id,
        ...(variant ? { variantId: variant.id } : {}),
        q: quantity,
        p: price + Math.max(0, Number(line.extraPrice || 0)),
        description: [Array.isArray(line.addons) ? line.addons.map((addon) => addon.name).join("، ") : "", line.note || ""].filter(Boolean).join(" · "),
        cost: Number(variant?.cost ?? item.cost ?? 0)
      };
    });
    const gross = cart.reduce((sum, line) => sum + line.q * line.p, 0);
    if (!Number.isFinite(gross) || gross <= 0) throw new Error("إجمالي الطلب يجب أن يكون أكبر من صفر.");

    const invoiceId = "web-sale-" + digest.slice(0, 24);
    const invoiceCode = "WEB-" + digest.slice(0, 12).toUpperCase();
    const existingInvoice = snapshot.docs.find((entry) => entry.id === invoiceId);
    if (!existingInvoice) {
      const invoice: InvoiceDoc = {
        id: invoiceId,
        code: invoiceCode,
        name: "المبيعات",
        partyId: party.id,
        branchId,
        cart,
        disc: Math.max(0, Number(order.discount || 0)),
        shippingFee: Math.max(0, Number(order.deliveryFee || 0)),
        total: Math.max(0, gross - Number(order.discount || 0) + Number(order.deliveryFee || 0)),
        refId: null,
        sellerId: null,
        pay: -1,
        paidAmount: 0,
        date: timestamp.slice(0, 10),
        hour: at.getHours(),
        createdAt: timestamp
      };
      addOperation("invoice.create", { invoice }, "menu-order:" + digest + ":invoice");
    }
    patch.branchId = branchId;
    patch.invoiceId = invoiceId;
    patch.invoiceCode = existingInvoice?.code || invoiceCode;
    patch.paymentStatus = "آجل حتى تسجيل التحصيل";
  }

  if (nextStatus === "تم التسليم") {
    if (!order.invoiceId) throw new Error("لا توجد فاتورة بيع مرتبطة بالطلب. ابدأ تجهيز الطلب أولًا.");
    if (!Number.isInteger(paymentAccount) || paymentAccount < -1 || paymentAccount > 2) {
      throw new Error("اختر طريقة التحصيل الصحيحة.");
    }
    const invoice = snapshot.docs.find((entry) => entry.id === order.invoiceId);
    if (!invoice || invoice.name !== "المبيعات" || invoice.pay !== -1) {
      throw new Error("فاتورة الطلب غير موجودة أو لا تقبل التسوية.");
    }
    const due = Math.max(0, Math.round((Number(invoice.total || 0) - Number(invoice.paidAmount || 0)) * 100) / 100);
    if (paymentAccount >= 0 && due > 0 && !order.paymentVoucherId) {
      const voucherId = "web-payment-" + digest.slice(0, 24);
      const existingVoucher = snapshot.vouchers.find((entry) => entry.id === voucherId);
      if (!existingVoucher) {
        const parts = [0, 0, 0];
        parts[paymentAccount] = due;
        addOperation("voucher.create", {
          voucher: {
            id: voucherId,
            type: "قبض من عميل",
            partyId: invoice.partyId,
            parts,
            note: "تحصيل طلب المنيو الإلكتروني " + order.id,
            date: timestamp.slice(0, 10),
            allocations: [{ invoiceId: invoice.id, amount: due }]
          }
        }, "menu-order:" + digest + ":payment");
      }
      patch.paymentVoucherId = voucherId;
      patch.paymentStatus = "تم التحصيل";
    } else {
      patch.paymentStatus = due > 0 ? "آجل / لم يتم التحصيل" : "مسدد بالكامل";
    }
    patch.paymentAccount = paymentAccount;
  }
  return { snapshot, operations, patch };
}
