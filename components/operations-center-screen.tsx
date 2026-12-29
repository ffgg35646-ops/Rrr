"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatMoney, getItemStock, type ShopSnapshot } from "@/lib/shop-data";
import { saveHRMSDocumentPdf } from "@/lib/desktop-print";

export type AuditLogEntry = {
  id: string;
  sequence: number;
  type: string;
  action: string;
  subject: string;
  actorUsername: string;
  actorRole: string;
  source: string;
  deviceId: string;
  createdAt: string;
};

type AlertCategory = "مخزون" | "صلاحية" | "أقساط" | "شيكات";
type OperationsAlert = {
  id: string;
  category: AlertCategory;
  title: string;
  detail: string;
  date: string;
  amount?: number;
  expired?: boolean;
};

type Props = {
  mode: "alerts" | "audit";
  snapshot: ShopSnapshot;
  selectedBranchId?: string;
  onLoadAudit?: () => Promise<AuditLogEntry[]>;
};

const todayKey = () => new Date().toISOString().slice(0, 10);
const dateKey = (value: unknown) => String(value || "").trim().slice(0, 10);
const dateLabel = (value: string) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ar-EG");
};

function getAlerts(snapshot: ShopSnapshot, selectedBranchId?: string): OperationsAlert[] {
  const today = todayKey();
  const alerts: OperationsAlert[] = [];
  const branchId = selectedBranchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id;

  for (const item of snapshot.items) {
    if (item.off || item.kind === "service") continue;
    const minimum = Math.max(0, Number(item.min || 0));
    const stock = getItemStock(item, branchId);
    if (minimum > 0 && stock <= minimum) {
      alerts.push({
        id: "stock:" + item.id,
        category: "مخزون",
        title: "وصل الصنف إلى حد الطلب",
        detail: String(item.n || item.code || "صنف بدون اسم") + " — المتاح " + stock + "، والحد الأدنى " + minimum,
        date: today
      });
    }

    const expiryEntry = Object.entries(item.customData || {}).find(([key, value]) =>
      /expiry|expiration|صلاحية|انتهاء/i.test(key) && Boolean(String(value || "").trim())
    );
    if (expiryEntry) {
      const expiry = dateKey(expiryEntry[1]);
      const parsed = new Date(expiry + "T00:00:00");
      if (!Number.isNaN(parsed.getTime())) {
        const daysLeft = Math.ceil((parsed.getTime() - new Date(today + "T00:00:00").getTime()) / 86400000);
        if (daysLeft <= 30) {
          alerts.push({
            id: "expiry:" + item.id,
            category: "صلاحية",
            title: daysLeft < 0 ? "صنف منتهي الصلاحية" : daysLeft === 0 ? "تنتهي صلاحية الصنف اليوم" : "اقتراب انتهاء الصلاحية",
            detail: String(item.n || item.code || "صنف بدون اسم"),
            date: expiry,
            expired: daysLeft < 0
          });
        }
      }
    }
  }

  for (const [systemKey, modules] of Object.entries(snapshot.businessSystems || {})) {
    for (const [moduleKey, records] of Object.entries(modules || {})) {
      for (const record of records || []) {
        const quantity = Number(record.quantity ?? record.stock ?? 0);
        const minimum = Number(record.minStock ?? record.minimumStock ?? record.reorderLevel ?? 0);
        if (minimum > 0 && quantity <= minimum) {
          const name = String(record.itemName || record.name || record.itemCode || record.code || "صنف");
          alerts.push({
            id: "business-stock:" + systemKey + ":" + moduleKey + ":" + String(record.id || record.itemCode || record.code || name),
            category: "مخزون",
            title: "مخزون تخصصي وصل إلى حد الطلب",
            detail: name + " — المتاح " + quantity + "، والحد الأدنى " + minimum,
            date: today
          });
        }
        if (systemKey !== "pharmacy") {
          const expiry = dateKey(record.expiry || record.expiryDate || record.expirationDate);
          const parsed = expiry ? new Date(expiry + "T00:00:00") : null;
          const available = Number(record.quantity ?? 1);
          if (parsed && !Number.isNaN(parsed.getTime()) && available > 0) {
            const daysLeft = Math.ceil((parsed.getTime() - new Date(today + "T00:00:00").getTime()) / 86400000);
            if (daysLeft <= 30) {
              alerts.push({
                id: "business-expiry:" + systemKey + ":" + moduleKey + ":" + String(record.id || record.code || expiry),
                category: "صلاحية",
                title: daysLeft < 0 ? "مستند أو صنف منتهي الصلاحية" : daysLeft === 0 ? "ينتهي اليوم" : "اقتراب تاريخ الانتهاء",
                detail: String(record.name || record.itemName || record.documentNo || record.code || systemKey),
                date: expiry,
                expired: daysLeft < 0
              });
            }
          }
        }
      }
    }
  }

  const pharmacyBatches = snapshot.businessSystems?.pharmacy?.["module-04"] || [];
  const pharmacyAlertSettings = snapshot.businessSystems?.pharmacy?.["module-05"] || [];
  for (const batch of pharmacyBatches) {
    const expiry = dateKey(batch.expiry || batch.expiryDate);
    const parsed = expiry ? new Date(expiry + "T00:00:00") : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || Number(batch.quantity || 0) <= 0) continue;
    const setting = pharmacyAlertSettings.find((entry) =>
      (!entry.itemCode || String(entry.itemCode) === String(batch.itemCode || batch.code || "")) &&
      (!entry.batchNo || String(entry.batchNo) === String(batch.batchNo || ""))
    );
    const daysLeft = Math.ceil((parsed.getTime() - new Date(today + "T00:00:00").getTime()) / 86400000);
    const alertDays = Math.max(0, Number(setting?.alertDays || 30));
    if (daysLeft <= alertDays) {
      alerts.push({
        id: "pharmacy-expiry:" + String(batch.id || batch.batchNo || batch.code),
        category: "صلاحية",
        title: daysLeft < 0 ? "تشغيلة دواء منتهية الصلاحية" : daysLeft === 0 ? "تنتهي صلاحية التشغيلة اليوم" : "اقتراب انتهاء صلاحية التشغيلة",
        detail: String(batch.name || batch.itemCode || batch.code || "دواء") + " — تشغيلة " + String(batch.batchNo || "—") + " — الكمية " + Number(batch.quantity || 0),
        date: expiry,
        expired: daysLeft < 0
      });
    }
  }

  const realEstateInstallments = snapshot.businessSystems?.["real-estate"]?.["module-05"] || [];
  for (const installment of realEstateInstallments) {
    const remaining = Math.max(0, Number(installment.amount || 0) - Number(installment.paid || 0));
    const due = dateKey(installment.dueDate);
    if (remaining > 0 && due && due <= today && String(installment.status || "") !== "مدفوع") {
      alerts.push({
        id: "real-estate-installment:" + String(installment.id || installment.contractNo || due),
        category: "أقساط",
        title: "قسط عقاري مستحق",
        detail: "العقد " + String(installment.contractNo || "—") + " — " + String(installment.customer || "عميل"),
        date: due,
        amount: remaining
      });
    }
  }

  for (const invoice of snapshot.docs) {
    if (invoice.status === "cancelled" || invoice.deletedAt || !invoice.dueDate || !/^بيع|المبيعات/.test(String(invoice.name || ""))) continue;
    const paidFromParts = Array.isArray(invoice.paymentParts)
      ? invoice.paymentParts.reduce((sum, part) => sum + Number(part.amount || 0), 0)
      : 0;
    const paid = Number(invoice.paidAmount ?? paidFromParts);
    const remaining = Math.max(0, Number(invoice.total || 0) - paid);
    const due = dateKey(invoice.dueDate);
    if (remaining > 0 && due && due <= today) {
      alerts.push({
        id: "invoice-due:" + invoice.id,
        category: "أقساط",
        title: "قسط أو رصيد فاتورة مستحق",
        detail: "الفاتورة " + String(invoice.code || invoice.id) + " — " + String(invoice.originalName || invoice.name),
        date: due,
        amount: remaining
      });
    }
  }

  for (const loan of snapshot.hrms?.loans || []) {
    const remaining = Math.max(0, Number(loan.remaining || 0));
    const due = dateKey(loan.dueDate || loan.nextInstallmentDate || loan.firstInstallmentDate);
    if (remaining > 0 && due && due <= today) {
      alerts.push({
        id: "loan-due:" + loan.id,
        category: "أقساط",
        title: "قسط موظف مستحق",
        detail: String(loan.name || loan.employeeId || loan.code || "قسط موظف"),
        date: due,
        amount: remaining
      });
    }
  }

  for (const check of snapshot.checks || []) {
    const due = dateKey(check.due);
    if (check.status === "منتظر" && due && due <= today) {
      alerts.push({
        id: "check:" + check.id,
        category: "شيكات",
        title: check.direction === "in" ? "شيك وارد مستحق" : "شيك صادر مستحق",
        detail: "رقم الشيك " + String(check.no || "—"),
        date: due,
        amount: Number(check.amount || 0)
      });
    }
  }

  return alerts.sort((a, b) => a.date.localeCompare(b.date));
}

export default function OperationsCenterScreen({ mode, snapshot, selectedBranchId, onLoadAudit }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const [filter, setFilter] = useState<"الكل" | AlertCategory>("الكل");
  const [auditEvents, setAuditEvents] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState("");

  const alerts = useMemo(() => getAlerts(snapshot, selectedBranchId), [snapshot, selectedBranchId]);
  const visibleAlerts = useMemo(() => filter === "الكل" ? alerts : alerts.filter((alert) => alert.category === filter), [alerts, filter]);

  const refreshAudit = useCallback(async () => {
    if (!onLoadAudit) {
      setAuditError("سجل العمليات السحابي غير متاح في هذه الجلسة.");
      return;
    }
    setAuditLoading(true);
    setAuditError("");
    try {
      setAuditEvents(await onLoadAudit());
    } catch (error) {
      setAuditError(error instanceof Error ? error.message : "تعذر تحميل سجل العمليات.");
    } finally {
      setAuditLoading(false);
    }
  }, [onLoadAudit]);

  useEffect(() => {
    if (mode === "audit") void refreshAudit();
  }, [mode, refreshAudit]);

  if (mode === "audit") {
    return <section className="erp-panel">
      <header className="erp-panel-heading">
        <div><h2>سجل العمليات</h2><small>آخر 100 عملية مسجلة محليًا وعلى قاعدة المنشأة، مع اسم المستخدم والجهاز والتوقيت.</small></div>
        <button className="erp-action secondary" type="button" onClick={() => void refreshAudit()} disabled={auditLoading}>
          {auditLoading ? "جارٍ التحديث…" : "تحديث السجل"}
        </button>
      </header>
      {auditError && <p className="erp-message error" role="alert">{auditError}</p>}
      <div className="erp-table-wrap"><table className="erp-table">
        <thead><tr><th>التاريخ والوقت</th><th>المستخدم</th><th>الدور</th><th>العملية</th><th>السجل</th><th>المصدر</th><th>رقم الترتيب</th></tr></thead>
        <tbody>
          {auditEvents.map((event) => <tr key={event.id}>
            <td>{event.createdAt ? new Date(event.createdAt).toLocaleString("ar-EG") : "—"}</td>
            <td>{event.actorUsername || "غير مسجل سابقًا"}</td>
            <td>{event.actorRole || "—"}</td>
            <td>{event.action || event.type}</td>
            <td>{event.subject || "—"}</td>
            <td>{event.source === "windows" ? "Windows" : event.source === "web" ? "الموقع" : event.source || "—"}</td>
            <td>{event.sequence || "—"}</td>
          </tr>)}
          {!auditLoading && !auditEvents.length && <tr><td className="erp-empty" colSpan={7}>لا توجد عمليات مسجلة بعد.</td></tr>}
        </tbody>
      </table></div>
      <p className="erp-muted">يُحفظ سجل Windows محليًا حتى دون اتصال، وتُدمج أحداثه مع السجل السحابي بعد المزامنة دون تكرار. العمليات السابقة لتفعيل تسجيل اسم المنفذ ستظهر باسم «غير مسجل سابقًا».</p>
    </section>;
  }

  const countFor = (category: "الكل" | AlertCategory) => category === "الكل" ? alerts.length : alerts.filter((alert) => alert.category === category).length;
  const filters: Array<"الكل" | AlertCategory> = ["الكل", "مخزون", "صلاحية", "أقساط", "شيكات"];
  return <section className="erp-panel">
    <header className="erp-panel-heading">
      <div><h2>مركز التنبيهات</h2><small>تنبيهات تشغيلية مستخرجة مباشرة من المخزون والفواتير والموارد البشرية والشيكات.</small></div>
      <strong>{alerts.length} تنبيه</strong>
    </header>
    <div className="erp-form-actions no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
      {filters.map((category) => <button key={category} type="button" className={"erp-action " + (filter === category ? "primary" : "secondary")} onClick={() => setFilter(category)}>
        {category} ({countFor(category)})
      </button>)}
    </div>
    <div className="erp-toolbar no-print">
      <button type="button" className="erp-action secondary" onClick={() => void saveHRMSDocumentPdf("reports", { selector: ".erp-report-print-area", fileName: "alerts.pdf" })}>حفظ PDF</button>
      <button type="button" className="erp-action secondary" onClick={() => void saveHRMSDocumentPdf("reports", { selector: ".erp-report-print-area" })}>طباعة التنبيهات</button>
    </div>
    <div className="erp-report-print-area">
    <h2>مركز التنبيهات</h2>
    <div className="erp-summary-grid">
      {filters.slice(1).map((category) => <article className="erp-summary" key={category}>
        <small>{category}</small><strong>{countFor(category)}</strong>
      </article>)}
    </div>
    <div className="erp-table-wrap"><table className="erp-table">
      <thead><tr><th>النوع</th><th>التنبيه</th><th>التفاصيل</th><th>تاريخ الاستحقاق</th><th>القيمة</th></tr></thead>
      <tbody>
        {visibleAlerts.map((alert) => <tr key={alert.id}>
          <td>{alert.category}</td>
          <td><strong>{alert.title}</strong>{alert.expired && <small style={{ display: "block" }}>منتهي</small>}</td>
          <td>{alert.detail}</td>
          <td>{dateLabel(alert.date)}</td>
          <td>{alert.amount === undefined ? "—" : money(alert.amount)}</td>
        </tr>)}
        {!visibleAlerts.length && <tr><td className="erp-empty" colSpan={5}>لا توجد تنبيهات ضمن هذا التصنيف حاليًا.</td></tr>}
      </tbody>
    </table></div>
    <p className="erp-muted">تنبيه الصلاحية يعتمد على حقل مخصص يحتوي على تاريخ انتهاء أو صلاحية. التنبيهات تُحسب من البيانات الحالية ولا تنشئ قيودًا أو تغيّر الأرصدة.</p>
    </div>
  </section>;
}
