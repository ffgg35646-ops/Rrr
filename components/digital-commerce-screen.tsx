"use client";
import { useEffect, useState } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import type { AuthSession } from "@/lib/local-db";
import { formatMoney, type ShopSnapshot } from "@/lib/shop-data";

type Props = { snapshot: ShopSnapshot; authSession?: AuthSession };
type Order = {
  id: string; customerName: string; phone: string; total: number; status: string; createdAt: string;
  branchId?: string; invoiceId?: string; invoiceCode?: string; paymentStatus?: string;
  lines: Array<{ name: string; quantity: number; price: number }>;
};

export default function DigitalCommerceScreen({ snapshot, authSession }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const defaultBranchId = snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "";
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState(snapshot.name || "المنيو");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [enabled, setEnabled] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [offlineOnly, setOfflineOnly] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const headers = { Authorization: "Bearer " + (authSession?.token || ""), "Content-Type": "application/json" };

  async function load() {
    const response = await fetch("/api/menu/manage", { headers, cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (data.menu) {
      setSlug(data.menu.slug);
      setTitle(data.menu.title);
      setPhone(data.menu.phone);
      setAddress(data.menu.address);
      setBranchId(data.menu.branchId || defaultBranchId);
      setEnabled(data.menu.enabled);
    }
    setOrders(data.orders || []);
  }
  useEffect(() => {
    const desktopOffline = Boolean((window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop?.offlineOnly);
    setOfflineOnly(desktopOffline);
    if (desktopOffline) {
      setMessage("المنيو العام واستقبال طلبات العملاء يحتاجان إلى موقع متصل بالإنترنت. بقية إدارة المتجر تعمل محليًا دون اتصال.");
      return;
    }
    void load().catch((error) => setMessage(getUserFacingError(error, "تعذر إتمام العملية الآن، يمكنك التجربة لاحقًا.")));
  }, []);

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/menu/manage", {
        method: "POST", headers,
        body: JSON.stringify({ action: "save-menu", slug, title, phone, address, branchId, enabled })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage("تم حفظ إعدادات المنيو وربطه بالفرع المحدد.");
      await load();
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر الحفظ."));
    } finally { setBusy(false); }
  }

  async function status(order: Order, value: string) {
    setBusy(true);
    try {
      const paymentAccount = Number(paymentAccounts[order.id] ?? -1);
      const response = await fetch("/api/menu/manage", {
        method: "POST", headers,
        body: JSON.stringify({ action: "order-status", id: order.id, status: value, paymentAccount })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تحديث الطلب.");
      setMessage(
        data.invoiceCode ? "تم تحديث الطلب وربطه بفاتورة " + data.invoiceCode + (data.paymentStatus ? " · " + data.paymentStatus : "")
          : "تم تحديث حالة الطلب."
      );
      await load();
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر تحديث الطلب الآن، يمكنك التجربة لاحقًا."));
    } finally { setBusy(false); }
  }

  async function share(invoiceId: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/menu/manage", {
        method: "POST", headers, body: JSON.stringify({ action: "share-invoice", invoiceId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء رابط الفاتورة.");
      const url = origin + "/invoice/" + data.token;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setMessage("تم إنشاء رابط الفاتورة ونسخه: " + url);
      } else {
        setMessage("تم إنشاء رابط الفاتورة: " + url);
      }
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر إنشاء رابط الفاتورة الآن، يمكنك التجربة لاحقًا."));
    } finally { setBusy(false); }
  }

  const currentShopUser = snapshot.users.find((user) => user.user === authSession?.user.username);
  const currentRole = String(authSession?.user.role || "").toLowerCase();
  const canSeeAllInvoices = ["owner","admin","مدير النظام","مدير"].includes(currentRole) || currentShopUser?.role === "admin";
  const currentBranchId = String(currentShopUser?.branchId || "");
  const invoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" &&
    (canSeeAllInvoices || (currentBranchId && (currentBranchId === "*" || doc.branchId === currentBranchId)))
  ).slice(0, 100);
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const paymentOptions = [
    { value: "-1", label: "آجل / لم يتم التحصيل" },
    { value: "0", label: "الخزينة نقدًا" },
    { value: "1", label: "البنك" },
    { value: "2", label: "المحفظة" }
  ];
  const nextStatuses = (status: string) => status === "جديد" ? ["جديد", "قيد التجهيز", "ملغي"]
    : status === "قيد التجهيز" ? ["قيد التجهيز", "جاهز"]
      : status === "جاهز" ? ["جاهز", "تم التسليم"] : [status];

  return <div className="erp-stack" dir="rtl">
    <section className="erp-panel">
      <h2>إعداد المنيو الإلكتروني</h2>
      <p>رابط عام يعرض المنتجات المتاحة ويستقبل الطلبات على مخزون الفرع الذي تحدده.</p>
      <div className="erp-form-grid">
        <label className="erp-field"><span>اسم المنيو</span><input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="erp-field"><span>جزء الرابط بالإنجليزية</span><input value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="my-store" /></label>
        <label className="erp-field"><span>هاتف التواصل</span><input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <label className="erp-field"><span>العنوان</span><input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
        <label className="erp-field"><span>فرع تنفيذ الطلبات</span>
          <select value={branchId} onChange={(event) => setBranchId(event.target.value)} required>
            {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> تفعيل المنيو</label>
      </div>
      <button type="button" className="erp-action primary" disabled={offlineOnly || busy || !branchId} onClick={() => void save()}>حفظ المنيو</button>
      {!offlineOnly && slug && <p>الرابط: <a href={"/menu/" + slug} target="_blank" rel="noreferrer">{origin}/menu/{slug}</a></p>}
      {!offlineOnly && slug && <p><a href={"https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(origin + "/menu/" + slug)} target="_blank" rel="noreferrer">عرض QR Code</a></p>}
    </section>

    <section className="erp-panel">
      <h2>طلبات المنيو الواردة</h2>
      <p className="erp-muted">يُنشأ مستند بيع ويُخصم المخزون عند بدء التجهيز. عند التسليم يمكنك اختيار حساب التحصيل أو ترك المبلغ آجلًا.</p>
      <div className="erp-table-wrap"><table className="erp-table">
        <thead><tr><th>الطلب</th><th>العميل</th><th>الهاتف</th><th>الفرع</th><th>الإجمالي</th><th>الفاتورة</th><th>طريقة التحصيل</th><th>الحالة</th></tr></thead>
        <tbody>{orders.map((order) => <tr key={order.id}>
          <td>{order.id.slice(0, 8)}</td>
          <td>{order.customerName}</td>
          <td>{order.phone}</td>
          <td>{activeBranches.find((branch) => branch.id === order.branchId)?.n || "—"}</td>
          <td>{money(order.total)}</td>
          <td>{order.invoiceId
            ? <><b>{order.invoiceCode || order.invoiceId}</b> <button type="button" className="erp-action secondary" disabled={offlineOnly || busy} onClick={() => void share(order.invoiceId!)}>رابط الفاتورة</button></>
            : "لم تصدر بعد"}</td>
          <td><select aria-label={"طريقة تحصيل الطلب " + order.id} value={paymentAccounts[order.id] ?? "-1"} disabled={offlineOnly || busy || order.status !== "جاهز"} onChange={(event) => setPaymentAccounts((current) => ({ ...current, [order.id]: event.target.value }))}>
            {paymentOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select><small>{order.paymentStatus || ""}</small></td>
          <td><select aria-label={"حالة الطلب " + order.id} value={order.status} disabled={offlineOnly || busy || ["تم التسليم", "ملغي"].includes(order.status)} onChange={(event) => void status(order, event.target.value)}>
            {nextStatuses(order.status).map((next) => <option key={next} value={next}>{next}</option>)}
          </select></td>
        </tr>)}{!orders.length && <tr><td colSpan={8}>لا توجد طلبات واردة.</td></tr>}</tbody>
      </table></div>
      <button type="button" className="erp-action secondary" disabled={offlineOnly || busy} onClick={() => void load()}>تحديث الطلبات</button>
    </section>

    <section className="erp-panel">
      <h2>الفواتير الرقمية ومشاركة الفاتورة</h2>
      <p>أنشئ رابطًا خاصًا للفاتورة من عملية البيع، ويمكن للعميل فتحه وطباعته أو حفظه PDF.</p>
      <div className="erp-table-wrap"><table className="erp-table">
        <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>العميل</th><th>الإجراء</th></tr></thead>
        <tbody>{invoices.map((doc) => <tr key={doc.id}>
          <td>{doc.code}</td><td>{doc.date}</td><td>{money(doc.total)}</td>
          <td>{snapshot.parties.find((party) => party.id === doc.partyId)?.n || "عميل نقدي"}</td>
          <td><button type="button" className="erp-action secondary" disabled={offlineOnly || busy} onClick={() => void share(doc.id)}>إنشاء رابط ومشاركته</button></td>
        </tr>)}{!invoices.length && <tr><td colSpan={5}>لا توجد فواتير بيع.</td></tr>}</tbody>
      </table></div>
    </section>
    {message && <p role="status">{message}</p>}
  </div>;
}
