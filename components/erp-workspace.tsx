"use client";

import SystemAdminScreen from "@/components/system-admin-screen";
import { getUserFacingError } from "@/lib/user-facing-error";
import { getPrintProfile, printDocument, saveDocumentPdf, setPrintAuthToken } from "@/lib/desktop-print";
import { parseScaleBarcode } from "@/lib/barcode";
import DigitalCommerceScreen from "@/components/digital-commerce-screen";
import CommerceOperationsScreen from "@/components/clothing-commerce-screen";
import ManagementWorkspaces from "@/components/management-workspaces-screen";
import ApprovalsScreen from "@/components/approvals-screen";
import SystemSettingsScreen from "@/components/system-settings-screen";
import HrmsScreen from "@/components/hrms-screen";
import BusinessSystemsScreen from "@/components/business-systems-screen";
import LocalUsersScreen from "@/components/local-users-screen";
import DataImportScreen from "@/components/data-import-screen";
import LocalBackupScreen from "@/components/local-backup-screen";
import OperationsCenterScreen, { type AuditLogEntry } from "@/components/operations-center-screen";
import NotesScreen from "@/components/notes-screen";
import InvoiceManagementScreen from "@/components/invoice-management-screen";
import CommissionManagementScreen from "@/components/commission-management-screen";
import { PartnerManagementScreen, CustomerDebtWhatsAppScreen } from "@/components/partner-management-screen";
import CustomFieldsEditor from "@/components/custom-fields-editor";
import { getBusinessDomainSourceKey } from "@/lib/business-domain";
import type { CustomFieldDefinition } from "@/lib/custom-fields";
import type { AuthSession } from "@/lib/local-db";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type ButtonHTMLAttributes, Fragment, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import {
  formatMoney as formatMoneyBase, getAvailableReturnQuantity, getItemStock,
  getBranchProductList, getBranchPartnerList, isItemAvailableInBranch, isPartyAvailableInBranch, getPartyBranchBalance,
  type ShopSnapshot, type ShopItem, type Branch, type InvoiceLine, type InvoiceDoc, type SalesQuote, type PurchaseOrder, type PartyAttachment
} from "@/lib/shop-data";

type Props = {
  page: string;
  pageLabel?: string;
  snapshot: ShopSnapshot;
  selectedBranchId?: string;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
  userRole?: string;
  username?: string;
  authSession?: AuthSession;
  onAuthSessionUpdate?: (session: AuthSession) => void;
  onNavigate?: (page: string) => void;
  allowedSystemKeys?: string[];
  allowedPages?: string[];
  textOverrides?: Record<string, string>;
  onLoadAudit?: () => Promise<AuditLogEntry[]>;
};

const PageTextOverridesContext = createContext<Record<string, string>>({});
const usePageText = (value: string) => useContext(PageTextOverridesContext)[value] || value;

const ACCOUNTS = ["الخزينة", "البنك", "المحفظة"];
const BUSINESS_SYSTEM_PAGES = ["نظام الكاشير", "نظام إدارة العيادات", "نظام إدارة المدرسين", "نظام إدارة السوبر ماركت", "نظام إدارة المزارع", "نظام إدارة المصانع", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة", "نظام إدارة المطاعم", "إدارة التجارة والتشغيل"];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};
function configuredInvoiceCode(snapshot: ShopSnapshot, kind: "sale" | "purchase" | "return", date: string, branchId?: string) {
  const preferences = snapshot.systemSettings.preferences || {};
  const raw = preferences.coding;
  const coding = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const prefix = String(coding.prefix || "INV").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 16) || "INV";
  const length = Math.min(10, Math.max(1, Math.trunc(Number(coding.length) || 6)));
  const separator = ["-", "/", "_"].includes(String(coding.separator || "-")) ? String(coding.separator || "-") : "-";
  const branch = snapshot.branches.find((entry) => entry.id === branchId) ||
    snapshot.branches.find((entry) => entry.primary && !entry.off) ||
    snapshot.branches.find((entry) => !entry.off);
  const resolvedBranchId = String(branch?.id || "");
  const branchCode = String(branch?.key || "1").trim() || "1";
  const branchSequences = coding.branchSequences && typeof coding.branchSequences === "object" && !Array.isArray(coding.branchSequences)
    ? coding.branchSequences as Record<string, unknown>
    : {};
  const configuredSequence = Math.max(1, Math.trunc(Number(branchSequences[resolvedBranchId] ?? coding.sequence) || 1));
  const fixedValues = Array.isArray(coding.fixedValues)
    ? coding.fixedValues.map((value) => String(value || "").trim()).filter(Boolean).slice(0, 5)
    : [];
  const year = /^\d{4}-/.test(date) ? date.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
  const kindSuffix = kind === "return" ? "RET" : kind === "purchase" ? "PUR" : "";
  const codeParts = [prefix + (kindSuffix ? separator + kindSuffix : ""), year, branchCode, ...fixedValues];
  const codePrefix = codeParts.join(separator) + separator;
  const usedCodes = [
    ...snapshot.docs.filter((doc) => !resolvedBranchId || doc.branchId === resolvedBranchId).map((doc) => doc.code),
    ...(snapshot.invoiceDrafts || []).filter((draft) => !resolvedBranchId || draft.branchId === resolvedBranchId).map((draft) => draft.code)
  ];
  const usedSequences = usedCodes
    .filter((code) => String(code || "").startsWith(codePrefix))
    .map((code) => Number(String(code).slice(codePrefix.length)))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  const sequence = Math.max(configuredSequence, ...usedSequences.map((value) => value + 1));
  return codePrefix + String(sequence).padStart(length, "0");
}

function feedback(text: string, tone: "success" | "error" = "success") {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ree:feedback", { detail: text ? { text, tone } : null }));
  }
}
function ErpFeedback() {
  const [value, setValue] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  useEffect(() => {
    const onMessage = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setValue(detail || null);
    };
    window.addEventListener("ree:feedback", onMessage);
    return () => window.removeEventListener("ree:feedback", onMessage);
  }, []);
  useEffect(() => {
    if (!value) return;
    const timeout = window.setTimeout(() => setValue(null), 10_000);
    return () => window.clearTimeout(timeout);
  }, [value]);
  if (!value || typeof document === "undefined") return null;
  return createPortal(
    <div className={"erp-message erp-message-global " + (value.tone === "error" ? "error" : "")}
      role={value.tone === "error" ? "alert" : "status"}
      aria-live={value.tone === "error" ? "assertive" : "polite"}
      style={{ position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 20000, width: "min(92vw, 680px)", boxSizing: "border-box", padding: "13px 16px", borderRadius: 12, boxShadow: "0 14px 40px rgba(0,0,0,.28)", fontSize: 13, lineHeight: 1.7 }}>
      {value.text}<button type="button" onClick={() => setValue(null)} aria-label="إغلاق" className="erp-message-close">×</button>
    </div>,
    document.body
  );
}
const sum = (values: number[]) => values.reduce((a, b) => a + (Number(b) || 0), 0);

function categoriesFor(snapshot: ShopSnapshot): string[] {
  return Array.from(new Set([
    ...(Array.isArray(snapshot.categories) ? snapshot.categories : []),
    ...snapshot.items.map((item) => String(item.cat || "").trim())
  ].map((category) => String(category).trim()).filter(Boolean)));
}
function categoryDisplay(snapshot: ShopSnapshot, name: string): string {
  const parent = snapshot.categoryParents?.[name];
  return parent ? parent + " / " + name : name;
}

function Panel({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  const translatedTitle = usePageText(title || "");
  const translatedHint = usePageText(hint || "");
  return <section className="erp-panel">
    {(title || hint) && <header className="erp-panel-heading">{title && <h2>{translatedTitle}</h2>}{hint && <small>{translatedHint}</small>}</header>}
    {children}
  </section>;
}
const FINANCE_WORKSPACE_LINKS: Array<[string, string]> = [
  ["المالية والمحاسبة", "المعاملات"],
  ["الخزينة", "الخزينة"],
  ["البنوك", "البنوك"],
  ["المحافظ", "المحافظ"],
  ["المصروفات والإيرادات", "المصروفات والإيرادات"],
  ["السداد", "سداد الموردين"],
  ["إضافة عملية دفع عميل", "سندات العملاء"],
  ["الحسابات", "شجرة الحسابات"],
  ["كشف حساب تفصيلي", "كشف حساب تفصيلي"],
  ["الرصيد الافتتاحي", "الأرصدة الافتتاحية"],
  ["الشيكات", "الشيكات"],
  ["تقارير البنوك", "تقارير البنوك"],
  ["المطابقة البنكية", "المطابقة البنكية"],
  ["التحويلات المالية", "التحويلات"],
  ["الشركاء", "الشركاء"],
  ["الورديات", "الورديات"]
];

function FinanceWorkspaceFrame({ title, activePage, onNavigate, allowedPages, children }: {
  title: string;
  activePage: string;
  onNavigate?: (page: string) => void;
  allowedPages?: string[];
  children: ReactNode;
}) {
  const links = FINANCE_WORKSPACE_LINKS.filter(([target]) =>
    !allowedPages?.length || allowedPages.includes(target) || target === activePage
  );
  return <section className="rrr-finance-workspace" aria-label="مساحة العمل المالية">
    <header className="rrr-finance-workspace-header">
      <div>
        <span>الإدارة المالية والمحاسبية</span>
        <h2>{title}</h2>
        <p>واجهة موحدة للمعاملات والخزائن والحسابات والتقارير المالية.</p>
      </div>
      <div className="rrr-finance-workspace-mark" aria-hidden="true">ج.م</div>
    </header>
    <nav className="rrr-finance-workspace-nav" aria-label="صفحات المالية">
      {links.map(([target, label]) => <button
        key={target}
        type="button"
        className={activePage === target ? "active" : ""}
        aria-current={activePage === target ? "page" : undefined}
        onClick={() => onNavigate?.(target)}
        disabled={!onNavigate}
      >{label}</button>)}
    </nav>
    <div className="rrr-finance-workspace-content">{children}</div>
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const translatedLabel = usePageText(label);
  return <label className="erp-field"><span>{translatedLabel}</span>{children}</label>;
}
function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}
function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} />;
}
function DataTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  const textOverrides = useContext(PageTextOverridesContext);
  return <div className="erp-table-wrap"><table className="erp-table"><thead><tr>{headers.map((header) => <th key={header}>{textOverrides[header] || header}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
function Empty({ children = "لا توجد بيانات مسجلة." }: { children?: ReactNode }) {
  return <tr><td className="erp-empty" colSpan={12}>{children}</td></tr>;
}
function Action({ children, kind = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "danger" }) {
  return <button {...props} className={"erp-action " + kind + (props.className ? " " + props.className : "")}>{children}</button>;
}
function SummaryCards({ items }: { items: Array<[string, string | number]> }) {
  const textOverrides = useContext(PageTextOverridesContext);
  return <div className="erp-summary-grid">{items.map(([label, value]) => <article className="erp-summary" key={label}><small>{textOverrides[label] || label}</small><b>{value}</b></article>)}</div>;
}
function dateText(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ar-EG");
}


type QueryReportDefinition = { id: string; title: string; description: string };
type QueryCategoryDefinition = { id: string; title: string; description: string; icon: string; reports: QueryReportDefinition[] };
type QueryDataRow = { id: string; group: string; cells: string[]; amount: number };
type QueryReportData = { headers: string[]; rows: QueryDataRow[]; explanation: string; totalLabel: string };
type QueryLine = { doc: ShopSnapshot["docs"][number]; line: ShopSnapshot["docs"][number]["cart"][number]; index: number };

const QUERY_CATEGORIES: QueryCategoryDefinition[] = [
  { id: "sales", title: "تقارير المبيعات", description: "إجمالي المبيعات والفواتير والعملاء والمنتجات", icon: "↗", reports: [
    { id: "sales_gross", title: "إجمالي المبيعات قبل الخصم", description: "إجمالي البنود قبل خصم الفاتورة" },
    { id: "sales_net", title: "صافي المبيعات", description: "المبيعات بعد الخصومات ومرتجعات البيع" },
    { id: "sales_avg_inv", title: "متوسط الفاتورة", description: "متوسط قيمة فاتورة البيع" },
    { id: "sales_daily", title: "المبيعات اليومية", description: "توزيع المبيعات حسب التاريخ" },
    { id: "sales_monthly", title: "المبيعات الشهرية", description: "مقارنة المبيعات حسب الشهر" },
    { id: "sales_invoices", title: "تفصيلي فواتير المبيعات", description: "كل فاتورة بيع ومعلومات الدفع والفرع" },
    { id: "sales_items_detail", title: "تفصيلي بنود البيع", description: "كل بند بيع بسعره وتكلفته وكميته" },
    { id: "sales_by_customer", title: "مبيعات العملاء", description: "إجماليات البيع مجمعة على العميل" },
    { id: "sales_by_item", title: "مبيعات المنتجات", description: "الكميات والقيم المحققة لكل منتج" },
    { id: "sales_by_branch", title: "مبيعات الفروع", description: "توزيع المبيعات على الفروع" },
    { id: "sales_by_payment", title: "مبيعات حسب طريقة الدفع", description: "الخزينة والبنك والمحفظة والآجل" },
    { id: "sales_credit_cash", title: "مبيعات آجلة ونقدية", description: "مقارنة المبيعات الآجلة والنقدية" },
    { id: "sales_by_hour", title: "مبيعات حسب الساعة", description: "توزيع فواتير البيع على ساعات اليوم" },
    { id: "sales_by_category", title: "مبيعات الأقسام", description: "توزيع قيمة البيع حسب قسم المنتج" },
    { id: "sales_by_seller", title: "مبيعات البائعين", description: "المبيعات والمرتجعات والعمولة لكل بائع" }
  ]},
  { id: "sales_ret", title: "مرتجعات المبيعات", description: "المرتجعات وأسبابها وصافي المبيعات بعدها", icon: "↶", reports: [
    { id: "sret_total", title: "إجمالي المرتجعات", description: "مرتجعات البيع خلال الفترة" },
    { id: "sret_net_sales", title: "صافي المبيعات بعد المرتجعات", description: "المبيعات مطروحًا منها المرتجعات" },
    { id: "sret_detail", title: "تفصيلي مرتجعات المبيعات", description: "فواتير المرتجع وأسباب الإرجاع" },
    { id: "sret_by_customer", title: "المرتجعات حسب العميل", description: "توزيع المرتجعات على العملاء" },
    { id: "sret_by_item", title: "المرتجعات حسب المنتج", description: "المنتجات الأعلى في كمية وقيمة المرتجع" },
    { id: "sret_by_reason", title: "المرتجعات حسب السبب", description: "توزيع المرتجعات على أسبابها" }
  ]},
  { id: "purchases", title: "تقارير المشتريات", description: "فواتير الشراء والموردون والتكلفة", icon: "▣", reports: [
    { id: "purch_total", title: "إجمالي المشتريات", description: "إجماليات الشراء خلال الفترة" },
    { id: "purch_detail", title: "تفصيلي فواتير الشراء", description: "كل فواتير الشراء بتفاصيلها" },
    { id: "purch_detailed_items", title: "تفصيلي بنود الشراء", description: "بنود الشراء سطرًا سطرًا" },
    { id: "purch_by_supplier", title: "مشتريات الموردين", description: "الشراء مجمعًا على المورد" },
    { id: "purch_by_item", title: "مشتريات المنتجات", description: "الشراء مجمعًا على المنتج" },
    { id: "purch_by_branch", title: "مشتريات الفروع", description: "توزيع الشراء على الفروع" },
    { id: "purch_daily", title: "المشتريات اليومية", description: "توزيع الشراء حسب التاريخ" },
    { id: "purch_monthly", title: "المشتريات الشهرية", description: "مقارنة المشتريات حسب الشهر" },
    { id: "purch_last_price", title: "آخر سعر شراء", description: "آخر سعر شراء مسجل لكل منتج" }
  ]},
  { id: "purchases_ret", title: "مرتجعات المشتريات", description: "مرتجعات الشراء وصافي المشتريات", icon: "↩", reports: [
    { id: "pret_total", title: "إجمالي مرتجعات الشراء", description: "مرتجعات الشراء خلال الفترة" },
    { id: "pret_net_purch", title: "صافي المشتريات", description: "الشراء مطروحًا منه المرتجعات" },
    { id: "pret_detail", title: "تفصيلي مرتجعات الشراء", description: "مستندات المرتجع والأسباب" },
    { id: "pret_by_supplier", title: "مرتجعات حسب المورد", description: "قيمة المرتجع لكل مورد" },
    { id: "pret_by_item", title: "مرتجعات حسب المنتج", description: "قيمة وكمية المرتجع لكل منتج" },
    { id: "pret_reasons", title: "أسباب المرتجعات", description: "توزيع مرتجعات الشراء على الأسباب" }
  ]},
  { id: "inventory", title: "تقارير المخزون", description: "الأرصدة والحركة والتقييم والراكد", icon: "▤", reports: [
    { id: "inv_balances", title: "أرصدة المنتجات", description: "الرصيد الحالي لكل منتج وفرع" },
    { id: "inv_valuation", title: "تقييم المخزون", description: "قيمة المخزون الحالية بالتكلفة" },
    { id: "inv_item_movement", title: "حركة منتج", description: "كل حركات منتج محدد" },
    { id: "inv_period_movement", title: "حركة المخزون حسب الفترة", description: "الوارد والمنصرف خلال الفترة" },
    { id: "inv_item_card", title: "كارت منتج", description: "الكارت الكامل للمنتج ورصيده" },
    { id: "inv_stagnant", title: "المنتجات الراكدة", description: "منتجات بلا بيع خلال الفترة" },
    { id: "inv_low_stock", title: "منخفضة الرصيد", description: "منتجات تحت الحد الأدنى" },
    { id: "inv_out_of_stock", title: "منتهية الرصيد", description: "منتجات رصيدها صفر" },
    { id: "inv_no_price", title: "منتجات بدون سعر", description: "منتجات بلا سعر بيع مسجل" },
    { id: "inv_no_cost", title: "منتجات بدون تكلفة", description: "منتجات بلا تكلفة مسجلة" },
    { id: "inv_by_category", title: "المخزون حسب القسم", description: "عدد المنتجات وقيمة كل قسم" }
  ]},
  { id: "transfers", title: "التحويلات بين الفروع", description: "حركة النقل المخزني بين الفروع", icon: "⇄", reports: [
    { id: "trf_detailed", title: "تفصيلي التحويلات", description: "حركات التحويل المسجلة" },
    { id: "trf_by_item", title: "التحويلات حسب المنتج", description: "المنتجات الأكثر نقلًا" },
    { id: "trf_by_branch", title: "التحويلات حسب الفرع", description: "حركة التحويل لكل فرع" }
  ]},
  { id: "adjustments", title: "التسويات الجردية", description: "الجرد والعجز والزيادة وأثرها", icon: "✓", reports: [
    { id: "adj_detailed", title: "تفصيلي التسويات", description: "حركات أول المدة والجرد والتسوية" },
    { id: "adj_surplus", title: "زيادات جردية", description: "حركات زيادة الكميات" },
    { id: "adj_deficit", title: "عجز جردي", description: "حركات نقص الكميات" },
    { id: "adj_by_branch", title: "التسويات حسب الفرع", description: "التسويات المجمعة حسب الفرع" },
    { id: "adj_by_item", title: "التسويات حسب المنتج", description: "التسويات المجمعة حسب المنتج" },
    { id: "adj_waste", title: "التوالف والهالك", description: "قيمة وكميات المنتجات التالفة" }
  ]},
  { id: "customers", title: "تقارير العملاء", description: "كشوف حسابات العملاء وأعمار الديون والتحليل", icon: "♙", reports: [
    { id: "cust_balances", title: "أرصدة العملاء", description: "الرصيد الحالي لكل عميل" },
    { id: "cust_statement", title: "كشف حساب عميل", description: "حركة الرصيد التفصيلية" },
    { id: "cust_analysis", title: "تحليل العملاء", description: "عدد الفواتير والصافي وآخر تعامل" },
    { id: "cust_aging", title: "أعمار ديون العملاء", description: "توزيع المديونية حسب عمرها" },
    { id: "cust_sales", title: "مبيعات العملاء", description: "مبيعات ومتوسط فاتورة كل عميل" }
  ]},
  { id: "suppliers", title: "تقارير الموردين", description: "أرصدة وكشوف ومدفوعات الموردين", icon: "♧", reports: [
    { id: "suppliers_analysis", title: "تحليل الموردين", description: "الموردون النشطون والجدد والمتوقفون والرصيد الحالي" },
    { id: "supp_balances", title: "أرصدة الموردين", description: "أرصدة الموردين من كشف الحساب" },
    { id: "supp_statement", title: "كشف حساب مورد", description: "الحركات التفصيلية للمورد" },
    { id: "supp_aging", title: "أعمار ديون الموردين", description: "توزيع المستحقات حسب عمر الفاتورة" },
    { id: "supp_purchases", title: "مشتريات الموردين", description: "حجم التعامل مع كل مورد" },
    { id: "supp_payments", title: "مدفوعات الموردين", description: "السندات والمدفوعات للموردين" },
    { id: "supp_returns", title: "مرتجعات الموردين", description: "قيمة المرتجعات لكل مورد" }
  ]},
  { id: "treasury", title: "الخزنة والبنوك", description: "حركة النقدية والحسابات والشيكات والمطابقة", icon: "▥", reports: [
    { id: "cash_balances", title: "أرصدة الحسابات", description: "الخزينة والبنك والمحفظة" },
    { id: "cash_movements", title: "حركة الحسابات", description: "الوارد والمنصرف لكل حساب" },
    { id: "cash_vouchers", title: "سندات القبض والصرف", description: "السندات المسجلة والأطراف" },
    { id: "cash_checks", title: "الشيكات", description: "الشيكات وحالتها ومواعيدها" },
    { id: "cash_matches", title: "المطابقة البنكية", description: "الفروق بين كشف البنك والدفاتر" }
  ]},
  { id: "expenses", title: "المصروفات والإيرادات", description: "تحليل بنود المصروفات والإيرادات", icon: "◉", reports: [
    { id: "expenses_detail", title: "تفاصيل المصروفات والإيرادات", description: "كل حركة ببندها وحسابها" },
    { id: "expenses_by_category", title: "المصروفات حسب البند", description: "إجمالي كل بند مصروف" },
    { id: "income_by_category", title: "الإيرادات حسب البند", description: "إجمالي الإيرادات حسب القسم" }
  ]},
  { id: "profit", title: "الأرباح والتكلفة", description: "الربحية والهوامش وتحليل التكلفة", icon: "⌁", reports: [
    { id: "invoices_profit", title: "ربح الفواتير", description: "ربح كل فاتورة بيع بعد تكلفة المنتجات" },
    { id: "items_profit", title: "ربح المنتجات", description: "صافي مساهمة كل منتج في الربح" },
    { id: "customers_profit", title: "ربح العملاء", description: "ربحية التعامل مع كل عميل" },
    { id: "branches_profit", title: "ربح الفروع", description: "مقارنة الربح التقديري حسب الفرع" },
    { id: "losing_items", title: "المنتجات الخاسرة", description: "منتجات تباع بأقل من تكلفتها" },
    { id: "cost_analysis", title: "تحليل التكلفة", description: "قيمة البيع والتكلفة وهامش الربح" }
  ]},
  { id: "cost_centers", title: "تقارير مراكز التكلفة", description: "تحليل المصروفات والإيرادات والحركة والأرصدة حسب مراكز التكلفة", icon: "⌖", reports: [
    { id: "cost_center_activity", title: "حركة مراكز التكلفة", description: "تفاصيل القيود المرحلة ونسب التحميل لكل مركز" },
    { id: "cost_center_profitability", title: "إيرادات ومصروفات مراكز التكلفة", description: "تحليل نصيب كل مركز من الإيرادات والمصروفات وصافي النتيجة" },
    { id: "cost_center_balances", title: "أرصدة مراكز التكلفة", description: "أرصدة حسابات الأصول والالتزامات وحقوق الملكية حتى تاريخ محدد" }
  ]},
  { id: "items", title: "تقارير المنتجات", description: "قوائم المنتجات والأقسام والبيانات الناقصة", icon: "◇", reports: [
    { id: "items_catalog", title: "قائمة المنتجات", description: "البيانات الأساسية والأسعار والأرصدة" },
    { id: "items_by_cat", title: "حسب القسم", description: "المنتجات مجمعة على القسم" },
    { id: "items_no_price", title: "منتجات بدون سعر", description: "منتجات بلا سعر بيع" },
    { id: "items_no_cost", title: "منتجات بدون تكلفة", description: "منتجات بلا تكلفة مسجلة" }
  ]},
  { id: "branches", title: "الفروع والمخازن", description: "مقارنة أداء الفروع وأرصدة المخازن", icon: "⌂", reports: [
    { id: "branches_compare", title: "مقارنة مبيعات الفروع", description: "مبيعات ومشتريات ومرتجعات كل فرع" },
    { id: "branches_stock_compare", title: "مقارنة مخزون الفروع", description: "مقارنة أرصدة المنتجات بين الفروع" }
  ]},
  { id: "users", title: "المستخدمون والصلاحيات", description: "دليل المستخدمين وأداء البائعين", icon: "♧", reports: [
    { id: "users_directory", title: "دليل المستخدمين", description: "الأدوار والفروع والحالة" },
    { id: "users_permissions", title: "مصفوفة الأدوار", description: "الأدوار المسجلة بالمستخدمين" },
    { id: "sellers_performance", title: "أداء البائعين", description: "المبيعات والمرتجعات والعمولات" }
  ]},
  { id: "tax", title: "تقارير الضرائب", description: "ضريبة المبيعات والمشتريات والمصروفات", icon: "٪", reports: [
    { id: "tax_detail", title: "تفصيلي الضرائب", description: "الضريبة لكل فاتورة ومصروف" },
    { id: "tax_summary", title: "ملخص الضرائب", description: "إجمالي الضريبة حسب نوع الحركة" }
  ]},
  { id: "serials", title: "تقارير السيريالات والضمان", description: "الأرقام التسلسلية والأجهزة والضمان", icon: "№", reports: [
    { id: "serials_detail", title: "سجل الأرقام التسلسلية", description: "الأجهزة وأرقامها وربطها بالأصناف والعملاء" }
  ]},
  { id: "expiry", title: "تقارير الصلاحية والتشغيلات", description: "تواريخ انتهاء التشغيلات والكميات", icon: "◷", reports: [
    { id: "expiry_batches", title: "الصلاحية والدفعات", description: "المنتهي والقريب من الانتهاء والمتبقي" }
  ]},
  { id: "installments", title: "تقارير الأقساط", description: "الأقساط المستحقة والمتأخرة والتحصيل", icon: "▦", reports: [
    { id: "installments_due", title: "متابعة الأقساط", description: "المستحق والمتأخر والمدفوع والمتبقي" }
  ]},
  { id: "maintenance", title: "تقارير الصيانة", description: "طلبات الصيانة وحالات الأجهزة", icon: "⚙", reports: [
    { id: "maintenance_tickets", title: "سجل تذاكر الصيانة", description: "الأجهزة والأعطال وحالة الإصلاح" }
  ]},
  { id: "shifts", title: "تقارير الورديات", description: "فتح وإغلاق الورديات وفروق النقدية", icon: "◫", reports: [
    { id: "shift_closing", title: "تقرير إغلاق الوردية", description: "الرصيد المتوقع والفعلي والعجز والزيادة" }
  ]}
];

const CODE39: Record<string, string> = {
  "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000",
  "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101",
  "8": "100100100", "9": "001100100", "*": "010010100"
};
const EAN_L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
const EAN_G = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
const EAN_PARITY = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
function BarcodePattern({ value }: { value: string }) {
  const digits = value.replace(/[^0-9]/g, "");
  let pattern = "";
  if (/^\d{13}$/.test(digits)) {
    const parity = EAN_PARITY[Number(digits[0])];
    pattern = "101";
    for (let index = 0; index < 6; index++) {
      const digit = Number(digits[index + 1]);
      pattern += parity[index] === "L" ? EAN_L[digit] : EAN_G[digit];
    }
    pattern += "01010";
    for (let index = 7; index < 13; index++) {
      const left = EAN_L[Number(digits[index])];
      pattern += [...left].map(bit => bit === "1" ? "0" : "1").join("");
    }
    pattern += "101";
  } else {
    const sequence = "*" + digits + "*";
    pattern = [...sequence].map(char => CODE39[char] || CODE39["0"]).join("0");
  }
  const bars: Array<{ x: number; width: number }> = [];
  [...pattern].forEach((bit, index) => { if (bit === "1") bars.push({ x: index, width: 1 }); });
  const totalWidth = pattern.length;
  return <div className="erp-barcode-lines" role="img" aria-label={"باركود " + (/^\d{13}$/.test(digits) ? "EAN-13 " : "Code 39 ") + value}>
    <svg width="100%" height="34" viewBox={"0 0 " + totalWidth + " 40"} preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="0" y="0" width={totalWidth} height="40" fill="#fff" />
      {bars.map((bar, index) => <rect key={index} x={bar.x} y="0" width={bar.width} height="40" fill="#101010" />)}
    </svg>
  </div>;
}

export default function ErpWorkspace({ page, pageLabel, snapshot, selectedBranchId = "", onCommit, userRole, username, authSession, onAuthSessionUpdate, onNavigate, allowedSystemKeys, allowedPages, textOverrides = {}, onLoadAudit }: Props) {
  const fallbackPageLabel = usePageText(page);
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const activeItems = snapshot.items.filter((item) => !item.off);
  const printAuthToken = authSession?.localUser
    ? (authSession.remoteStaff ? authSession.token : authSession.deviceOwner ? authSession.deviceToken || "" : "")
    : authSession?.token || authSession?.deviceToken || "";
  useEffect(() => {
    setPrintAuthToken(printAuthToken);
    if (!printAuthToken || typeof window === "undefined" || (window as Window & { rrrDesktop?: unknown }).rrrDesktop) return () => setPrintAuthToken("");
    void import("@/lib/qz-web-print").then((module) => module.resumeWebPrintQueue()).catch(() => undefined);
    return () => setPrintAuthToken("");
  }, [printAuthToken]);
  const currentRoleName = String(userRole || authSession?.user.role || "").trim();
  const currentRoleLower = currentRoleName.toLowerCase();
  const canViewPurchaseCost = ["owner","admin","مدير النظام","المالك"].includes(currentRoleLower) ||
    Boolean(snapshot.systemSettings.roles.find((entry) => entry.name === currentRoleName)?.permissions?.["المخزون"]?.viewPurchaseCost);
  const isPrivilegedRole = ["owner","admin","مدير النظام","المالك"].includes(currentRoleLower);
  const currentRolePermissions = snapshot.systemSettings.roles.find((entry) => entry.name === currentRoleName)?.permissions || {};
  // POS access and shift-session access are configured separately in some legacy roles.
  // Merge both permission records so an empty/partial session record cannot mask POS grants.
  const posSessionPermissions = [currentRolePermissions["جلسات نقاط البيع"], currentRolePermissions["نقاط البيع"]].filter(Boolean);
  const canViewPosSessions = isPrivilegedRole || posSessionPermissions.some(permission => permission?.view === true);
  const canAddPosSessions = isPrivilegedRole || posSessionPermissions.some(permission => permission?.add === true);
  const canEditPosSessions = isPrivilegedRole || posSessionPermissions.some(permission => permission?.edit === true);
  const activeParties = snapshot.parties.filter((party) => !party.off);
  const activeSellers = [
    ...snapshot.sellers.filter((seller) => !seller.off).map(seller => ({ id: seller.id, n: seller.n, branchId: seller.branchId, rate: seller.rate, off: seller.off })),
    ...snapshot.hrms.employees.filter(employee => employee.isSeller === true && employee.status !== "موقوف" && !snapshot.sellers.some(seller => seller.employeeId === employee.id)).map(employee => ({ id: employee.id, n: String(employee.name || employee.code || "موظف"), branchId: employee.branchId || "", rate: Number(employee.commissionRate || 0), off: false }))
  ];
  const preferences = snapshot.systemSettings.preferences || {};
  const baseCurrencyCode = String(preferences.baseCurrency || "EGP");
  const formatMoney = (value: number) => formatMoneyBase(value, baseCurrencyCode);
  const salesSettings = preferences.sales && typeof preferences.sales === "object" ? preferences.sales as Record<string, unknown> : {};
  const purchasesSettings = preferences.purchases && typeof preferences.purchases === "object" ? preferences.purchases as Record<string, unknown> : {};
  const posSettings = preferences.pos && typeof preferences.pos === "object" ? preferences.pos as Record<string, unknown> : {};
  const canEditSalePrice = salesSettings.allowEditPrice !== false;
  const canEditPurchasePrice = purchasesSettings.allowEditPrice !== false;
  const canApplyPurchaseInvoiceDiscount = purchasesSettings.invoiceDiscount !== false;
  const canApplyPurchaseItemDiscount = purchasesSettings.itemDiscount !== false;
  const canEditInvoiceNo = salesSettings.allowEditInvoiceNo === true;
  const canEditSalesAccount = salesSettings.allowEditSalesAccount === true;
  const enableAccountingDiscount = salesSettings.accountingDiscount === true;
  const allowCreateProductInInvoice = salesSettings.allowCreateProductInInvoice === true;
  const canEditSalesItemDiscount = salesSettings.itemDiscount === true;
  const canApplyInvoiceDiscount = salesSettings.invoiceDiscount !== false;
  const enableSalesResponsible = salesSettings.enableSalesResponsible === true;
  const showCustomerPurchaseNumbers = salesSettings.showCustomerPurchaseNumbers === true;
  const allowBelowCostSale = salesSettings.allowBelowCostSale === true;
  const enableMinimumSalePrice = salesSettings.enableMinimumSalePrice === true;
  const enableSettlement = salesSettings.enableSettlement === true;
  const accountingSettings = preferences.accounting && typeof preferences.accounting === "object" ? preferences.accounting as Record<string, unknown> : {};
  const enableCostCenters = accountingSettings.enableCostCenters === true;
  const clientsSettings = preferences.clients && typeof preferences.clients === "object" ? preferences.clients as Record<string, unknown> : {};
  const allowEditCustomerAccount = clientsSettings.allowEditAccount === true;
  const enableResponsibleEmployee = clientsSettings.enableResponsibleEmployee === true;
  const configuredPaymentMethods = Array.isArray(preferences.paymentMethods)
    ? preferences.paymentMethods as Array<{ id: string; name: string; accountType: string; treasuryId: string }>
    : [];
  const resolvePaymentAccount = (method?: { accountType?: string; treasuryId?: string }) => {
    const treasury = snapshot.treasuries.find((entry) => entry.id === method?.treasuryId && entry.active);
    if (treasury?.type === "bank") return 1;
    if (treasury?.type === "cash") return 0;
    const accountType = String(method?.accountType || "");
    return /(محفظة|wallet)/i.test(accountType) ? 2 : /(بنك|bank)/i.test(accountType) ? 1 : 0;
  };
  const defaultPaymentName = String(posSettings.defaultPaymentMethod || "نقدي");
  const defaultPaymentMethod = configuredPaymentMethods.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName);
  const defaultPaymentAccount = defaultPaymentMethod ? resolvePaymentAccount(defaultPaymentMethod) :
    /محفظة/.test(defaultPaymentName) ? 2 : /(تحويل|بنك|فيزا|بطاقة)/.test(defaultPaymentName) ? 1 : 0;
  const paymentMethodsForUI = configuredPaymentMethods.length ? configuredPaymentMethods : [
    { id: "cash", name: "نقدي", accountType: "الخزائن النقدية", treasuryId: "" },
    { id: "bank", name: "تحويل / بطاقة", accountType: "الحسابات البنكية", treasuryId: "" },
    { id: "wallet", name: "محفظة", accountType: "محافظ إلكترونية", treasuryId: "" }
  ];
  const allowedPosPaymentIds = Array.isArray(posSettings.allowedPaymentMethods) ? posSettings.allowedPaymentMethods.map(String) : [];
  const filteredPosPaymentMethods = allowedPosPaymentIds.length ? paymentMethodsForUI.filter((method) => allowedPosPaymentIds.includes(method.id)) : paymentMethodsForUI;
  const posPaymentMethodsForUI = filteredPosPaymentMethods.length ? filteredPosPaymentMethods : paymentMethodsForUI;
  const defaultPosPaymentMethod = posPaymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName) || posPaymentMethodsForUI[0];

  const customPartyFields = Array.isArray(preferences.customFields)
    ? preferences.customFields as CustomFieldDefinition[]
    : [];
  const run = async (type: string, payload: Record<string, unknown>): Promise<boolean> => {
    feedback("");
    try {
      await onCommit(type, payload);
      feedback("تم حفظ العملية محليًا وإضافتها إلى قائمة المزامنة.");
      return true;
    } catch (error) {
      feedback(getUserFacingError(error, "تعذر حفظ العملية."), "error");
      return false;
    }
  };
  const customerDue = sum(snapshot.parties.filter((p) => p.c === 1 && !p.off).map((p) => Math.max(p.bal, 0)));
  const supplierDue = sum(snapshot.parties.filter((p) => p.c === 0 && !p.off).map((p) => Math.max(p.bal, 0)));

  function messageBox() { return <ErpFeedback />; }

  function ItemsScreen() {
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [search, setSearch] = useState("");
    const deferredSearch = useDeferredValue(search);
    const [newCategoryName, setNewCategoryName] = useState("");
    const [newCategoryParent, setNewCategoryParent] = useState("");
    const [showCategoryCreator, setShowCategoryCreator] = useState(false);
    const categories = useMemo(() => categoriesFor(snapshot), [snapshot.categories, snapshot.items]);
    const productTaxRates = (Array.isArray(snapshot.systemSettings.preferences?.taxRates)
      ? snapshot.systemSettings.preferences?.taxRates
      : []) as Array<{ id: string; name: string; rate: number; included?: boolean }>;
    const nextProductCode = (items: ShopItem[] = snapshot.items) => {
      const used = items.map((item) => /^PRD-(\\d+)$/.exec(String(item.code || "").trim()))
        .filter((match): match is RegExpExecArray => Boolean(match))
        .map((match) => Number(match[1]))
        .filter((value) => Number.isSafeInteger(value) && value > 0);
      return "PRD-" + String(Math.max(0, ...used) + 1).padStart(6, "0");
    };
    const blank = (items: ShopItem[] = snapshot.items): Omit<ShopItem, "id"> => ({
      code: nextProductCode(items), n: "", bar: "", cat: "", unit: "قطعة", cost: 0, price: 0, min: 0, minimumSalePrice: 0, kind: "stock", productList: getBranchProductList(snapshot, branchId), components: [],
      stock: Object.fromEntries(snapshot.branches.map((branch) => [branch.id, 0])),
      variants: []
    });
    const [form, setForm] = useState<ShopItem | Omit<ShopItem, "id">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const itemSearchIndex = useMemo(() => snapshot.items.map((item) => ({
      item,
      searchText: (item.code + item.n + item.bar + item.cat + Object.values(item.customData || {}).join(" ") + (item.units || []).map((unit) => [unit.name, unit.barcode].join(" ")).join(" ") + (item.variants || []).map((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model, variant.season].join(" ")).join(" ")).toLowerCase()
    })), [snapshot.items]);
    const searchTerm = deferredSearch.trim().toLowerCase();
    const visible = useMemo(() => (searchTerm
      ? itemSearchIndex.filter((entry) => entry.searchText.includes(searchTerm)).map((entry) => entry.item)
      : snapshot.items).filter((item) => isItemAvailableInBranch(snapshot, item, branchId)),
      [itemSearchIndex, searchTerm, snapshot.items, snapshot, branchId]
    );
    const set = (key: string, value: unknown) => setForm((old) => ({ ...old, [key]: value }));
    const addCategory = async () => {
      const name = newCategoryName.trim();
      if (!name) return feedback("اكتب اسم القسم الجديد.", "error");
      const existing = categories.find((category) => category.toLowerCase() === name.toLowerCase());
      if (existing) {
        set("cat", existing);
        setNewCategoryName("");
        setShowCategoryCreator(false);
        return feedback("القسم موجود بالفعل وتم اختياره.");
      }
      if (await run("category.save", { name, parentName: newCategoryParent })) {
        set("cat", name);
        setNewCategoryName("");
        setNewCategoryParent("");
        setShowCategoryCreator(false);
      }
    };
    const variants = form.variants || [];
    const units = form.units || [];
    const components = form.components || [];
    const addUnit = () => set("units", [...units, { id: makeId(), name: "", conversionFactor: 1, barcode: "", price: undefined }]);
    const updateUnit = (index: number, key: string, value: unknown) =>
      set("units", units.map((unit, at) => at === index ? { ...unit, [key]: value } : unit));
    const componentCandidates = useMemo(() => snapshot.items.filter((item) => !item.off && item.id !== editing && item.kind !== "service" && item.kind !== "composite" && isItemAvailableInBranch(snapshot, item, branchId)), [snapshot.items, editing, snapshot, branchId]);
    const addComponent = () => set("components", [...components, { itemId: componentCandidates[0]?.id || "", quantity: 1 }]);
    const updateComponent = (index: number, key: string, value: unknown) => set("components", components.map((component, at) => at === index ? { ...component, [key]: value } : component));
    const addVariant = () => set("variants", [...variants, {
      id: makeId(), code: "", bar: "", color: "", size: "", model: "", season: "",
      cost: Number(form.cost) || 0, price: Number(form.price) || 0, min: Number(form.min) || 0, minimumSalePrice: Number(form.minimumSalePrice) || 0,
      stock: variants.length ? Object.fromEntries(snapshot.branches.map((branch) => [branch.id, 0])) : { ...(form.stock || {}) }
    }]);
    const updateVariant = (index: number, key: string, value: unknown) => set("variants", variants.map((variant, at) => at === index ? { ...variant, [key]: value } : variant));
    const updateVariantStock = (index: number, branchId: string, value: number) => set("variants", variants.map((variant, at) => at === index ? { ...variant, stock: { ...variant.stock, [branchId]: value } } : variant));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!form.n.trim() || !form.code.trim() || (form.kind !== "service" && !(form.variants || []).length && !/^\d+$/.test(form.bar))) {
        feedback("أدخل اسم المنتج والكود، وأدخل باركودًا رقميًا للمنتجات المخزنية والمجمعة.");
        return;
      }
      if (Number(form.cost) < 0 || Number(form.price) < 0 || Number(form.min) < 0 || Number(form.minimumSalePrice || 0) < 0) {
        feedback("الأسعار وحد الطلب لا يمكن أن تكون سالبة.");
        return;
      }
      const item: ShopItem = {
        ...form,
        id: editing || makeId(),
        code: form.code.trim(),
        n: form.n.trim(),
        cost: Number(form.cost),
        price: Number(form.price),
        min: Number(form.min),
        minimumSalePrice: Number(form.minimumSalePrice || 0),
        stock: form.stock || {},
        productList: String(form.productList || getBranchProductList(snapshot, branchId)),
        description: String(form.description || "").trim(),
        imageDataUrl: String(form.imageDataUrl || ""),
        taxId: String(form.taxId || "")
      };
      if (!(await run("item.save", { item }))) return;
      setForm(blank([...snapshot.items.filter((entry) => entry.id !== item.id), item]));
      setEditing(null);
    };
    const edit = (item: ShopItem) => {
      setEditing(item.id);
      setForm({ ...item, stock: { ...item.stock } });
    };
    const remove = async (item: ShopItem) => {
      if (!window.confirm("حذف نهائي للمنتج " + item.n + "؟ لن يُسمح بالحذف إذا كان له رصيد أو حركة أو فاتورة محفوظة.")) return;
      if (!(await run("item.delete", { itemId: item.id }))) return;
      if (editing === item.id) { setForm(blank()); setEditing(null); }
    };
    return <>
      <Panel title="بيانات المنتج" hint="إضافة منتج جديد أو تعديل بيانات منتج موجود">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="كود المنتج (تلقائي)"><TextInput value={form.code} readOnly aria-readonly="true" /></Field>
          <Field label="اسم المنتج"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="باركود المصنع (اختياري)"><TextInput value={form.bar} onChange={(e) => set("bar", e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="اتركه فارغًا للتوليد التلقائي" /></Field>
          <Field label="نوع المنتج"><SelectInput value={form.kind || "stock"} onChange={(e) => set("kind", e.target.value)}><option value="stock">منتج مخزني</option><option value="service">خدمة غير مخزنية</option><option value="composite">منتج مجمع</option></SelectInput></Field>
          {Array.isArray(snapshot.systemSettings.productLists) && snapshot.systemSettings.productLists.length > 0 && <Field label="قائمة المنتجات المرتبطة"><SelectInput value={String(form.productList || getBranchProductList(snapshot, branchId))} onChange={(event) => set("productList", event.target.value)}><option value="">بدون قائمة محددة</option>{snapshot.systemSettings.productLists.map((list) => <option key={list} value={list}>{list}</option>)}</SelectInput></Field>}
          <Field label="القسم">
            <div className="item-category-controls">
              <div className="erp-form-grid">
                <Field label="القسم الرئيسي"><SelectInput value={snapshot.categoryParents?.[String(form.cat || "")] || (form.cat && !snapshot.categoryParents?.[String(form.cat)] ? String(form.cat) : "")} onChange={(event) => set("cat", event.target.value)}><option value="">بدون قسم رئيسي</option>{categories.filter((category) => !snapshot.categoryParents?.[category]).map((category) => <option key={category} value={category}>{category}</option>)}</SelectInput></Field>
                <Field label="القسم الفرعي (اختياري)"><SelectInput value={snapshot.categoryParents?.[String(form.cat || "")] ? String(form.cat) : ""} onChange={(event) => set("cat", event.target.value || (snapshot.categoryParents?.[String(form.cat || "")] || String(form.cat || "")))}><option value="">المنتج داخل القسم الرئيسي</option>{categories.filter((category) => snapshot.categoryParents?.[category] === (snapshot.categoryParents?.[String(form.cat || "")] || String(form.cat || ""))).map((category) => <option key={category} value={category}>{category}</option>)}</SelectInput></Field>
              </div>
              <Action kind="secondary" type="button" onClick={() => setShowCategoryCreator((value) => !value)}>＋ إضافة قسم</Action>
            </div>
          </Field>
          {showCategoryCreator && <div className="item-category-create">
            <Field label="نوع القسم"><SelectInput value={newCategoryParent} onChange={(event) => setNewCategoryParent(event.target.value)}><option value="">قسم رئيسي</option>{categories.filter((category) => !snapshot.categoryParents?.[category]).map((category) => <option key={category} value={category}>فرعي تحت: {category}</option>)}</SelectInput></Field>
            <Field label={newCategoryParent ? "اسم القسم الفرعي" : "اسم القسم الرئيسي"}><TextInput value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder={newCategoryParent ? "مثال: رجالي أو حريمي" : "مثال: بنطلون"} /></Field>
            <Action type="button" onClick={() => void addCategory()}>حفظ القسم</Action>
            <Action kind="secondary" type="button" onClick={() => { setShowCategoryCreator(false); setNewCategoryName(""); setNewCategoryParent(""); }}>إلغاء</Action>
          </div>}
          <Field label="الوحدة الأساسية"><TextInput value={form.unit} onChange={(e) => set("unit", e.target.value)} required /></Field>
          <section className="erp-panel" style={{gridColumn:"1 / -1"}}>
            <div className="erp-page-title"><div><h3>وحدات البيع والتحويل</h3><small>المخزون يُحفظ بالوحدة الأساسية. معامل التحويل يحدد عدد الوحدات الأساسية داخل كل وحدة بيع.</small></div><Action type="button" onClick={addUnit}>＋ إضافة وحدة</Action></div>
            {units.map((unit,index)=><div className="erp-form-grid" key={unit.id}>
              <Field label="اسم الوحدة"><TextInput value={unit.name} onChange={(event)=>updateUnit(index,"name",event.target.value)} placeholder="مثال: كرتونة" /></Field>
              <Field label="معامل التحويل"><TextInput type="number" min="0.000001" step="any" value={unit.conversionFactor} onChange={(event)=>updateUnit(index,"conversionFactor",Number(event.target.value))} /></Field>
              <Field label="باركود الوحدة"><TextInput value={unit.barcode} inputMode="numeric" onChange={(event)=>updateUnit(index,"barcode",event.target.value.replace(/[^0-9]/g,""))} placeholder="باركود مستقل للوحدة" /></Field>
              <Field label="سعر بيع الوحدة (اختياري)"><TextInput type="number" min="0" step="0.01" value={unit.price ?? ""} onChange={(event)=>updateUnit(index,"price",event.target.value === "" ? undefined : Number(event.target.value))} placeholder="يُحسب من سعر الوحدة الأساسية" /></Field>
              <Action type="button" kind="danger" onClick={()=>set("units",units.filter((_,at)=>at!==index))}>حذف الوحدة</Action>
            </div>)}
            {!units.length&&<p className="erp-muted">لا توجد وحدات إضافية. سيُستخدم الباركود والوحدة الأساسية كالمعتاد.</p>}
          </section>
          <Field label="الوصف"><textarea value={String(form.description || "")} onChange={(event) => set("description", event.target.value)} rows={3} /></Field>
          <Field label="ضريبة المنتج"><SelectInput value={String(form.taxId || "")} onChange={(event) => set("taxId", event.target.value)}><option value="">استخدم الضريبة الافتراضية عند الفاتورة</option>{productTaxRates.map((tax) => <option key={tax.id} value={tax.id}>{tax.name} ({tax.rate}%) {tax.included ? "شاملة" : "غير شاملة"}</option>)}</SelectInput></Field>
          <Field label="صورة المنتج"><input type="file" accept="image/*" onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (!file.type.startsWith("image/")) { feedback("اختر ملف صورة صالحًا.", "error"); event.target.value = ""; return; }
            if (file.size > 2 * 1024 * 1024) { feedback("حجم صورة المنتج يجب ألا يتجاوز 2 ميجابايت.", "error"); event.target.value = ""; return; }
            const reader = new FileReader();
            reader.onload = () => set("imageDataUrl", String(reader.result || ""));
            reader.onerror = () => feedback("تعذر قراءة صورة المنتج.", "error");
            reader.readAsDataURL(file);
          }} /></Field>
          {form.imageDataUrl && <div style={{gridColumn:"1 / -1",display:"flex",alignItems:"center",gap:12}}><img src={form.imageDataUrl} alt="معاينة صورة المنتج" style={{width:96,height:96,objectFit:"contain",borderRadius:10}} /><Action type="button" kind="secondary" onClick={() => set("imageDataUrl", "")}>إزالة الصورة</Action></div>}
          <CustomFieldsEditor fields={customPartyFields.filter((field) => field.entity === "المنتجات")} value={form.customData || {}} onChange={(value) => set("customData", value)} />
          {canViewPurchaseCost&&<Field label="سعر الشراء"><TextInput type="number" min="0" step="0.01" value={form.cost} onChange={(e) => set("cost", Number(e.target.value))} /></Field>}
          <Field label="سعر البيع"><TextInput type="number" min="0" step="0.01" value={form.price} onChange={(e) => set("price", Number(e.target.value))} /></Field>
          {canViewPurchaseCost&&<Field label="هامش الربح %"><TextInput type="number" min="0" step="0.01" value={Number(form.cost) > 0 ? (((Number(form.price) - Number(form.cost)) / Number(form.cost)) * 100).toFixed(2) : "0"} onChange={(event) => { const margin = Number(event.target.value); if (Number.isFinite(margin) && margin >= 0) set("price", Math.round(Number(form.cost) * (1 + margin / 100) * 100) / 100); }} disabled={Number(form.cost) <= 0} /></Field>}
          <Field label="أقل سعر بيع"><TextInput type="number" min="0" step="0.01" value={form.minimumSalePrice || 0} onChange={(e) => set("minimumSalePrice", Number(e.target.value))} /></Field>
          <Field label="حد الطلب"><TextInput type="number" min="0" value={form.min} onChange={(e) => set("min", Number(e.target.value))} /></Field>
          {form.kind === "composite" && <section className="erp-panel" style={{gridColumn:"1 / -1"}}><div className="erp-page-title"><div><h3>مكونات المنتج المجمع</h3><small>حدد كمية كل مكوّن اللازمة لإنتاج وحدة واحدة من المنتج المجمع.</small></div><Action type="button" onClick={addComponent}>＋ إضافة مكوّن</Action></div>{components.map((component,index)=>{const part=snapshot.items.find((item)=>item.id===component.itemId);const partVariants=part?.variants?.filter((variant)=>!variant.off)||[];return <div className="erp-form-grid" key={index}><Field label="المكوّن"><SelectInput value={component.itemId} onChange={(event)=>set("components",components.map((row,at)=>at===index?{...row,itemId:event.target.value,variantId:undefined}:row))}><option value="">اختر مكوّنًا</option>{componentCandidates.map((item)=><option key={item.id} value={item.id}>{item.code} · {item.n}</option>)}</SelectInput></Field>{partVariants.length>0&&<Field label="المقاس / اللون"><SelectInput value={component.variantId||""} onChange={(event)=>updateComponent(index,"variantId",event.target.value)}><option value="">اختر المتغير</option>{partVariants.map((variant)=><option key={variant.id} value={variant.id}>{variant.color} · {variant.size} · {variant.model||""}</option>)}</SelectInput></Field>}<Field label="الكمية لكل وحدة"><TextInput type="number" min="0.001" step="0.001" value={component.quantity} onChange={(event)=>updateComponent(index,"quantity",Number(event.target.value))}/></Field><Action type="button" kind="danger" onClick={()=>set("components",components.filter((_,at)=>at!==index))}>حذف المكوّن</Action></div>;})}{!components.length&&<p className="erp-muted">لم تتم إضافة مكونات بعد.</p>}</section>}
          {form.kind === "service" && <p className="erp-muted" style={{gridColumn:"1 / -1"}}>الخدمة لا تتطلب رصيدًا مخزنيًا أو باركودًا، وستظهر في الفواتير دون خصم أو إضافة مخزون.</p>}
          {form.kind !== "stock" && variants.length > 0 && <div className="erp-message warning" style={{gridColumn:"1 / -1"}}>هذا النوع لا يدعم متغيرات المقاس واللون. أزل المتغيرات الحالية قبل الحفظ. <Action type="button" kind="danger" onClick={() => set("variants", [])}>إزالة كل المتغيرات</Action></div>}
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديلات" : "حفظ المنتج"}</Action><Action kind="secondary" type="button" onClick={() => { setForm(blank()); setEditing(null); }}>تفريغ الحقول</Action></div>
        </form>
        {form.kind === "stock" && <div className="erp-panel">
          <div className="erp-page-title"><div><h3>المقاسات والألوان والموديلات</h3><small>لكل متغير باركود وسعر ومخزون مستقل لكل فرع.</small></div><Action type="button" onClick={addVariant}>إضافة متغير</Action></div>
          {variants.map((variant, index) => <section className="erp-panel" key={variant.id}>
            <div className="erp-page-title"><h3>متغير {index + 1}</h3><Action type="button" kind="danger" onClick={() => set("variants", variants.filter((_, at) => at !== index))}>حذف المتغير</Action></div>
            <div className="erp-form-grid">
              <Field label="اللون"><TextInput value={variant.color} onChange={(event) => updateVariant(index, "color", event.target.value)} required /></Field>
              <Field label="المقاس"><TextInput value={variant.size} onChange={(event) => updateVariant(index, "size", event.target.value)} required /></Field>
              <Field label="الموديل"><TextInput value={variant.model} onChange={(event) => updateVariant(index, "model", event.target.value)} /></Field>
              <Field label="الموسم"><TextInput value={variant.season} onChange={(event) => updateVariant(index, "season", event.target.value)} /></Field>
              <Field label="كود المتغير"><TextInput value={variant.code} onChange={(event) => updateVariant(index, "code", event.target.value)} required /></Field>
              <Field label="باركود المتغير (اختياري)"><TextInput value={variant.bar} onChange={(event) => updateVariant(index, "bar", event.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="توليد تلقائي عند الحفظ" /></Field>
              {canViewPurchaseCost&&<Field label="سعر الشراء"><TextInput type="number" min="0" step="0.01" value={variant.cost} onChange={(event) => updateVariant(index, "cost", Number(event.target.value))} /></Field>}
              <Field label="سعر البيع"><TextInput type="number" min="0" step="0.01" value={variant.price} onChange={(event) => updateVariant(index, "price", Number(event.target.value))} /></Field>
              <Field label="أقل سعر بيع"><TextInput type="number" min="0" step="0.01" value={variant.minimumSalePrice || 0} onChange={(event) => updateVariant(index, "minimumSalePrice", Number(event.target.value))} /></Field>
              <Field label="حد الطلب"><TextInput type="number" min="0" value={variant.min} onChange={(event) => updateVariant(index, "min", Number(event.target.value))} /></Field>
            </div>
            <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الفرع</th><th>الرصيد الافتتاحي للمتغير</th></tr></thead><tbody>
              {snapshot.branches.filter((branch) => !branch.off).map((branch) => <tr key={branch.id}><td>{branch.n}</td><td><TextInput type="number" min="0" step="1" value={variant.stock[branch.id] || 0} onChange={(event) => updateVariantStock(index, branch.id, Math.max(0, Number(event.target.value) || 0))} /></td></tr>)}
            </tbody></table></div>
          </section>)}
          {!variants.length && <p className="erp-muted">لم تتم إضافة متغيرات. يظل المنتج يعمل بطريقة المخزون التقليدية.</p>}
        </div>}
      </Panel>
      <Panel title="قائمة المنتجات" hint={visible.length + " منتج"}>
        <div className="erp-toolbar"><Field label="الفرع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اكتب كلمة البحث..." /></Field></div>
        <DataTable headers={["الكود", "المنتج", "النوع", "القسم", "المتغيرات", ...(canViewPurchaseCost?["سعر الشراء"]:[]), "سعر البيع", "المخزون", "الإجراءات"]}>
          {visible.map((item) => <tr key={item.id}>
            <td>{item.code}</td><td>{item.n}</td><td>{item.kind === "service" ? "خدمة" : item.kind === "composite" ? "منتج مجمع" : "مخزني"}</td><td>{item.cat ? categoryDisplay(snapshot, item.cat) : "—"}</td>
            <td>{item.kind === "composite" ? (item.components?.length || 0) + " مكوّن" : item.variants?.length ? item.variants.length + " متغير" : "—"}</td>
            {canViewPurchaseCost&&<td>{formatMoney(item.cost)}</td>}<td>{formatMoney(item.price)}</td><td>{getItemStock(item, branchId)}</td>
            <td className="erp-actions">
              <Action kind="secondary" onClick={() => edit(item)}>تعديل</Action>
              <Action kind={item.off ? "secondary" : "danger"} onClick={() => run("item.toggle", { itemId: item.id, off: !item.off })}>{item.off ? "تفعيل" : "إيقاف"}</Action>
              <Action kind="danger" onClick={() => void remove(item)}>حذف نهائي</Action>
            </td>
          </tr>)}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
    </>;
  }

  function PartiesScreen() {
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [kind, setKind] = useState("1");
    const [opening, setOpening] = useState("0");
    const [creditLimit, setCreditLimit] = useState("");
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const [responsibleUserId, setResponsibleUserId] = useState("");
    const [partnerList, setPartnerList] = useState(getBranchPartnerList(snapshot, activeBranches[0]?.id));
    const partyFields = customPartyFields.filter((field) => field.entity === (kind === "1" ? "العملاء" : "الموردون"));
    const visible = snapshot.parties.filter((party) => isPartyAvailableInBranch(snapshot, party, branchId) && (party.n + party.phone + Object.values(party.customData || {}).join(" ")).toLowerCase().includes(search.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!name.trim()) return feedback("اكتب اسم الحساب.");
      const party = { id: editing, n: name.trim(), phone, c: Number(kind), branchId, customData: customValues, partnerList: partnerList || getBranchPartnerList(snapshot, branchId), ...(kind === "1" && creditLimit.trim() ? { creditLimit: Number(creditLimit) } : { creditLimit: undefined }), ...(enableResponsibleEmployee && responsibleUserId ? { responsibleUserId } : {}), ...(!editing || allowEditCustomerAccount ? { bal: Number(opening) || 0 } : {}) };
      if (!(await run("party.save", { party, balanceBranchId: branchId }))) return;
      setEditing(null); setName(""); setPhone(""); setOpening("0"); setCreditLimit(""); setCustomValues({}); setResponsibleUserId(""); setPartnerList("");
    };
    return <>
      <SummaryCards items={[["عدد العملاء", activeParties.filter((p) => p.c === 1 && isPartyAvailableInBranch(snapshot, p, branchId)).length], ["عدد الموردين", activeParties.filter((p) => p.c === 0 && isPartyAvailableInBranch(snapshot, p, branchId)).length], ["رصيد العملاء بالفرع", formatMoney(sum(activeParties.filter((p) => p.c === 1 && isPartyAvailableInBranch(snapshot, p, branchId)).map((p) => getPartyBranchBalance(snapshot, p, branchId))))], ["رصيد الموردين بالفرع", formatMoney(sum(activeParties.filter((p) => p.c === 0 && isPartyAvailableInBranch(snapshot, p, branchId)).map((p) => getPartyBranchBalance(snapshot, p, branchId))))]]} />
      <Panel title="إضافة / تعديل عميل أو مورد">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الفرع"><SelectInput value={branchId} onChange={(event) => { setBranchId(event.target.value); setPartnerList(getBranchPartnerList(snapshot, event.target.value)); if (!editing) setOpening("0"); }}>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
          <Field label="الاسم"><TextInput value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          {Array.isArray(snapshot.systemSettings.partnerLists) && snapshot.systemSettings.partnerLists.length > 0 && <Field label="قائمة العملاء والموردين للفرع"><SelectInput value={partnerList} onChange={(event) => setPartnerList(event.target.value)}>{snapshot.systemSettings.partnerLists.map((list) => <option key={list} value={list}>{list}</option>)}</SelectInput></Field>}
          <Field label="النوع"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)} disabled={Boolean(editing)}><option value="1">عميل</option><option value="0">مورد</option></SelectInput></Field>
          <Field label="رصيد افتتاحي"><TextInput type="number" value={opening} onChange={(e) => setOpening(e.target.value)} disabled={Boolean(editing) && !allowEditCustomerAccount} /></Field>
          {kind === "1" && <Field label="حد ائتمان العميل (اتركه فارغًا بلا حد)"><TextInput type="number" min="0" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} placeholder="بدون حد ائتماني" /></Field>}
          {enableResponsibleEmployee && <Field label="الموظف المسؤول"><SelectInput value={responsibleUserId} onChange={(e) => setResponsibleUserId(e.target.value)}><option value="">بدون موظف مسؤول</option>{snapshot.users.filter((user) => !user.off).map((user) => <option key={user.id} value={user.id}>{user.n}</option>)}</SelectInput></Field>}
          <CustomFieldsEditor fields={partyFields} value={customValues} onChange={setCustomValues} />
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ الحساب"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setName(""); setPhone(""); setOpening("0"); setCreditLimit(""); setCustomValues({}); setResponsibleUserId(""); setPartnerList(""); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title="العملاء والموردون" hint={visible.length + " حساب"}>
        <Field label="بحث"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم أو هاتف" /></Field>
        <DataTable headers={["الاسم", "النوع", "الهاتف", "الرصيد", "حد الائتمان", "الحالة", "إجراءات"]}>
          {visible.map((party) => <tr key={party.id}>
            <td>{party.n}</td><td>{party.c ? "عميل" : "مورد"}</td><td>{party.phone || "—"}</td><td>{formatMoney(getPartyBranchBalance(snapshot, party, branchId))}</td><td>{party.c === 1 && party.creditLimit !== undefined ? formatMoney(party.creditLimit) : "—"}</td>
            <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
            <td className="erp-actions">
              <Action kind="secondary" onClick={() => { setEditing(party.id); setName(party.n); setPhone(party.phone); setKind(String(party.c)); setCustomValues(party.customData || {}); setOpening(String(getPartyBranchBalance(snapshot, party, branchId))); setCreditLimit(party.creditLimit === undefined ? "" : String(party.creditLimit)); setResponsibleUserId(party.responsibleUserId || ""); setPartnerList(party.partnerList || getBranchPartnerList(snapshot, branchId)); }}>تعديل</Action>
              <Action kind={party.off ? "secondary" : "danger"} onClick={() => run("party.toggle", { partyId: party.id, off: !party.off })}>{party.off ? "تفعيل" : "إيقاف"}</Action>
            </td>
          </tr>)}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
    </>;
  }

  function SupplierAddScreen({ initialFormOpen = false }: { initialFormOpen?: boolean } = {}) {
    const nextCode = () => {
      const used = new Set(snapshot.parties.filter((party) => party.c === 0).map((party) => party.code).filter(Boolean));
      let number = snapshot.parties.filter((party) => party.c === 0).length + 1;
      let code = "1-" + String(number).padStart(6, "0");
      while (used.has(code)) { number += 1; code = "1-" + String(number).padStart(6, "0"); }
      return code;
    };
    const blank = () => ({
      kind: "فردي" as "فردي" | "تجاري", code: nextCode(), name: "", nationalId: "",
      taxNumber: "", commercialRegister: "", opening: "0", notes: "", contactName: "",
      phone: "", mobile: "", email: "", address1: "", address2: "", district: "",
      city: "", postalCode: "", province: "", country: "", responsibleUserId: "", partnerList: ""
    });
    const [draft, setDraft] = useState(blank);
    const [codeEditable, setCodeEditable] = useState(false);
    const [showPhone, setShowPhone] = useState(true);
    const [showEmail, setShowEmail] = useState(true);
    const [showAddress, setShowAddress] = useState(true);
    const [files, setFiles] = useState<File[]>([]);
    const [contacts, setContacts] = useState<Array<{ name: string; phone: string; email: string }>>([]);
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const customFields = customPartyFields.filter((field) => field.entity === "الموردون" || field.entity === "العملاء والموردون");
    const [saving, setSaving] = useState(false);
    const [supplierFormOpen, setSupplierFormOpen] = useState(initialFormOpen);
    const [supplierSearch, setSupplierSearch] = useState("");
    const supplierRows = snapshot.parties.filter((party) => party.c === 0).sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
    const filteredSuppliers = supplierRows.filter((party) =>
      [party.n, party.code, party.phone, party.email, party.taxNumber, party.commercialRegister, party.city]
        .map((value) => String(value || "")).join(" ").toLocaleLowerCase().includes(supplierSearch.trim().toLocaleLowerCase())
    );
    const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const reset = () => {
      setDraft(blank()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setFiles([]); setContacts([]); setCustomValues({});
      setSupplierFormOpen(false);
    };
    const readFile = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!draft.name.trim()) return feedback("اسم المورد مطلوب.", "error");
      if (files.some((file) => file.size > 2 * 1024 * 1024) || files.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      }
      setSaving(true);
      try {
        const attachments = await Promise.all(files.map(readFile));
        const party = {
          id: makeId(), n: draft.name.trim(), phone: draft.mobile || draft.phone,
          c: 0, bal: Number(draft.opening) || 0, branchId: activeBranches[0]?.id || "", code: draft.code.trim(), partnerList: draft.partnerList,
          kind: draft.kind, nationalId: draft.kind === "فردي" ? draft.nationalId : "",
          taxNumber: draft.kind === "تجاري" ? draft.taxNumber : "",
          commercialRegister: draft.kind === "تجاري" ? draft.commercialRegister : "",
          contactName: draft.contactName, responsibleUserId: enableResponsibleEmployee ? draft.responsibleUserId : undefined, email: showEmail ? draft.email : "",
          address1: showAddress ? draft.address1 : "", address2: showAddress ? draft.address2 : "",
          district: showAddress ? draft.district : "", city: showAddress ? draft.city : "",
          postalCode: showAddress ? draft.postalCode : "", province: showAddress ? draft.province : "",
          country: showAddress ? draft.country : "", notes: draft.notes,
          contacts, attachments, customData: customValues
        };
        if (!(await run("party.save", { party }))) return;
        feedback("تم حفظ المورد ومرفقاته محليًا وإضافته إلى قائمة المزامنة.");
        reset();
      } catch (error) {
        feedback(getUserFacingError(error, "تعذر حفظ المرفقات."), "error");
      } finally { setSaving(false); }
    };
    return <>
      <Panel title="الموردون" hint={filteredSuppliers.length.toLocaleString("ar-EG") + " مورد"}>
        <div className="erp-toolbar">
          <Field label="بحث عن مورد"><TextInput value={supplierSearch} onChange={(event) => setSupplierSearch(event.target.value)} placeholder="الاسم أو الكود أو الهاتف أو الرقم الضريبي..." /></Field>
          <div className="erp-form-actions"><Action type="button" onClick={() => { reset(); setSupplierFormOpen(true); }}>+ إضافة مورد</Action></div>
        </div>
        <DataTable headers={["اسم المورد","الكود","النوع","الهاتف","البريد الإلكتروني","الرقم الضريبي","السجل التجاري","تاريخ التسجيل","الرصيد","الحالة","الإجراءات"]}>
          {filteredSuppliers.map((party) => <tr key={party.id}>
            <td>{party.n}</td><td>{party.code || "—"}</td><td>{party.kind || "فردي"}</td>
            <td>{party.phone || "—"}</td><td>{party.email || "—"}</td><td>{party.taxNumber || "—"}</td>
            <td>{party.commercialRegister || "—"}</td>
            <td>{party.createdAt && Number.isFinite(Date.parse(party.createdAt)) ? new Date(party.createdAt).toLocaleDateString("ar-EG") : "—"}</td>
            <td>{formatMoney(party.bal)}</td><td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
            <td><Action kind={party.off ? "secondary" : "danger"} onClick={() => void run("party.toggle", { partyId: party.id, off: !party.off })}>{party.off ? "تفعيل" : "إيقاف"}</Action></td>
          </tr>)}
          {!filteredSuppliers.length && <Empty />}
        </DataTable>
      </Panel>
      {supplierFormOpen && <Panel title="إضافة مورد" hint="إدخال بيانات المورد وحفظها محليًا">
      <form className="supplier-form" onSubmit={save}>
        <div className="supplier-columns">
          <div className="supplier-column">
            <div className="supplier-two">
              <div className="supplier-field"><span>النوع</span><div className="supplier-radio">
                <label><input type="radio" name="supplier-kind" checked={draft.kind === "فردي"} onChange={() => set("kind", "فردي")} /> فردي</label>
                <label><input type="radio" name="supplier-kind" checked={draft.kind === "تجاري"} onChange={() => set("kind", "تجاري")} /> تجاري</label>
              </div></div>
              <div className="supplier-field"><span>الكود</span><div className="supplier-code">
                <input value={draft.code} readOnly={!codeEditable} dir="ltr" onChange={(event) => set("code", event.target.value)} />
                <Action kind="secondary" type="button" onClick={() => setCodeEditable(true)}>✎</Action>
              </div></div>
            </div>
            <Field label="الاسم *"><TextInput value={draft.name} onChange={(event) => set("name", event.target.value)} required /></Field>
            {Array.isArray(snapshot.systemSettings.partnerLists) && snapshot.systemSettings.partnerLists.length > 0 && <Field label="قائمة العملاء والموردين"><SelectInput value={draft.partnerList} onChange={(event) => set("partnerList", event.target.value)}><option value="">بدون قائمة محددة</option>{snapshot.systemSettings.partnerLists.map((list) => <option key={list} value={list}>{list}</option>)}</SelectInput></Field>}
            {draft.kind === "فردي" ? <Field label="الهوية الوطنية"><TextInput value={draft.nationalId} onChange={(event) => set("nationalId", event.target.value)} /></Field> : <div className="supplier-two">
              <Field label="الرقم الضريبي"><TextInput value={draft.taxNumber} onChange={(event) => set("taxNumber", event.target.value)} /></Field>
              <Field label="السجل التجاري"><TextInput value={draft.commercialRegister} onChange={(event) => set("commercialRegister", event.target.value)} /></Field>
            </div>}
            <Field label="الرصيد الافتتاحي"><TextInput type="number" step="0.01" value={draft.opening} onChange={(event) => set("opening", event.target.value)} /></Field>
            <Field label="ملاحظات"><textarea className="supplier-textarea" value={draft.notes} onChange={(event) => set("notes", event.target.value)} /></Field>
            <CustomFieldsEditor fields={customFields} value={customValues} onChange={setCustomValues} />
             {enableResponsibleEmployee && <Field label="الموظف المسؤول"><SelectInput value={draft.responsibleUserId} onChange={(event) => set("responsibleUserId", event.target.value)}><option value="">بدون موظف مسؤول</option>{snapshot.users.filter((user) => !user.off).map((user) => <option key={user.id} value={user.id}>{user.n}</option>)}</SelectInput></Field>}
            <div className="supplier-field"><span>المرفقات</span>
              <label className="supplier-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); setFiles((current) => [...current, ...Array.from(event.dataTransfer.files)]); }}>
                <b>اضغط لرفع الملفات</b> أو اسحبها هنا
                <input type="file" multiple onChange={(event) => setFiles((current) => [...current, ...Array.from(event.target.files || [])])} />
                {files.length > 0 && <small>{files.map((file) => file.name).join("، ")}</small>}
              </label>
            </div>
          </div>
          <div className="supplier-column">
            <h3>بيانات الاتصال</h3>
            {draft.kind === "تجاري" && <Field label="اسم جهة الاتصال"><TextInput value={draft.contactName} onChange={(event) => set("contactName", event.target.value)} /></Field>}
            <div className="supplier-checks">
              <label><input type="checkbox" checked={showPhone} onChange={(event) => setShowPhone(event.target.checked)} /> الهاتف</label>
              <label><input type="checkbox" checked={showEmail} onChange={(event) => setShowEmail(event.target.checked)} /> بريد إلكتروني</label>
              <label><input type="checkbox" checked={showAddress} onChange={(event) => setShowAddress(event.target.checked)} /> عنوان</label>
            </div>
            {showPhone && <div className="supplier-two">
              <Field label="الهاتف"><TextInput type="tel" value={draft.phone} onChange={(event) => set("phone", event.target.value)} /></Field>
              <Field label="الجوال"><TextInput type="tel" value={draft.mobile} onChange={(event) => set("mobile", event.target.value)} /></Field>
            </div>}
            {showEmail && <Field label="بريد إلكتروني"><TextInput type="email" value={draft.email} onChange={(event) => set("email", event.target.value)} /></Field>}
            {showAddress && <>
              <Field label="العنوان الأول"><TextInput value={draft.address1} onChange={(event) => set("address1", event.target.value)} /></Field>
              <Field label="العنوان الثاني"><TextInput value={draft.address2} onChange={(event) => set("address2", event.target.value)} /></Field>
              <div className="supplier-two">
                <Field label="حي"><TextInput value={draft.district} onChange={(event) => set("district", event.target.value)} /></Field>
                <Field label="مدينة"><TextInput value={draft.city} onChange={(event) => set("city", event.target.value)} /></Field>
                <Field label="رمز بريدي"><TextInput value={draft.postalCode} onChange={(event) => set("postalCode", event.target.value)} /></Field>
                <Field label="محافظة"><TextInput value={draft.province} onChange={(event) => set("province", event.target.value)} /></Field>
                <Field label="دولة"><SelectInput value={draft.country} onChange={(event) => set("country", event.target.value)}><option value="">اختر</option>{["مصر","السعودية","الإمارات","الكويت","الأردن"].map((country) => <option key={country}>{country}</option>)}</SelectInput></Field>
              </div>
            </>}
          </div>
        </div>
        <section className="supplier-extra">
          <h3>جهات اتصال إضافية</h3>
          {contacts.map((contact, index) => <div className="supplier-contact-row" key={index}>
            <TextInput placeholder="الاسم" value={contact.name} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
            <TextInput placeholder="الهاتف" type="tel" value={contact.phone} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, phone: event.target.value } : row))} />
            <TextInput placeholder="البريد الإلكتروني" type="email" value={contact.email} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, email: event.target.value } : row))} />
            <Action kind="danger" type="button" onClick={() => setContacts((rows) => rows.filter((_, i) => i !== index))}>حذف</Action>
          </div>)}
          <Action type="button" onClick={() => setContacts((rows) => [...rows, { name: "", phone: "", email: "" }])}>+ إضافة جهة اتصال جديدة</Action>
        </section>
        <div className="supplier-actions">
          <Action kind="secondary" type="button" onClick={reset}>إلغاء</Action>
          <Action type="submit" disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ المورد"}</Action>
        </div>
      </form>
      </Panel>}
    </>;
  }

  function CustomerAddScreen() {
    const nextCode = () => {
      const used = new Set(snapshot.parties.filter((party) => party.c === 1).map((party) => party.code).filter(Boolean));
      let number = snapshot.parties.filter((party) => party.c === 1).length + 1;
      let code = "1-" + String(number).padStart(6, "0");
      while (used.has(code)) { number += 1; code = "1-" + String(number).padStart(6, "0"); }
      return code;
    };
    const blank = () => ({
      kind: "فردي" as "فردي" | "تجاري", code: nextCode(), name: "", nationalId: "",
      taxNumber: "", commercialRegister: "", opening: "0", creditLimit: "", notes: "", contactName: "",
      phone: "", mobile: "", email: "", address1: "", address2: "", district: "",
      city: "", postalCode: "", province: "", country: "", responsibleUserId: ""
    });
    const [draft, setDraft] = useState(blank);
    const [codeEditable, setCodeEditable] = useState(false);
    const [showPhone, setShowPhone] = useState(true);
    const [showEmail, setShowEmail] = useState(true);
    const [showAddress, setShowAddress] = useState(true);
    const [files, setFiles] = useState<File[]>([]);
    const [contacts, setContacts] = useState<Array<{ name: string; phone: string; email: string }>>([]);
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const customFields = customPartyFields.filter((field) => field.entity === "العملاء" || field.entity === "العملاء والموردون");
    const customerNoun = usePageText("العميل");
    const [customerSearch, setCustomerSearch] = useState("");
    const [customerStatus, setCustomerStatus] = useState("all");
    const [customerPage, setCustomerPage] = useState(1);
    const [customerFormOpen, setCustomerFormOpen] = useState(false);
    const customerRows = snapshot.parties.filter((party) => party.c === 1).sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
    const filteredCustomers = customerRows.filter((party) => {
      const statusMatches = customerStatus === "all" || (customerStatus === "active" ? !party.off : Boolean(party.off));
      const searchable = [party.n, party.code, party.phone, party.email, party.nationalId, party.taxNumber, party.commercialRegister, party.contactName, party.address1, party.address2, party.district, party.city, party.province, party.postalCode, party.country, party.notes].map((value) => String(value || "")).join(" ").toLocaleLowerCase();
      return statusMatches && searchable.includes(customerSearch.trim().toLocaleLowerCase());
    });
    const customerPageSize = 7;
    const customerPageCount = Math.max(1, Math.ceil(filteredCustomers.length / customerPageSize));
    const visibleCustomers = filteredCustomers.slice((customerPage - 1) * customerPageSize, customerPage * customerPageSize);
    useEffect(() => { if (customerPage > customerPageCount) setCustomerPage(customerPageCount); }, [customerPage, customerPageCount]);
    const removeCustomer = async (party: (typeof customerRows)[number]) => {
      if (!window.confirm("حذف " + customerNoun + " نهائيًا: " + party.n + "؟ لا يمكن التراجع عن هذا الإجراء.")) return;
      await run("party.delete", { partyId: party.id });
    };
    const [saving, setSaving] = useState(false);
    const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const reset = () => {
      setDraft(blank()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setFiles([]); setContacts([]); setCustomValues({});
      setCustomerFormOpen(false);
    };
    const readFile = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!draft.name.trim()) return feedback("اسم " + customerNoun + " مطلوب.", "error");
      if (files.some((file) => file.size > 2 * 1024 * 1024) || files.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      }
      setSaving(true);
      try {
        const attachments = await Promise.all(files.map(readFile));
        const party = {
          id: makeId(), n: draft.name.trim(), phone: draft.mobile || draft.phone,
          c: 1, bal: Number(draft.opening) || 0, ...(draft.creditLimit.trim() ? { creditLimit: Number(draft.creditLimit) } : {}), branchId: activeBranches[0]?.id || "", code: draft.code.trim(),
          kind: draft.kind, nationalId: draft.kind === "فردي" ? draft.nationalId : "",
          taxNumber: draft.kind === "تجاري" ? draft.taxNumber : "",
          commercialRegister: draft.kind === "تجاري" ? draft.commercialRegister : "",
          contactName: draft.contactName, responsibleUserId: enableResponsibleEmployee ? draft.responsibleUserId : undefined, email: showEmail ? draft.email : "",
          address1: showAddress ? draft.address1 : "", address2: showAddress ? draft.address2 : "",
          district: showAddress ? draft.district : "", city: showAddress ? draft.city : "",
          postalCode: showAddress ? draft.postalCode : "", province: showAddress ? draft.province : "",
          country: showAddress ? draft.country : "", notes: draft.notes,
          contacts, attachments, customData: customValues
        };
        if (!(await run("party.save", { party }))) return;
        feedback("تم حفظ العميل ومرفقاته محليًا وإضافته إلى قائمة المزامنة.");
        reset();
      } catch (error) {
        feedback(getUserFacingError(error, "تعذر حفظ المرفقات."), "error");
      } finally { setSaving(false); }
    };
    return <>
    <Panel title="العملاء" hint={filteredCustomers.length.toLocaleString("ar-EG") + " سجل"}>
      <div className="erp-form-actions"><Action type="button" onClick={() => { reset(); setCustomerFormOpen(true); }}>+ إضافة {customerNoun}</Action></div>
    </Panel>
    {customerFormOpen && <Panel title="إضافة عميل" hint="إدخال بيانات العميل وحفظها محليًا">
      <form className="supplier-form" onSubmit={save}>
        <div className="supplier-columns">
          <div className="supplier-column">
            <div className="supplier-two">
              <div className="supplier-field"><span>النوع</span><div className="supplier-radio">
                <label><input type="radio" name="supplier-kind" checked={draft.kind === "فردي"} onChange={() => set("kind", "فردي")} /> فردي</label>
                <label><input type="radio" name="supplier-kind" checked={draft.kind === "تجاري"} onChange={() => set("kind", "تجاري")} /> تجاري</label>
              </div></div>
              <div className="supplier-field"><span>الكود</span><div className="supplier-code">
                <input value={draft.code} readOnly={!codeEditable} dir="ltr" onChange={(event) => set("code", event.target.value)} />
                <Action kind="secondary" type="button" onClick={() => setCodeEditable(true)}>✎</Action>
              </div></div>
            </div>
            <Field label="الاسم *"><TextInput value={draft.name} onChange={(event) => set("name", event.target.value)} required /></Field>
            {draft.kind === "فردي" ? <Field label="الهوية الوطنية"><TextInput value={draft.nationalId} onChange={(event) => set("nationalId", event.target.value)} /></Field> : <div className="supplier-two">
              <Field label="الرقم الضريبي"><TextInput value={draft.taxNumber} onChange={(event) => set("taxNumber", event.target.value)} /></Field>
              <Field label="السجل التجاري"><TextInput value={draft.commercialRegister} onChange={(event) => set("commercialRegister", event.target.value)} /></Field>
            </div>}
            <Field label="الرصيد الافتتاحي"><TextInput type="number" step="0.01" value={draft.opening} onChange={(event) => set("opening", event.target.value)} /></Field>
            <Field label="حد الائتمان (اختياري — اتركه فارغًا بلا حد)"><TextInput type="number" min="0" step="0.01" value={draft.creditLimit} onChange={(event) => set("creditLimit", event.target.value)} /></Field>
            <Field label="ملاحظات"><textarea className="supplier-textarea" value={draft.notes} onChange={(event) => set("notes", event.target.value)} /></Field>
            <CustomFieldsEditor fields={customFields} value={customValues} onChange={setCustomValues} />
             {enableResponsibleEmployee && <Field label="الموظف المسؤول"><SelectInput value={draft.responsibleUserId} onChange={(event) => set("responsibleUserId", event.target.value)}><option value="">بدون موظف مسؤول</option>{snapshot.users.filter((user) => !user.off).map((user) => <option key={user.id} value={user.id}>{user.n}</option>)}</SelectInput></Field>}
            <div className="supplier-field"><span>المرفقات</span>
              <label className="supplier-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); setFiles((current) => [...current, ...Array.from(event.dataTransfer.files)]); }}>
                <b>اضغط لرفع الملفات</b> أو اسحبها هنا
                <input type="file" multiple onChange={(event) => setFiles((current) => [...current, ...Array.from(event.target.files || [])])} />
                {files.length > 0 && <small>{files.map((file) => file.name).join("، ")}</small>}
              </label>
            </div>
          </div>
          <div className="supplier-column">
            <h3>بيانات الاتصال</h3>
            {draft.kind === "تجاري" && <Field label="اسم جهة الاتصال"><TextInput value={draft.contactName} onChange={(event) => set("contactName", event.target.value)} /></Field>}
            <div className="supplier-checks">
              <label><input type="checkbox" checked={showPhone} onChange={(event) => setShowPhone(event.target.checked)} /> الهاتف</label>
              <label><input type="checkbox" checked={showEmail} onChange={(event) => setShowEmail(event.target.checked)} /> بريد إلكتروني</label>
              <label><input type="checkbox" checked={showAddress} onChange={(event) => setShowAddress(event.target.checked)} /> عنوان</label>
            </div>
            {showPhone && <div className="supplier-two">
              <Field label="الهاتف"><TextInput type="tel" value={draft.phone} onChange={(event) => set("phone", event.target.value)} /></Field>
              <Field label="الجوال"><TextInput type="tel" value={draft.mobile} onChange={(event) => set("mobile", event.target.value)} /></Field>
            </div>}
            {showEmail && <Field label="بريد إلكتروني"><TextInput type="email" value={draft.email} onChange={(event) => set("email", event.target.value)} /></Field>}
            {showAddress && <>
              <Field label="العنوان الأول"><TextInput value={draft.address1} onChange={(event) => set("address1", event.target.value)} /></Field>
              <Field label="العنوان الثاني"><TextInput value={draft.address2} onChange={(event) => set("address2", event.target.value)} /></Field>
              <div className="supplier-two">
                <Field label="حي"><TextInput value={draft.district} onChange={(event) => set("district", event.target.value)} /></Field>
                <Field label="مدينة"><TextInput value={draft.city} onChange={(event) => set("city", event.target.value)} /></Field>
                <Field label="رمز بريدي"><TextInput value={draft.postalCode} onChange={(event) => set("postalCode", event.target.value)} /></Field>
                <Field label="محافظة"><TextInput value={draft.province} onChange={(event) => set("province", event.target.value)} /></Field>
                <Field label="دولة"><SelectInput value={draft.country} onChange={(event) => set("country", event.target.value)}><option value="">اختر</option>{["مصر","السعودية","الإمارات","الكويت","الأردن"].map((country) => <option key={country}>{country}</option>)}</SelectInput></Field>
              </div>
            </>}
          </div>
        </div>
        <section className="supplier-extra">
          <h3>جهات اتصال إضافية</h3>
          {contacts.map((contact, index) => <div className="supplier-contact-row" key={index}>
            <TextInput placeholder="الاسم" value={contact.name} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
            <TextInput placeholder="الهاتف" type="tel" value={contact.phone} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, phone: event.target.value } : row))} />
            <TextInput placeholder="البريد الإلكتروني" type="email" value={contact.email} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, email: event.target.value } : row))} />
            <Action kind="danger" type="button" onClick={() => setContacts((rows) => rows.filter((_, i) => i !== index))}>حذف</Action>
          </div>)}
          <Action type="button" onClick={() => setContacts((rows) => [...rows, { name: "", phone: "", email: "" }])}>+ إضافة جهة اتصال جديدة</Action>
        </section>
        <div className="supplier-actions">
          <Action kind="secondary" type="button" onClick={reset}>إلغاء</Action>
          <Action type="submit" disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ العميل"}</Action>
        </div>
      </form>
    </Panel>}
    <Panel title="قائمة العملاء" hint={filteredCustomers.length.toLocaleString("ar-EG") + " " + usePageText("العملاء")}>
      <div className="erp-toolbar">
        <Field label="بحث عن عميل"><TextInput value={customerSearch} onChange={(event) => { setCustomerSearch(event.target.value); setCustomerPage(1); }} placeholder="الاسم أو الكود أو الهاتف أو البريد أو العنوان..." /></Field>
        <Field label="حالة العميل"><SelectInput value={customerStatus} onChange={(event) => { setCustomerStatus(event.target.value); setCustomerPage(1); }}><option value="all">كل العملاء</option><option value="active">النشطون</option><option value="inactive">الموقوفون</option></SelectInput></Field>
      </div>
      <DataTable headers={["اسم العميل","الكود","النوع","الهاتف","البريد الإلكتروني","العنوان","بيانات إضافية","تاريخ التسجيل","الرصيد","الحالة","الإجراءات"]}>
        {visibleCustomers.map((party) => <tr key={party.id}>
          <td>{party.n}</td>
          <td>{party.code || "—"}</td>
          <td>{party.kind || "فردي"}</td>
          <td>{party.phone || "—"}</td>
          <td>{party.email || "—"}</td>
          <td>{[party.address1, party.address2, party.district, party.city, party.province, party.country, party.postalCode].filter(Boolean).join("، ") || "—"}</td>
          <td>{[
            party.nationalId ? "الهوية: " + party.nationalId : "",
            party.taxNumber ? "الرقم الضريبي: " + party.taxNumber : "",
            party.commercialRegister ? "السجل التجاري: " + party.commercialRegister : "",
            party.contactName ? "جهة الاتصال: " + party.contactName : "",
            party.notes || "",
            ...Object.values(party.customData || {}).filter(Boolean),
            party.contacts?.length ? "جهات اتصال إضافية: " + party.contacts.length : "",
            party.attachments?.length ? "مرفقات: " + party.attachments.length : ""
          ].filter(Boolean).join(" · ") || "—"}</td>
          <td>{party.createdAt && Number.isFinite(Date.parse(party.createdAt)) ? new Date(party.createdAt).toLocaleDateString("ar-EG") : "—"}</td>
          <td><span style={{color: Number(party.bal) > 0 ? "#dc2626" : Number(party.bal) < 0 ? "#16a34a" : "#667085", fontWeight: 600}}>{formatMoney(party.bal)}</span></td>
          <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
          <td className="erp-actions">
            <Action kind="danger" onClick={() => void removeCustomer(party)}>حذف نهائي</Action>
          </td>
        </tr>)}
        {!visibleCustomers.length && <Empty />}
      </DataTable>
      <div className="erp-form-actions">
        <span className="erp-muted">عرض {visibleCustomers.length.toLocaleString("ar-EG")} من {filteredCustomers.length.toLocaleString("ar-EG")} {usePageText("العملاء")} — 7 سجلات كحد أقصى في الصفحة.</span>
        <Action kind="secondary" type="button" disabled={customerPage <= 1} onClick={() => setCustomerPage((page) => Math.max(1, page - 1))}>السابق</Action>
        <span className="erp-muted">صفحة {customerPage.toLocaleString("ar-EG")} من {customerPageCount.toLocaleString("ar-EG")}</span>
        <Action kind="secondary" type="button" disabled={customerPage >= customerPageCount} onClick={() => setCustomerPage((page) => Math.min(customerPageCount, page + 1))}>التالي</Action>
      </div>
    </Panel>
    </>;
  }

  function InvoiceScreen({ name, initialEditorOpen = false, accessToken = "" }: { name: string; initialEditorOpen?: boolean; accessToken?: string }) {
    const isSaleInvoice = name === "المبيعات" || name === "مرتجع مبيعات";
    const isReturnInvoice = name === "مرتجع مبيعات" || name === "مرتجع مشتريات";
    const editablePrice = isSaleInvoice ? canEditSalePrice : canEditPurchasePrice;
    const getInvoiceCode = (date: string, branchId?: string) => isReturnInvoice ? getReturnCode(date, branchId) : configuredInvoiceCode(
      snapshot,
      name === "المشتريات" ? "purchase" : "sale",
      date,
      branchId
    );
    const getReturnCode = (date: string, branchId?: string) => configuredInvoiceCode(
      snapshot,
      "return",
      date,
      branchId
    );
    return <InvoiceManagementScreen
      name={name as "المبيعات" | "المشتريات" | "مرتجع مبيعات" | "مرتجع مشتريات"}
      initialEditorOpen={initialEditorOpen}
      accessToken={accessToken}
      snapshot={snapshot}
      defaultBranchId={selectedBranchId || activeBranches[0]?.id || ""}
      onCommit={onCommit}
      username={username || ""}
      canEditPrice={editablePrice}
      canEditInvoiceNo={canEditInvoiceNo}
      canEditSalesAccount={isSaleInvoice && canEditSalesAccount}
      enableAccountingDiscount={isSaleInvoice && enableAccountingDiscount}
      allowCreateProductInInvoice={name === "المبيعات" && allowCreateProductInInvoice}
      canEditItemDiscount={isSaleInvoice ? canEditSalesItemDiscount : canApplyPurchaseItemDiscount}
      canEditInvoiceDiscount={isSaleInvoice ? canApplyInvoiceDiscount : canApplyPurchaseInvoiceDiscount}
      enableSalesResponsible={isSaleInvoice && enableSalesResponsible}
      showCustomerPurchaseNumbers={isSaleInvoice && showCustomerPurchaseNumbers}
      allowBelowCostSale={isSaleInvoice && allowBelowCostSale}
      enableMinimumSalePrice={isSaleInvoice && enableMinimumSalePrice}
      enableSettlement={name === "المبيعات" && enableSettlement}
      defaultPaymentAccount={defaultPaymentAccount}
      paymentMethods={paymentMethodsForUI}
      getInvoiceCode={getInvoiceCode}
      getReturnCode={getReturnCode}
      onNavigate={onNavigate}
      userRole={userRole}
      textOverrides={textOverrides}
    />;
  }

  function PurchaseOrderScreen() {
    type DraftLine = { itemId: string; variantId: string; description: string; quantity: string; price: string; discount: string; discountType: "p" | "v"; tax: string; taxId: string; taxIncluded: boolean };
    const configuredTaxes = Array.isArray(preferences.taxRates) ? preferences.taxRates as Array<{id:string;name:string;rate:number;included:boolean}> : [];
    const purchaseSettings = preferences.purchases && typeof preferences.purchases === "object" ? preferences.purchases as Record<string, unknown> : {};
    const defaultTaxId = String((preferences.inventory && typeof preferences.inventory === "object" ? (preferences.inventory as Record<string, unknown>).defaultTaxId : "") || "");
    const defaultTax = configuredTaxes.find((tax) => tax.id === defaultTaxId);
    const initialPurchaseItems = activeItems.filter((item) => isItemAvailableInBranch(snapshot, item, selectedBranchId || activeBranches[0]?.id));
    const blankLine = (): DraftLine => ({ itemId: initialPurchaseItems[0]?.id || "", variantId: "", description: initialPurchaseItems[0]?.n || "", quantity: "1", price: String(initialPurchaseItems[0]?.cost || 0), discount: "0", discountType: "p", tax: String(defaultTax?.rate || 0), taxId: defaultTax?.id || "", taxIncluded: Boolean(defaultTax?.included) });
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingId, setEditingId] = useState("");
    const [partyId, setPartyId] = useState("");
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const purchaseBranchProductList = String(activeBranches.find((branch) => branch.id === branchId)?.productList || "");
    const purchaseBranchPartnerList = String(activeBranches.find((branch) => branch.id === branchId)?.partnerList || "");
    const purchaseItems = activeItems.filter((item) => isItemAvailableInBranch(snapshot, item, branchId));
    const [date, setDate] = useState(today());
    const [code, setCode] = useState("");
    const [editingCode, setEditingCode] = useState(false);
    const [lines, setLines] = useState<DraftLine[]>([blankLine()]);
    const [invoiceDiscount, setInvoiceDiscount] = useState("0");
    const [invoiceDiscountType, setInvoiceDiscountType] = useState<"p" | "v">("p");
    const [notes, setNotes] = useState("");
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const purchaseCustomFields = customPartyFields.filter((field) => ["طلبات الشراء", "أوامر الشراء"].includes(field.entity));
    const [purchaseSearch, setPurchaseSearch] = useState("");
    const [attachments, setAttachments] = useState<PurchaseOrder["attachments"]>([]);
    const [tab, setTab] = useState<"discount" | "store">("discount");
    const [saving, setSaving] = useState(false);
    const [receivingId, setReceivingId] = useState("");
    const suppliers = activeParties.filter((party) => party.c === 0 && isPartyAvailableInBranch(snapshot, party, branchId));
    const nextSequence = snapshot.purchaseOrders.reduce((max, order) => Math.max(max, Number(String(order.code).split("-").pop()) || 0), 0) + 1;
    const nextCode = "P-1-" + String(nextSequence).padStart(6, "0");
    const lineAmounts = lines.map((line) => {
      const gross = Math.max(0, Number(line.quantity) || 0) * Math.max(0, Number(line.price) || 0);
      const discount = line.discountType === "p" ? gross * (Number(line.discount) || 0) / 100 : Number(line.discount) || 0;
      const taxable = Math.max(0, gross - discount);
      return Math.round((line.taxIncluded ? taxable : taxable * (1 + (Number(line.tax) || 0) / 100)) * 100) / 100;
    });
    const subtotal = sum(lineAmounts);
    const invoiceDiscountValue = invoiceDiscountType === "p" ? subtotal * (Number(invoiceDiscount) || 0) / 100 : Number(invoiceDiscount) || 0;
    const total = Math.max(0, subtotal - invoiceDiscountValue);
    const updateLine = (index: number, patch: Partial<DraftLine>) => setLines((old) => old.map((line, i) => i === index ? { ...line, ...patch } : line));
    const reset = () => {
      setEditingId(""); setPartyId(""); setBranchId(activeBranches[0]?.id || ""); setDate(today()); setCode(""); setEditingCode(false);
      setLines([blankLine()]); setInvoiceDiscount("0"); setInvoiceDiscountType("p"); setNotes(""); setCustomValues({}); setAttachments([]);
    };
    const closeEditor = () => {
      setEditorOpen(false);
      reset();
    };
    const addFiles = async (files: FileList | null) => {
      if (!files?.length) return;
      const picked = Array.from(files);
      if (picked.some((file) => file.size > 2 * 1024 * 1024)) return feedback("الحد الأقصى لحجم الملف الواحد 2 ميجابايت.", "error");
      if (attachments.reduce((n, file) => n + file.size, 0) + picked.reduce((n, file) => n + file.size, 0) > 5 * 1024 * 1024) return feedback("إجمالي المرفقات لا يمكن أن يتجاوز 5 ميجابايت.", "error");
      const encoded = await Promise.all(picked.map((file) => new Promise<PurchaseOrder["attachments"][number]>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: String(reader.result || "") });
        reader.onerror = () => reject(new Error("تعذر قراءة أحد المرفقات."));
        reader.readAsDataURL(file);
      })));
      setAttachments((old) => [...old, ...encoded]);
    };
    const receive = async (order: PurchaseOrder) => {
      if (order.status !== "أمر شراء" || order.convertedInvoiceId) return;
      if (!window.confirm("استلام أمر الشراء " + order.code + " وإنشاء فاتورة مشتريات وتحديث المخزون؟")) return;
      setReceivingId(order.id);
      const ok = await run("purchaseOrder.receive", { purchaseOrderId: order.id });
      setReceivingId("");
      if (ok) feedback("تم استلام أمر الشراء وإنشاء فاتورة المشتريات وتحديث المخزون وحساب المورد.");
    };
    const editOrder = (order: PurchaseOrder) => {
      if (order.status === "مستلم" || order.convertedInvoiceId) return;
      setEditingId(order.id); setPartyId(order.partyId); setBranchId(order.branchId); setDate(order.date);
      setCode(order.code); setEditingCode(true); setInvoiceDiscount(String(order.invoiceDiscount || 0));
      setInvoiceDiscountType(order.invoiceDiscountType); setNotes(order.notes || ""); setCustomValues(order.customData || {}); setAttachments(order.attachments || []);
      setLines(order.lines.map((line) => ({
        itemId: line.itemId, variantId: line.variantId || "", description: line.description || "",
        quantity: String(line.quantity), price: String(line.price), discount: String(line.discount || 0),
        discountType: line.discountType, tax: String(line.tax || 0), taxId: line.taxId || "",
        taxIncluded: Boolean(line.taxIncluded)
      })));
      setEditorOpen(true);
      feedback("تم تحميل أمر الشراء للتعديل.");
    };
    const deleteOrder = async (order: PurchaseOrder) => {
      if (order.status === "مستلم" || order.convertedInvoiceId) return;
      if (!window.confirm("حذف أمر الشراء " + order.code + "؟ لا يمكن التراجع عن الحذف.")) return;
      setReceivingId(order.id);
      const ok = await run("purchaseOrder.delete", { purchaseOrderId: order.id });
      setReceivingId("");
      if (ok) {
        if (editingId === order.id) closeEditor();
        feedback("تم حذف أمر الشراء.");
      }
    };
    const save = async (event: FormEvent, status: PurchaseOrder["status"]) => {
      event.preventDefault();
      if (!partyId) return feedback("اختر المورد.", "error");
      if (!branchId) return feedback("اختر المستودع.", "error");
      if (!lines.length || lines.some((line) => !line.itemId || !purchaseItems.some((item) => item.id === line.itemId) || Number(line.quantity) <= 0 || Number(line.price) < 0 || (activeItems.find((item) => item.id === line.itemId)?.variants?.length && !line.variantId))) return feedback("راجع المنتجات والكميات والأسعار وحدد المقاس واللون للمنتجات التي لها متغيرات.", "error");
      if (lines.some((line, index) => (line.discountType === "p" ? Number(line.discount) > 100 : Number(line.discount) > Number(line.quantity) * Number(line.price)))) return feedback("خصم أحد البنود أكبر من قيمته.", "error");
      if (Number(invoiceDiscount) < 0 || invoiceDiscountValue > subtotal) return feedback("خصم الفاتورة لا يمكن أن يتجاوز الإجمالي.", "error");
      setSaving(true);
      const purchaseOrder: PurchaseOrder = {
        id: editingId || makeId(), code: (code.trim() || nextCode), partyId, branchId, date,
        lines: lines.map((line, index) => ({
          itemId: line.itemId, ...(line.variantId ? { variantId: line.variantId } : {}), description: line.description, quantity: Number(line.quantity), price: Number(line.price),
          discount: Number(line.discount) || 0, discountType: line.discountType, tax: Number(line.tax) || 0, ...(line.taxId && line.taxId !== "legacy-14" ? { taxId: line.taxId } : {}), taxIncluded: line.taxIncluded, total: lineAmounts[index]
        })),
        subtotal: Math.round(subtotal * 100) / 100, invoiceDiscount: Number(invoiceDiscount) || 0,
        invoiceDiscountType, total: Math.round(total * 100) / 100, notes, customData: customValues, attachments, status,
        createdAt: editingId ? snapshot.purchaseOrders.find((order) => order.id === editingId)?.createdAt || new Date().toISOString() : new Date().toISOString()
      };
      const ok = await run("purchaseOrder.save", { purchaseOrder });
      setSaving(false);
      if (ok) {
        feedback(purchaseSettings.requireApproval === true ? "تم الحفظ وإرسال طلب الشراء للاعتماد." : status + " محفوظ بنجاح.");
        reset();
        setEditorOpen(false);
      }
    };
    return <div className="rrr-invoice-ui" dir="rtl">
      <section className="rrr-invoice-list">
        <div className="rrr-invoice-toolbar">
          <div className="rrr-invoice-toolbar-actions">
            <Action onClick={() => { reset(); setEditorOpen(true); }}>＋ إضافة طلب شراء</Action>
          </div>
          <div className="rrr-invoice-breadcrumb"><span>الرئيسية</span><i>‹</i><span>المشتريات</span><i>‹</i><b>طلبات الشراء</b></div>
        </div>
        <div className="rrr-invoice-heading">
          <div><h2>طلبات وأوامر الشراء</h2><p>طلبات الشراء المسجلة فعليًا، ويمكن فتح الطلب للتعديل أو استلامه وتحويله إلى فاتورة مشتريات.</p></div>
          <div className="rrr-invoice-heading-count"><b>{snapshot.purchaseOrders.length}</b><span>طلب / أمر شراء</span></div>
        </div>
        <Field label="بحث في طلبات وأوامر الشراء"><input value={purchaseSearch} onChange={(event) => setPurchaseSearch(event.target.value)} placeholder="رقم الطلب أو اسم المورد أو قيمة حقل إضافي" /></Field>
        <div className="rrr-invoice-table-wrap">
          <table className="rrr-invoice-table">
            <thead><tr><th>الإجراءات</th><th>الحالة</th><th>التاريخ</th><th>الإجمالي</th><th>رقم الطلب / المورد</th></tr></thead>
            <tbody>
              {snapshot.purchaseOrders.filter((order) => {
                const supplier = snapshot.parties.find((party) => party.id === order.partyId);
                return [order.code, supplier?.n || "", order.notes || "", ...Object.values(order.customData || {})].join(" ").toLowerCase().includes(purchaseSearch.trim().toLowerCase());
              }).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((order) => {
                const linkedInvoice = order.convertedInvoiceId ? snapshot.docs.find((doc) => doc.id === order.convertedInvoiceId) : undefined;
                const supplierName = snapshot.parties.find((party) => party.id === order.partyId)?.n || "—";
                const branchName = snapshot.branches.find((branch) => branch.id === order.branchId)?.n || "—";
                return <tr key={order.id}>
                  <td><div className="rrr-invoice-row-actions">
                    {linkedInvoice
                      ? <span>{linkedInvoice.code || "فاتورة مشتريات"}</span>
                      : order.status === "مستلم"
                        ? <span>تم الاستلام</span>
                        : <>
                          {order.status === "أمر شراء" && <Action disabled={receivingId === order.id} onClick={() => void receive(order)}>{receivingId === order.id ? "جارٍ الاستلام..." : "استلام وإنشاء فاتورة"}</Action>}
                          <Action kind="secondary" disabled={receivingId === order.id} onClick={() => editOrder(order)}>تعديل</Action>
                          <Action kind="danger" disabled={receivingId === order.id} onClick={() => void deleteOrder(order)}>حذف</Action>
                        </>}
                  </div></td>
                  <td><span className={"rrr-invoice-badge " + (order.status === "مستلم" ? "success" : "")}>{order.status}</span></td>
                  <td>{dateText(order.date)}</td>
                  <td><b>{formatMoney(order.total)}</b></td>
                  <td><b>{order.code}</b><small style={{display:"block",marginTop:4,color:"#6b7280"}}>{supplierName} · {branchName} · {order.lines.length} بند</small></td>
                </tr>;
              })}
              {!snapshot.purchaseOrders.length && <tr><td className="rrr-invoice-empty" colSpan={5}>لا توجد طلبات شراء مسجلة. اضغط «إضافة طلب شراء» لبدء طلب جديد.</td></tr>}
            </tbody>
          </table>
        </div>
        {messageBox()}
      </section>

      {editorOpen && <div className="rrr-invoice-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeEditor(); }}>
        <section className="rrr-invoice-modal wide" role="dialog" aria-modal="true" aria-label={editingId ? "تعديل طلب الشراء" : "إضافة طلب شراء"}>
          <header className="rrr-invoice-modal-head">
            <div><h2>{editingId ? "تعديل طلب الشراء" : "إضافة طلب شراء"}</h2><p>أدخل بيانات المورد والمنتجات، ثم احفظ الطلب أو أمر الشراء.</p></div>
            <button type="button" className="rrr-invoice-close" aria-label="إغلاق" onClick={closeEditor}>×</button>
          </header>
          <form onSubmit={(event) => void save(event, "أمر شراء")} className="rrr-invoice-editor">
            <div className="erp-form-grid">
              <Field label="الرقم"><div className="erp-inline-fields"><TextInput value={code || nextCode} readOnly={!editingCode} onChange={(e) => setCode(e.target.value)} dir="ltr" /><Action type="button" kind="secondary" onClick={() => { setEditingCode(true); setCode(code || nextCode); }}>تعديل</Action></div></Field>
              <Field label="تاريخ الإصدار"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
              <Field label="المورد *"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر المورد</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.n}</option>)}</SelectInput></Field>
              <Field label="المستودع"><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)} required>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            </div>
            <Panel title="الحقول الإضافية"><CustomFieldsEditor fields={purchaseCustomFields.map((field) => ({ ...field, required: false }))} value={customValues} onChange={setCustomValues} /></Panel>
            <Panel title="بنود طلب الشراء">
              <div className="erp-purchase-lines"><DataTable headers={["المنتج *", "المقاس / اللون", "الوصف", "الكمية", "السعر", "الخصم", "الضريبة", "الإجمالي", ""]}>
                {lines.map((line, index) => {
                  return <tr key={index}>
                    <td><SelectInput value={line.itemId} onChange={(e) => { const selected = activeItems.find((entry) => entry.id === e.target.value); const firstVariant = selected?.variants?.find((variant) => !variant.off); updateLine(index, { itemId: e.target.value, variantId: firstVariant?.id || "", description: selected?.n || "", price: String(firstVariant?.cost ?? selected?.cost ?? 0) }); }}><option value="">اختر منتجًا</option>{purchaseItems.map((entry) => <option key={entry.id} value={entry.id}>{entry.n} · {entry.code}</option>)}</SelectInput></td>
                    <td>{(() => { const selected = activeItems.find((entry) => entry.id === line.itemId); return selected?.variants?.length ? <SelectInput value={line.variantId} onChange={(event) => { const variant = selected.variants?.find((entry) => entry.id === event.target.value); updateLine(index, { variantId: event.target.value, price: String(variant?.cost ?? 0) }); }}><option value="">اختر المقاس واللون</option>{selected.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{variant.color} · {variant.size} · {variant.model || ""}</option>)}</SelectInput> : "—"; })()}</td>
                    <td><TextInput value={line.description} onChange={(e) => updateLine(index, { description: e.target.value })} /></td>
                    <td><TextInput type="number" min="0.001" step="any" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} /></td>
                    <td><TextInput type="number" min="0" step="0.01" value={line.price} disabled={!canEditPurchasePrice} onChange={(e) => updateLine(index, { price: e.target.value })} /></td>
                    <td>{canApplyPurchaseItemDiscount ? <div className="erp-inline-fields"><TextInput type="number" min="0" step="0.01" value={line.discount} onChange={(e) => updateLine(index, { discount: e.target.value })} /><SelectInput value={line.discountType} onChange={(e) => updateLine(index, { discountType: e.target.value as "p" | "v" })}><option value="p">%</option><option value="v">ج.م</option></SelectInput></div> : "—"}</td>
                    <td><SelectInput value={line.taxId} onChange={(e) => { const tax = configuredTaxes.find((entry) => entry.id === e.target.value); updateLine(index, { taxId: tax?.id || "", tax: e.target.value === "legacy-14" ? "14" : String(tax?.rate || 0), taxIncluded: Boolean(tax?.included) }); }}>{configuredTaxes.length ? <><option value="">بدون ضريبة</option>{configuredTaxes.map((tax) => <option key={tax.id} value={tax.id}>{tax.name} · {tax.rate}%{tax.included ? " · شاملة" : ""}</option>)}</> : <><option value="">بدون ضريبة</option><option value="legacy-14">14% (افتراضي)</option></>}</SelectInput></td>
                    <td>{formatMoney(lineAmounts[index] || 0)}</td>
                    <td><Action type="button" kind="danger" disabled={lines.length === 1} onClick={() => setLines((old) => old.filter((_, i) => i !== index))}>×</Action></td>
                  </tr>;
                })}
              </DataTable></div>
              <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setLines((old) => [...old, blankLine()])}>+ إضافة منتج</Action></div>
              <div className="erp-invoice-totals">
                <div><span>الإجمالي الفرعي</span><b>{formatMoney(subtotal)}</b></div>
                <div><span>خصم الفاتورة</span><b>{formatMoney(invoiceDiscountValue)}</b></div>
                <div className="grand"><span>الإجمالي</span><strong>{formatMoney(total)}</strong></div>
              </div>
            </Panel>
            <Panel title="تفاصيل إضافية">
              <div className="erp-tabs">
                <button type="button" className={tab === "discount" ? "active" : ""} onClick={() => setTab("discount")}>الخصم</button>
                <button type="button" className={tab === "store" ? "active" : ""} onClick={() => setTab("store")}>المستودع</button>
              </div>
              {tab === "discount" ? (canApplyPurchaseInvoiceDiscount ? <div className="erp-form-grid"><Field label="الخصم على مستوى الفاتورة"><div className="erp-inline-fields"><TextInput type="number" min="0" step="0.01" value={invoiceDiscount} onChange={(e) => setInvoiceDiscount(e.target.value)} /><SelectInput value={invoiceDiscountType} onChange={(e) => setInvoiceDiscountType(e.target.value as "p" | "v")}><option value="p">%</option><option value="v">ج.م</option></SelectInput></div></Field></div> : <p className="erp-muted">خصم الفاتورة معطل من الإعدادات.</p>) : <div className="erp-form-grid"><Field label="المستودع"><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field></div>}
              <div className="erp-form-grid">
                <Field label="الملاحظات"><textarea className="erp-textarea" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                <Field label="المرفقات"><div className="erp-upload"><label>اضغط لاختيار الملفات<input type="file" multiple onChange={(e) => { void addFiles(e.target.files); e.currentTarget.value = ""; }} /></label>{attachments.map((file, index) => <div key={index}>{file.name}<Action type="button" kind="danger" onClick={() => setAttachments((old) => old.filter((_, i) => i !== index))}>حذف</Action></div>)}</div></Field>
              </div>
            </Panel>
            <div className="rrr-invoice-modal-footer">
              <Action kind="secondary" type="button" onClick={closeEditor}>{editingId ? "إلغاء التعديل" : "إلغاء"}</Action>
              <Action kind="secondary" type="button" disabled={saving} onClick={(event) => { const form = event.currentTarget.closest("form"); if (form) void save({ preventDefault: () => undefined } as FormEvent, "طلب شراء"); }}>حفظ كطلب شراء</Action>
              <Action type="submit" disabled={saving}>{saving ? "جارٍ الحفظ..." : purchaseSettings.requireApproval === true ? "حفظ وإرسال للاعتماد" : editingId ? "حفظ تعديلات أمر الشراء" : "حفظ كأمر شراء"}</Action>
            </div>
          </form>
        </section>
      </div>}
    </div>;
  }

  function QuotesScreen() {
    type QuoteAttachment = { name: string; type: string; size: number; dataUrl: string };
    const quotePreferences = snapshot.systemSettings.preferences || {};
    const quoteCustomFields = customPartyFields.filter((field) => ["عروض الأسعار", "أوامر البيع"].includes(field.entity));
    const quoteSalesSettings = quotePreferences.sales && typeof quotePreferences.sales === "object"
      ? quotePreferences.sales as Record<string, unknown>
      : {};
    const quoteTaxRates = (Array.isArray(quotePreferences.taxRates) ? quotePreferences.taxRates : []) as Array<{ id: string; name: string; rate: number; included: boolean }>;
    const quoteInventorySettings = quotePreferences.inventory && typeof quotePreferences.inventory === "object"
      ? quotePreferences.inventory as Record<string, unknown>
      : {};
    const requestedDefaultQuoteTaxId = String(quoteInventorySettings.defaultTaxId || "");
    const defaultQuoteTaxId = quoteTaxRates.some((tax) => tax.id === requestedDefaultQuoteTaxId) ? requestedDefaultQuoteTaxId : "";
    const defaultQuoteTax = quoteTaxRates.find((tax) => tax.id === defaultQuoteTaxId);
    const canApplyQuoteItemDiscount = quoteSalesSettings.itemDiscount !== false;
    const [mode, setMode] = useState<"list" | "create" | "edit" | "view" | "convert">("list");
    const [selectedId, setSelectedId] = useState("");
    const [search, setSearch] = useState("");
    const [filterStatus, setFilterStatus] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [actionMenuId, setActionMenuId] = useState("");
    const [pageNumber, setPageNumber] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [partyId, setPartyId] = useState("");
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const quoteBranchProductList = String(activeBranches.find((branch) => branch.id === branchId)?.productList || "");
    const quoteBranchPartnerList = String(activeBranches.find((branch) => branch.id === branchId)?.partnerList || "");
    const quoteItems = activeItems.filter((item) => isItemAvailableInBranch(snapshot, item, branchId));
    const [quoteCode, setQuoteCode] = useState("");
    const [quoteDate, setQuoteDate] = useState(today());
    const [validUntil, setValidUntil] = useState("");
    const [notes, setNotes] = useState("");
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const [discountPercent, setDiscountPercent] = useState("0");
    const [bottomTab, setBottomTab] = useState<"discount" | "warehouse">("discount");
    const [warehouseMode, setWarehouseMode] = useState<"single" | "per-item">("single");
    const initialQuoteItems = activeItems.filter((item) => isItemAvailableInBranch(snapshot, item, selectedBranchId || activeBranches[0]?.id));
    const [itemId, setItemId] = useState(initialQuoteItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [selectedUnitId, setSelectedUnitId] = useState("base");
    const [quoteBarcodeInput, setQuoteBarcodeInput] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [price, setPrice] = useState("");
    const [lineDescription, setLineDescription] = useState("");
    const [lineDiscount, setLineDiscount] = useState("0");
    const [lineDiscountType, setLineDiscountType] = useState<"p" | "v">("p");
    const [lineTaxId, setLineTaxId] = useState(defaultQuoteTaxId);
    const [lineBranchId, setLineBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [cart, setCart] = useState<InvoiceLine[]>([]);
    const [attachments, setAttachments] = useState<QuoteAttachment[]>([]);
    const [invoicePay, setInvoicePay] = useState("-1");
    const [invoiceDate, setInvoiceDate] = useState(today());
    const [conversionCart, setConversionCart] = useState<InvoiceLine[]>([]);
    const selected = snapshot.quotes.find((quote) => quote.id === selectedId) || null;
    const conversionGross = Math.round(sum(conversionCart.map((line) => Number(line.q) * Number(line.p))) * 100) / 100;
    const conversionLineDiscount = Math.round(sum(conversionCart.map((line) => {
      const base = Number(line.q) * Number(line.p);
      return line.discountType === "p" ? base * Number(line.discount || 0) / 100 : Number(line.discount || 0);
    })) * 100) / 100;
    const conversionInvoiceDiscount = Number(selected?.invoiceDiscountAmount ?? Math.max(0, Number(selected?.disc || 0) - conversionLineDiscount));
    const conversionTaxParts = conversionCart.reduce((result, line) => {
      const base = Math.max(0, Number(line.q) * Number(line.p) - (line.discountType === "p" ? Number(line.q) * Number(line.p) * Number(line.discount || 0) / 100 : Number(line.discount || 0)));
      const baseTotal = Math.max(0, conversionGross - conversionLineDiscount);
      const taxable = Math.max(0, base - (baseTotal > 0 ? conversionInvoiceDiscount * base / baseTotal : 0));
      const rate = Math.max(0, Number(line.taxRate || 0));
      const tax = rate > 0 ? (line.taxIncluded ? taxable * rate / (100 + rate) : taxable * rate / 100) : 0;
      return { tax: result.tax + tax, included: result.included + (line.taxIncluded ? tax : 0) };
    }, { tax: 0, included: 0 });
    const conversionTax = Math.round(conversionTaxParts.tax * 100) / 100;
    const conversionIncludedTax = Math.round(conversionTaxParts.included * 100) / 100;
    const conversionDiscount = Math.round((conversionLineDiscount + conversionInvoiceDiscount) * 100) / 100;
    const conversionTotal = Math.round(Math.max(0, conversionGross - conversionDiscount + conversionTax - conversionIncludedTax) * 100) / 100;

    const activeCustomer = activeParties.filter((party) => party.c === 1 && isPartyAvailableInBranch(snapshot, party, branchId));
    const currentItem = quoteItems.find((item) => item.id === itemId);
    const currentVariant = currentItem?.variants?.find((variant) => variant.id === variantId && !variant.off);
    const currentUnit = selectedUnitId === "base" ? undefined : currentItem?.units?.find((unit) => unit.id === selectedUnitId);
    const currentUnitFactor = Number(currentUnit?.conversionFactor || 1);
    const currentUnitPrice = currentUnit?.price ?? Number(currentVariant?.price ?? currentItem?.price ?? 0) * currentUnitFactor;
    const scanQuoteBarcode = () => {
      const code = quoteBarcodeInput.trim();
      if (!code) return;
      const unitMatch = quoteItems.flatMap((item) => (item.units || []).map((unit) => ({ item, unit }))).find((entry) => entry.unit.barcode === code);
      const variantMatch = quoteItems.flatMap((item) => (item.variants || []).map((variant) => ({ item, variant }))).find((entry) => entry.variant.bar === code);
      const baseMatch = quoteItems.find((item) => item.bar === code);
      if (unitMatch) {
        setItemId(unitMatch.item.id); setVariantId(""); setSelectedUnitId(unitMatch.unit.id); setPrice(""); setQuoteBarcodeInput("");
      } else if (variantMatch) {
        setItemId(variantMatch.item.id); setVariantId(variantMatch.variant.id); setSelectedUnitId("base"); setPrice(""); setQuoteBarcodeInput("");
      } else if (baseMatch) {
        setItemId(baseMatch.id); setVariantId(""); setSelectedUnitId("base"); setPrice(""); setQuoteBarcodeInput("");
      } else feedback("الباركود غير مسجل ضمن المنتجات أو وحداتها.", "error");
    };
    const gross = Math.round(sum(cart.map((line) => Number(line.q) * Number(line.p))) * 100) / 100;
    const lineDiscountAmount = (line: InvoiceLine) => {
      const base = Number(line.q) * Number(line.p);
      const value = Number(line.discount || 0);
      return line.discountType === "p" ? base * value / 100 : value;
    };
    const lineDiscountTotal = Math.round(sum(cart.map(lineDiscountAmount)) * 100) / 100;
    const discountBase = Math.max(0, gross - lineDiscountTotal);
    const percentValue = Number(discountPercent) || 0;
    const invoiceDiscountValue = canApplyInvoiceDiscount
      ? Math.round((discountBase * percentValue / 100) * 100) / 100
      : mode === "edit" && selected
        ? Math.max(0, Number(selected.invoiceDiscountAmount ?? (selected.disc - lineDiscountTotal)) || 0)
        : 0;
    const appliedDiscount = Math.round((lineDiscountTotal + invoiceDiscountValue) * 100) / 100;
    let quoteTaxAmount = 0;
    let quoteIncludedTaxAmount = 0;
    cart.forEach((line) => {
      const lineBase = Math.max(0, Number(line.q) * Number(line.p) - lineDiscountAmount(line));
      const invoiceDiscountShare = discountBase > 0 ? invoiceDiscountValue * lineBase / discountBase : 0;
      const taxable = Math.max(0, lineBase - invoiceDiscountShare);
      const rate = Math.max(0, Number(line.taxRate || 0));
      const tax = rate > 0
        ? (line.taxIncluded ? taxable * rate / (100 + rate) : taxable * rate / 100)
        : 0;
      quoteTaxAmount += tax;
      if (line.taxIncluded) quoteIncludedTaxAmount += tax;
    });
    quoteTaxAmount = Math.round(quoteTaxAmount * 100) / 100;
    quoteIncludedTaxAmount = Math.round(quoteIncludedTaxAmount * 100) / 100;
    const net = Math.max(0, Math.round((gross - appliedDiscount + quoteTaxAmount - quoteIncludedTaxAmount) * 100) / 100);
    const visibleQuotes = snapshot.quotes.filter((quote) => {
      const party = snapshot.parties.find((entry) => entry.id === quote.partyId);
      const searchable = [quote.code, party?.n || "", quote.status, quote.invoiceRef || "", ...Object.values(quote.customData || {})].join(" ").toLowerCase();
      return searchable.includes(search.toLowerCase()) && (!filterStatus || quote.status === filterStatus);
    }).slice().sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)));
    const pageCount = Math.max(1, Math.ceil(visibleQuotes.length / pageSize));
    const currentPage = Math.min(pageNumber, pageCount);
    const pagedQuotes = visibleQuotes.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    const nextCode = () => {
      const suffix = makeId().replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase();
      return "QT-" + today().slice(0, 4) + "-" + suffix;
    };
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "عميل غير موجود";
    const branchName = (id: string) => snapshot.branches.find((branch) => branch.id === id)?.n || "—";
    const lineItem = (line: InvoiceLine) => snapshot.items.find((item) => item.id === line.itemId);
    const lineVariant = (line: InvoiceLine) => lineItem(line)?.variants?.find((variant) => variant.id === line.variantId);
    const quoteStatusText = (status: string) =>
      status === "أمر بيع" ? "أمر بيع" : status === "محول إلى فاتورة" ? "محول إلى فاتورة" : status === "ملغي" ? "ملغي" : "عرض سعر";
    const quoteStatusClass = (status: string) =>
      status === "محول إلى فاتورة" ? "quote-status quote-status--converted" :
      status === "أمر بيع" ? "quote-status quote-status--order" :
      status === "ملغي" ? "quote-status quote-status--cancelled" : "quote-status quote-status--open";
    const quoteTaxName = (line: InvoiceLine) => quoteTaxRates.find((tax) => tax.id === line.taxId)?.name || "بدون ضريبة";
    const setQuoteBranch = (nextBranchId: string) => {
      setBranchId(nextBranchId);
      setLineBranchId(nextBranchId);
      if (warehouseMode === "single") {
        setCart((old) => old.map((line) => ({ ...line, branchId: nextBranchId })));
      }
    };
    const closeModal = () => { setMode("list"); setActionMenuId(""); };
    const beginCreate = () => {
      const defaultBranch = activeBranches[0]?.id || "";
      setSelectedId(""); setPartyId(""); setBranchId(defaultBranch); setQuoteCode(nextCode()); setQuoteDate(today());
      setValidUntil(""); setNotes(""); setCustomValues({}); setDiscountPercent("0"); setBottomTab("discount"); setWarehouseMode("single");
      setItemId(activeItems[0]?.id || ""); setVariantId(""); setSelectedUnitId("base"); setQuoteBarcodeInput(""); setQuantity("1"); setPrice(""); setLineDescription("");
      setLineDiscount("0"); setLineDiscountType("p"); setLineTaxId(defaultQuoteTaxId); setLineBranchId(defaultBranch);
      setCart([]); setAttachments([]);
      setMode("create");
    };
    const openQuote = (quote: SalesQuote) => { setSelectedId(quote.id); setMode("view"); setActionMenuId(""); };
    const beginEdit = (quote: SalesQuote) => {
      if (!["مفتوح", "أمر بيع"].includes(quote.status) || quote.invoiceRef) return feedback("لا يمكن تعديل عرض سعر أو أمر بيع تم تحويله أو إلغاؤه.", "error");
      const baseAfterLineDiscount = Math.max(0, sum(quote.cart.map((line) => line.q * line.p - lineDiscountAmount(line))));
      const globalDiscount = Number(quote.invoiceDiscountAmount ?? Math.max(0, quote.disc - sum(quote.cart.map(lineDiscountAmount))));
      setSelectedId(quote.id); setPartyId(quote.partyId); setBranchId(quote.branchId); setQuoteCode(quote.code); setQuoteDate(quote.date);
      setValidUntil(quote.validUntil || ""); setNotes(quote.notes || ""); setCustomValues(quote.customData || {});
      setDiscountPercent(String(baseAfterLineDiscount > 0 ? Math.round((globalDiscount / baseAfterLineDiscount) * 10000) / 100 : 0));
      setBottomTab("discount"); setWarehouseMode(quote.warehouseMode || (quote.cart.some((line) => line.branchId && line.branchId !== quote.branchId) ? "per-item" : "single"));
      setCart(quote.cart.map((line) => ({ ...line })));
      setAttachments(Array.isArray(quote.attachments) ? quote.attachments.map((file) => ({ ...file })) : []);
      setItemId(activeItems[0]?.id || ""); setVariantId(""); setSelectedUnitId("base"); setQuoteBarcodeInput(""); setQuantity("1"); setPrice(""); setLineDescription("");
      setLineDiscount("0"); setLineDiscountType("p"); setLineTaxId(defaultQuoteTaxId); setLineBranchId(quote.branchId);
      setMode("edit"); setActionMenuId("");
    };
    const addLine = () => {
      if (!itemId || !currentItem) return feedback("اختر المنتج أولًا.", "error");
      if (currentItem.variants?.length && !currentVariant) return feedback("اختر المقاس واللون للمنتج أولًا.", "error");
      const q = Number(quantity);
      const p = canEditSalePrice && price.trim() ? Number(price) : currentUnitPrice;
      const selectedBranchId = warehouseMode === "per-item" ? lineBranchId : branchId;
      if (!selectedBranchId || !activeBranches.some((entry) => entry.id === selectedBranchId)) return feedback("اختر فرعًا نشطًا للبند.", "error");
      if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p < 0) return feedback("تحقق من الكمية والسعر.", "error");
      const selectedTax = quoteTaxRates.find((tax) => tax.id === lineTaxId);
      if (lineTaxId && !selectedTax) return feedback("الضريبة المحددة غير موجودة في إعدادات النظام.", "error");
      const rawLineDiscount = Number(lineDiscount) || 0;
      const rowGross = q * p;
      const rowDiscount = lineDiscountType === "p" ? rowGross * rawLineDiscount / 100 : rawLineDiscount;
      if (!Number.isFinite(rawLineDiscount) || rawLineDiscount < 0 || rowDiscount > rowGross + 0.01) return feedback("خصم البند غير صحيح.", "error");
      if (!canApplyQuoteItemDiscount && rawLineDiscount > 0) return feedback("خصم البنود معطل حسب إعدادات النظام.", "error");
      const newLine: InvoiceLine = {
        itemId,
        ...(variantId ? { variantId } : {}),
        q, p,
        cost: Number(currentVariant?.cost ?? currentItem.cost ?? 0) * currentUnitFactor,
        description: lineDescription.trim() || currentItem.n,
        unit: currentUnit?.name || currentItem.unit || "—",
        unitId: currentUnit?.id || "base",
        unitFactor: currentUnitFactor,
        unitBarcode: currentUnit?.barcode || currentItem.bar || "",
        discount: canApplyQuoteItemDiscount ? rawLineDiscount : 0,
        discountType: lineDiscountType,
        taxId: selectedTax?.id || "",
        taxRate: Number(selectedTax?.rate || 0),
        taxIncluded: Boolean(selectedTax?.included),
        branchId: selectedBranchId
      };
      const rowKey = (line: InvoiceLine) =>
        line.itemId + "::" + String(line.variantId || "") + "::" + String(line.unitId || "base") + "::" + String(line.branchId || branchId);
      setCart((old) => {
        const existing = old.find((line) => rowKey(line) === rowKey(newLine));
        if (existing) return old.map((line) => rowKey(line) === rowKey(newLine) ? { ...line, q: Number(line.q) + q, p } : line);
        return [...old, newLine];
      });
      setQuantity("1"); setPrice(""); setLineDescription(""); setLineDiscount("0"); setLineTaxId(defaultQuoteTaxId);
    };
    const addQuoteAttachments = async (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);
      if (!files.length) return;
      if (files.some((file) => file.size > 2 * 1024 * 1024) ||
          attachments.reduce((total, file) => total + file.size, 0) + files.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت ومجموع المرفقات 5 ميجابايت.", "error");
        event.target.value = "";
        return;
      }
      try {
        const loaded = await Promise.all(files.map((file) => new Promise<QuoteAttachment>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: String(reader.result || "") });
          reader.onerror = () => reject(new Error("تعذر قراءة أحد المرفقات."));
          reader.readAsDataURL(file);
        })));
        setAttachments((old) => [...old, ...loaded]);
      } catch (error) {
        feedback(error instanceof Error ? error.message : "تعذر تحميل المرفق.", "error");
      } finally {
        event.target.value = "";
      }
    };
    const persistQuote = async (status: "مفتوح" | "أمر بيع") => {
      if (!partyId || !activeCustomer.some((party) => party.id === partyId)) return feedback("اختر عميلًا نشطًا من سجل العملاء.", "error");
      if (!branchId || !activeBranches.some((branch) => branch.id === branchId)) return feedback("اختر فرعًا نشطًا.", "error");
      if (!quoteCode.trim()) return feedback("رقم عرض السعر مطلوب.", "error");
      if (!quoteDate || (validUntil && validUntil < quoteDate)) return feedback("تاريخ الصلاحية لا يمكن أن يسبق تاريخ الإصدار.", "error");
      if (!cart.length) return feedback("أضف منتجًا واحدًا على الأقل.", "error");
      if (cart.some((line) => !lineItem(line) || !activeBranches.some((branch) => branch.id === String(line.branchId || branchId)))) {
        return feedback("يوجد منتج أو فرع غير متاح في بنود العرض.", "error");
      }
      if (canApplyInvoiceDiscount && (!Number.isFinite(percentValue) || percentValue < 0 || percentValue > 100)) {
        return feedback("نسبة الخصم يجب أن تكون بين 0 و100٪.", "error");
      }
      if (canApplyQuoteItemDiscount === false && lineDiscountTotal > 0) return feedback("خصم البنود معطل حسب إعدادات النظام.", "error");
      if (appliedDiscount < 0 || appliedDiscount > gross + 0.01) return feedback("قيمة الخصم أكبر من إجمالي البنود.", "error");
      if (net <= 0) return feedback("إجمالي عرض السعر يجب أن يكون أكبر من صفر.", "error");
      const editingExistingOrder = mode === "edit" && selected?.status === "أمر بيع";
      if (status === "أمر بيع" && validUntil && validUntil < today() && !editingExistingOrder) {
        return feedback("انتهت صلاحية العرض؛ لا يمكن حفظه كأمر بيع جديد.", "error");
      }
      const quote: SalesQuote = {
        id: mode === "edit" && selected ? selected.id : makeId(),
        code: quoteCode.trim(),
        partyId, branchId,
        cart: cart.map((line) => ({ ...line, branchId: String(line.branchId || branchId) })),
        disc: appliedDiscount,
        invoiceDiscountAmount: invoiceDiscountValue,
        taxAmount: quoteTaxAmount,
        taxIncludedAmount: quoteIncludedTaxAmount,
        total: net,
        date: quoteDate,
        validUntil: validUntil || undefined,
        notes: notes.trim(),
        customData: customValues,
        attachments,
        warehouseMode,
        discountApprovedBy: mode === "edit" && selected?.discountApprovedBy
          ? selected.discountApprovedBy
          : (["admin", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(String(userRole || "").toLowerCase()) ? (username || userRole || "") : ""),
        createdBy: mode === "edit" ? selected?.createdBy : (username || ""),
        status,
        createdAt: mode === "edit" && selected ? selected.createdAt : new Date().toISOString()
      };
      if (!(await run("quote.save", { quote }))) return;
      setSelectedId(quote.id); setMode("view"); setActionMenuId("");
      feedback(status === "أمر بيع" ? "تم حفظ أمر البيع بنجاح." : mode === "edit" ? "تم حفظ تعديلات عرض السعر." : "تم حفظ عرض السعر بنجاح.");
    };
    const saveQuote = async (event: FormEvent) => {
      event.preventDefault();
      await persistQuote(mode === "edit" && selected?.status === "أمر بيع" ? "أمر بيع" : "مفتوح");
    };
    const updateQuoteStatus = async (quote: SalesQuote, status: "مفتوح" | "أمر بيع") => {
      if (quote.invoiceRef || quote.status === "محول إلى فاتورة") return feedback("لا يمكن تغيير حالة عرض سعر تم تحويله إلى فاتورة.", "error");
      if (quote.status === "ملغي") return feedback("لا يمكن تغيير حالة عرض سعر ملغي.", "error");
      if (quote.validUntil && quote.validUntil < today()) return feedback("انتهت صلاحية العرض ولا يمكن تحويله إلى أمر بيع أو إعادته كعرض سعر مفتوح.", "error");
      const ok = await run("quote.save", { quote: { ...quote, status } });
      if (ok) {
        setSelectedId(quote.id); setMode("view"); setActionMenuId("");
        feedback(status === "أمر بيع" ? "تم تحويل العرض إلى أمر بيع دون ترحيل المخزون أو الحسابات." : "تم حفظ المستند كعرض سعر.");
      }
    };
    const beginConvert = (quote: SalesQuote) => {
      if (quote.invoiceRef || quote.status === "محول إلى فاتورة") return feedback("عرض السعر تم تحويله بالفعل.", "error");
      if (!["مفتوح", "أمر بيع"].includes(quote.status)) return feedback("لا يمكن تحويل مستند ملغي أو غير مفتوح.", "error");
      if (quote.status === "مفتوح" && quote.validUntil && quote.validUntil < today()) return feedback("انتهت صلاحية عرض السعر.", "error");
      setSelectedId(quote.id); setInvoiceDate(today()); setInvoicePay("-1"); setBranchId(quote.branchId); setLineBranchId(quote.branchId); setWarehouseMode(quote.cart.some((line) => String(line.branchId || quote.branchId) !== quote.branchId) ? "per-item" : "single"); setItemId(quoteItems[0]?.id || ""); setVariantId(""); setSelectedUnitId("base"); setQuantity("1"); setPrice(""); setLineTaxId(defaultQuoteTaxId); setConversionCart(quote.cart.map((line) => ({ ...line }))); setMode("convert"); setActionMenuId("");
    };
    const addConversionLine = () => {
      if (!itemId || !currentItem) return feedback("اختر المنتج أولًا.", "error");
      if (currentItem.variants?.length && !currentVariant) return feedback("اختر المقاس واللون للمنتج أولًا.", "error");
      const q = Number(quantity);
      const p = canEditSalePrice && price.trim() ? Number(price) : currentUnitPrice;
      const selectedLineBranchId = warehouseMode === "per-item" ? lineBranchId : String(selected?.branchId || branchId);
      if (!selectedLineBranchId || !activeBranches.some((entry) => entry.id === selectedLineBranchId)) {
        return feedback("اختر فرعًا نشطًا للبند.", "error");
      }
      if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p < 0) return feedback("تحقق من الكمية والسعر.", "error");
      if (!isItemAvailableInBranch(snapshot, currentItem, selectedLineBranchId)) {
        return feedback("الصنف غير متاح ضمن قائمة منتجات الفرع المحدد.", "error");
      }
      const selectedTax = quoteTaxRates.find((tax) => tax.id === lineTaxId);
      if (lineTaxId && !selectedTax) return feedback("الضريبة المحددة غير موجودة في إعدادات النظام.", "error");
      const rawLineDiscount = Number(lineDiscount) || 0;
      const rowGross = q * p;
      const rowDiscount = lineDiscountType === "p" ? rowGross * rawLineDiscount / 100 : rawLineDiscount;
      if (!Number.isFinite(rawLineDiscount) || rawLineDiscount < 0 || rowDiscount > rowGross + 0.01) {
        return feedback("خصم البند غير صحيح.", "error");
      }
      if (!canApplyQuoteItemDiscount && rawLineDiscount > 0) return feedback("خصم البنود معطل حسب إعدادات النظام.", "error");
      const newLine: InvoiceLine = {
        itemId,
        ...(variantId ? { variantId } : {}),
        q,
        p,
        cost: Number(currentVariant?.cost ?? currentItem.cost ?? 0) * currentUnitFactor,
        description: lineDescription.trim() || currentItem.n,
        unit: currentUnit?.name || currentItem.unit || "—",
        unitId: currentUnit?.id || "base",
        unitFactor: currentUnitFactor,
        unitBarcode: currentUnit?.barcode || currentItem.bar || "",
        discount: canApplyQuoteItemDiscount ? rawLineDiscount : 0,
        discountType: lineDiscountType,
        taxId: selectedTax?.id || "",
        taxRate: Number(selectedTax?.rate || 0),
        taxIncluded: Boolean(selectedTax?.included),
        branchId: selectedLineBranchId
      };
      setConversionCart((old) => [...old, newLine]);
      setQuantity("1");
      setPrice("");
      setLineDescription("");
      setLineDiscount("0");
      setLineTaxId(defaultQuoteTaxId);
    };
    const convertToInvoice = async () => {
      if (!selected || selected.invoiceRef || !["مفتوح", "أمر بيع"].includes(selected.status)) return feedback("عرض السعر غير متاح للتحويل.", "error");
      if (!conversionCart.length || conversionCart.some((line) => !Number.isFinite(Number(line.q)) || Number(line.q) <= 0 || !Number.isFinite(Number(line.p)) || Number(line.p) < 0)) {
        return feedback("راجع كميات وأسعار بنود الفاتورة قبل الإصدار.", "error");
      }
      if (conversionInvoiceDiscount > Math.max(0, conversionGross - conversionLineDiscount) + 0.01) {
        return feedback("خصم الفاتورة يتجاوز قيمة البنود بعد خصوماتها؛ عدّل البنود أو ارجع لتعديل العرض.", "error");
      }
      const quoteUpdates = {
        cart: conversionCart,
        disc: conversionDiscount,
        invoiceDiscountAmount: conversionInvoiceDiscount,
        taxAmount: conversionTax,
        taxIncludedAmount: conversionIncludedTax,
        total: conversionTotal
      };
      const ok = await run("quote.convert", { quoteId: selected.id, invoiceDate, pay: Number(invoicePay), quoteUpdates });
      if (!ok) return;
      feedback("تم تحويل عرض السعر / أمر البيع إلى فاتورة مبيعات وتحديث المخزون والحسابات.");
      setMode("view");
    };
    const duplicateQuote = async (quote: SalesQuote) => {
      const duplicate: SalesQuote = {
        ...quote,
        id: makeId(),
        code: nextCode(),
        date: today(),
        validUntil: undefined,
        status: "مفتوح",
        invoiceRef: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: undefined,
        createdBy: username || ""
      };
      const ok = await run("quote.save", { quote: duplicate });
      if (ok) { setSelectedId(duplicate.id); setMode("view"); setActionMenuId(""); }
    };
    const deleteQuote = async (quote: SalesQuote) => {
      if (quote.invoiceRef || quote.status === "محول إلى فاتورة") return feedback("لا يمكن حذف عرض سعر تم تحويله إلى فاتورة.", "error");
      if (!window.confirm("تأكيد حذف عرض السعر " + quote.code + "؟")) return;
      const ok = await run("quote.delete", { quoteId: quote.id });
      if (ok) { setActionMenuId(""); if (selectedId === quote.id) setMode("list"); }
    };
    const shareSelectedQuote = async () => {
      if (!selected) return;
      const itemLines = selected.cart.map((line) => {
        const item = lineItem(line); const variant = lineVariant(line);
        const variantText = variant ? " (" + [variant.color, variant.size, variant.model].filter(Boolean).join(" - ") + ")" : "";
        return (item?.n || "منتج غير موجود") + variantText + " | " + line.q + " × " + formatMoney(line.p) + " = " + formatMoney(line.q * line.p);
      });
      const shareText = [snapshot.name, quoteStatusText(selected.status) + ": " + selected.code, "العميل: " + partyName(selected.partyId), "التاريخ: " + dateText(selected.date), "الإجمالي: " + formatMoney(selected.total), ...itemLines].join("\n");
      try {
        if (navigator.share) await navigator.share({ title: "عرض سعر " + selected.code, text: shareText });
        else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(shareText); feedback("تم نسخ تفاصيل عرض السعر."); }
        else window.prompt("انسخ تفاصيل عرض السعر:", shareText);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) feedback("تعذرت مشاركة تفاصيل العرض على هذا الجهاز.", "error");
      }
    };

    const renderList = () => <>
      <div className="quote-toolbar">
        <div className="quote-toolbar-group">
          <button type="button" className="quote-btn quote-btn--primary" onClick={beginCreate}><span>＋</span> إضافة</button>
          <button type="button" className="quote-btn quote-btn--light" onClick={() => setFiltersOpen((open) => !open)}>⌕ البحث والتصفية</button>
        </div>
        <nav className="quote-breadcrumb" aria-label="مسار التنقل"><span>الرئيسية</span><i>‹</i><span>المبيعات</span><i>‹</i><b>عروض الأسعار</b></nav>
      </div>
      <div className={"quote-filter-panel" + (filtersOpen ? " is-open" : "")}>
        <label className="quote-field"><span>رقم عرض السعر أو العميل</span><input value={search} onChange={(event) => { setSearch(event.target.value); setPageNumber(1); }} placeholder="ابحث برقم العرض أو اسم العميل" /></label>
        <label className="quote-field"><span>الحالة</span><select value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value); setPageNumber(1); }}>
          <option value="">كل الحالات</option><option value="مفتوح">عرض سعر</option><option value="أمر بيع">أمر بيع</option><option value="محول إلى فاتورة">محول إلى فاتورة</option><option value="ملغي">ملغي</option>
        </select></label>
        <button type="button" className="quote-btn quote-btn--light" onClick={() => { setSearch(""); setFilterStatus(""); setPageNumber(1); }}>إعادة ضبط</button>
      </div>
      <div className="quote-table-wrap"><table className="quote-table">
        <thead><tr><th className="quote-actions-column">الخيارات</th><th>الفاتورة المرتبطة</th><th>الحالة</th><th>تاريخ الإصدار</th><th>الإجمالي</th><th>عرض السعر</th></tr></thead>
        <tbody>
          {pagedQuotes.map((quote) => <tr key={quote.id}>
            <td><div className="quote-row-menu">
              <button type="button" className="quote-dots" aria-label="خيارات عرض السعر" aria-expanded={actionMenuId === quote.id} onClick={() => setActionMenuId((current) => current === quote.id ? "" : quote.id)}>⋮</button>
              {actionMenuId === quote.id && <div className="quote-action-menu">
                <button type="button" onClick={() => openQuote(quote)}>عرض التفاصيل</button>
                {quote.status === "مفتوح" && <button type="button" onClick={() => void updateQuoteStatus(quote, "أمر بيع")}>حفظ كأمر بيع</button>}
                {["مفتوح", "أمر بيع"].includes(quote.status) && <button type="button" onClick={() => beginConvert(quote)}>إنشاء فاتورة مبيعات</button>}
                {["مفتوح", "أمر بيع"].includes(quote.status) && <button type="button" onClick={() => beginEdit(quote)}>تعديل المستند</button>}
                <button type="button" onClick={() => void duplicateQuote(quote)}>تكرار المستند</button>
                {["مفتوح", "أمر بيع"].includes(quote.status) && !quote.invoiceRef && <button type="button" className="is-danger" onClick={() => void deleteQuote(quote)}>حذف المستند</button>}
              </div>}
            </div></td>
            <td dir="ltr">{quote.invoiceRef || "—"}</td><td><span className={quoteStatusClass(quote.status)}>{quoteStatusText(quote.status)}</span></td>
            <td>{dateText(quote.date)}</td><td><strong>{formatMoney(quote.total)}</strong></td>
            <td><b className="quote-document-code" dir="ltr">{quote.code}</b><small className="quote-client-name">{partyName(quote.partyId)}</small></td>
          </tr>)}
          {!pagedQuotes.length && <tr><td colSpan={6} className="quote-empty">لا توجد عروض أسعار أو أوامر بيع مسجلة تطابق البحث. ستظهر هنا المستندات المحفوظة فعليًا فقط.</td></tr>}
        </tbody>
      </table></div>
      <div className="quote-pagination">
        <button type="button" className="quote-page-button" disabled={currentPage <= 1} onClick={() => setPageNumber((n) => Math.max(1, n - 1))}>‹</button>
        <span className="quote-page-current">{currentPage}</span>
        <button type="button" className="quote-page-button" disabled={currentPage >= pageCount} onClick={() => setPageNumber((n) => Math.min(pageCount, n + 1))}>›</button>
        <span>الصفحة</span><input type="number" min="1" max={pageCount} value={currentPage} onChange={(event) => setPageNumber(Math.min(pageCount, Math.max(1, Number(event.target.value) || 1)))} />
        <span>من {pageCount}</span>
        <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPageNumber(1); }}>
          <option value={10}>10</option><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option>
        </select><small>إجمالي المستندات: {visibleQuotes.length}</small>
      </div>
    </>;

    const renderEditor = () => <form className="quote-form" onSubmit={saveQuote}>
      <div className="quote-form-row">
        <label className="quote-field"><span>الرقم</span><input value={quoteCode} readOnly={!canEditInvoiceNo} dir="ltr" onChange={(event) => setQuoteCode(event.target.value)} /></label>
        <label className="quote-field"><span>تاريخ الإصدار <b>*</b></span><input type="date" value={quoteDate} onChange={(event) => setQuoteDate(event.target.value)} required /></label>
      </div>
      <div className="quote-client-field">
        <label className="quote-field"><span>العميل <b>*</b></span><select value={partyId} onChange={(event) => setPartyId(event.target.value)} required>
          <option value="">اختر عميلًا مسجلًا</option>{activeCustomer.map((party) => <option key={party.id} value={party.id}>{party.n}{party.phone ? " · " + party.phone : ""}</option>)}
        </select></label><span className="quote-info-dot" title="يتم اختيار العميل من سجل العملاء الحالي">i</span>
      </div>
      <div className="quote-form-row">
        <label className="quote-field"><span>صالح حتى</span><input type="date" value={validUntil} min={quoteDate} onChange={(event) => setValidUntil(event.target.value)} /></label>
        <label className="quote-field"><span>الفرع الافتراضي</span><select value={branchId} onChange={(event) => setQuoteBranch(event.target.value)} required>
          {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
        </select></label>
      </div>
      <CustomFieldsEditor fields={quoteCustomFields.map((field) => ({ ...field, required: false }))} value={customValues} onChange={setCustomValues} position="beforeLines" />
      <div className="quote-items-section">
        <div className="quote-section-heading"><b>بنود عرض السعر</b><span>{cart.length} بند</span></div>
        <div className="quote-add-line quote-add-line--extended">
          <label className="quote-field"><span>مسح باركود المنتج أو الوحدة</span><div className="quote-number-wrap"><input inputMode="numeric" value={quoteBarcodeInput} placeholder="امسح الباركود ثم Enter" onChange={(event)=>setQuoteBarcodeInput(event.target.value.replace(/[^0-9]/g,""))} onKeyDown={(event)=>{if(event.key==="Enter"){event.preventDefault();scanQuoteBarcode();}}}/><button type="button" className="quote-btn quote-btn--light" onClick={scanQuoteBarcode}>اختيار</button></div></label>
          <label className="quote-field"><span>المنتج</span><select value={itemId} onChange={(event) => { setItemId(event.target.value); setVariantId(""); setSelectedUnitId("base"); setPrice(""); }}>
            <option value="">اختر منتجًا مسجلًا</option>{quoteItems.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.n}</option>)}
          </select></label>
          {currentItem?.variants?.length ? <label className="quote-field"><span>المقاس واللون / المتغير</span><select value={variantId} onChange={(event) => { setVariantId(event.target.value); setPrice(""); }}>
            <option value="">اختر المتغير</option>{currentItem.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</option>)}
          </select></label> : null}
          {currentItem && <label className="quote-field"><span>وحدة البيع</span><select value={selectedUnitId} onChange={(event) => { setSelectedUnitId(event.target.value); setPrice(""); }}><option value="base">{currentItem.unit || "الوحدة الأساسية"} · أساسي</option>{(currentItem.units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · كل وحدة = {unit.conversionFactor} {currentItem.unit || "وحدة"}</option>)}</select></label>}
          {warehouseMode === "per-item" && <label className="quote-field"><span>المستودع</span><select value={lineBranchId} onChange={(event) => setLineBranchId(event.target.value)}>
            {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
          </select></label>}
          <label className="quote-field"><span>الوصف</span><input value={lineDescription} onChange={(event) => setLineDescription(event.target.value)} placeholder={currentItem?.n || "وصف البند"} /></label>
          <label className="quote-field quote-quantity-field"><span>الكمية</span><input type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="quote-field quote-price-field"><span>السعر للوحدة المختارة</span><input type="number" min="0" step="0.01" value={price} placeholder={String(currentUnitPrice)} disabled={!canEditSalePrice} onChange={(event) => setPrice(event.target.value)} /></label>
          <label className="quote-field"><span>الخصم</span><div className="quote-number-wrap"><input type="number" min="0" step="0.01" value={lineDiscount} disabled={!canApplyQuoteItemDiscount} onChange={(event) => setLineDiscount(event.target.value)} /><select aria-label="نوع خصم البند" value={lineDiscountType} disabled={!canApplyQuoteItemDiscount} onChange={(event) => setLineDiscountType(event.target.value as "p" | "v")}><option value="p">%</option><option value="v">ج.م</option></select></div></label>
          <label className="quote-field"><span>الضريبة</span><select value={lineTaxId} onChange={(event) => setLineTaxId(event.target.value)}>
            <option value="">بدون ضريبة</option>{quoteTaxRates.map((tax) => <option key={tax.id} value={tax.id}>{tax.name} · {tax.rate}%{tax.included ? " شامل" : ""}</option>)}
          </select></label>
          <button type="button" className="quote-btn quote-btn--primary quote-add-button" onClick={addLine}>＋ إضافة منتج</button>
        </div>
        <div className="quote-items-table-wrap"><table className="quote-items-table quote-items-table--full">
          <thead><tr><th>المنتج</th>{warehouseMode === "per-item" && <th>المستودع</th>}<th>الوصف</th><th>الكمية</th><th>الوحدة</th><th>السعر</th><th>الخصم</th><th>الضريبة</th><th>الإجمالي</th><th></th></tr></thead>
          <tbody>
            {cart.map((line, index) => {
              const item = lineItem(line); const variant = lineVariant(line);
              const base = Number(line.q) * Number(line.p);
              const discounted = Math.max(0, base - lineDiscountAmount(line));
              const lineTax = Number(line.taxRate || 0) > 0 ? (line.taxIncluded ? discounted * Number(line.taxRate) / (100 + Number(line.taxRate)) : discounted * Number(line.taxRate) / 100) : 0;
              const lineTotal = discounted + (line.taxIncluded ? 0 : lineTax);
              return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + String(line.unitId || "base") + "::" + String(line.branchId || branchId)}>
                <td>{item?.n || "منتج غير موجود"}{variant ? <small className="quote-row-subtext">{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</small> : null}</td>
                {warehouseMode === "per-item" && <td><select className="quote-inline-select" value={line.branchId || branchId} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, branchId: event.target.value } : entry))}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></td>}
                <td><input className="quote-inline-description" value={line.description || item?.n || ""} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, description: event.target.value } : entry))} /></td>
                <td><input className="quote-inline-number" type="number" min="0.01" step="0.01" value={line.q} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, q: Number(event.target.value) || 0 } : entry))} /></td>
                <td><select className="quote-inline-select" aria-label="وحدة البند" value={line.unitId || "base"} onChange={(event) => {
                  const nextUnit = event.target.value === "base" ? undefined : item?.units?.find((unit) => unit.id === event.target.value);
                  if (!item || (event.target.value !== "base" && !nextUnit)) return;
                  const nextFactor = Number(nextUnit?.conversionFactor || 1);
                  const nextPrice = nextUnit?.price ?? Number(variant?.price ?? item.price) * nextFactor;
                  const nextCost = Number(variant?.cost ?? item.cost) * nextFactor;
                  setCart((old) => old.map((entry, at) => at === index ? { ...entry, unitId: nextUnit?.id || "base", unit: nextUnit?.name || item.unit, unitFactor: nextFactor, unitBarcode: nextUnit?.barcode || item.bar, p: Number.isFinite(nextPrice) ? nextPrice : Number(variant?.price ?? item.price), cost: nextCost } : entry));
                }}><option value="base">{item?.unit || "الوحدة الأساسية"} · أساسي</option>{(item?.units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></td>
                <td><input className="quote-inline-number" type="number" min="0" step="0.01" value={line.p} disabled={!canEditSalePrice} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, p: Number(event.target.value) || 0 } : entry))} /></td>
                <td><div className="quote-inline-discount"><input className="quote-inline-number" type="number" min="0" step="0.01" value={Number(line.discount || 0)} disabled={!canApplyQuoteItemDiscount} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, discount: Number(event.target.value) || 0 } : entry))} /><select value={line.discountType || "p"} disabled={!canApplyQuoteItemDiscount} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, discountType: event.target.value as "p" | "v" } : entry))}><option value="p">%</option><option value="v">ج.م</option></select></div></td>
                <td><select className="quote-inline-select" aria-label="ضريبة البند" value={line.taxId || ""} onChange={(event) => {
                  const tax = quoteTaxRates.find((entry) => entry.id === event.target.value);
                  setCart((old) => old.map((entry, at) => at === index ? {
                    ...entry,
                    taxId: tax?.id || "",
                    taxRate: Number(tax?.rate || 0),
                    taxIncluded: Boolean(tax?.included)
                  } : entry));
                }}>
                  <option value="">بدون ضريبة</option>
                  {quoteTaxRates.map((tax) => <option key={tax.id} value={tax.id}>{tax.name} · {tax.rate}%{tax.included ? " شامل" : ""}</option>)}
                </select></td>
                <td><strong>{formatMoney(lineTotal)}</strong></td>
                <td><button type="button" className="quote-remove-line" aria-label="حذف البند" onClick={() => setCart((old) => old.filter((_, at) => at !== index))}>×</button></td>
              </tr>;
            })}
            {!cart.length && <tr><td colSpan={warehouseMode === "per-item" ? 10 : 9} className="quote-empty">اختر منتجًا من المنتجات الفعلية المسجلة لإضافته إلى العرض.</td></tr>}
          </tbody>
        </table></div>
      </div>
      <CustomFieldsEditor fields={quoteCustomFields} value={customValues} onChange={setCustomValues} position="afterLines" />
      <div className="quote-totals">
        <div><span>الإجمالي قبل الخصم</span><b>{formatMoney(gross)}</b></div>
        <div><span>خصم البنود</span><b>{formatMoney(lineDiscountTotal)}</b></div>
        <div><span>خصم العرض</span><b>{formatMoney(invoiceDiscountValue)}</b></div>
        <div><span>الضريبة</span><b>{formatMoney(quoteTaxAmount)}</b></div>
        {quoteIncludedTaxAmount > 0 && <div><span>الضريبة المشمولة داخل السعر</span><b>{formatMoney(quoteIncludedTaxAmount)}</b></div>}
        <div className="quote-grand-total"><span>الإجمالي النهائي</span><strong>{formatMoney(net)}</strong></div>
      </div>
      <div className="quote-bottom-tabs">
        <button type="button" className={bottomTab === "discount" ? "active" : ""} onClick={() => setBottomTab("discount")}>الخصم</button>
        <button type="button" className={bottomTab === "warehouse" ? "active" : ""} onClick={() => setBottomTab("warehouse")}>المستودع</button>
      </div>
      {bottomTab === "discount" ? <div className="quote-tab-content">
        <label className="quote-field quote-discount-field"><span>الخصم على مستوى عرض السعر</span>
          <div className="quote-number-wrap"><input type="number" min="0" max="100" step="0.01" value={discountPercent} disabled={!canApplyInvoiceDiscount} onChange={(event) => setDiscountPercent(event.target.value)} /><b>%</b></div>
          {!canApplyInvoiceDiscount && <small>الخصم غير متاح حسب صلاحيات المستخدم وإعدادات النظام.</small>}
        </label>
      </div> : <div className="quote-tab-content quote-warehouse-content">
        <div className="quote-warehouse-mode">
          <label><input type="radio" name="quoteWarehouseMode" checked={warehouseMode === "single"} onChange={() => { setWarehouseMode("single"); setCart((old) => old.map((line) => ({ ...line, branchId }))); }} /> مستودع واحد لكل البنود</label>
          <label><input type="radio" name="quoteWarehouseMode" checked={warehouseMode === "per-item"} onChange={() => { setWarehouseMode("per-item"); setCart((old) => old.map((line) => ({ ...line, branchId: line.branchId || branchId }))); }} /> مستودع لكل بند</label>
        </div>
        {warehouseMode === "single" && <label className="quote-field"><span>المستودع الافتراضي</span><select value={branchId} onChange={(event) => setQuoteBranch(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></label>}
        <small>المخزون لا يتغير عند حفظ عرض السعر أو أمر البيع؛ يتم الترحيل عند إصدار فاتورة المبيعات فقط.</small>
      </div>}
      <div className="quote-notes-grid">
        <label className="quote-field"><span>ملاحظات وشروط العرض</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} /></label>
        <div className="quote-attachment-panel">
          <b>المرفقات</b>
          <label className="quote-upload-zone">اضغط لاختيار الملفات<input type="file" multiple onChange={(event) => void addQuoteAttachments(event)} /></label>
          {attachments.map((file, index) => <div className="quote-attachment-row" key={file.name + index}><span>{file.name} · {Math.ceil(file.size / 1024)} ك.ب</span><button type="button" onClick={() => setAttachments((old) => old.filter((_, at) => at !== index))}>حذف</button></div>)}
        </div>
      </div>
      <CustomFieldsEditor fields={quoteCustomFields} value={customValues} onChange={setCustomValues} position="end" />
      <div className="quote-modal-footer">
        <button type="button" className="quote-btn quote-btn--light" onClick={closeModal}>إلغاء</button>
        <button type="button" className="quote-btn quote-btn--success" onClick={() => void persistQuote("أمر بيع")}>حفظ كأمر بيع</button>
        <button type="submit" className="quote-btn quote-btn--cyan">حفظ كعرض سعر</button>
      </div>
    </form>;

    const renderView = () => selected ? <>
      <div className="quote-summary-grid">
        <article><small>العميل</small><b className="quote-value-link">{partyName(selected.partyId)}</b></article>
        <article><small>الحالة</small><b className={selected.status === "محول إلى فاتورة" || selected.status === "أمر بيع" ? "quote-value-green" : "quote-value-cyan"}>{quoteStatusText(selected.status)}</b></article>
        <article><small>المستند</small><div className="quote-document-actions">
          <button type="button" onClick={() => void printDocument()}>طباعة</button><button type="button" onClick={() => void saveDocumentPdf()}>PDF</button><button type="button" className="quote-share-button" onClick={() => void shareSelectedQuote()}>مشاركة</button>
        </div></article>
        <article><small>المستخدم</small><b>{selected.createdBy || "—"}</b></article>
      </div>
      <div className="quote-view-meta">
        <div><small>رقم المستند</small><b dir="ltr">{selected.code}</b></div>
        <div><small>تاريخ الإصدار</small><b>{dateText(selected.date)}</b></div>
        <div><small>صالح حتى</small><b>{selected.validUntil ? dateText(selected.validUntil) : "—"}</b></div>
        <div><small>الفرع الافتراضي</small><b>{branchName(selected.branchId)}</b></div>
        <div><small>الفاتورة المرتبطة</small><b dir="ltr">{selected.invoiceRef || "—"}</b></div>
      </div>
      {Object.entries(selected.customData || {}).some(([, value]) => value) && <div className="quote-view-meta">{Object.entries(selected.customData || {}).filter(([, value]) => value).map(([id, value]) => <div key={id}><small>{quoteCustomFields.find((field) => field.id === id)?.name || id}</small><b>{value}</b></div>)}</div>}
      <div className="quote-items-section"><div className="quote-section-heading"><b>بنود {quoteStatusText(selected.status)}</b><span>{selected.cart.length} بند</span></div>
        <div className="quote-items-table-wrap"><table className="quote-items-table quote-items-table--full">
          <thead><tr><th>المنتج</th><th>المستودع</th><th>الوصف</th><th>المتغير</th><th>الكمية</th><th>الوحدة</th><th>السعر</th><th>الخصم</th><th>الضريبة</th><th>الإجمالي</th></tr></thead>
          <tbody>{selected.cart.map((line, index) => {
            const item = lineItem(line); const variant = lineVariant(line);
            const grossLine = Number(line.q) * Number(line.p);
            const rawLineDiscount = Number(line.discount || 0);
            const discountLine = line.discountType === "p" ? grossLine * rawLineDiscount / 100 : rawLineDiscount;
            const baseLine = Math.max(0, grossLine - discountLine);
            const lineTax = Number(line.taxRate || 0) > 0 ? (line.taxIncluded ? baseLine * Number(line.taxRate) / (100 + Number(line.taxRate)) : baseLine * Number(line.taxRate) / 100) : 0;
            return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + String(line.branchId || selected.branchId) + index}>
              <td>{item?.n || "منتج محذوف"}</td>
              <td>{branchName(String(line.branchId || selected.branchId))}</td>
              <td>{line.description || item?.n || "—"}</td>
              <td>{variant ? [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : "—"}</td>
              <td>{line.q}</td><td>{line.unit || item?.unit || "—"}</td><td>{formatMoney(line.p)}</td>
              <td>{rawLineDiscount > 0 ? formatMoney(discountLine) : "—"}</td><td>{quoteTaxName(line)}{line.taxIncluded ? " (شامل)" : ""}</td>
              <td><strong>{formatMoney(baseLine + (line.taxIncluded ? 0 : lineTax))}</strong></td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
      <div className="quote-view-bottom">
        <div className="quote-view-notes"><small>ملاحظات وشروط العرض</small><p>{selected.notes || "لا توجد ملاحظات مسجلة."}</p>
          <small className="quote-attachments-heading">المرفقات</small>
          {(selected.attachments || []).map((file, index) => <a className="quote-attachment-link" key={file.name + index} href={file.dataUrl} download={file.name}>{file.name}</a>)}
          {!(selected.attachments || []).length && <p>لا توجد مرفقات مسجلة.</p>}
        </div>
        <div className="quote-totals">
          <div><span>الإجمالي قبل الخصم</span><b>{formatMoney(sum(selected.cart.map((line) => line.q * line.p)))}</b></div>
          <div><span>الخصم</span><b>{formatMoney(selected.disc)}</b></div>
          <div><span>الضريبة</span><b>{formatMoney(selected.taxAmount || 0)}</b></div>
          {(selected.taxIncludedAmount || 0) > 0 && <div><span>ضريبة مشمولة</span><b>{formatMoney(selected.taxIncludedAmount || 0)}</b></div>}
          <div className="quote-grand-total"><span>الإجمالي النهائي</span><strong>{formatMoney(selected.total)}</strong></div>
        </div>
      </div>
      <div className="quote-modal-footer">
        <button type="button" className="quote-btn quote-btn--light" onClick={closeModal}>إغلاق</button>
        {["مفتوح", "أمر بيع"].includes(selected.status) && !selected.invoiceRef && <button type="button" className="quote-btn quote-btn--light" onClick={() => beginEdit(selected)}>تعديل المستند</button>}
        {["مفتوح", "أمر بيع"].includes(selected.status) && !selected.invoiceRef && <button type="button" className="quote-btn quote-btn--cyan" onClick={() => void updateQuoteStatus(selected, "مفتوح")}>حفظ كعرض سعر</button>}
        {["مفتوح", "أمر بيع"].includes(selected.status) && !selected.invoiceRef && <button type="button" className="quote-btn quote-btn--success" onClick={() => void updateQuoteStatus(selected, "أمر بيع")}>حفظ كأمر بيع</button>}
        {["مفتوح", "أمر بيع"].includes(selected.status) && !selected.invoiceRef && <button type="button" className="quote-btn quote-btn--primary" onClick={() => beginConvert(selected)}>إصدار فاتورة مبيعات</button>}
      </div>
      <div className="quote-print-sheet">
        <header><h1>{snapshot.name || "—"}</h1><h2>{quoteStatusText(selected.status)}</h2></header>
        <div className="quote-print-meta">
          <p>رقم المستند: <b dir="ltr">{selected.code}</b></p><p>العميل: <b>{partyName(selected.partyId)}</b></p>
          <p>تاريخ الإصدار: <b>{dateText(selected.date)}</b></p><p>صالح حتى: <b>{selected.validUntil ? dateText(selected.validUntil) : "—"}</b></p>
          <p>الفرع: <b>{branchName(selected.branchId)}</b></p>
        </div>
        <table><thead><tr><th>المنتج</th><th>المتغير</th><th>المستودع</th><th>الكمية</th><th>السعر</th><th>الخصم</th><th>الإجمالي</th></tr></thead>
          <tbody>{selected.cart.map((line, index) => {
            const item = lineItem(line); const variant = lineVariant(line);
            const rowGross = Number(line.q) * Number(line.p);
            const rowDiscount = line.discountType === "p" ? rowGross * Number(line.discount || 0) / 100 : Number(line.discount || 0);
            const rowBase = Math.max(0, rowGross - rowDiscount);
            const rate = Number(line.taxRate || 0);
            const tax = rate > 0 ? (line.taxIncluded ? rowBase * rate / (100 + rate) : rowBase * rate / 100) : 0;
            return <tr key={line.itemId + index}>
              <td>{item?.n || "منتج محذوف"}</td><td>{variant ? [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : "—"}</td>
              <td>{branchName(String(line.branchId || selected.branchId))}</td><td>{line.q}</td><td>{formatMoney(line.p)}</td>
              <td>{formatMoney(rowDiscount)}</td><td>{formatMoney(rowBase + (line.taxIncluded ? 0 : tax))}</td>
            </tr>;
          })}</tbody>
        </table>
        <div className="quote-print-total"><p>الخصم: {formatMoney(selected.disc)}</p><p>الضريبة: {formatMoney(selected.taxAmount || 0)}</p><h3>الإجمالي النهائي: {formatMoney(selected.total)}</h3></div>
        {selected.notes && <p className="quote-print-notes">ملاحظات: {selected.notes}</p>}
      </div>
    </> : <div className="quote-empty">المستند غير موجود في السجلات الحالية.</div>;

    const renderConvert = () => selected ? <>
      <div className="quote-convert-grid">
        <label className="quote-field"><span>العميل</span><input value={partyName(selected.partyId)} readOnly /></label>
        <label className="quote-field"><span>عرض السعر / أمر البيع المرجعي</span><input value={selected.code} readOnly dir="ltr" /></label>
        <label className="quote-field"><span>تاريخ الفاتورة</span><input type="date" min={selected.date} value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} /></label>
        <label className="quote-field"><span>طريقة الدفع</span><select value={invoicePay} onChange={(event) => setInvoicePay(event.target.value)}>
          <option value="-1">آجل على حساب العميل</option><option value="0">نقدي — الخزينة</option><option value="1">البنك</option><option value="2">المحفظة</option>
        </select></label>
      </div>
      <div className="quote-items-section"><div className="quote-section-heading"><b>مراجعة وتعديل بنود الفاتورة قبل الإصدار</b><span>{conversionCart.length} بند</span></div>
        <div className="quote-add-line quote-add-line--extended quote-convert-add-line">
          <label className="quote-field"><span>إضافة منتج</span><select value={itemId} onChange={(event) => { setItemId(event.target.value); setVariantId(""); setSelectedUnitId("base"); setPrice(""); const chosen = quoteItems.find((item) => item.id === event.target.value); setLineTaxId(chosen?.taxId || defaultQuoteTaxId); }}><option value="">اختر منتجًا</option>{quoteItems.map((item) => <option key={item.id} value={item.id}>{item.n}{item.code ? " · " + item.code : ""}</option>)}</select></label>
          {currentItem?.variants?.length ? <label className="quote-field"><span>المقاس / اللون</span><select value={variantId} onChange={(event) => { setVariantId(event.target.value); setPrice(""); }}><option value="">اختر المتغير</option>{currentItem.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</option>)}</select></label> : null}
          {currentItem?.units?.length ? <label className="quote-field"><span>الوحدة</span><select value={selectedUnitId} onChange={(event) => { setSelectedUnitId(event.target.value); setPrice(""); }}><option value="base">{currentItem.unit || "الوحدة الأساسية"} · أساسي</option>{currentItem.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · كل وحدة = {unit.conversionFactor}</option>)}</select></label> : null}
          <label className="quote-field"><span>الكمية</span><input type="number" min="0.001" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="quote-field"><span>السعر</span><input type="number" min="0" step="0.01" value={price} placeholder={String(currentUnitPrice)} disabled={!canEditSalePrice} onChange={(event) => setPrice(event.target.value)} /></label>
          {warehouseMode === "per-item" && <label className="quote-field"><span>المستودع</span><select value={lineBranchId} onChange={(event) => setLineBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></label>}
          <button type="button" className="quote-btn quote-btn--light" onClick={addConversionLine} disabled={!itemId}>＋ إضافة البند</button>
        </div>
        <div className="quote-items-table-wrap"><table className="quote-items-table"><thead><tr><th>المنتج</th><th>المستودع</th><th>الكمية</th><th>الوحدة</th><th>السعر</th><th>الخصم</th><th>الضريبة</th><th>إزالة</th></tr></thead>
          <tbody>{conversionCart.map((line, index) => {
            const item = lineItem(line); const variant = lineVariant(line);
            return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + String(line.unitId || "base") + index}>
              <td>{item?.n || "منتج محذوف"}{variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""}</td>
              <td>{branchName(String(line.branchId || selected.branchId))}</td>
              <td><input aria-label="كمية البند" type="number" min="0.001" step="any" value={line.q} onChange={(event) => setConversionCart((old) => old.map((entry, row) => row === index ? { ...entry, q: Number(event.target.value) } : entry))} /></td>
              <td><select aria-label="وحدة البند" value={line.unitId || "base"} onChange={(event) => {
                const nextUnit = event.target.value === "base" ? undefined : item?.units?.find((unit) => unit.id === event.target.value);
                if (!item || (event.target.value !== "base" && !nextUnit)) return;
                const nextFactor = Number(nextUnit?.conversionFactor || 1);
                const nextPrice = nextUnit?.price ?? Number(variant?.price ?? item.price) * nextFactor;
                const nextCost = Number(variant?.cost ?? item.cost) * nextFactor;
                setConversionCart((old) => old.map((entry, row) => row === index ? { ...entry, unitId: nextUnit?.id || "base", unit: nextUnit?.name || item.unit, unitFactor: nextFactor, unitBarcode: nextUnit?.barcode || item.bar, p: Number.isFinite(nextPrice) ? nextPrice : Number(variant?.price ?? item.price), cost: nextCost } : entry));
              }}><option value="base">{item?.unit || "الوحدة الأساسية"} · أساسي</option>{(item?.units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · كل وحدة = {unit.conversionFactor} {item?.unit || "وحدة"}</option>)}</select></td>
              <td><input aria-label="سعر البند" type="number" min="0" step="0.01" value={line.p} onChange={(event) => setConversionCart((old) => old.map((entry, row) => row === index ? { ...entry, p: Number(event.target.value) } : entry))} /></td>
              <td>{formatMoney(line.discount || 0)} {line.discountType === "p" ? "%" : ""}</td>
              <td>{quoteTaxName(line)}{line.taxIncluded ? " (شامل)" : ""}</td>
              <td><button type="button" className="quote-btn quote-btn--light" onClick={() => setConversionCart((old) => old.filter((_, row) => row !== index))} aria-label="حذف بند الفاتورة">حذف</button></td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
      <div className="quote-totals">
        <div><span>الإجمالي قبل الخصم</span><b>{formatMoney(conversionGross)}</b></div>
        <div><span>الخصم</span><b>{formatMoney(conversionDiscount)}</b></div>
        <div><span>الضريبة</span><b>{formatMoney(conversionTax)}</b></div>
        <div className="quote-grand-total"><span>الإجمالي النهائي بعد التعديل</span><strong>{formatMoney(conversionTotal)}</strong></div>
      </div>
      <p className="quote-convert-note">اختر الوحدة المعرفة في بطاقة المنتج؛ معامل التحويل يحسب كمية المخزون بالوحدة الأساسية تلقائيًا. يمكن تعديل الكمية والسعر قبل الإصدار.</p>
      <div className="quote-modal-footer"><button type="button" className="quote-btn quote-btn--light" onClick={() => setMode("view")}>رجوع</button>
        <button type="button" className="quote-btn quote-btn--success" onClick={() => void convertToInvoice()}>تأكيد إصدار فاتورة المبيعات</button></div>
    </> : <div className="quote-empty">المستند غير موجود في السجلات الحالية.</div>;

    return <section className="quote-screen">
      <div className="quote-page">{renderList()}</div>
      {mode !== "list" && <div className="quote-modal-backdrop" onClick={closeModal}>
        <section className="quote-modal" role="dialog" aria-modal="true" aria-label={mode === "create" ? "إضافة عرض سعر" : mode === "edit" ? "تعديل عرض السعر" : mode === "convert" ? "إنشاء فاتورة من عرض سعر" : "تفاصيل عرض السعر"} onClick={(event) => event.stopPropagation()}>
          <header className="quote-modal-header"><h2>{mode === "create" ? "إضافة عرض سعر" : mode === "edit" ? "تعديل عرض السعر" : mode === "convert" ? "إنشاء فاتورة من عرض سعر" : "عرض عرض سعر"}</h2>
            <button type="button" aria-label="إغلاق" onClick={closeModal}>×</button></header>
          <div className="quote-modal-body">{mode === "create" || mode === "edit" ? renderEditor() : mode === "view" ? renderView() : renderConvert()}</div>
        </section>
      </div>}
    </section>;
  }
  function CustomerPaymentScreen() {
    type LinkedRow = { invoiceId: string; amount: string };
    type VoucherRow = ShopSnapshot["vouchers"][number];
    const [mode, setMode] = useState<"list" | "create" | "view">("list");
    const [generalTemplateId, setGeneralTemplateId] = useState(() => snapshot.systemSettings.generalTemplates?.[0]?.id || "builtin-general-ar");
    const [date, setDate] = useState(today());
    const [partyId, setPartyId] = useState("");
    const [methodId, setMethodId] = useState(
      paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.id ||
      paymentMethodsForUI[0]?.id || "cash"
    );
    const [treasuryId, setTreasuryId] = useState(() => paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.treasuryId || "");
    const [type, setType] = useState<"قبض" | "صرف">("قبض");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [saving, setSaving] = useState(false);
    const [isDraggingFiles, setIsDraggingFiles] = useState(false);
    const [linkedRows, setLinkedRows] = useState<LinkedRow[]>([]);
    const [allocationMode, setAllocationMode] = useState<"automatic" | "custom">("automatic");
    const [selectedId, setSelectedId] = useState("");
    const [search, setSearch] = useState("");
    const [filterType, setFilterType] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [actionMenuId, setActionMenuId] = useState("");
    const [pageNumber, setPageNumber] = useState(1);
    const pageSize = 10;
    const value = Math.round((Number(amount) || 0) * 100) / 100;
    const party = activeParties.find((entry) => entry.id === partyId && entry.c === 1);
    const selectedMethod = paymentMethodsForUI.find((entry) => entry.id === methodId) || paymentMethodsForUI[0];
    const selectedAccount = selectedMethod ? resolvePaymentAccount(selectedMethod) : 0;
    const paymentBranchId = linkedRows.find((row) => Number(row.amount) > 0)
      ? snapshot.docs.find((doc) => doc.id === linkedRows.find((row) => Number(row.amount) > 0)?.invoiceId)?.branchId
      : party?.branchId || activeBranches[0]?.id;
    const selectedTreasuryOptions = snapshot.treasuries.filter((entry) =>
      entry.active && (type === "قبض" ? entry.receive : entry.issue) &&
      (selectedAccount === 1 ? entry.type === "bank" : selectedAccount === 0 ? entry.type === "cash" : false) &&
      (!paymentBranchId || entry.branchId === paymentBranchId) &&
      (!selectedMethod?.treasuryId || entry.id === selectedMethod.treasuryId)
    );
    const selectedTreasury = selectedTreasuryOptions.find((entry) => entry.id === treasuryId) || (selectedTreasuryOptions.length === 1 ? selectedTreasuryOptions[0] : undefined);
    useEffect(() => {
      const next = selectedTreasuryOptions.find((entry) => entry.id === treasuryId) || (selectedTreasuryOptions.length === 1 ? selectedTreasuryOptions[0] : undefined);
      if (next && treasuryId !== next.id) setTreasuryId(next.id);
      else if (!next && treasuryId) setTreasuryId("");
    }, [selectedTreasuryOptions, treasuryId]);
    const accountNames = ["الخزينة", "البنك", "المحفظة"];
    const customerVouchers = snapshot.vouchers
      .filter((voucher) => voucher.type === "قبض من عميل" || voucher.type === "رد لعميل")
      .slice()
      .sort((left, right) => String(right.createdAt || right.date).localeCompare(String(left.createdAt || left.date)));
    const selectedVoucher = customerVouchers.find((voucher) => voucher.id === selectedId);
    const generalDocumentTemplates = snapshot.systemSettings.generalTemplates?.length ? snapshot.systemSettings.generalTemplates : [{ id: "builtin-general-ar", name: "قالب عام عربي", base: "قالب عام عربي" }];
    const selectedGeneralTemplate = generalDocumentTemplates.find((template) => template.id === generalTemplateId) || generalDocumentTemplates[0];
    const invoiceCandidates = partyId ? snapshot.docs
      .filter((doc) => doc.partyId === partyId && doc.name === "المبيعات" && doc.pay === -1)
      .map((doc) => ({
        doc,
        due: Math.max(0, Math.round((Number(doc.total || 0) - Number(doc.paidAmount || 0)) * 100) / 100)
      }))
      .filter((entry) => entry.due > 0)
      .sort((left, right) =>
        String(left.doc.date).localeCompare(String(right.doc.date)) ||
        String(left.doc.createdAt || "").localeCompare(String(right.doc.createdAt || ""))
      ) : [];
    const outstanding = Math.round(invoiceCandidates.reduce((total, entry) => total + entry.due, 0) * 100) / 100;
    const linkedTotal = Math.round(linkedRows.reduce((total, row) => total + (Number(row.amount) || 0), 0) * 100) / 100;
    const unallocated = Math.max(0, Math.round((value - linkedTotal) * 100) / 100);
    const distribute = (customerId: string, total: number): LinkedRow[] => {
      let remaining = Math.max(0, Math.round((Number(total) || 0) * 100) / 100);
      return snapshot.docs
        .filter((doc) => doc.partyId === customerId && doc.name === "المبيعات" && doc.pay === -1)
        .slice()
        .sort((left, right) =>
          String(left.date).localeCompare(String(right.date)) ||
          String(left.createdAt || "").localeCompare(String(right.createdAt || ""))
        )
        .map((doc) => {
          const due = Math.max(0, Math.round((Number(doc.total || 0) - Number(doc.paidAmount || 0)) * 100) / 100);
          const allocated = Math.min(due, remaining);
          remaining = Math.round((remaining - allocated) * 100) / 100;
          return { invoiceId: doc.id, amount: allocated > 0 ? allocated.toFixed(2) : "0" };
        })
        .filter((row) => Number(row.amount) > 0);
    };
    const voucherAmount = (voucher: VoucherRow) => sum(voucher.parts.map(Number));
    const voucherPartyName = (voucher: VoucherRow) =>
      snapshot.parties.find((entry) => entry.id === voucher.partyId)?.n || "حساب غير موجود";
    const voucherInvoices = (voucher: VoucherRow) =>
      (voucher.allocations || []).map((allocation) => {
        const invoice = snapshot.docs.find((doc) => doc.id === allocation.invoiceId);
        return {
          code: invoice?.code || invoice?.id || allocation.invoiceId,
          amount: Number(allocation.amount) || 0
        };
      });
    const voucherAccounts = (voucher: VoucherRow) =>
      voucher.parts.map((part, index) => Number(part) > 0 ? accountNames[index] : "").filter(Boolean).join("، ") || "—";
    const voucherTreasury = (voucher: VoucherRow) =>
      voucher.treasuryName ||
      snapshot.treasuries.find((entry) => entry.id === voucher.treasuryId)?.name ||
      voucherAccounts(voucher);
    const voucherStatus = (voucher: VoucherRow) =>
      voucher.cancelledAt ? "ملغي" : voucher.off ? "موقوف" : "تمت";
    const voucherNumber = (voucher: VoucherRow) => voucher.code || voucher.id.slice(0, 12);
    const nextVoucherCode = (voucherDate: string) => {
      const prefix = String(voucherDate).slice(2, 4) + "-1-";
      const sequences = snapshot.vouchers
        .map((voucher) => String(voucher.code || ""))
        .filter((code) => code.startsWith(prefix))
        .map((code) => Number(code.slice(prefix.length)))
        .filter((sequence) => Number.isSafeInteger(sequence) && sequence > 0);
      return prefix + String(Math.max(0, ...sequences) + 1).padStart(6, "0");
    };
    const filteredVouchers = customerVouchers.filter((voucher) => {
      const invoices = voucherInvoices(voucher).map((entry) => entry.code).join(" ");
      const text = [
        voucher.code || voucher.id,
        voucher.id,
        voucherPartyName(voucher),
        voucher.note || "",
        voucher.methodName || "",
        invoices
      ].join(" ").toLowerCase();
      const queryMatches = !search.trim() || text.includes(search.trim().toLowerCase());
      const typeMatches = !filterType ||
        (filterType === "قبض" ? voucher.type === "قبض من عميل" : voucher.type === "رد لعميل");
      return queryMatches && typeMatches;
    });
    const pageCount = Math.max(1, Math.ceil(filteredVouchers.length / pageSize));
    const currentPage = Math.min(pageNumber, pageCount);
    const pagedVouchers = filteredVouchers.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    const openAdd = () => {
      setDate(today());
      setPartyId("");
      setMethodId(paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.id || paymentMethodsForUI[0]?.id || "cash");
      setTreasuryId(paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.treasuryId || "");
      setType("قبض");
      setAmount("");
      setNote("");
      setFiles([]);
      setSaving(false);
      setIsDraggingFiles(false);
      setLinkedRows([]);
      setAllocationMode("automatic");
      setSelectedId("");
      setActionMenuId("");
      setMode("create");
    };
    const openView = (voucher: VoucherRow) => {
      setSelectedId(voucher.id);
      setActionMenuId("");
      setMode("view");
    };
    const closeModal = () => setMode("list");
    const handlePartyChange = (nextPartyId: string) => {
      setPartyId(nextPartyId);
      setLinkedRows(type === "قبض" && allocationMode === "automatic" ? distribute(nextPartyId, value) : []);
    };
    const handleAmountChange = (raw: string) => {
      setAmount(raw);
      if (type === "قبض" && partyId && allocationMode === "automatic") setLinkedRows(distribute(partyId, Number(raw) || 0));
    };
    const changeAllocationMode = (nextMode: "automatic" | "custom") => {
      setAllocationMode(nextMode);
      setLinkedRows(type === "قبض" && partyId && nextMode === "automatic" ? distribute(partyId, value) : []);
    };
    const addLinkedInvoice = () => {
      const nextInvoice = invoiceCandidates.find((entry) => !linkedRows.some((row) => row.invoiceId === entry.doc.id));
      if (!nextInvoice) return feedback("لا توجد فاتورة آجلة أخرى غير مضافة لهذا العميل.", "error");
      setLinkedRows((rows) => [...rows, { invoiceId: nextInvoice.doc.id, amount: "0" }]);
    };
    const changeLinkedInvoice = (index: number, invoiceId: string) => {
      if (linkedRows.some((row, rowIndex) => rowIndex !== index && row.invoiceId === invoiceId)) {
        return feedback("الفاتورة مضافة بالفعل.", "error");
      }
      setLinkedRows((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, invoiceId } : row));
    };
    const changeLinkedAmount = (index: number, raw: string) => {
      setLinkedRows((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, amount: raw } : row));
    };
    const fillOutstanding = () => {
      setAmount(outstanding.toFixed(2));
      setAllocationMode("automatic");
      setLinkedRows(distribute(partyId, outstanding));
    };
    const readAttachment = (file: File): Promise<PartyAttachment> => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        dataUrl: String(reader.result || "")
      });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const addFiles = (incoming: File[]) => {
      if (!incoming.length) return;
      setFiles((current) => [...current, ...incoming]);
    };
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (saving) return;
      if (!party || !partyId) return feedback("اختر العميل من الحسابات الفعلية.", "error");
      if (!date) return feedback("تاريخ العملية مطلوب.", "error");
      if (!Number.isFinite(value) || value <= 0) return feedback("أدخل مبلغًا صحيحًا أكبر من صفر.", "error");
      if (!selectedMethod) return feedback("لا توجد طريقة دفع متاحة في إعدادات النظام.", "error");
      if (!selectedTreasury || !selectedTreasury.active) return feedback("الرجاء تحديد خزينة أو حساب بنكي فعلي وربطه بطريقة الدفع قبل حفظ السند.", "error");
      if (files.some((file) => file.size > 2 * 1024 * 1024) || files.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      }
      if (type === "قبض" && linkedRows.some((row) => !Number.isFinite(Number(row.amount)) || Number(row.amount) < 0)) {
        return feedback("راجع مبالغ توزيع الفواتير.", "error");
      }
      if (type === "قبض" && linkedTotal > value + 0.009) return feedback("إجمالي توزيع الفواتير أكبر من مبلغ السند.", "error");
      const accountIndex = resolvePaymentAccount(selectedMethod);
      if (!Number.isInteger(accountIndex) || accountIndex < 0 || accountIndex > 2) return feedback("طريقة الدفع مرتبطة بحساب غير صالح.", "error");
      const parts = [0, 0, 0];
      parts[accountIndex] = value;
      setSaving(true);
      try {
        const attachments = await Promise.all(files.map(readAttachment));
        const voucher = {
          id: makeId(),
          code: nextVoucherCode(date),
          type: type === "قبض" ? "قبض من عميل" : "رد لعميل",
          partyId,
          parts,
          note: note.trim(),
          date,
          allocations: type === "قبض"
            ? linkedRows.filter((row) => Number(row.amount) > 0).map((row) => ({ invoiceId: row.invoiceId, amount: Math.round(Number(row.amount) * 100) / 100 }))
            : [],
          attachments,
          branchId: selectedTreasury.branchId,
          paymentLines: [{
            account: accountIndex as 0 | 1 | 2, amount: value,
            paymentMethodId: selectedMethod.id, methodName: selectedMethod.name,
            treasuryId: selectedTreasury.id, treasuryName: selectedTreasury.name
          }],
          paymentMethodId: selectedMethod.id,
          methodName: selectedMethod.name,
          treasuryId: selectedTreasury.id,
          treasuryName: selectedTreasury.name,
          createdBy: username || "",
          createdAt: new Date().toISOString()
        };
        if (!(await run("voucher.create", { voucher }))) return;
        setMode("list");
        setSelectedId(voucher.id);
        setAmount("");
        setNote("");
        setFiles([]);
        setPartyId("");
        setLinkedRows([]);
        setDate(today());
      } catch (error) {
        feedback(getUserFacingError(error, "تعذر حفظ السند أو مرفقاته."), "error");
      } finally {
        setSaving(false);
      }
    };
    const cancelVoucher = async (voucher: VoucherRow) => {
      if (voucher.off || voucher.cancelledAt) return;
      const label = voucherNumber(voucher);
      if (!window.confirm("سيتم إلغاء السند " + label + " وعكس أثره على الأرصدة والفواتير المرتبطة. هل تريد المتابعة؟")) return;
      setActionMenuId("");
      await run("voucher.cancel", { voucherId: voucher.id, cancelledBy: username || "" });
    };
    const shareVoucher = async (voucher: VoucherRow) => {
      const lines = [
        snapshot.name,
        "السند: " + voucherNumber(voucher),
        "العميل: " + voucherPartyName(voucher),
        "النوع: " + (voucher.type === "قبض من عميل" ? "قبض" : "صرف"),
        "التاريخ: " + dateText(voucher.date),
        "المبلغ: " + formatMoney(voucherAmount(voucher)),
        "طريقة الدفع: " + (voucher.methodName || voucherAccounts(voucher)),
        "البيان: " + (voucher.note || "—")
      ];
      try {
        if (navigator.share) await navigator.share({ title: "سند " + voucherNumber(voucher), text: lines.join("\n") });
        else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(lines.join("\n"));
          feedback("تم نسخ تفاصيل السند.");
        } else window.prompt("انسخ تفاصيل السند:", lines.join("\n"));
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) feedback("تعذرت مشاركة السند على هذا الجهاز.", "error");
      }
    };
    const renderList = () => <>
      <div className="payment-toolbar">
        <div className="payment-toolbar-group">
          <button type="button" className="payment-btn payment-btn--primary" onClick={openAdd}><span>＋</span> إضافة</button>
          <button type="button" className="payment-btn payment-btn--light" onClick={() => setFiltersOpen((open) => !open)}>⌕ البحث والتصفية</button>
        </div>
        <div className="payment-toolbar-group">
          <button type="button" className="payment-refresh" title="تحديث قائمة المدفوعات" aria-label="تحديث قائمة المدفوعات" onClick={() => window.location.reload()}>↻</button>
          <nav className="payment-breadcrumb" aria-label="مسار التنقل"><span aria-label="الرئيسية">⌂</span><i>‹</i><span>المبيعات</span><i>‹</i><b>مدفوعات العملاء</b></nav>
        </div>
      </div>
      <div className={"payment-filter-panel" + (filtersOpen ? " is-open" : "")}>
        <label className="payment-field"><span>السند أو العميل أو الفاتورة</span><input value={search} onChange={(event) => { setSearch(event.target.value); setPageNumber(1); }} placeholder="ابحث برقم السند أو اسم العميل أو الفاتورة" /></label>
        <label className="payment-field"><span>نوع العملية</span><select value={filterType} onChange={(event) => { setFilterType(event.target.value); setPageNumber(1); }}><option value="">كل العمليات</option><option value="قبض">قبض</option><option value="صرف">صرف</option></select></label>
        <button type="button" className="payment-btn payment-btn--light" onClick={() => { setSearch(""); setFilterType(""); setPageNumber(1); }}>إعادة ضبط</button>
      </div>
      <div className="payment-table-wrap"><table className="payment-table">
        <thead><tr><th className="payment-actions-column">الخيارات</th><th>الحالة</th><th>التاريخ</th><th>الفواتير المرتبطة</th><th>الخزينة / الحساب</th><th>المبلغ</th><th>نوع العملية</th><th>العميل</th><th>السند</th><th>الرقم</th></tr></thead>
        <tbody>
          {pagedVouchers.map((voucher) => <tr key={voucher.id}>
            <td><div className="payment-row-menu">
              <button type="button" className="payment-dots" aria-label="خيارات السند" aria-expanded={actionMenuId === voucher.id} onClick={() => setActionMenuId((current) => current === voucher.id ? "" : voucher.id)}>⋮</button>
              {actionMenuId === voucher.id && <div className="payment-action-menu">
                <button type="button" onClick={() => openView(voucher)}>عرض التفاصيل</button>
                <button type="button" onClick={() => { openView(voucher); void shareVoucher(voucher); }}>مشاركة التفاصيل</button>
                {!voucher.off && !voucher.cancelledAt && <button type="button" className="is-danger" onClick={() => void cancelVoucher(voucher)}>إلغاء السند وعكسه</button>}
              </div>}
            </div></td>
            <td><span className={"payment-status" + (voucher.off || voucher.cancelledAt ? " payment-status--cancelled" : "")}>{voucherStatus(voucher)}</span></td>
            <td>{dateText(voucher.date)}</td>
            <td title={voucherInvoices(voucher).map((entry) => entry.code).join("، ")}>{voucherInvoices(voucher).map((entry) => entry.code).join("، ") || "—"}</td>
            <td>{voucherTreasury(voucher)}</td>
            <td><strong>{formatMoney(voucherAmount(voucher))}</strong></td>
            <td>{voucher.type === "قبض من عميل" ? "قبض" : "صرف"}</td>
            <td>{voucherPartyName(voucher)}</td>
            <td><b>{voucherNumber(voucher)}</b></td>
            <td title={voucher.id}>{voucher.id.slice(-8)}</td>
          </tr>)}
          {!pagedVouchers.length && <tr><td colSpan={10} className="payment-empty">لا توجد مدفوعات مسجلة تطابق البحث الحالي. ستظهر هنا السجلات الفعلية بعد تسجيل العمليات.</td></tr>}
        </tbody>
      </table></div>
      <div className="payment-pagination">
        <button type="button" className="payment-page-button" disabled={currentPage <= 1} onClick={() => setPageNumber((page) => Math.max(1, page - 1))}>‹</button>
        <span className="payment-page-current">{currentPage}</span>
        <button type="button" className="payment-page-button" disabled={currentPage >= pageCount} onClick={() => setPageNumber((page) => Math.min(pageCount, page + 1))}>›</button>
        <span>الصفحة</span>
        <input type="number" min="1" max={pageCount} value={currentPage} onChange={(event) => setPageNumber(Math.max(1, Math.min(pageCount, Number(event.target.value) || 1)))} />
        <span>من {pageCount}</span>
        <small>الإجمالي {filteredVouchers.length}</small>
      </div>
    </>;
    const renderAllocationRows = () => <>
      <table className="payment-linked-table">
        <thead><tr><th>الفاتورة</th><th>الإجمالي</th><th>المتبقي</th><th>المبلغ الموزع</th><th></th></tr></thead>
        <tbody>
          {linkedRows.map((row, index) => {
            const invoice = invoiceCandidates.find((entry) => entry.doc.id === row.invoiceId);
            const choices = invoiceCandidates.filter((entry) =>
              entry.doc.id === row.invoiceId || !linkedRows.some((other, otherIndex) => otherIndex !== index && other.invoiceId === entry.doc.id)
            );
            return <tr key={row.invoiceId}>
              <td><select value={row.invoiceId} onChange={(event) => changeLinkedInvoice(index, event.target.value)}>
                {choices.map((entry) => <option key={entry.doc.id} value={entry.doc.id}>{entry.doc.code || dateText(entry.doc.date)}</option>)}
              </select></td>
              <td><span className="payment-readonly-number">{formatMoney(invoice?.doc.total || 0)}</span></td>
              <td><span className="payment-readonly-number">{formatMoney(invoice?.due || 0)}</span></td>
              <td><input type="number" min="0" max={invoice?.due || 0} step="0.01" value={row.amount} onChange={(event) => changeLinkedAmount(index, event.target.value)} /></td>
              <td><button type="button" className="payment-remove-line" aria-label="إزالة الفاتورة" onClick={() => setLinkedRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>×</button></td>
            </tr>;
          })}
          {!linkedRows.length && <tr><td colSpan={5} className="payment-empty">لا توجد فواتير آجلة مفتوحة لهذا العميل، أو لم يتم توزيع مبلغ عليها بعد.</td></tr>}
        </tbody>
      </table>
      <div className="payment-linked-footer">
        <button type="button" className="payment-btn payment-btn--primary" onClick={addLinkedInvoice}>＋ إضافة فاتورة</button>
        <div><span>إجمالي التوزيع</span><b>{formatMoney(linkedTotal)}</b><span>غير موزع</span><b>{formatMoney(unallocated)}</b></div>
      </div>
    </>;
    const renderCreate = () => <form className="payment-form" onSubmit={(event) => void save(event)}>
      <div className="payment-form-grid">
        <label className="payment-field"><span>التاريخ <b>*</b></span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
        <label className="payment-field"><span>العميل <b>*</b></span><select value={partyId} onChange={(event) => handlePartyChange(event.target.value)} required><option value="">اختر العميل</option>{activeParties.filter((entry) => entry.c === 1).map((entry) => <option key={entry.id} value={entry.id}>{entry.n} · {formatMoney(entry.bal)}</option>)}</select></label>
      </div>
      <div className="payment-form-grid payment-form-grid--method">
        <div className="payment-method-treasury">
          <label className="payment-field"><span>طريقة الدفع <b>*</b></span>
            <select value={methodId} onChange={(event) => { const method = paymentMethodsForUI.find((entry) => entry.id === event.target.value); setMethodId(event.target.value); setTreasuryId(method?.treasuryId || ""); }} required>
              {paymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
            </select>
          </label>
          <label className="payment-field"><span>الخزينة / الحساب المرتبط <b>*</b></span><select value={treasuryId} onChange={(event) => setTreasuryId(event.target.value)} required disabled={selectedTreasuryOptions.length === 1}><option value="">اختر الحساب الذي سيستقبل / يصرف المبلغ</option>{selectedTreasuryOptions.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.code}</option>)}</select><small>{selectedTreasuryOptions.length === 1 ? "تم اختيار الحساب تلقائيًا لأنه الحساب الوحيد المتاح." : type === "قبض" ? "اختر الحساب الذي سيُضاف إليه المبلغ." : "اختر الحساب الذي سيُخصم منه المبلغ."}</small></label>
        </div>
        <label className="payment-field"><span>نوع العملية <b>*</b></span><select value={type} onChange={(event) => {
          const nextType = event.target.value as "قبض" | "صرف";
          setType(nextType);
          setLinkedRows(nextType === "قبض" && partyId ? distribute(partyId, value) : []);
        }}><option value="قبض">قبض من العميل</option><option value="صرف">صرف / رد للعميل</option></select></label>
      </div>
      <div className="payment-form-grid payment-form-grid--amount">
        <label className="payment-field"><span>المبلغ <b>*</b></span><input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => handleAmountChange(event.target.value)} required />
          {type === "قبض" && partyId && outstanding > 0 && <button type="button" className="payment-full-balance" onClick={fillOutstanding}>تحصيل كامل رصيد الفواتير الآجلة · {formatMoney(outstanding)}</button>}
        </label>
        <div />
      </div>
      {type === "قبض" && partyId && <section className="payment-invoices-section">
        <div className="payment-section-heading"><b>توزيع الدفعة على الفواتير</b><span>المتبقي على فواتير العميل: {formatMoney(outstanding)}</span></div>
        <div className="payment-allocation-mode" role="group" aria-label="طريقة توزيع الدفعة">
          <button type="button" className={"payment-btn " + (allocationMode === "automatic" ? "payment-btn--primary" : "payment-btn--light")} aria-pressed={allocationMode === "automatic"} onClick={() => changeAllocationMode("automatic")}>توزيع تلقائي</button>
          <button type="button" className={"payment-btn " + (allocationMode === "custom" ? "payment-btn--primary" : "payment-btn--light")} aria-pressed={allocationMode === "custom"} onClick={() => changeAllocationMode("custom")}>توزيع مخصص</button>
          {allocationMode === "custom" && <button type="button" className="payment-btn payment-btn--light" onClick={addLinkedInvoice}>＋ إضافة فاتورة</button>}
        </div>
        {allocationMode === "automatic" && <p className="payment-allocation-hint">يتم توزيع المبلغ تلقائيًا على الفواتير غير المسددة من الأقدم إلى الأحدث.</p>}
        {renderAllocationRows()}
        <div className="payment-allocation-summary">
          <span>إجمالي المبلغ المستلم: <b>{formatMoney(value)}</b></span>
          <span>الموزع على الفواتير: <b>{formatMoney(linkedTotal)}</b></span>
          <span>رصيد غير موزع للعميل: <b>{formatMoney(unallocated)}</b></span>
        </div>
        {linkedTotal > value + 0.009 && <p className="payment-validation-error">إجمالي التوزيع أكبر من مبلغ السند.</p>}
      </section>}
      <div className="payment-notes-section">
        <label className="payment-field"><span>الوصف / ملاحظات</span><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} /></label>
        <div className={"payment-attachment-panel" + (isDraggingFiles ? " is-dragging" : "")}
          onDragOver={(event) => { event.preventDefault(); setIsDraggingFiles(true); }}
          onDragLeave={(event) => { event.preventDefault(); setIsDraggingFiles(false); }}
          onDrop={(event) => { event.preventDefault(); setIsDraggingFiles(false); addFiles(Array.from(event.dataTransfer.files || [])); }}>
          <input className="payment-file-input" id="paymentVoucherAttachments" type="file" multiple
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
            onChange={(event) => { addFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
          <label htmlFor="paymentVoucherAttachments" className="payment-attachment-pick">
            <span aria-hidden="true">▧</span>
            <b>اضغط لرفع الملفات أو اسحبها هنا</b>
            <small>حتى 2 ميجابايت للملف الواحد و5 ميجابايت إجماليًا</small>
          </label>
          {files.length > 0 && <div className="payment-pending-files">
            {files.map((file, index) => <div key={file.name + "-" + file.size + "-" + index}>
              <span>{file.name} · {(file.size / 1024).toFixed(0)} KB</span>
              <button type="button" aria-label={"إزالة " + file.name} onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>×</button>
            </div>)}
          </div>}
        </div>
      </div>
      <div className="payment-modal-footer">
        <button type="submit" className="payment-btn payment-btn--success" disabled={saving}>{saving ? "جارٍ حفظ السند..." : "حفظ العملية · " + formatMoney(value)}</button>
        <button type="button" className="payment-btn payment-btn--light" onClick={closeModal} disabled={saving}>إغلاق</button>
      </div>
    </form>;
    const renderView = (voucher: VoucherRow) => {
      const allocations = voucherInvoices(voucher);
      const reversed = voucher.off || Boolean(voucher.cancelledAt);
      return <>
        <div className="payment-summary-cards">
          <div className="payment-summary-grid payment-summary-grid--top">
            <article><small>العميل</small><b className="payment-value-link">{voucherPartyName(voucher)}</b></article>
            <article><small>المستند</small><div className="payment-document-actions"><button type="button" onClick={() => void printDocument()}>طباعة</button><button type="button" onClick={() => void saveDocumentPdf()}>PDF</button><button type="button" onClick={() => void shareVoucher(voucher)}>مشاركة</button></div></article>
            <article><small>الحالة</small><b className={reversed ? "payment-value-danger" : "payment-value-green"}>{voucherStatus(voucher)}</b></article>
            <article><small>سند القبض</small><b className="payment-value-link">{voucherNumber(voucher)}</b></article>
          </div>
          <div className="payment-summary-grid payment-summary-grid--bottom">
            <article><small>المستخدم</small><b>{voucher.createdBy || "غير مسجل في السجل القديم"}</b></article>
          </div>
        </div>
        <div className="payment-view-meta">
          <label><small>قالب المستند</small><select value={selectedGeneralTemplate?.id || ""} onChange={(event) => setGeneralTemplateId(event.target.value)}>{generalDocumentTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select></label>
          <div><small>التاريخ</small><b>{dateText(voucher.date)}</b></div>
          <div><small>نوع العملية</small><b>{voucher.type === "قبض من عميل" ? "قبض" : "صرف / رد لعميل"}</b></div>
          <div><small>طريقة الدفع</small><b>{voucher.methodName || voucherAccounts(voucher)}</b></div>
          <div><small>الخزينة / الحساب</small><b>{voucherTreasury(voucher)}</b></div>
          <div><small>المبلغ</small><b>{formatMoney(voucherAmount(voucher))}</b></div>
        </div>
        {voucher.type === "قبض من عميل" && <section className="payment-invoices-section">
          <div className="payment-section-heading"><b>الفواتير المرتبطة</b><span>توزيع محفوظ داخل السند</span></div>
          <table className="payment-linked-table"><thead><tr><th>الفاتورة</th><th>المبلغ المسدد</th></tr></thead><tbody>
            {allocations.map((entry) => <tr key={entry.code}><td>{entry.code}</td><td>{formatMoney(entry.amount)}</td></tr>)}
            {!allocations.length && <tr><td colSpan={2} className="payment-empty">لا يوجد توزيع فواتير مسجل لهذا السند.</td></tr>}
          </tbody></table>
        </section>}
        <div className="payment-notes-section payment-view-notes">
          <div><small>الوصف / ملاحظات</small><p>{voucher.note || "لا توجد ملاحظات محفوظة."}</p></div>
          <div><small>معرّف السجل</small><p dir="ltr">{voucher.id}</p>
            <div className="payment-saved-attachments"><small>المرفقات</small>
              {(voucher.attachments || []).map((attachment, index) => <a key={attachment.name + "-" + index} href={attachment.dataUrl} download={attachment.name} target="_blank" rel="noreferrer">{attachment.name}</a>)}
              {!(voucher.attachments || []).length && <p>لا توجد مرفقات محفوظة.</p>}
            </div>
          </div>
        </div>
        {voucher.cancelledAt && <div className="payment-cancel-note">تم إلغاء السند بتاريخ {dateText(voucher.cancelledAt.slice(0, 10))} بواسطة {voucher.cancelledBy || "مستخدم غير محدد"} مع عكس أثره المحاسبي.</div>}
        <div className="payment-modal-footer">
          {!reversed && <button type="button" className="payment-btn payment-btn--danger" onClick={() => void cancelVoucher(voucher)}>إلغاء السند وعكسه</button>}
          <button type="button" className="payment-btn payment-btn--light" onClick={closeModal}>إغلاق</button>
        </div>
      </>;
    };
    return <section className="payment-page">
      {mode === "list" && renderList()}
      {(mode === "create" || (mode === "view" && selectedVoucher)) && <div className="payment-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
        <section className="payment-modal" role="dialog" aria-modal="true" aria-label={mode === "create" ? "إضافة عملية دفع عميل" : "عرض عملية دفع عميل"}>
          <header className="payment-modal-header"><h2>{mode === "create" ? "إضافة عملية دفع عميل" : "عرض عملية دفع عميل"}</h2><button type="button" aria-label="إغلاق" onClick={closeModal}>×</button></header>
          <div className="payment-modal-body">{mode === "create" ? renderCreate() : selectedVoucher ? renderView(selectedVoucher) : null}</div>
        </section>
      </div>}
      {mode === "view" && selectedVoucher && <div className="payment-print-sheet">
        <header><div><h1>{snapshot.name}</h1><p>سند {selectedVoucher.type === "قبض من عميل" ? "قبض عميل" : "رد مبلغ لعميل"}</p></div><div><b>{voucherNumber(selectedVoucher)}</b><p>{dateText(selectedVoucher.date)}</p></div></header>
        <div className="payment-print-meta"><p>العميل: {voucherPartyName(selectedVoucher)}</p><p>نوع العملية: {selectedVoucher.type === "قبض من عميل" ? "قبض" : "صرف / رد"}</p><p>طريقة الدفع: {selectedVoucher.methodName || voucherAccounts(selectedVoucher)}</p><p>الحساب: {voucherTreasury(selectedVoucher)}</p><p>المستخدم: {selectedVoucher.createdBy || "—"}</p><p>الحالة: {voucherStatus(selectedVoucher)}</p></div>
        <table><thead><tr><th>الفاتورة</th><th>المبلغ</th></tr></thead><tbody>
          {voucherInvoices(selectedVoucher).map((entry) => <tr key={entry.code}><td>{entry.code}</td><td>{formatMoney(entry.amount)}</td></tr>)}
          {!voucherInvoices(selectedVoucher).length && <tr><td colSpan={2}>لا توجد فواتير مرتبطة</td></tr>}
        </tbody></table>
        <div className="payment-print-total"><b>إجمالي السند: {formatMoney(voucherAmount(selectedVoucher))}</b></div>
        <p className="payment-print-notes">البيان: {selectedVoucher.note || "—"}</p>
        <p className="payment-print-notes">المرفقات: {(selectedVoucher.attachments || []).map((attachment) => attachment.name).join("، ") || "—"}</p>
        {(selectedGeneralTemplate?.stampDataUrl || selectedGeneralTemplate?.signatureLeft || selectedGeneralTemplate?.signatureRight) && <div style={{display:"grid",gridTemplateColumns:"1fr auto 1fr",alignItems:"end",gap:16,marginTop:34}}>
          <div style={{textAlign:"center"}}><p>التوقيع الأول</p><b>{selectedGeneralTemplate?.signatureLeft || "________________"}</b></div>
          {selectedGeneralTemplate?.stampDataUrl && <img src={selectedGeneralTemplate.stampDataUrl} alt="ختم المنشأة" style={{width:100,height:100,objectFit:"contain"}}/>}
          <div style={{textAlign:"center"}}><p>التوقيع الثاني</p><b>{selectedGeneralTemplate?.signatureRight || "________________"}</b></div>
        </div>}
        {selectedGeneralTemplate?.footerText && <p className="payment-print-notes" style={{textAlign:"center",marginTop:24}}>{selectedGeneralTemplate.footerText}</p>}
      </div>}
    </section>;
  }


    function PosScreen() {
    type Payment = { account: 0 | 1 | 2; amount: number; paymentMethodId?: string; methodName?: string; treasuryId?: string; treasuryName?: string };
    type Cart = { id: string; partyId: string; lines: InvoiceLine[]; discount: number; discountApprovedBy?: string; payments: Payment[]; note?: string; sellerId?: string };
    const initialPosPartnerList = String(activeBranches[0]?.partnerList || "");
    const cashierIdentity = [username, snapshot.users.find((user) => user.user === username)?.n || ""].filter(Boolean);
    const businessDomainKey = getBusinessDomainSourceKey(snapshot.businessDomainKey, snapshot.businessDomainName);
    const businessDomainLabel = String(snapshot.businessDomainName || snapshot.businessStoreName || businessDomainKey || "النشاط");
    const shippingDomainKeys = new Set(["cashier","clothing-commerce","supermarket","farms","factories","pharmacy","computer-shop","spare-parts","mobile-electronics","home-electrical","building-materials","cosmetics-perfumes","car-parts","bookstores","computers-laptops","electrical-lighting","tools-hardware","paints","furniture","detergents-plastics","toys-gifts","medical-supplies","agri-supplies","motorcycle-parts","watches-accessories","other-business"]);
    const supportsShippingOrders = shippingDomainKeys.has(businessDomainKey) || businessDomainKey.startsWith("custom-");
    const posTaxRates = Array.isArray(preferences.taxRates)
      ? preferences.taxRates as Array<{ id: string; name: string; rate: number; included: boolean }>
      : [];
    const posInventorySettings = preferences.inventory && typeof preferences.inventory === "object"
      ? preferences.inventory as Record<string, unknown>
      : {};
    const defaultPosTaxId = String(posInventorySettings.defaultTaxId || "");
    const paymentTreasuriesForMethod = (method: { accountType?: string; treasuryId?: string }, targetBranchId: string) => {
      const activeShiftForBranch = snapshot.cashierShifts.find((shift) =>
        cashierIdentity.includes(shift.cashier) && shift.branchId === targetBranchId && shift.status === "مفتوحة"
      );
      const deviceTillId = method.accountType === "الخزائن النقدية" ? activeShiftForBranch?.posTreasuryId : undefined;
      return snapshot.treasuries.filter((treasury) =>
        treasury.active && (treasury.type === "bank"
          ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(targetBranchId)
          : treasury.branchId === targetBranchId) && treasury.receive &&
        (method.accountType === "الحسابات البنكية" ? treasury.type === "bank" :
          method.accountType === "الخزائن النقدية" ? treasury.type === "cash" : method.accountType === "محافظ إلكترونية" ? treasury.type === "wallet" : false) &&
        (deviceTillId ? treasury.id === deviceTillId : !method.treasuryId || treasury.id === method.treasuryId)
      );
    };
    const refundTreasuriesForMethod = (method: { accountType?: string; treasuryId?: string }, targetBranchId: string) => {
      const activeShiftForBranch = snapshot.cashierShifts.find((shift) =>
        cashierIdentity.includes(shift.cashier) && shift.branchId === targetBranchId && shift.status === "مفتوحة"
      );
      const deviceTillId = method.accountType === "الخزائن النقدية" ? activeShiftForBranch?.posTreasuryId : undefined;
      return snapshot.treasuries.filter((treasury) =>
        treasury.active && (treasury.type === "bank"
          ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(targetBranchId)
          : treasury.branchId === targetBranchId) && treasury.issue &&
        (method.accountType === "الحسابات البنكية" ? treasury.type === "bank" :
          method.accountType === "الخزائن النقدية" ? treasury.type === "cash" : method.accountType === "محافظ إلكترونية" ? treasury.type === "wallet" : false) &&
        (deviceTillId ? treasury.id === deviceTillId : !method.treasuryId || treasury.id === method.treasuryId)
      );
    };
    const buildPosPayment = (method: typeof posPaymentMethodsForUI[number], amount: number): Payment => {
      const activeShiftForBranch = snapshot.cashierShifts.find((shift) =>
        cashierIdentity.includes(shift.cashier) && shift.branchId === branchId && shift.status === "مفتوحة"
      );
      const treasuryId = method.accountType === "الخزائن النقدية" && activeShiftForBranch?.posTreasuryId
        ? activeShiftForBranch.posTreasuryId : method.treasuryId;
      const treasury = treasuryId ? snapshot.treasuries.find((entry) => entry.id === treasuryId && entry.active) : undefined;
      return {
        account: resolvePaymentAccount(method) as 0 | 1 | 2, amount,
        paymentMethodId: method.id, methodName: method.name,
        ...(treasury ? { treasuryId: treasury.id, treasuryName: treasury.name } : {})
      };
    };
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const blank = (): Cart => ({ id: makeId(), partyId: activeParties.find((x) => x.c === 1 && isPartyAvailableInBranch(snapshot, x, branchId))?.id || "", lines: [], discount: 0, payments: [] });
    const [carts, setCarts] = useState<Cart[]>([blank()]);
    const [scaleStatus, setScaleStatus] = useState<"searching" | "connected" | "disconnected">("searching");
    const [scalePort, setScalePort] = useState("");
    const [scaleWeight, setScaleWeight] = useState<number | null>(null);
    const scaleReadings = useRef<number[]>([]);
    const [at, setAt] = useState(0);
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const [unknownBarcode, setUnknownBarcode] = useState("");
    const deferredSearch = useDeferredValue(search);
    const [category, setCategory] = useState("");
    const [selected, setSelected] = useState(0);
    const [payOpen, setPayOpen] = useState(false);
    const [receiptId, setReceiptId] = useState("");
    const [pendingPrint, setPendingPrint] = useState(false);
    const [receiptDraft, setReceiptDraft] = useState<InvoiceDoc | null>(null);
    const [returnId, setReturnId] = useState("");
    const [returnReason, setReturnReason] = useState("مرتجع من نقاط البيع");
    const [returnQuantities, setReturnQuantities] = useState<Record<string,string>>({});
    const [returnRefundMethodId, setReturnRefundMethodId] = useState(defaultPosPaymentMethod?.id || "");
    const [returnRefundTreasuryId, setReturnRefundTreasuryId] = useState("");
    const [invoicePayId, setInvoicePayId] = useState("");
    const [invoicePayAmount, setInvoicePayAmount] = useState("");
    const [invoicePayMethodId, setInvoicePayMethodId] = useState(defaultPosPaymentMethod?.id || "");
    const [invoicePayTreasuryId, setInvoicePayTreasuryId] = useState("");
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const [cashOperationKind, setCashOperationKind] = useState<"استلام نقدي"|"تسليم نقدي"| "">("");
    const [cashOperationTreasuryId, setCashOperationTreasuryId] = useState("");
    const [cashOperationAmount, setCashOperationAmount] = useState("");
    const [cashOperationNote, setCashOperationNote] = useState("");
    const [drawerExpenseOpen, setDrawerExpenseOpen] = useState(false);
    const [drawerExpenseAmount, setDrawerExpenseAmount] = useState("");
    const [drawerExpenseCategory, setDrawerExpenseCategory] = useState("مصروفات نقاط البيع");
    const [drawerExpenseNote, setDrawerExpenseNote] = useState("");
    const [drawerExpenseAccountCode, setDrawerExpenseAccountCode] = useState(snapshot.financeAccounts.find((account) => account.active && account.code.startsWith("5") && !snapshot.financeAccounts.some((child) => child.parent === account.code && child.active))?.code || "");
    const [customerReceiptOpen, setCustomerReceiptOpen] = useState(false);
    const [customerReceiptPartyId, setCustomerReceiptPartyId] = useState("");
    const [customerReceiptInvoiceId, setCustomerReceiptInvoiceId] = useState("");
    const [customerReceiptAmount, setCustomerReceiptAmount] = useState("");
    const [customerReceiptNote, setCustomerReceiptNote] = useState("");
    useEffect(() => {
      const handlePosKeys = (event: KeyboardEvent) => {
        if (event.key === "F1") { event.preventDefault(); setShortcutsOpen((open) => !open); }
        else if (event.key === "F2") { event.preventDefault(); setTab("products"); }
        else if (event.key === "F3") { event.preventDefault(); setTab("customers"); }
        else if (event.key === "F4") { event.preventDefault(); if (carts[at]?.lines.length) setPayOpen(true); }
        else if (event.key === "Escape" && shortcutsOpen) setShortcutsOpen(false);
      };
      window.addEventListener("keydown", handlePosKeys);
      return () => window.removeEventListener("keydown", handlePosKeys);
    }, [at,carts,shortcutsOpen]);
    useEffect(() => {
      if ((!supportsShippingOrders && tab === "shipping") || (!businessDomainKey && tab === "offers")) setTab("products");
    }, [supportsShippingOrders, businessDomainKey, tab]);
    const cart = carts[at] || carts[0];
    const update = (patch: Partial<Cart>) => setCarts((old) => old.map((x, i) => i === at ? { ...x, ...patch } : x));
    useEffect(() => {
      if (businessDomainKey !== "supermarket") return;
      const bridge = (window as Window & { rrrDesktop?: { onScale?: (callback: (event: { type: string; port?: string; raw?: string }) => void) => () => void } }).rrrDesktop;
      if (!bridge?.onScale) {
        setScaleStatus("disconnected");
        return;
      }
      setScaleStatus("searching");
      const unsubscribe = bridge.onScale((event) => {
        if (event.type === "connected") {
          setScaleStatus("connected");
          setScalePort(String(event.port || ""));
          return;
        }
        if (event.type === "disconnected") {
          setScaleStatus("searching");
          setScalePort("");
          scaleReadings.current = [];
          return;
        }
        if (event.type !== "data") return;
        const raw = String(event.raw || "");
        if (!/\bST\s*,\s*GS\b/i.test(raw)) return;
        const match = raw.match(/(-?\s*\d+(?:[.,]\d+)?)\s*(kg|g|lb)/i);
        if (!match) return;
        let weight = Number(match[1].replace(/\s/g, "").replace(",", "."));
        const unit = String(match[2] || "kg").toLowerCase();
        if (unit === "g") weight /= 1000;
        else if (unit === "lb") weight *= 0.45359237;
        if (!Number.isFinite(weight) || weight < 0 || weight > 1000) return;
        const readings = [...scaleReadings.current, weight].slice(-3);
        scaleReadings.current = readings;
        if (readings.length < 3 || Math.max(...readings) - Math.min(...readings) > 0.02) return;
        const stableWeight = Math.round(readings.reduce((sum, value) => sum + value, 0) / readings.length * 1000) / 1000;
        setScaleWeight(stableWeight);
        const line = cart.lines[selected];
        if (line) {
          const lines = cart.lines.map((entry, index) => index === selected ? { ...entry, q: stableWeight } : entry);
          update({ lines });
        }
      });
      return () => unsubscribe?.();
    }, [businessDomainKey, cart.lines, selected, at]);
    const branchPartnerList = getBranchPartnerList(snapshot, branchId);
    const selectablePosParties = activeParties.filter((party) => party.c === 1 && isPartyAvailableInBranch(snapshot, party, branchId));
    const customer = selectablePosParties.find((x) => x.id === cart.partyId && x.c === 1);
    const subtotal = sum(cart.lines.map((x) => x.q * x.p));
    const posTaxLines = cart.lines.map((line) => {
      const item = activeItems.find((entry) => entry.id === line.itemId);
      const taxId = line.taxId || item?.taxId || defaultPosTaxId;
      const tax = posTaxRates.find((entry) => entry.id === taxId);
      const lineGross = Number(line.q || 0) * Number(line.p || 0);
      const invoiceDiscountShare = subtotal > 0 ? cart.discount * lineGross / subtotal : 0;
      const taxable = Math.max(0, lineGross - invoiceDiscountShare);
      const rate = Math.max(0, Number(tax?.rate || 0));
      const included = Boolean(tax?.included);
      const value = tax && rate > 0 ? taxable * rate / (included ? 100 + rate : 100) : 0;
      return { line, taxId: tax?.id || "", rate, included, exclusive: included ? 0 : value, includedAmount: included ? value : 0 };
    });
    const posExclusiveTax = sum(posTaxLines.map((entry) => entry.exclusive));
    const posIncludedTax = sum(posTaxLines.map((entry) => entry.includedAmount));
    const posTaxAmount = Math.round((posExclusiveTax + posIncludedTax) * 100) / 100;
    const total = Math.max(0, Math.round((subtotal - cart.discount + posExclusiveTax) * 100) / 100);
    const paid = sum(cart.payments.map((x) => x.amount));
    const cash = sum(cart.payments.filter((x) => x.account === 0).map((x) => x.amount));
    const productSearchIndex = useMemo(() => activeItems.map((item) => ({
      item,
      searchText: (item.n + item.code + item.bar + (item.variants || []).map((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model].join(" ")).join(" ")).toLowerCase()
    })), [activeItems]);
    const productSearchTerm = deferredSearch.trim().toLowerCase();
    const products = useMemo(() => productSearchIndex
      .filter((entry) => {
        const itemCategory = String(entry.item.cat || "").trim();
        return (!category || itemCategory.toLocaleLowerCase() === category.trim().toLocaleLowerCase() || snapshot.categoryParents?.[itemCategory] === category) &&
          (!productSearchTerm || entry.searchText.includes(productSearchTerm));
      })
      .map((entry) => entry.item), [productSearchIndex, category, productSearchTerm, snapshot.categoryParents]);
    const categories = useMemo(() => categoriesFor(snapshot).sort((a, b) => a.localeCompare(b, "ar")), [snapshot.categories, snapshot.items]);
    const branchProductList = getBranchProductList(snapshot, branchId);
    const selectablePosProducts = products.filter((item) => (!category || String(item.cat || "").trim() === category || snapshot.categoryParents?.[String(item.cat || "").trim()] === category) && isItemAvailableInBranch(snapshot, item, branchId));
    const matchesPosInvoiceDomain = (sourceSystem: unknown) => businessDomainKey
      ? String(sourceSystem || "") === businessDomainKey || (businessDomainKey === "clothing-commerce" && String(sourceSystem || "") === "clothing")
      : !String(sourceSystem || "");
    const invoices = useMemo(() => snapshot.docs.filter((x) => (x.name === "المبيعات" || x.name === "مرتجع مبيعات") && (businessDomainKey
      ? String(x.sourceSystem || "") === businessDomainKey || (businessDomainKey === "clothing-commerce" && String(x.sourceSystem || "") === "clothing")
      : !String(x.sourceSystem || ""))), [snapshot.docs, businessDomainKey]);
    const activeShift = snapshot.cashierShifts.find((shift) => cashierIdentity.includes(shift.cashier) && shift.branchId === branchId && shift.status === "مفتوحة");
    const activeDrawerDevice = activeShift && Array.isArray(posSettings.devices)
      ? (posSettings.devices as Array<{id:string;active?:boolean;manualOpenDrawer?:boolean}>).find((device) => device.id === activeShift.deviceId && device.active !== false)
      : undefined;
    const canManuallyOpenDrawer = activeDrawerDevice?.manualOpenDrawer === true;
    const cashOperationTreasuries = activeShift ? snapshot.treasuries.filter((treasury) => treasury.active && treasury.id !== activeShift.posTreasuryId &&
      (treasury.type === "bank" ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(activeShift.branchId) : treasury.branchId === activeShift.branchId) &&
      treasury.category !== "pos" && ["cash","bank","wallet"].includes(treasury.type) &&
      (cashOperationKind === "استلام نقدي" ? treasury.issue : treasury.receive)) : [];
    const posExpenseAccounts = snapshot.financeAccounts.filter((account) => account.active && account.code.startsWith("5") &&
      !snapshot.financeAccounts.some((child) => child.parent === account.code && child.active));
    const beginCashOperation = (kind: "استلام نقدي"|"تسليم نقدي") => {
      if (!activeShift?.posTreasuryId) return feedback("لا توجد جلسة مفتوحة مرتبطة بصندوق نقاط البيع.", "error");
      setCashOperationKind(kind); setCashOperationTreasuryId(""); setCashOperationAmount(""); setCashOperationNote("");
    };
    const submitCashOperation = async () => {
      if (!activeShift?.posTreasuryId) return feedback("لا توجد جلسة مفتوحة مرتبطة بصندوق نقاط البيع.", "error");
      const amount = Number(cashOperationAmount);
      const treasury = cashOperationTreasuries.find((entry) => entry.id === cashOperationTreasuryId);
      if (!Number.isFinite(amount) || amount <= 0 || !treasury || !cashOperationKind) return feedback("أدخل مبلغًا صحيحًا واختر حساب التحويل.", "error");
      if (await run("shift.cash.transfer", { shiftId: activeShift.id, branchId: activeShift.branchId, kind: cashOperationKind, treasuryId: treasury.id, amount, note: cashOperationNote })) {
        const completedKind = cashOperationKind;
        setCashOperationKind(""); setCashOperationTreasuryId(""); setCashOperationAmount(""); setCashOperationNote("");
        feedback(completedKind === "استلام نقدي" ? "تم استلام النقدية إلى درج الجهاز وتسجيل القيد." : "تم تسليم النقدية إلى الوجهة المحددة وتسجيل القيد.");
      }
    };
    const submitDrawerExpense = async () => {
      if (!activeShift?.posTreasuryId) return feedback("لا توجد جلسة مفتوحة مرتبطة بصندوق نقاط البيع.", "error");
      const amount = Number(drawerExpenseAmount);
      const expenseAccount = posExpenseAccounts.find((account) => account.code === drawerExpenseAccountCode);
      if (!Number.isFinite(amount) || amount <= 0 || !drawerExpenseCategory.trim() || !expenseAccount) return feedback("أدخل مبلغ المصروف واختر حساب مصروف تفصيليًا.", "error");
      if (await run("expense.create", { kind: "مصروف", category: drawerExpenseCategory.trim(), amount, account: 0, accountCode: expenseAccount.code,
        treasuryId: activeShift.posTreasuryId, branchId: activeShift.branchId, shiftId: activeShift.id, note: drawerExpenseNote, date: today(), createdBy: username })) {
        setDrawerExpenseOpen(false); setDrawerExpenseAmount(""); setDrawerExpenseNote("");
        feedback("تم تسجيل مصروف الدرج وربطه بجلسة نقاط البيع.");
      }
    };
    const customerReceiptInvoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && matchesPosInvoiceDomain(doc.sourceSystem) && doc.status !== "cancelled" && !doc.cancelledAt &&
      doc.partyId === customerReceiptPartyId && String(doc.branchId || branchId) === branchId &&
      Number(doc.total || 0) - Number(doc.paidAmount ?? (Array.isArray(doc.paymentParts) ? sum(doc.paymentParts.map((part) => Number(part.amount || 0))) : Number(doc.pay) >= 0 ? doc.total : 0)) > 0.009);
    const beginCustomerReceipt = () => {
      if (!activeShift?.posTreasuryId) return feedback("لا توجد جلسة مفتوحة مرتبطة بصندوق نقاط البيع.", "error");
      setCustomerReceiptPartyId(cart.partyId || selectablePosParties[0]?.id || "");
      setCustomerReceiptInvoiceId("");
      setCustomerReceiptAmount("");
      setCustomerReceiptNote("");
      setCustomerReceiptOpen(true);
    };
    const submitCustomerReceipt = async () => {
      if (!activeShift?.posTreasuryId) return feedback("لا توجد جلسة مفتوحة مرتبطة بصندوق نقاط البيع.", "error");
      const party = selectablePosParties.find((entry) => entry.id === customerReceiptPartyId);
      const amount = Math.round(Number(customerReceiptAmount) * 100) / 100;
      const invoice = customerReceiptInvoices.find((entry) => entry.id === customerReceiptInvoiceId);
      if (!party) return feedback("اختر العميل.", "error");
      if (!Number.isFinite(amount) || amount <= 0) return feedback("أدخل مبلغ تحصيل صحيحًا.", "error");
      if (customerReceiptInvoiceId && !invoice) return feedback("الفاتورة المحددة لم تعد مفتوحة أو لا تتبع العميل والفرع الحاليين.", "error");
      if (invoice) {
        const paidAmount = Number(invoice.paidAmount ?? (Array.isArray(invoice.paymentParts) ? sum(invoice.paymentParts.map((part) => Number(part.amount || 0))) : Number(invoice.pay) >= 0 ? invoice.total : 0));
        const due = Math.max(0, Math.round((Number(invoice.total || 0) - paidAmount) * 100) / 100);
        if (amount > due + 0.009) return feedback("مبلغ التحصيل أكبر من المتبقي على الفاتورة.", "error");
      }
      const saved = await run("voucher.create", { voucher: {
        id: makeId(), type: "قبض من عميل", partyId: party.id, branchId: activeShift.branchId, shiftId: activeShift.id,
        parts: [amount, 0, 0],
        paymentLines: [{ account: 0, amount, methodName: "نقدي", treasuryId: activeShift.posTreasuryId, treasuryName: activeShift.posTreasuryName }],
        allocations: invoice ? [{ invoiceId: invoice.id, amount }] : [],
        note: customerReceiptNote.trim() || "تحصيل نقدي من نقاط البيع", date: today(), createdBy: username
      } });
      if (saved) {
        setCustomerReceiptOpen(false); setCustomerReceiptInvoiceId(""); setCustomerReceiptAmount(""); setCustomerReceiptNote("");
        feedback(invoice ? "تم تحصيل الدفعة وربطها بالفاتورة." : "تم تسجيل سند قبض العميل وربطه بجلسة نقاط البيع.");
      }
    };
    const receipt = receiptDraft?.id === receiptId ? receiptDraft : snapshot.docs.find((x) => x.id === receiptId);
    const receiptJournal = receipt ? snapshot.journalEntries.find((entry) => entry.id === "invoice-journal:" + receipt.id) : undefined;
    const posInvoiceTemplate = snapshot.systemSettings.invoiceTemplates.find((template) => template.id === String(posSettings.templateId || ""));
    useEffect(() => {
      if (!pendingPrint || !receipt) return;
      const handle = window.setTimeout(() => { void printDocument("receipt", { documentId: receipt.id }); setPendingPrint(false); }, 180);
      return () => window.clearTimeout(handle);
    }, [pendingPrint, receipt?.id]);
    const receiptBranch = receipt ? snapshot.branches.find((entry) => entry.id === receipt.branchId) : undefined;
    const receiptHeaderLines = receipt && posInvoiceTemplate?.showCompany !== false ? [
      snapshot.name,
      [receiptBranch?.n, receiptBranch?.address].filter(Boolean).join(" · "),
      [receiptBranch?.phone, posInvoiceTemplate?.showTaxNumbers !== false && receiptBranch?.tax ? "الرقم الضريبي: " + receiptBranch.tax : ""].filter(Boolean).join(" · ")
    ].filter((line) => Boolean(line.trim())) : [];
    const receiptSubtotal = receipt ? sum(receipt.cart.map((line) => Number(line.q || 0) * Number(line.p || 0))) : 0;
    const receiptPaid = receipt ? Math.min(Number(receipt.total || 0), Math.max(0, Number(receipt.paidAmount ?? (receipt.pay === -1 ? 0 : receipt.total)))) : 0;
    const receiptDue = receipt ? Math.max(0, Number(receipt.total || 0) - receiptPaid) : 0;
    const receiptFormatMoney = (amount: number) => Number(amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const receiptPaymentNames = receipt ? Array.from(new Set((receipt.paymentParts || [])
      .filter((part) => Number(part.amount || 0) > 0)
      .map((part) => part.methodName || posPaymentMethodsForUI.find((method) => method.id === part.paymentMethodId)?.name || part.treasuryName || ["الخزينة", "البنك", "المحفظة"][part.account] || "غير محدد"))) : [];
    const receiptPaymentMethod = receiptPaymentNames.length
      ? receiptPaymentNames.join("، ")
      : receipt?.pay === -1 ? "آجل"
      : receipt?.pay !== null && receipt?.pay !== undefined ? ["الخزينة", "البنك", "المحفظة"][receipt.pay] || "غير محدد"
      : "غير محدد";
    const addItem = (
      item: ShopItem,
      variant?: NonNullable<ShopItem["variants"]>[number],
      scannedScale?: { quantity: number; price?: number },
      unit?: NonNullable<ShopItem["units"]>[number]
    ) => {
      const weighedQuantity = scannedScale?.quantity ?? (businessDomainKey === "supermarket" && scaleWeight !== null ? scaleWeight : 1);
      const unitFactor = Math.max(0.0001, Number(unit?.conversionFactor || 1));
      const variantId = variant?.id;
      const unitId = unit?.id || "base";
      const currentQuantity = cart.lines
        .filter((line) => line.itemId === item.id && String(line.variantId || "") === String(variantId || ""))
        .reduce((sum, line) => sum + line.q * Number(line.unitFactor || 1), 0);
      const available = variant ? Number(variant.stock[branchId] || 0) : Number(item.stock[branchId] || 0);
      if (item.kind !== "service" && currentQuantity + weighedQuantity * unitFactor > available + 0.000001) {
        return feedback("الكمية غير متاحة لهذا الصنف في الفرع المحدد.", "error");
      }
      const standardPrice = variant?.price ?? item.price;
      const basePrice = scannedScale?.price ?? (unit
        ? (unit.price !== undefined ? Number(unit.price) : standardPrice * unitFactor)
        : standardPrice);
      const todayKey = today();
      const promotion = scannedScale?.price !== undefined ? undefined : (businessDomainKey ? snapshot.clothingPromotions.filter((offer) => String(offer.sourceSystem || "clothing") === businessDomainKey) : []).filter((offer) => offer.active && offer.startsAt <= todayKey && offer.endsAt >= todayKey &&
        (offer.target === "all" || (offer.target === "category" && offer.targetId === item.cat) || (offer.target === "item" && offer.targetId === item.id)))
        .sort((a, b) => (b.kind === "p" ? basePrice * b.value / 100 : b.value) - (a.kind === "p" ? basePrice * a.value / 100 : a.value))[0];
      const salePrice = scannedScale?.price !== undefined ? scannedScale.price : promotion ? Math.max(0, basePrice - (promotion.kind === "p" ? basePrice * promotion.value / 100 : promotion.value)) : basePrice;
      const index = cart.lines.findIndex((line) => line.itemId === item.id &&
        String(line.variantId || "") === String(variantId || "") && String(line.unitId || "base") === unitId);
      const lines = cart.lines.slice();
      if (index >= 0) lines[index] = { ...lines[index], q: lines[index].q + weighedQuantity, ...(scannedScale?.price !== undefined ? { p: salePrice } : {}) };
      else {
        const taxId = item.taxId || defaultPosTaxId;
        const tax = posTaxRates.find((entry) => entry.id === taxId);
        lines.push({
          itemId: item.id,
          ...(variantId ? { variantId } : {}),
          ...(unit ? { unitId: unit.id, unitFactor, unit: unit.name, unitBarcode: unit.barcode } : {}),
          q: weighedQuantity,
          p: salePrice,
          cost: variant?.cost ?? (unit?.cost !== undefined ? unit.cost : item.cost * unitFactor),
          ...(tax ? { taxId: tax.id, taxRate: Number(tax.rate), taxIncluded: Boolean(tax.included) } : {})
        });
      }
      update({ lines });
      setSelected(index >= 0 ? index : lines.length - 1);
      setUnknownBarcode("");
      if (businessDomainKey === "supermarket" && scaleWeight !== null) setScaleWeight(null);
    };

    const scanPosBarcode = (rawValue: string) => {
      const code = String(rawValue || "").trim().replace(/\\s+/g, "");
      if (!code) return;
      let scaleSettings: Record<string, unknown> = { ...posSettings };
      try {
        scaleSettings = { ...scaleSettings, ...getPrintProfile() };
      } catch {}
      const scale = parseScaleBarcode(code, scaleSettings as Parameters<typeof parseScaleBarcode>[1]);
      if (scale) {
        const normalizedCode = scale.itemCode.replace(/^0+/, "") || "0";
        const item = activeItems.find((entry) => {
          const itemCode = String(entry.code || "").replace(/\\D/g, "").replace(/^0+/, "") || "0";
          return itemCode === normalizedCode || itemCode.padStart(Number(scaleSettings.scaleItemCodeLength || 5), "0") === scale.itemCode;
        });
        if (item) {
          addItem(item, undefined, {
            quantity: scale.mode === "weight" ? scale.value : 1,
            ...(scale.mode === "price" ? { price: scale.value } : {})
          });
          setSearch("");
          setUnknownBarcode("");
          return;
        }
      }
      const unitMatch = activeItems.flatMap((item) => (item.units || []).map((unit) => ({ item, unit })))
        .find((entry) => String(entry.unit.barcode || "") === code);
      const variantMatch = activeItems.flatMap((item) => (item.variants || []).map((variant) => ({ item, variant })))
        .find((entry) => String(entry.variant.bar || "") === code || String(entry.variant.code || "").toLowerCase() === code.toLowerCase());
      const baseMatch = activeItems.find((item) =>
        String(item.bar || "") === code || String(item.code || "").toLowerCase() === code.toLowerCase()
      );
      if (unitMatch) addItem(unitMatch.item, undefined, undefined, unitMatch.unit);
      else if (variantMatch) addItem(variantMatch.item, variantMatch.variant);
      else if (baseMatch) addItem(baseMatch);
      else {
        setUnknownBarcode(code);
        feedback("الباركود غير مسجل. راجع الكود أو أضف الصنف أولًا.", "error");
        return;
      }
      setSearch("");
      setUnknownBarcode("");
    };
    const editLine = (field: "q" | "p") => {
      if (field === "p" && !canEditSalePrice) return feedback("تعديل أسعار البيع غير مسموح حسب إعدادات المبيعات.", "error");
      const line = cart.lines[selected]; if (!line) return;
      const raw = window.prompt(field === "q" ? "الكمية الجديدة" : "السعر الجديد", String(line[field]));
      if (raw === null) return;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || (field === "q" && value <= 0)) return feedback("القيمة غير صحيحة.", "error");
      const item = activeItems.find((x) => x.id === line.itemId);
      const variant = item?.variants?.find((entry) => entry.id === line.variantId);
      const available = variant ? Number(variant.stock[branchId] || 0) : Number(item?.stock[branchId] || 0);
      const otherQuantity = cart.lines.filter((entry, index) => index !== selected && entry.itemId === line.itemId && String(entry.variantId || "") === String(line.variantId || "")).reduce((sum, entry) => sum + entry.q * Number(entry.unitFactor || 1), 0);
      if (field === "q" && item?.kind !== "service" && value * Number(line.unitFactor || 1) + otherQuantity > available) return feedback("الكمية أكبر من المخزون المتاح لهذا المتغير.", "error");
      update({ lines: cart.lines.map((x, i) => i === selected ? { ...x, [field]: value } : x) });
    };
    const confirmSale = async () => {
      if (!cart.lines.length || !customer) return feedback("أضف منتجاتًا واختر العميل.", "error");
      if (!activeShift) return feedback("افتح وردية للكاشير في الفرع المحدد قبل تسجيل البيع.", "error");
      if (total <= 0) return feedback("إجمالي الفاتورة يجب أن يكون أكبر من صفر.", "error");
      if (!canApplyInvoiceDiscount && cart.discount > 0) return feedback("خصم الفاتورة معطل حسب إعدادات المبيعات.", "error");
      if (cart.discount < 0 || cart.discount > subtotal) return feedback("الخصم غير صحيح.", "error");
      if (cart.payments.some((x) => !Number.isFinite(x.amount) || x.amount < 0)) return feedback("راجع مبالغ الدفع.", "error");
      for (const payment of cart.payments.filter((entry) => entry.amount > 0)) {
        const method = posPaymentMethodsForUI.find((entry) => entry.id === payment.paymentMethodId) ||
          posPaymentMethodsForUI.find((entry) => resolvePaymentAccount(entry) === payment.account);
        if (payment.paymentMethodId && !method) return feedback("إحدى طرق الدفع لم تعد متاحة في إعدادات نقاط البيع.", "error");
        const usesDeviceTill = payment.account === 0 && Boolean(activeShift.posTreasuryId) && payment.treasuryId === activeShift.posTreasuryId;
        if (method?.treasuryId && payment.treasuryId !== method.treasuryId && !usesDeviceTill) return feedback("الحساب المختار لا يطابق الحساب الثابت لطريقة " + method.name + ".", "error");
        const treasuryId = usesDeviceTill ? payment.treasuryId || "" : method?.treasuryId || payment.treasuryId || "";
        const options = method ? paymentTreasuriesForMethod(method, branchId) : [];
        if (method && !method.treasuryId && options.length && !treasuryId) return feedback("اختر الخزينة أو الحساب البنكي لطريقة " + method.name + ".", "error");
        if (treasuryId) {
          const treasury = snapshot.treasuries.find((entry) => entry.id === treasuryId && entry.active);
          const eligible = treasury && treasury.branchId === branchId && treasury.receive &&
            (payment.account === 1 ? treasury.type === "bank" : payment.account === 2 ? treasury.type === "wallet" : payment.account === 0 && treasury.type === "cash");
          if (!eligible) return feedback("الخزينة أو الحساب البنكي لا يتبع الفرع أو لا يسمح بالاستلام.", "error");
        }
      }
      if (paid > total && paid - total > cash) return feedback("الزيادة مسموحة في النقدي فقط.", "error");
      let change = Math.max(0, paid - total);
      const payments = cart.payments.map((x) => ({ ...x }));
      for (let i = payments.length - 1; i >= 0 && change > 0; i--) {
        if (payments[i].account !== 0) continue;
        const cut = Math.min(change, payments[i].amount);
        payments[i].amount = Math.round((payments[i].amount - cut) * 100) / 100;
        change = Math.round((change - cut) * 100) / 100;
      }
      const paidTotal = sum(payments.map((x) => x.amount));
      const due = Math.max(0, total - paidTotal);
      const invoice = {
        id: makeId(), code: configuredInvoiceCode(snapshot, "sale", today(), branchId),
        name: "المبيعات", partyId: cart.partyId, branchId, cart: posTaxLines.map(({ line, taxId, rate, included }) => ({ ...line, ...(taxId ? { taxId, taxRate: rate, taxIncluded: included } : {}) })), disc: cart.discount, total, sourceSystem: businessDomainKey || undefined,
        refId: null, sellerId: cart.sellerId || null, notes: cart.note || "", pay: due > 0 ? -1 : (payments.find((x) => x.amount > 0)?.account ?? -1),
        paidAmount: paidTotal, paymentParts: payments.filter((x) => x.amount > 0), taxAmount: posTaxAmount, taxIncludedAmount: Math.round(posIncludedTax * 100) / 100, invoiceDiscountAmount: cart.discount, discountApprovedBy: cart.discountApprovedBy,
        shiftId: activeShift?.id, cashier: username || "غير محدد",
        date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString()
      };
      if (!(await run("invoice.create", { invoice, autoCode: true }))) return;
      const paidCash = payments.some((payment) => payment.account === 0 && Number(payment.amount || 0) > 0);
      const activePosDevice = Array.isArray(posSettings.devices)
        ? (posSettings.devices as Array<{id:string;active?:boolean;autoOpenDrawer?:boolean}>).find((device) => device.id === activeShift.deviceId && device.active !== false)
        : undefined;
      if (paidCash && activePosDevice?.autoOpenDrawer === true && activeShift.deviceId) {
        const desktopBridge = (window as Window & { rrrDesktop?: { openCashDrawer?: (payload: {printerName?:string}) => Promise<{ok:boolean;error?:string}> } }).rrrDesktop;
        let mappedPrinter = "";
        try {
          const printerMap = JSON.parse(window.localStorage.getItem("rrr.pos-printer-map.v1") || "{}") as Record<string,string>;
          mappedPrinter = String(printerMap[activeShift.deviceId] || "");
        } catch { mappedPrinter = ""; }
        if (desktopBridge?.openCashDrawer && mappedPrinter) {
          void desktopBridge.openCashDrawer({ printerName: mappedPrinter }).then((result) => {
            if (!result.ok) feedback("تم تسجيل البيع، لكن تعذر فتح درج النقدية: " + (result.error || "تحقق من الطابعة والتوصيل."), "error");
          }).catch(() => feedback("تم تسجيل البيع، لكن تعذر إرسال أمر فتح درج النقدية.", "error"));
        } else {
          feedback("تم تسجيل البيع، لكن درج النقدية غير مربوط بطابعة على هذا الكمبيوتر.", "error");
        }
      }
      setReceiptDraft(invoice);
      let savedPrintProfile: Record<string, unknown> = {};
      try { savedPrintProfile = JSON.parse(window.localStorage.getItem("rrr.print-profile.v1") || "{}"); } catch {}
      const previewBeforePrint = savedPrintProfile.preview === true;
      const shouldPrintReceipt = posSettings.printAfterCreate !== false && savedPrintProfile.autoPrint !== false && !previewBeforePrint;
      const shouldShowReceipt = posSettings.showInvoiceAfterCreate === true || previewBeforePrint;
      setReceiptId(shouldShowReceipt ? invoice.id : "");
      setPendingPrint(false);
      if (shouldPrintReceipt) window.setTimeout(() => { void printDocument("receipt", { documentId: invoice.id }); }, 180);
      setCarts((old) => old.map((x, i) => i === at ? blank() : x));
      setPayOpen(false);
      feedback("تم تسجيل فاتورة البيع وتحديث المخزون والحسابات.");
    };
    const beginInvoicePayment = (doc: InvoiceDoc) => {
      if (!activeShift) return feedback("افتح وردية للكاشير الحالي قبل تحصيل الفواتير من نقاط البيع.", "error");
      if (String(doc.branchId || branchId) !== activeShift.branchId) return feedback("الفاتورة لا تتبع فرع الوردية الحالية.", "error");
      const paidAmount = Number(doc.paidAmount ?? (Array.isArray(doc.paymentParts) ? sum(doc.paymentParts.map((part) => Number(part.amount || 0))) : Number(doc.pay) >= 0 ? doc.total : 0));
      const due = Math.max(0, Math.round((Number(doc.total || 0) - paidAmount) * 100) / 100);
      if (due <= 0) return feedback("الفاتورة مسددة بالكامل.", "error");
      setInvoicePayId(doc.id);
      setInvoicePayAmount(due.toFixed(2));
      setInvoicePayMethodId(defaultPosPaymentMethod?.id || "");
      setInvoicePayTreasuryId("");
    };
    const submitInvoicePayment = async () => {
      const doc = snapshot.docs.find((entry) => entry.id === invoicePayId && entry.name === "المبيعات" && entry.status !== "cancelled" && !entry.cancelledAt);
      if (!doc || !activeShift) return feedback("الفاتورة أو جلسة الكاشير غير متاحة للتحصيل.", "error");
      if (String(doc.branchId || branchId) !== activeShift.branchId) return feedback("لا يمكن تحصيل فاتورة من فرع مختلف عن الجلسة الحالية.", "error");
      const paidAmount = Number(doc.paidAmount ?? (Array.isArray(doc.paymentParts) ? sum(doc.paymentParts.map((part) => Number(part.amount || 0))) : Number(doc.pay) >= 0 ? doc.total : 0));
      const due = Math.max(0, Math.round((Number(doc.total || 0) - paidAmount) * 100) / 100);
      const amount = Math.round(Number(invoicePayAmount) * 100) / 100;
      const method = posPaymentMethodsForUI.find((entry) => entry.id === invoicePayMethodId);
      if (!method) return feedback("اختر طريقة دفع متاحة.", "error");
      if (!Number.isFinite(amount) || amount <= 0 || amount > due + 0.009) return feedback("مبلغ التحصيل يجب أن يكون أكبر من صفر ولا يتجاوز المتبقي في الفاتورة.", "error");
      const payment = buildPosPayment(method, amount);
      const treasuryOptions = paymentTreasuriesForMethod(method, activeShift.branchId);
      if (!method.treasuryId && treasuryOptions.length && !invoicePayTreasuryId && !payment.treasuryId) return feedback("اختر الخزينة أو الحساب الذي سيستقبل التحصيل.", "error");
      if (invoicePayTreasuryId) {
        const treasury = treasuryOptions.find((entry) => entry.id === invoicePayTreasuryId);
        if (!treasury) return feedback("الخزينة المحددة غير متاحة لطريقة الدفع أو الفرع الحالي.", "error");
        payment.treasuryId = treasury.id;
        payment.treasuryName = treasury.name;
      }
      const parts = [0, 0, 0];
      parts[payment.account] = amount;
      if (await run("voucher.create", { voucher: {
        id: makeId(), type: "قبض من عميل", partyId: doc.partyId, branchId: activeShift.branchId,
        shiftId: activeShift.id, parts, paymentLines: [{ ...payment }],
        note: "تحصيل فاتورة من نقاط البيع " + (doc.code || doc.id),
        date: today(), allocations: [{ invoiceId: doc.id, amount }]
      } })) {
        setInvoicePayId(""); setInvoicePayAmount(""); setInvoicePayTreasuryId("");
        feedback("تم تسجيل التحصيل وتحديث المتبقي في الفاتورة.");
      }
    };
    const beginReturn = (doc: InvoiceDoc) => {
      setReturnId(doc.id);
      setReturnQuantities(Object.fromEntries(doc.cart.map((line,index) => [String(index),String(getAvailableReturnQuantity(snapshot,doc.id,line.itemId,line.variantId))])));
      setReturnReason("مرتجع من نقاط البيع");
      setReturnRefundMethodId(posPaymentMethodsForUI.find((method)=>method.accountType==="الخزائن النقدية")?.id || defaultPosPaymentMethod?.id || "");
      setReturnRefundTreasuryId("");
    };
    const doReturn = async () => {
      const doc = snapshot.docs.find((x) => x.id === returnId);
      if (!doc) return;
      if (!activeShift) return feedback("افتح وردية للكاشير الحالي قبل تنفيذ المرتجع من نقاط البيع.", "error");
      if (String(doc.branchId || activeShift.branchId) !== activeShift.branchId) return feedback("لا يمكن تنفيذ مرتجع من فرع مختلف عن فرع الوردية الحالية.", "error");
      if (!returnReason.trim()) return feedback("اكتب سبب المرتجع.", "error");
      const availableLines = doc.cart.map((line,index) => ({ line, available: getAvailableReturnQuantity(snapshot,doc.id,line.itemId,line.variantId), requested: Number(returnQuantities[String(index)] ?? getAvailableReturnQuantity(snapshot,doc.id,line.itemId,line.variantId)) }));
      const invalidReturn = availableLines.find((entry) => !Number.isFinite(entry.requested) || entry.requested < 0 || entry.requested > entry.available);
      if (invalidReturn) return feedback("كمية المرتجع غير صحيحة أو تتجاوز الكمية المتبقية للصنف.", "error");
      const lines = availableLines.filter((entry) => entry.requested > 0).map((entry) => ({...entry.line,q:entry.requested}));
      if (!lines.length) return feedback("حدد كمية واحدة على الأقل للمرتجع.", "error");
      const gross = sum(lines.map((x) => x.q * x.p));
      const originalGross = sum(doc.cart.map((x) => x.q * x.p));
      const discount = originalGross ? Math.min(gross, doc.disc * gross / originalGross) : 0;
      const taxAmount = originalGross ? Math.round((Number(doc.taxAmount || 0) * gross / originalGross) * 100) / 100 : 0;
      const returnTotal = Math.round((gross - discount + taxAmount) * 100) / 100;
      const originalPaid = doc.paidAmount !== undefined
        ? Number(doc.paidAmount || 0)
        : Array.isArray(doc.paymentParts)
          ? sum(doc.paymentParts.map((part) => Number(part.amount || 0)))
          : Number(doc.pay) >= 0 ? Number(doc.total || 0) : 0;
      const originalDue = Math.max(0, Number(doc.total || 0) - originalPaid);
      const priorOffsets = sum(snapshot.docs.filter((entry) =>
        entry.refId === doc.id && entry.status !== "cancelled" && !entry.cancelledAt && entry.name === "مرتجع مبيعات"
      ).map((entry) => Number(entry.returnDueOffset ?? (Number(entry.pay) < 0 ? entry.total : 0))));
      const returnDueOffset = Math.round(Math.min(returnTotal, Math.max(0, originalDue - priorOffsets)) * 100) / 100;
      const refundTotal = Math.max(0, Math.round((returnTotal - returnDueOffset) * 100) / 100);
      const refundMethod = posPaymentMethodsForUI.find((method) => method.id === returnRefundMethodId);
      let refundParts: Payment[] = [];
      if (refundTotal > 0.009) {
        if (!refundMethod) return feedback("اختر وسيلة الاسترداد.", "error");
        const refundPayment = buildPosPayment(refundMethod, refundTotal);
        const refundTreasuries = refundTreasuriesForMethod(refundMethod, activeShift.branchId);
        if (refundMethod.accountType === "الحسابات البنكية" && !refundMethod.treasuryId && refundTreasuries.length && !returnRefundTreasuryId) {
          return feedback("اختر الحساب البنكي الذي سيُرد إليه المبلغ.", "error");
        }
        if (returnRefundTreasuryId) {
          const selectedTreasury = refundTreasuries.find((treasury) => treasury.id === returnRefundTreasuryId);
          if (!selectedTreasury) return feedback("حساب الاسترداد المحدد غير متاح للصرف أو للفرع الحالي.", "error");
          refundPayment.treasuryId = selectedTreasury.id;
          refundPayment.treasuryName = selectedTreasury.name;
        }
        refundParts = [{ ...refundPayment, amount: refundTotal }];
      }
      if (!window.confirm("تأكيد إرجاع الكميات المتبقية من الفاتورة؟")) return;
      if (await run("invoice.create", { autoCode: true, invoice: {
        id: makeId(), code: configuredInvoiceCode(snapshot, "return", today(), doc.branchId || branchId),
        name: "مرتجع مبيعات", partyId: doc.partyId, branchId: doc.branchId || branchId, cart: lines,
        disc: discount, taxAmount, total: returnTotal, sourceSystem: doc.sourceSystem || undefined, refId: doc.id,
        sellerId: doc.sellerId || null, pay: refundParts[0]?.account ?? -1, paidAmount: refundTotal,
        paymentParts: refundParts, reason: returnReason.trim(), returnDueOffset,
        shiftId: activeShift.id, cashier: username || activeShift.cashier,
        date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString()
      } })) setReturnId("");
    };
    const openPay = () => {
      if (!cart.lines.length) return feedback("أضف منتجاتًا للسلة أولًا.", "error");
      setPayOpen(true);
      if (!cart.payments.length && defaultPosPaymentMethod) {
        update({ payments: [buildPosPayment(defaultPosPaymentMethod, total)] });
      }
    };
    const addPay = (method: typeof posPaymentMethodsForUI[number]) =>
      update({ payments: [...cart.payments, buildPosPayment(method, Math.max(0, total - paid))] });
    if (!activeShift) return <section className="pos-shift-gate" dir="rtl">
      <div className="pos-shift-gate-orbit" aria-hidden="true">✦</div>
      <div className="pos-shift-gate-icon" aria-hidden="true">◈</div>
      <span className="pos-shift-gate-kicker">نقطة البيع · بداية التشغيل</span>
      <h2>شغّل الوردية أولًا</h2>
      <p>لن تظهر شاشة البيع أو السلة أو التحصيل قبل فتح وردية للكاشير على الفرع المحدد. هذا يحافظ على عهدة النقدية ويربط كل فاتورة بجلسة صحيحة.</p>
      <div className="pos-shift-gate-meta">
        <div><small>الكاشير</small><b>{username || cashierIdentity[0] || "الكاشير الحالي"}</b></div>
        <div><small>الفرع</small><b>{activeBranches.find((entry) => entry.id === branchId)?.n || "الفرع المحدد"}</b></div>
      </div>
      <Action type="button" onClick={() => onNavigate?.("الورديات")}>الانتقال إلى تشغيل الوردية <span aria-hidden="true">✧</span></Action>
      <small className="pos-shift-gate-foot">بعد حفظ الوردية، ارجع إلى نقطة البيع وستفتح الشاشة تلقائيًا.</small>
    </section>;
    return <div className="pos-shell">
      <style>{".pos-shell{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:12px;min-height:calc(100vh - 170px)}.pos-main,.pos-side{background:var(--erp-card,#fff);border:1px solid var(--erp-line,#e5e7eb);border-radius:12px;min-width:0;overflow:hidden}.pos-main{display:flex;flex-direction:column}.pos-tabs,.pos-cart-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:10px;background:var(--erp-soft,#f4f6fb)}.pos-tabs button,.pos-cart-tabs button,.pos-chip{border:1px solid var(--erp-line,#e5e7eb);border-radius:8px;padding:8px 12px;background:var(--erp-card,#fff);cursor:pointer}.pos-tabs button.active,.pos-cart-tabs button.active{background:var(--erp-primary,#4f46e5);color:#fff}.pos-content{padding:12px;overflow:auto;flex:1}.pos-toolbar{display:grid;grid-template-columns:1fr 190px;gap:8px}.pos-products{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:9px;margin-top:12px}.pos-product{border:1px solid var(--erp-line,#e5e7eb);border-radius:10px;padding:12px;text-align:right;background:var(--erp-card,#fff);cursor:pointer;display:grid;gap:6px}.pos-product:disabled{opacity:.45;cursor:not-allowed}.pos-product strong{color:var(--erp-primary,#4f46e5)}.pos-categories{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.pos-chip.active{background:var(--erp-soft,#eef2ff);border-color:var(--erp-primary,#4f46e5)}.pos-side{display:flex;flex-direction:column}.pos-cart-list{padding:8px;overflow:auto;flex:1;min-height:170px}.pos-line{display:grid;grid-template-columns:1fr auto;gap:8px;padding:10px;border-bottom:1px solid var(--erp-line,#e5e7eb);cursor:pointer}.pos-line.active{background:var(--erp-soft,#eef2ff)}.pos-line small{display:block;color:var(--erp-muted,#667085);margin-top:4px}.pos-actions{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;padding:8px}.pos-actions button{padding:8px 3px}.pos-total{display:flex;justify-content:space-between;padding:9px 12px;border-top:1px solid var(--erp-line,#e5e7eb)}.pos-pay{margin:8px;background:#16a34a;color:white;border:0;border-radius:9px;padding:14px;font-weight:700;font-size:17px;cursor:pointer}.pos-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.pos-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border-bottom:1px solid var(--erp-line,#e5e7eb)}.pos-modal{position:fixed;z-index:1000;inset:0;background:#0008;display:flex;align-items:flex-start;justify-content:center;padding:24px;overflow:auto}.pos-dialog{width:min(760px,100%);background:var(--erp-card,#fff);color:var(--erp-text,#202938);border-radius:12px;padding:18px;box-shadow:0 15px 50px #0003}.pos-payment{display:grid;grid-template-columns:1fr 160px 70px;gap:8px;align-items:center;margin:8px 0}.pos-receipt{max-width:360px;margin:auto;background:#fff;color:#111;padding:18px;font-size:13px}.pos-receipt table{width:100%;border-collapse:collapse}.pos-receipt td,.pos-receipt th{border-bottom:1px solid #ddd;padding:6px 3px;text-align:right}.pos-muted{color:var(--erp-muted,#667085)}@media(max-width:850px){.pos-shell{grid-template-columns:1fr}.pos-toolbar{grid-template-columns:1fr}}@media print{body *{visibility:hidden!important}.pos-receipt-sheet,.pos-receipt-sheet *{visibility:visible!important}.pos-receipt-sheet{position:fixed!important;inset:0 auto auto 0!important;width:80mm!important;max-width:80mm!important;margin:0!important;padding:8px!important;box-shadow:none!important}.pos-receipt-toolbar{display:none!important}.pos-receipt-modal,.pos-receipt-dialog,.pos-receipt-stage{position:static!important;display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;background:#fff!important;box-shadow:none!important;overflow:visible!important}}"} </style>
      <div className="pos-main">{!activeShift && <div className="erp-message">لا توجد وردية مفتوحة للكاشير الحالي في هذا الفرع؛ افتح وردية قبل تسجيل أي عملية بيع.</div>}{activeShift && <div className="erp-toolbar"><div className="erp-message">الجلسة: {activeShift.code || activeShift.id.slice(-8)} · الجهاز: {activeShift.deviceName || "غير محدد"} · صندوق النقدية: {activeShift.posTreasuryName || "حسب طريقة الدفع"}</div>{canEditPosSessions && <Action type="button" kind="secondary" onClick={() => onNavigate?.("الورديات")}>إغلاق الجلسة وتسليم العهدة</Action>}</div>}<div className="pos-tabs"><button className={tab === "products" ? "active" : ""} onClick={() => setTab("products")}>الأصناف والأسعار</button><button className={tab === "customers" ? "active" : ""} onClick={() => setTab("customers")}>العملاء والآجل</button><button className={tab === "invoices" ? "active" : ""} onClick={() => setTab("invoices")}>الفواتير</button><button className={tab === "returns" ? "active" : ""} onClick={() => setTab("returns")}>المرتجعات</button>{supportsShippingOrders && <button className={tab === "shipping" ? "active" : ""} onClick={() => setTab("shipping")}>أوردر شحن</button>}{Boolean(businessDomainKey) && <button className={tab === "offers" ? "active" : ""} onClick={() => setTab("offers")}>العروض</button>}</div>
        <div className="pos-content">
          {businessDomainKey === "supermarket" && <div className="erp-message" role="status" aria-live="polite" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:10}}>
            <span><b>الميزان الإلكتروني RS-232:</b> {scaleStatus === "connected" ? "متصل تلقائيًا" : scaleStatus === "searching" ? "جاري البحث عن ميزان على منافذ COM..." : "غير متصل — سيستمر البحث تلقائيًا"} {scalePort ? " · " + scalePort : ""}</span>
            <strong>الوزن: {scaleWeight === null ? "—" : scaleWeight.toFixed(3) + " كجم"}</strong>
          </div>}
          {tab === "products" && <><div className="pos-toolbar"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); scanPosBarcode(search); } }} placeholder="مرر قارئ الباركود أو اكتب الاسم / الكود / الباركود ثم Enter..." /><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></div>{canManuallyOpenDrawer && <div className="erp-form-actions no-print"><Action type="button" kind="secondary" onClick={() => {
            const bridge = (window as Window & { rrrDesktop?: { openCashDrawer?: (payload:{printerName?:string})=>Promise<{ok:boolean;error?:string}> } }).rrrDesktop;
            let printerName = "";
            try { const map = JSON.parse(window.localStorage.getItem("rrr.pos-printer-map.v1") || "{}") as Record<string,string>; printerName = String(map[activeShift?.deviceId || ""] || ""); } catch {}
            if (!bridge?.openCashDrawer || !printerName) { feedback("لا توجد طابعة درج مرتبطة بهذا الجهاز.", "error"); return; }
            void bridge.openCashDrawer({printerName}).then(result => feedback(result.ok ? "تم إرسال أمر فتح درج النقدية." : "تعذر فتح الدرج: " + (result.error || "تحقق من الطابعة."), result.ok ? "success" : "error"))
              .catch(() => feedback("تعذر إرسال أمر فتح درج النقدية.", "error"));
          }}>فتح درج النقدية يدويًا</Action></div>}{unknownBarcode && <div role="alert" className="erp-message error" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}><span>الباركود {unknownBarcode} غير مسجل.</span><button type="button" onClick={() => { setSearch(unknownBarcode); onNavigate?.("المخزون"); }}>إضافة صنف</button></div>}{Boolean(posSettings.showOnScreenKeypad) && <div aria-label="لوحة أرقام على الشاشة" style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(36px,1fr))",gap:5,marginTop:8}}>{["7","8","9","4","5","6","1","2","3","0",".","⌫","مسح"].map(key=><button type="button" key={key} onClick={()=>setSearch(value=>key==="مسح"?"":key==="⌫"?value.slice(0,-1):value+key)}>{key}</button>)}</div>}<div className="pos-categories"><button className={"pos-chip " + (!category ? "active" : "")} onClick={() => setCategory("")}>كل الأقسام</button>{categories.filter((name) => !snapshot.categoryParents?.[name]).map((name) => <button key={name} className={"pos-chip " + (category === name ? "active" : "")} aria-pressed={category === name} onClick={() => { setCategory(name); setSearch(""); }}>{name} ({activeItems.filter((item) => { const itemCategory = String(item.cat || "").trim(); return itemCategory === name || snapshot.categoryParents?.[itemCategory] === name; }).length})</button>)}{category && categories.filter((name) => snapshot.categoryParents?.[name] === category).map((name) => <button key={name} className={"pos-chip pos-chip-sub " + (category === name ? "active" : "")} aria-pressed={category === name} onClick={() => { setCategory(name); setSearch(""); }}>↳ {name} ({activeItems.filter((item) => String(item.cat || "").trim() === name).length})</button>)}</div><div className="pos-products">{selectablePosProducts.map((item) => <article key={item.id} className="pos-product">
              <b>{item.n}</b><span className="pos-muted">{item.code} · {item.unit}</span>
              {item.variants?.length ? <div className="erp-form-grid">{item.variants.filter((variant) => !variant.off).map((variant) => {
                const stock = Number(variant.stock[branchId] || 0);
                const inCart = cart.lines.filter((line) => line.itemId === item.id && line.variantId === variant.id).reduce((sum, line) => sum + line.q, 0);
                return <button key={variant.id} type="button" disabled={stock <= inCart} onClick={() => addItem(item, variant)}>
                  <b>{variant.color} · {variant.size}</b><small>{[variant.model, variant.season].filter(Boolean).join(" · ")}</small>
                  <strong>{formatMoney(variant.price)}</strong><small>المتاح: {stock}</small><small>كود: {variant.code} · {variant.bar}</small>
                </button>;
              })}</div> : <button type="button" disabled={item.kind !== "service" && Number(item.stock[branchId] || 0) <= cart.lines.filter((line) => line.itemId === item.id && !line.variantId).reduce((sum, line) => sum + line.q, 0)} onClick={() => addItem(item)}>
                <strong>{formatMoney(item.price)}</strong><small>{item.kind === "service" ? "خدمة غير مخزنية" : "المتاح: " + Number(item.stock[branchId] || 0)}</small>
              </button>}
            </article>)}{!selectablePosProducts.length && <p className="pos-muted">لا توجد منتجات مطابقة لقائمة هذا الفرع.</p>}</div></>}
          {tab === "customers" && <><Field label="العميل"><SelectInput value={cart.partyId} onChange={(e) => update({ partyId: e.target.value })}><option value="">اختر العميل</option>{selectablePosParties.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field><div className="pos-row"><span>رصيد العميل</span><b>{formatMoney(customer?.bal || 0)}</b></div></>}
          {(tab === "invoices" || tab === "returns") && <><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث برقم الفاتورة أو العميل..." />{invoices.filter((x) => (tab !== "returns" || x.name === "المبيعات") && x.status !== "cancelled" && !x.cancelledAt && String(x.branchId || branchId) === branchId && ((x.code || "") + (activeParties.find((p) => p.id === x.partyId)?.n || "")).toLowerCase().includes(search.toLowerCase())).slice(0,100).map((doc) => {
            const customerName = activeParties.find((party) => party.id === doc.partyId)?.n || "عميل";
            const invoicePaid = Number(doc.paidAmount ?? (Array.isArray(doc.paymentParts) ? sum(doc.paymentParts.map((part) => Number(part.amount || 0))) : Number(doc.pay) >= 0 ? doc.total : 0));
            const due = Math.max(0, Number(doc.total || 0) - invoicePaid);
            return <div className="pos-row" key={doc.id}><span><b>{doc.code || "فاتورة"}</b><br/><small>{customerName} · {dateText(doc.date)} · المتبقي {formatMoney(due)}</small></span><b>{formatMoney(doc.total)}</b><span><Action kind="secondary" onClick={() => setReceiptId(doc.id)}>عرض</Action>{doc.name === "المبيعات" && due > 0.009 && <Action onClick={() => beginInvoicePayment(doc)}>Pay</Action>}{doc.name === "المبيعات" && <Action kind="danger" onClick={() => beginReturn(doc)}>Return</Action>}</span></div>;
          })}</>}
          {(supportsShippingOrders && tab === "shipping" || businessDomainKey && tab === "offers") && <CommerceOperationsScreen key={tab + ":" + businessDomainKey} snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} viewMode="cashier" initialTab={tab} sourceSystem={businessDomainKey} businessLabel={businessDomainLabel} enableShipping={supportsShippingOrders} />}
        </div>
      </div>
      <aside className="pos-side"><div className="pos-cart-tabs">{carts.map((x,i) => <button key={x.id} className={i === at ? "active" : ""} onClick={() => { setAt(i); setSelected(0); }}>سلة {i+1}</button>)}<button title="فتح طلب جديد" onClick={() => { setCarts((old) => [...old, blank()]); setAt(carts.length); }}>+</button><details style={{position:"relative"}}><summary style={{listStyle:"none",cursor:"pointer",border:"1px solid var(--erp-line,#e5e7eb)",borderRadius:8,padding:"7px 11px"}}>⋮</summary><div style={{position:"absolute",zIndex:12,left:0,top:"100%",minWidth:230,background:"var(--erp-card,#fff)",border:"1px solid var(--erp-line,#e5e7eb)",borderRadius:9,padding:9,boxShadow:"0 8px 24px #0002",display:"grid",gap:8}}><button type="button" onClick={() => {const note=window.prompt("ملاحظة الطلب",cart.note||"");if(note!==null)update({note:note.trim()});}}>إضافة ملاحظة</button><label style={{display:"grid",gap:4,fontSize:12}}>تعيين البائع<SelectInput value={cart.sellerId||""} onChange={(event)=>update({sellerId:event.target.value})}><option value="">بدون بائع محدد</option>{activeSellers.filter((seller)=>!seller.off&&(seller.branchId===branchId||!seller.branchId)).map((seller)=><option key={seller.id} value={seller.id}>{seller.n}</option>)}</SelectInput></label><button type="button" onClick={() => {if(!window.confirm("إلغاء هذا الطلب ومسح جميع بنوده؟"))return;setCarts((old)=>old.map((entry,index)=>index===at?blank():entry));setSelected(0);}}>إلغاء الطلب</button></div></details></div>{(cart.note||cart.sellerId)&&<div className="pos-row"><small>{cart.note ? "ملاحظة: "+cart.note : ""}{cart.sellerId ? " · البائع: "+(activeSellers.find((seller)=>seller.id===cart.sellerId)?.n||"غير محدد") : ""}</small></div>}<div className="pos-row"><span>{customer?.n || "اختر عميلًا"}</span><button onClick={() => setTab("customers")}>تغيير العميل</button></div>
        {activeShift?.posTreasuryId && (canAddPosSessions || canEditPosSessions) && <div className="pos-actions"><Action type="button" kind="secondary" onClick={beginCustomerReceipt}>قبض من عميل</Action><Action type="button" kind="secondary" onClick={() => beginCashOperation("استلام نقدي")}>استلام نقدي</Action><Action type="button" kind="secondary" onClick={() => beginCashOperation("تسليم نقدي")}>تسليم نقدي</Action><Action type="button" kind="secondary" onClick={() => setDrawerExpenseOpen(true)}>مصروف درج</Action><Action type="button" kind="secondary" onClick={() => setTab("invoices")}>تحصيل فاتورة</Action></div>}
        <div className="pos-cart-list">{cart.lines.map((line,i) => <div key={line.itemId} className={"pos-line " + (selected === i ? "active" : "")} onClick={() => setSelected(i)}><span><b>{activeItems.find((x) => x.id === line.itemId)?.n || line.itemId}{(() => { const variant = activeItems.find((x) => x.id === line.itemId)?.variants?.find((entry) => entry.id === line.variantId); return variant ? " · " + variant.color + " · " + variant.size : ""; })()}</b><small>الكمية: {line.q} · السعر: {formatMoney(line.p)}</small></span><b>{formatMoney(line.q*line.p)}</b></div>)}{!cart.lines.length && <p className="pos-muted">السلة فارغة.</p>}</div><div className="pos-actions"><Action kind="secondary" onClick={() => editLine("q")}>الكمية</Action>{canEditSalePrice && <Action kind="secondary" onClick={() => editLine("p")}>السعر</Action>}{canApplyInvoiceDiscount && <Action kind="secondary" onClick={() => { const x = window.prompt("قيمة الخصم", String(cart.discount)); if (x === null) return; const value = Number(x); const limit = Number(snapshot.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10); const manager = ["admin", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(String(userRole || "").toLowerCase()); if (!Number.isFinite(value) || value < 0 || value > subtotal) return feedback("قيمة الخصم غير صحيحة.", "error"); if (subtotal > 0 && value / subtotal * 100 > limit && !manager) return feedback("تجاوزت حد الخصم المسموح للكاشير (" + limit + "%).", "error"); if (subtotal > 0 && value / subtotal * 100 > limit && !window.confirm("تأكيد اعتماد الخصم الاستثنائي؟")) return; update({ discount: value, discountApprovedBy: subtotal > 0 && value / subtotal * 100 > limit ? (username || userRole || "مدير") : "" }); }}>الخصم</Action>}<Action kind="danger" onClick={() => update({ lines: cart.lines.filter((_,i) => i !== selected), payments: [] })}>حذف</Action></div><div className="pos-total"><span>عدد البنود</span><b>{cart.lines.length}</b></div><div className="pos-total"><span>الإجمالي</span><b>{formatMoney(total)}</b></div><button className="pos-pay" onClick={() => { if (!cart.lines.length) return feedback("السلة فارغة."); setPayOpen(true); if (!cart.payments.length && defaultPosPaymentMethod) update({ payments: [buildPosPayment(defaultPosPaymentMethod,total)] }); }} disabled={!cart.lines.length}>عملية الدفع</button></aside>
      {payOpen && <div className="pos-modal"><div className="pos-dialog"><h2>إتمام عملية البيع</h2><Field label="العميل"><SelectInput value={cart.partyId} onChange={(e) => update({ partyId: e.target.value })}><option value="">اختر العميل</option>{selectablePosParties.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field><div className="pos-grid">{posPaymentMethodsForUI.map((method) => <button key={method.id} onClick={() => addPay(method)}>+ {method.name}</button>)}<button onClick={() => update({payments:[]})}>مسح الدفعات</button></div>{cart.payments.map((x,i) => {
        const method=posPaymentMethodsForUI.find((entry)=>entry.id===x.paymentMethodId)||posPaymentMethodsForUI.find((entry)=>resolvePaymentAccount(entry)===x.account);
        const treasuryOptions=method?paymentTreasuriesForMethod(method,branchId):[];
        const fixedTreasury=x.treasuryId?snapshot.treasuries.find((entry)=>entry.id===x.treasuryId):method?.treasuryId?snapshot.treasuries.find((entry)=>entry.id===method.treasuryId):undefined;
        return <div className="pos-payment" key={i} style={{gridTemplateColumns:"minmax(150px,1fr) minmax(150px,1fr) 110px 70px",flexWrap:"wrap"}}>
          <SelectInput value={method?.id||""} onChange={(e) => {
            const next=posPaymentMethodsForUI.find((entry)=>entry.id===e.target.value)||posPaymentMethodsForUI[0];
            if(!next)return;
            update({payments:cart.payments.map((v,j)=>j===i?buildPosPayment(next,v.amount):v)});
          }}>{posPaymentMethodsForUI.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</SelectInput>
          {method&&!method.treasuryId&&treasuryOptions.length>0?<SelectInput value={x.treasuryId||""} onChange={(e)=>{const treasury=treasuryOptions.find((entry)=>entry.id===e.target.value);update({payments:cart.payments.map((v,j)=>j===i?{...v,treasuryId:treasury?.id,treasuryName:treasury?.name}:v)});}}><option value="">اختر الخزينة / البنك</option>{treasuryOptions.map((treasury)=><option key={treasury.id} value={treasury.id}>{treasury.name}</option>)}</SelectInput>:<small className="pos-muted">{fixedTreasury?.name||x.treasuryName||"حساب الطريقة الافتراضي"}</small>}
          <TextInput type="number" min="0" step="0.01" value={x.amount} onChange={(e) => update({payments:cart.payments.map((v,j)=>j===i?{...v,amount:Math.max(0,Number(e.target.value)||0)}:v)})}/>
          <Action kind="danger" onClick={() => update({payments:cart.payments.filter((_,j)=>j!==i)})}>حذف</Action>
        </div>;
      })}<div className="pos-total"><span>الإجمالي شامل الضريبة</span><b>{formatMoney(total)}</b></div>{posTaxAmount>0&&<div className="pos-total"><span>الضريبة ضمن الإجمالي</span><b>{formatMoney(posTaxAmount)}</b></div>}<div className="pos-total"><span>المدفوع</span><b>{formatMoney(paid)}</b></div><div className="pos-total"><span>{paid > total ? "الباقي للعميل" : "المستحق"}</span><b>{formatMoney(Math.abs(total-paid))}</b></div><div className="pos-grid"><Action onClick={confirmSale}>تأكيد الدفع</Action><Action kind="secondary" onClick={() => setPayOpen(false)}>رجوع</Action></div></div></div>}
      {customerReceiptOpen && <div className="pos-modal"><div className="pos-dialog"><h2>قبض من عميل</h2>
        <Field label="العميل"><SelectInput value={customerReceiptPartyId} onChange={(event)=>{setCustomerReceiptPartyId(event.target.value);setCustomerReceiptInvoiceId("");}}><option value="">اختر العميل</option>{selectablePosParties.map((party)=><option key={party.id} value={party.id}>{party.n}</option>)}</SelectInput></Field>
        <Field label="ربط التحصيل بفاتورة (اختياري)"><SelectInput value={customerReceiptInvoiceId} onChange={(event)=>{setCustomerReceiptInvoiceId(event.target.value);const invoice=customerReceiptInvoices.find((entry)=>entry.id===event.target.value);if(invoice){const paidAmount=Number(invoice.paidAmount??(Array.isArray(invoice.paymentParts)?sum(invoice.paymentParts.map((part)=>Number(part.amount||0))):Number(invoice.pay)>=0?invoice.total:0));setCustomerReceiptAmount(Math.max(0,Number(invoice.total||0)-paidAmount).toFixed(2));}}}><option value="">تحصيل عام دون فاتورة محددة</option>{customerReceiptInvoices.map((invoice)=>{const paidAmount=Number(invoice.paidAmount??(Array.isArray(invoice.paymentParts)?sum(invoice.paymentParts.map((part)=>Number(part.amount||0))):Number(invoice.pay)>=0?invoice.total:0));return <option key={invoice.id} value={invoice.id}>{invoice.code||invoice.id} · المتبقي {formatMoney(Number(invoice.total||0)-paidAmount)}</option>;})}</SelectInput></Field>
        <Field label="المبلغ المقبوض نقدًا"><TextInput type="number" min="0.01" step="0.01" value={customerReceiptAmount} onChange={(event)=>setCustomerReceiptAmount(event.target.value)}/></Field>
        <Field label="ملاحظة"><TextInput value={customerReceiptNote} onChange={(event)=>setCustomerReceiptNote(event.target.value)}/></Field>
        <div className="pos-grid"><Action type="button" onClick={()=>void submitCustomerReceipt()}>حفظ سند القبض</Action><Action type="button" kind="secondary" onClick={()=>setCustomerReceiptOpen(false)}>إلغاء</Action></div>
      </div></div>}
      {cashOperationKind && <div className="pos-modal"><div className="pos-dialog"><h2>{cashOperationKind==="استلام نقدي"?"استلام نقدية إلى درج الجهاز":"تسليم نقدية من درج الجهاز"}</h2>
        <Field label={cashOperationKind==="استلام نقدي"?"مصدر النقدية":"جهة التسليم"}><SelectInput value={cashOperationTreasuryId} onChange={(event)=>setCashOperationTreasuryId(event.target.value)}><option value="">اختر خزينة أو حسابًا بنكيًا</option>{cashOperationTreasuries.map((treasury)=><option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.type==="bank"?"بنك":"خزينة"}</option>)}</SelectInput></Field>
        <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={cashOperationAmount} onChange={(event)=>setCashOperationAmount(event.target.value)}/></Field>
        <Field label="ملاحظة"><TextInput value={cashOperationNote} onChange={(event)=>setCashOperationNote(event.target.value)}/></Field>
        <div className="pos-grid"><Action type="button" onClick={()=>void submitCashOperation()}>تأكيد الحركة</Action><Action type="button" kind="secondary" onClick={()=>setCashOperationKind("")}>إلغاء</Action></div>
      </div></div>}
      {drawerExpenseOpen && <div className="pos-modal"><div className="pos-dialog"><h2>مصروف من درج نقاط البيع</h2>
        <Field label="بند المصروف"><TextInput value={drawerExpenseCategory} onChange={(event)=>setDrawerExpenseCategory(event.target.value)}/></Field>
        <Field label="الحساب المحاسبي"><SelectInput value={drawerExpenseAccountCode} onChange={(event)=>setDrawerExpenseAccountCode(event.target.value)}><option value="">اختر حساب مصروف</option>{posExpenseAccounts.map((account)=><option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}</SelectInput></Field>
        <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={drawerExpenseAmount} onChange={(event)=>setDrawerExpenseAmount(event.target.value)}/></Field>
        <Field label="ملاحظة"><TextInput value={drawerExpenseNote} onChange={(event)=>setDrawerExpenseNote(event.target.value)}/></Field>
        <div className="pos-grid"><Action type="button" onClick={()=>void submitDrawerExpense()}>حفظ المصروف</Action><Action type="button" kind="secondary" onClick={()=>setDrawerExpenseOpen(false)}>إلغاء</Action></div>
      </div></div>}
      {shortcutsOpen && <div className="pos-modal" role="dialog" aria-modal="true" aria-label="اختصارات نقاط البيع"><div className="pos-dialog"><div className="pos-row"><h2>اختصارات لوحة المفاتيح</h2><Action type="button" kind="secondary" onClick={() => setShortcutsOpen(false)}>إغلاق</Action></div><div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:10}}>{[["F1","عرض أو إخفاء هذه النافذة"],["F2","الانتقال إلى المنتجات"],["F3","اختيار العميل"],["F4","فتح شاشة الدفع"],["Enter","إضافة المنتج المطابق للباركود عند التركيز على البحث"],["Esc","إغلاق نافذة الاختصارات"]].map(([key,label])=><div key={key} className="pos-row"><span>{label}</span><b dir="ltr">{key}</b></div>)}</div></div></div>}
      {invoicePayId && (() => {
        const doc = snapshot.docs.find((entry) => entry.id === invoicePayId);
        const selectedMethod = posPaymentMethodsForUI.find((entry) => entry.id === invoicePayMethodId);
        const paymentTreasuries = selectedMethod ? paymentTreasuriesForMethod(selectedMethod, branchId) : [];
        return <div className="pos-modal"><div className="pos-dialog"><h2>تحصيل فاتورة {doc?.code || ""}</h2>
          <Field label="مبلغ التحصيل"><TextInput type="number" min="0.01" step="0.01" value={invoicePayAmount} onChange={(event) => setInvoicePayAmount(event.target.value)} /></Field>
          <Field label="طريقة الدفع"><SelectInput value={invoicePayMethodId} onChange={(event) => {setInvoicePayMethodId(event.target.value);setInvoicePayTreasuryId("");}}><option value="">اختر طريقة الدفع</option>{posPaymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</SelectInput></Field>
          {selectedMethod?.accountType === "الحسابات البنكية" && !selectedMethod.treasuryId && paymentTreasuries.length > 0 && <Field label="الحساب البنكي"><SelectInput value={invoicePayTreasuryId} onChange={(event) => setInvoicePayTreasuryId(event.target.value)}><option value="">اختر الحساب</option>{paymentTreasuries.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name}</option>)}</SelectInput></Field>}
          <div className="pos-grid"><Action onClick={() => void submitInvoicePayment()}>حفظ التحصيل</Action><Action kind="secondary" onClick={() => setInvoicePayId("")}>إلغاء</Action></div>
        </div></div>;
      })()}
      {returnId && (() => {
        const doc = snapshot.docs.find((entry) => entry.id === returnId);
        return <div className="pos-modal"><div className="pos-dialog"><h2>مرتجع فاتورة</h2><Field label="سبب المرتجع"><TextInput value={returnReason} onChange={(e) => setReturnReason(e.target.value)}/></Field>
          <div className="pos-toolbar"><Action type="button" kind="secondary" onClick={() => setReturnQuantities(Object.fromEntries((doc?.cart || []).map((line,index) => [String(index),String(getAvailableReturnQuantity(snapshot,returnId,line.itemId,line.variantId))])))}>تحديد الكل</Action><Action type="button" kind="secondary" onClick={() => setReturnQuantities(Object.fromEntries((doc?.cart || []).map((_line,index) => [String(index),"0"])))}>مسح الكميات</Action></div>
          {(() => {const method=posPaymentMethodsForUI.find((entry)=>entry.id===returnRefundMethodId);const treasuries=method?refundTreasuriesForMethod(method,branchId):[];return <div className="pos-grid"><Field label="وسيلة رد المبلغ"><SelectInput value={returnRefundMethodId} onChange={(event)=>{setReturnRefundMethodId(event.target.value);setReturnRefundTreasuryId("");}}><option value="">اختر وسيلة الاسترداد</option>{posPaymentMethodsForUI.map((entry)=><option key={entry.id} value={entry.id}>{entry.name}</option>)}</SelectInput></Field>{method?.accountType==="الحسابات البنكية"&&!method.treasuryId&&treasuries.length>0&&<Field label="الحساب البنكي للاسترداد"><SelectInput value={returnRefundTreasuryId} onChange={(event)=>setReturnRefundTreasuryId(event.target.value)}><option value="">اختر الحساب البنكي</option>{treasuries.map((treasury)=><option key={treasury.id} value={treasury.id}>{treasury.name}</option>)}</SelectInput></Field>}</div>;})()}
          <div style={{display:"grid",gap:8,maxHeight:360,overflow:"auto"}}>{doc?.cart.map((line,index) => {
            const available = getAvailableReturnQuantity(snapshot,returnId,line.itemId,line.variantId);
            const name = activeItems.find((item) => item.id === line.itemId)?.n || line.itemId;
            const variant = activeItems.find((item) => item.id === line.itemId)?.variants?.find((entry) => entry.id === line.variantId);
            return <div className="pos-row" key={String(index)}><span>{name}{variant ? " · "+variant.color+" · "+variant.size : ""}<small className="pos-muted">المتاح للمرتجع: {available}</small></span><TextInput type="number" min="0" max={available} step="0.01" value={returnQuantities[String(index)] ?? String(available)} onChange={(event) => setReturnQuantities((old) => ({...old,[String(index)]:event.target.value}))}/></div>;
          })}</div>
          <div className="pos-grid"><Action kind="danger" onClick={() => void doReturn()}>تأكيد المرتجع</Action><Action kind="secondary" onClick={() => setReturnId("")}>إلغاء</Action></div>
        </div></div>;
      })()}
      {receipt && <div className="pos-modal pos-receipt-modal">
        <section className="pos-dialog pos-receipt-dialog" role="dialog" aria-modal="true" aria-label="معاينة فاتورة البيع">
          <header className="pos-receipt-toolbar">
            <b>معاينة الفاتورة وتصدير PDF</b>
            <div>
              <button type="button" onClick={() => void printDocument("receipt", { documentId: receipt.id })}>طباعة / حفظ كـ PDF</button>
              <button type="button" className="primary" onClick={() => void saveDocumentPdf()}>تحميل ملف PDF</button>
              <button type="button" onClick={() => setReceiptId("")}>إغلاق</button>
            </div>
          </header>
          <div className="pos-receipt-stage">
            <div className="pos-receipt-sheet" id="posReceiptPdfArea" dir="rtl" style={{width:posInvoiceTemplate?.paperSize==="A4"?(posInvoiceTemplate?.orientation==="عرضي"?"297mm":"210mm"):posInvoiceTemplate?.paperSize==="A5"?(posInvoiceTemplate?.orientation==="عرضي"?"210mm":"148mm"):"80mm",maxWidth:"100%"}}>
              <div className="pos-receipt-header-lines">
                {receiptHeaderLines.map((line, index) => <div key={index}>{line}</div>)}
              </div>
              <div className="pos-receipt-doc-title" style={{color:posInvoiceTemplate?.accentColor||"#111"}}>{posInvoiceTemplate?.base||"فاتورة ضريبية مبسطة"}</div>
              <div className="pos-receipt-doc-number" dir="ltr">{receipt.code || receipt.id.slice(0, 12)}</div>
              <div className="pos-receipt-date" dir="ltr">{String(receipt.date || "").replace(/-/g, "/")}</div>{posInvoiceTemplate?.showJournal !== false && <div className="pos-receipt-date">قيد اليومية: {receiptJournal?.no || "غير متاح"}</div>}
              <div className="pos-receipt-payment-method">الدفع: {receiptPaymentMethod}</div>
              <table className="pos-receipt-table">
                <thead><tr><th>البند</th><th>السعر</th><th>الكمية</th><th>المجموع</th></tr></thead>
                <tbody>
                  {receipt.cart.map((line, index) => {
                    const item = snapshot.items.find((entry) => entry.id === line.itemId);
                    const variant = item?.variants?.find((entry) => entry.id === line.variantId);
                    const itemName = [item?.n || "منتج محذوف", variant ? [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""].filter(Boolean).join(" · ");
                    const unit = line.unit || item?.unit || "";
                    const lineTotal = Number(line.q || 0) * Number(line.p || 0);
                    return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + index}>
                      <td className="pos-receipt-item-name">{itemName}</td>
                      <td className="pos-receipt-number" dir="ltr">{receiptFormatMoney(line.p)}</td>
                      <td>{line.q} {unit}</td>
                      <td className="pos-receipt-number" dir="ltr">{receiptFormatMoney(lineTotal)}</td>
                    </tr>;
                  })}
                  <tr><td colSpan={3} className="pos-receipt-summary-label">المجموع</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptSubtotal)}</td></tr>
                  {posInvoiceTemplate?.showDiscount !== false && Number(receipt.disc || 0) > 0 && <tr><td colSpan={3} className="pos-receipt-summary-label">الخصم</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receipt.disc)}</td></tr>}
                  {Number(receipt.taxAmount || 0) > 0 && <tr><td colSpan={3} className="pos-receipt-summary-label">الضريبة</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(Number(receipt.taxAmount || 0))}</td></tr>}
                  <tr><td colSpan={3} className="pos-receipt-summary-label">الإجمالي ({baseCurrencyCode})</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receipt.total)}</td></tr>
                  <tr><td colSpan={3} className="pos-receipt-summary-label">المدفوع</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptPaid)}</td></tr>
                  <tr className="pos-receipt-summary-last"><td colSpan={3} className="pos-receipt-summary-label">المستحق ({baseCurrencyCode})</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptDue)}</td></tr>
                </tbody>
              </table>
              {posInvoiceTemplate?.showNotes !== false && <div className="pos-receipt-notes-label">{receipt.notes || posInvoiceTemplate?.footerText || "ملاحظات"}</div>}
            </div>
          </div>
        </section>
      </div>}
    </div>;
  }

  function VoucherScreen() {
    const [type, setType] = useState("صرف لمورد");
    const [partyId, setPartyId] = useState("");
    const [methodId, setMethodId] = useState(
      paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.id || paymentMethodsForUI[0]?.id || ""
    );
    const [treasuryId, setTreasuryId] = useState(
      paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.treasuryId || ""
    );
    const [date, setDate] = useState(today());
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [selectedId, setSelectedId] = useState("");
    const [templateId, setTemplateId] = useState(() => snapshot.systemSettings.generalTemplates?.[0]?.id || "builtin-general-ar");
    const [saving, setSaving] = useState(false);
    const incoming = type === "قبض من عميل" || type === "قبض من مورد";
    const partyKind = type.includes("مورد") ? 0 : 1;
    const parties = activeParties.filter((party) => party.c === partyKind);
    const selectedMethod = paymentMethodsForUI.find((method) => method.id === methodId) || paymentMethodsForUI[0];
    const selectedAccount = selectedMethod ? resolvePaymentAccount(selectedMethod) : 0;
    const treasuryOptions = snapshot.treasuries.filter((treasury) =>
      treasury.active && (incoming ? treasury.receive : treasury.issue) &&
      (selectedAccount === 1 ? treasury.type === "bank" : selectedAccount === 2 ? treasury.type === "wallet" : selectedAccount === 0 && treasury.type === "cash") &&
      (!selectedMethod?.treasuryId || treasury.id === selectedMethod.treasuryId)
    );
    const selectedTreasury = treasuryOptions.find((treasury) => treasury.id === treasuryId) || treasuryOptions[0];
    const generalTemplates = snapshot.systemSettings.generalTemplates?.length
      ? snapshot.systemSettings.generalTemplates
      : [{ id: "builtin-general-ar", name: "قالب عام عربي", base: "قالب عام عربي" }];
    const selectedTemplate = generalTemplates.find((template) => template.id === templateId) || generalTemplates[0];
    const vouchers = snapshot.vouchers.slice().sort((left, right) =>
      String(right.createdAt || right.date).localeCompare(String(left.createdAt || left.date))
    );
    const selectedVoucher = vouchers.find((voucher) => voucher.id === selectedId);
    const total = Number(amount);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (saving) return;
      if (!parties.some((party) => party.id === partyId)) return feedback("اختر حساب العميل أو المورد الصحيح.", "error");
      if (!Number.isFinite(total) || total <= 0 || !date) return feedback("أدخل تاريخًا ومبلغًا صحيحين أكبر من صفر.", "error");
      if (!selectedMethod || !selectedTreasury) return feedback(incoming ? "اختر طريقة دفع وخزينة تسمح بالاستلام." : "اختر طريقة دفع وخزينة تسمح بالصرف.", "error");
      if (selectedAccount !== 0 && selectedAccount !== 1) return feedback("طريقة الدفع يجب أن ترتبط بخزينة نقدية أو حساب بنكي نشط.", "error");
      const parts = [0, 0, 0];
      parts[selectedAccount] = Math.round(total * 100) / 100;
      const prefix = "VCH-" + date.slice(2, 4) + "-";
      const used = vouchers.map((voucher) => String(voucher.code || ""))
        .filter((code) => code.startsWith(prefix))
        .map((code) => Number(code.slice(prefix.length)))
        .filter((sequence) => Number.isSafeInteger(sequence) && sequence > 0);
      const code = prefix + String(Math.max(0, ...used) + 1).padStart(6, "0");
      const voucherId = makeId();
      setSaving(true);
      try {
        const saved = await run("voucher.create", { voucher: {
          id: voucherId, code, type, partyId, branchId: selectedTreasury.branchId, parts,
          paymentLines: [{
            account: selectedAccount as 0 | 1 | 2, amount: parts[selectedAccount],
            paymentMethodId: selectedMethod.id, methodName: selectedMethod.name,
            treasuryId: selectedTreasury.id, treasuryName: selectedTreasury.name
          }],
          paymentMethodId: selectedMethod.id, methodName: selectedMethod.name,
          treasuryId: selectedTreasury.id, treasuryName: selectedTreasury.name,
          note: note.trim(), date, createdBy: username || "", createdAt: new Date().toISOString()
        } });
        if (saved) {
          setSelectedId(voucherId);
          setPartyId(""); setAmount(""); setNote(""); setDate(today());
          setTreasuryId(selectedMethod.treasuryId || "");
        }
      } finally {
        setSaving(false);
      }
    };
    const cancel = async (voucher: ShopSnapshot["vouchers"][number]) => {
      if (voucher.off || voucher.cancelledAt) return;
      if (!window.confirm("إلغاء السند " + (voucher.code || voucher.id.slice(-8)) + " وعكس أثره على الحساب والخزينة والقيد؟")) return;
      await run("voucher.cancel", { voucherId: voucher.id, cancelledBy: username || "" });
    };
    return <>
      <SummaryCards items={[
        ["عدد السندات", vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt).length],
        ["إجمالي سندات القبض", formatMoney(sum(vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt && (voucher.type === "قبض من عميل" || voucher.type === "قبض من مورد")).map((voucher) => sum(voucher.parts.map(Number)))))],
        ["إجمالي سندات الصرف", formatMoney(sum(vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt && (voucher.type === "صرف لمورد" || voucher.type === "رد لعميل")).map((voucher) => sum(voucher.parts.map(Number)))))],
      ]} />
      <Panel title="إنشاء سند قبض أو صرف">
        <form className="erp-form-grid" onSubmit={(event) => void save(event)}>
          <Field label="نوع السند"><SelectInput value={type} onChange={(event) => { setType(event.target.value); setPartyId(""); setTreasuryId(""); }}><option value="قبض من عميل">قبض من عميل</option><option value="رد لعميل">رد مبلغ لعميل</option><option value="صرف لمورد">صرف لمورد</option><option value="قبض من مورد">قبض من مورد</option></SelectInput></Field>
          <Field label={partyKind === 0 ? "المورد" : "العميل"}><SelectInput value={partyId} onChange={(event) => setPartyId(event.target.value)} required><option value="">اختر الحساب</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.n} · الرصيد {formatMoney(party.bal)}</option>)}</SelectInput></Field>
          <Field label="التاريخ"><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
          <Field label="طريقة الدفع"><SelectInput value={selectedMethod?.id || ""} onChange={(event) => { const method = paymentMethodsForUI.find((entry) => entry.id === event.target.value); setMethodId(event.target.value); setTreasuryId(method?.treasuryId || ""); }} required><option value="">اختر طريقة الدفع</option>{paymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</SelectInput></Field>
          <Field label="الخزينة / الحساب البنكي"><SelectInput value={selectedTreasury?.id || ""} onChange={(event) => setTreasuryId(event.target.value)} required><option value="">اختر الخزينة أو البنك</option>{treasuryOptions.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.code}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit" disabled={saving}>حفظ السند</Action></div>
        </form>
      </Panel>
      <Panel title="سجل سندات القبض والصرف">
        <DataTable headers={["رقم السند", "النوع", "الحساب", "التاريخ", "طريقة الدفع", "الخزينة / البنك", "المبلغ", "الحالة", "الإجراءات"]}>
          {vouchers.map((voucher) => <tr key={voucher.id}>
            <td>{voucher.code || voucher.id.slice(-8)}</td><td>{voucher.type}</td>
            <td>{snapshot.parties.find((party) => party.id === voucher.partyId)?.n || "حساب غير موجود"}</td>
            <td>{dateText(voucher.date)}</td><td>{voucher.methodName || "—"}</td>
            <td>{voucher.treasuryName || snapshot.treasuries.find((treasury) => treasury.id === voucher.treasuryId)?.name || "—"}</td>
            <td>{formatMoney(sum(voucher.parts.map(Number)))}</td><td>{voucher.off || voucher.cancelledAt ? "ملغي" : "تمت"}</td>
            <td><Action type="button" kind="secondary" onClick={() => setSelectedId(voucher.id)}>عرض / PDF</Action>{!voucher.off && !voucher.cancelledAt && <Action type="button" kind="danger" onClick={() => void cancel(voucher)}>إلغاء وعكس</Action>}</td>
          </tr>)}
          {!vouchers.length && <Empty>لا توجد سندات مسجلة.</Empty>}
        </DataTable>
      </Panel>
      {selectedVoucher && <div className="erp-modal-backdrop"><div className="erp-modal" role="dialog" aria-modal="true" aria-label="عرض سند مالي">
        <div className="erp-form-grid no-print"><Field label="قالب المستند"><SelectInput value={selectedTemplate?.id || ""} onChange={(event) => setTemplateId(event.target.value)}>{generalTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</SelectInput></Field></div>
        <div id="voucherPrintArea" dir="rtl" style={{background:"#fff",color:"#111",padding:24,borderRadius:10}}>
          <h2 style={{textAlign:"center"}}>{selectedVoucher.type}</h2>
          <p style={{textAlign:"center"}}>رقم السند: {selectedVoucher.code || selectedVoucher.id.slice(-8)}</p>
          <div className="erp-form-grid">
            <p>الحساب: {snapshot.parties.find((party) => party.id === selectedVoucher.partyId)?.n || "—"}</p>
            <p>التاريخ: {dateText(selectedVoucher.date)}</p>
            <p>طريقة الدفع: {selectedVoucher.methodName || "—"}</p>
            <p>الخزينة / البنك: {selectedVoucher.treasuryName || "—"}</p>
            <p>المبلغ: {formatMoney(sum(selectedVoucher.parts.map(Number)))}</p>
            <p>البيان: {selectedVoucher.note || "—"}</p>
            <p>المستخدم: {selectedVoucher.createdBy || "—"}</p>
            <p>الحالة: {selectedVoucher.off || selectedVoucher.cancelledAt ? "ملغي" : "تمت"}</p>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr auto 1fr",gap:16,alignItems:"end",marginTop:40}}>
            <p style={{textAlign:"center"}}>التوقيع الأول: <b>{selectedTemplate?.signatureLeft || "________________"}</b></p>
            {selectedTemplate?.stampDataUrl && <img src={selectedTemplate.stampDataUrl} alt="ختم المنشأة" style={{width:100,height:100,objectFit:"contain"}}/>}
            <p style={{textAlign:"center"}}>التوقيع الثاني: <b>{selectedTemplate?.signatureRight || "________________"}</b></p>
          </div>
          {selectedTemplate?.footerText && <p style={{textAlign:"center",marginTop:24}}>{selectedTemplate.footerText}</p>}
        </div>
        <div className="erp-form-actions no-print"><Action type="button" kind="secondary" onClick={() => void printDocument()}>طباعة</Action><Action type="button" onClick={() => void saveDocumentPdf()}>PDF</Action><Action type="button" kind="secondary" onClick={() => setSelectedId("")}>إغلاق</Action></div>
      </div></div>}
      {messageBox()}
    </>;
  }

  function InventoryScreen() {
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const [unknownInventoryBarcode, setUnknownInventoryBarcode] = useState("");
    const [categoryName, setCategoryName] = useState("");
    const [categoryParentName, setCategoryParentName] = useState("");
    const [editingCategory, setEditingCategory] = useState("");
    const [branchName, setBranchName] = useState("");
    const [branchAddress, setBranchAddress] = useState("");
    const [branchPhone, setBranchPhone] = useState("");
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [countValues, setCountValues] = useState<Record<string, string>>({});
    const [movementType, setMovementType] = useState<"استلام" | "صرف">("استلام");
    const [source, setSource] = useState("");
    const [note, setNote] = useState("");
    const [movementLines, setMovementLines] = useState<Array<{ itemId: string; quantity: string }>>([{ itemId: activeItems.find((item) => item.kind !== "service")?.id || "", quantity: "1" }]);
    const [manualStockType, setManualStockType] = useState<"استلام" | "صرف">("استلام");
    const [manualStockDate, setManualStockDate] = useState(today());
    const [manualStockAccount, setManualStockAccount] = useState("5201");
    const [manualStockNote, setManualStockNote] = useState("");
    const [manualStockLines, setManualStockLines] = useState<Array<{ itemId: string; variantId: string; unitId: string; quantity: string; unitCost: string }>>([{ itemId: activeItems.find((item) => item.kind !== "service")?.id || "", variantId: "", unitId: "base", quantity: "1", unitCost: "" }]);
    const [selectedStockDocumentId, setSelectedStockDocumentId] = useState("");
    const [stockTemplateOpen, setStockTemplateOpen] = useState(false);
    const [stockTemplateId, setStockTemplateId] = useState("builtin-general-ar");
    const [approvalQuantities, setApprovalQuantities] = useState<Record<string,string>>({});
    const [compositionItemId, setCompositionItemId] = useState(activeItems.find((item) => item.kind === "composite")?.id || "");
    const [compositionQuantity, setCompositionQuantity] = useState("1");
    const [compositionNote, setCompositionNote] = useState("");
    const categories = categoriesFor(snapshot);
    const trackedItems = activeItems.filter((item) => item.kind !== "service");
    const compositeItems = activeItems.filter((item) => item.kind === "composite");
    const selectedComposite = compositeItems.find((item) => item.id === compositionItemId);
    const inventorySearchText = (item: ShopItem) => [
      item.n, item.code, item.bar, item.cat,
      ...(item.units || []).flatMap((unit) => [unit.name, unit.barcode]),
      ...(item.variants || []).flatMap((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model, variant.season])
    ].join(" ").toLowerCase();
    const filtered = activeItems.filter((item) => inventorySearchText(item).includes(search.toLowerCase()));
    const checkInventoryBarcode = () => {
      const code = search.trim();
      if (!code) return;
      const item = activeItems.find((entry) => entry.bar === code || entry.code.toLowerCase() === code.toLowerCase() ||
        (entry.units || []).some((unit) => unit.barcode === code) ||
        (entry.variants || []).some((variant) => variant.bar === code || variant.code.toLowerCase() === code.toLowerCase()));
      if (item) {
        setUnknownInventoryBarcode("");
        feedback("تم العثور على الصنف: " + item.n);
      } else if (/^[0-9]{6,}$/.test(code)) {
        setUnknownInventoryBarcode(code);
        try {
          const Ctx = window.AudioContext || (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
          if (Ctx) { const ctx = new Ctx(); const oscillator = ctx.createOscillator(); const gain = ctx.createGain(); oscillator.frequency.value = 880; gain.gain.value = 0.06; oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + 0.12); oscillator.onended = () => { void ctx.close(); }; }
        } catch {}
        feedback("الباركود غير مسجل في المخزون: " + code, "error");
      }
    };
    const pending = snapshot.stockRequests.filter((request) => ["في انتظار الإذن","تمت الموافقة جزئياً"].includes(request.status));
    const invoiceStockDocuments = snapshot.stockRequests.filter((request) => Boolean(request.sourceDocumentId) && !request.manual).slice().sort((a,b) => String(b.date).localeCompare(String(a.date)));
    const selectedStockDocument = snapshot.stockRequests.find((request) => request.id === selectedStockDocumentId);
    const selectedStockInvoice = selectedStockDocument?.sourceDocumentId ? snapshot.docs.find((doc) => doc.id === selectedStockDocument.sourceDocumentId) : undefined;
    const selectedStockJournal = selectedStockDocument?.journalEntryId ? snapshot.journalEntries.find((entry) => entry.id === selectedStockDocument.journalEntryId) : undefined;
    const selectedStockParty = selectedStockInvoice ? snapshot.parties.find((party) => party.id === selectedStockInvoice.partyId) : undefined;
    const generalDocumentTemplates = snapshot.systemSettings.generalTemplates?.length ? snapshot.systemSettings.generalTemplates : [{ id: "builtin-general-ar", name: "قالب عام عربي", base: "سند تسليم بضاعة", paperSize: "A4", orientation: "طولي" }];
    const selectedStockTemplate = generalDocumentTemplates.find((template) => template.id === stockTemplateId) || generalDocumentTemplates[0];
    const stockDocumentStatus = (request: ShopSnapshot["stockRequests"][number]) => request.status === "تمت" ? (request.type === "صرف" ? "تم التسليم" : "تم الاستلام") : request.status === "ملغاة" ? "ملغاة بإلغاء الفاتورة المصدر" : request.status;
    const totalUnits = trackedItems.reduce((sum, item) => sum + getItemStock(item), 0);
    const lowItems = trackedItems.filter((item) => getItemStock(item) <= Number(item.min || 0));
    const submitCategory = async (event: FormEvent) => {
      event.preventDefault();
      const name = categoryName.trim();
      if (!name) return feedback("اكتب اسم القسم.", "error");
      if (await run("category.save", { name, previous: editingCategory, parentName: categoryParentName })) {
        setCategoryName(""); setEditingCategory(""); setCategoryParentName("");
      }
    };
    const saveBranch = async (event: FormEvent) => {
      event.preventDefault();
      if (!branchName.trim()) return feedback("اسم المستودع مطلوب.", "error");
      if (await run("branch.save", { branch: { id: "", key: makeId(), n: branchName.trim(), address: branchAddress, phone: branchPhone, primary: false } })) {
        setBranchName(""); setBranchAddress(""); setBranchPhone("");
      }
    };
    const submitMovement = async (event: FormEvent) => {
      event.preventDefault();
      const lines = movementLines.filter((line) => line.itemId && line.quantity !== "").map((line) => ({ itemId: line.itemId, quantity: Number(line.quantity) }));
      if (!branchId || !source.trim() || !lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) return feedback("راجع المستودع والبيان وكميات المنتجات.", "error");
      if (movementType === "صرف" && lines.some((line) => Number(activeItems.find((item) => item.id === line.itemId)?.stock[branchId] || 0) < line.quantity)) return feedback("يوجد منتج رصيده أقل من الكمية المطلوبة.", "error");
      if (await run("stock.request", { id: makeId(), branchId, type: movementType, source, note, lines, requestedBy: username || "" })) {
        setSource(""); setNote(""); setMovementLines([{ itemId: trackedItems[0]?.id || "", quantity: "1" }]);
      }
    };
    const approveStockRequest = async (request: ShopSnapshot["stockRequests"][number], acceptAll: boolean) => {
      const approvedQuantities = request.lines.map((line,index) => acceptAll ? Math.max(0, Number(line.quantity) - Number(line.approvedQuantity || 0)) : Math.max(0, Number(approvalQuantities[request.id + ":" + index] || 0)));
      if (!approvedQuantities.some(quantity => quantity > 0)) return feedback("أدخل الكمية المطلوب اعتمادها لكل بند.", "error");
      if (await run("stock.request.approve", { requestId: request.id, decidedBy: username || "", approvedQuantities })) setApprovalQuantities(old => Object.fromEntries(Object.entries(old).filter(([key]) => !key.startsWith(request.id + ":"))));
    };
    const updateWarehouseApproval = async (branch: ShopSnapshot["branches"][number], patch: Record<string, unknown>) => run("branch.save", { branch: { ...branch, ...patch } });
    const canApproveStockRequest = (request: ShopSnapshot["stockRequests"][number]) => { const ids = request.storekeeperIds || snapshot.branches.find(branch => branch.id === request.branchId)?.storekeeperIds || []; return !ids.length || snapshot.users.some(user => ids.includes(user.id) && (user.user === username || user.n === username || user.id === username)); };
    const nextManualStockCode = (date: string) => { const prefix = String(date).slice(2, 4) + "-1-"; const used = snapshot.stockRequests.map((request) => String(request.code || "")).filter((code) => code.startsWith(prefix)).map((code) => Number(code.slice(prefix.length))).filter((number) => Number.isSafeInteger(number) && number > 0); return prefix + String(Math.max(0, ...used) + 1).padStart(6, "0"); };
    const submitManualStockDocument = async (event: FormEvent) => {
      event.preventDefault();
      const lines = manualStockLines.filter((line) => line.itemId && line.quantity !== "").map((line) => ({
        itemId: line.itemId, ...(line.variantId ? { variantId: line.variantId } : {}),
        ...(line.unitId && line.unitId !== "base" ? { unitId: line.unitId } : {}),
        quantity: Number(line.quantity), unitCost: Number(line.unitCost)
      }));
      if (!manualStockDate || !manualStockAccount || !lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0 || (manualStockType === "استلام" && (!Number.isFinite(line.unitCost) || line.unitCost < 0)))) return feedback("راجع التاريخ والحساب والأصناف والكميات والتكلفة.", "error");
      if (await run("stock.manual.create", { id: makeId(), code: nextManualStockCode(manualStockDate), branchId, type: manualStockType, date: manualStockDate, counterpartAccountCode: manualStockAccount, note: manualStockNote, lines, createdBy: username || "" })) {
        setManualStockNote("");
        setManualStockLines([{ itemId: trackedItems[0]?.id || "", variantId: "", unitId: "base", quantity: "1", unitCost: "" }]);
        setTab((snapshot.branches.find(branch => branch.id === branchId)?.[manualStockType === "استلام" ? "receiveApproval" : "issueApproval"]) ? "requisitions" : "transactions");
      }
    };
    const tabs = [["products","المنتجات"],["categories","الأقسام"],["composition","التجميع والتفكيك"],["transactions","العمليات"],["manual","سند يدوي"],["requisitions","الأذونات"],["stores","المستودعات"],["takes","الجرد"]];
    return <>
      <SummaryCards items={[[ "عدد المنتجات", activeItems.length ], [ "إجمالي الوحدات", totalUnits ], [ "منتجات منخفضة", lowItems.length ], [ "أذونات معلقة", pending.length ]]} />
      <Panel title="إدارة المخزون" hint="بيانات موحدة مرتبطة بالمنتجات والفروع وحركات المخزون ونقاط البيع">
        <div className="erp-toolbar">{tabs.map(([key, label]) => <Action key={key} type="button" kind={tab === key ? "primary" : "secondary"} onClick={() => setTab(key)}>{label}</Action>)}</div>
        {tab === "products" && <>
          <div className="erp-toolbar"><Field label="بحث أو مسح باركود"><TextInput value={search} onChange={(event) => { setSearch(event.target.value); setUnknownInventoryBarcode(""); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); checkInventoryBarcode(); } }} placeholder="امسح باركود الصنف أو الوحدة أو المقاس ثم Enter..." /></Field></div>
          {unknownInventoryBarcode && <div role="alert" className="erp-message error">الباركود {unknownInventoryBarcode} غير مسجل. أضف الصنف من نموذج إدارة المنتجات.</div>}
        <DataTable headers={["الكود","المنتج","النوع","القسم","سعر البيع","إجمالي الرصيد","حالة المخزون"]}>
            {filtered.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.n}</td><td>{item.kind === "service" ? "خدمة" : item.kind === "composite" ? "منتج مجمع" : "مخزني"}</td><td>{item.cat ? categoryDisplay(snapshot, item.cat) : "—"}</td><td>{formatMoney(item.price)}</td><td>{item.kind === "service" ? "—" : getItemStock(item)}</td><td>{item.kind === "service" ? "غير مخزني" : getItemStock(item) <= Number(item.min || 0) ? "منخفض" : "متاح"}</td></tr>)}
            {!filtered.length && <Empty />}
          </DataTable>
        </>}
        {tab === "categories" && <>
          <form className="erp-form-grid" onSubmit={submitCategory}>
            <Field label="نوع القسم"><SelectInput value={categoryParentName} onChange={(event) => setCategoryParentName(event.target.value)}><option value="">قسم رئيسي</option>{categories.filter((category) => !snapshot.categoryParents?.[category] && category !== editingCategory).map((category) => <option key={category} value={category}>فرعي تحت: {category}</option>)}</SelectInput></Field>
            <Field label={editingCategory ? "اسم القسم" : categoryParentName ? "اسم القسم الفرعي" : "اسم القسم الرئيسي"}><TextInput value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required /></Field>
            <div className="erp-form-actions"><Action type="submit">{editingCategory ? "حفظ التعديل" : "إضافة قسم"}</Action><Action kind="secondary" type="button" onClick={() => { setEditingCategory(""); setCategoryName(""); setCategoryParentName(""); }}>إلغاء</Action></div></form>
          <DataTable headers={["القسم","المستوى","عدد المنتجات","الإجراءات"]}>{categories.map((name) => <tr key={name}><td>{snapshot.categoryParents?.[name] ? "↳ " + name : name}</td><td>{snapshot.categoryParents?.[name] ? "فرعي تحت " + snapshot.categoryParents[name] : "رئيسي"}</td><td>{snapshot.items.filter((item) => item.cat === name && !item.off).length}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditingCategory(name); setCategoryName(name); setCategoryParentName(snapshot.categoryParents?.[name] || ""); }}>تعديل</Action><Action kind="danger" onClick={() => run("category.delete", { name })}>حذف</Action></td></tr>)}{!categories.length && <Empty />}</DataTable>
        </>}
        {tab === "transactions" && <><DataTable headers={["التاريخ","نوع الحركة","المنتج","المستودع / الفرع","الكمية","البيان"]}>{snapshot.stockLog.map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{snapshot.items.find((item) => item.id === entry.itemId)?.n || "منتج محذوف"}</td><td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || "—"}</td><td className={entry.quantity < 0 ? "erp-danger-text" : "erp-success-text"}>{entry.quantity > 0 ? "+" : ""}{entry.quantity}</td><td>{entry.note || "—"}</td></tr>)}{!snapshot.stockLog.length && <Empty />}</DataTable>
                    <Panel title="سندات الصرف والاستلام المرتبطة بالفواتير" hint="كل حركة مخزنية ناتجة عن فاتورة مرتبطة بمصدرها؛ السند لا يُعدّل أو يُحذف مستقلًا عن الفاتورة.">
            <DataTable headers={["التاريخ","رقم السند","المصدر / الفاتورة","النوع","المستودع","الحالة","العرض"]}>
              {invoiceStockDocuments.map((request) => {
                const invoice = snapshot.docs.find((entry) => entry.id === request.sourceDocumentId);
                return <tr key={request.id}><td>{dateText(request.date)}</td><td dir="ltr">{request.code || request.id}</td><td>{invoice?.code || request.source || "فاتورة غير موجودة"}</td><td>{request.type === "صرف" ? "سند تسليم / صرف" : "سند استلام"}</td><td>{snapshot.branches.find((branch) => branch.id === request.branchId)?.n || "—"}</td><td>{stockDocumentStatus(request)}</td><td><Action kind="secondary" type="button" onClick={() => setSelectedStockDocumentId(request.id)}>عرض السند</Action></td></tr>;
              })}
              {!invoiceStockDocuments.length && <Empty>لا توجد سندات صرف أو استلام مرتبطة بفواتير حتى الآن.</Empty>}
            </DataTable>
          </Panel>
<Panel title="السندات المخزنية اليدوية" hint="السندات الآلية من فواتير البيع والشراء تظل منفصلة عن السندات اليدوية.">
            <DataTable headers={["التاريخ","رقم السند","النوع","المستودع","الحساب المقابل","الإجمالي","الحالة","العرض"]}>
              {snapshot.stockRequests.filter((request) => request.manual).map((request) => <tr key={request.id}><td>{dateText(request.date)}</td><td>{request.code || request.id}</td><td>{request.type === "استلام" ? "إضافة مخزون" : "صرف مخزون"}</td><td>{snapshot.branches.find((branch) => branch.id === request.branchId)?.n || "—"}</td><td>{snapshot.financeAccounts.find((account) => account.code === request.counterpartAccountCode)?.name || request.counterpartAccountCode || "—"}</td><td>{request.type === "استلام" ? formatMoney(request.totalCost || 0) : "—"}</td><td>{request.status}</td><td><Action kind="secondary" type="button" onClick={() => setSelectedStockDocumentId(request.id)}>عرض</Action></td></tr>)}
              {!snapshot.stockRequests.some((request) => request.manual) && <Empty>لا توجد سندات مخزنية يدوية حتى الآن.</Empty>}
            </DataTable>
          </Panel>
          {selectedStockDocument && <Panel title={selectedStockDocument.sourceDocumentId ? (selectedStockDocument.type === "صرف" ? "عرض سند تسليم بضاعة" : "عرض سند استلام بضاعة") : (selectedStockDocument.type === "استلام" ? "عرض سند إضافة مخزون" : "عرض سند صرف مخزون")} hint={selectedStockDocument.source}>
            <div className="erp-form-grid">
              <p>رقم السند: <b dir="ltr">{selectedStockDocument.code || selectedStockDocument.id}</b></p><p>التاريخ: {dateText(selectedStockDocument.date)}</p>
              <p>المستودع: {snapshot.branches.find((entry) => entry.id === selectedStockDocument.branchId)?.n || "—"}</p>
              <p>المصدر: {selectedStockInvoice?.code || (selectedStockDocument.manual ? "يدوي" : selectedStockDocument.source || "—")}</p>
              {selectedStockInvoice && <p>العميل / المورد: {selectedStockParty?.n || "—"}</p>}
              {selectedStockInvoice && <p>الفاتورة الأصلية: <b dir="ltr">{selectedStockInvoice.code || selectedStockInvoice.id}</b></p>}
              <p>الحالة: {stockDocumentStatus(selectedStockDocument)}</p><p>المستخدم: {selectedStockDocument.decidedBy || selectedStockDocument.requestedBy || selectedStockInvoice?.createdBy || "—"}</p>
              {selectedStockDocument.counterpartAccountCode && <p>الحساب المقابل: {snapshot.financeAccounts.find((account) => account.code === selectedStockDocument.counterpartAccountCode)?.name || selectedStockDocument.counterpartAccountCode}</p>}
              {selectedStockJournal && <p>قيد اليومية: <b dir="ltr">{selectedStockJournal.no}</b></p>}
            </div>
            <DataTable headers={["الصنف","المتغير","الوحدة","الكمية","تكلفة الوحدة","الإجمالي"]}>
              {selectedStockDocument.lines.map((line,index) => {
                const item = snapshot.items.find((entry) => entry.id === line.itemId);
                const variant = item?.variants?.find((entry) => entry.id === line.variantId);
                const quantity = Number(line.baseQuantity ?? line.quantity);
                const unitCost = Number(line.unitCost || 0);
                return <tr key={index}><td>{item?.n || "صنف محذوف"}</td><td>{variant ? variant.color + " · " + variant.size : "—"}</td><td>{item?.unit || line.unit || "—"}</td><td>{quantity}</td><td>{unitCost > 0 ? formatMoney(unitCost) : "—"}</td><td>{unitCost > 0 ? formatMoney(quantity * unitCost) : "—"}</td></tr>;
              })}
            </DataTable>
            {selectedStockDocument.totalCost !== undefined && <p><b>إجمالي تكلفة الحركة: {formatMoney(selectedStockDocument.totalCost)}</b></p>}
            <p>البيان: {selectedStockDocument.note || "—"}</p>
            {selectedStockJournal && <DataTable headers={["الحساب","البيان","مدين","دائن"]}>{selectedStockJournal.lines.map((line,index)=><tr key={index}><td>{line.account} · {snapshot.financeAccounts.find((account)=>account.code===line.account)?.name || ""}</td><td>{line.note}</td><td>{formatMoney(line.debit)}</td><td>{formatMoney(line.credit)}</td></tr>)}</DataTable>}
            <div className="erp-form-actions">
              <Action type="button" kind="secondary" onClick={() => void printDocument()}>طباعة</Action>
              <Action type="button" onClick={() => { setStockTemplateId(generalDocumentTemplates[0]?.id || "builtin-general-ar"); setStockTemplateOpen(true); }}>PDF</Action>
              <Action type="button" kind="secondary" onClick={() => setSelectedStockDocumentId("")}>إغلاق</Action>
            </div>
            <div className="erp-form-grid"><p>توقيع أمين المستودع: __________________</p><p>توقيع المستلم: __________________</p><p>اعتماد المسؤول: __________________</p></div>
          </Panel>}
          {stockTemplateOpen && selectedStockDocument && <div className="erp-modal-backdrop"><div className="erp-modal"><h3>اختر قالب المستند</h3><Field label="القالب"><SelectInput value={stockTemplateId} onChange={(event) => setStockTemplateId(event.target.value)}><option value="builtin-general-ar">قالب عام عربي</option>{generalDocumentTemplates.filter((template) => template.id !== "builtin-general-ar").map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</SelectInput></Field><div style={{border:"1px solid #e1e6ef",borderRadius:10,padding:14,background:"#fff",lineHeight:1.8}}><h3 style={{textAlign:"center",margin:"0 0 8px"}}>{selectedStockDocument.type === "صرف" ? "سند تسليم بضاعة" : "سند استلام بضاعة"}</h3><p>رقم السند: {selectedStockDocument.code || selectedStockDocument.id} · التاريخ: {dateText(selectedStockDocument.date)}</p><p>الفاتورة: {selectedStockInvoice?.code || "—"} · {selectedStockParty?.n || "—"}</p><p>المستودع: {snapshot.branches.find((entry) => entry.id === selectedStockDocument.branchId)?.n || "—"}</p><small>القالب المحدد: {selectedStockTemplate?.name || "قالب عام عربي"}</small></div><div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setStockTemplateOpen(false)}>إلغاء</Action><Action type="button" onClick={() => { setStockTemplateOpen(false); window.setTimeout(() => { void saveDocumentPdf(); }, 100); }}>موافق · حفظ PDF</Action></div></div></div>}
          {selectedStockDocument && <div className="erp-stock-delivery-print">
            <style>{`@media screen{.erp-stock-delivery-print{display:none!important}}@media print{@page{size:A4 portrait;margin:12mm}body *{visibility:hidden!important}.erp-stock-delivery-print,.erp-stock-delivery-print *{visibility:visible!important}.erp-stock-delivery-print{display:block!important;position:absolute!important;inset:0!important;width:100%!important;background:#fff!important;color:#111!important;padding:12mm!important;box-sizing:border-box!important;font-family:Tahoma,Arial,sans-serif!important;direction:rtl!important}}`}</style>
            <header style={{textAlign:"center",borderBottom:"2px solid #222",paddingBottom:12,marginBottom:18}}><h1 style={{margin:"0 0 6px",fontSize:24}}>{selectedStockDocument.type === "صرف" ? "سند تسليم بضاعة" : "سند استلام بضاعة"}</h1><div>{selectedStockTemplate?.name || "قالب عام عربي"}</div></header>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:16}}><p>رقم السند: <b dir="ltr">{selectedStockDocument.code || selectedStockDocument.id}</b></p><p>التاريخ: {dateText(selectedStockDocument.date)}</p><p>المستودع: {snapshot.branches.find((entry) => entry.id === selectedStockDocument.branchId)?.n || "—"}</p><p>الحالة: {stockDocumentStatus(selectedStockDocument)}</p><p>رقم الفاتورة: <b dir="ltr">{selectedStockInvoice?.code || "—"}</b></p><p>العميل: {selectedStockParty?.n || "—"}</p><p>المستخدم: {selectedStockDocument.decidedBy || selectedStockDocument.requestedBy || selectedStockInvoice?.createdBy || "—"}</p><p>قيد اليومية: {selectedStockJournal?.no || "—"}</p></div>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}><thead><tr>{["م","الصنف","المتغير","الوحدة","الكمية"].map((label)=><th key={label} style={{border:"1px solid #444",padding:7}}>{label}</th>)}</tr></thead><tbody>{selectedStockDocument.lines.map((line,index)=>{const item=snapshot.items.find((entry)=>entry.id===line.itemId);const variant=item?.variants?.find((entry)=>entry.id===line.variantId);return <tr key={index}><td style={{border:"1px solid #444",padding:7,textAlign:"center"}}>{index+1}</td><td style={{border:"1px solid #444",padding:7}}>{item?.n||"صنف محذوف"}</td><td style={{border:"1px solid #444",padding:7}}>{variant?variant.color+" · "+variant.size:"—"}</td><td style={{border:"1px solid #444",padding:7}}>{item?.unit||line.unit||"—"}</td><td style={{border:"1px solid #444",padding:7,textAlign:"center"}}>{Number(line.baseQuantity??line.quantity)}</td></tr>;})}</tbody></table>
            <p style={{marginTop:18}}>البيان: {selectedStockDocument.note || "—"}</p>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14,marginTop:52,textAlign:"center"}}><div>أمين المستودع<br/><br/>________________</div><div>المستلم<br/><br/>________________</div><div>اعتماد المسؤول<br/><br/>________________</div></div>
          </div>}
        </>}
        {tab === "manual" && <>
          <Panel title="إنشاء سند مخزني يدوي" hint="تُرحّل الحركة فور الحفظ إلى رصيد المستودع وقيد اليومية.">
            <form className="erp-form-grid" onSubmit={submitManualStockDocument}>
              <Field label="نوع السند"><SelectInput value={manualStockType} onChange={(event) => setManualStockType(event.target.value as "استلام" | "صرف")}><option value="استلام">إضافة مخزون</option><option value="صرف">صرف مخزون</option></SelectInput></Field>
              <Field label="التاريخ"><TextInput type="date" value={manualStockDate} onChange={(event) => setManualStockDate(event.target.value)} required /></Field>
              <Field label="المستودع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
              <Field label="الحساب المقابل"><SelectInput value={manualStockAccount} onChange={(event) => setManualStockAccount(event.target.value)}>{snapshot.financeAccounts.filter((account) => account.active && account.code !== "1201" && !["1","2","3","4","5","11","12","21","31","41","51","52","53","54"].includes(account.code)).map((account) => <option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}</SelectInput></Field>
              <Field label="الوصف / المرجع"><TextInput value={manualStockNote} onChange={(event) => setManualStockNote(event.target.value)} placeholder="وصف اختياري للسند" /></Field>
              {manualStockLines.map((line,index) => {
                const item = trackedItems.find((entry) => entry.id === line.itemId);
                const units = [{id:"base",name:item?.unit || "قطعة"},...(item?.units || []).map((unit) => ({id:unit.id,name:unit.name}))];
                const variants = item?.variants?.filter((variant) => !variant.off) || [];
                return <div className="erp-form-grid" key={index}>
                  <Field label="الصنف"><SelectInput value={line.itemId} onChange={(event) => setManualStockLines((rows) => rows.map((row,i) => i === index ? {...row,itemId:event.target.value,variantId:"",unitId:"base"} : row))}>{trackedItems.map((entry) => <option key={entry.id} value={entry.id}>{entry.code} · {entry.n}</option>)}</SelectInput></Field>
                  {variants.length > 0 && <Field label="المتغير / المقاس واللون"><SelectInput value={line.variantId} onChange={(event) => setManualStockLines((rows) => rows.map((row,i) => i === index ? {...row,variantId:event.target.value} : row))}><option value="">اختر المتغير</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.color} · {variant.size} · المتاح {variant.stock[branchId] || 0}</option>)}</SelectInput></Field>}
                  <Field label="الوحدة"><SelectInput value={line.unitId} onChange={(event) => setManualStockLines((rows) => rows.map((row,i) => i === index ? {...row,unitId:event.target.value} : row))}>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</SelectInput></Field>
                  <Field label="الكمية"><TextInput type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => setManualStockLines((rows) => rows.map((row,i) => i === index ? {...row,quantity:event.target.value} : row))} required /></Field>
                  {manualStockType === "استلام" && <Field label="تكلفة الوحدة"><TextInput type="number" min="0" step="0.01" value={line.unitCost} onChange={(event) => setManualStockLines((rows) => rows.map((row,i) => i === index ? {...row,unitCost:event.target.value} : row))} required /></Field>}
                  {manualStockType === "صرف" && <Field label="الرصيد المتاح"><TextInput value={String(line.variantId ? (item?.variants?.find((variant) => variant.id === line.variantId)?.stock[branchId] || 0) : (item?.stock[branchId] || 0))} disabled /></Field>}
                  <Action kind="danger" type="button" onClick={() => setManualStockLines((rows) => rows.filter((_,i) => i !== index))}>حذف الصنف</Action>
                </div>;
              })}
              <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setManualStockLines((rows) => [...rows,{itemId:trackedItems[0]?.id || "",variantId:"",unitId:"base",quantity:"1",unitCost:""}])}>＋ إضافة صنف</Action><Action type="submit">حفظ السند وترحيله</Action></div>
            </form>
          </Panel>
        </>}
        {tab === "requisitions" && <>
          <div className="erp-finance-toolbar" style={{justifyContent:"space-between",alignItems:"center"}}>
            <div>
              <b>مركز الأذونات المالية</b>
              <small>تُنشأ العملية من شاشتها الأصلية، ثم تظهر هنا للمراجعة والاعتماد أو الرفض.</small>
            </div>
            <div className="erp-form-actions">
              {canCreateExpenseApprovalRequest && <Action type="button" kind="secondary" onClick={() => onNavigate?.("المصروفات والإيرادات")}>+ طلب اعتماد مصروف</Action>}
              {canCreateJournalApprovalRequest && <Action type="button" onClick={() => { setTab("journal"); setShowEntry(true); setApprovalRequired(true); }}>+ قيد جديد للاعتماد</Action>}
            </div>
          </div>
          <div className="erp-finance-tabs">
            {(["معلق", "معتمد", "مرفوض", "الكل"] as const).map((status) =>
              <button type="button" key={status} className={approvalStatusFilter === status ? "active" : ""} onClick={() => setApprovalStatusFilter(status)}>
                {status === "معلق" ? "بانتظار القرار" : status === "معتمد" ? "المعتمدة" : status === "مرفوض" ? "المرفوضة" : "كل الطلبات"}
              </button>
            )}
          </div>
          <SummaryCards items={[
            ["طلبات معلقة", (snapshot.approvals || []).filter((entry) => entry.status === "معلق").length + (snapshot.journalEntries || []).filter((entry) => entry.status === "معلق").length],
            ["طلبات معتمدة", (snapshot.approvals || []).filter((entry) => entry.status === "معتمد").length + (snapshot.journalEntries || []).filter((entry) => entry.status === "تمت").length],
            ["طلبات مرفوضة", (snapshot.approvals || []).filter((entry) => entry.status === "مرفوض").length + (snapshot.journalEntries || []).filter((entry) => entry.status === "مرفوض").length],
            ["إجمالي المبالغ المعلقة", fmt(sum((snapshot.approvals || []).filter((entry) => entry.status === "معلق").map((entry) => Number(entry.expense?.total ?? entry.amount))) + sum((snapshot.journalEntries || []).filter((entry) => entry.status === "معلق").map((entry) => Number(entry.total || 0))))]
          ]} />
          {!canViewJournalApprovals && !canViewExpenseApprovals
            ? <Empty>لا تملك صلاحية عرض الأذونات المالية. يلزم عرض المحاسبة أو عرض الموافقات حسب نوع الطلب.</Empty>
            : <>
              {canViewExpenseApprovals && <Panel title="طلبات اعتماد المصروفات" hint="راجع بيانات المصروف ومقدم الطلب وسجل القرار. لا يُرحّل المصروف ولا يُخصم من الخزينة إلا بعد الموافقة.">
                <DataTable headers={["رقم الطلب", "البند والتفاصيل", "الفرع / الخزينة", "حساب المصروف", "الإجمالي", "تاريخ المصروف", "مقدم الطلب", "الحالة / القرار", "الإجراء"]}>
                  {(snapshot.approvals || []).filter((entry) => approvalStatusMatches(entry.status)).map((entry) => {
                    const requestedExpense = entry.expense || {};
                    const treasuryName = requestedExpense.treasuryName ||
                      snapshot.treasuries.find((treasury) => treasury.id === requestedExpense.treasuryId)?.name ||
                      ACCOUNTS[entry.account];
                    const branchId = entry.branchId || requestedExpense.branchId;
                    const branchName = snapshot.branches.find((branch) => branch.id === branchId)?.n || branchId || "—";
                    const taxRate = Number(requestedExpense.taxRate || 0);
                    const taxAmount = Number(requestedExpense.taxAmount ?? (entry.amount * taxRate / 100));
                    const amountWithTax = Number(requestedExpense.total ?? (entry.amount + taxAmount));
                    const costCenterDetails = (Array.isArray(requestedExpense.costCenterAllocations) ? requestedExpense.costCenterAllocations : [])
                      .map((allocation) => {
                        const center = snapshot.costCenters.find((item) => item.id === allocation.costCenterId);
                        return (center?.name || allocation.costCenterId) + " (" + Number(allocation.percentage) + "%)";
                      }).join("، ");
                    const attachments = Array.isArray(requestedExpense.attachments) ? requestedExpense.attachments : [];
                    return <tr key={entry.id}>
                      <td>{entry.id.slice(-8)}</td>
                      <td>
                        <b>{entry.category}</b>
                        <small>{requestedExpense.payer ? "الدافع: " + requestedExpense.payer + " · " : ""}{requestedExpense.paymentMethod ? "طريقة الدفع: " + requestedExpense.paymentMethod + " · " : ""}{entry.note || "—"}</small>
                        {costCenterDetails && <small>مراكز التكلفة: {costCenterDetails}</small>}
                        {attachments.length > 0 && <small>المرفقات: {attachments.map((attachment, index) =>
                          <a key={attachment.name + "-" + index} href={attachment.dataUrl} download={attachment.name} target="_blank" rel="noopener noreferrer">{attachment.name}</a>
                        )}</small>}
                      </td>
                      <td>{branchName}<small>{treasuryName}</small></td>
                      <td>{requestedExpense.accountCode ? requestedExpense.accountCode + " · " + (snapshot.financeAccounts.find((account) => account.code === requestedExpense.accountCode)?.name || "حساب المصروف") : "—"}</td>
                      <td>{fmt(Number(requestedExpense.amount ?? entry.amount))}<small>الضريبة: {fmt(taxAmount)} ({taxRate}%)</small><b>الإجمالي: {fmt(amountWithTax)}</b></td>
                      <td>{dateText(requestedExpense.date || entry.requestedAt)}</td>
                      <td>{entry.requestedBy || "—"}</td>
                      <td>{entry.status}<small>{entry.decidedBy ? "بواسطة: " + entry.decidedBy : ""}</small><small>{entry.decidedAt ? dateText(entry.decidedAt) : ""}</small>{entry.decisionNote && <small>ملاحظة القرار: {entry.decisionNote}</small>}</td>
                      <td>{entry.status === "معلق"
                        ? canDecideExpenseApprovals
                          ? <><Action onClick={() => run("approval.decide", { approvalId: entry.id, status: "معتمد", decidedBy: username || authSession?.user.username || "" })}>اعتماد</Action> <Action kind="danger" onClick={() => { const note = askApprovalDecisionNote("مرفوض"); if (note !== null) void run("approval.decide", { approvalId: entry.id, status: "مرفوض", decidedBy: username || authSession?.user.username || "", note }); }}>رفض</Action></>
                          : "عرض فقط"
                        : "—"}
                      </td>
                    </tr>;
                  })}
                  {!(snapshot.approvals || []).some((entry) => approvalStatusMatches(entry.status)) && <Empty>{approvalStatusFilter === "معلق" ? "لا توجد مصروفات معلقة حاليًا. أنشئ طلبًا من شاشة المصروفات والإيرادات ليظهر هنا." : "لا توجد طلبات مصروفات في هذه الحالة."}</Empty>}
                </DataTable>
              </Panel>}
              {canViewJournalApprovals && <Panel title="طلبات اعتماد القيود المحاسبية" hint="يظهر هنا القيد الذي تم حفظه مع تفعيل «يتطلب اعتمادًا قبل الترحيل».">
                <DataTable headers={["رقم القيد", "البيان", "الفرع", "المبلغ", "تاريخ القيد", "مقدم الطلب", "الحالة / القرار", "الإجراء"]}>
                  {(snapshot.journalEntries || []).filter((entry) => approvalStatusMatches(entry.status)).map((entry) => <tr key={entry.id}>
                    <td>{entry.no}</td>
                    <td>{entry.description || entry.source}</td>
                    <td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || entry.branchId || "—"}</td>
                    <td>{fmt(entry.total)}</td>
                    <td>{dateText(entry.date)}</td>
                    <td>{entry.requestedBy || "—"}</td>
                    <td>{entry.status === "تمت" ? "معتمد" : entry.status}<small>{entry.decidedBy ? "بواسطة: " + entry.decidedBy : ""}</small><small>{entry.decidedAt ? dateText(entry.decidedAt) : ""}</small>{entry.decisionNote && <small>ملاحظة القرار: {entry.decisionNote}</small>}</td>
                    <td>{entry.status === "معلق"
                      ? canDecideJournalApprovals
                        ? <><Action onClick={() => run("finance.entry.status", { entryId: entry.id, status: "تمت", decidedBy: username || authSession?.user.username || "" })}>اعتماد</Action> <Action kind="danger" onClick={() => { const note = askApprovalDecisionNote("مرفوض"); if (note !== null) void run("finance.entry.status", { entryId: entry.id, status: "مرفوض", decidedBy: username || authSession?.user.username || "", note }); }}>رفض</Action></>
                        : "عرض فقط"
                      : "—"}
                    </td>
                  </tr>)}
                  {!(snapshot.journalEntries || []).some((entry) => approvalStatusMatches(entry.status)) && <Empty>{approvalStatusFilter === "معلق" ? "لا توجد قيود يومية معلقة. لإنشاء طلب، أضف قيدًا من تبويب قيود اليومية وفعّل «يتطلب اعتمادًا قبل الترحيل»." : "لا توجد قيود في هذه الحالة."}</Empty>}
                </DataTable>
              </Panel>}
            </>}
        </>}
        {tab === "centers" && <>
          {!enableCostCenters ? <div className="erp-message">مراكز التكلفة غير مفعّلة. فعّلها من الإعدادات ← المحاسبة ثم احفظ الإعدادات قبل إنشاء المراكز أو استخدامها.</div> : <>
            <form className="erp-form-grid" onSubmit={saveCenter}>
              <Field label="نوع المركز"><SelectInput value={centerParentId ? "child" : "main"} onChange={(event) => setCenterParentId(event.target.value === "child" ? centerParentId || snapshot.costCenters.find((center) => center.active && !center.parentId)?.id || "" : "")}><option value="main">رئيسي</option><option value="child">فرعي</option></SelectInput></Field>
              <Field label="المركز الرئيسي"><SelectInput value={centerParentId} onChange={(event) => setCenterParentId(event.target.value)}><option value="">بدون · مركز رئيسي</option>{(snapshot.costCenters || []).filter((center) => center.active && center.id !== editingCenterId).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</SelectInput></Field>
              <Field label="كود المركز (اختياري)"><TextInput value={centerCode} onChange={(event) => setCenterCode(event.target.value)} placeholder="يُنشأ تلقائيًا عند تركه فارغًا" /></Field>
              <Field label="اسم مركز التكلفة"><TextInput value={centerName} onChange={(event) => setCenterName(event.target.value)} required /></Field>
              <Field label="الحالة"><SelectInput value={centerActive ? "active" : "inactive"} onChange={(event) => setCenterActive(event.target.value === "active")}><option value="active">نشط</option><option value="inactive">موقوف</option></SelectInput></Field>
              <div className="erp-form-actions"><Action type="submit">{editingCenterId ? "حفظ التعديل" : centerParentId ? "إضافة مركز فرعي" : "إضافة مركز رئيسي"}</Action><Action type="button" kind="secondary" onClick={() => { setEditingCenterId(""); setCenterCode(""); setCenterName(""); setCenterParentId(""); setCenterActive(true); }}>تفريغ النموذج</Action></div>
            </form>
            <DataTable headers={["الكود", "مركز التكلفة", "الحالة", "الإجراءات"]}>{centerRows()}{!(snapshot.costCenters || []).length && <Empty>لا توجد مراكز تكلفة. أضف مركزًا رئيسيًا ثم أضف المراكز الفرعية تحته.</Empty>}</DataTable>
          </>}
        </>}
        {tab === "periods" && <>
          <form className="erp-form-grid" onSubmit={savePeriod}>
            <Field label="اسم الفترة"><TextInput value={periodName} onChange={(e) => setPeriodName(e.target.value)} required /></Field>
            <Field label="إقفال حتى تاريخ"><TextInput type="date" value={periodDate} onChange={(e) => setPeriodDate(e.target.value)} required /></Field>
            <div className="erp-form-actions"><Action type="submit" kind="danger">إقفال الفترة</Action></div>
          </form>
          <p className="erp-muted">الإقفال شامل لليوم المحدد ويمنع ترحيل أي حركة بتاريخ يساويه أو يسبقه. يبدأ التاريخ افتراضيًا من أمس حتى لا يتوقف تسجيل حركات اليوم عن غير قصد. لا يتم إنشاء قيد إقفال للأرباح والخسائر تلقائيًا.</p>
          <DataTable headers={["اسم الفترة", "مغلقة حتى", "تاريخ التسجيل", "الحالة", "إجراءات"]}>
            {(snapshot.accountingPeriods || []).slice().sort((left, right) => right.date.localeCompare(left.date)).map((p) => {
              const reopened = p.status === "reopened";
              const canReopenThis = canReopenAccountingPeriod && !reopened && p.id === latestClosedPeriod?.id;
              return <tr key={p.id}>
                <td>{p.name}</td>
                <td>{dateText(p.date)}</td>
                <td>{dateText(String(p.closedAt || "").slice(0,10))}</td>
                <td><span className="erp-tag">{reopened ? "أعيد فتحها" : "مغلقة"}</span>{reopened && p.reopenedAt ? <small style={{display:"block"}}>إعادة الفتح: {dateText(p.reopenedAt.slice(0,10))}</small> : null}</td>
                <td>{canReopenThis ? <Action type="button" kind="secondary" onClick={() => void reopenAccountingPeriod(p.id)}>إعادة فتح الفترة</Action> : reopened ? "—" : p.id === latestClosedPeriod?.id && !canReopenAccountingPeriod ? "تحتاج صلاحية مدير" : "—"}</td>
              </tr>;
            })}
            {!(snapshot.accountingPeriods || []).length && <Empty>لا توجد فترات مغلقة.</Empty>}
          </DataTable>
        </>}

      </Panel>
      {messageBox()}
    </>;
  }

  // Keep page component identities stable while the parent receives fresh
  // snapshots. The renderer refs point at the newest closures, while each
  // stable wrapper owns the screen's hooks and preserves its draft form state.
  const screenRenderersRef = useRef({
    ItemsScreen, PartiesScreen, SupplierAddScreen, CustomerAddScreen, CustomerPaymentScreen, InvoiceScreen, PurchaseOrderScreen, QuotesScreen, VoucherScreen, InventoryScreen, FinanceAccountingScreen, StockScreen, SalesReportsScreen, ExtendedReportsScreen,
    TransferScreen, AccountScreen, ExpensesScreen, ChecksScreen, BankMatchScreen,
    MoneyTransferScreen, BranchesScreen, CrudPeopleScreen, ReportsScreen, PosScreen,
    QueryScreen, StockReports, AccountReports, FinalAccounts, BankReports,
    CommissionScreen, CashLedger, OpeningBalances, ShiftScreen, BarcodeScreen
  });
  screenRenderersRef.current = {
    ItemsScreen, PartiesScreen, SupplierAddScreen, CustomerAddScreen, CustomerPaymentScreen, InvoiceScreen, PurchaseOrderScreen, QuotesScreen, VoucherScreen, InventoryScreen, FinanceAccountingScreen, StockScreen, SalesReportsScreen, ExtendedReportsScreen,
    TransferScreen, AccountScreen, ExpensesScreen, ChecksScreen, BankMatchScreen,
    MoneyTransferScreen, BranchesScreen, CrudPeopleScreen, ReportsScreen, PosScreen,
    QueryScreen, StockReports, AccountReports, FinalAccounts, BankReports,
    CommissionScreen, CashLedger, OpeningBalances, ShiftScreen, BarcodeScreen
  };
  const stableScreensRef = useRef<{
    ItemsScreen: () => ReactNode;
    PartiesScreen: () => ReactNode;
    SupplierAddScreen: (props?: { initialFormOpen?: boolean }) => ReactNode;
    CustomerAddScreen: () => ReactNode;
    CustomerPaymentScreen: () => ReactNode;
    InvoiceScreen: (props: { name: string; initialEditorOpen?: boolean; accessToken?: string }) => ReactNode;
    PurchaseOrderScreen: () => ReactNode;
    QuotesScreen: () => ReactNode;
    VoucherScreen: () => ReactNode;
    StockScreen: (props: { mode: "opening" | "set" | "waste" | "count" }) => ReactNode;
    TransferScreen: () => ReactNode;
    AccountScreen: (props: { account: number; name: string }) => ReactNode;
    ExpensesScreen: () => ReactNode;
    ChecksScreen: () => ReactNode;
    BankMatchScreen: () => ReactNode;
    MoneyTransferScreen: () => ReactNode;
    BranchesScreen: () => ReactNode;
    CrudPeopleScreen: (props: { mode: "users" | "sellers" }) => ReactNode;
    ReportsScreen: () => ReactNode;
    SalesReportsScreen: () => ReactNode;
    ExtendedReportsScreen: () => ReactNode;
    QueryScreen: () => ReactNode;
    StockReports: () => ReactNode;
    AccountReports: () => ReactNode;
    FinalAccounts: () => ReactNode;
    BankReports: () => ReactNode;
    CommissionScreen: () => ReactNode;
    CashLedger: () => ReactNode;
    OpeningBalances: () => ReactNode;
    ShiftScreen: () => ReactNode;
    BarcodeScreen: () => ReactNode;
    PosScreen: () => ReactNode;
    InventoryScreen: () => ReactNode;
    FinanceAccountingScreen: () => ReactNode;
  } | null>(null);
  if (!stableScreensRef.current) {
    const renderers = screenRenderersRef;
    stableScreensRef.current = {
      ItemsScreen: () => renderers.current.ItemsScreen(),
      PartiesScreen: () => renderers.current.PartiesScreen(),
      SupplierAddScreen: (props) => renderers.current.SupplierAddScreen(props),
      CustomerAddScreen: () => renderers.current.CustomerAddScreen(),
      CustomerPaymentScreen: () => renderers.current.CustomerPaymentScreen(),
      InvoiceScreen: (props) => renderers.current.InvoiceScreen(props),
      PurchaseOrderScreen: () => renderers.current.PurchaseOrderScreen(),
      QuotesScreen: () => renderers.current.QuotesScreen(),
      VoucherScreen: () => renderers.current.VoucherScreen(),
      StockScreen: (props) => renderers.current.StockScreen(props),
      TransferScreen: () => renderers.current.TransferScreen(),
      AccountScreen: (props) => renderers.current.AccountScreen(props),
      ExpensesScreen: () => renderers.current.ExpensesScreen(),
      ChecksScreen: () => renderers.current.ChecksScreen(),
      BankMatchScreen: () => renderers.current.BankMatchScreen(),
      MoneyTransferScreen: () => renderers.current.MoneyTransferScreen(),
      BranchesScreen: () => renderers.current.BranchesScreen(),
      CrudPeopleScreen: (props) => renderers.current.CrudPeopleScreen(props),
      ReportsScreen: () => renderers.current.ReportsScreen(),
      SalesReportsScreen: () => renderers.current.SalesReportsScreen(),
      ExtendedReportsScreen: () => renderers.current.ExtendedReportsScreen(),
      QueryScreen: () => renderers.current.QueryScreen(),
      StockReports: () => renderers.current.StockReports(),
      AccountReports: () => renderers.current.AccountReports(),
      FinalAccounts: () => renderers.current.FinalAccounts(),
      BankReports: () => renderers.current.BankReports(),
      CommissionScreen: () => renderers.current.CommissionScreen(),
      CashLedger: () => renderers.current.CashLedger(),
      OpeningBalances: () => renderers.current.OpeningBalances(),
      ShiftScreen: () => renderers.current.ShiftScreen(),
      BarcodeScreen: () => renderers.current.BarcodeScreen(),
      PosScreen: () => renderers.current.PosScreen(),
      InventoryScreen: () => renderers.current.InventoryScreen(),
      FinanceAccountingScreen: () => renderers.current.FinanceAccountingScreen()
    };
  }
  const Stable = stableScreensRef.current!;

  function PageContent() {
    if (page === "نظام الكاشير" || page === "نقاط البيع" || page === "الكاشير") return <Stable.PosScreen />;
    if (page === "المخزون") return <Stable.InventoryScreen />;
    if (page === "المالية والمحاسبة") return <Stable.FinanceAccountingScreen />;
    if (page === "عروض الأسعار") return <Stable.QuotesScreen />;
    if (page === "إضافة طلب شراء") return <Stable.PurchaseOrderScreen />;
    if (page === "إضافة فاتورة") return <Stable.InvoiceScreen key={page} name="المبيعات" initialEditorOpen accessToken={authSession?.localUser ? (authSession.remoteStaff ? authSession.token : authSession.deviceOwner ? authSession.deviceToken || "" : "") : authSession?.token || authSession?.deviceToken || ""} />;
    if (page === "المبيعات" || page === "المشتريات" || page === "مرتجع مبيعات" || page === "مرتجع مشتريات") return <Stable.InvoiceScreen name={page} accessToken={authSession?.localUser ? (authSession.remoteStaff ? authSession.token : authSession.deviceOwner ? authSession.deviceToken || "" : "") : authSession?.token || authSession?.deviceToken || ""} />;
    if (page === "السداد") return <Stable.VoucherScreen />;
    if (page === "إضافة عملية دفع عميل") return <Stable.CustomerPaymentScreen />;
    if (page === "المنتجات") return <Stable.ItemsScreen />;
    if (page === "الموردون") return <Stable.SupplierAddScreen />;
    if (page === "إضافة مورد") return <Stable.SupplierAddScreen initialFormOpen />;
    if (page === "العملاء") return <Stable.CustomerAddScreen />;
    if (page === "تحويلات بين الفروع") return <Stable.TransferScreen />;
    if (page === "مخزون أول المدة") return <Stable.StockScreen mode="opening" />;
    if (page === "تسوية سريعة") return <Stable.StockScreen mode="set" />;
    if (page === "التوالف والهالك") return <Stable.StockScreen mode="waste" />;
    if (page === "الجرد") return <Stable.StockScreen mode="count" />;
    if (page === "ملصقات الباركود") return <Stable.BarcodeScreen />;
    if (page === "الخزينة") return <Stable.AccountScreen account={0} name="الخزينة" />;
    if (page === "البنوك") return <Stable.AccountScreen account={1} name="البنك" />;
    if (page === "المحافظ") return <Stable.AccountScreen account={2} name="المحفظة" />;
    if (page === "المصروفات والإيرادات") return <Stable.ExpensesScreen />;
    if (page === "الحسابات" || page === "تقارير الحسابات") return <Stable.AccountReports />;
    if (page === "كشف حساب تفصيلي") return <Stable.CashLedger />;
    if (page === "الرصيد الافتتاحي") return <Stable.OpeningBalances />;
    if (page === "الشيكات") return <Stable.ChecksScreen />;
    if (page === "تقارير البنوك") return <Stable.BankReports />;
    if (page === "المطابقة البنكية") return <Stable.BankMatchScreen />;
    if (page === "التحويلات المالية") return <Stable.MoneyTransferScreen />;
    if (page === "الشركاء") return <PartnerManagementScreen snapshot={snapshot} selectedBranchId={selectedBranchId} username={username} onCommit={onCommit} />;
    if (page === "تذكير العملاء عبر واتساب") return <CustomerDebtWhatsAppScreen snapshot={snapshot} selectedBranchId={selectedBranchId} />;
    if (page === "مركز التقارير") return <Stable.ReportsScreen />;
    if (page === "مركز التنبيهات") return <OperationsCenterScreen mode="alerts" snapshot={snapshot} selectedBranchId={selectedBranchId} />;
    if (page === "سجل العمليات") return <OperationsCenterScreen mode="audit" snapshot={snapshot} selectedBranchId={selectedBranchId} onLoadAudit={onLoadAudit} />;
    if (page === "تقارير المبيعات") return <Stable.SalesReportsScreen />;
    if (page === "نظام إدارة الموارد البشرية (HRMS)") return <HrmsScreen snapshot={snapshot} onCommit={onCommit} userRole={userRole || ""} username={username || ""} authSession={authSession} />;
    if (page === "إدارة العملاء والصفقات" || page === "المشاريع والمهام") return <ManagementWorkspaces page={page} snapshot={snapshot} onCommit={onCommit} username={username || ""} />;
    if (page === "الموافقات") return <ApprovalsScreen snapshot={snapshot} onCommit={onCommit} username={username || ""} />;
    if (page === "المنيو الإلكتروني") return <DigitalCommerceScreen snapshot={snapshot} authSession={authSession} />;
    if (page === "إدارة نشاط الملابس" || page === "نظام إدارة الملابس") return <CommerceOperationsScreen snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} viewMode="management" sourceSystem="clothing-commerce" businessLabel="محل الملابس" />;
    if (page === "نظام الكاشير") return <Stable.PosScreen />;
    if (page === "دليل الأنظمة" || BUSINESS_SYSTEM_PAGES.includes(page)) return <BusinessSystemsScreen page={page} snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} allowedSystemKeys={allowedSystemKeys} textOverrides={textOverrides} />;
    if (page === "التقارير المالية والموارد البشرية") return <Stable.ExtendedReportsScreen />;
    if (page === "مركز الاستعلامات") return <Stable.QueryScreen />;
    if (page === "تقارير المخزون") return <Stable.StockReports />;
    if (page === "الحسابات الختامية") return <Stable.FinalAccounts />;
    if (page === "الفروع") return <Stable.BranchesScreen />;
    if (page === "استيراد وتصدير البيانات") return <DataImportScreen snapshot={snapshot} onCommit={onCommit} />;
    if (page === "ملاحظاتي") {
      const noteOwnerId = (authSession?.deviceOwner
        ? authSession.remoteUsername || authSession.user.username
        : authSession?.user.username) || username || "owner";
      return <NotesScreen snapshot={snapshot} ownerId={String(noteOwnerId).trim().toLowerCase()} onCommit={onCommit} />;
    }
    if (page === "النسخ الاحتياطي") {
      const role = String(userRole || authSession?.user.role || "").trim().toLowerCase();
      if (role !== "admin" && role !== "owner") return <Panel title="النسخ الاحتياطي"><p>النسخ الاحتياطي والاستعادة متاحان لمدير البرنامج أو مالك المؤسسة فقط.</p></Panel>;
      return <LocalBackupScreen session={authSession} />;
    }
    if (page === "المستخدمين") {
      if (authSession?.localUser && !authSession.remoteStaff) {
        return userRole === "admin"
          ? <LocalUsersScreen currentRole={userRole} roles={snapshot.systemSettings.roles.map(role => role.name)} branches={activeBranches.map(branch => ({ id: branch.id, n: branch.n }))} employees={snapshot.hrms.employees.map(employee=>({id:employee.id,code:employee.code,name:employee.name,status:employee.status,branchId:employee.branchId}))} />
          : <Panel title="المستخدمون"><p>إدارة المستخدمين المحليين متاحة لمدير البرنامج فقط.</p></Panel>;
      }
      return <SystemAdminScreen snapshot={snapshot} onCommit={onCommit} authToken={authSession?.token} allowedPages={allowedPages} />;
    }
    if (page === "الإعدادات") return <SystemSettingsScreen snapshot={snapshot} onCommit={onCommit} authSession={authSession} />;
    if (page === "البائعين") return <Stable.CrudPeopleScreen mode="sellers" />;
    if (page === "العمولات") return <CommissionManagementScreen snapshot={snapshot} onCommit={onCommit} selectedBranchId={selectedBranchId} username={username} />;
    if (page === "الورديات") return <Stable.ShiftScreen />;
    return <Panel title={page}><p className="erp-muted">هذه الشاشة غير مفعّلة بعد.</p></Panel>;
  }

  return <PageTextOverridesContext.Provider value={textOverrides}><div className="erp-workspace">
    <div className="erp-page-title">
      <div><span>REE ERP</span><h1>{pageLabel || fallbackPageLabel}</h1></div>
      <small>بيانات محدثة من قاعدة المتجر · {new Date().toLocaleDateString("ar-EG")}</small>
    </div>
    {(() => {
      const financePages = new Set([
        "المالية والمحاسبة", "الخزينة", "البنوك", "المحافظ", "المصروفات والإيرادات",
        "السداد", "إضافة عملية دفع عميل", "الحسابات", "تقارير الحسابات", "كشف حساب تفصيلي",
        "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "التحويلات المالية",
        "الشركاء", "الورديات"
      ]);
      const content = PageContent();
      return financePages.has(page)
        ? <FinanceWorkspaceFrame title={pageLabel || page} activePage={page} onNavigate={onNavigate} allowedPages={allowedPages}>{content}</FinanceWorkspaceFrame>
        : content;
    })()}
    {messageBox()}
  </div></PageTextOverridesContext.Provider>;
}
