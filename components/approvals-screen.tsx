"use client";

import { useMemo, useState } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import { formatMoney } from "@/lib/shop-data";
import { formatMoney, type ApprovalRequest, type ShopSnapshot } from "@/lib/shop-data";

type Props = {
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
  username: string;
};

type QueueItem = {
  key: string;
  id: string;
  type: string;
  title: string;
  detail: string;
  requestedBy: string;
  date: string;
  amount: number;
  operation: string;
  payload: Record<string, unknown>;
};

const dateText = (value?: string) => value ? new Date(value).toLocaleString("ar-EG") : "—";

export default function ApprovalsScreen({ snapshot, onCommit, username }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const [filter, setFilter] = useState("الكل");
  const [busyKey, setBusyKey] = useState("");
  const [message, setMessageState] = useState("");
  const setMessage = (value: string) => {
    setMessageState(value);
    if (typeof window !== "undefined") {
      const tone = /تعذر|لا يمكن|خطأ|غير صحيح|غير متاح|مرفوض|فشل|مطلوب|يلزم|لا يكفي/.test(value) ? "error" : "success";
      window.dispatchEvent(new CustomEvent("ree:feedback", { detail: value ? { text: value, tone } : null }));
    }
  };

  const items = useMemo<QueueItem[]>(() => {
    const rows: QueueItem[] = [];
    snapshot.approvals.filter((x: ApprovalRequest) => x.status === "معلق").forEach((entry) => rows.push({
      key: "expense:" + entry.id, id: entry.id, type: "مصروف", title: entry.category,
      detail: entry.note || "مصروف بانتظار الاعتماد · " + ["الخزينة", "البنك", "المحفظة"][entry.account],
      requestedBy: entry.requestedBy, date: entry.requestedAt, amount: entry.amount,
      operation: "approval.decide", payload: { approvalId: entry.id }
    }));
    snapshot.purchaseOrders.filter((entry) => (entry.approvalStatus ?? (entry.status === "طلب شراء" ? "معلق" : "معتمد")) === "معلق").forEach((entry) => rows.push({
      key: "purchase:" + entry.id, id: entry.id, type: "طلب شراء", title: "طلب شراء " + entry.code,
      detail: (snapshot.parties.find((p) => p.id === entry.partyId)?.n || "مورد غير محدد") + " · " + (snapshot.branches.find((b) => b.id === entry.branchId)?.n || "فرع غير محدد") + (entry.notes ? " · " + entry.notes : ""),
      requestedBy: "", date: entry.createdAt || entry.date, amount: entry.total,
      operation: "purchaseOrder.approval", payload: { purchaseOrderId: entry.id }
    }));
    snapshot.stockRequests.filter((entry) => entry.status === "في انتظار الإذن").forEach((entry) => rows.push({
      key: "stock:" + entry.id, id: entry.id, type: "إذن مخزني", title: entry.source,
      detail: entry.type + " · " + (snapshot.branches.find((b) => b.id === entry.branchId)?.n || "فرع غير محدد") + " · " + entry.lines.map((line) => (snapshot.items.find((i) => i.id === line.itemId)?.n || "صنف") + " × " + line.quantity).join("، "),
      requestedBy: "", date: entry.date, amount: 0,
      operation: "stock.request", payload: { requestId: entry.id }
    }));
    snapshot.journalEntries.filter((entry) => entry.status === "معلق").forEach((entry) => rows.push({
      key: "journal:" + entry.id, id: entry.id, type: "قيد محاسبي", title: "قيد " + entry.no,
      detail: entry.description || entry.source || "قيد يومية بانتظار الاعتماد",
      requestedBy: "", date: entry.createdAt, amount: entry.total,
      operation: "finance.entry.status", payload: { entryId: entry.id }
    }));
    (["leaves", "loans", "payroll"] as const).forEach((kind) => {
      const label = kind === "leaves" ? "طلب إجازة" : kind === "loans" ? "طلب سلفة" : "مسير رواتب";
      snapshot.hrms[kind].filter((entry) => entry.status === "معلق" || (kind === "payroll" && entry.status === "مسودة")).forEach((entry) => rows.push({
        key: "hrms:" + kind + ":" + entry.id, id: entry.id, type: label,
        title: (snapshot.hrms.employees.find((employee) => employee.id === entry.employeeId)?.name || "موظف") + " · " + (kind === "leaves" ? "إجازة" : kind === "loans" ? "سلفة" : "راتب"),
        detail: kind === "leaves" ? String(entry.reason || "طلب إجازة") + " · " + String(entry.from || "") + " إلى " + String(entry.to || "") + " · " + String(entry.days || "") + " يوم"
          : kind === "loans" ? "مبلغ السلفة " + money(Number(entry.amount || 0)) + " · " + String(entry.installments || 1) + " قسط"
          : "صافي المسير " + money(Number(entry.net || 0)) + " · " + String(entry.month || ""),
        requestedBy: String(entry.username || ""), date: String(entry.createdAt || entry.date || ""),
        amount: Number(kind === "loans" ? entry.amount || 0 : kind === "payroll" ? entry.net || 0 : 0),
        operation: "hrms.status", payload: { kind, recordId: entry.id }
      }));
    });
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [snapshot]);
  const filtered = filter === "الكل" ? items : items.filter((entry) => entry.type === filter);

  const decide = async (item: QueueItem, status: "معتمد" | "مرفوض") => {
    if (busyKey) return;
    const note = status === "مرفوض" ? (window.prompt("سبب الرفض (إجباري):") || "").trim() : "";
    if (status === "مرفوض" && !note) { setMessage("يجب كتابة سبب الرفض قبل حفظ القرار."); return; }
    setBusyKey(item.key); setMessage("");
    try {
      if (item.operation === "stock.request") {
        await onCommit(status === "معتمد" ? "stock.request.approve" : "stock.request.reject", { ...item.payload, decidedBy: username, note });
      } else if (item.operation === "finance.entry.status") {
        await onCommit(item.operation, { ...item.payload, status: status === "معتمد" ? "تمت" : "مرفوض", decidedBy: username, note });
      } else if (item.operation === "hrms.status") {
        await onCommit(item.operation, { ...item.payload, status, decidedBy: username, note });
      } else {
        await onCommit(item.operation, { ...item.payload, status, decidedBy: username, note });
      }
      setMessage(status === "معتمد" ? "تم اعتماد الطلب وتسجيل أثره في النظام." : "تم رفض الطلب وتسجيل القرار.");
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر تنفيذ قرار الاعتماد."));
    } finally {
      setBusyKey("");
    }
  };

  const types = ["الكل", "مصروف", "طلب شراء", "إذن مخزني", "قيد محاسبي", "طلب إجازة", "طلب سلفة", "مسير رواتب"];
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  return <div className="erp-workspace">
    <div className="erp-summary-grid">
      <article className="erp-summary"><small>طلبات بانتظار القرار</small><b>{items.length}</b></article>
      <article className="erp-summary"><small>إجمالي المبالغ في الطلبات</small><b>{money(totalAmount)}</b></article>
      <article className="erp-summary"><small>طلبات المصروفات</small><b>{items.filter((item) => item.type === "مصروف").length}</b></article>
      <article className="erp-summary"><small>طلبات الموارد البشرية</small><b>{items.filter((item) => ["طلب إجازة", "طلب سلفة", "مسير رواتب"].includes(item.type)).length}</b></article>
    </div>
    {message && <div className="erp-message" role="status">{message}</div>}
    <section className="erp-panel">
      <header className="erp-panel-heading"><h2>صندوق الموافقات</h2></header>
      <div className="erp-toolbar">{types.map((type) => <button key={type} type="button" className={"erp-action " + (filter === type ? "primary" : "secondary")} onClick={() => setFilter(type)}>{type}</button>)}</div>
      <div className="erp-table-wrap"><table className="erp-table">
        <thead><tr><th>نوع الطلب</th><th>التفاصيل</th><th>مقدم الطلب</th><th>التاريخ</th><th>القيمة</th><th>القرار</th></tr></thead>
        <tbody>{filtered.length ? filtered.map((item) => <tr key={item.key}>
          <td><b>{item.type}</b><small>{item.id}</small></td>
          <td><b>{item.title}</b><small>{item.detail}</small></td>
          <td>{item.requestedBy || "—"}</td><td>{dateText(item.date)}</td><td>{item.amount ? money(item.amount) : "—"}</td>
          <td className="erp-actions">
            <button type="button" className="erp-action primary" disabled={Boolean(busyKey)} onClick={() => void decide(item, "معتمد")}>{busyKey === item.key ? "جارٍ التنفيذ..." : "اعتماد"}</button>
            <button type="button" className="erp-action danger" disabled={Boolean(busyKey)} onClick={() => void decide(item, "مرفوض")}>رفض</button>
          </td>
        </tr>) : <tr><td colSpan={6} className="erp-empty">لا توجد طلبات في هذا التصنيف.</td></tr>}</tbody>
      </table></div>
    </section>
  </div>;
}
