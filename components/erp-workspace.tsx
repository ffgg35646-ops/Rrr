"use client";

import SystemAdminScreen from "@/components/system-admin-screen";
import ErpModal from "@/components/erp-modal";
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
import { PartnerManagementScreen } from "@/components/partner-management-screen";
import CustomFieldsEditor from "@/components/custom-fields-editor";
import { getBusinessDomainSourceKey } from "@/lib/business-domain";
import type { CustomFieldDefinition } from "@/lib/custom-fields";
import type { AuthSession } from "@/lib/local-db";
import { getHRMSTabForNavigationPage, HRMS_NAVIGATION_PAGE_TABS } from "@/lib/access-control";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type ButtonHTMLAttributes, Fragment, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { calculateAnnualLeaveBalance } from "@/lib/hrms-annual-leave-balances";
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
const BUSINESS_SYSTEM_PAGES = ["نظام الكاشير", "نظام إدارة العيادات", "نظام إدارة المدرسين", "نظام إدارة السوبر ماركت", "نظام إدارة المزارع", "نظام إدارة المصانع", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة", "نظام إدارة الملاعب", "نظام إدارة المطاعم", "إدارة التجارة والتشغيل", "الحجوزات", "نظام إدارة الشحن"];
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
    const timeout = window.setTimeout(() => setValue(null), 12_000);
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
function categoryAncestors(snapshot: ShopSnapshot, name: string): string[] {
  const result = [name];
  const seen = new Set(result);
  let parent = snapshot.categoryParents?.[name] || "";
  while (parent && !seen.has(parent)) {
    result.unshift(parent);
    seen.add(parent);
    parent = snapshot.categoryParents?.[parent] || "";
  }
  return result;
}
function categoryDisplay(snapshot: ShopSnapshot, name: string): string {
  return categoryAncestors(snapshot, name).join(" / ");
}
function categoryDescendants(snapshot: ShopSnapshot, name: string): string[] {
  const result: string[] = [];
  const queue = [name];
  const seen = new Set(queue);
  while (queue.length) {
    const parent = queue.shift()!;
    categoriesFor(snapshot).forEach((candidate) => {
      if (snapshot.categoryParents?.[candidate] === parent && !seen.has(candidate)) {
        seen.add(candidate);
        result.push(candidate);
        queue.push(candidate);
      }
    });
  }
  return result;
}

function Panel({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  const translatedTitle = usePageText(title || "");
  const translatedHint = usePageText(hint || "");
  return <section className="erp-panel">
    {(title || hint) && <header className="erp-panel-heading">{title && <h2>{translatedTitle}</h2>}{hint && <small>{translatedHint}</small>}</header>}
    {children}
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
  const requireSellerOnSales = salesSettings.requireSellerOnSales === true;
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
    const [productFormOpen, setProductFormOpen] = useState(false);
    const [stockBeforeEdit, setStockBeforeEdit] = useState<ShopItem | null>(null);
    const [stockAdjustment, setStockAdjustment] = useState<Record<string, string>>({});
    const [stockAdjustmentNote, setStockAdjustmentNote] = useState("");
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
    const components = form.components || [];
    const componentCandidates = useMemo(() => snapshot.items.filter((item) => !item.off && item.id !== editing && item.kind !== "service" && item.kind !== "composite" && isItemAvailableInBranch(snapshot, item, branchId)), [snapshot.items, editing, snapshot, branchId]);
    const addComponent = () => set("components", [...components, { itemId: componentCandidates[0]?.id || "", quantity: 1 }]);
    const updateComponent = (index: number, key: string, value: unknown) => set("components", components.map((component, at) => at === index ? { ...component, [key]: value } : component));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!form.n.trim() || !form.code.trim()) {
        feedback("أدخل اسم المنتج والكود.");
        return;
      }
      if (Number(form.cost) < 0 || Number(form.price) < 0 || Number(form.min) < 0 || Number(form.minimumSalePrice || 0) < 0) {
        feedback("الأسعار وحد الطلب لا يمكن أن تكون سالبة.");
        return;
      }
      const item: ShopItem = {
        ...form,
        ...(editing && stockBeforeEdit ? {
          stock: { ...stockBeforeEdit.stock },
          variants: (form.variants || []).map((variant) => {
            const original = stockBeforeEdit.variants?.find((entry) => entry.id === variant.id);
            return original ? { ...variant, stock: { ...original.stock } } : variant;
          })
        } : {}),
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
      const stockLines = editing && stockBeforeEdit && item.kind !== "service"
        ? (item.variants?.length
          ? item.variants.map((variant) => {
              const original = stockBeforeEdit.variants?.find((entry) => entry.id === variant.id);
              const current = Number(original?.stock?.[branchId] || 0);
              const next = stockAdjustment[variant.id] === undefined ? current : Number(stockAdjustment[variant.id]);
              return { itemId: item.id, variantId: variant.id, quantity: next, changed: Math.abs(next - current) > 0.0000001 };
            })
          : (() => {
              const current = Number(stockBeforeEdit.stock?.[branchId] || 0);
              const next = stockAdjustment.__item__ === undefined ? current : Number(stockAdjustment.__item__);
              return [{ itemId: item.id, quantity: next, changed: Math.abs(next - current) > 0.0000001 }];
            })()
        ).filter((line) => line.changed)
        : [];
      if (stockLines.some((line) => !Number.isFinite(line.quantity) || line.quantity < 0)) {
        feedback("أدخل كميات مخزون صحيحة لا تقل عن صفر.", "error");
        return;
      }
      if (!(await run("item.save", { item }))) return;
      if (stockLines.length && !(await run("stock.adjust", { mode: "set", branchId, note: stockAdjustmentNote.trim() || "لم يحدد السبب", lines: stockLines.map((line) => ({ itemId: line.itemId, ...("variantId" in line && line.variantId ? { variantId: line.variantId } : {}), quantity: line.quantity })) }))) return;
      setStockBeforeEdit(null);
      setStockAdjustment({});
      setStockAdjustmentNote("");
      setForm(blank([...snapshot.items.filter((entry) => entry.id !== item.id), item]));
      setEditing(null);
      setProductFormOpen(false);
    };
    const edit = (item: ShopItem) => {
      setEditing(item.id);
      setStockBeforeEdit({ ...item, stock: { ...item.stock }, variants: (item.variants || []).map((variant) => ({ ...variant, stock: { ...variant.stock } })) });
      setStockAdjustment(item.variants?.length
        ? Object.fromEntries(item.variants.map((variant) => [variant.id, String(Number(variant.stock?.[branchId] || 0))]))
        : { __item__: String(Number(item.stock?.[branchId] || 0)) });
      setStockAdjustmentNote("");
      setForm({ ...item, stock: { ...item.stock } });
      setProductFormOpen(true);
    };
    const remove = async (item: ShopItem) => {
      if (!window.confirm("حذف نهائي للمنتج " + item.n + "؟ لن يُسمح بالحذف إذا كان له رصيد أو حركة أو فاتورة محفوظة.")) return;
      if (!(await run("item.delete", { itemId: item.id }))) return;
      if (editing === item.id) { setForm(blank()); setEditing(null); }
    };
    return <>
      {productFormOpen && <ErpModal title={editing ? "تعديل الصنف" : "إضافة صنف"} description="أدخل بيانات الصنف وأسعاره ورصيده الافتتاحي." onClose={() => { setProductFormOpen(false); setForm(blank()); setEditing(null); }} wide>
        <form className="erp-form-grid erp-product-form" onSubmit={save}>
          <div className="erp-product-primary-fields">
            <Field label="اسم المنتج"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
            <Field label="الوصف"><textarea className="erp-product-description" rows={1} value={String(form.description || "")} onChange={(event) => set("description", event.target.value)} /></Field>
            <Field label="قسم المنتج">
              <div className="erp-product-category-control">
                <SelectInput value={String(form.cat || "")} onChange={(event) => set("cat", event.target.value)}>
                  <option value="">بدون قسم</option>
                  {categories.slice().sort((a, b) => categoryDisplay(snapshot, a).localeCompare(categoryDisplay(snapshot, b), "ar")).map((category) => <option key={category} value={category}>{categoryDisplay(snapshot, category)}</option>)}
                </SelectInput>
                <Action kind="secondary" type="button" onClick={() => setShowCategoryCreator((value) => !value)}>＋ إضافة قسم</Action>
              </div>
            </Field>
            <Field label="صورة المنتج"><input className="erp-product-image-input" type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (!file.type.startsWith("image/")) { feedback("اختر ملف صورة صالحًا.", "error"); event.target.value = ""; return; }
              if (file.size > 2 * 1024 * 1024) { feedback("حجم صورة المنتج يجب ألا يتجاوز 2 ميجابايت.", "error"); event.target.value = ""; return; }
              const reader = new FileReader();
              reader.onload = () => set("imageDataUrl", String(reader.result || ""));
              reader.onerror = () => feedback("تعذر قراءة صورة المنتج.", "error");
              reader.readAsDataURL(file);
            }} /></Field>
          </div>
          <Field label="كود المنتج (تلقائي ويمكن تعديله)"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required /></Field>
          <Field label="باركود المصنع (اختياري)"><TextInput value={form.bar} onChange={(e) => set("bar", e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="اتركه فارغًا للتوليد التلقائي" /></Field>
          <Field label="نوع المنتج"><SelectInput value={form.kind || "stock"} onChange={(e) => set("kind", e.target.value)}><option value="stock">منتج مخزني</option><option value="service">خدمة غير مخزنية</option><option value="composite">منتج مجمع</option></SelectInput></Field>
          {!editing && form.kind !== "service" && <Field label="الكمية بالمخزون (الرصيد الافتتاحي)"><TextInput type="number" min="0" step="any" value={Number(form.stock?.[branchId] ?? 0)} onChange={(event) => set("stock", { ...(form.stock || {}), [branchId]: Math.max(0, Number(event.target.value) || 0) })} placeholder="مثال: 100" /><small className="erp-muted">تُسجل الكمية كرصيد افتتاحي للصنف في الفرع المحدد.</small></Field>}
          {editing && form.kind !== "service" && <section className="erp-panel" style={{gridColumn:"1 / -1"}}>
            <div className="erp-page-title"><div><h3>تعديل رصيد المخزون</h3><small>الفرع المحدد: {activeBranches.find((branch) => branch.id === branchId)?.n || "الفرع الحالي"}. أدخل الكمية الفعلية الجديدة؛ سيُسجل الفرق كحركة تسوية مخزنية.</small></div></div>
            {form.variants?.length ? form.variants.filter((variant) => !variant.off).map((variant) => <Field key={variant.id} label={"الكمية الفعلية · " + variant.color + " · " + variant.size}>
              <TextInput type="number" min="0" step="any" value={stockAdjustment[variant.id] ?? String(Number(variant.stock?.[branchId] || 0))} onChange={(event) => setStockAdjustment((old) => ({...old,[variant.id]:event.target.value}))} />
              <small className="erp-muted">الرصيد الحالي: {Number(stockBeforeEdit?.variants?.find((entry) => entry.id === variant.id)?.stock?.[branchId] || 0)}</small>
            </Field>) : <Field label="الكمية الفعلية الجديدة">
              <TextInput type="number" min="0" step="any" value={stockAdjustment.__item__ ?? String(Number(stockBeforeEdit?.stock?.[branchId] || 0))} onChange={(event) => setStockAdjustment((old) => ({...old,__item__:event.target.value}))} />
              <small className="erp-muted">الرصيد الحالي: {Number(stockBeforeEdit?.stock?.[branchId] || 0)}</small>
            </Field>}
            <Field label="سبب تعديل المخزون (اختياري)"><TextInput value={stockAdjustmentNote} onChange={(event) => setStockAdjustmentNote(event.target.value)} placeholder="مثال: جرد فعلي أو تصحيح رصيد" /><small className="erp-muted">إذا تركت السبب فارغًا، سيُسجل: لم يحدد السبب.</small></Field>
          </section>}
          {Array.isArray(snapshot.systemSettings.productLists) && snapshot.systemSettings.productLists.length > 0 && <Field label="قائمة المنتجات المرتبطة"><SelectInput value={String(form.productList || getBranchProductList(snapshot, branchId))} onChange={(event) => set("productList", event.target.value)}><option value="">بدون قائمة محددة</option>{snapshot.systemSettings.productLists.map((list) => <option key={list} value={list}>{list}</option>)}</SelectInput></Field>}

          <Field label="ضريبة المنتج"><SelectInput value={String(form.taxId || "")} onChange={(event) => set("taxId", event.target.value)}><option value="">استخدم الضريبة الافتراضية عند الفاتورة</option>{productTaxRates.map((tax) => <option key={tax.id} value={tax.id}>{tax.name} ({tax.rate}%) {tax.included ? "شاملة" : "غير شاملة"}</option>)}</SelectInput></Field>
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
      </ErpModal>}
      {showCategoryCreator && <ErpModal title="إضافة قسم" description="أنشئ قسمًا رئيسيًا أو اربطه بأي مستوى من مستويات الأقسام." onClose={() => { setShowCategoryCreator(false); setNewCategoryName(""); setNewCategoryParent(""); }}>
        <div className="erp-form-grid">
          <Field label="القسم الأب"><SelectInput value={newCategoryParent} onChange={(event) => setNewCategoryParent(event.target.value)}><option value="">بدون قسم أب (رئيسي)</option>{categories.slice().sort((a, b) => categoryDisplay(snapshot, a).localeCompare(categoryDisplay(snapshot, b), "ar")).map((category) => <option key={category} value={category}>{categoryDisplay(snapshot, category)}</option>)}</SelectInput></Field>
          <Field label="اسم القسم الجديد"><TextInput value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="مثال: جينز أو أحذية رياضية" /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => { setShowCategoryCreator(false); setNewCategoryName(""); setNewCategoryParent(""); }}>إلغاء</Action><Action type="button" onClick={() => void addCategory()}>حفظ القسم</Action></div>
        </div>
      </ErpModal>}
      <Panel title="قائمة المنتجات" hint={visible.length + " منتج"}>
        <div className="erp-toolbar"><div className="erp-form-actions"><Action type="button" onClick={() => { setForm(blank()); setEditing(null); setShowCategoryCreator(false); setProductFormOpen(true); }}>＋ إضافة صنف</Action></div><Field label="الفرع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اكتب كلمة البحث..." /></Field></div>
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
      {supplierFormOpen && <ErpModal title="إضافة مورد" description="إدخال بيانات المورد وحفظها محليًا." onClose={reset} wide>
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
      </ErpModal>}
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
    {customerFormOpen && <ErpModal title="إضافة عميل" description="إدخال بيانات العميل وحفظها محليًا." onClose={reset} wide>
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
    </ErpModal>}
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

  function CustomersScreen({ initialMode = "list" }: { initialMode?: "list" | "add" }) {
    type CustomerDraft = {
      kind: "فردي" | "تجاري"; code: string; name: string; nationalId: string;
      taxNumber: string; commercialRegister: string; opening: string; creditLimit: string;
      notes: string; contactName: string; phone: string; mobile: string; email: string;
      address1: string; address2: string; district: string; city: string;
      postalCode: string; province: string; country: string; responsibleUserId: string; branchId: string;
    };
    const customers = snapshot.parties.filter((party) => party.c === 1);
    const nextCode = () => {
      const used = new Set(customers.map((party) => String(party.code || "").trim()).filter(Boolean));
      const sequences = Array.from(used).map((code) => Number(code.match(/(\d+)$/)?.[1] || 0)).filter(Number.isFinite);
      let number = Math.max(customers.length, ...sequences, 0) + 1;
      let code = "1-" + String(number).padStart(6, "0");
      while (used.has(code)) { number += 1; code = "1-" + String(number).padStart(6, "0"); }
      return code;
    };
    const blankDraft = (): CustomerDraft => ({
      kind: "فردي", code: nextCode(), name: "", nationalId: "", taxNumber: "", commercialRegister: "",
      opening: "0", creditLimit: "", notes: "", contactName: "", phone: "", mobile: "", email: "",
      address1: "", address2: "", district: "", city: "", postalCode: "", province: "", country: "",
      responsibleUserId: "", branchId: activeBranches[0]?.id || ""
    });
    const [search, setSearch] = useState("");
    const [filterType, setFilterType] = useState("");
    const [filterStatus, setFilterStatus] = useState("active");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [pageNumber, setPageNumber] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [menuId, setMenuId] = useState("");
    const [selectedRowId, setSelectedRowId] = useState("");
    const [modalMode, setModalMode] = useState<"list" | "add" | "view">(initialMode === "add" ? "add" : "list");
    const [selectedId, setSelectedId] = useState("");
    const [activeTab, setActiveTab] = useState<"summary" | "invoices" | "payments">("summary");
    const [draft, setDraft] = useState<CustomerDraft>(blankDraft);
    const [codeEditable, setCodeEditable] = useState(false);
    const [showPhone, setShowPhone] = useState(true);
    const [showEmail, setShowEmail] = useState(true);
    const [showAddress, setShowAddress] = useState(true);
    const [contacts, setContacts] = useState<Array<{ name: string; phone: string; email: string }>>([]);
    const [keptAttachments, setKeptAttachments] = useState<Array<{ name: string; type: string; size: number; dataUrl: string }>>([]);
    const [newFiles, setNewFiles] = useState<File[]>([]);
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [statementOpen, setStatementOpen] = useState(false);
    const selectedClient = customers.find((party) => party.id === selectedId) || null;
    const customFields = customPartyFields.filter((field) => field.entity === "العملاء");
    const updateDraft = (key: keyof CustomerDraft, value: string) =>
      setDraft((current) => ({ ...current, [key]: value }));
    const resetDraft = () => {
      setDraft(blankDraft()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setContacts([]); setKeptAttachments([]); setNewFiles([]); setCustomValues({});
    };
    const openAdd = () => {
      setSelectedId(""); setModalMode("add"); setActiveTab("summary");
      resetDraft();
    };
    const openCustomer = (party: typeof customers[number]) => {
      setSelectedId(party.id); setModalMode("view"); setActiveTab("summary");
      setDraft({
        kind: party.kind || "فردي", code: party.code || "", name: party.n, nationalId: party.nationalId || "",
        taxNumber: party.taxNumber || "", commercialRegister: party.commercialRegister || "",
        opening: String(party.bal || 0), creditLimit: party.creditLimit === undefined ? "" : String(party.creditLimit),
        notes: party.notes || "", contactName: party.contactName || "", phone: party.phone || "",
        mobile: party.mobile || "", email: party.email || "", address1: party.address1 || "", address2: party.address2 || "",
        district: party.district || "", city: party.city || "", postalCode: party.postalCode || "",
        province: party.province || "", country: party.country || "", responsibleUserId: party.responsibleUserId || "",
        branchId: party.branchId || activeBranches[0]?.id || ""
      });
      setShowPhone(true); setShowEmail(true); setShowAddress(true);
      setContacts((party.contacts || []).map((contact) => ({ name: contact.name || "", phone: contact.phone || "", email: contact.email || "" })));
      setKeptAttachments((party.attachments || []).slice()); setNewFiles([]);
      setCustomValues({ ...(party.customData || {}) }); setCodeEditable(false);
    };
    const filtered = customers.filter((party) => {
      const query = search.trim().toLocaleLowerCase();
      const searchable = [party.n, party.code || "", party.phone || "", party.mobile || "", party.email || ""].join(" ").toLocaleLowerCase();
      const matchesSearch = !query || searchable.includes(query);
      const matchesKind = !filterType || party.kind === filterType;
      const matchesStatus = filterStatus === "all" || (filterStatus === "archived" ? Boolean(party.off) : !party.off);
      return matchesSearch && matchesKind && matchesStatus;
    });
    const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(pageNumber, pageCount);
    const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
    const customerDocs = selectedClient
      ? snapshot.docs.filter((doc) => doc.partyId === selectedClient.id && (String(doc.name || "").includes("المبيعات") || String(doc.originalName || "").includes("المبيعات")))
        .slice().sort((left, right) => String(right.date).localeCompare(String(left.date)) || String(right.createdAt).localeCompare(String(left.createdAt)))
      : [];
    const customerVouchers = selectedClient
      ? snapshot.vouchers.filter((voucher) => voucher.partyId === selectedClient.id && !voucher.off)
        .slice().sort((left, right) => String(right.date).localeCompare(String(left.date)))
      : [];
    const customerMovements = selectedClient
      ? snapshot.partyLog.filter((movement) => movement.partyId === selectedClient.id)
        .slice().sort((left, right) => String(right.date).localeCompare(String(left.date)) || String(right.id).localeCompare(String(left.id)))
      : [];
    const readAttachment = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذرت قراءة المرفق " + file.name));
      reader.readAsDataURL(file);
    });
    const closeModal = () => { setModalMode("list"); setActiveTab("summary"); };
    const saveCustomer = async (event: FormEvent) => {
      event.preventDefault();
      if (!draft.name.trim()) return feedback("اسم العميل مطلوب.", "error");
      if (!draft.code.trim()) return feedback("كود العميل مطلوب.", "error");
      const duplicateCode = customers.some((party) => party.id !== selectedId && String(party.code || "").trim().toLocaleLowerCase() === draft.code.trim().toLocaleLowerCase());
      if (duplicateCode) return feedback("كود العميل مستخدم بالفعل.", "error");
      if (draft.creditLimit.trim() && (!Number.isFinite(Number(draft.creditLimit)) || Number(draft.creditLimit) < 0)) {
        return feedback("حد الائتمان يجب أن يكون رقمًا غير سالب.", "error");
      }
      if (newFiles.some((file) => file.size > 2 * 1024 * 1024) ||
        keptAttachments.reduce((total, file) => total + Number(file.size || 0), 0) + newFiles.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      }
      setSaving(true);
      try {
        const addedAttachments = await Promise.all(newFiles.map(readAttachment));
        const party = {
          id: selectedId || makeId(), n: draft.name.trim(), c: 1 as const,
          code: draft.code.trim(), kind: draft.kind, phone: draft.phone.trim() || draft.mobile.trim(),
          mobile: draft.mobile.trim(), bal: modalMode === "add" || allowEditCustomerAccount ? Number(draft.opening) || 0 : undefined,
          creditLimit: draft.creditLimit.trim() ? Number(draft.creditLimit) : undefined,
          branchId: draft.branchId || activeBranches[0]?.id || "",
          nationalId: draft.kind === "فردي" ? draft.nationalId.trim() : "",
          taxNumber: draft.kind === "تجاري" ? draft.taxNumber.trim() : "",
          commercialRegister: draft.kind === "تجاري" ? draft.commercialRegister.trim() : "",
          contactName: draft.contactName.trim(), email: showEmail ? draft.email.trim() : "",
          address1: showAddress ? draft.address1.trim() : "", address2: showAddress ? draft.address2.trim() : "",
          district: showAddress ? draft.district.trim() : "", city: showAddress ? draft.city.trim() : "",
          postalCode: showAddress ? draft.postalCode.trim() : "", province: showAddress ? draft.province.trim() : "",
          country: showAddress ? draft.country : "", notes: draft.notes.trim(),
          responsibleUserId: enableResponsibleEmployee ? draft.responsibleUserId : undefined,
          contacts: contacts.filter((contact) => contact.name.trim() || contact.phone.trim() || contact.email.trim()),
          attachments: [...keptAttachments, ...addedAttachments],
          customData: customValues
        };
        if (!(await run("party.save", { party }))) return;
        feedback(modalMode === "add" ? "تم حفظ العميل وإضافته إلى قائمة العملاء." : "تم حفظ تعديلات العميل.");
        closeModal();
      } catch (error) {
        feedback(getUserFacingError(error, "تعذر حفظ بيانات العميل ومرفقاته."), "error");
      } finally {
        setSaving(false);
      }
    };
    const toggleArchive = async (party: typeof customers[number]) => {
      setMenuId("");
      await run("party.toggle", { partyId: party.id, off: !party.off });
    };
    const deleteCustomer = async (party: typeof customers[number]) => {
      setMenuId("");
      if (!window.confirm("حذف العميل " + party.n + " نهائيًا؟ سيتم رفض الحذف تلقائيًا إذا كانت له فواتير أو سندات أو حركات مرتبطة.")) return;
      await run("party.delete", { partyId: party.id });
    };
    const printStatement = () => { void printDocument(); };
    const downloadStatement = () => { void saveDocumentPdf(); };
    const statusForInvoice = (doc: typeof customerDocs[number]) => {
      if (doc.status === "cancelled") return "ملغاة";
      if (String(doc.name).includes("مرتجع")) return "مرتجع";
      if (doc.pay === -1) {
        const remaining = Math.max(0, Number(doc.total || 0) - Number(doc.paidAmount || 0));
        return remaining <= 0.009 ? "مدفوعة" : Number(doc.paidAmount || 0) > 0 ? "مدفوعة جزئيًا" : "آجلة";
      }
      return "مدفوعة";
    };
    return <section className="client-screen" dir="rtl">
      <div className="client-page">
        <div className="client-toolbar">
          <div className="client-toolbar-group">
            <button type="button" className="client-btn client-btn-primary" onClick={openAdd}><b>＋</b> إضافة</button>
            <button type="button" className="client-btn client-btn-light" onClick={() => setFiltersOpen((value) => !value)}>⌕ البحث والتصفية</button>
          </div>
          <div className="client-toolbar-group">
            <span className="client-breadcrumb"><span>⌂</span><i>‹</i><b>العملاء</b></span>
          </div>
        </div>
        <div className={"client-filter-panel" + (filtersOpen ? " is-open" : "")}>
          <label className="client-field"><span>اسم العميل أو الكود أو الهاتف</span><input className="client-control" value={search} onChange={(event) => { setSearch(event.target.value); setPageNumber(1); }} placeholder="ابحث في العملاء المسجلين..." /></label>
          <label className="client-field"><span>النوع</span><select className="client-control" value={filterType} onChange={(event) => { setFilterType(event.target.value); setPageNumber(1); }}><option value="">الكل</option><option value="فردي">فردي</option><option value="تجاري">تجاري</option></select></label>
          <label className="client-field"><span>الحالة</span><select className="client-control" value={filterStatus} onChange={(event) => { setFilterStatus(event.target.value); setPageNumber(1); }}><option value="active">النشطون</option><option value="archived">المؤرشفون</option><option value="all">الكل</option></select></label>
          <button type="button" className="client-btn client-btn-light" onClick={() => { setSearch(""); setFilterType(""); setFilterStatus("active"); setPageNumber(1); }}>إعادة ضبط</button>
        </div>
        <div className="client-table-wrap">
          <table className="client-table">
            <thead><tr><th className="client-actions-col">الإجراءات</th><th>الرصيد</th><th>الاسم</th></tr></thead>
            <tbody>
              {visible.map((party) => <tr key={party.id} className={selectedRowId === party.id ? "is-selected" : ""} onClick={() => setSelectedRowId(party.id)}>
                <td>
                  <div className="client-row-actions">
                    <button type="button" className="client-dots" aria-label="إجراءات العميل" onClick={(event) => { event.stopPropagation(); setMenuId((current) => current === party.id ? "" : party.id); }}>⋮</button>
                    {menuId === party.id && <div className="client-action-menu">
                      <button type="button" onClick={(event) => { event.stopPropagation(); setMenuId(""); openCustomer(party); }}>عرض وتعديل</button>
                      <button type="button" onClick={(event) => { event.stopPropagation(); setSelectedRowId(party.id); setMenuId(""); feedback("تم تحديد العميل " + party.n + "."); }}>تحديد</button>
                      <button type="button" onClick={(event) => { event.stopPropagation(); void toggleArchive(party); }}>{party.off ? "إلغاء الأرشفة" : "أرشفة"}</button>
                      <button type="button" className="is-danger" onClick={(event) => { event.stopPropagation(); void deleteCustomer(party); }}>حذف نهائي</button>
                    </div>}
                  </div>
                </td>
                <td><span className="client-balance">{formatMoney(party.bal)}</span></td>
                <td><strong className="client-name">{party.n}</strong><small className="client-code">{party.code ? party.code : "بدون كود"} · {party.kind || "نوع غير محدد"}</small></td>
              </tr>)}
              {!visible.length && <tr><td colSpan={3} className="client-empty">{customers.length ? "لا توجد نتائج مطابقة لعوامل البحث والتصفية." : "لا توجد بيانات عملاء مسجلة في قاعدة النظام حتى الآن."}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="client-pagination">
          <button type="button" className="client-page-button" disabled={safePage <= 1} onClick={() => setPageNumber((value) => Math.max(1, value - 1))}>‹</button>
          <span className="client-page-current">{safePage}</span>
          <button type="button" className="client-page-button" disabled={safePage >= pageCount} onClick={() => setPageNumber((value) => Math.min(pageCount, value + 1))}>›</button>
          <span>الصفحة</span>
          <input aria-label="رقم الصفحة" type="number" min={1} max={pageCount} value={safePage} onChange={(event) => setPageNumber(Math.min(pageCount, Math.max(1, Number(event.target.value) || 1)))} />
          <span>من {pageCount}</span>
          <select aria-label="عدد السجلات في الصفحة" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPageNumber(1); }}><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option></select>
          <small>الإجمالي {filtered.length} عميل</small>
        </div>
      </div>
      {modalMode !== "list" && <div className="client-modal-backdrop" onClick={closeModal}>
        <div className="client-modal" onClick={(event) => event.stopPropagation()}>
          <header className="client-modal-header"><h2>{modalMode === "add" ? "إضافة عميل" : "بيانات العميل"}</h2><button type="button" onClick={closeModal} aria-label="إغلاق">×</button></header>
          <div className="client-modal-body">
            {modalMode !== "add" && <div className="client-view-tabs">
              <button type="button" className={activeTab === "summary" ? "active" : ""} onClick={() => setActiveTab("summary")}>الملخص</button>
              <button type="button" className={activeTab === "invoices" ? "active" : ""} onClick={() => setActiveTab("invoices")}>الفواتير ({customerDocs.length})</button>
              <button type="button" className={activeTab === "payments" ? "active" : ""} onClick={() => setActiveTab("payments")}>المدفوعات ({customerVouchers.length})</button>
            </div>}
            {activeTab === "summary" && <>
              {modalMode !== "add" && selectedClient && <div className="client-summary-cards">
                <article><span>الرصيد الحالي</span><strong>{formatMoney(selectedClient.bal)}</strong></article>
                <article><span>كشف حساب العميل</span><button type="button" onClick={() => setStatementOpen(true)}>{selectedClient.n} · {selectedClient.code || "بدون كود"} <b>⧉</b></button></article>
              </div>}
              <form className="client-form" onSubmit={(event) => void saveCustomer(event)}>
                <div className="client-form-columns">
                  <div className="client-form-column">
                    <div className="client-form-two">
                      <label className="client-field"><span>النوع</span><div className="client-radio-row">
                        <label><input type="radio" name="client-kind" checked={draft.kind === "فردي"} onChange={() => updateDraft("kind", "فردي")} /> فردي</label>
                        <label><input type="radio" name="client-kind" checked={draft.kind === "تجاري"} onChange={() => updateDraft("kind", "تجاري")} /> تجاري</label>
                      </div></label>
                      <label className="client-field"><span>الكود</span><span className="client-code-field"><input className="client-control" value={draft.code} readOnly={!codeEditable && modalMode === "add"} onChange={(event) => updateDraft("code", event.target.value)} dir="ltr" /><button type="button" onClick={() => setCodeEditable(true)}>✎</button></span></label>
                    </div>
                    <label className="client-field"><span>الاسم <b>*</b></span><input className="client-control" value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} required /></label>
                    {draft.kind === "فردي" ? <label className="client-field"><span>الهوية الوطنية</span><input className="client-control" value={draft.nationalId} onChange={(event) => updateDraft("nationalId", event.target.value)} /></label> : <div className="client-form-two">
                      <label className="client-field"><span>الرقم الضريبي</span><input className="client-control" value={draft.taxNumber} onChange={(event) => updateDraft("taxNumber", event.target.value)} /></label>
                      <label className="client-field"><span>السجل التجاري</span><input className="client-control" value={draft.commercialRegister} onChange={(event) => updateDraft("commercialRegister", event.target.value)} /></label>
                    </div>}
                    <label className="client-field"><span>الرصيد الافتتاحي</span><input className="client-control" type="number" step="0.01" value={draft.opening} disabled={modalMode !== "add" && !allowEditCustomerAccount} onChange={(event) => updateDraft("opening", event.target.value)} /></label>
                    <label className="client-field"><span>حد الائتمان (اختياري)</span><input className="client-control" type="number" min="0" step="0.01" value={draft.creditLimit} onChange={(event) => updateDraft("creditLimit", event.target.value)} placeholder="اتركه فارغًا بلا حد" /></label>
                    <label className="client-field"><span>الفرع</span><select className="client-control" value={draft.branchId} onChange={(event) => updateDraft("branchId", event.target.value)}><option value="">اختر الفرع</option>{snapshot.branches.filter((branch) => !branch.off || branch.id === draft.branchId).map((branch) => <option key={branch.id} value={branch.id}>{branch.n}{branch.off ? " · موقوف" : ""}</option>)}</select></label>
                    {enableResponsibleEmployee && <label className="client-field"><span>الموظف المسؤول</span><select className="client-control" value={draft.responsibleUserId} onChange={(event) => updateDraft("responsibleUserId", event.target.value)}><option value="">بدون موظف مسؤول</option>{snapshot.users.filter((user) => !user.off).map((user) => <option key={user.id} value={user.id}>{user.n}</option>)}</select></label>}
                    <label className="client-field"><span>ملاحظات</span><textarea className="client-control client-textarea" value={draft.notes} onChange={(event) => updateDraft("notes", event.target.value)} /></label>
                    {customFields.map((field) => <label className="client-field" key={field.id}><span>{field.name}{field.required ? " *" : ""}</span><input className="client-control" type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(event) => setCustomValues((old) => ({ ...old, [field.id]: event.target.value }))} required={field.required} /></label>)}
                    <div className="client-field"><span>المرفقات</span><label className="client-dropzone">اضغط لرفع الملفات أو اسحبها هنا<input type="file" multiple onChange={(event) => { setNewFiles((current) => [...current, ...Array.from(event.target.files || [])]); event.currentTarget.value = ""; }} /></label>
                      {(keptAttachments.length > 0 || newFiles.length > 0) && <div className="client-attachments">
                        {keptAttachments.map((file, index) => <div key={"saved-" + index}><a href={file.dataUrl} download={file.name}>{file.name}</a><button type="button" onClick={() => setKeptAttachments((rows) => rows.filter((_, i) => i !== index))}>حذف</button></div>)}
                        {newFiles.map((file, index) => <div key={"new-" + index}><span>{file.name}</span><button type="button" onClick={() => setNewFiles((rows) => rows.filter((_, i) => i !== index))}>حذف</button></div>)}
                      </div>}
                    </div>
                  </div>
                  <div className="client-form-column">
                    <h3>بيانات الاتصال</h3>
                    {draft.kind === "تجاري" && <label className="client-field"><span>اسم جهة الاتصال</span><input className="client-control" value={draft.contactName} onChange={(event) => updateDraft("contactName", event.target.value)} /></label>}
                    <div className="client-contact-toggles">
                      <label><input type="checkbox" checked={showPhone} onChange={(event) => setShowPhone(event.target.checked)} /> الهاتف</label>
                      <label><input type="checkbox" checked={showEmail} onChange={(event) => setShowEmail(event.target.checked)} /> بريد إلكتروني</label>
                      <label><input type="checkbox" checked={showAddress} onChange={(event) => setShowAddress(event.target.checked)} /> عنوان</label>
                    </div>
                    {showPhone && <div className="client-form-two">
                      <label className="client-field"><span>الهاتف</span><input className="client-control" type="tel" value={draft.phone} onChange={(event) => updateDraft("phone", event.target.value)} /></label>
                      <label className="client-field"><span>الجوال</span><input className="client-control" type="tel" value={draft.mobile} onChange={(event) => updateDraft("mobile", event.target.value)} /></label>
                    </div>}
                    {showEmail && <label className="client-field"><span>بريد إلكتروني</span><input className="client-control" type="email" value={draft.email} onChange={(event) => updateDraft("email", event.target.value)} /></label>}
                    {showAddress && <>
                      <label className="client-field"><span>العنوان الأول</span><input className="client-control" value={draft.address1} onChange={(event) => updateDraft("address1", event.target.value)} /></label>
                      <label className="client-field"><span>العنوان الثاني</span><input className="client-control" value={draft.address2} onChange={(event) => updateDraft("address2", event.target.value)} /></label>
                      <div className="client-form-two">
                        <label className="client-field"><span>حي</span><input className="client-control" value={draft.district} onChange={(event) => updateDraft("district", event.target.value)} /></label>
                        <label className="client-field"><span>مدينة</span><input className="client-control" value={draft.city} onChange={(event) => updateDraft("city", event.target.value)} /></label>
                        <label className="client-field"><span>رمز بريدي</span><input className="client-control" value={draft.postalCode} onChange={(event) => updateDraft("postalCode", event.target.value)} /></label>
                        <label className="client-field"><span>محافظة</span><input className="client-control" value={draft.province} onChange={(event) => updateDraft("province", event.target.value)} /></label>
                        <label className="client-field"><span>دولة</span><select className="client-control" value={draft.country} onChange={(event) => updateDraft("country", event.target.value)}><option value="">اختر</option>{["مصر","السعودية","الإمارات","الكويت","الأردن"].map((country) => <option key={country}>{country}</option>)}</select></label>
                      </div>
                    </>}
                  </div>
                </div>
                <section className="client-extra-contacts">
                  <div><strong>جهات اتصال إضافية</strong><button type="button" className="client-btn client-btn-primary" onClick={() => setContacts((rows) => [...rows, { name: "", phone: "", email: "" }])}>＋ إضافة جهة اتصال جديدة</button></div>
                  {contacts.map((contact, index) => <div className="client-extra-contact" key={index}>
                    <input className="client-control" placeholder="الاسم" value={contact.name} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
                    <input className="client-control" placeholder="الهاتف" value={contact.phone} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, phone: event.target.value } : row))} />
                    <input className="client-control" placeholder="البريد الإلكتروني" type="email" value={contact.email} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, email: event.target.value } : row))} />
                    <button type="button" className="client-btn client-btn-danger-light" onClick={() => setContacts((rows) => rows.filter((_, i) => i !== index))}>حذف</button>
                  </div>)}
                </section>
                <div className="client-modal-footer">
                  <button type="submit" className="client-btn client-btn-success" disabled={saving}>{saving ? "جارٍ الحفظ..." : modalMode === "add" ? "حفظ العميل" : "حفظ التعديلات"}</button>
                  <button type="button" className="client-btn client-btn-light" onClick={closeModal}>إلغاء</button>
                </div>
              </form>
            </>}
            {activeTab === "invoices" && <div className="client-detail-table-wrap"><table className="client-detail-table"><thead><tr><th>رقم المستند</th><th>النوع</th><th>التاريخ</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th></tr></thead><tbody>
              {customerDocs.map((doc) => {
                const paid = doc.pay === -1 ? Number(doc.paidAmount || 0) : Number(doc.total || 0);
                const remaining = doc.pay === -1 && !String(doc.name).includes("مرتجع") ? Math.max(0, Number(doc.total || 0) - paid) : 0;
                return <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{doc.name}</td><td>{dateText(doc.date)}</td><td>{formatMoney(doc.total)}</td><td>{formatMoney(paid)}</td><td>{formatMoney(remaining)}</td><td>{statusForInvoice(doc)}</td></tr>;
              })}
              {!customerDocs.length && <tr><td colSpan={7} className="client-empty">لا توجد فواتير مرتبطة بهذا العميل في السجل.</td></tr>}
            </tbody></table></div>}
            {activeTab === "payments" && <div className="client-payment-sections">
              <div className="client-detail-table-wrap"><table className="client-detail-table"><thead><tr><th>التاريخ</th><th>نوع السند</th><th>الحساب</th><th>المبلغ</th><th>ملاحظات</th></tr></thead><tbody>
                {customerVouchers.map((voucher) => {
                  const amount = voucher.parts.reduce((total, part) => total + Number(part || 0), 0);
                  const accounts = voucher.parts.map((part, index) => Number(part) > 0 ? ACCOUNTS[index] + ": " + formatMoney(part) : "").filter(Boolean).join(" · ");
                  return <tr key={voucher.id}><td>{dateText(voucher.date)}</td><td>{voucher.type}</td><td>{accounts || "—"}</td><td>{formatMoney(amount)}</td><td>{voucher.note || "—"}</td></tr>;
                })}
                {!customerVouchers.length && <tr><td colSpan={5} className="client-empty">لا توجد سندات قبض أو رد مسجلة لهذا العميل.</td></tr>}
              </tbody></table></div>
              <h3 className="client-payment-heading">المدفوعات المسجلة مباشرة على الفواتير</h3>
              <div className="client-detail-table-wrap"><table className="client-detail-table"><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>طريقة التحصيل</th><th>المبلغ المحصل</th></tr></thead><tbody>
                {customerDocs.filter((doc) => doc.status !== "cancelled" && (Array.isArray(doc.paymentParts) ? doc.paymentParts.some((part) => Number(part.amount) > 0) : doc.pay !== -1 && doc.pay !== null)).map((doc) => {
                  const parts = Array.isArray(doc.paymentParts) ? doc.paymentParts : [{ account: Number(doc.pay), amount: Number(doc.paidAmount ?? doc.total) }];
                  const paid = parts.reduce((total, part) => total + Math.max(0, Number(part.amount) || 0), 0);
                  const method = parts.map((part) => ACCOUNTS[Number(part.account)] + ": " + formatMoney(part.amount)).join(" · ");
                  return <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{dateText(doc.date)}</td><td>{method}</td><td>{formatMoney(paid)}</td></tr>;
                })}
                {!customerDocs.some((doc) => doc.status !== "cancelled" && (Array.isArray(doc.paymentParts) ? doc.paymentParts.some((part) => Number(part.amount) > 0) : doc.pay !== -1 && doc.pay !== null)) && <tr><td colSpan={4} className="client-empty">لا توجد مدفوعات مباشرة على فواتير هذا العميل.</td></tr>}
              </tbody></table></div>
            </div>}
          </div>
        </div>
      </div>}
      {statementOpen && selectedClient && <div className="client-modal-backdrop client-statement-backdrop" onClick={() => setStatementOpen(false)}>
        <div className="client-modal client-statement-modal" onClick={(event) => event.stopPropagation()}>
          <header className="client-modal-header"><h2>كشف حساب العميل · {selectedClient.n}</h2><button type="button" onClick={() => setStatementOpen(false)} aria-label="إغلاق">×</button></header>
          <div className="client-modal-body">
            <div className="client-statement-actions">
              <button type="button" className="client-btn client-btn-light" onClick={printStatement}>طباعة</button>
              <button type="button" className="client-btn client-btn-primary" onClick={downloadStatement}>حفظ PDF</button>
            </div>
            <div className="client-print-sheet">
              <header><div><h1>{snapshot.name || "النظام"}</h1><p>كشف حساب عميل</p></div><div><b>{selectedClient.n}</b><p>الكود: {selectedClient.code || "—"}</p><p>تاريخ الطباعة: {new Date().toLocaleDateString("ar-EG")}</p></div></header>
              <div className="client-statement-meta"><span>الرصيد الحالي: <b>{formatMoney(selectedClient.bal)}</b></span><span>عدد الحركات المسجلة: <b>{customerMovements.length}</b></span></div>
              <table><thead><tr><th>التاريخ</th><th>البيان</th><th>قيمة الحركة</th><th>الرصيد بعد الحركة</th></tr></thead><tbody>
                {customerMovements.slice().reverse().map((movement) => <tr key={movement.id}><td>{dateText(movement.date)}</td><td>{movement.type}</td><td>{formatMoney(movement.amount)}</td><td>{formatMoney(movement.after)}</td></tr>)}
                {!customerMovements.length && <tr><td colSpan={4}>لا توجد حركات حساب مسجلة لهذا العميل.</td></tr>}
              </tbody></table>
              <p className="client-statement-ending">الرصيد الحالي المسجل بالنظام: <b>{formatMoney(selectedClient.bal)}</b></p>
            </div>
          </div>
        </div>
      </div>}
    </section>;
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
      requireSellerOnSales={isSaleInvoice && requireSellerOnSales}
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
    const currentUserId = snapshot.users.find(user => String(user.user || "").trim().toLocaleLowerCase() === String(username || "").trim().toLocaleLowerCase())?.id || "";
    const currentSellerId = activeSellers.find(person => {
      if (person.branchId && person.branchId !== branchId) return false;
      const seller = snapshot.sellers.find(entry => entry.id === person.id);
      if (seller) return String(seller.user || "").trim().toLocaleLowerCase() === String(username || "").trim().toLocaleLowerCase();
      return (snapshot.hrms?.employees || []).some(employee => employee.id === person.id && employee.userId === currentUserId);
    })?.id || "";
    const blank = (): Cart => ({ id: makeId(), partyId: activeParties.find((x) => x.c === 1 && isPartyAvailableInBranch(snapshot, x, branchId))?.id || "", lines: [], discount: 0, payments: [], sellerId: currentSellerId });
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
      if (requireSellerOnSales && !cart.sellerId) return feedback("حدد البائع قبل إتمام البيع حسب إعدادات المبيعات.", "error");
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
    const [createOpen, setCreateOpen] = useState(false);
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
          setTreasuryId(selectedMethod.treasuryId || ""); setCreateOpen(false);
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
      <Panel title="سندات القبض والصرف"><div className="erp-form-actions"><Action type="button" onClick={() => { setPartyId(""); setAmount(""); setNote(""); setDate(today()); setCreateOpen(true); }}>＋ إنشاء سند قبض أو صرف</Action></div></Panel>
      {createOpen && <ErpModal title="إنشاء سند قبض أو صرف" description="اختر الطرف وطريقة الدفع والخزينة ثم أدخل المبلغ والبيان." onClose={() => setCreateOpen(false)} wide>
        <form className="erp-form-grid" onSubmit={(event) => void save(event)}>
          <Field label="نوع السند"><SelectInput value={type} onChange={(event) => { setType(event.target.value); setPartyId(""); setTreasuryId(""); }}><option value="قبض من عميل">قبض من عميل</option><option value="رد لعميل">رد مبلغ لعميل</option><option value="صرف لمورد">صرف لمورد</option><option value="قبض من مورد">قبض من مورد</option></SelectInput></Field>
          <Field label={partyKind === 0 ? "المورد" : "العميل"}><SelectInput value={partyId} onChange={(event) => setPartyId(event.target.value)} required><option value="">اختر الحساب</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.n} · الرصيد {formatMoney(party.bal)}</option>)}</SelectInput></Field>
          <Field label="التاريخ"><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
          <Field label="طريقة الدفع"><SelectInput value={selectedMethod?.id || ""} onChange={(event) => { const method = paymentMethodsForUI.find((entry) => entry.id === event.target.value); setMethodId(event.target.value); setTreasuryId(method?.treasuryId || ""); }} required><option value="">اختر طريقة الدفع</option>{paymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</SelectInput></Field>
          <Field label="الخزينة / الحساب البنكي"><SelectInput value={selectedTreasury?.id || ""} onChange={(event) => setTreasuryId(event.target.value)} required><option value="">اختر الخزينة أو البنك</option>{treasuryOptions.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.code}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setCreateOpen(false)}>إلغاء</Action><Action type="submit" disabled={saving}>حفظ السند</Action></div>
        </form>
      </ErpModal>}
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
    const [categoryFormOpen, setCategoryFormOpen] = useState(false);
    const [branchName, setBranchName] = useState("");
    const [branchAddress, setBranchAddress] = useState("");
    const [branchPhone, setBranchPhone] = useState("");
    const [warehouseFormOpen, setWarehouseFormOpen] = useState(false);
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [countValues, setCountValues] = useState<Record<string, string>>({});
    const [movementType, setMovementType] = useState<"استلام" | "صرف">("استلام");
    const [source, setSource] = useState("");
    const [note, setNote] = useState("");
    const [movementLines, setMovementLines] = useState<Array<{ itemId: string; quantity: string }>>([{ itemId: activeItems.find((item) => item.kind !== "service")?.id || "", quantity: "1" }]);
    const [movementFormOpen, setMovementFormOpen] = useState(false);
    const [manualStockType, setManualStockType] = useState<"استلام" | "صرف">("استلام");
    const [manualStockDate, setManualStockDate] = useState(today());
    const [manualStockAccount, setManualStockAccount] = useState("5201");
    const [manualStockNote, setManualStockNote] = useState("");
    const [manualStockLines, setManualStockLines] = useState<Array<{ itemId: string; variantId: string; unitId: string; quantity: string; unitCost: string }>>([{ itemId: activeItems.find((item) => item.kind !== "service")?.id || "", variantId: "", unitId: "base", quantity: "1", unitCost: "" }]);
    const [manualStockFormOpen, setManualStockFormOpen] = useState(false);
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
        setCategoryName(""); setEditingCategory(""); setCategoryParentName(""); setCategoryFormOpen(false);
      }
    };
    const saveBranch = async (event: FormEvent) => {
      event.preventDefault();
      if (!branchName.trim()) return feedback("اسم المستودع مطلوب.", "error");
      if (await run("branch.save", { branch: { id: "", key: makeId(), n: branchName.trim(), address: branchAddress, phone: branchPhone, primary: false } })) {
        setBranchName(""); setBranchAddress(""); setBranchPhone(""); setWarehouseFormOpen(false);
      }
    };
    const submitMovement = async (event: FormEvent) => {
      event.preventDefault();
      const lines = movementLines.filter((line) => line.itemId && line.quantity !== "").map((line) => ({ itemId: line.itemId, quantity: Number(line.quantity) }));
      if (!branchId || !source.trim() || !lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) return feedback("راجع المستودع والبيان وكميات المنتجات.", "error");
      if (movementType === "صرف" && lines.some((line) => Number(activeItems.find((item) => item.id === line.itemId)?.stock[branchId] || 0) < line.quantity)) return feedback("يوجد منتج رصيده أقل من الكمية المطلوبة.", "error");
      if (await run("stock.request", { id: makeId(), branchId, type: movementType, source, note, lines, requestedBy: username || "" })) {
        setSource(""); setNote(""); setMovementLines([{ itemId: trackedItems[0]?.id || "", quantity: "1" }]); setMovementFormOpen(false);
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
        setManualStockFormOpen(false);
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
          <div className="erp-form-actions"><Action type="button" onClick={() => { setEditingCategory(""); setCategoryName(""); setCategoryParentName(""); setCategoryFormOpen(true); }}>＋ إضافة قسم</Action></div>
          {categoryFormOpen && <ErpModal title={editingCategory ? "تعديل القسم" : "إضافة قسم"} onClose={() => setCategoryFormOpen(false)}>
          <form className="erp-form-grid" onSubmit={submitCategory}>
            <Field label="القسم الأب"><SelectInput value={categoryParentName} onChange={(event) => setCategoryParentName(event.target.value)}><option value="">بدون قسم أب (رئيسي)</option>{categories.filter((category) => category !== editingCategory && !categoryDescendants(snapshot, editingCategory).includes(category)).sort((a, b) => categoryDisplay(snapshot, a).localeCompare(categoryDisplay(snapshot, b), "ar")).map((category) => <option key={category} value={category}>{categoryDisplay(snapshot, category)}</option>)}</SelectInput></Field>
            <Field label="اسم القسم"><TextInput value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required /></Field>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setCategoryFormOpen(false)}>إلغاء</Action><Action type="submit">{editingCategory ? "حفظ التعديل" : "حفظ القسم"}</Action></div></form></ErpModal>}
          <DataTable headers={["القسم","المسار الهرمي","عدد المنتجات","الإجراءات"]}>{categories.slice().sort((a, b) => categoryDisplay(snapshot, a).localeCompare(categoryDisplay(snapshot, b), "ar")).map((name) => <tr key={name}><td>{name}</td><td>{categoryDisplay(snapshot, name)}</td><td>{snapshot.items.filter((item) => item.cat === name && !item.off).length}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditingCategory(name); setCategoryName(name); setCategoryParentName(snapshot.categoryParents?.[name] || ""); setCategoryFormOpen(true); }}>تعديل</Action><Action kind="danger" onClick={() => { if (window.confirm("حذف القسم وكل الأقسام التابعة له؟ المنتجات ستبقى محفوظة بدون قسم.")) void run("category.delete", { name }); }}>حذف</Action></td></tr>)}{!categories.length && <Empty />}</DataTable>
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
          <div className="erp-form-actions"><Action type="button" onClick={() => setManualStockFormOpen(true)}>＋ إنشاء سند مخزني يدوي</Action></div>
          {manualStockFormOpen && <ErpModal title="إنشاء سند مخزني يدوي" description="تُرحّل الحركة فور الحفظ إلى رصيد المستودع وقيد اليومية." onClose={() => setManualStockFormOpen(false)} wide>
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
              <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setManualStockLines((rows) => [...rows,{itemId:trackedItems[0]?.id || "",variantId:"",unitId:"base",quantity:"1",unitCost:""}])}>＋ إضافة صنف</Action><Action type="button" kind="secondary" onClick={() => setManualStockFormOpen(false)}>إلغاء</Action><Action type="submit">حفظ السند وترحيله</Action></div>
            </form>
          </ErpModal>}
        </>}
        {tab === "requisitions" && <>
          <div className="erp-form-actions"><Action type="button" onClick={() => setMovementFormOpen(true)}>＋ إنشاء إذن استلام / صرف</Action></div>
          {movementFormOpen && <ErpModal title="إنشاء إذن مخزني" description="أرسل طلب استلام أو صرف للمراجعة وفق صلاحيات المستودع." onClose={() => setMovementFormOpen(false)} wide>
          <form className="erp-form-grid" onSubmit={submitMovement}>
            <Field label="نوع الإذن"><SelectInput value={movementType} onChange={(event) => setMovementType(event.target.value as "استلام" | "صرف")}><option>استلام</option><option>صرف</option></SelectInput></Field>
            <Field label="المستودع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            <Field label="المصدر / المرجع"><TextInput value={source} onChange={(event) => setSource(event.target.value)} required /></Field>
            <Field label="ملاحظات"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
            {movementLines.map((line, index) => <div className="erp-form-grid" key={index}><Field label="المنتج"><SelectInput value={line.itemId} onChange={(event) => setMovementLines((old) => old.map((entry, i) => i === index ? { ...entry, itemId: event.target.value } : entry))}>{trackedItems.map((item) => <option key={item.id} value={item.id}>{item.n} · المتاح {getItemStock(item, branchId)}</option>)}</SelectInput></Field><Field label="الكمية"><TextInput type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => setMovementLines((old) => old.map((entry, i) => i === index ? { ...entry, quantity: event.target.value } : entry))} required /></Field><Action kind="danger" type="button" onClick={() => setMovementLines((old) => old.filter((_, i) => i !== index))}>حذف البند</Action></div>)}
            <div className="erp-form-actions"><Action kind="secondary" type="button" onClick={() => setMovementLines((old) => [...old, { itemId: trackedItems[0]?.id || "", quantity: "1" }])}>＋ إضافة منتج</Action><Action type="button" kind="secondary" onClick={() => setMovementFormOpen(false)}>إلغاء</Action><Action type="submit">إرسال الإذن للمراجعة</Action></div>
          </form>
          </ErpModal>}
          <DataTable headers={["التاريخ","النوع","المصدر","المستودع","الحالة","الإجراءات"]}>{snapshot.stockRequests.map((request) => <tr key={request.id}><td>{dateText(request.date)}</td><td>{request.type}</td><td>{request.source}</td><td>{snapshot.branches.find((branch) => branch.id === request.branchId)?.n || "—"}</td><td>{request.status}{request.transferId && <div className="erp-muted">موافقة مرتبطة بمستند التحويل {snapshot.moves.find((move) => move.id === request.transferId)?.code || request.transferId}</div>}{request.lines.map((line,index) => <div key={line.itemId + ":" + index}><span>{snapshot.items.find(item => item.id === line.itemId)?.n || "صنف"}: {Number(line.approvedQuantity || 0)} / {line.quantity}</span>{!request.transferId && ["في انتظار الإذن","تمت الموافقة جزئياً"].includes(request.status) && canApproveStockRequest(request) && <TextInput type="number" min="0" max={Math.max(0,Number(line.quantity)-Number(line.approvedQuantity || 0))} step="0.01" placeholder="الكمية الجديدة" value={approvalQuantities[request.id + ":" + index] || ""} onChange={event => setApprovalQuantities(old => ({...old,[request.id + ":" + index]:event.target.value}))}/>}</div>)}{request.transferId && <small className="erp-muted">اعتماد كامل الكميات مطلوب، ولا يتغير رصيد أي مستودع إلا بعد موافقة جميع الأطراف المطلوبة.</small>}</td><td className="erp-actions">{["في انتظار الإذن","تمت الموافقة جزئياً"].includes(request.status) && canApproveStockRequest(request) && <>{request.transferId ? <Action onClick={() => void approveStockRequest(request,true)}>اعتماد طرف التحويل بالكامل</Action> : <><Action onClick={() => void approveStockRequest(request,true)}>قبول الكل</Action><Action kind="secondary" onClick={() => void approveStockRequest(request,false)}>اعتماد الكميات المحددة</Action></>}<Action kind="danger" onClick={() => run("stock.request.reject", { requestId: request.id, decidedBy: username || "", note: window.prompt("سبب الرفض (اختياري):") || "" })}>رفض {request.transferId ? "التحويل" : "المتبقي"}</Action></>}</td></tr>)}{!snapshot.stockRequests.length && <Empty />}</DataTable>
        </>}
        {tab === "stores" && <>
          <div className="erp-form-actions"><Action type="button" onClick={() => { setBranchName(""); setBranchAddress(""); setBranchPhone(""); setWarehouseFormOpen(true); }}>＋ إضافة مستودع</Action></div>
          {warehouseFormOpen && <ErpModal title="إضافة مستودع" description="أضف مستودعًا أو فرعًا تشغيليًا جديدًا." onClose={() => setWarehouseFormOpen(false)}>
          <form className="erp-form-grid" onSubmit={saveBranch}><Field label="اسم المستودع / الفرع"><TextInput value={branchName} onChange={(event) => setBranchName(event.target.value)} required /></Field><Field label="العنوان"><TextInput value={branchAddress} onChange={(event) => setBranchAddress(event.target.value)} /></Field><Field label="الهاتف"><TextInput value={branchPhone} onChange={(event) => setBranchPhone(event.target.value)} /></Field><div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setWarehouseFormOpen(false)}>إلغاء</Action><Action type="submit">حفظ المستودع</Action></div></form></ErpModal>}
          <DataTable headers={["المستودع","العنوان","الهاتف","عدد المنتجات ذات الرصيد","أذونات الاستلام","أذونات الصرف","أمناء المستودع"]}>{activeBranches.map((branch) => <tr key={branch.id}><td>{branch.n}</td><td>{branch.address || "—"}</td><td>{branch.phone || "—"}</td><td>{activeItems.filter((item) => Number(item.stock[branch.id] || 0) > 0).length}</td><td><label><input type="checkbox" checked={Boolean(branch.receiveApproval)} onChange={event => void updateWarehouseApproval(branch,{receiveApproval:event.target.checked})}/> تفعيل</label></td><td><label><input type="checkbox" checked={Boolean(branch.issueApproval)} onChange={event => void updateWarehouseApproval(branch,{issueApproval:event.target.checked})}/> تفعيل</label></td><td><div className="erp-toolbar">{snapshot.users.filter(user => !user.off && user.type !== "موظف").map(user => <label key={user.id}><input type="checkbox" checked={(branch.storekeeperIds || []).includes(user.id)} onChange={event => void updateWarehouseApproval(branch,{storekeeperIds:event.target.checked ? [...(branch.storekeeperIds || []),user.id] : (branch.storekeeperIds || []).filter(id => id !== user.id)})}/> {user.n || user.user}</label>)}</div></td></tr>)}{!activeBranches.length && <Empty />}</DataTable>
          <p className="erp-muted">فعّل أذونات الاستلام أو الصرف لكل مستودع، ثم حدّد أمناء المستودع المسؤولين عن الاعتماد. لا تُرحّل الكميات قبل موافقة الأمين.</p>
        </>}
        {tab === "composition" && <>
          <Panel title="تجميع أو تفكيك منتج" hint="تُخصم مكونات الوصفة عند التجميع، ويُعاد صرفها للمخزون عند التفكيك. يتم اعتماد حركة المكونات والمنتج في عملية واحدة.">
            {compositeItems.length ? <>
              <div className="erp-form-grid">
                <Field label="المنتج المجمع"><SelectInput value={compositionItemId} onChange={(event) => setCompositionItemId(event.target.value)}><option value="">اختر المنتج</option>{compositeItems.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.n}</option>)}</SelectInput></Field>
                <Field label="المستودع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
                <Field label="الكمية"><TextInput type="number" min="0.001" step="0.001" value={compositionQuantity} onChange={(event) => setCompositionQuantity(event.target.value)} /></Field>
                <Field label="البيان"><TextInput value={compositionNote} onChange={(event) => setCompositionNote(event.target.value)} placeholder="أمر تشغيل أو سبب التفكيك" /></Field>
              </div>
              {selectedComposite && <DataTable headers={["المكوّن","الكمية لكل وحدة","إجمالي الكمية المطلوبة","المتاح في المستودع"]}>{(selectedComposite.components || []).map((component,index)=>{const part=snapshot.items.find((item)=>item.id===component.itemId);const variant=part?.variants?.find((entry)=>entry.id===component.variantId);const available=variant?Number(variant.stock[branchId]||0):Number(part?.stock[branchId]||0);return <tr key={index}><td>{part?.n||"مكوّن غير موجود"}{variant?" · "+variant.color+" · "+variant.size:""}</td><td>{component.quantity}</td><td>{Number(component.quantity)*Number(compositionQuantity||0)}</td><td>{available}</td></tr>;})}</DataTable>}
              <div className="erp-form-actions"><Action type="button" onClick={()=>void run("item.composition",{itemId:compositionItemId,branchId,quantity:Number(compositionQuantity),mode:"assemble",note:compositionNote})} disabled={!selectedComposite||!Number.isFinite(Number(compositionQuantity))||Number(compositionQuantity)<=0}>تنفيذ التجميع</Action><Action type="button" kind="secondary" onClick={()=>void run("item.composition",{itemId:compositionItemId,branchId,quantity:Number(compositionQuantity),mode:"disassemble",note:compositionNote})} disabled={!selectedComposite||!Number.isFinite(Number(compositionQuantity))||Number(compositionQuantity)<=0}>تنفيذ التفكيك</Action></div>
            </> : <p className="erp-muted">لا توجد منتجات مجمعة. أنشئ منتجًا من نوع «منتج مجمع» وحدد مكوناته في شاشة بيانات المنتج.</p>}
          </Panel>
          <DataTable headers={["التاريخ","نوع العملية","المنتج","المستودع","الكمية","البيان"]}>{snapshot.stockLog.filter((entry)=>entry.type==="تجميع منتج"||entry.type==="تفكيك منتج"||entry.type==="استهلاك مكونات للتجميع"||entry.type==="ناتج تفكيك").slice().reverse().map((entry)=><tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{snapshot.items.find((item)=>item.id===entry.itemId)?.n||"—"}</td><td>{snapshot.branches.find((branch)=>branch.id===entry.branchId)?.n||"—"}</td><td>{entry.quantity}</td><td>{entry.note||"—"}</td></tr>)}{!snapshot.stockLog.some((entry)=>entry.type==="تجميع منتج"||entry.type==="تفكيك منتج")&&<Empty />}</DataTable>
        </>}
        {tab === "takes" && <>
          <div className="erp-form-grid"><Field label="الفرع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field></div>
          <DataTable headers={["المنتج","رصيد النظام","الكمية المعدودة","الفرق"]}>{trackedItems.map((item) => { const session = snapshot.counts.find((entry) => entry.branchId === branchId); const counted = session?.counted[item.id]; return <tr key={item.id}><td>{item.n}</td><td>{getItemStock(item, branchId)}</td><td><TextInput type="number" min="0" step="0.01" value={countValues[item.id] ?? (counted === undefined ? "" : String(counted))} onChange={(event) => setCountValues((old) => ({ ...old, [item.id]: event.target.value }))} /></td><td>{(Number(countValues[item.id] ?? counted ?? 0) - Number(session?.start[item.id] || 0)).toLocaleString("en-US")}</td></tr>; })}{!activeItems.length && <Empty />}</DataTable>
          {snapshot.counts.some((entry) => entry.branchId === branchId) ? <><Action onClick={() => run("stock.count.save", { branchId, lines: trackedItems.filter((item) => countValues[item.id] !== undefined && countValues[item.id] !== "").map((item) => ({ itemId: item.id, counted: Number(countValues[item.id]) })) })}>حفظ الكميات المعدودة</Action><Action onClick={() => run("stock.count.commit", { branchId })}>اعتماد الجرد المحفوظ</Action></> : <Action onClick={() => run("stock.count.start", { branchId })}>بدء جلسة جرد</Action>}
          
        </>}
      </Panel>
      {messageBox()}
    </>;
  }

  function StockScreen({ mode }: { mode: "opening" | "set" | "waste" | "count" }) {
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [quantities, setQuantities] = useState<Record<string, string>>({});
    const [note, setNote] = useState("");
    const [countDateTime, setCountDateTime] = useState(() => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16); });
    const [counterpartAccountCode, setCounterpartAccountCode] = useState("5201");
    const title = mode === "opening" ? "مخزون أول المدة" : mode === "set" ? "تسوية سريعة" : mode === "waste" ? "التوالف والهالك" : "جلسة الجرد";
    const canOpen = mode !== "opening" || !snapshot.openedBranches.includes(branchId);
    const countSession = mode === "count" ? snapshot.counts.find((session) => session.branchId === branchId) : undefined;
    const countAccounts = snapshot.financeAccounts.filter((account) => account.active && !["1","2","3","4","5","11","12","21","31","41","51","52","53","54","1201"].includes(account.code));
    const startCount = () => {
      if (mode !== "count") return;
      if (!countDateTime || !countAccounts.some((account) => account.code === counterpartAccountCode)) return feedback("حدد تاريخ ووقت الجرد والحساب المقابل الصحيح.", "error");
      void run("stock.count.start", { branchId, date: countDateTime.slice(0, 10), time: countDateTime.slice(11, 16), description: note, counterpartAccountCode });
    };
    const stockRows = activeItems.flatMap((item) => item.variants?.length
      ? item.variants.filter((variant) => !variant.off).map((variant) => ({
          key: item.id + "::" + variant.id, itemId: item.id, variantId: variant.id,
          label: item.n + " · " + variant.color + " · " + variant.size + (variant.model ? " · " + variant.model : ""),
          current: Number(variant.stock[branchId] || 0)
        }))
      : [{ key: item.id, itemId: item.id, variantId: undefined as string | undefined, label: item.n, current: Number(item.stock[branchId] || 0) }]);
    const save = async () => {
      const lines = stockRows.filter((row) => quantities[row.key] !== undefined && quantities[row.key] !== "")
        .map((row) => ({ itemId: row.itemId, ...(row.variantId ? { variantId: row.variantId } : {}), quantity: Number(quantities[row.key]) }));
      if (!lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity < 0)) return feedback("أدخل كميات صحيحة.", "error");
      if (mode === "count") {
        if (!(await run("stock.count.save", { branchId, lines: lines.map((line) => ({ itemId: line.itemId, variantId: line.variantId, counted: line.quantity })) }))) return;
      } else {
        if (!(await run("stock.adjust", { mode, branchId, lines, note }))) return;
        setQuantities({}); setNote("");
      }
    };
    const commitCount = () => run("stock.count.commit", { branchId });
    return <>
      <Panel title={title} hint="حدد الفرع ثم أدخل الكميات المطلوبة. المنتجات ذات المتغيرات تظهر كسطر مستقل لكل مقاس ولون.">
        <div className="erp-form-grid">
          <Field label="الفرع / المستودع"><SelectInput value={branchId} onChange={(e) => { setBranchId(e.target.value); setQuantities({}); }}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          {mode === "waste" && <Field label="سبب الهالك"><TextInput value={note} onChange={(e) => setNote(e.target.value)} required /></Field>}
          {mode === "count" && !countSession && <>
            <Field label="تاريخ ووقت الجرد"><TextInput type="datetime-local" value={countDateTime} onChange={(event) => setCountDateTime(event.target.value)} required /></Field>
            <Field label="الحساب المقابل"><SelectInput value={counterpartAccountCode} onChange={(event) => setCounterpartAccountCode(event.target.value)}>{countAccounts.map((account) => <option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}</SelectInput></Field>
            <Field label="وصف الجرد"><TextInput value={note} onChange={(event) => setNote(event.target.value)} placeholder="مثال: جرد نهاية الشهر" /></Field>
          </>}
        </div>
        {mode === "opening" && !canOpen && <div className="erp-message warning">تم تسجيل مخزون أول المدة لهذا الفرع بالفعل.</div>}
        {mode === "count" && !countSession && <Action onClick={startCount}>＋ بدء جلسة جرد جديدة</Action>}
        {mode === "count" && countSession && <div className="erp-message warning">جلسة جرد مفتوحة بتاريخ {countSession.date || dateText(countSession.openedAt)} الساعة {countSession.time || String(countSession.openedAt).slice(11, 16)}. الحساب المقابل: {countSession.counterpartAccountCode || "5201"}. {countSession.description || "بدون وصف"}. أدخل الكميات ثم احفظ العد قبل الاعتماد.</div>}
        {(mode !== "count" || Boolean(countSession)) && canOpen && <>
          <DataTable headers={["المنتج / المتغير", "رصيد النظام", mode === "count" ? "الكمية المعدودة" : "الكمية الجديدة / التالفة", ...(mode === "count" ? ["الفرق"] : [])]}>
            {stockRows.map((row) => {
              const baseline = countSession?.baseline?.[row.key] ?? countSession?.start[row.key] ?? row.current;
              const value = quantities[row.key] ?? (mode === "count" ? String(countSession?.counted[row.key] ?? "") : "");
              return <tr key={row.key}><td>{row.label}</td><td>{row.current}</td>
                <td><TextInput className="erp-inline-number" type="number" min="0" step="0.01" value={value} placeholder={mode === "count" ? "اكتب المعدود" : ""} onChange={(e) => setQuantities((old) => ({ ...old, [row.key]: e.target.value }))} /></td>
                {mode === "count" && <td>{value === "" ? "—" : Number(value) - baseline}</td>}
              </tr>;
            })}
          </DataTable>
          <div className="erp-form-actions">
            <Action onClick={save}>{mode === "count" ? "حفظ الكميات المعدودة" : "حفظ الحركة"}</Action>
            {mode === "count" && countSession && <Action kind="primary" onClick={commitCount}>اعتماد الجرد وتحديث المخزون</Action>}
          </div>
        </>}
      </Panel>
      <Panel title="سجل حركة المخزون">
        <DataTable headers={["التاريخ", "نوع الحركة", "البيان"]}>
          {snapshot.moves.filter((move) => move.name === title || (mode === "count" && move.name === "الجرد")).slice(0, 30).map((move) => <tr key={move.id}><td>{dateText(move.date)}</td><td>{move.name}</td><td>{move.text}</td></tr>)}
          {!snapshot.moves.some((move) => move.name === title || (mode === "count" && move.name === "الجرد")) && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function TransferScreen() {
    const [createOpen, setCreateOpen] = useState(false);
    const [from, setFrom] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [to, setTo] = useState(activeBranches[1]?.id || "");
    const [date, setDate] = useState(today());
    const [note, setNote] = useState("");
    const [lines, setLines] = useState<Array<{ itemId: string; variantId: string; quantity: string }>>([{ itemId: activeItems[0]?.id || "", variantId: "", quantity: "1" }]);
    const [attachments, setAttachments] = useState<PartyAttachment[]>([]);
    const [saving, setSaving] = useState(false);
    const updateLine = (index: number, patch: Partial<(typeof lines)[number]>) => setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
    const addLine = () => setLines((current) => [...current, { itemId: activeItems[0]?.id || "", variantId: "", quantity: "1" }]);
    const readTransferFile = (file: File) => new Promise<PartyAttachment>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة المرفق."));
      reader.readAsDataURL(file);
    });
    const addAttachments = async (files: FileList | File[]) => {
      const selectedFiles = Array.from(files);
      if (selectedFiles.some((file) => file.size > 2 * 1024 * 1024)) return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت.", "error");
      if (attachments.reduce((sum, file) => sum + file.size, 0) + selectedFiles.reduce((sum, file) => sum + file.size, 0) > 5 * 1024 * 1024) return feedback("إجمالي المرفقات لا يمكن أن يتجاوز 5 ميجابايت.", "error");
      try { const loaded = await Promise.all(selectedFiles.map(readTransferFile)); setAttachments((current) => [...current, ...loaded]); }
      catch { feedback("تعذر قراءة أحد المرفقات.", "error"); }
    };
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!from || !to || from === to) return feedback("اختر مستودعين مختلفين.", "error");
      if (!lines.length || lines.some((line) => !line.itemId || !(Number(line.quantity) > 0))) return feedback("أكمل الأصناف والكميات قبل الحفظ.", "error");
      if (lines.some((line) => activeItems.find((item) => item.id === line.itemId)?.variants?.length && !line.variantId)) return feedback("اختر المقاس واللون لكل صنف له متغيرات.", "error");
      setSaving(true);
      try {
        if (await run("transfer.create", {
          from, to, date, note, requestedBy: username || "",
          lines: lines.map((line) => ({ itemId: line.itemId, ...(line.variantId ? { variantId: line.variantId } : {}), quantity: Number(line.quantity) })),
          attachments
        })) { setCreateOpen(false); setLines([{ itemId: activeItems[0]?.id || "", variantId: "", quantity: "1" }]); setAttachments([]); setNote(""); setDate(today()); }
      } finally { setSaving(false); }
    };
    const transferMoves = snapshot.moves.filter((move) => move.name === "تحويلات بين الفروع");
    return <>
      <Panel title="تحويلات بين المستودعات">
        <div className="erp-form-actions"><Action type="button" onClick={() => { setLines([{ itemId: activeItems[0]?.id || "", variantId: "", quantity: "1" }]); setAttachments([]); setNote(""); setDate(today()); setCreateOpen(true); }}>＋ إنشاء مستند تحويل</Action></div>
      </Panel>
      {createOpen && <ErpModal title="مستند تحويل مخزني بين المستودعات" description="حدد المستودع المصدر والوجهة وأصناف التحويل قبل الإرسال." onClose={() => setCreateOpen(false)} wide>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="رقم المستند"><TextInput value="يُنشأ تلقائياً عند الحفظ" readOnly /></Field>
          <Field label="التاريخ"><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
          <Field label="من المستودع"><SelectInput value={from} onChange={(event) => setFrom(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
          <Field label="إلى المستودع"><SelectInput value={to} onChange={(event) => setTo(event.target.value)}><option value="">اختر المستودع المستهدف</option>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
          <div className="erp-form-wide">
            <div className="erp-section-heading"><strong>أصناف التحويل</strong><Action type="button" onClick={addLine}>＋ إضافة صنف</Action></div>
            <DataTable headers={["الصنف", "المتغير", "المتاح بالمصدر", "الكمية", ""]}>
              {lines.map((line, index) => {
                const item = activeItems.find((entry) => entry.id === line.itemId);
                const variant = item?.variants?.find((entry) => entry.id === line.variantId);
                const available = item ? (variant ? Number(variant.stock[from] || 0) : getItemStock(item, from)) : 0;
                return <tr key={index}>
                  <td><SelectInput value={line.itemId} onChange={(event) => updateLine(index, { itemId: event.target.value, variantId: "" })}><option value="">اختر الصنف</option>{activeItems.filter((entry) => entry.kind !== "service").map((entry) => <option key={entry.id} value={entry.id}>{entry.n}</option>)}</SelectInput></td>
                  <td>{item?.variants?.length ? <SelectInput value={line.variantId} onChange={(event) => updateLine(index, { variantId: event.target.value })}><option value="">اختر المقاس واللون</option>{item.variants.filter((entry) => !entry.off).map((entry) => <option key={entry.id} value={entry.id}>{entry.color} · {entry.size}</option>)}</SelectInput> : "—"}</td>
                  <td>{available}</td>
                  <td><TextInput type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} /></td>
                  <td><Action type="button" onClick={() => setLines((current) => current.length > 1 ? current.filter((_, i) => i !== index) : current)}>حذف</Action></td>
                </tr>;
              })}
            </DataTable>
          </div>
          <Field label="الوصف / ملاحظات"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
          <Field label="المرفقات"><input type="file" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt" onChange={(event) => { if (event.target.files?.length) void addAttachments(event.target.files); event.target.value = ""; }} /><small className="erp-muted">حتى 2 ميجابايت للملف و5 ميجابايت إجماليًا.</small>{attachments.map((file, index) => <div key={file.name + index}>{file.name} <button type="button" onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}>إزالة</button></div>)}</Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setCreateOpen(false)}>إلغاء</Action><Action type="submit" disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ مستند التحويل"}</Action></div>
        </form>
      </ErpModal>}
      <Panel title="سجل مستندات التحويل">
        <DataTable headers={["رقم المستند", "التاريخ", "من المستودع", "إلى المستودع", "حالة التحويل", "الأصناف والتفاصيل", "الملاحظات", "المرفقات"]}>
          {transferMoves.map((move) => <tr key={move.id}>
            <td>{move.code || move.id.slice(-8)}</td><td>{dateText(move.date)}</td>
            <td>{activeBranches.find((branch) => branch.id === move.fromBranchId)?.n || move.fromBranchId || "—"}</td>
            <td>{activeBranches.find((branch) => branch.id === move.toBranchId)?.n || move.toBranchId || "—"}</td>
            <td><strong>{move.status || "تمت"}</strong>{move.approvalNote ? <small className="erp-muted">{move.approvalNote}</small> : null}</td>
            <td>{move.lines?.length ? move.lines.map((line) => line.quantity + " × " + line.itemName + (line.variantLabel ? " · " + line.variantLabel : "")).join("، ") : move.text}</td>
            <td>{move.note || "—"}</td>
            <td>{(move.attachments || []).map((file, index) => <a key={file.name + index} href={file.dataUrl} download={file.name}>{file.name} </a>)}</td>
          </tr>)}
          {!transferMoves.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function AccountScreen({ account, name }: { account: number; name: string }) {
    const [direction, setDirection] = useState("1");
    const [movementFormOpen, setMovementFormOpen] = useState(false);
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const currentLedger = snapshot.ledger.filter((entry) => entry.a === account);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("account.adjust", { account, amount: Number(amount), direction: Number(direction), note }))) return;
      setAmount(""); setNote(""); setMovementFormOpen(false);
    };
    return <>
      <SummaryCards items={[["الرصيد الحالي", formatMoney(snapshot.balances[account])], ["عدد الحركات", currentLedger.length], ["إجمالي الوارد", formatMoney(sum(currentLedger.filter((x) => x.amount > 0).map((x) => x.amount)))], ["إجمالي الصادر", formatMoney(sum(currentLedger.filter((x) => x.amount < 0).map((x) => -x.amount)))]]} />
      <Panel title={name + " · الحركات"}>
        <div className="erp-form-actions"><Action type="button" onClick={() => setMovementFormOpen(true)}>＋ تسجيل حركة جديدة</Action></div>
      </Panel>
      {movementFormOpen && <ErpModal title={"تسجيل حركة جديدة · " + name} onClose={() => setMovementFormOpen(false)}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع العملية"><SelectInput value={direction} onChange={(e) => setDirection(e.target.value)}><option value="1">إيداع</option><option value="-1">سحب / دفع</option></SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setMovementFormOpen(false)}>إلغاء</Action><Action type="submit">تنفيذ الحركة</Action></div>
        </form>
      </ErpModal>}
      <Panel title={"كشف حركة " + name}><DataTable headers={["التاريخ", "البيان", "وارد", "صادر", "الرصيد بعد الحركة"]}>
        {currentLedger.map((entry, index) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.text}</td><td>{entry.amount > 0 ? formatMoney(entry.amount) : "—"}</td><td>{entry.amount < 0 ? formatMoney(-entry.amount) : "—"}</td><td>{formatMoney(snapshot.balances[account] - sum(currentLedger.slice(0, index).map((x) => x.amount)))}</td></tr>)}
        {!currentLedger.length && <Empty />}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function ExpensesScreen({ supplierOnly = false }: { supplierOnly?: boolean } = {}) {
    const [section, setSection] = useState<"expenses" | "supplierPayments">(supplierOnly ? "supplierPayments" : "expenses");
    useEffect(() => { setSection(supplierOnly ? "supplierPayments" : "expenses"); }, [supplierOnly]);
    const [expenseFormOpen, setExpenseFormOpen] = useState(false);
    const [supplierPaymentFormOpen, setSupplierPaymentFormOpen] = useState(false);
    const [searchText, setSearchText] = useState("");
    const [kind, setKind] = useState("مصروف");
    const [expenseBranchId, setExpenseBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [supplierBranchId, setSupplierBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [category, setCategory] = useState("");
    const [account, setAccount] = useState("0");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [payer, setPayer] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("نقدي");
    const [expenseAccountCode, setExpenseAccountCode] = useState(() => snapshot.financeAccounts.find((entry) => entry.active && entry.code.startsWith("5") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active))?.code || "");
    const [treasuryId, setTreasuryId] = useState(() => snapshot.treasuries.find((entry) => entry.active && entry.issue && (entry.type === "bank" ? (entry.branchIds?.length ? entry.branchIds : [entry.branchId]).includes(selectedBranchId || activeBranches[0]?.id || "") : entry.branchId === (selectedBranchId || activeBranches[0]?.id)))?.id || "");
    const [taxRate, setTaxRate] = useState("0");
    const [costCenterAllocations, setCostCenterAllocations] = useState<Array<{ costCenterId: string; percentage: string }>>([{ costCenterId: "", percentage: "100" }]);
    const [expenseFiles, setExpenseFiles] = useState<File[]>([]);
    const [selectedExpenseId, setSelectedExpenseId] = useState("");
    const [date, setDate] = useState(today());
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [supplierVoucherKind, setSupplierVoucherKind] = useState<"صرف" | "قبض">("صرف");
    const [supplierId, setSupplierId] = useState("");
    const [supplierAmount, setSupplierAmount] = useState("");
    const [supplierAllocationMode, setSupplierAllocationMode] = useState<"automatic" | "custom">("automatic");
    const [supplierCustomAllocations, setSupplierCustomAllocations] = useState<Record<string, string>>({});
    const [supplierMethodId, setSupplierMethodId] = useState(() => paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.id || paymentMethodsForUI[0]?.id || "");
    const [supplierTreasuryId, setSupplierTreasuryId] = useState(() => paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.treasuryId || "");
    const [selectedSupplierVoucherId, setSelectedSupplierVoucherId] = useState("");
    const [supplierTemplateId, setSupplierTemplateId] = useState(() => snapshot.systemSettings.generalTemplates?.[0]?.id || "builtin-general-ar");
    const [supplierDate, setSupplierDate] = useState(today());
    const [supplierNote, setSupplierNote] = useState("");
    const [supplierSearch, setSupplierSearch] = useState("");
    const [busy, setBusy] = useState(false);
    const treasuryAvailableInBranch = (treasury: ShopSnapshot["treasuries"][number], branchId: string) => treasury.type === "bank"
      ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(branchId)
      : treasury.branchId === branchId;
    const suppliers = activeParties.filter((party) => party.c === 0 && isPartyAvailableInBranch(snapshot, party, supplierBranchId));
    const supplierPaymentMethods = paymentMethodsForUI.filter((method) => {
      const accountIndex = resolvePaymentAccount(method);
      if (accountIndex !== 0 && accountIndex !== 1) return false;
      return snapshot.treasuries.some((treasury) =>
        treasury.active && treasuryAvailableInBranch(treasury, supplierBranchId) &&
        (supplierVoucherKind === "قبض" ? treasury.receive : treasury.issue) &&
        (treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0) === accountIndex &&
        (!method.treasuryId || treasury.id === method.treasuryId)
      );
    });
    const supplierInvoiceCandidates = useMemo(() => supplierId ? snapshot.docs
      .filter((doc) => doc.partyId === supplierId && doc.name === "المشتريات" && doc.pay === -1 && doc.status !== "cancelled" && doc.branchId === supplierBranchId)
      .map((doc) => ({ doc, due: Math.max(0, Math.round((Number(doc.total || 0) - Number(doc.paidAmount || 0)) * 100) / 100) }))
      .filter((entry) => entry.due > 0)
      .sort((left, right) => String(left.doc.date).localeCompare(String(right.doc.date)) || String(left.doc.createdAt || "").localeCompare(String(right.doc.createdAt || "")))
      : [], [snapshot.docs, supplierId, supplierBranchId]);
    const automaticSupplierAllocations = useMemo(() => {
      let remaining = Math.max(0, Math.round((Number(supplierAmount) || 0) * 100) / 100);
      return supplierInvoiceCandidates.map(({ doc, due }) => {
        const amount = Math.min(due, remaining);
        remaining = Math.round((remaining - amount) * 100) / 100;
        return { invoiceId: doc.id, amount };
      }).filter((row) => row.amount > 0);
    }, [supplierInvoiceCandidates, supplierAmount]);
    const selectedSupplierAllocations = supplierAllocationMode === "automatic"
      ? automaticSupplierAllocations
      : supplierInvoiceCandidates.map(({ doc }) => ({ invoiceId: doc.id, amount: Math.round((Number(supplierCustomAllocations[doc.id]) || 0) * 100) / 100 })).filter((row) => row.amount > 0);
    const supplierAllocatedTotal = Math.round(selectedSupplierAllocations.reduce((total, row) => total + row.amount, 0) * 100) / 100;
    const supplierUnallocatedAmount = Math.max(0, Math.round(((Number(supplierAmount) || 0) - supplierAllocatedTotal) * 100) / 100);
    const selectedSupplierMethod = supplierPaymentMethods.find((method) => method.id === supplierMethodId) || supplierPaymentMethods[0];
    const supplierTreasuryOptions = snapshot.treasuries.filter((entry) =>
      entry.active && treasuryAvailableInBranch(entry, supplierBranchId) &&
      (supplierVoucherKind === "قبض" ? entry.receive : entry.issue) &&
      (entry.type === "bank" ? 1 : entry.type === "wallet" ? 2 : 0) === resolvePaymentAccount(selectedSupplierMethod) &&
      (!selectedSupplierMethod?.treasuryId || entry.id === selectedSupplierMethod.treasuryId)
    );
    const selectedSupplierTreasury = supplierTreasuryOptions.find((entry) => entry.id === supplierTreasuryId) || (supplierTreasuryOptions.length === 1 ? supplierTreasuryOptions[0] : undefined);
    useEffect(() => {
      const next = supplierTreasuryOptions.find((entry) => entry.id === supplierTreasuryId) || (supplierTreasuryOptions.length === 1 ? supplierTreasuryOptions[0] : undefined);
      if (next && supplierTreasuryId !== next.id) setSupplierTreasuryId(next.id);
      else if (!next && supplierTreasuryId) setSupplierTreasuryId("");
    }, [supplierTreasuryOptions, supplierTreasuryId]);
    const selectedSupplierVoucher = snapshot.vouchers.find((voucher) => voucher.id === selectedSupplierVoucherId && (voucher.type === "صرف لمورد" || voucher.type === "قبض من مورد"));
    const generalDocumentTemplates = snapshot.systemSettings.generalTemplates?.length ? snapshot.systemSettings.generalTemplates : [{ id: "builtin-general-ar", name: "قالب عام عربي", base: "قالب عام عربي" }];
    const selectedSupplierTemplate = generalDocumentTemplates.find((template) => template.id === supplierTemplateId) || generalDocumentTemplates[0];
    const financeOperationAccounts = snapshot.financeAccounts.filter((entry) =>
      entry.active && entry.code.startsWith(kind === "مصروف" ? "5" : "4") &&
      !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active)
    );
    const defaultOperationAccount = financeOperationAccounts.find((entry) =>
      entry.code === (kind === "مصروف" ? "5101" : "4103")
    ) || financeOperationAccounts[0];
    useEffect(() => {
      if (!financeOperationAccounts.some((entry) => entry.code === expenseAccountCode)) {
        setExpenseAccountCode(defaultOperationAccount?.code || "");
      }
    }, [kind, financeOperationAccounts, expenseAccountCode, defaultOperationAccount?.code]);
    const availableOperationTreasuries = snapshot.treasuries.filter((entry) =>
      entry.active && treasuryAvailableInBranch(entry, expenseBranchId) &&
      (kind === "إيراد" ? entry.receive : entry.issue)
    );
    const readExpenseFile = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const configuredExpenseCategories = Array.isArray(preferences.expenseCategories) ? preferences.expenseCategories as Array<{id:string;name:string;account?:string;taxId?:string}> : [];
    const configuredExpenseTaxes = Array.isArray(preferences.taxRates) ? preferences.taxRates as Array<{id:string;name:string;rate:number;included?:boolean}> : [];
    const expenseBranchOf = (entry: ShopSnapshot["expenses"][number]) =>
      String(entry.branchId || snapshot.treasuries.find((treasury) => treasury.id === entry.treasuryId)?.branchId || activeBranches[0]?.id || "");
    const selectedExpense = snapshot.expenses.find((entry) => entry.id === selectedExpenseId && expenseBranchOf(entry) === expenseBranchId);
    const selectedExpenseJournal = selectedExpense ? snapshot.journalEntries.find((entry) => entry.id === "expense-journal:" + selectedExpense.id) : undefined;
    const entries = snapshot.expenses.filter((entry) =>
      expenseBranchOf(entry) === expenseBranchId &&
      (!from || entry.date >= from) && (!to || entry.date <= to) &&
      [entry.category, entry.note, entry.payer || "", entry.paymentMethod || ""].join(" ").toLowerCase().includes(searchText.trim().toLowerCase())
    ).slice().sort((left, right) => right.date.localeCompare(left.date));
    const vouchers = snapshot.vouchers.filter((voucher) =>
      (voucher.type === "صرف لمورد" || voucher.type === "قبض من مورد") &&
      String(voucher.branchId || snapshot.parties.find((party) => party.id === voucher.partyId)?.branchId || activeBranches[0]?.id || "") === supplierBranchId &&
      (!from || voucher.date >= from) && (!to || voucher.date <= to) &&
      [voucher.code || voucher.id, snapshot.parties.find((party) => party.id === voucher.partyId)?.n || "", voucher.note || "", voucher.methodName || ""]
        .join(" ").toLowerCase().includes(supplierSearch.trim().toLowerCase())
    ).slice().sort((left, right) => right.date.localeCompare(left.date));
    const expensesTotal = sum(entries.filter((entry) => entry.kind === "مصروف" && !entry.cancelledAt).map((entry) => entry.amount));
    const incomeTotal = sum(entries.filter((entry) => entry.kind === "إيراد" && !entry.cancelledAt).map((entry) => entry.amount));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!category.trim() || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || !date) return feedback("أدخل بندًا ومبلغًا وتاريخًا صحيحًا.", "error");
      if (kind === "مصروف" && !payer.trim()) return feedback("أدخل اسم الدافع أو الجهة التي قامت بالصرف.", "error");
      if (!financeOperationAccounts.some((entry) => entry.code === expenseAccountCode)) return feedback("اختر حسابًا تفصيليًا نشطًا من شجرة الحسابات.", "error");
      const treasury = availableOperationTreasuries.find((entry) => entry.id === treasuryId);
      if (!treasury) return feedback(kind === "إيراد" ? "الرجاء تحديد خزينة أو حسابًا بنكيًا يسمح بالاستلام." : "الرجاء تحديد خزينة أو حسابًا بنكيًا يسمح بالصرف.", "error");
      if (expenseFiles.some((file) => file.size > 2 * 1024 * 1024) || expenseFiles.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      const selectedCostCenters = costCenterAllocations.filter((row) => row.costCenterId).map((row) => ({ costCenterId: row.costCenterId, percentage: Number(row.percentage) }));
      const costCenterPercentageTotal = selectedCostCenters.reduce((sum, row) => sum + row.percentage, 0);
      if (selectedCostCenters.length && (!selectedCostCenters.every((row) => Number.isFinite(row.percentage) && row.percentage > 0 && row.percentage <= 100) || Math.abs(costCenterPercentageTotal - 100) > 0.001)) return feedback("يجب أن يساوي إجمالي نسب تحميل مراكز التكلفة 100%.", "error");
      const accountIndex = treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0;
      let attachments: Array<{name:string;type:string;size:number;dataUrl:string}> = [];
      try { attachments = await Promise.all(expenseFiles.map(readExpenseFile)); }
      catch (error) { return feedback(getUserFacingError(error, "تعذر قراءة المرفقات."), "error"); }
      if (!(await run("expense.create", {
        kind, category, account: accountIndex, amount: Number(amount), note,
        date, payer: payer.trim(), paymentMethod, createdBy: username || "",
        accountCode: expenseAccountCode, generalAccountSelection: true,
        treasuryId, branchId: expenseBranchId, taxRate: kind === "مصروف" ? Number(taxRate) : 0, costCenterAllocations: selectedCostCenters, attachments
      }))) return;
      setAmount(""); setNote(""); setPayer(""); setCategory(""); setDate(today()); setExpenseFiles([]); setTaxRate("0"); setCostCenterAllocations([{ costCenterId: "", percentage: "100" }]); setExpenseFormOpen(false);
    };
    const requestApproval = async () => {
      const value = Number(amount);
      if (kind !== "مصروف" || !category.trim() || !Number.isFinite(value) || value <= 0 || !date) {
        return feedback("طلبات الاعتماد متاحة للمصروفات؛ أدخل بندًا ومبلغًا وتاريخًا صحيحًا.", "error");
      }
      if (!payer.trim()) return feedback("أدخل اسم الدافع أو الجهة التي قامت بالصرف.", "error");
      if (!financeOperationAccounts.some((entry) => entry.code === expenseAccountCode)) {
        return feedback("اختر حساب مصروف تفصيليًا نشطًا من شجرة المصروفات.", "error");
      }
      const treasury = availableOperationTreasuries.find((entry) => entry.id === treasuryId);
      if (!treasury) return feedback("اختر خزينة أو حسابًا بنكيًا نشطًا يسمح بالصرف.", "error");
      const selectedCostCenters = costCenterAllocations.filter((row) => row.costCenterId).map((row) => ({
        costCenterId: row.costCenterId,
        percentage: Number(row.percentage)
      }));
      const costCenterPercentageTotal = selectedCostCenters.reduce((sum, row) => sum + row.percentage, 0);
      if (selectedCostCenters.length && (
        !selectedCostCenters.every((row) => Number.isFinite(row.percentage) && row.percentage > 0 && row.percentage <= 100) ||
        Math.abs(costCenterPercentageTotal - 100) > 0.001
      )) return feedback("يجب أن يساوي إجمالي نسب تحميل مراكز التكلفة 100%.", "error");
      if (expenseFiles.some((file) => file.size > 2 * 1024 * 1024) ||
          expenseFiles.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      }
      let attachments: Array<{name:string;type:string;size:number;dataUrl:string}> = [];
      try {
        attachments = await Promise.all(expenseFiles.map(readExpenseFile));
      } catch (error) {
        return feedback(getUserFacingError(error, "تعذر قراءة المرفقات."), "error");
      }
      const accountIndex = treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0;
      const approval = {
        id: makeId(),
        kind: "مصروف" as const,
        category: category.trim(),
        amount: value,
        account: accountIndex,
        note: note.trim(),
        requestedBy: username || "",
        requestedAt: new Date().toISOString(),
        branchId: expenseBranchId,
        expense: {
          kind: "مصروف" as const,
          category: category.trim(),
          amount: value,
          account: accountIndex,
          note: note.trim(),
          date,
          branchId: expenseBranchId,
          payer: payer.trim(),
          paymentMethod: paymentMethod || (accountIndex === 1 ? "تحويل بنكي" : accountIndex === 2 ? "محفظة إلكترونية" : "نقدي"),
          createdBy: username || "",
          accountCode: expenseAccountCode,
          generalAccountSelection: true,
          treasuryId: treasury.id,
          treasuryName: treasury.name,
          taxRate: Number(taxRate),
          costCenterAllocations: selectedCostCenters,
          attachments
        }
      };
      if (!(await run("approval.submit", { approval }))) return;
      setAmount(""); setNote(""); setPayer(""); setExpenseFiles([]); setExpenseFormOpen(false);
    };
    const saveSupplierPayment = async (event: FormEvent) => {
      event.preventDefault();
      const value = Number(supplierAmount);
      if (!supplierId || !suppliers.some((party) => party.id === supplierId)) return feedback("اختر موردًا نشطًا.", "error");
      if (!Number.isFinite(value) || value <= 0 || !supplierDate) return feedback("أدخل مبلغًا وتاريخًا صحيحين لمدفوعات المورد.", "error");
      if (!selectedSupplierMethod || !selectedSupplierTreasury) return feedback("اختر طريقة دفع مرتبطة بخزينة أو حساب بنكي نشط ومسموح بالصرف.", "error");
      const selectedAccount = resolvePaymentAccount(selectedSupplierMethod);
      if (!Number.isInteger(selectedAccount) || (selectedAccount !== 0 && selectedAccount !== 1)) return feedback("طريقة الدفع لا ترتبط بحساب خزينة أو بنك صالح.", "error");
      if (supplierVoucherKind === "صرف") {
        if (supplierAllocatedTotal > value + 0.009) return feedback("إجمالي توزيع دفعة المورد أكبر من مبلغ السند.", "error");
        if (selectedSupplierAllocations.some((row) => { const candidate = supplierInvoiceCandidates.find((entry) => entry.doc.id === row.invoiceId); return !candidate || !Number.isFinite(row.amount) || row.amount <= 0 || row.amount > candidate.due + 0.009; })) return feedback("راجع مبالغ توزيع الدفعة على فواتير الشراء.", "error");
      }
      const parts = [0, 0, 0];
      parts[selectedAccount] = value;
      const supplierCodePrefix = String(supplierDate).slice(2, 4) + "-2-";
      const supplierSequences = snapshot.vouchers.map((voucher) => String(voucher.code || ""))
        .filter((code) => code.startsWith(supplierCodePrefix))
        .map((code) => Number(code.slice(supplierCodePrefix.length)))
        .filter((sequence) => Number.isSafeInteger(sequence) && sequence > 0);
      const supplierCode = supplierCodePrefix + String(Math.max(0, ...supplierSequences) + 1).padStart(6, "0");
      setBusy(true);
      try {
        const saved = await run("voucher.create", { voucher: {
          id: makeId(), code: supplierCode, type: supplierVoucherKind === "قبض" ? "قبض من مورد" : "صرف لمورد", partyId: supplierId, parts,
          branchId: supplierBranchId,
          allocations: supplierVoucherKind === "صرف" ? selectedSupplierAllocations : [],
          paymentLines: [{
            account: selectedAccount as 0 | 1 | 2, amount: value,
            paymentMethodId: selectedSupplierMethod.id, methodName: selectedSupplierMethod.name,
            treasuryId: selectedSupplierTreasury.id, treasuryName: selectedSupplierTreasury.name
          }],
          paymentMethodId: selectedSupplierMethod.id, methodName: selectedSupplierMethod.name,
          treasuryId: selectedSupplierTreasury.id, treasuryName: selectedSupplierTreasury.name,
          note: supplierNote.trim(), date: supplierDate,
          createdBy: username || "", createdAt: new Date().toISOString()
        } });
        if (!saved) return;
        setSupplierId(""); setSupplierAmount(""); setSupplierNote(""); setSupplierDate(today()); setSupplierCustomAllocations({}); setSupplierPaymentFormOpen(false);
        feedback(supplierVoucherKind === "قبض" ? "تم تسجيل سند قبض المورد وتحديث رصيد المورد والخزينة أو البنك والقيد المحاسبي." : "تم تسجيل سند صرف المورد وتحديث رصيد المورد والخزينة أو البنك والقيد المحاسبي.");
      } finally {
        setBusy(false);
      }
    };
    const cancelSupplierPayment = async (voucher: ShopSnapshot["vouchers"][number]) => {
      if (voucher.off || voucher.cancelledAt) return;
      const label = voucher.code || voucher.id.slice(-8);
      if (!window.confirm("إلغاء " + voucher.type + " " + label + " وعكس أثره على رصيد المورد والحساب والقيد المحاسبي؟")) return;
      await run("voucher.cancel", { voucherId: voucher.id, cancelledBy: username || "" });
    };
    return <>
      {!supplierOnly && <div className="erp-finance-tabs">
        <button type="button" className={section === "expenses" ? "active" : ""} onClick={() => setSection("expenses")}>العمليات المالية العامة</button>
        <button type="button" className={section === "supplierPayments" ? "active" : ""} onClick={() => setSection("supplierPayments")}>مدفوعات الموردين</button>
      </div>}
      {section === "expenses" ? <>
        <SummaryCards items={[
          ["إجمالي المصروفات", formatMoney(expensesTotal)],
          ["إجمالي الإيرادات", formatMoney(incomeTotal)],
          ["الصافي", formatMoney(incomeTotal - expensesTotal)],
          ["عدد الحركات", entries.length]
        ]} />
        <div className="erp-form-actions"><Action type="button" onClick={() => setExpenseFormOpen(true)}>＋ تسجيل عملية قبض / صرف</Action></div>
        {expenseFormOpen && <ErpModal title="تسجيل عملية قبض أو صرف مالية عامة" description="اختر الحساب المقابل؛ تُرحّل العملية إلى الخزينة أو البنك والقيد المحاسبي تلقائيًا." onClose={() => setExpenseFormOpen(false)} wide>
          <form className="erp-form-grid" onSubmit={save}>
            <Field label="الفرع"><SelectInput value={expenseBranchId} onChange={(event)=>{setExpenseBranchId(event.target.value);const next=snapshot.treasuries.find(entry=>entry.active&&treasuryAvailableInBranch(entry,event.target.value)&&(kind==="إيراد"?entry.receive:entry.issue));setTreasuryId(next?.id||"");}}>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            <Field label="نوع العملية"><SelectInput value={kind} onChange={(event) => { const nextKind = event.target.value; setKind(nextKind); const nextAccount = snapshot.financeAccounts.find((entry) => entry.active && entry.code === (nextKind === "مصروف" ? "5101" : "4103") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active)) || snapshot.financeAccounts.find((entry) => entry.active && entry.code.startsWith(nextKind === "مصروف" ? "5" : "4") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active)); setExpenseAccountCode(nextAccount?.code || ""); setTaxRate("0"); }}><option value="مصروف">صرف مالي</option><option value="إيراد">قبض مالي</option></SelectInput></Field>
            {kind === "مصروف" && configuredExpenseCategories.length > 0 && <Field label="اختيار بند مصروف محفوظ"><SelectInput value={configuredExpenseCategories.some((entry) => entry.name === category) ? category : ""} onChange={(event) => { const selected = configuredExpenseCategories.find((entry) => entry.name === event.target.value); setCategory(selected?.name || ""); setExpenseAccountCode(selected?.account || snapshot.financeAccounts.find((entry) => entry.active && entry.code.startsWith("5") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active))?.code || ""); setTaxRate(String(configuredExpenseTaxes.find((tax) => tax.id === selected?.taxId)?.rate || 0)); }}><option value="">اختيار بند محفوظ أو اكتب بندًا جديدًا</option>{configuredExpenseCategories.map((entry) => <option key={entry.id} value={entry.name}>{entry.name}</option>)}</SelectInput></Field>}<Field label="البيان / الغرض"><TextInput value={category} onChange={(event) => setCategory(event.target.value)} placeholder="اكتب بيان العملية المالية" required /></Field>
            <Field label="التاريخ"><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
            <Field label={kind === "مصروف" ? "الدافع / الجهة" : "مصدر الإيراد / الجهة"}><TextInput value={payer} onChange={(event) => setPayer(event.target.value)} required={kind === "مصروف"} /></Field>
            <Field label="الخزنة / الحساب البنكي"><SelectInput value={treasuryId} onChange={(event) => { const value = event.target.value; setTreasuryId(value); const selected = availableOperationTreasuries.find((entry) => entry.id === value); const index = selected?.type === "bank" ? 1 : selected?.type === "wallet" ? 2 : 0; setAccount(String(index)); setPaymentMethod(index === 1 ? "تحويل بنكي" : index === 2 ? "محفظة إلكترونية" : "نقدي"); }} required><option value="">اختر الخزنة أو البنك</option>{availableOperationTreasuries.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.code}</option>)}</SelectInput></Field>
            <Field label={kind === "مصروف" ? "حساب المصروف" : "حساب الإيراد"}><SelectInput value={expenseAccountCode} onChange={(event) => setExpenseAccountCode(event.target.value)} required><option value="">اختر الحساب التفصيلي</option>{financeOperationAccounts.map((entry) => <option key={entry.code} value={entry.code}>{entry.code} · {entry.name}</option>)}</SelectInput><small>{kind === "مصروف" ? "اختر بند المصروف الذي سيظهر في قائمة الدخل." : "اختر بند الإيراد الذي سيظهر في قائمة الدخل؛ لن يُسجل تلقائيًا تحت إيرادات أخرى."}</small></Field>
            <Field label="المبلغ قبل الضريبة"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
            {kind === "مصروف" && <Field label="الضريبة"><SelectInput value={taxRate} onChange={(event) => setTaxRate(event.target.value)}><option value="0">بدون ضرائب</option>{(configuredExpenseTaxes.length ? configuredExpenseTaxes.map((tax) => tax.rate) : [5,14,15]).filter((rate,index,all)=>all.indexOf(rate)===index).map(rate=><option key={rate} value={rate}>{rate}%</option>)}</SelectInput></Field>}
            {enableCostCenters && <div className="erp-field" style={{display:"grid",gap:8}}><b>مراكز التكلفة وتوزيع النسب</b>{costCenterAllocations.map((row,index)=><div key={index} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 110px auto",gap:8,alignItems:"end"}}><Field label={"المركز " + (index+1)}><SelectInput value={row.costCenterId} onChange={(event) => setCostCenterAllocations(old=>old.map((item,at)=>at===index?{...item,costCenterId:event.target.value}:item))}><option value="">بدون مركز</option>{snapshot.costCenters.filter((entry) => entry.active).map((entry) => <option key={entry.id} value={entry.id}>{entry.code} · {entry.name}</option>)}</SelectInput></Field><Field label="النسبة %"><TextInput type="number" min="0.01" max="100" step="0.01" value={row.percentage} onChange={(event)=>setCostCenterAllocations(old=>old.map((item,at)=>at===index?{...item,percentage:event.target.value}:item))}/></Field><Action type="button" kind="danger" onClick={()=>setCostCenterAllocations(old=>old.length>1?old.filter((_,at)=>at!==index):[{costCenterId:"",percentage:"100"}])}>×</Action></div>)}<div className="erp-form-actions"><Action type="button" kind="secondary" onClick={()=>setCostCenterAllocations(old=>[...old,{costCenterId:"",percentage:"0"}])}>+ إضافة مركز</Action><span>إجمالي النسب: {costCenterAllocations.filter(row=>row.costCenterId).reduce((sum,row)=>sum+(Number(row.percentage)||0),0).toFixed(2)}%</span></div></div>}
            <Field label="الوصف"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
            <Field label="المرفقات"><div className="erp-upload"><label>إرفاق فاتورة أو إيصال<input type="file" multiple onChange={(event) => { setExpenseFiles((old) => [...old, ...Array.from(event.target.files || [])]); event.currentTarget.value = ""; }} /></label>{expenseFiles.map((file, index) => <div key={file.name + index}>{file.name}<Action type="button" kind="danger" onClick={() => setExpenseFiles((old) => old.filter((_, at) => at !== index))}>حذف</Action></div>)}</div></Field>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setExpenseFormOpen(false)}>إلغاء</Action><Action type="submit">تسجيل الحركة</Action>{kind === "مصروف" && <Action kind="secondary" type="button" onClick={() => void requestApproval()}>إرسال للموافقة</Action>}</div>
          </form>
        </ErpModal>}
        <Panel title="سجل المصروفات والإيرادات">
          <div className="erp-form-grid">
            <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
            <Field label="بحث بالبند أو الدافع أو البيان"><TextInput value={searchText} onChange={(event) => setSearchText(event.target.value)} /></Field>
          </div>
          <DataTable headers={["رقم السند", "التاريخ", "النوع", "البند", "الدافع", "الخزنة", "الحساب المحاسبي", "المبلغ", "الإجمالي", "الحالة", "إجراءات"]}>
            {entries.map((entry) => <tr key={entry.id}>
              <td>{entry.code || entry.id.slice(-8)}</td><td>{dateText(entry.date)}</td><td>{entry.kind}</td><td>{entry.category}</td>
              <td>{entry.payer || "—"}</td><td>{entry.treasuryName || entry.paymentMethod || ACCOUNTS[entry.account]}</td>
              <td>{entry.accountCode ? (snapshot.financeAccounts.find((account) => account.code === entry.accountCode)?.code || entry.accountCode) + " · " + (snapshot.financeAccounts.find((account) => account.code === entry.accountCode)?.name || "حساب") : "—"}</td>
              <td>{formatMoney(entry.amount)}</td><td>{formatMoney(entry.total ?? entry.amount)}</td><td>{entry.cancelledAt ? "ملغي" : "تمت"}</td>
              <td><Action type="button" kind="secondary" onClick={() => setSelectedExpenseId(entry.id)}>عرض السند</Action>{!entry.cancelledAt && <Action type="button" kind="danger" onClick={() => { if (window.confirm("إلغاء سند الصرف وعكس أثره على الخزنة والقيد؟")) void run("expense.cancel", { expenseId: entry.id, cancelledBy: username || "" }); }}>إلغاء وعكس</Action>}</td>
            </tr>)}
            {!entries.length && <Empty>لا توجد مصروفات أو إيرادات مسجلة تطابق البحث.</Empty>}
          </DataTable>
        </Panel>
      </> : <>
        <SummaryCards items={[
          ["عدد سندات الموردين", vouchers.length],
          ["إجمالي حركات الموردين", formatMoney(sum(vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt).map((voucher) => sum(voucher.parts.map(Number)))))],
          ["موردون لديهم حركة", new Set(vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt).map((voucher) => voucher.partyId)).size]
        ]} />
        <div className="erp-form-actions"><Action type="button" onClick={() => setSupplierPaymentFormOpen(true)}>＋ إضافة سند مورد</Action></div>
        {supplierPaymentFormOpen && <ErpModal title="تسجيل سند مورد" description="سند صرف أو قبض مع تحديث رصيد المورد والخزينة أو البنك والقيد المحاسبي." onClose={() => setSupplierPaymentFormOpen(false)} wide>
          <form className="erp-form-grid" onSubmit={saveSupplierPayment}>
            <Field label="الفرع"><SelectInput value={supplierBranchId} onChange={(event)=>{setSupplierBranchId(event.target.value);setSupplierId("");setSupplierTreasuryId("");}}>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            <Field label="المورد"><SelectInput value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required><option value="">اختر المورد</option>{suppliers.map((party) => <option key={party.id} value={party.id}>{party.n} · الرصيد {formatMoney(getPartyBranchBalance(snapshot, party, supplierBranchId))}</option>)}</SelectInput></Field>
            <Field label="التاريخ"><TextInput type="date" value={supplierDate} onChange={(event) => setSupplierDate(event.target.value)} required /></Field>
            <Field label="نوع العملية"><SelectInput value={supplierVoucherKind} onChange={(event) => { setSupplierVoucherKind(event.target.value as "صرف" | "قبض"); setSupplierTreasuryId(""); }}><option value="صرف">صرف للمورد</option><option value="قبض">قبض من المورد</option></SelectInput></Field>
            <Field label="طريقة الدفع"><SelectInput value={selectedSupplierMethod?.id || ""} onChange={(event) => { const method = supplierPaymentMethods.find((entry) => entry.id === event.target.value); setSupplierMethodId(event.target.value); setSupplierTreasuryId(method?.treasuryId || ""); }} required><option value="">اختر طريقة الدفع</option>{supplierPaymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</SelectInput></Field>
            <Field label="الخزينة / الحساب البنكي"><SelectInput value={supplierTreasuryId} onChange={(event) => setSupplierTreasuryId(event.target.value)} required disabled={supplierTreasuryOptions.length === 1}><option value="">اختر الحساب الذي سيخرج منه / يستقبل المبلغ</option>{supplierTreasuryOptions.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.code}</option>)}</SelectInput><small>{supplierTreasuryOptions.length === 1 ? "تم اختيار الحساب تلقائيًا لأنه الحساب الوحيد المتاح." : supplierVoucherKind === "صرف" ? "اختر الحساب الذي سيُخصم منه المبلغ." : "اختر الحساب الذي سيُضاف إليه المبلغ."}</small></Field>
            <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={supplierAmount} onChange={(event) => setSupplierAmount(event.target.value)} required /></Field>
            {supplierVoucherKind === "صرف" && supplierId && supplierInvoiceCandidates.length > 0 && <section className="erp-panel" style={{gridColumn:"1 / -1"}}>
              <div className="erp-page-title"><div><h3>توزيع الدفعة على فواتير الشراء الآجلة</h3><small>توزيع تلقائي من الأقدم أو تحديد مبلغ كل فاتورة يدويًا.</small></div></div>
              <div className="erp-form-actions"><Action type="button" kind={supplierAllocationMode === "automatic" ? "primary" : "secondary"} onClick={() => setSupplierAllocationMode("automatic")}>توزيع تلقائي</Action><Action type="button" kind={supplierAllocationMode === "custom" ? "primary" : "secondary"} onClick={() => setSupplierAllocationMode("custom")}>توزيع مخصص</Action></div>
              <DataTable headers={["فاتورة الشراء","التاريخ","المتبقي","مبلغ السداد"]}>{supplierInvoiceCandidates.map(({doc,due}) => { const allocated = automaticSupplierAllocations.find((row) => row.invoiceId === doc.id)?.amount || 0; return <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{dateText(doc.date)}</td><td>{formatMoney(due)}</td><td>{supplierAllocationMode === "automatic" ? formatMoney(allocated) : <TextInput type="number" min="0" max={due} step="0.01" value={supplierCustomAllocations[doc.id] || ""} onChange={(event) => setSupplierCustomAllocations((current) => ({...current,[doc.id]:event.target.value}))} />}</td></tr>; })}</DataTable>
              <div className="erp-form-actions"><small>الموزع: {formatMoney(supplierAllocatedTotal)} · غير الموزع: {formatMoney(supplierUnallocatedAmount)}</small></div>
            </section>}
            {supplierVoucherKind === "صرف" && supplierId && supplierInvoiceCandidates.length === 0 && <p className="erp-muted" style={{gridColumn:"1 / -1"}}>لا توجد فواتير شراء آجلة غير مسددة لهذا المورد في الفرع المحدد. يمكن تسجيل سند الصرف بدون ربط فاتورة.</p>}
            <Field label="البيان"><TextInput value={supplierNote} onChange={(event) => setSupplierNote(event.target.value)} /></Field>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setSupplierPaymentFormOpen(false)}>إلغاء</Action><Action type="submit" disabled={busy}>حفظ سند {supplierVoucherKind === "قبض" ? "القبض" : "الصرف"}</Action></div>
          </form>
        </ErpModal>}
        <Panel title="سندات الموردين المسجلة">
          <div className="erp-form-grid">
            <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
            <Field label="بحث برقم السند أو المورد أو البيان"><TextInput value={supplierSearch} onChange={(event) => setSupplierSearch(event.target.value)} /></Field>
          </div>
          <DataTable headers={["نوع السند", "رقم السند", "المورد", "التاريخ", "طريقة الدفع", "الخزينة / الحساب", "الخزينة", "البنك", "المحفظة", "الإجمالي", "الحالة", "الإجراء"]}>
            {vouchers.map((voucher) => <tr key={voucher.id}>
              <td>{voucher.type === "قبض من مورد" ? "قبض" : "صرف"}</td>
              <td>{voucher.code || voucher.id.slice(-8)}</td>
              <td>{snapshot.parties.find((party) => party.id === voucher.partyId)?.n || "مورد غير موجود"}</td>
              <td>{dateText(voucher.date)}</td>
              <td>{voucher.methodName || "—"}</td><td>{voucher.treasuryName || snapshot.treasuries.find((entry) => entry.id === voucher.treasuryId)?.name || "—"}</td>
              {voucher.parts.map((part, index) => <td key={index}>{formatMoney(Number(part || 0))}</td>)}
              <td>{formatMoney(sum(voucher.parts.map(Number)))}</td>
              <td>{voucher.cancelledAt || voucher.off ? "ملغي" : "تمت"}</td>
              <td><Action type="button" kind="secondary" onClick={() => setSelectedSupplierVoucherId(voucher.id)}>عرض / PDF</Action>{!voucher.off && !voucher.cancelledAt ? <Action type="button" kind="danger" onClick={() => void cancelSupplierPayment(voucher)}>إلغاء وعكس</Action> : "—"}</td>
            </tr>)}
            {!vouchers.length && <Empty>لا توجد مدفوعات موردين مسجلة تطابق البحث والفترة.</Empty>}
          </DataTable>
        </Panel>
      </>}
      {selectedSupplierVoucher && <div className="erp-modal-backdrop"><div className="erp-modal" role="dialog" aria-modal="true" aria-label="عرض سند صرف مورد">
        <div className="erp-form-grid no-print"><Field label="قالب المستند"><SelectInput value={selectedSupplierTemplate?.id || ""} onChange={(event) => setSupplierTemplateId(event.target.value)}>{generalDocumentTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</SelectInput></Field></div>
        <div id="supplierVoucherPrintArea" className="supplier-voucher-document" dir="rtl">
          <header className="supplier-voucher-header">
            <div className="supplier-voucher-brand"><span className="supplier-voucher-brand-mark">RRR</span><div><strong>{snapshot.businessStoreName || "اسم المنشأة"}</strong><small>مستند مالي صادر من النظام</small></div></div>
            <div className="supplier-voucher-heading"><span className="supplier-voucher-kicker">إيصال مالي</span><h2>{selectedSupplierVoucher.type === "قبض من مورد" ? "سند قبض من مورد" : "سند صرف مورد"}</h2><b>{selectedSupplierVoucher.code || selectedSupplierVoucher.id.slice(-8)}</b></div>
          </header>
          <section className="supplier-voucher-details">
            <div><small>اسم المورد</small><strong>{snapshot.parties.find((party) => party.id === selectedSupplierVoucher.partyId)?.n || "مورد غير موجود"}</strong></div>
            <div><small>تاريخ السند</small><strong>{dateText(selectedSupplierVoucher.date)}</strong></div>
            <div><small>طريقة الدفع</small><strong>{selectedSupplierVoucher.methodName || "—"}</strong></div>
            <div><small>الخزينة / الحساب</small><strong>{selectedSupplierVoucher.treasuryName || snapshot.treasuries.find((entry) => entry.id === selectedSupplierVoucher.treasuryId)?.name || "—"}</strong></div>
            <div><small>حالة السند</small><strong className={selectedSupplierVoucher.cancelledAt || selectedSupplierVoucher.off ? "supplier-voucher-status is-cancelled" : "supplier-voucher-status"}>{selectedSupplierVoucher.cancelledAt || selectedSupplierVoucher.off ? "ملغي" : "تمت"}</strong></div>
            <div><small>حرر بواسطة</small><strong>{selectedSupplierVoucher.createdBy || "—"}</strong></div>
          </section>
          <section className="supplier-voucher-note"><small>البيان</small><p>{selectedSupplierVoucher.note || "لا يوجد بيان إضافي."}</p></section>
          <section className="supplier-voucher-total"><small>{selectedSupplierVoucher.type === "قبض من مورد" ? "إجمالي المبلغ المستلم" : "إجمالي المبلغ المصروف"}</small><strong>{formatMoney(sum(selectedSupplierVoucher.parts.map(Number)))}</strong></section>
          <footer className="supplier-voucher-signatures">
            <div><span>توقيع المستلم / المورد</span><b>{selectedSupplierTemplate?.signatureLeft || "................................"}</b></div>
            {selectedSupplierTemplate?.stampDataUrl && <img src={selectedSupplierTemplate.stampDataUrl} alt="ختم المنشأة"/>}
            <div><span>اعتماد المسؤول</span><b>{selectedSupplierTemplate?.signatureRight || "................................"}</b></div>
          </footer>
          {selectedSupplierTemplate?.footerText && <p className="supplier-voucher-footer">{selectedSupplierTemplate.footerText}</p>}
        </div>
        <div className="erp-form-actions no-print"><Action type="button" kind="secondary" onClick={() => void printDocument()}>طباعة</Action><Action type="button" onClick={() => void saveDocumentPdf()}>PDF</Action><Action type="button" kind="secondary" onClick={() => setSelectedSupplierVoucherId("")}>إغلاق</Action></div>
      </div></div>}
      {selectedExpense && <div className="erp-modal-backdrop"><div className="erp-modal" role="dialog" aria-modal="true" aria-label="عرض سند الصرف">
        <div id="expenseVoucherPrintArea" dir="rtl" style={{background:"#fff",color:"#111",padding:24,borderRadius:10}}>
          <h2 style={{textAlign:"center"}}>سند صرف مالي</h2>
          <p style={{textAlign:"center"}}>رقم السند: {selectedExpense.code || selectedExpense.id.slice(-8)}</p>
          <div className="erp-form-grid">
            <p>التاريخ: {dateText(selectedExpense.date)}</p><p>الحالة: {selectedExpense.cancelledAt ? "ملغي" : "تمت"}</p>
            <p>حساب المصروف: {selectedExpense.accountCode || selectedExpense.category}</p><p>الخزنة / البنك: {selectedExpense.treasuryName || selectedExpense.paymentMethod || ACCOUNTS[selectedExpense.account]}</p>
            <p>الدافع: {selectedExpense.payer || "—"}</p><p>الضريبة: {Number(selectedExpense.taxRate || 0)}%</p>
          </div>
          <hr/><p>البيان: {selectedExpense.note || selectedExpense.category}</p>
          <p>المبلغ قبل الضريبة: {formatMoney(selectedExpense.amount)}</p><p>قيمة الضريبة: {formatMoney(selectedExpense.taxAmount || 0)}</p>
          <h3>الإجمالي المصروف: {formatMoney(selectedExpense.total ?? selectedExpense.amount)}</h3>
          <p>قيد اليومية: {selectedExpenseJournal?.no || "غير متاح"} · المصدر: {selectedExpenseJournal?.source || "—"}</p>
          <p>المستخدم: {selectedExpense.createdBy || "—"}</p>
          {selectedExpenseJournal && <div><b>تفاصيل قيد اليومية</b><DataTable headers={["الحساب", "البيان", "مدين", "دائن"]}>{selectedExpenseJournal.lines.map((line, index) => <tr key={index}><td>{line.account} · {snapshot.financeAccounts.find((account) => account.code === line.account)?.name || ""}</td><td>{line.note}</td><td>{formatMoney(line.debit)}</td><td>{formatMoney(line.credit)}</td></tr>)}</DataTable></div>}
          <div><p>المرفقات:</p>{(selectedExpense.attachments || []).map((file, index) => <p key={file.name + index}><a href={file.dataUrl} download={file.name} target="_blank" rel="noreferrer">{file.name}</a></p>)}{!(selectedExpense.attachments || []).length && <p>لا توجد مرفقات.</p>}</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:24,marginTop:48}}><p>توقيع المحاسب: __________________</p><p>اعتماد المدير: __________________</p></div>
        </div>
        <div className="erp-form-actions no-print"><Action type="button" kind="secondary" onClick={() => void printDocument()}>طباعة</Action><Action type="button" onClick={() => void saveDocumentPdf()}>PDF</Action><Action type="button" kind="secondary" onClick={() => setSelectedExpenseId("")}>إغلاق</Action></div>
      </div></div>}
      {messageBox()}
    </>;
  }

  function ChecksScreen() {
    const [createOpen, setCreateOpen] = useState(false);
    const bankAccounts = snapshot.treasuries.filter((entry) => entry.type === "bank" && entry.active);
    const [number, setNumber] = useState("");
    const [partyId, setPartyId] = useState("");
    const [amount, setAmount] = useState("");
    const [due, setDue] = useState(today());
    const [direction, setDirection] = useState("in");
    const [treasuryId, setTreasuryId] = useState(bankAccounts[0]?.id || "");
    const [legacyBankSelections, setLegacyBankSelections] = useState<Record<string, string>>({});
    const parties = activeParties.filter((p) => p.c === (direction === "in" ? 1 : 0));
    const availableBanks = bankAccounts.filter((bank) => direction === "in" ? bank.receive : bank.issue);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId || !number.trim() || !treasuryId) return feedback("أكمل رقم الشيك والطرف والحساب البنكي.", "error");
      const normalizedAmount = amount
        .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
        .replace(/[٬,]/g, "")
        .replace(/٫/g, ".")
        .replace(/[^0-9.\-]/g, "");
      const checkAmount = Number(normalizedAmount);
      if (!normalizedAmount || !Number.isFinite(checkAmount) || checkAmount <= 0) {
        return feedback("أدخل مبلغًا صحيحًا أكبر من صفر، مثل 100 أو 200 أو 1,000.01.", "error");
      }
      if (!(await run("check.create", { check: { id: makeId(), no: number, partyId, amount: checkAmount, due, direction, treasuryId, status: direction === "in" ? "منتظر" : "قيد التجهيز" } }))) return;
      setNumber(""); setAmount(""); setCreateOpen(false);
    };
    const pending = snapshot.checks.filter((c) => !["تم التحصيل", "تم الصرف", "مرتد", "ملغي"].includes(c.status));
    const status = async (checkId: string, value: string) => run("check.status", { checkId, status: value, treasuryId: legacyBankSelections[checkId] });
    const actionsFor = (check: (typeof snapshot.checks)[number]) => {
      if (["مرتد", "ملغي"].includes(check.status)) return [];
      if (check.status === "تم التحصيل" || check.status === "تم الصرف") return ["مرتد"];
      if (check.direction === "in") return check.status === "منتظر" ? ["تم الإيداع", "تم التحصيل", "مرتد", "ملغي"] : ["تم التحصيل", "مرتد", "ملغي"];
      return check.status === "تم التسليم" ? ["تم الصرف", "مرتد", "ملغي"] : ["تم التسليم", "تم الصرف", "مرتد", "ملغي"];
    };
    return <>
      <SummaryCards items={[
        ["شيكات قيد المتابعة", pending.length],
        ["متأخرة", pending.filter((c) => c.due < today()).length],
        ["تستحق اليوم", pending.filter((c) => c.due === today()).length],
        ["إجمالي الشيكات", snapshot.checks.length]
      ]} />
      <Panel title="الشيكات"><div className="erp-form-actions"><Action type="button" onClick={() => { setNumber(""); setAmount(""); setDue(today()); setCreateOpen(true); }}>＋ تسجيل شيك</Action></div></Panel>
      {createOpen && <ErpModal title="تسجيل شيك" description="أدخل بيانات الشيك والطرف والحساب البنكي وتاريخ الاستحقاق." onClose={() => setCreateOpen(false)}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="اتجاه الشيك"><SelectInput value={direction} onChange={(e) => { setDirection(e.target.value); setPartyId(""); const first = bankAccounts.find((bank) => e.target.value === "in" ? bank.receive : bank.issue); setTreasuryId(first?.id || ""); }}><option value="in">وارد من عميل</option><option value="out">صادر لمورد</option></SelectInput></Field>
          <Field label="رقم الشيك"><TextInput value={number} onChange={(e) => setNumber(e.target.value)} required /></Field>
          <Field label={direction === "in" ? "العميل" : "المورد"}><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر الحساب</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.n}</option>)}</SelectInput></Field>
          <Field label="الحساب البنكي"><SelectInput value={treasuryId} onChange={(e) => setTreasuryId(e.target.value)} required><option value="">اختر الحساب البنكي</option>{availableBanks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {bank.code}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="مثال: 100 أو 200 أو 1,000.01" required /></Field>
          <Field label="تاريخ الاستحقاق"><TextInput type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setCreateOpen(false)}>إلغاء</Action><Action type="submit" disabled={!availableBanks.length}>تسجيل الشيك</Action></div>
          {!availableBanks.length && <p className="erp-muted">لا يوجد حساب بنكي نشط يسمح {direction === "in" ? "بالاستلام" : "بالصرف"}. أضف حسابًا بنكيًا وفعّل الصلاحية المطلوبة أولًا.</p>}
        </form>
      </ErpModal>}
      <Panel title="الشيكات المسجلة">
        <DataTable headers={["رقم الشيك", "الطرف", "الاتجاه", "الحساب البنكي", "المبلغ", "الاستحقاق", "الحالة", "إجراءات"]}>
          {snapshot.checks.map((c) => <tr key={c.id}>
            <td>{c.no}</td><td>{snapshot.parties.find((p) => p.id === c.partyId)?.n || "—"}</td>
            <td>{c.direction === "in" ? "وارد" : "صادر"}</td><td>{c.treasuryName || bankAccounts.find((bank) => bank.id === c.treasuryId)?.name || <SelectInput value={legacyBankSelections[c.id] || ""} onChange={(e) => setLegacyBankSelections((current) => ({ ...current, [c.id]: e.target.value }))}><option value="">حدد حساب الشيك القديم</option>{bankAccounts.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {bank.code}</option>)}</SelectInput>}</td>
            <td>{formatMoney(c.amount)}</td><td>{dateText(c.due)}</td><td><span className="erp-tag">{c.status}</span></td>
            <td className="erp-actions">{actionsFor(c).map((value) => <Action key={value} disabled={!c.treasuryId && !legacyBankSelections[c.id]} kind={value === "مرتد" || value === "ملغي" ? "danger" : "secondary"} onClick={() => status(c.id, value)}>{value}</Action>)}</td>
          </tr>)}
          {!snapshot.checks.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function BankMatchScreen() {
    const [matchFormOpen, setMatchFormOpen] = useState(false);
    const bankAccounts = snapshot.treasuries.filter((entry) => entry.type === "bank" && entry.active);
    const [date, setDate] = useState(today());
    const [statement, setStatement] = useState("");
    const [treasuryId, setTreasuryId] = useState(bankAccounts[0]?.id || "");
    const selectedTreasury = bankAccounts.find((entry) => entry.id === treasuryId);
    const sorted = snapshot.matches.filter((entry) => entry.treasuryId === treasuryId);
    const legacyMatches = snapshot.matches.filter((entry) => !entry.treasuryId);
    const bookBalance = selectedTreasury
      ? snapshot.journalEntries.filter((entry) => entry.status === "تمت" && entry.date <= date).reduce((sum, entry) => sum + entry.lines.filter((line) => line.account === selectedTreasury.code).reduce((value, line) => value + Number(line.debit || 0) - Number(line.credit || 0), 0), 0)
      : 0;
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!treasuryId) return feedback("اختر الحساب البنكي المراد مطابقته.");
      if (!(await run("bank.match", { date, statement: Number(statement), treasuryId }))) return;
      setStatement(""); setMatchFormOpen(false);
    };
    return <>
      <SummaryCards items={[
        ["الحساب البنكي", selectedTreasury?.name || "لم يتم الاختيار"],
        ["رصيد الدفاتر", formatMoney(bookBalance)],
        ["عدد المطابقات", sorted.length],
        ["آخر مطابقة", sorted[0] ? dateText(sorted[0].date) : "—"]
      ]} />
      <Panel title="مطابقة كشف البنك"><div className="erp-form-actions"><Action type="button" onClick={() => { setStatement(""); setDate(today()); setMatchFormOpen(true); }}>＋ مطابقة كشف جديد</Action></div></Panel>
      {matchFormOpen && <ErpModal title="مطابقة كشف البنك" description="قارن رصيد كشف البنك برصيد الدفاتر في التاريخ المحدد." onClose={() => setMatchFormOpen(false)}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الحساب البنكي"><SelectInput value={treasuryId} onChange={(e) => setTreasuryId(e.target.value)} required><option value="">اختر الحساب البنكي</option>{bankAccounts.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {bank.code}</option>)}</SelectInput></Field>
          <Field label="تاريخ المطابقة"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="رصيد كشف البنك"><TextInput type="number" step="0.01" value={statement} onChange={(e) => setStatement(e.target.value)} required /></Field>
          <Field label="رصيد الدفاتر في التاريخ المحدد"><TextInput value={formatMoney(bookBalance)} readOnly /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setMatchFormOpen(false)}>إلغاء</Action><Action type="submit" disabled={!selectedTreasury}>طابق واحفظ</Action></div>
          {!bankAccounts.length && <p className="erp-muted">لا توجد حسابات بنكية نشطة. أضف حسابًا بنكيًا من إعدادات الخزائن والبنوك أولًا.</p>}
        </form>
      </ErpModal>}
      <Panel title="نتائج المطابقة للحساب المحدد"><DataTable headers={["التاريخ", "الحساب البنكي", "كشف البنك", "رصيد الدفاتر", "الفرق", "الحالة"]}>
        {sorted.map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.treasuryName || selectedTreasury?.name || "—"}</td><td>{formatMoney(m.statement)}</td><td>{formatMoney(m.book)}</td><td>{formatMoney(m.statement - m.book)}</td><td><span className="erp-tag">{Math.abs(m.statement - m.book) < 0.01 ? "مطابق" : "يوجد فرق"}</span></td></tr>)}
        {!sorted.length && <Empty />}
      </DataTable></Panel>
      {!!legacyMatches.length && <Panel title="مطابقات قديمة غير مرتبطة بحساب بنكي محدد">
        <p className="erp-muted">هذه المطابقات سُجلت قبل فصل الحسابات البنكية؛ نعرضها كسجل تاريخي مستقل ولا ننسبها لأي حساب حتى لا تظهر على حساب خاطئ.</p>
        <DataTable headers={["التاريخ", "كشف البنك", "رصيد الدفاتر", "الفرق"]}>
          {legacyMatches.map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{formatMoney(m.statement)}</td><td>{formatMoney(m.book)}</td><td>{formatMoney(m.statement - m.book)}</td></tr>)}
        </DataTable>
      </Panel>}
      {messageBox()}
    </>;
  }

  function MoneyTransferScreen() {
    const [transferFormOpen, setTransferFormOpen] = useState(false);
    const [from, setFrom] = useState("0");
    const [to, setTo] = useState("1");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("money.transfer", { from: Number(from), to: Number(to), amount: Number(amount), note }))) return;
      setAmount(""); setNote(""); setTransferFormOpen(false);
    };
    return <>
      <SummaryCards items={ACCOUNTS.map((name, i): [string, string] => [name, formatMoney(snapshot.balances[i])])} />
      <Panel title="تحويل بين الحسابات"><div className="erp-form-actions"><Action type="button" onClick={() => { setAmount(""); setNote(""); setTransferFormOpen(true); }}>＋ تحويل جديد</Action></div></Panel>
      {transferFormOpen && <ErpModal title="تحويل بين الحسابات" description="حدد الحساب المصدر والوجهة والمبلغ المطلوب تحويله." onClose={() => setTransferFormOpen(false)}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="من حساب"><SelectInput value={from} onChange={(e) => setFrom(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field>
          <Field label="إلى حساب"><SelectInput value={to} onChange={(e) => setTo(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="ملاحظات"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setTransferFormOpen(false)}>إلغاء</Action><Action type="submit">تنفيذ التحويل</Action></div>
        </form>
      </ErpModal>}
      <Panel title="حركات التحويل المالي"><DataTable headers={["التاريخ", "البيان"]}>{snapshot.moves.filter((m) => m.name === "التحويلات المالية").map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>)}{!snapshot.moves.some((m) => m.name === "التحويلات المالية") && <Empty />}</DataTable></Panel>
      {messageBox()}
    </>;
  }

  function BranchesScreen() {
    const blank = (): Omit<Branch, "id" | "key"> => ({
      n: "", phone: "", activity: "", address: "", register: "", tax: "", email: "", city: "", country: "المملكة العربية السعودية",
      partnerList: String(snapshot.branches.find((branch) => branch.primary && !branch.off)?.partnerList || snapshot.systemSettings.partnerLists?.[0] || ""),
      productList: String(snapshot.branches.find((branch) => branch.primary && !branch.off)?.productList || snapshot.systemSettings.productLists?.[0] || "")
    });
    const [form, setForm] = useState<Branch | Omit<Branch, "id" | "key">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!form.n.trim()) return feedback("اسم الفرع مطلوب.");
      if (!(await run("branch.save", { branch: { ...form, id: editing || makeId(), key: editing ? (form as Branch).key : makeId() } }))) return;
      setForm(blank()); setEditing(null); setFormOpen(false);
    };
    const startCreate = () => { setForm(blank()); setEditing(null); setFormOpen(true); };
    return <>
      <Panel title="الفروع">
        <div className="erp-form-actions"><Action type="button" onClick={startCreate}>＋ إضافة فرع</Action></div>
        <DataTable headers={["الفرع", "الدولة / المدينة", "قائمة الشركاء", "قائمة المنتجات", "الحالة", "الإجراءات"]}>
          {snapshot.branches.map((branch) => <tr key={branch.id}><td>{branch.n}{branch.primary ? " · رئيسي" : ""}</td><td>{[branch.country,branch.city].filter(Boolean).join(" · ") || "—"}</td><td>{branch.partnerList || "الافتراضية"}</td><td>{branch.productList || "الافتراضية"}</td><td>{branch.off ? "موقوف" : "نشط"}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditing(branch.id); setForm({ ...branch }); setFormOpen(true); }}>تعديل</Action>{!branch.primary && <Action kind="danger" onClick={() => run("branch.toggle", { branchId: branch.id, off: !branch.off })}>{branch.off ? "تفعيل" : "إيقاف"}</Action>}</td></tr>)}
        </DataTable>
      </Panel>
      {formOpen && <ErpModal title={editing ? "تعديل الفرع" : "إضافة فرع"} onClose={() => setFormOpen(false)} wide>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="اسم الفرع"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="نوع النشاط"><TextInput value={form.activity || ""} onChange={(e) => set("activity", e.target.value)} /></Field>
          <Field label="الدولة"><TextInput value={form.country || ""} onChange={(e) => set("country", e.target.value)} placeholder="المملكة العربية السعودية" /></Field>
          <Field label="المدينة"><TextInput value={form.city || ""} onChange={(e) => set("city", e.target.value)} /></Field>
          <Field label="العنوان"><TextInput value={form.address || ""} onChange={(e) => set("address", e.target.value)} /></Field>
          <Field label="السجل التجاري للفرع"><TextInput value={form.register || ""} onChange={(e) => set("register", e.target.value)} /></Field>
          <Field label="الرقم الضريبي"><TextInput value={form.tax || ""} onChange={(e) => set("tax", e.target.value)} placeholder="يُوحّد مع الرقم الضريبي للمنشأة" /></Field>
          <Field label="قائمة الشركاء (عملاء وموردون)"><SelectInput value={String(form.partnerList || "")} onChange={(e) => set("partnerList", e.target.value)}><option value="">بدون قائمة · الافتراضية للمنشأة</option>{snapshot.systemSettings.partnerLists.map((list)=><option key={list} value={list}>{list}</option>)}</SelectInput></Field>
          <Field label="قائمة المنتجات / النشاط التجاري"><SelectInput value={String(form.productList || "")} onChange={(e) => set("productList", e.target.value)}><option value="">بدون قائمة · الافتراضية للمنشأة</option>{snapshot.systemSettings.productLists.map((list)=><option key={list} value={list}>{list}</option>)}</SelectInput></Field>
          <Field label="البريد"><TextInput type="email" value={form.email || ""} onChange={(e) => set("email", e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديلات" : "إضافة فرع"}</Action><Action kind="secondary" type="button" onClick={() => { setForm(blank()); setEditing(null); }}>جديد</Action></div>
        </form>
      </ErpModal>}
      {messageBox()}
    </>;
  }

  function CrudPeopleScreen({ mode }: { mode: "users" | "sellers" }) {
    const isUser = mode === "users";
    const [editing, setEditing] = useState<string | null>(null);
    const [n, setN] = useState("");
    const [user, setUser] = useState("");
    const [employeeId, setEmployeeId] = useState("");
    const [payrollToEmployee, setPayrollToEmployee] = useState(false);
    const [code, setCode] = useState("");
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState("كاشير");
    const [rate, setRate] = useState("0");
    const [searchText, setSearchText] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const list = isUser ? snapshot.users : snapshot.sellers;
    const visible = list.filter((x) => (x.n + ("role" in x ? x.user : x.code)).toLowerCase().includes(searchText.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (isUser) {
        if (!n.trim() || !/^[A-Za-z0-9@._-]{3,}$/.test(user)) return feedback("أدخل الاسم واسم مستخدم صحيحًا.", "error");
        if (!(await run("user.save", { user: { id: editing || makeId(), n, user, branchId, phone, email, role } }))) return;
      } else {
        if (!n.trim() || Number(rate) < 0 || Number(rate) > 100) return feedback("أدخل اسم البائع ونسبة عمولة من 0 إلى 100.");
        if (!(await run("seller.save", { seller: { id: editing || makeId(), n, code, branchId, user, employeeId: employeeId || undefined, payrollToEmployee: Boolean(employeeId && payrollToEmployee), rate: Number(rate) } }))) return;
      }
      setEditing(null); setN(""); setUser(""); setEmployeeId(""); setPayrollToEmployee(false); setCode(""); setPhone(""); setEmail(""); setRate("0"); setFormOpen(false);
    };
    const startCreate = () => { setEditing(null); setN(""); setUser(""); setEmployeeId(""); setPayrollToEmployee(false); setCode(""); setPhone(""); setEmail(""); setRate("0"); setFormOpen(true); };
    return <>
      {isUser && <div className="erp-message warning">هذه الشاشة لإدارة بيانات المستخدمين وصلاحياتهم داخل النظام. إنشاء حسابات دخول فعلية لكل مستخدم وربط أدوارها بتسجيل الدخول يحتاج استكمال طبقة المصادقة.</div>}
      <div className="erp-form-actions"><Action type="button" onClick={startCreate}>{isUser ? "＋ إضافة مستخدم" : "＋ إضافة بائع"}</Action></div>
      {formOpen && <ErpModal title={editing ? (isUser ? "تعديل مستخدم" : "تعديل بائع") : (isUser ? "إضافة مستخدم" : "إضافة بائع")} onClose={() => setFormOpen(false)}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الاسم الكامل"><TextInput value={n} onChange={(e) => setN(e.target.value)} required /></Field>
          <Field label={isUser ? "اسم المستخدم" : "الكود"}><TextInput value={isUser ? user : code} onChange={(e) => isUser ? setUser(e.target.value) : setCode(e.target.value)} /></Field>
          {!isUser && <><Field label="الموظف المرتبط (ربط يدوي)"><SelectInput value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}><option value="">وسيط خارجي / دون ملف موظف</option>{snapshot.hrms.employees.filter((employee) => employee.status !== "موقوف").map((employee) => <option key={employee.id} value={employee.id}>{employee.code || employee.id} · {employee.name}</option>)}</SelectInput></Field>{employeeId && <Field label="إضافة العمولة إلى مسير الموظف"><SelectInput value={payrollToEmployee ? "yes" : "no"} onChange={(e) => setPayrollToEmployee(e.target.value === "yes")}><option value="no">لا — تبقى عمولة مستقلة عن الراتب</option><option value="yes">نعم — تُضاف للراتب عند إنشاء المسير</option></SelectInput></Field>}<Field label="اسم المستخدم القديم المرتبط (للمراجعة)"><SelectInput value={user} onChange={(e) => setUser(e.target.value)}><option value="">غير مرتبط</option>{snapshot.users.filter((u) => !u.off).map((u) => <option key={u.id} value={u.user}>{u.n}</option>)}</SelectInput></Field></>}
          <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          {isUser ? <><Field label="البريد"><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field><Field label="الصلاحية"><SelectInput value={role} onChange={(e) => setRole(e.target.value)}><option>كاشير</option><option>مدير</option><option>مالك</option></SelectInput></Field></> : <Field label="نسبة العمولة %"><TextInput type="number" min="0" max="100" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>}
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setN(""); setUser(""); setCode(""); }}>جديد</Action></div>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setFormOpen(false)}>إلغاء</Action><Action type="submit">{editing ? "حفظ التعديل" : "حفظ"}</Action></div>
        </form>
      </ErpModal>}
      <Panel title={isUser ? "المستخدمون" : "البائعون"}>
        <Field label="بحث"><TextInput value={searchText} onChange={(e) => setSearchText(e.target.value)} /></Field>
        <DataTable headers={isUser ? ["الاسم", "اسم المستخدم", "الفرع", "الهاتف", "الصلاحية", "الحالة", "إجراءات"] : ["الاسم", "الكود", "الفرع", "الموظف المرتبط", "المستخدم القديم", "العمولة", "الحالة", "إجراءات"]}>
          {visible.map((row) => {
            const isUserRow = "role" in row;
            return (
              <tr key={row.id}>
                <td>{row.n}</td>
                <td>{isUserRow ? row.user : row.code}</td>
                <td>{snapshot.branches.find((b) => b.id === row.branchId)?.n || "—"}</td>
                <td>{isUserRow ? row.phone || "—" : (snapshot.hrms.employees.find(employee => employee.id === row.employeeId)?.name || "وسيط خارجي")}</td>
                {isUserRow ? <td>{row.role}</td> : <><td>{row.user || "—"}</td><td>{row.rate}%</td></>}
                <td>{row.off ? "موقوف" : "نشط"}</td>
                <td className="erp-actions">
                  <Action kind="secondary" onClick={() => {
                    setEditing(row.id); setN(row.n); setBranchId(row.branchId);
                    if ("role" in row) {
                      setUser(row.user); setPhone(row.phone); setEmail(row.email); setRole(row.role);
                    } else {
                      setCode(row.code); setUser(row.user); setEmployeeId(row.employeeId || ""); setPayrollToEmployee(row.payrollToEmployee === true); setRate(String(row.rate));
                    }
                    setFormOpen(true);
                  }}>تعديل</Action>
                  <Action kind="danger" onClick={() => run(isUserRow ? "user.toggle" : "seller.toggle", isUserRow ? { userId: row.id, off: !row.off } : { sellerId: row.id, off: !row.off })}>
                    {row.off ? "تفعيل" : "إيقاف"}
                  </Action>
                </td>
              </tr>
            );
          })}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }


  function ExtendedReportsScreen() {
    const [report, setReport] = useState("hr_contracts");
    const [category, setCategory] = useState("hr");
    const [from, setFrom] = useState(today().slice(0, 7) + "-01");
    const [to, setTo] = useState(today());
    const [leaveBalanceYear, setLeaveBalanceYear] = useState(today().slice(0, 4));
    const leaveBalanceYears = Array.from({ length: 9 }, (_, index) => String(Number(today().slice(0, 4)) - 4 + index));
    const [period, setPeriod] = useState("month");
    const [branchId, setBranchId] = useState("all");
    const [partyId, setPartyId] = useState("");
    const [employeeFilter, setEmployeeFilter] = useState("all");
    const [departmentFilter, setDepartmentFilter] = useState("all");
    const [accountCode, setAccountCode] = useState("");
    const [responsibleUserId, setResponsibleUserId] = useState("");
    const [showAllAccounts, setShowAllAccounts] = useState(true);
    const [mode, setMode] = useState("تفصيلي");
    const [templateOpen, setTemplateOpen] = useState(false);
    const [template, setTemplate] = useState("قالب عام عربي");
    const reportGroups = [
      { key: "hr", label: "الموارد البشرية", reports: [
        { key: "hr_contracts", label: "تقرير العقود" }, { key: "hr_employees", label: "تقرير الموظفين" },
        { key: "hr_attendance", label: "تقرير الحضور" }, { key: "hr_salaries", label: "تقرير المرتبات" },
        { key: "hr_leaves_detailed", label: "تقرير الإجازات" }, { key: "hr_leaves_summary", label: "ملخص الإجازات" },
        { key: "hr_leave_balances", label: "أرصدة الإجازات السنوية حسب الموظف" }, { key: "hr_advances_detailed", label: "تقرير السلف" },
        { key: "hr_advances_summary", label: "ملخص السلف" }
      ]},
      { key: "inventory", label: "المخزون", reports: [
        { key: "inventory_movement", label: "حركة المخزون" }, { key: "inventory_detailed", label: "تفصيل قيمة المخزون" },
        { key: "inventory_summary", label: "قيمة المخزون" }
      ]},
      { key: "partners", label: "الموردين والعملاء", reports: [
        { key: "client_ledger", label: "كشف حساب العميل" }, { key: "supplier_ledger", label: "كشف حساب المورد" },
        { key: "client_aging", label: "أعمار ديون العملاء" }, { key: "supplier_aging", label: "أعمار ديون الموردين" }
      ]},
      { key: "accounting", label: "المحاسبة", reports: [
        { key: "balance_sheet", label: "الميزانية العمومية" }, { key: "income_statement", label: "قائمة الدخل" },
        { key: "trial_balance", label: "ميزان المراجعة" }, { key: "account_ledger", label: "كشف حركة حساب" },
        { key: "tax_report", label: "تقرير الضرائب" }
      ]},
      { key: "salesPurchases", label: "المبيعات والمشتريات", reports: [
        { key: "sales_profit", label: "أرباح بيع المنتجات" }, { key: "purchases_summary", label: "المشتريات الملخص" },
        { key: "purchases_detailed", label: "المشتريات التفصيلي" }, { key: "customer_payments", label: "مدفوعات العملاء" },
        { key: "supplier_payments", label: "مدفوعات الموردين" }
      ]}
    ] as const;
    const activeReportGroup = reportGroups.find((group) => group.key === category) || reportGroups[0];
    const hrDepartments = Array.from(new Set(snapshot.hrms.employees.map((employee) => String(employee.department || "").trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"ar"));
    const hrEmployeeOptions = snapshot.hrms.employees.filter((employee) => branchId === "all" || employee.branchId === branchId);
    const selectReport = (key: string) => { setReport(key); setPartyId(""); };
    const selectCategory = (key: string) => {
      const group = reportGroups.find((entry) => entry.key === key);
      if (!group) return;
      setCategory(key); setReport(group.reports[0].key); setPartyId("");
      setEmployeeFilter("all"); setDepartmentFilter("all"); setAccountCode("");
    };
    const fmt = (value: number) => formatMoney(Number(value) || 0);
    const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
    const branchName = (id?: string) => snapshot.branches.find((b) => b.id === id)?.n || "الفرع الرئيسي";
    const partyName = (id: string) => snapshot.parties.find((p) => p.id === id)?.n || "حساب محذوف";
    const selectedParty = snapshot.parties.find((p) => p.id === partyId);
    const sales = snapshot.docs.filter((d) => d.name === "المبيعات" && inRange(d.date) && (branchId === "all" || d.branchId === branchId));
    const salesReturns = snapshot.docs.filter((d) => d.name === "مرتجع مبيعات" && inRange(d.date) && (branchId === "all" || d.branchId === branchId));
    const netSales = sum(sales.map((d) => d.total)) - sum(salesReturns.map((d) => d.total));
    const costOfSales = sum(sales.flatMap((d) => d.cart.map((line) => line.q * line.cost))) - sum(salesReturns.flatMap((d) => d.cart.map((line) => line.q * line.cost)));
    const expenses = snapshot.expenses.filter((e) => !e.cancelledAt && inRange(e.date));
    const expenseTotal = sum(expenses.filter((e) => e.kind === "مصروف").map((e) => e.amount));
    const otherIncome = sum(expenses.filter((e) => e.kind === "إيراد").map((e) => e.amount));
    const journalBranch = (entry: ShopSnapshot["journalEntries"][number]) => entry.branchId ||
      snapshot.docs.find((doc) => doc.id === entry.sourceDocumentId)?.branchId ||
      snapshot.expenses.find((expense) => expense.id === entry.sourceDocumentId)?.branchId ||
      snapshot.vouchers.find((voucher) => voucher.id === entry.sourceDocumentId)?.branchId ||
      snapshot.cashierShifts.find((shift) => shift.id === entry.sourceDocumentId)?.branchId ||
      snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || activeBranches[0]?.id || "";
    const postedIncomeJournals = snapshot.journalEntries.filter((entry) =>
      entry.status === "تمت" && inRange(entry.date) &&
      (branchId === "all" || journalBranch(entry) === branchId)
    );
    const postedIncomeAccounts = new Map<string, { debit: number; credit: number }>();
    postedIncomeJournals.forEach((entry) => entry.lines.forEach((line) => {
      const code = String(line.account || "");
      if (!code.startsWith("4") && !code.startsWith("5")) return;
      const current = postedIncomeAccounts.get(code) || { debit: 0, credit: 0 };
      current.debit += Number(line.debit || 0);
      current.credit += Number(line.credit || 0);
      postedIncomeAccounts.set(code, current);
    }));
    const postedRevenue = sum(Array.from(postedIncomeAccounts.entries())
      .filter(([code]) => code.startsWith("4"))
      .map(([, values]) => values.credit - values.debit));
    const costOfSalesCodes = new Set(["5102", "5201", ...snapshot.financeAccounts
      .filter((account) => /تكلفة.*البضاعة|تكلفة المبيعات/i.test(account.name))
      .map((account) => account.code)]);
    const isPayrollJournalLine = (entry: ShopSnapshot["journalEntries"][number], line: ShopSnapshot["journalEntries"][number]["lines"][number]) =>
      entry.source === "استحقاق رواتب" || /استحقاق راتب|صرف مرتبات|مصروف الرواتب/i.test(String(line.note || ""));
    const postedCostOfSales = sum(postedIncomeJournals.flatMap((entry) => entry.lines
      .filter((line) => costOfSalesCodes.has(line.account) && !isPayrollJournalLine(entry, line))
      .map((line) => Number(line.debit || 0) - Number(line.credit || 0))));
    const postedOperatingExpenses = sum(postedIncomeJournals.flatMap((entry) => entry.lines
      .filter((line) => line.account.startsWith("5") && (!costOfSalesCodes.has(line.account) || isPayrollJournalLine(entry, line)))
      .map((line) => Number(line.debit || 0) - Number(line.credit || 0))));
    const postedGrossProfit = postedRevenue - postedCostOfSales;
    const postedNetIncome = postedGrossProfit - postedOperatingExpenses;
    const statementSourceDocs = snapshot.docs.filter((doc) =>
      (doc.name === "المبيعات" || doc.name === "مرتجع مبيعات") && doc.status !== "cancelled" && !doc.cancelledAt &&
      inRange(doc.date) && (branchId === "all" || doc.branchId === branchId)
    );
    const unpostedStatementDocs = statementSourceDocs.filter((doc) =>
      !snapshot.journalEntries.some((entry) => entry.id === "invoice-journal:" + doc.id)
    ).length;
    const unpostedStatementExpenses = expenses.filter((expense) =>
      (branchId === "all" || expense.branchId === branchId) &&
      !snapshot.journalEntries.some((entry) => entry.id === "expense-journal:" + expense.id)
    ).length;
    const inventoryRows = activeItems.flatMap((item) => (branchId === "all" ? activeBranches : activeBranches.filter((b) => b.id === branchId)).map((branch) => {
      const quantity = getItemStock(item, branch.id);
      return { item, branch, quantity, value: quantity * item.cost };
    }));
    const clientRows = snapshot.parties.filter((p) => p.c === 1 && !p.off && (!partyId || p.id === partyId) &&
      (branchId === "all" || !p.branchId || p.branchId === branchId) &&
      (!responsibleUserId || p.responsibleUserId === responsibleUserId) && (showAllAccounts || Number(p.bal || 0) !== 0));
    const supplierRows = snapshot.parties.filter((p) => p.c === 0 && !p.off && (!partyId || p.id === partyId) &&
      (branchId === "all" || !p.branchId || p.branchId === branchId));
    const ledgerParty = partyId ? snapshot.parties.find((p) => p.id === partyId &&
      (branchId === "all" || !p.branchId || p.branchId === branchId) &&
      (!responsibleUserId || p.responsibleUserId === responsibleUserId)) : undefined;
    const ledgerMoves = ledgerParty ? snapshot.partyLog.filter((m) => m.partyId === ledgerParty.id && inRange(m.date)).slice().sort((a,b) => a.date.localeCompare(b.date)) : [];
    const allPartyMoves = ledgerParty ? snapshot.partyLog.filter((m) => m.partyId === ledgerParty.id) : [];
    const openingBalance = ledgerParty ? Number(ledgerParty.bal || 0) - sum(allPartyMoves.map((m) => m.amount)) : 0;
    let runningBalance = openingBalance + sum(allPartyMoves.filter((m) => from && m.date < from).map((m) => m.amount));
    const ledgerRows = ledgerMoves.map((move) => {
      runningBalance += move.amount;
      return [move.date, move.type, move.id, move.amount > 0 ? fmt(move.amount) : "—", move.amount < 0 ? fmt(-move.amount) : "—", fmt(runningBalance)];
    });
    const agingCutoff = to ? new Date(to + "T23:59:59").getTime() : Date.now();
    const buildAgingRows = (partyType: 0 | 1, invoiceType: "المبيعات" | "المشتريات") => snapshot.parties
      .filter((party) => party.c === partyType && !party.off && party.bal > 0 && (branchId === "all" || !party.branchId || party.branchId === branchId))
      .map((party) => {
        const openDocs = snapshot.docs.filter((doc) => doc.name === invoiceType && doc.partyId === party.id &&
          doc.date <= (to || today()) && doc.pay === -1 && (branchId === "all" || (doc.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id) === branchId))
          .slice().sort((a,b) => a.date.localeCompare(b.date));
        let remaining = Number(party.bal || 0);
        const buckets = [0,0,0,0];
        for (const doc of openDocs) {
          if (remaining <= 0) break;
          const due = Math.min(remaining, Math.max(0, doc.total - Number(doc.paidAmount || 0)));
          if (!due) continue;
          const days = Math.max(0, Math.floor((agingCutoff - new Date(doc.date + "T00:00:00").getTime()) / 86400000));
          buckets[days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3] += due;
          remaining -= due;
        }
        if (remaining > 0) buckets[3] += remaining;
        return { party, buckets, total: sum(buckets) };
      }).filter((row) => !partyId || row.party.id === partyId);
    const agingRows = buildAgingRows(1, "المبيعات");
    const supplierAgingRows = buildAgingRows(0, "المشتريات");
    const hrReport = report.startsWith("hr_");
    const titleMap: Record<string,string> = {
      balance_sheet:"الميزانية العمومية", income_statement:"قائمة الدخل", account_ledger:"كشف حركة حساب", client_ledger:"كشف حساب العميل",
      client_aging:"أعمار ديون العملاء", supplier_aging:"أعمار ديون الموردين", supplier_ledger:"كشف حساب المورد",
      inventory_movement:"حركة المخزون التفصيلية", inventory_detailed:"تقييم المخزون (تفصيلي)",
      inventory_summary:"تقييم المخزون (ملخص)", trial_balance:"ميزان المراجعة", tax_report:"تقرير الضرائب",
      supplier_payments:"تقرير مدفوعات الموردين", customer_payments:"تقرير مدفوعات العملاء", sales_profit:"تقرير أرباح بيع المنتجات",
      purchases_summary:"تقرير المشتريات الملخص", purchases_detailed:"تقرير المشتريات التفصيلي",
      hr_contracts:"تقرير العقود", hr_hub:"تقارير الموارد البشرية", hr_employees:"تقرير الموظفين",
      hr_attendance:"تقرير الحضور", hr_salaries:"تقرير المرتبات", hr_leaves_summary:"ملخص تقارير الإجازات",
      hr_leaves_detailed:"تفاصيل تقارير الإجازات", hr_leave_balances:"تقرير أرصدة الإجازات",
      hr_advances_summary:"ملخص تقرير السلف", hr_advances_detailed:"تفاصيل تقرير السلف"
    };
    const title = titleMap[report] || "التقارير";
    let headers: string[] = [];
    let rows: ReactNode = [];
    let summary: Array<[string,string | number]> = [];
    let csvRows: Array<Array<string | number>> = [];
    if (report === "sales_profit") {
      const salesDocs = snapshot.docs.filter((doc) => doc.name === "المبيعات" && inRange(doc.date) &&
        (branchId === "all" || (doc.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id) === branchId));
      const returnDocs = snapshot.docs.filter((doc) => doc.name === "مرتجع مبيعات" && inRange(doc.date) &&
        (branchId === "all" || (doc.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id) === branchId));
      const returnsByInvoice = new Map<string,{amount:number;cost:number}>();
      returnDocs.forEach((doc) => { if (!doc.refId) return; const old = returnsByInvoice.get(doc.refId) || {amount:0,cost:0}; old.amount += Math.max(0,Number(doc.total||0)-Number(doc.taxAmount||0)); old.cost += sum(doc.cart.map((line)=>Number(line.q||0)*Number(line.cost||0))); returnsByInvoice.set(doc.refId,old); });
      const values = salesDocs.map((doc) => {
        const returned = returnsByInvoice.get(doc.id) || {amount:0,cost:0};
        const net = Math.max(0,Number(doc.total||0)-Number(doc.taxAmount||0)-returned.amount);
        const cost = Math.max(0,sum(doc.cart.map((line)=>Number(line.q||0)*Number(line.cost||0)))-returned.cost);
        return {doc,net,cost,profit:net-cost};
      });
      headers = ["رقم الفاتورة","التاريخ","النوع","العميل","الفرع","الإجمالي بدون الضرائب","التكلفة","الربح"];
      rows = values.map((value)=><tr key={value.doc.id}><td>{value.doc.code||value.doc.id.slice(-8)}</td><td>{dateText(value.doc.date)}</td><td>فاتورة مبيعات</td><td>{partyName(value.doc.partyId)}</td><td>{branchName(value.doc.branchId)}</td><td>{fmt(value.net)}</td><td>{fmt(value.cost)}</td><td>{fmt(value.profit)}</td></tr>);
      csvRows = values.map((value)=>[value.doc.code||value.doc.id,value.doc.date,"فاتورة مبيعات",partyName(value.doc.partyId),branchName(value.doc.branchId),value.net,value.cost,value.profit]);
      const grossSales = sum(salesDocs.map((doc)=>Math.max(0,Number(doc.total||0)-Number(doc.taxAmount||0))));
      const grossReturns = sum(returnDocs.map((doc)=>Math.max(0,Number(doc.total||0)-Number(doc.taxAmount||0))));
      const netSalesValue = grossSales-grossReturns;
      const netCostValue = sum(salesDocs.flatMap((doc)=>doc.cart.map((line)=>line.q*line.cost)))-sum(returnDocs.flatMap((doc)=>doc.cart.map((line)=>line.q*line.cost)));
      summary = [["عدد فواتير المبيعات",salesDocs.length],["المبيعات بدون الضرائب",fmt(grossSales)],["المرتجعات بدون الضرائب",fmt(grossReturns)],["صافي المبيعات",fmt(netSalesValue)],["التكلفة بعد المرتجعات",fmt(netCostValue)],["إجمالي الربح",fmt(netSalesValue-netCostValue)]];
    } else if (report === "purchases_summary" || report === "purchases_detailed") {
      const purchaseDocs = snapshot.docs.filter((doc)=>doc.name==="المشتريات"&&inRange(doc.date)&&(branchId==="all"||(doc.branchId||snapshot.branches.find((branch)=>branch.primary&&!branch.off)?.id)===branchId));
      const returnDocs = snapshot.docs.filter((doc)=>doc.name==="مرتجع مشتريات"&&inRange(doc.date)&&(branchId==="all"||(doc.branchId||snapshot.branches.find((branch)=>branch.primary&&!branch.off)?.id)===branchId));
      const purchaseTotal = sum(purchaseDocs.map((doc)=>Math.max(0,Number(doc.total||0)-Number(doc.taxAmount||0))));
      const returnTotal = sum(returnDocs.map((doc)=>Math.max(0,Number(doc.total||0)-Number(doc.taxAmount||0))));
      if(report==="purchases_summary"){
        headers=["البيان","عدد المستندات","القيمة بدون الضرائب"];
        rows=<><tr><td>المشتريات</td><td>{purchaseDocs.length}</td><td>{fmt(purchaseTotal)}</td></tr><tr><td>مرتجعات المشتريات</td><td>{returnDocs.length}</td><td>{fmt(returnTotal)}</td></tr><tr className="erp-total-row"><td>صافي المشتريات</td><td>{purchaseDocs.length+returnDocs.length}</td><td>{fmt(purchaseTotal-returnTotal)}</td></tr></>;
        csvRows=[["المشتريات",purchaseDocs.length,purchaseTotal],["مرتجعات المشتريات",returnDocs.length,returnTotal],["صافي المشتريات",purchaseDocs.length+returnDocs.length,purchaseTotal-returnTotal]];
      } else {
        const values=[...purchaseDocs.map((doc)=>({...doc,reportType:"مشتريات"})),...returnDocs.map((doc)=>({...doc,reportType:"مرتجع مشتريات"}))].sort((a,b)=>a.date.localeCompare(b.date));
        headers=["رقم المستند","التاريخ","النوع","المورد","الفرع","الإجمالي بدون الضرائب","الضريبة"];
        rows=values.map((doc)=><tr key={doc.id}><td>{doc.code||doc.id.slice(-8)}</td><td>{dateText(doc.date)}</td><td>{doc.reportType}</td><td>{partyName(doc.partyId)}</td><td>{branchName(doc.branchId)}</td><td>{fmt(Number(doc.total||0)-Number(doc.taxAmount||0))}</td><td>{fmt(Number(doc.taxAmount||0))}</td></tr>);
        csvRows=values.map((doc)=>[doc.code||doc.id,doc.date,doc.reportType,partyName(doc.partyId),branchName(doc.branchId),Number(doc.total||0)-Number(doc.taxAmount||0),Number(doc.taxAmount||0)]);
      }
      summary=[["عدد فواتير الشراء",purchaseDocs.length],["قيمة المشتريات بدون الضرائب",fmt(purchaseTotal)],["عدد مرتجعات الشراء",returnDocs.length],["قيمة المرتجعات",fmt(returnTotal)],["صافي المشتريات",fmt(purchaseTotal-returnTotal)]];
    } else if (report === "customer_payments" || report === "supplier_payments") {
      const customerReport=report==="customer_payments";
      const expectedPartyType=customerReport?1:0;
      const acceptedTypes=customerReport?["قبض من عميل","رد لعميل"]:["صرف لمورد"];
      const vouchers=snapshot.vouchers.filter((voucher)=>!voucher.off&&!voucher.cancelledAt&&acceptedTypes.includes(voucher.type)&&inRange(voucher.date)&&
        (!partyId||voucher.partyId===partyId)&&snapshot.parties.some((party)=>party.id===voucher.partyId&&party.c===expectedPartyType&&
        (branchId==="all"||!party.branchId||party.branchId===branchId)));
      headers=["رقم السند","التاريخ","النوع","العميل / المورد","الحساب / الخزينة","المبلغ","البيان"];
      rows=vouchers.map((voucher)=><tr key={voucher.id}><td>{voucher.code||voucher.id.slice(-8)}</td><td>{dateText(voucher.date)}</td><td>{voucher.type}</td><td>{partyName(voucher.partyId)}</td><td>{voucher.treasuryName||voucher.parts.map((part,index)=>Number(part)>0?ACCOUNTS[index]:"").filter(Boolean).join("، ")||"—"}</td><td>{fmt(sum(voucher.parts.map(Number)))}</td><td>{voucher.note||"—"}</td></tr>);
      csvRows=vouchers.map((voucher)=>[voucher.code||voucher.id,voucher.date,voucher.type,partyName(voucher.partyId),voucher.treasuryName||voucher.parts.map((part,index)=>Number(part)>0?ACCOUNTS[index]:"").filter(Boolean).join("، "),sum(voucher.parts.map(Number)),voucher.note||""]);
      summary=[["عدد السندات",vouchers.length],["إجمالي المبالغ",fmt(sum(vouchers.map((voucher)=>sum(voucher.parts.map(Number)))))],["عدد الأطراف",new Set(vouchers.map((voucher)=>voucher.partyId)).size]];
    } else if (report === "account_ledger") {
      const cashCodes=["1101","1102","1103"];
      const primaryBranchId = snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || activeBranches[0]?.id || "";
      const allMovements=[
        ...(snapshot.ledger||[]).filter((entry)=>branchId==="all"||(entry.branchId||primaryBranchId)===branchId)
          .map((entry)=>({id:entry.id,date:entry.date,number:entry.id,source:"حركة خزينة",description:entry.text,account:cashCodes[entry.a],debit:Math.max(0,entry.amount),credit:Math.max(0,-entry.amount)})).filter((entry)=>Boolean(entry.account)),
        ...(snapshot.journalEntries||[]).filter((entry)=>entry.status==="تمت"&&(branchId==="all"||journalBranch(entry)===branchId))
          .flatMap((entry)=>entry.lines.filter((line)=>!cashCodes.includes(line.account)).map((line,index)=>({id:entry.id+"-"+index,date:entry.date,number:entry.no,source:entry.source,description:line.note||entry.description,account:line.account,debit:Number(line.debit||0),credit:Number(line.credit||0)})))
      ];
      const values=allMovements.filter((entry)=>entry.account===accountCode).sort((a,b)=>a.date.localeCompare(b.date)||a.number.localeCompare(b.number));
      if(!accountCode){
        headers=["الحساب","التاريخ","رقم القيد","المصدر","البيان","مدين","دائن","الرصيد"];
        rows=<tr><td colSpan={8} className="erp-empty">اختر الحساب لعرض حركاته.</td></tr>;
      }else{
        const cashIndex=cashCodes.indexOf(accountCode);
        const cashOpening=cashIndex>=0&&branchId==="all"?Number(snapshot.balances[cashIndex]||0)-sum((snapshot.ledger||[]).filter((entry)=>entry.a===cashIndex).map((entry)=>entry.amount)):0;
        let balance=cashOpening+sum(values.filter((entry)=>from&&entry.date<from).map((entry)=>entry.debit-entry.credit));
        const periodValues=values.filter((entry)=>inRange(entry.date));
        headers=["التاريخ","رقم القيد","المصدر","البيان","مدين","دائن","الرصيد"];
        rows=periodValues.map((entry)=>{
          balance+=entry.debit-entry.credit;
          csvRows.push([entry.date,entry.number,entry.source,entry.description,entry.debit,entry.credit,balance]);
          return <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.number}</td><td>{entry.source}</td><td>{entry.description}</td><td>{fmt(entry.debit)}</td><td>{fmt(entry.credit)}</td><td>{fmt(balance)}</td></tr>;
        });
        summary=[["الحساب",(snapshot.financeAccounts||[]).find((entry)=>entry.code===accountCode)?.name||ACCOUNTS[cashIndex]||accountCode],["عدد الحركات",periodValues.length],["الرصيد الافتتاحي",fmt(cashOpening+sum(values.filter((entry)=>from&&entry.date<from).map((entry)=>entry.debit-entry.credit)))],["صافي حركة الفترة",fmt(sum(periodValues.map((entry)=>entry.debit-entry.credit)))],["الرصيد الختامي",fmt(balance)]];
      }
    } else if (report === "trial_balance") {
      const postedEntries = (snapshot.journalEntries || []).filter((entry) =>
        entry.status === "تمت" && (branchId === "all" || journalBranch(entry) === branchId)
      );
      const cashCodes = ["1101", "1102", "1103"];
      const primaryBranchId = snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || activeBranches[0]?.id || "";
      const cashMovements = (snapshot.ledger || []).filter((entry) =>
        branchId === "all" || (entry.branchId || primaryBranchId) === branchId
      ).map((entry) => ({
        account: cashCodes[entry.a], date: entry.date,
        debit: Math.max(0, Number(entry.amount) || 0),
        credit: Math.max(0, -(Number(entry.amount) || 0))
      })).filter((line) => Boolean(line.account));
      const nonCashJournalMovements = postedEntries.flatMap((entry) => entry.lines
        .filter((line) => !cashCodes.includes(line.account))
        .map((line) => ({ account: line.account, date: entry.date, debit: Number(line.debit) || 0, credit: Number(line.credit) || 0 })));
      const allMovements = [...cashMovements, ...nonCashJournalMovements];
      const activeLeafAccounts = (snapshot.financeAccounts || []).filter((account) =>
        account.active && !(snapshot.financeAccounts || []).some((child) => child.parent === account.code && child.active));
      const balances = activeLeafAccounts.map((account) => {
        const movements = allMovements.filter((line) => line.account === account.code);
        const cashIndex = cashCodes.indexOf(account.code);
        const startingBalance = cashIndex >= 0 && branchId === "all"
          ? Number(snapshot.balances[cashIndex] || 0) - sum((snapshot.ledger || []).filter((entry) => entry.a === cashIndex).map((entry) => Number(entry.amount) || 0))
          : 0;
        const opening = startingBalance + sum(movements.filter((line) => from && line.date < from).map((line) => line.debit - line.credit));
        const period = movements.filter((line) => inRange(line.date));
        const debit = sum(period.map((line) => line.debit));
        const credit = sum(period.map((line) => line.credit));
        const closing = opening + debit - credit;
        return { account, opening, debit, credit, closing };
      }).filter((row) => row.opening !== 0 || row.debit !== 0 || row.credit !== 0 || row.closing !== 0);
      const debitSide = (value: number) => value > 0 ? value : 0;
      const creditSide = (value: number) => value < 0 ? -value : 0;
      headers = ["كود الحساب", "الحساب", "افتتاحي مدين", "افتتاحي دائن", "حركة مدين", "حركة دائن", "ختامي مدين", "ختامي دائن"];
      rows = balances.map(({ account, opening, debit, credit, closing }) => <tr key={account.code}>
        <td>{account.code}</td><td>{account.name}</td><td>{fmt(debitSide(opening))}</td><td>{fmt(creditSide(opening))}</td>
        <td>{fmt(debit)}</td><td>{fmt(credit)}</td><td>{fmt(debitSide(closing))}</td><td>{fmt(creditSide(closing))}</td>
      </tr>);
      csvRows = balances.map(({ account, opening, debit, credit, closing }) => [account.code, account.name, debitSide(opening), creditSide(opening), debit, credit, debitSide(closing), creditSide(closing)]);
      summary = [
        ["عدد الحسابات ذات الحركة", balances.length],
        ["إجمالي المدين خلال الفترة", fmt(sum(balances.map((row) => row.debit)))],
        ["إجمالي الدائن خلال الفترة", fmt(sum(balances.map((row) => row.credit)))],
        ["فرق حركة الفترة", fmt(sum(balances.map((row) => row.debit - row.credit)))]
      ];
    } else if (report === "tax_report") {
      const taxDocs = snapshot.docs.filter((doc) =>
        ["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"].includes(doc.name) &&
        !doc.cancelledAt && doc.status !== "cancelled" && inRange(doc.date) &&
        (branchId === "all" || (doc.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id) === branchId) &&
        Number(doc.taxAmount || 0) > 0);
      const salesTax = sum(taxDocs.filter((doc) => doc.name === "المبيعات").map((doc) => Number(doc.taxAmount || 0)));
      const salesReturnTax = sum(taxDocs.filter((doc) => doc.name === "مرتجع مبيعات").map((doc) => Number(doc.taxAmount || 0)));
      const purchaseTax = sum(taxDocs.filter((doc) => doc.name === "المشتريات").map((doc) => Number(doc.taxAmount || 0)));
      const purchaseReturnTax = sum(taxDocs.filter((doc) => doc.name === "مرتجع مشتريات").map((doc) => Number(doc.taxAmount || 0)));
      const taxImpact = (doc: ShopSnapshot["docs"][number]) => ["مرتجع مبيعات", "مرتجع مشتريات"].includes(doc.name) ? -Number(doc.taxAmount || 0) : Number(doc.taxAmount || 0);
      headers = ["رقم المستند", "التاريخ", "النوع", "الطرف", "إجمالي المستند", "قيمة الضريبة", "أثر الضريبة"];
      rows = taxDocs.map((doc) => <tr key={doc.id}>
        <td>{doc.code || doc.id.slice(-8)}</td><td>{dateText(doc.date)}</td><td>{doc.name}</td><td>{partyName(doc.partyId)}</td>
        <td>{fmt(doc.total)}</td><td>{fmt(Number(doc.taxAmount || 0))}</td><td>{fmt(taxImpact(doc))}</td>
      </tr>);
      csvRows = taxDocs.map((doc) => [doc.code || doc.id, doc.date, doc.name, partyName(doc.partyId), doc.total, Number(doc.taxAmount || 0), taxImpact(doc)]);
      summary = [
        ["ضريبة المبيعات بعد مرتجعاتها", fmt(salesTax - salesReturnTax)],
        ["ضريبة المشتريات بعد مرتجعاتها", fmt(purchaseTax - purchaseReturnTax)],
        ["صافي الفرق الاسترشادي", fmt((salesTax - salesReturnTax) - (purchaseTax - purchaseReturnTax))],
        ["المستندات ذات الضريبة", taxDocs.length]
      ];
    } else if (report === "supplier_payments") {
      const supplierIds = new Set(snapshot.parties.filter((party) => party.c === 0 && !party.off).map((party) => party.id));
      const vouchers = snapshot.vouchers.filter((voucher) =>
        voucher.type === "صرف لمورد" && !voucher.off && !voucher.cancelledAt &&
        supplierIds.has(voucher.partyId) && inRange(voucher.date));
      headers = ["رقم السند", "التاريخ", "المورد", "الحساب / الخزينة", "المبلغ", "البيان"];
      rows = vouchers.map((voucher) => <tr key={voucher.id}>
        <td>{voucher.code || voucher.id.slice(-8)}</td><td>{dateText(voucher.date)}</td>
        <td>{partyName(voucher.partyId)}</td><td>{voucher.treasuryName || (voucher.parts.map((part, index) => Number(part) > 0 ? ACCOUNTS[index] : "").filter(Boolean).join("، ") || "—")}</td>
        <td>{fmt(sum(voucher.parts.map(Number)))}</td><td>{voucher.note || "—"}</td>
      </tr>);
      csvRows = vouchers.map((voucher) => [voucher.code || voucher.id, voucher.date, partyName(voucher.partyId),
        voucher.treasuryName || voucher.parts.map((part, index) => Number(part) > 0 ? ACCOUNTS[index] : "").filter(Boolean).join("، "),
        sum(voucher.parts.map(Number)), voucher.note || ""]);
      summary = [["عدد سندات الصرف", vouchers.length], ["إجمالي مدفوعات الموردين", fmt(sum(vouchers.map((voucher) => sum(voucher.parts.map(Number))))) ]];
    } else if (report === "hr_employees") {
      const records = snapshot.hrms.employees.filter((employee) => (branchId === "all" || employee.branchId === branchId) &&
        (employeeFilter === "all" || employee.id === employeeFilter) && (departmentFilter === "all" || String(employee.department||"") === departmentFilter));
      headers = ["كود الموظف", "اسم الموظف", "القسم", "المسمى الوظيفي", "الفرع", "الهاتف", "تاريخ التعيين", "الراتب الأساسي", "الحالة"];
      rows = records.map((employee) => <tr key={employee.id}>
        <td>{String(employee.code || "—")}</td><td>{String(employee.name || "—")}</td><td>{String(employee.department || "—")}</td>
        <td>{String(employee.jobTitle || "—")}</td><td>{branchName(employee.branchId)}</td><td>{String(employee.phone || "—")}</td>
        <td>{String(employee.hireDate || "—")}</td><td>{fmt(Number(employee.basicSalary || 0))}</td><td>{String(employee.status || "—")}</td>
      </tr>);
      csvRows = records.map((employee) => [String(employee.code || ""), String(employee.name || ""), String(employee.department || ""),
        String(employee.jobTitle || ""), branchName(employee.branchId), String(employee.phone || ""),
        String(employee.hireDate || ""), Number(employee.basicSalary || 0), String(employee.status || "")]);
      summary = [["عدد الموظفين", records.length], ["الموظفون النشطون", records.filter((employee) => employee.status !== "موقوف").length],
        ["إجمالي الرواتب الأساسية", fmt(sum(records.map((employee) => Number(employee.basicSalary || 0))))]];
    } else if (report === "income_statement") {
      headers = ["البند","الإجمالي"];
      rows = <>
        <tr><td>صافي الإيرادات المرحلة</td><td>{fmt(postedRevenue)}</td></tr>
        <tr><td>تكلفة البضاعة المباعة</td><td>{fmt(postedCostOfSales)}</td></tr>
        <tr><td>مجمل الربح</td><td>{fmt(postedGrossProfit)}</td></tr>
        <tr><td>المصروفات التشغيلية الأخرى</td><td>{fmt(postedOperatingExpenses)}</td></tr>
        <tr className="erp-total-row"><td>صافي ربح / خسارة الفترة</td><td>{fmt(postedNetIncome)}</td></tr>
      </>;
      csvRows = [["صافي الإيرادات المرحلة",postedRevenue],["تكلفة البضاعة المباعة",postedCostOfSales],["مجمل الربح",postedGrossProfit],["المصروفات التشغيلية الأخرى",postedOperatingExpenses],["صافي ربح / خسارة الفترة",postedNetIncome]];
      summary = [["صافي الإيرادات",fmt(postedRevenue)],["تكلفة المبيعات",fmt(postedCostOfSales)],["مجمل الربح",fmt(postedGrossProfit)],["صافي النتيجة",fmt(postedNetIncome)]];
    } else if (report === "balance_sheet") {
      const cutoff = to || today();
      const primaryBranch = snapshot.branches.find((entry) => entry.primary && !entry.off)?.id || activeBranches[0]?.id || "";
      const selectedJournals = snapshot.journalEntries.filter((entry) =>
        entry.status === "تمت" && entry.date <= cutoff && (branchId === "all" || journalBranch(entry) === branchId)
      );
      const accountBalances = new Map<string, number>();
      selectedJournals.forEach((entry) => entry.lines.forEach((line) => {
        accountBalances.set(line.account, (accountBalances.get(line.account) || 0) + Number(line.debit || 0) - Number(line.credit || 0));
      }));
      const cashCodes = ["1101", "1102", "1103"];
      const cashAtDate = cashCodes.map((_, index) => {
        const current = Number(snapshot.balances[index] || 0);
        const movements = snapshot.ledger.filter((entry) => entry.a === index);
        if (branchId === "all") {
          return current - sum(movements.filter((entry) => entry.date > cutoff).map((entry) => entry.amount));
        }
        const opening = branchId === primaryBranch
          ? current - sum(movements.map((entry) => entry.amount))
          : 0;
        return opening + sum(movements.filter((entry) =>
          (entry.branchId || primaryBranch) === branchId && entry.date <= cutoff
        ).map((entry) => entry.amount));
      });
      const cash = sum(cashAtDate);
      const partyBalancesAtDate = (partyType: 0 | 1) => snapshot.parties
        .filter((party) => party.c === partyType && !party.off)
        .map((party) => {
          const partyBranch = String(party.branchId || primaryBranch);
          const allMoves = snapshot.partyLog.filter((move) => move.partyId === party.id);
          const branchOpening = Number(party.balancesByBranch?.[partyBranch] ?? (partyBranch === primaryBranch ? party.bal || 0 : 0)) -
            sum(allMoves.filter((move) => (move.branchId || partyBranch) === partyBranch).map((move) => move.amount));
          if (branchId === "all") {
            return Number(party.bal || 0) - sum(allMoves.filter((move) => move.date > cutoff).map((move) => move.amount));
          }
          if (party.balancesByBranch && Object.keys(party.balancesByBranch).length) {
            const opening = Number(party.balancesByBranch[branchId] || 0) -
              sum(allMoves.filter((move) => (move.branchId || partyBranch) === branchId).map((move) => move.amount));
            return opening + sum(allMoves.filter((move) => (move.branchId || partyBranch) === branchId && move.date <= cutoff).map((move) => move.amount));
          }
          if (partyBranch !== branchId) return 0;
          return branchOpening + sum(allMoves.filter((move) => (move.branchId || partyBranch) === branchId && move.date <= cutoff).map((move) => move.amount));
        });
      const customerBalances = partyBalancesAtDate(1);
      const supplierBalances = partyBalancesAtDate(0);
      const receivables = sum(customerBalances.map((value) => Math.max(0, value)));
      const customerCredits = sum(customerBalances.map((value) => Math.max(0, -value)));
      const payables = sum(supplierBalances.map((value) => Math.max(0, value)));
      const supplierAdvances = sum(supplierBalances.map((value) => Math.max(0, -value)));
      const stockValue = sum(inventoryRows.map((row) => {
        const laterMovements = snapshot.stockLog.filter((move) =>
          move.itemId === row.item.id && move.branchId === row.branch.id && move.date > cutoff
        );
        const historicalQuantity = Math.max(0, row.quantity - sum(laterMovements.map((move) => Number(move.quantity || 0))));
        return historicalQuantity * Number(row.item.cost || 0);
      }));
      const otherAssets = sum(Array.from(accountBalances.entries())
        .filter(([code]) => code.startsWith("1") && !cashCodes.includes(code) && !["1201", "1202"].includes(code))
        .map(([, balance]) => balance));
      const otherLiabilities = sum(Array.from(accountBalances.entries())
        .filter(([code]) => code.startsWith("2") && code !== "2101")
        .map(([, balance]) => -balance));
      const capitalAndReserves = sum(Array.from(accountBalances.entries())
        .filter(([code]) => code.startsWith("3"))
        .map(([, balance]) => -balance));
      const accumulatedResult = sum(Array.from(accountBalances.entries())
        .filter(([code]) => code.startsWith("4"))
        .map(([, balance]) => -balance)) - sum(Array.from(accountBalances.entries())
        .filter(([code]) => code.startsWith("5"))
        .map(([, balance]) => balance));
      const assetTotal = cash + receivables + supplierAdvances + stockValue + otherAssets;
      const liabilityTotal = payables + customerCredits + otherLiabilities;
      const equityTotal = capitalAndReserves + accumulatedResult;
      const balanceDifference = Math.round((assetTotal - liabilityTotal - equityTotal) * 100) / 100;
      const accountName = (code: string, fallback: string) => snapshot.financeAccounts.find((entry) => entry.code === code)?.name || fallback;
      headers = ["الحساب","الأصول","الخصوم وحقوق الملكية"];
      rows = <>
        <tr><td>النقدية والبنوك والمحافظ</td><td>{fmt(cash)}</td><td>—</td></tr>
        <tr><td>العملاء المدينون (أرصدة تشغيلية)</td><td>{fmt(receivables)}</td><td>—</td></tr>
        <tr><td>المخزون بالتكلفة الحالية مع عكس الحركات اللاحقة</td><td>{fmt(stockValue)}</td><td>—</td></tr>
        {Array.from(accountBalances.entries()).filter(([code]) => code.startsWith("1") && !cashCodes.includes(code) && !["1201","1202"].includes(code)).map(([code,balance]) => <tr key={"asset-"+code}><td>{accountName(code,"أصل "+code)}</td><td>{fmt(balance)}</td><td>—</td></tr>)}
        <tr className="erp-total-row"><td>إجمالي الأصول</td><td>{fmt(assetTotal)}</td><td>—</td></tr>
        <tr><td>الموردون الدائنون (أرصدة تشغيلية)</td><td>—</td><td>{fmt(payables)}</td></tr>
        <tr><td>أرصدة دائنة للعملاء</td><td>—</td><td>{fmt(customerCredits)}</td></tr>
        <tr><td>دفعات مقدمة للموردين</td><td>{fmt(supplierAdvances)}</td><td>—</td></tr>
        {Array.from(accountBalances.entries()).filter(([code]) => code.startsWith("2") && code !== "2101").map(([code,balance]) => <tr key={"liability-"+code}><td>{accountName(code,"التزام "+code)}</td><td>—</td><td>{fmt(-balance)}</td></tr>)}
        <tr><td>رأس المال والاحتياطيات</td><td>—</td><td>{fmt(capitalAndReserves)}</td></tr>
        <tr><td>نتيجة الفترات المرحلة حتى التاريخ المحدد</td><td>—</td><td>{fmt(accumulatedResult)}</td></tr>
        <tr className="erp-total-row"><td>إجمالي الخصوم وحقوق الملكية</td><td>—</td><td>{fmt(liabilityTotal + equityTotal)}</td></tr>
        <tr><td>فرق الأرصدة غير المسوّى</td><td>{balanceDifference > 0 ? fmt(balanceDifference) : "—"}</td><td>{balanceDifference < 0 ? fmt(-balanceDifference) : "—"}</td></tr>
      </>;
      csvRows = [
        ["النقدية والبنوك والمحافظ",cash,0],["العملاء المدينون",receivables,0],["دفعات مقدمة للموردين",supplierAdvances,0],["المخزون",stockValue,0],
        ...Array.from(accountBalances.entries()).filter(([code]) => code.startsWith("1") && !cashCodes.includes(code) && !["1201","1202"].includes(code)).map(([code,balance]) => [accountName(code,"أصل "+code),balance,0]),
        ["الموردون الدائنون",0,payables],["أرصدة دائنة للعملاء",0,customerCredits],
        ...Array.from(accountBalances.entries()).filter(([code]) => code.startsWith("2") && code !== "2101").map(([code,balance]) => [accountName(code,"التزام "+code),0,-balance]),
        ["رأس المال والاحتياطيات",0,capitalAndReserves],["نتيجة الفترات المرحلة",0,accumulatedResult],
        ["فرق الأرصدة غير المسوّى",Math.max(0,balanceDifference),Math.max(0,-balanceDifference)]
      ];
      summary = [["إجمالي الأصول",fmt(assetTotal)],["إجمالي الخصوم",fmt(liabilityTotal)],["حقوق الملكية ونتيجة الفترات",fmt(equityTotal)],["فرق التوازن",fmt(balanceDifference)]];
    } else if (report === "client_ledger" || report === "supplier_ledger") {
      headers = ["التاريخ","الوصف","رقم الحركة","مدين / زيادة","دائن / نقص","الرصيد"];
      rows = ledgerParty
        ? <>{<tr><td colSpan={5}>الرصيد الافتتاحي المستنتج</td><td>{fmt(openingBalance + sum(allPartyMoves.filter((m) => from && m.date < from).map((m) => m.amount)))}</td></tr>}{ledgerRows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</>
        : <tr><td colSpan={6} className="erp-empty">اختر حسابًا لعرض كشف الحساب.</td></tr>;
      csvRows = ledgerRows;
      summary = [[ledgerParty ? ledgerParty.n : "الحساب",""+(ledgerParty ? fmt(ledgerParty.bal) : "اختر حسابًا لعرض كشفه")],["عدد الحركات",ledgerMoves.length]];
    } else if (report === "client_aging" || report === "supplier_aging") {
      const agingValues = report === "supplier_aging" ? supplierAgingRows : agingRows;
      const partnerLabel = report === "supplier_aging" ? "المورد" : "العميل";
      headers = [partnerLabel,"0–30 يوم","31–60 يوم","61–90 يوم","أكثر من 90 يوم","الإجمالي"];
      rows = agingValues.map((r)=><tr key={r.party.id}><td>{r.party.n}</td>{r.buckets.map((v,i)=><td key={i}>{fmt(v)}</td>)}<td>{fmt(r.total)}</td></tr>);
      csvRows = agingValues.map((r)=>[r.party.n,...r.buckets,r.total]);
      summary = [["عدد الحسابات",agingValues.length],["إجمالي الديون",fmt(sum(agingValues.map((r)=>r.total)))]];
    } else if (report === "inventory_movement") {
      const movements = snapshot.stockLog || [];
      const groups = new Map<string,typeof movements>();
      movements.forEach((entry)=>{const key=entry.itemId+"::"+entry.branchId;const group=groups.get(key)||[];group.push(entry);groups.set(key,group);});
      const afterById = new Map<string,number>();
      groups.forEach((entries)=>{
        const first=entries[0]; const item=snapshot.items.find((row)=>row.id===first.itemId);
        let balance=(item?getItemStock(item,first.branchId):0)-sum(entries.map((entry)=>Number(entry.quantity||0)));
        entries.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).forEach((entry)=>{balance+=Number(entry.quantity||0);afterById.set(entry.id,balance);});
      });
      const values=movements.filter((entry)=>inRange(entry.date)&&(branchId==="all"||entry.branchId===branchId)).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
      headers=["العملية المخزنية","المرجع","التاريخ","المنتج","الفرع","الكمية","الكمية بعد","القيمة"];
      rows=values.map((entry)=><tr key={entry.id}><td>{entry.type}</td><td>{entry.sourceDocumentId||entry.id}</td><td>{dateText(entry.date)}</td><td>{snapshot.items.find((item)=>item.id===entry.itemId)?.n||"منتج محذوف"}</td><td>{branchName(entry.branchId)}</td><td className={entry.quantity>=0?"erp-positive":"erp-negative"}>{entry.quantity}</td><td>{afterById.get(entry.id)??"—"}</td><td>{fmt(Math.abs(Number(entry.quantity||0)*Number(entry.unitCost||0)))}</td></tr>);
      csvRows=values.map((entry)=>[entry.type,entry.sourceDocumentId||entry.id,entry.date,snapshot.items.find((item)=>item.id===entry.itemId)?.n||"منتج محذوف",branchName(entry.branchId),entry.quantity,afterById.get(entry.id)??"",Math.abs(Number(entry.quantity||0)*Number(entry.unitCost||0))]);
      summary=[["عدد الحركات",values.length],["إجمالي الوارد",sum(values.filter((entry)=>entry.quantity>0).map((entry)=>entry.quantity))],["إجمالي المنصرف",sum(values.filter((entry)=>entry.quantity<0).map((entry)=>-entry.quantity))],["قيمة الحركات بالتكلفة",fmt(sum(values.map((entry)=>Math.abs(entry.quantity*entry.unitCost))))]];
    } else if (report === "inventory_detailed" || report === "inventory_summary") {
      const grouped = new Map<string,{name:string;quantity:number;value:number;count:number}>();
      inventoryRows.forEach((r)=>{const old=grouped.get(r.item.id)||{name:r.item.n,quantity:0,value:0,count:0};old.quantity+=r.quantity;old.value+=r.value;old.count+=1;grouped.set(r.item.id,old);});
      const values = report === "inventory_summary" ? Array.from(grouped.values()) : inventoryRows.map((r)=>({name:r.item.n+" · "+r.branch.n,quantity:r.quantity,value:r.value,count:1}));
      headers = ["المنتج / الفرع","الكمية","متوسط التكلفة","قيمة المخزون"];
      rows = values.map((r,i)=><tr key={i}><td>{r.name}</td><td>{r.quantity}</td><td>{fmt(r.quantity ? r.value/r.quantity : 0)}</td><td>{fmt(r.value)}</td></tr>);
      csvRows = values.map((r)=>[r.name,r.quantity,r.quantity?r.value/r.quantity:0,r.value]);
      summary = [["عدد السجلات",values.length],["إجمالي الكمية",sum(values.map((r)=>r.quantity))],["قيمة المخزون",fmt(sum(values.map((r)=>r.value)))]];
    } else if (report === "hr_hub") {
      const hrCards = [
        ["تقرير الموظفين","بيانات الموظفين والأقسام والفروع والرواتب الأساسية.","hr_employees"],
        ["تقرير الحضور","حضور الموظفين حسب الفترة والأقسام والفروع.","hr_attendance"],
        ["تقرير المرتبات","المرتبات المدفوعة حسب الموظف والفرع والشهر أو السنة.","hr_salaries"],
        ["تقارير الإجازات","إجازات الموظفين حسب النوع والفرع والقسم.","hr_leaves"],
        ["تقرير استخدام الإجازات","الأيام المعتمدة والمعلقة لكل موظف؛ الاستحقاق السنوي يحتاج إعداد سياسة منفصلة.","hr_leave_balances"],
        ["تقرير السلف","سلف الموظفين والمسدد منها في تاريخ معين ومرتب خلال فترة.","hr_advances"]
      ] as const;
      rows = <>{hrCards.map(([name,desc,key])=><tr key={key}><td><b>{name}</b><div className="erp-muted">{desc}</div></td><td>{key === "hr_leaves" || key === "hr_advances" ? <><Action kind="secondary" onClick={()=>setReport(key + "_summary")}>ملخص</Action> <Action kind="secondary" onClick={()=>setReport(key + "_detailed")}>تفصيلي</Action></> : <Action kind="secondary" onClick={()=>setReport(key)}>عرض التقرير</Action>}</td></tr>)}</>;
      headers = ["التقرير","الإجراء"];
    } else if (hrReport) {
      const hr = snapshot.hrms;
      const employeeFor = (id: string) => hr.employees.find((employee) => employee.id === id);
      const employeeInBranch = (id: string) => {
        const employee = employeeFor(id);
        return Boolean(employee) && (branchId === "all" || employee?.branchId === branchId) &&
          (employeeFilter === "all" || employee?.id === employeeFilter) &&
          (departmentFilter === "all" || String(employee?.department || "") === departmentFilter);
      };
      const employeeLabel = (id: string) => {
        const employee = employeeFor(id);
        return employee ? String(employee.name || employee.code || id) : "موظف غير مسجل";
      };
      const inMonthRange = (month: string) => (!from || month + "-31" >= from) && (!to || month + "-01" <= to);
      if (report === "hr_contracts") {
        const records = hr.contracts.filter((record) => {
          const start=String(record.startDate||record.date||""); const end=String(record.endDate||start);
          return employeeInBranch(String(record.employeeId||"")) && (!from||!end||end>=from) && (!to||!start||start<=to);
        });
        headers=["الموظف","القسم","الفرع","بداية العقد","نهاية العقد","المستحقات","الاستقطاعات","الصافي","الحالة"];
        rows=records.map((record)=><tr key={record.id}><td>{employeeLabel(String(record.employeeId||""))}</td><td>{String(record.department||"—")}</td><td>{branchName(String(record.branchId||""))}</td><td>{String(record.startDate||"—")}</td><td>{String(record.endDate||"—")}</td><td>{fmt(Number(record.basicSalary||0)+Number(record.allowances||0))}</td><td>{fmt(Number(record.deductions||0))}</td><td>{fmt(Number(record.basicSalary||0)+Number(record.allowances||0)-Number(record.deductions||0))}</td><td>{String(record.status||"—")}</td></tr>);
        csvRows=records.map((record)=>[employeeLabel(String(record.employeeId||"")),String(record.department||""),branchName(String(record.branchId||"")),String(record.startDate||""),String(record.endDate||""),Number(record.basicSalary||0)+Number(record.allowances||0),Number(record.deductions||0),Number(record.basicSalary||0)+Number(record.allowances||0)-Number(record.deductions||0),String(record.status||"")]);
        summary=[["عدد العقود",records.length],["إجمالي المستحقات",fmt(sum(records.map((record)=>Number(record.basicSalary||0)+Number(record.allowances||0))))],["إجمالي الاستقطاعات",fmt(sum(records.map((record)=>Number(record.deductions||0))))],["صافي العقود",fmt(sum(records.map((record)=>Number(record.basicSalary||0)+Number(record.allowances||0)-Number(record.deductions||0))))]];
      } else if (report === "hr_attendance") {
        const records = hr.attendance.filter((record) => inRange(String(record.date || "")) && employeeInBranch(String(record.employeeId || "")));
        headers = ["الموظف","التاريخ","الحضور","الانصراف","التأخير بالدقائق","الحالة"];
        rows = records.map((record) => <tr key={record.id}><td>{employeeLabel(String(record.employeeId || ""))}</td><td>{String(record.date || "—")}</td><td>{String(record.checkIn || "—")}</td><td>{String(record.checkOut || "—")}</td><td>{Number(record.lateMinutes || 0)}</td><td>{String(record.status || "—")}</td></tr>);
        csvRows = records.map((record) => [employeeLabel(String(record.employeeId || "")),String(record.date || ""),String(record.checkIn || ""),String(record.checkOut || ""),Number(record.lateMinutes || 0),String(record.status || "")]);
        summary = [["عدد سجلات الحضور",records.length],["إجمالي دقائق التأخير",sum(records.map((record) => Number(record.lateMinutes || 0)))],["حالات الانصراف المسجلة",records.filter((record) => Boolean(record.checkOut)).length]];
      } else if (report === "hr_salaries") {
        const records = hr.payroll.filter((record) => inMonthRange(String(record.month || "")) && employeeInBranch(String(record.employeeId || "")));
        headers = ["الموظف","الشهر","الأساسي","البدلات","الخصومات","الصافي","الحالة"];
        rows = records.map((record) => <tr key={record.id}><td>{employeeLabel(String(record.employeeId || ""))}</td><td>{String(record.month || "—")}</td><td>{fmt(Number(record.basic || 0))}</td><td>{fmt(Number(record.allowances || 0))}</td><td>{fmt(Number(record.deductions || 0))}</td><td>{fmt(Number(record.net || 0))}</td><td>{String(record.status || "مسودة")}</td></tr>);
        csvRows = records.map((record) => [employeeLabel(String(record.employeeId || "")),String(record.month || ""),Number(record.basic || 0),Number(record.allowances || 0),Number(record.deductions || 0),Number(record.net || 0),String(record.status || "مسودة")]);
        summary = [["عدد مسيرات الرواتب",records.length],["إجمالي صافي المسيرات",fmt(sum(records.map((record) => Number(record.net || 0))))],["المسيرات المصروفة",records.filter((record) => record.status === "تم الصرف").length],["إجمالي المصروف فعليًا",fmt(sum(records.filter((record) => record.status === "تم الصرف").map((record) => Number(record.net || 0))))]];
      } else if (report === "hr_leaves_summary" || report === "hr_leaves_detailed" || report === "hr_leaves") {
        const records = hr.leaves.filter((record) => (!from || String(record.to || record.from || record.date || "") >= from) && (!to || String(record.from || record.date || "") <= to) && employeeInBranch(String(record.employeeId || "")));
        if (report === "hr_leaves_summary") {
          const grouped = new Map<string,{employee:string;approved:number;pending:number;rejected:number;count:number}>();
          records.forEach((record) => {
            const id = String(record.employeeId || "");
            const row = grouped.get(id) || {employee:employeeLabel(id),approved:0,pending:0,rejected:0,count:0};
            const days = Number(record.days || 0);
            if (record.status === "معتمد") row.approved += days;
            else if (record.status === "مرفوض") row.rejected += days;
            else row.pending += days;
            row.count += 1;
            grouped.set(id,row);
          });
          const values = Array.from(grouped.values());
          headers = ["الموظف","طلبات الإجازة","أيام معتمدة","أيام معلقة","أيام مرفوضة"];
          rows = values.map((record) => <tr key={record.employee}><td>{record.employee}</td><td>{record.count}</td><td>{record.approved}</td><td>{record.pending}</td><td>{record.rejected}</td></tr>);
          csvRows = values.map((record) => [record.employee,record.count,record.approved,record.pending,record.rejected]);
          summary = [["عدد الطلبات",records.length],["الأيام المعتمدة",sum(values.map((record) => record.approved))],["الأيام المعلقة",sum(values.map((record) => record.pending))]];
        } else {
          headers = ["الموظف","نوع الإجازة","من","إلى","الأيام","السبب","الحالة"];
          rows = records.map((record) => <tr key={record.id}><td>{employeeLabel(String(record.employeeId || ""))}</td><td>{String(record.type || "—")}</td><td>{String(record.from || "—")}</td><td>{String(record.to || "—")}</td><td>{Number(record.days || 0)}</td><td>{String(record.reason || "—")}</td><td>{String(record.status || "معلق")}</td></tr>);
          csvRows = records.map((record) => [employeeLabel(String(record.employeeId || "")),String(record.type || ""),String(record.from || ""),String(record.to || ""),Number(record.days || 0),String(record.reason || ""),String(record.status || "معلق")]);
          summary = [["عدد الطلبات",records.length],["الأيام المعتمدة",sum(records.filter((record) => record.status === "معتمد").map((record) => Number(record.days || 0)))],["الأيام المعلقة",sum(records.filter((record) => record.status === "معلق").map((record) => Number(record.days || 0)))]];
        }
      } else if (report === "hr_leave_balances") {
        const year = Number(leaveBalanceYear);
        const employees = hr.employees.filter((employee) => employeeInBranch(employee.id));
        const values = employees.map((employee) => ({
          employee,
          ...calculateAnnualLeaveBalance(employee, hr.leaves, year)
        }));
        const knownEntitlements = values.filter((record) => record.entitlement !== null);
        headers = ["الموظف","القسم","السنة","الاستحقاق السنوي","إجازات سنوية معتمدة","المتبقي","طلبات سنوية معلقة"];
        rows = values.map((record) => <tr key={record.employee.id}>
          <td>{String(record.employee.name || record.employee.code || "—")}</td>
          <td>{String(record.employee.department || "—")}</td>
          <td>{record.year}</td>
          <td>{record.entitlement === null ? "غير محدد" : record.entitlement}</td>
          <td>{record.approvedDays}</td>
          <td>{record.remainingDays === null ? "غير محدد" : record.remainingDays}</td>
          <td>{record.pendingDays}</td>
        </tr>);
        csvRows = values.map((record) => [
          String(record.employee.name || record.employee.code || ""),
          String(record.employee.department || ""),
          record.year,
          record.entitlement === null ? "غير محدد" : record.entitlement,
          record.approvedDays,
          record.remainingDays === null ? "غير محدد" : record.remainingDays,
          record.pendingDays
        ]);
        summary = [
          ["السنة", year],
          ["عدد الموظفين", values.length],
          ["موظفون باستحقاق مسجل", knownEntitlements.length],
          ["إجمالي الاستحقاق السنوي", sum(knownEntitlements.map((record) => Number(record.entitlement)))],
          ["إجمالي الإجازات السنوية المعتمدة", sum(values.map((record) => record.approvedDays))],
          ["إجمالي الرصيد المتبقي", sum(knownEntitlements.map((record) => Number(record.remainingDays)))],
          ["الطلبات السنوية المعلقة", sum(values.map((record) => record.pendingDays))]
        ];
      } else if (report === "hr_advances_summary" || report === "hr_advances_detailed" || report === "hr_advances") {
        const records = hr.loans.filter((record) => inRange(String(record.date || "")) && employeeInBranch(String(record.employeeId || "")));
        const values = records.map((record) => ({...record,remaining:Math.max(0,Number(record.amount || 0)-Number(record.paid || 0))}));
        if (report === "hr_advances_summary") {
          const total = sum(values.filter((record) => ["معتمد","تم الصرف"].includes(String(record.status || ""))).map((record) => Number(record.amount || 0)));
          headers = ["عدد الطلبات","إجمالي السلف المعتمدة/المصروفة","إجمالي المسدد","المتبقي"];
          rows = <tr><td>{values.length}</td><td>{fmt(total)}</td><td>{fmt(sum(values.map((record) => Number(record.paid || 0))))}</td><td>{fmt(sum(values.map((record) => record.remaining)))}</td></tr>;
          csvRows = [[values.length,total,sum(values.map((record) => Number(record.paid || 0))),sum(values.map((record) => record.remaining))]];
          summary = [["عدد الطلبات",values.length],["إجمالي المتبقي",fmt(sum(values.map((record) => record.remaining)))]];
        } else {
          headers = ["الموظف","التاريخ","قيمة السلفة","عدد الأقساط","القسط الشهري","المسدد","المتبقي","الحالة"];
          rows = values.map((record) => <tr key={record.id}><td>{employeeLabel(String(record.employeeId || ""))}</td><td>{String(record.date || "—")}</td><td>{fmt(Number(record.amount || 0))}</td><td>{Number(record.installments || 0)}</td><td>{fmt(Number(record.monthly || 0))}</td><td>{fmt(Number(record.paid || 0))}</td><td>{fmt(record.remaining)}</td><td>{String(record.status || "معلق")}</td></tr>);
          csvRows = values.map((record) => [employeeLabel(String(record.employeeId || "")),String(record.date || ""),Number(record.amount || 0),Number(record.installments || 0),Number(record.monthly || 0),Number(record.paid || 0),record.remaining,String(record.status || "معلق")]);
          summary = [["عدد الطلبات",values.length],["إجمالي قيمة السلف المصروفة",fmt(sum(values.filter((record) => ["معتمد","تم الصرف"].includes(String(record.status || ""))).map((record) => Number(record.amount || 0))))],["إجمالي المتبقي",fmt(sum(values.map((record) => record.remaining)))]];
        }
      }
      if (!headers.length) headers = ["البيان"];
      if (!rows || (Array.isArray(rows) && rows.length === 0)) rows = <tr><td colSpan={headers.length} className="erp-empty">لا توجد سجلات مطابقة للفترة والفلاتر المحددة.</td></tr>;
    }
    if (!headers.length) headers = ["البيان"];
    if (!rows || (Array.isArray(rows) && rows.length === 0)) rows = <tr><td colSpan={headers.length} className="erp-empty">لا توجد بيانات مطابقة للفترة والفلاتر المحددة.</td></tr>;
    const applyExport = () => {
      if (!headers.length || !csvRows.length) return feedback("لا توجد بيانات مسجلة قابلة للتصدير لهذا التقرير.", "error");
      const htmlEscape = (value: unknown) => String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
      const tableRows = [headers,...csvRows].map((row)=>"<tr>"+row.map((cell)=>"<td>"+htmlEscape(cell)+"</td>").join("")+"</tr>").join("");
      const workbook = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Report</x:Name><x:WorksheetOptions><x:DisplayRightToLeft/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body dir="rtl"><table border="1">'+tableRows+"</table></body></html>";
      const blob = new Blob(["\uFEFF",workbook],{type:"application/vnd.ms-excel;charset=utf-8;"});
      const url = URL.createObjectURL(blob); const link = document.createElement("a");
      link.href=url; link.download=title+".xls"; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    };
    const isStatement = report === "balance_sheet";
    return <>
      <Panel title="التقارير المالية والموارد البشرية" hint="تقارير مرتبطة ببيانات النظام الحالية، مع توضيح نطاق البيانات المتاحة">
        <div className="erp-form-grid">
          <nav className="erp-tabs" aria-label="أقسام التقارير">{reportGroups.map((group)=><button key={group.key} type="button" className={"erp-tab "+(category===group.key?"active":"")} onClick={()=>selectCategory(group.key)}>{group.label}</button>)}</nav>
          <div className="erp-tabs" aria-label="أنواع التقارير">{activeReportGroup.reports.map((entry)=><button key={entry.key} type="button" className={"erp-tab "+(report===entry.key?"active":"")} onClick={()=>selectReport(entry.key)}>{entry.label}</button>)}</div>
          {(!hrReport || report !== "hr_hub") && <>
            {report === "hr_leave_balances" ? <Field label="سنة رصيد الإجازات"><SelectInput value={leaveBalanceYear} onChange={(e)=>setLeaveBalanceYear(e.target.value)}>{leaveBalanceYears.map((year)=><option key={year} value={year}>{year}</option>)}</SelectInput></Field> : <>
              <Field label="الفترة"><SelectInput value={period} onChange={(e)=>{const value=e.target.value;setPeriod(value);if(value==="month"){const date=today();setFrom(date.slice(0,7)+"-01");setTo(date);}else{setFrom("");setTo("");}}}><option value="month">الشهر الحالي</option><option value="custom">مخصص</option></SelectInput></Field>
              <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e)=>{setFrom(e.target.value);setPeriod("custom");}} /></Field>
              <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e)=>{setTo(e.target.value);setPeriod("custom");}} /></Field>
            </>}
            <Field label="الفرع"><SelectInput value={branchId} onChange={(e)=>setBranchId(e.target.value)}><option value="all">كل الفروع</option>{activeBranches.map((b)=><option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          </>}
          {hrReport && report!=="hr_hub" && <>
            <Field label="الموظف"><SelectInput value={employeeFilter} onChange={(e)=>setEmployeeFilter(e.target.value)}><option value="all">كل الموظفين</option>{hrEmployeeOptions.map((employee)=><option key={employee.id} value={employee.id}>{employee.code?employee.code+" — ":""}{employee.name||"موظف"}</option>)}</SelectInput></Field>
            <Field label="القسم"><SelectInput value={departmentFilter} onChange={(e)=>setDepartmentFilter(e.target.value)}><option value="all">كل الأقسام</option>{hrDepartments.map((item)=><option key={item} value={item}>{item}</option>)}</SelectInput></Field>
          </>}
          {(["client_ledger","supplier_ledger","client_aging","supplier_aging","customer_payments","supplier_payments"].includes(report)) && <Field label={["supplier_ledger","supplier_aging","supplier_payments"].includes(report)?"المورد":"العميل"}><SelectInput value={partyId} onChange={(e)=>setPartyId(e.target.value)}><option value="">كل الحسابات</option>{(["supplier_ledger","supplier_aging","supplier_payments"].includes(report)?supplierRows:clientRows).map((p)=><option key={p.id} value={p.id}>{p.n}</option>)}</SelectInput></Field>}
          {report==="account_ledger" && <Field label="الحساب"><SelectInput value={accountCode} onChange={(e)=>setAccountCode(e.target.value)}><option value="">اختر الحساب</option>{(snapshot.financeAccounts||[]).filter((account)=>account.active).map((account)=><option key={account.code} value={account.code}>{account.code} — {account.name}</option>)}</SelectInput></Field>}
          {report === "client_ledger" && <><Field label="الموظف المسؤول"><SelectInput value={responsibleUserId} onChange={e=>{setResponsibleUserId(e.target.value);setPartyId("");}}><option value="">كل الموظفين</option>{snapshot.users.filter(user=>!user.off).map(user=><option key={user.id} value={user.id}>{user.n}</option>)}</SelectInput></Field><label className="erp-field" style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" checked={showAllAccounts} onChange={e=>{setShowAllAccounts(e.target.checked);setPartyId("");}}/> إظهار الحسابات ذات الرصيد الصفري</label></>}
          {report === "inventory_detailed" || report === "inventory_summary" ? <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e)=>setMode(e.target.value)}><option>تفصيلي</option><option>ملخص</option></SelectInput></Field> : null}
          <div className="erp-form-actions"><Action kind="secondary" onClick={()=>void printDocument()}>طباعة</Action><Action kind="secondary" onClick={()=>setTemplateOpen(true)}>PDF</Action><Action onClick={applyExport}>Excel</Action></div>
        </div>
      </Panel>
      <div className="erp-page-title"><div><span>{title}</span><h2>{title}</h2></div><small>{hrReport ? "البيانات من سجلات الموارد البشرية المحفوظة" : (isStatement ? "لقطة من الأرصدة الحالية" : "الفترة: "+from+" إلى "+to)}</small></div>
      {summary.length > 0 && <SummaryCards items={summary} />}
      <Panel title={title}>
        {report === "income_statement" && <><p className="erp-muted">القائمة محسوبة من القيود اليومية المرحلة والمعتمدة فقط، حسب تاريخ القيد والفرع. تشمل الإيرادات وحساب تكلفة البضاعة المباعة وباقي حسابات المصروفات، ولا تخلط بين قيمة الفاتورة والتحصيل النقدي.</p>{(unpostedStatementDocs + unpostedStatementExpenses) > 0 && <p className="erp-message warning">تنبيه مراجعة: توجد {unpostedStatementDocs} فاتورة بيع/مرتجع و{unpostedStatementExpenses} عملية مالية من الفترة لم يظهر لها قيد يومية مطابق؛ لن تدخل هذه العمليات في صافي النتيجة حتى تُراجع وتُرحّل.</p>}</>}
        {report === "tax_report" && <p className="erp-muted">هذا كشف استرشادي لقيم الضريبة المسجلة في المستندات المحفوظة، ويعرض أثر المرتجعات بالسالب. لا يحل محل الإقرار الضريبي أو مراجعة المعالجة الضريبية المعتمدة.</p>}
        {report === "trial_balance" && <p className="erp-muted">يعتمد التقرير على القيود المرحلة للحسابات غير النقدية وعلى سجل حركة الخزائن والبنوك والمحافظ للحسابات النقدية. بعض الحركات التشغيلية القديمة قد لا يكون لها قيد مقابل مستقل؛ لذلك لا يُعد التقرير ميزانًا قانونيًا مكتملًا قبل استكمال ترحيل جميع تلك الحركات.</p>}
        {report === "balance_sheet" && <p className="erp-muted">المركز المالي يجمع أرصدة النقدية والعملاء والموردين والمخزون التشغيلي مع أرصدة الحسابات المرحلة حتى التاريخ المحدد. قيمة المخزون تقديرية بالتكلفة الحالية، وأي فرق ظاهر يحتاج تسوية أو استكمال أرصدة افتتاحية؛ لا يتم إخفاؤه بإضافة رقم موازن تلقائي.</p>}
        {report === "hr_leave_balances" && <p className="erp-muted">يُحسب المتبقي من الاستحقاق السنوي المسجل لكل موظف بعد خصم الإجازات المعتمدة التي تحمل خيار «خصم من الرصيد السنوي». الطلبات المعلقة والإجازات غير المخصومة تظهر منفصلة ولا تُخصم من الرصيد.</p>}{report.startsWith("hr_advances") && <p className="erp-muted">المتبقي محسوب من قيمة السلفة ناقص المبالغ المسددة المسجلة؛ بيانات السداد الفعلية تُحدّث من شاشة السلف والقروض.</p>}
        <DataTable headers={headers}>{rows || <Empty>لا توجد بيانات مطابقة.</Empty>}</DataTable>
      </Panel>
      {templateOpen && <div className="erp-modal-backdrop"><div className="erp-modal"><h3>اختر قالب المستند</h3><Field label="القالب"><SelectInput value={template} onChange={(e)=>setTemplate(e.target.value)}><option>قالب عام عربي</option></SelectInput></Field><div className="erp-form-actions"><Action kind="secondary" onClick={()=>setTemplateOpen(false)}>إلغاء</Action><Action onClick={()=>{
            setTemplateOpen(false);
            window.setTimeout(() => { void saveDocumentPdf(); }, 100);
          }}>موافق · حفظ PDF</Action></div></div></div>}
    </>;
  }

  function SalesReportsScreen() {
    const [view, setView] = useState("sales_invoices_summary");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [branch, setBranch] = useState("all");
    const [customer, setCustomer] = useState("all");
    const [payment, setPayment] = useState("all");
    const [treasury, setTreasury] = useState("all");
    const [shift, setShift] = useState("all");
    const [device, setDevice] = useState("all");
    const [cashier, setCashier] = useState("all");
    const [search, setSearch] = useState("");
    const [applied, setApplied] = useState({ from: "", to: "", branch: "all", customer: "all", payment: "all", treasury: "all", shift: "all", device: "all", cashier: "all" });
    const shiftById = new Map<string, ShopSnapshot["cashierShifts"][number]>(snapshot.cashierShifts.map((entry) => [entry.id, entry] as const));
    const deviceOptions = Array.from(new Map<string,string>(snapshot.cashierShifts.filter((entry)=>entry.deviceId).map((entry)=>[String(entry.deviceId),String(entry.deviceName||entry.deviceId)] as const)).entries());
    const cashierOptions = Array.from(new Set([...snapshot.cashierShifts.map((entry)=>entry.cashier),...snapshot.docs.map((doc)=>String(doc.cashier||"")).filter(Boolean)])).filter(Boolean).sort((a,b)=>a.localeCompare(b,"ar"));
    const [purchaseMode, setPurchaseMode] = useState<"summary" | "detailed">("summary");
    const fmt = (value: number) => formatMoney(Number(value) || 0);
    const accountName = (index: number) => ACCOUNTS[index] || "غير محدد";
    const inRange = (date: string) => (!applied.from || date >= applied.from) && (!applied.to || date <= applied.to);
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    const branchName = (id?: string) => snapshot.branches.find((entry) => entry.id === id)?.n || "الفرع الرئيسي";
    const activeReportDocument = (doc: typeof snapshot.docs[number]) =>
      doc.status !== "cancelled" && !doc.cancelledAt;
    const allSales = snapshot.docs.filter((doc) => doc.name === "المبيعات" && activeReportDocument(doc) && inRange(doc.date));
    const allReturns = snapshot.docs.filter((doc) => doc.name === "مرتجع مبيعات" && activeReportDocument(doc) && inRange(doc.date));
    const invoiceRows = [...allSales, ...allReturns].filter((doc) => {
      const session = doc.shiftId ? shiftById.get(doc.shiftId) : undefined;
      const parts = Array.isArray(doc.paymentParts) ? doc.paymentParts.filter((part) => Number(part.amount || 0) > 0) : [];
      const paymentMatches = applied.payment === "all" ||
        (applied.payment === "-1" ? Number(doc.total || 0) > Number(doc.paidAmount || 0) :
          parts.length ? parts.some((part) => Number(part.account) === Number(applied.payment)) : String(doc.pay) === applied.payment);
      return (applied.branch === "all" || (doc.branchId || snapshot.branches.find((b) => b.primary)?.id) === applied.branch) &&
        (applied.customer === "all" || doc.partyId === applied.customer) &&
        paymentMatches &&
        (applied.shift === "all" || doc.shiftId === applied.shift) &&
        (applied.device === "all" || session?.deviceId === applied.device) &&
        (applied.cashier === "all" || String(doc.cashier || session?.cashier || "") === applied.cashier);
    });
    const sales = invoiceRows.filter((doc) => doc.name === "المبيعات");
    const returns = invoiceRows.filter((doc) => doc.name === "مرتجع مبيعات");
    const paymentRows = snapshot.vouchers.filter((voucher) =>
      !voucher.off && (voucher.type === "قبض من عميل" || voucher.type === "رد لعميل") &&
      inRange(voucher.date) && (applied.customer === "all" || voucher.partyId === applied.customer) &&
      (applied.treasury === "all" || voucher.parts[Number(applied.treasury)] > 0)
    );
    const amount = (doc: typeof snapshot.docs[number]) => Number(doc.total) || 0;
    const sumBy = (values: number[]) => values.reduce((total, value) => total + (Number(value) || 0), 0);
    const salesTotal = sumBy(sales.map(amount));
    const returnTotal = sumBy(returns.map(amount));
    const netSales = salesTotal - returnTotal;
    const salesCost = sumBy(sales.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
    const returnCost = sumBy(returns.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
    const netCost = salesCost - returnCost;
    const profit = netSales - netCost;
    const paymentAmount = (voucher: typeof snapshot.vouchers[number]) => sumBy(voucher.parts);
    const paidTotal = sumBy(paymentRows.filter((voucher) => voucher.type === "قبض من عميل").map(paymentAmount));
    const refundTotal = sumBy(paymentRows.filter((voucher) => voucher.type === "رد لعميل").map(paymentAmount));
    const selectedMeta = [
      { key: "sales_invoices_summary", label: "تقرير المبيعات الملخص" },
      { key: "sales_invoices_detailed", label: "تقرير المبيعات التفصيلي" },
      { key: "partner_payments_summary", label: "تقرير مدفوعات العملاء الملخص" },
      { key: "partner_payments_detailed", label: "تقرير مدفوعات العملاء التفصيلي" },
      { key: "gross_profit_summary", label: "تقرير ملخص لأرباح المبيعات" },
      { key: "gross_profit_detailed", label: "تقرير تفصيلي لأرباح المبيعات" }
    ].find((item) => item.key === view);
    const isPayments = view.startsWith("partner_payments");
    const isProfit = view.startsWith("gross_profit");
    const isSummary = view.endsWith("_summary");
    const filteredPayments = paymentRows.filter((voucher) => {
      if (applied.payment === "all") return true;
      const selected = Number(applied.payment);
      return voucher.parts[selected] > 0;
    });
    const filteredInvoices = invoiceRows.filter((doc) => !search || [doc.code, doc.id, partyName(doc.partyId), branchName(doc.branchId)].join(" ").toLowerCase().includes(search.toLowerCase()));
    const filteredPaymentRows = filteredPayments.filter((voucher) => !search || [voucher.id, voucher.type, partyName(voucher.partyId), voucher.note].join(" ").toLowerCase().includes(search.toLowerCase()));
    const returnByInvoice = new Map<string, { amount: number; cost: number }>();
    returns.forEach((doc) => {
      if (!doc.refId) return;
      const old = returnByInvoice.get(doc.refId) || { amount: 0, cost: 0 };
      old.amount += doc.total;
      old.cost += sumBy(doc.cart.map((line) => line.q * line.cost));
      returnByInvoice.set(doc.refId, old);
    });
    const profitRows = sales.filter((doc) => !search || [doc.code, doc.id, partyName(doc.partyId)].join(" ").toLowerCase().includes(search.toLowerCase())).map((doc) => {
      const cost = sumBy(doc.cart.map((line) => line.q * line.cost));
      const returned = returnByInvoice.get(doc.id) || { amount: 0, cost: 0 };
      const invoiceProfit = (doc.total - returned.amount) - (cost - returned.cost);
      return { doc, cost, returned, invoiceProfit };
    });
    const exportRows = (() => {
      if (isPayments) return filteredPaymentRows.map((voucher) => [
        voucher.id, voucher.type, voucher.date, partyName(voucher.partyId),
        voucher.parts.map((part, index) => part ? accountName(index) + ": " + fmt(part) : "").filter(Boolean).join(" | "),
        fmt(paymentAmount(voucher)), voucher.note || ""
      ]);
      if (isProfit) return profitRows.map(({doc,cost,returned,invoiceProfit}) => {
        const session = doc.shiftId ? shiftById.get(doc.shiftId) : undefined;
        return [doc.code || doc.id, doc.date, session?.code || doc.shiftId || "", session?.deviceName || "", doc.cashier || session?.cashier || "",
          partyName(doc.partyId), branchName(doc.branchId), fmt(doc.total), fmt(cost), fmt(returned.amount), fmt(invoiceProfit)];
      });
      return filteredInvoices.map((doc) => {
        const session = doc.shiftId ? shiftById.get(doc.shiftId) : undefined;
        return [doc.code || doc.id, doc.name, doc.date, session?.code || doc.shiftId || "", session?.deviceName || "", doc.cashier || session?.cashier || "",
          partyName(doc.partyId), branchName(doc.branchId), fmt(doc.disc), fmt(sumBy(doc.cart.map((line) => line.q * line.p))), fmt(doc.total)];
      });
    })();
    const exportHeaders = isPayments
      ? ["رقم سند القبض/الصرف","النوع","التاريخ","العميل","تفصيل الحسابات","الإجمالي","البيان"]
      : isProfit
        ? ["رقم الفاتورة","التاريخ","الجلسة","الجهاز","الكاشير","العميل","الفرع","صافي الفاتورة","التكلفة","المرتجع المرتبط","الربح التقديري"]
        : ["رقم الفاتورة","النوع","التاريخ","الجلسة","الجهاز","الكاشير","العميل","الفرع","الخصم","قبل الخصم","الإجمالي"];
    const exportCSV = () => {
      const quote = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
      const content = "\uFEFF" + [exportHeaders.map(quote).join(","), ...exportRows.map((row) => row.map(quote).join(","))].join("\r\n");
      const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = (selectedMeta?.label || "تقرير-المشتريات") + ".csv";
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    };
    const applyFilters = () => {
      if (from && to && from > to) { feedback("تاريخ البداية يجب أن يكون قبل تاريخ النهاية.", "error"); return; }
      setApplied({ from, to, branch, customer, payment, treasury, shift, device, cashier });
    };
    const summaryGroups = (() => {
      const months = Array.from(new Set((isPayments ? paymentRows : [...sales, ...returns]).map((entry) => entry.date.slice(0, 7)))).sort();
      if (isPayments) return months.map((month) => {
        const entries = filteredPayments.filter((voucher) => voucher.date.slice(0, 7) === month);
        const received = sumBy(entries.filter((voucher) => voucher.type === "قبض من عميل").map(paymentAmount));
        const refunded = sumBy(entries.filter((voucher) => voucher.type === "رد لعميل").map(paymentAmount));
        return { month, cells: [month, entries.length, fmt(received), fmt(refunded), fmt(received - refunded)] };
      });
      if (isProfit) return months.map((month) => {
        const monthSales = sales.filter((doc) => doc.date.slice(0, 7) === month);
        const monthReturns = returns.filter((doc) => doc.date.slice(0, 7) === month);
        const revenue = sumBy(monthSales.map((doc) => doc.total)) - sumBy(monthReturns.map((doc) => doc.total));
        const cost = sumBy(monthSales.flatMap((doc) => doc.cart.map((line) => line.q * line.cost))) - sumBy(monthReturns.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
        return { month, cells: [month, monthSales.length, fmt(revenue), fmt(cost), fmt(revenue - cost)] };
      });
      return months.map((month) => {
        const monthSales = sales.filter((doc) => doc.date.slice(0, 7) === month);
        const monthReturns = returns.filter((doc) => doc.date.slice(0, 7) === month);
        return { month, cells: [month, monthSales.length, new Set(monthSales.map((doc) => doc.partyId)).size,
          fmt(sumBy(monthSales.map((doc) => doc.total + doc.disc))), fmt(sumBy(monthReturns.map((doc) => doc.total))),
          fmt(sumBy(monthSales.map((doc) => doc.disc))), fmt(sumBy(monthSales.map((doc) => doc.total)) - sumBy(monthReturns.map((doc) => doc.total)))] };
      });
    })();
    const reportButtons = selectedMeta ? selectedMeta.label : "تقارير المشتريات";
    const summaryCards: Array<[string, string | number]> = isPayments
      ? [["عدد العمليات", filteredPayments.length], ["إجمالي المقبوضات", fmt(paidTotal)], ["إجمالي المردودات", fmt(refundTotal)], ["صافي التحصيل", fmt(paidTotal - refundTotal)]]
      : isProfit
        ? [["عدد فواتير البيع", sales.length], ["صافي المبيعات", fmt(netSales)], ["صافي تكلفة المبيعات", fmt(netCost)], ["الربح التقديري", fmt(profit)]]
        : [["عدد الفواتير", sales.length], ["إجمالي المبيعات", fmt(salesTotal)], ["إجمالي المرتجعات", fmt(returnTotal)], ["صافي المبيعات", fmt(netSales)]];
    return <>
      {view === "purchases_hub" ? (
        <Panel title="تقارير المشتريات" hint="تقارير فواتير المشتريات والمرتجعات ومدفوعات الموردين">
          <div className="query-report-grid">
            <button type="button" className="query-report-card" onClick={() => setPurchaseMode("summary")}><strong>تقرير المشتريات الملخص</strong><small>إجمالي المشتريات والمرتجعات وصافي الحركة</small></button>
            <button type="button" className="query-report-card" onClick={() => setPurchaseMode("detailed")}><strong>تقرير المشتريات التفصيلي</strong><small>كل فاتورة شراء وتاريخها والمورد والإجمالي</small></button>
          </div>
          <SummaryCards items={[[ "عدد فواتير الشراء", snapshot.docs.filter((doc) => doc.name === "المشتريات").length ], ["إجمالي المشتريات", fmt(sumBy(snapshot.docs.filter((doc) => doc.name === "المشتريات").map(amount)))], ["مرتجعات الشراء", fmt(sumBy(snapshot.docs.filter((doc) => doc.name === "مرتجع مشتريات").map(amount)))]]} />
          {purchaseMode === "detailed" && <DataTable headers={["رقم الفاتورة","التاريخ","المورد","الفرع","الإجمالي"]}>{snapshot.docs.filter((doc) => doc.name === "المشتريات").map((doc) => <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{dateText(doc.date)}</td><td>{partyName(doc.partyId)}</td><td>{branchName(doc.branchId)}</td><td>{fmt(doc.total)}</td></tr>)}</DataTable>}
        </Panel>
      ) : <>
        <Panel title="تقارير المبيعات" hint="تقارير المبيعات ومدفوعات العملاء وربحية الفواتير — بيانات فعلية من سجلات REE">
          <div className="erp-form-grid">
            <Field label="التقرير"><SelectInput value={view} onChange={(event) => setView(event.target.value)}><option value="sales_invoices_summary">المبيعات الملخص</option><option value="sales_invoices_detailed">المبيعات التفصيلي</option><option value="partner_payments_summary">مدفوعات العملاء الملخص</option><option value="partner_payments_detailed">مدفوعات العملاء التفصيلي</option><option value="gross_profit_summary">ملخص أرباح المبيعات</option><option value="gross_profit_detailed">تفصيلي أرباح المبيعات</option><option value="purchases_hub">تقارير المشتريات</option></SelectInput></Field>
            <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
            {!isPayments && <Field label="جلسة نقاط البيع"><SelectInput value={shift} onChange={(event)=>setShift(event.target.value)}><option value="all">كل الجلسات</option>{snapshot.cashierShifts.map((entry)=><option key={entry.id} value={entry.id}>{entry.code||entry.id.slice(-8)} · {entry.cashier}</option>)}</SelectInput></Field>}
            {!isPayments && <Field label="جهاز نقاط البيع"><SelectInput value={device} onChange={(event)=>setDevice(event.target.value)}><option value="all">كل الأجهزة</option>{deviceOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</SelectInput></Field>}
            {!isPayments && <Field label="المستخدم / الكاشير"><SelectInput value={cashier} onChange={(event)=>setCashier(event.target.value)}><option value="all">كل المستخدمين</option>{cashierOptions.map((name)=><option key={name} value={name}>{name}</option>)}</SelectInput></Field>}
            {!isPayments && <Field label="الفرع"><SelectInput value={branch} onChange={(event) => setBranch(event.target.value)}><option value="all">كل الفروع</option>{activeBranches.map((entry) => <option key={entry.id} value={entry.id}>{entry.n}</option>)}</SelectInput></Field>}
            <Field label="العميل"><SelectInput value={customer} onChange={(event) => setCustomer(event.target.value)}><option value="all">كل العملاء</option>{snapshot.parties.filter((party) => party.c === 1 && !party.off).map((party) => <option key={party.id} value={party.id}>{party.n}</option>)}</SelectInput></Field>
            {isPayments && <Field label="الحساب"><SelectInput value={treasury} onChange={(event) => setTreasury(event.target.value)}><option value="all">كل الحسابات</option>{ACCOUNTS.map((name, index) => <option key={index} value={String(index)}>{name}</option>)}</SelectInput></Field>}
            {!isPayments && <Field label="طريقة الدفع"><SelectInput value={payment} onChange={(event) => setPayment(event.target.value)}><option value="all">كل الطرق</option><option value="-1">آجل</option>{ACCOUNTS.map((name, index) => <option key={index} value={String(index)}>{name}</option>)}</SelectInput></Field>}
            {isPayments && <Field label="طريقة الدفع"><SelectInput value={payment} onChange={(event) => setPayment(event.target.value)}><option value="all">كل الطرق</option>{ACCOUNTS.map((name, index) => <option key={index} value={String(index)}>{name}</option>)}</SelectInput></Field>}
          </div>
          <div className="erp-form-actions">
            <Action type="button" onClick={applyFilters}>عرض التقرير</Action>
            <Action type="button" kind="secondary" onClick={exportCSV}>Excel / CSV</Action>
            <Action type="button" kind="secondary" onClick={() => void printDocument()}>PDF / طباعة</Action>
            <Action type="button" kind="secondary" onClick={() => { setFrom(""); setTo(""); setBranch("all"); setCustomer("all"); setPayment("all"); setTreasury("all"); setShift("all"); setDevice("all"); setCashier("all"); setSearch(""); setApplied({from:"",to:"",branch:"all",customer:"all",payment:"all",treasury:"all",shift:"all",device:"all",cashier:"all"}); }}>مسح الفلاتر</Action>
          </div>
        </Panel>
        <div className="query-quick-reports no-print">
          {selectedMeta && <b>{reportButtons}</b>}
          {["sales_invoices_summary","sales_invoices_detailed","partner_payments_summary","partner_payments_detailed","gross_profit_summary","gross_profit_detailed"].map((key) => <button key={key} type="button" onClick={() => setView(key)}>{selectedMeta && key === view ? "● " : ""}{({sales_invoices_summary:"المبيعات ملخص",sales_invoices_detailed:"المبيعات تفصيلي",partner_payments_summary:"المدفوعات ملخص",partner_payments_detailed:"المدفوعات تفصيلي",gross_profit_summary:"الأرباح ملخص",gross_profit_detailed:"الأرباح تفصيلي"} as Record<string,string>)[key]}</button>)}
        </div>
        <SummaryCards items={summaryCards} />
        <Panel title={selectedMeta?.label || "التقرير"} hint={"الفترة: " + (applied.from || "كل التواريخ") + " — " + (applied.to || "اليوم")}>
          <div className="erp-toolbar no-print">
            <Field label="بحث في النتائج"><TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="رقم الفاتورة أو اسم العميل..." /></Field>
            <span className="erp-muted">{isPayments ? filteredPaymentRows.length : isProfit ? profitRows.length : filteredInvoices.length} سجل</span>
          </div>
          {isSummary ? (
            <DataTable headers={isPayments
              ? ["الشهر", "عدد العمليات", "المقبوضات المعتمدة", "المردودات", "صافي التحصيل"]
              : isProfit
                ? ["الشهر", "عدد الفواتير", "صافي المبيعات", "صافي التكلفة", "الربح التقديري"]
                : ["الشهر", "الفواتير", "العملاء", "إجمالي المبيعات", "المرتجعات", "الخصومات", "صافي المبيعات"]}>
              {summaryGroups.map((entry) => <tr key={entry.month}>{entry.cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}
              {!summaryGroups.length && <Empty>لا توجد بيانات في الفترة المحددة.</Empty>}
            </DataTable>
          ) : isPayments ? (
            <DataTable headers={["رقم العملية","النوع","التاريخ","العميل","الحسابات","المبلغ","البيان"]}>
              {filteredPaymentRows.map((voucher) => <tr key={voucher.id}><td>{voucher.id}</td><td>{voucher.type === "قبض من عميل" ? "قبض" : "رد لعميل"}</td><td>{dateText(voucher.date)}</td><td>{partyName(voucher.partyId)}</td><td>{voucher.parts.map((part,index) => part > 0 ? accountName(index) + " " + fmt(part) : "").filter(Boolean).join(" · ") || "—"}</td><td>{fmt(paymentAmount(voucher))}</td><td>{voucher.note || "—"}</td></tr>)}
              {!filteredPaymentRows.length && <Empty>لا توجد دفعات عملاء في الفترة المحددة.</Empty>}
            </DataTable>
          ) : isProfit ? (
            <DataTable headers={["رقم الفاتورة","التاريخ","الجلسة","الجهاز","الكاشير","العميل","الفرع","صافي الفاتورة","التكلفة","المرتجع المرتبط","الربح التقديري"]}>
              {profitRows.map(({doc,cost,returned,invoiceProfit}) => {const session=doc.shiftId?shiftById.get(doc.shiftId):undefined;return <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{dateText(doc.date)}</td><td>{session?.code||doc.shiftId?.slice(-8)||"—"}</td><td>{session?.deviceName||"—"}</td><td>{doc.cashier||session?.cashier||"—"}</td><td>{partyName(doc.partyId)}</td><td>{branchName(doc.branchId)}</td><td>{fmt(doc.total)}</td><td>{fmt(cost)}</td><td>{fmt(returned.amount)}</td><td>{fmt(invoiceProfit)}</td></tr>;})}
              {!profitRows.length && <Empty>لا توجد فواتير بيع في الفترة المحددة.</Empty>}
            </DataTable>
          ) : (
            <DataTable headers={["رقم الفاتورة","النوع","التاريخ","الجلسة","الجهاز","الكاشير","العميل","الفرع","الخصم","قبل الخصم","الإجمالي"]}>
              {filteredInvoices.map((doc) => {const session=doc.shiftId?shiftById.get(doc.shiftId):undefined;return <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{doc.name === "المبيعات" ? "فاتورة" : "مرتجع"}</td><td>{dateText(doc.date)}</td><td>{session?.code||doc.shiftId?.slice(-8)||"—"}</td><td>{session?.deviceName||"—"}</td><td>{doc.cashier||session?.cashier||"—"}</td><td>{partyName(doc.partyId)}</td><td>{branchName(doc.branchId)}</td><td>{fmt(doc.disc)}</td><td>{fmt(sumBy(doc.cart.map((line) => line.q * line.p)))}</td><td>{fmt(doc.total)}</td></tr>;})}
              {!filteredInvoices.length && <Empty>لا توجد فواتير في الفترة المحددة.</Empty>}
            </DataTable>
          )}
        </Panel>
      </>}
    </>;
  }


  function ReportsScreen() {
    const [kind, setKind] = useState("المبيعات");
    const [view, setView] = useState("التقرير الكامل");
    const [mode, setMode] = useState("ملخص");
    const [groupBy, setGroupBy] = useState("المنتج");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [filterShiftId, setFilterShiftId] = useState("all");
    const [filterDeviceId, setFilterDeviceId] = useState("all");
    const [filterCashier, setFilterCashier] = useState("all");
    const [filterBranch, setFilterBranch] = useState(selectedBranchId || "all");
    const shiftById = new Map<string, ShopSnapshot["cashierShifts"][number]>(snapshot.cashierShifts.map((shift) => [shift.id, shift] as const));
    const deviceOptions = Array.from(new Map<string, string>(snapshot.cashierShifts.filter((shift) => shift.deviceId).map((shift) => [String(shift.deviceId), String(shift.deviceName || shift.deviceId)] as const)).entries());
    const cashierOptions = Array.from(new Set([
      ...snapshot.cashierShifts.map((shift) => shift.cashier),
      ...snapshot.docs.map((doc) => String(doc.cashier || "")).filter(Boolean)
    ])).filter(Boolean).sort((a,b)=>a.localeCompare(b,"ar"));
    const matchesPosFilters = (doc: InvoiceDoc) => {
      const shift = doc.shiftId ? shiftById.get(doc.shiftId) : undefined;
      return (filterBranch === "all" || doc.branchId === filterBranch) &&
        (filterShiftId === "all" || doc.shiftId === filterShiftId) &&
        (filterDeviceId === "all" || shift?.deviceId === filterDeviceId) &&
        (filterCashier === "all" || String(doc.cashier || shift?.cashier || "") === filterCashier);
    };
    const sale = kind === "المبيعات";
    const sourceName = kind;
    const returnName = sale ? "مرتجع مبيعات" : "مرتجع مشتريات";
    const inRange = (doc: { date: string }) => (!from || doc.date >= from) && (!to || doc.date <= to);
    const sourceDocs = snapshot.docs.filter((doc) => doc.name === sourceName && inRange(doc) && matchesPosFilters(doc));
    const returnDocs = snapshot.docs.filter((doc) => doc.name === returnName && inRange(doc) && matchesPosFilters(doc));
    const docs = view === "المرتجعات" ? returnDocs : sourceDocs;
    const total = sum(docs.map((doc) => doc.total));
    const returnedTotal = view === "المرتجعات" ? total : sum(returnDocs.map((doc) => doc.total));
    const net = view === "المرتجعات" ? total : total - returnedTotal;
    const lines = docs.flatMap((doc) => doc.cart.map((line) => ({ ...line, doc })));
    const gross = sum(lines.map((line) => line.q * line.p));
    const discount = sum(docs.map((doc) => doc.disc));
    const sourceCost = sum(sourceDocs.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
    const returnCost = sum(returnDocs.flatMap((doc) => doc.cart.map((line) => line.q * line.cost)));
    const profit = sale ? (sum(sourceDocs.map((doc) => doc.total)) - sourceCost) - (sum(returnDocs.map((doc) => doc.total)) - returnCost) : 0;
    const previousRange = (() => {
      if (!from || !to || from > to) return null;
      const days = Math.floor((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
      const prevTo = new Date(Date.parse(from) - 86400000).toLocaleDateString("en-CA");
      const prevFrom = new Date(Date.parse(prevTo) - (days - 1) * 86400000).toLocaleDateString("en-CA");
      return { from: prevFrom, to: prevTo };
    })();
    const previousDocs = previousRange
      ? snapshot.docs.filter((doc) => doc.name === sourceName && doc.date >= previousRange.from && doc.date <= previousRange.to && matchesPosFilters(doc))
      : [];
    const previousReturns = previousRange
      ? snapshot.docs.filter((doc) => doc.name === returnName && doc.date >= previousRange.from && doc.date <= previousRange.to && matchesPosFilters(doc))
      : [];
    const paymentName = (pay: number | null) => pay === -1 ? "آجل" : pay === null ? "غير محدد" : ACCOUNTS[pay] || "غير محدد";
    const itemName = (id: string) => snapshot.items.find((item) => item.id === id)?.n || "منتج محذوف";
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    const grouped = <T,>(rows: T[], key: (row: T) => string, value: (row: T) => number) => {
      const map = new Map<string, { count: number; total: number }>();
      rows.forEach((row) => {
        const label = key(row);
        const current = map.get(label) || { count: 0, total: 0 };
        current.count += 1;
        current.total += value(row);
        map.set(label, current);
      });
      return Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total);
    };
    const summaries: Array<[string, string | number]> = view === "المرتجعات" ? [
      ["عدد المرتجعات", docs.length],
      ["عدد البنود المرتجعة", lines.length],
      ["إجمالي المرتجع قبل الخصم", formatMoney(gross)],
      ["إجمالي الخصم", formatMoney(discount)],
      ["قيمة المرتجعات", formatMoney(total)],
      ["متوسط المرتجع", formatMoney(docs.length ? total / docs.length : 0)]
    ] : [
      ["عدد الفواتير", docs.length],
      ["عدد البنود", lines.length],
      ["قبل الخصم", formatMoney(gross)],
      ["إجمالي الخصم", formatMoney(discount)],
      ["المرتجعات", formatMoney(returnedTotal)],
      ["الصافي", formatMoney(net)],
      ["متوسط الفاتورة", formatMoney(docs.length ? net / docs.length : 0)]
    ];
    if (sale && view !== "المرتجعات") summaries.push(["الربح التقديري بعد المرتجعات", formatMoney(profit)]);
    let headers: string[] = [];
    let rows: ReactNode[] = [];

    if (view === "مقارنة فترتين") {
      const oldNet = sum(previousDocs.map((doc) => doc.total)) - sum(previousReturns.map((doc) => doc.total));
      const change = net - oldNet;
      const percent = oldNet ? (change / Math.abs(oldNet)) * 100 : 0;
      headers = ["المؤشر", "الفترة الحالية", "الفترة السابقة", "التغير"];
      rows = [
        <tr key="count"><td>عدد الفواتير</td><td>{docs.length}</td><td>{previousDocs.length}</td><td>{docs.length - previousDocs.length}</td></tr>,
        <tr key="net"><td>صافي الحركة</td><td>{formatMoney(net)}</td><td>{formatMoney(oldNet)}</td><td>{formatMoney(change)}</td></tr>,
        <tr key="ratio"><td>نسبة التغير</td><td colSpan={3}>{oldNet ? percent.toFixed(2) + "%" : "لا توجد فترة سابقة للمقارنة"}</td></tr>
      ];
    } else if (view === "ذروة الساعة واليوم") {
      const byHour = grouped(docs, (doc) => String(doc.hour).padStart(2, "0") + ":00", (doc) => doc.total);
      const byDay = grouped(docs, (doc) => doc.date, (doc) => doc.total);
      headers = ["نوع التجميع", "الفترة", "عدد الفواتير", "الإجمالي"];
      rows = [
        ...byHour.map(([name, value]) => <tr key={"h-" + name}><td>الساعة</td><td>{name}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>),
        ...byDay.map(([name, value]) => <tr key={"d-" + name}><td>اليوم</td><td>{dateText(name)}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>)
      ];
    } else if (view === "طرق الدفع") {
      const paid = docs.filter((doc) => doc.pay !== -1 && doc.pay !== null);
      const deferred = docs.filter((doc) => doc.pay === -1);
      headers = ["طريقة الدفع", "عدد الفواتير", "الإجمالي"];
      rows = grouped(docs, (doc) => paymentName(doc.pay), (doc) => doc.total)
        .map(([name, value]) => <tr key={name}><td>{name}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>);
      summaries.push(["المدفوع وقت الفاتورة", formatMoney(sum(paid.map((doc) => doc.total)))], ["الآجل", formatMoney(sum(deferred.map((doc) => doc.total)))]);
    } else if (view === "عمولات البائعين") {
      const commissionRows = activeSellers.map((seller) => {
        const sellerIds = new Set([seller.id, ...snapshot.sellers.filter(entry => entry.employeeId === seller.id).map(entry => entry.id)]);
        const sellerDocs = snapshot.docs.filter((doc) => sellerIds.has(String(doc.sellerId || "")) && (filterBranch === "all" || doc.branchId === filterBranch) && (!from || doc.date >= from) && (!to || doc.date <= to));
        const sales = sum(sellerDocs.filter((doc) => doc.name === "المبيعات").map((doc) => doc.total));
        const returns = sum(sellerDocs.filter((doc) => doc.name === "مرتجع مبيعات").map((doc) => doc.total));
        return { seller, sales, returns, due: (sales - returns) * seller.rate / 100 };
      });
      headers = ["البائع", "المبيعات", "المرتجعات", "النسبة", "العمولة"];
      rows = commissionRows.map((row) => <tr key={row.seller.id}><td>{row.seller.n}</td><td>{formatMoney(row.sales)}</td><td>{formatMoney(row.returns)}</td><td>{row.seller.rate}%</td><td>{formatMoney(row.due)}</td></tr>);
      summaries.splice(0, summaries.length,
        ["عدد البائعين", commissionRows.length],
        ["صافي مبيعات البائعين", formatMoney(sum(commissionRows.map((row) => row.sales - row.returns)))],
        ["إجمالي العمولات", formatMoney(sum(commissionRows.map((row) => row.due)))]
      );
    } else if (mode === "تفصيلي") {
      headers = ["التاريخ", "الساعة", "الجلسة", "الجهاز", "الكاشير", "الطرف", "الدفع", "المنتج", "الكمية", "السعر", "الإجمالي"];
      rows = docs.flatMap((doc) => {
        const shift = doc.shiftId ? shiftById.get(doc.shiftId) : undefined;
        return doc.cart.map((line, index) =>
          <tr key={doc.id + "-" + index}><td>{dateText(doc.date)}</td><td>{String(doc.hour).padStart(2, "0")}:00</td><td>{shift?.code || doc.shiftId?.slice(-8) || "—"}</td><td>{shift?.deviceName || "—"}</td><td>{doc.cashier || shift?.cashier || "—"}</td><td>{partyName(doc.partyId)}</td><td>{paymentName(doc.pay)}</td><td>{itemName(line.itemId)}</td><td>{line.q}</td><td>{formatMoney(line.p)}</td><td>{formatMoney(line.q * line.p)}</td></tr>
        );
      });
    } else {
      if (groupBy === "المنتج") {
        const map = new Map<string, { quantity: number; total: number }>();
        lines.forEach((line) => {
          const label = itemName(line.itemId);
          const old = map.get(label) || { quantity: 0, total: 0 };
          old.quantity += line.q; old.total += line.q * line.p; map.set(label, old);
        });
        headers = ["المنتج", "عدد الوحدات", "الإجمالي"];
        rows = Array.from(map.entries()).map(([label, value]) => <tr key={label}><td>{label}</td><td>{value.quantity}</td><td>{formatMoney(value.total)}</td></tr>);
      } else {
        const key = (doc: (typeof docs)[number]) => groupBy === "العميل / المورد" ? partyName(doc.partyId)
          : groupBy === "اليوم" ? dateText(doc.date)
          : groupBy === "الساعة" ? String(doc.hour).padStart(2, "0") + ":00"
          : paymentName(doc.pay);
        headers = [groupBy, "عدد الفواتير", "الإجمالي"];
        rows = grouped(docs, key, (doc) => doc.total).map(([label, value]) => <tr key={label}><td>{label}</td><td>{value.count}</td><td>{formatMoney(value.total)}</td></tr>);
      }
    }

    const summaryOnly = view === "التقرير الكامل" && mode === "ملخص";
    const exportReportExcel = () => {
      const csvRows = [
        ["رقم الفاتورة","نوع المستند","التاريخ","الساعة","الجلسة","الجهاز","الكاشير","الطرف","طريقة الدفع","المنتج","الكمية","السعر","الإجمالي"],
        ...docs.flatMap((doc) => {
          const shift = doc.shiftId ? shiftById.get(doc.shiftId) : undefined;
          return doc.cart.map((line) => [
            doc.code || doc.id, doc.name, doc.date, String(doc.hour).padStart(2,"0") + ":00",
            shift?.code || doc.shiftId || "", shift?.deviceName || "", doc.cashier || shift?.cashier || "",
            partyName(doc.partyId), paymentName(doc.pay), itemName(line.itemId), line.q, line.p, line.q * line.p
          ]);
        })
      ];
      const csv = "\uFEFF" + csvRows.map((row) => row.map((value) => '"' + String(value ?? "").replace(/"/g,'""') + '"').join(",")).join("\r\n");
      const blob = new Blob([csv], {type:"text/csv;charset=utf-8"});
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "sales-report-" + today() + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    };
    return <>
      <Panel title="مركز التقارير" hint="تحليل المبيعات والمشتريات والمرتجعات والربحية">
        <div className="erp-form-grid">
          <Field label="القسم"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)}><option>المبيعات</option><option>المشتريات</option></SelectInput></Field>
          <Field label="نوع التقرير"><SelectInput value={view} onChange={(e) => setView(e.target.value)}>{["التقرير الكامل", "المرتجعات", "مقارنة فترتين", "ذروة الساعة واليوم", "طرق الدفع", "عمولات البائعين"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          <Field label="التجميع حسب"><SelectInput value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>{["المنتج", "العميل / المورد", "اليوم", "الساعة", "طريقة الدفع"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="الفرع"><SelectInput value={filterBranch} onChange={(e)=>setFilterBranch(e.target.value)}><option value="all">كل الفروع</option>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
          <Field label="جلسة نقاط البيع"><SelectInput value={filterShiftId} onChange={(e)=>setFilterShiftId(e.target.value)}><option value="all">كل الجلسات</option>{snapshot.cashierShifts.map((shift)=><option key={shift.id} value={shift.id}>{shift.code || shift.id.slice(-8)} · {shift.cashier}</option>)}</SelectInput></Field>
          <Field label="جهاز نقاط البيع"><SelectInput value={filterDeviceId} onChange={(e)=>setFilterDeviceId(e.target.value)}><option value="all">كل الأجهزة</option>{deviceOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</SelectInput></Field>
          <Field label="المستخدم / الكاشير"><SelectInput value={filterCashier} onChange={(e)=>setFilterCashier(e.target.value)}><option value="all">كل المستخدمين</option>{cashierOptions.map((name)=><option key={name} value={name}>{name}</option>)}</SelectInput></Field>
        </div>
      </Panel>
      <div className="erp-toolbar no-print">
        <Action type="button" onClick={exportReportExcel}>تصدير Excel (CSV)</Action>
        <Action type="button" kind="secondary" onClick={() => void saveDocumentPdf()}>حفظ PDF</Action>
        <Action type="button" kind="secondary" onClick={() => void printDocument()}>طباعة التقرير</Action>
      </div>
      {view !== "مقارنة فترتين" && view !== "ذروة الساعة واليوم" && <SummaryCards items={summaries} />}
      {summaryOnly ? null : <Panel title={view === "التقرير الكامل" ? mode === "تفصيلي" ? "تفاصيل الفواتير والبنود" : "التجميع حسب " + groupBy : view}>
        <DataTable headers={headers}>{rows.length ? rows : <Empty>لا توجد بيانات في الفترة المحددة.</Empty>}</DataTable>
      </Panel>}
      {view === "مقارنة فترتين" && <div className="erp-muted">الفترة السابقة: {previousRange ? previousRange.from + " إلى " + previousRange.to : "حدد فترة بداية ونهاية صحيحتين أولًا."}</div>}
    </>;
  }

  function QueryScreen() {
    const [view, setView] = useState<"hub" | "analytics">("hub");
    const [categoryId, setCategoryId] = useState("sales");
    const [reportId, setReportId] = useState("sales_net");
    const [displayMode, setDisplayMode] = useState<"summary" | "grouped" | "detailed">("summary");
    const [categorySearch, setCategorySearch] = useState("");
    const [rowSearch, setRowSearch] = useState("");
    const [selectedItemId, setSelectedItemId] = useState(snapshot.items[0]?.id || "");
    const [costCenterReportId, setCostCenterReportId] = useState("");
    const [costCenterIncludeChildren, setCostCenterIncludeChildren] = useState(true);
    const defaultFrom = () => {
      const date = new Date();
      date.setDate(date.getDate() - 29);
      return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
    };
    const [filterFrom, setFilterFrom] = useState(defaultFrom);
    const [filterTo, setFilterTo] = useState(today());
    const [filterBranch, setFilterBranch] = useState(selectedBranchId || "all");
    const [appliedFilters, setAppliedFilters] = useState({ from: defaultFrom(), to: today(), branch: selectedBranchId || "all" });

    useEffect(() => {
      const onKey = (event: KeyboardEvent) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
          event.preventDefault();
          (document.getElementById("query-category-search") as HTMLInputElement | null)?.focus();
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => {
      const targetId = decodeURIComponent(window.location.hash.replace(/^#report-/, ""));
      if (!targetId || targetId === window.location.hash) return;
      const category = QUERY_CATEGORIES.find((entry) => entry.reports.some((report) => report.id === targetId));
      if (category) {
        setCategoryId(category.id);
        setReportId(targetId);
        setView("analytics");
      }
    }, []);

    const activeCategory = QUERY_CATEGORIES.find((category) => category.id === categoryId) || QUERY_CATEGORIES[0];
    const activeReport = QUERY_CATEGORIES.flatMap((category) => category.reports).find((report) => report.id === reportId) || activeCategory.reports[0];
    const primaryBranchId = snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "";
    const branchName = (id?: string) => snapshot.branches.find((branch) => branch.id === id)?.n || (id ? "فرع غير معروف" : "الفرع الرئيسي");
    const itemName = (id: string) => snapshot.items.find((item) => item.id === id)?.n || "منتج محذوف";
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    const inDateRange = (date: string) => (!appliedFilters.from || date >= appliedFilters.from) && (!appliedFilters.to || date <= appliedFilters.to);
    const docs = snapshot.docs.filter((doc) =>
      inDateRange(doc.date) && (appliedFilters.branch === "all" || (doc.branchId || primaryBranchId) === appliedFilters.branch)
    );
    const byType = (name: string) => docs.filter((doc) => doc.name === name);
    const sales = byType("المبيعات");
    const salesReturns = byType("مرتجع مبيعات");
    const purchases = byType("المشتريات");
    const purchaseReturns = byType("مرتجع مشتريات");
    const stockMoves = snapshot.stockLog.filter((entry) =>
      inDateRange(entry.date) && (appliedFilters.branch === "all" || entry.branchId === appliedFilters.branch)
    );
    const reportBranchId = appliedFilters.branch === "all" ? "" : appliedFilters.branch;
    const expenses = snapshot.expenses.filter((entry) => !entry.cancelledAt && inDateRange(entry.date) &&
      (!reportBranchId || String(entry.branchId || snapshot.treasuries.find((treasury) => treasury.id === entry.treasuryId)?.branchId || primaryBranchId) === reportBranchId));
    const ledger = snapshot.ledger.filter((entry) => inDateRange(entry.date) &&
      (!reportBranchId || String(entry.branchId || primaryBranchId) === reportBranchId));
    const partyMoves = snapshot.partyLog.filter((entry) => inDateRange(entry.date) &&
      (!reportBranchId || String(entry.branchId || snapshot.parties.find((party) => party.id === entry.partyId)?.branchId || primaryBranchId) === reportBranchId));
    const activeParties = snapshot.parties.filter((party) => !party.off && (!reportBranchId || isPartyAvailableInBranch(snapshot, party, reportBranchId)));
    const activeItems = snapshot.items.filter((item) => !item.off && (!reportBranchId || isItemAvailableInBranch(snapshot, item, reportBranchId)));
    const specializedRecords = Object.entries(snapshot.businessSystems || {}).flatMap(([systemKey, modules]) =>
      Object.entries(modules || {}).flatMap(([moduleKey, records]) =>
        (Array.isArray(records) ? records : []).map((record) => ({ systemKey, moduleKey, record }))
      )
    );
    const reportPartyBalance = (party: ShopSnapshot["parties"][number]) => reportBranchId ? getPartyBranchBalance(snapshot, party, reportBranchId) : party.bal;
    const reportStockFor = (item: ShopItem) => reportBranchId ? getItemStock(item, reportBranchId) : getItemStock(item);
    const payName = (pay: number | null) => pay === -1 ? "آجل" : pay === null ? "غير محدد" : ACCOUNTS[pay] || "غير محدد";
    const row = (id: string, group: string, cells: Array<string | number>, amount = 0): QueryDataRow => ({
      id, group, cells: cells.map((cell) => String(cell)), amount: Number(amount) || 0
    });
    const groupValues = (values: Array<{ key: string; amount: number; quantity?: number }>) => {
      const grouped = new Map<string, { count: number; amount: number; quantity: number }>();
      values.forEach((entry) => {
        const current = grouped.get(entry.key) || { count: 0, amount: 0, quantity: 0 };
        current.count += 1;
        current.amount += entry.amount;
        current.quantity += entry.quantity || 0;
        grouped.set(entry.key, current);
      });
      return Array.from(grouped.entries()).sort((a, b) => b[1].amount - a[1].amount).map(([key, value]) =>
        row(key, key, [key, value.count, formatMoney(value.amount), value.quantity || "—"], value.amount)
      );
    };
    const linesOf = (list: ShopSnapshot["docs"]): QueryLine[] =>
      list.flatMap((doc) => doc.cart.map((line, index) => ({ doc, line, index })));
    const branchOf = (doc: ShopSnapshot["docs"][number]) => branchName(doc.branchId || primaryBranchId);
    const groupedDocs = (list: ShopSnapshot["docs"], key: (doc: ShopSnapshot["docs"][number]) => string) => {
      const map = new Map<string, { count: number; amount: number }>();
      list.forEach((doc) => {
        const name = key(doc);
        const current = map.get(name) || { count: 0, amount: 0 };
        current.count += 1;
        current.amount += doc.total;
        map.set(name, current);
      });
      return Array.from(map.entries()).sort((a, b) => b[1].amount - a[1].amount).map(([name, value]) =>
        row(name, name, [name, value.count, formatMoney(value.amount), formatMoney(value.count ? value.amount / value.count : 0)], value.amount)
      );
    };
    const groupedLines = (list: ShopSnapshot["docs"], key: (entry: QueryLine) => string, amount: (entry: QueryLine) => number) =>
      groupValues(linesOf(list).map((entry) => ({ key: key(entry), amount: amount(entry), quantity: entry.line.q })));
    const invoiceRows = (list: ShopSnapshot["docs"]) => list.slice().sort((a, b) => b.date.localeCompare(a.date)).map((doc) =>
      row(doc.id, partyName(doc.partyId), [
        doc.id.slice(0, 12), dateText(doc.date), branchOf(doc), partyName(doc.partyId),
        doc.cart.length, payName(doc.pay), formatMoney(doc.disc), formatMoney(doc.total)
      ], doc.total)
    );
    const data: QueryReportData = (() => {
      let headers: string[] = [];
      let rows: QueryDataRow[] = [];
      let explanation = "النتائج محسوبة مباشرة من بيانات المتجر المحفوظة، وفق الفترة والفرع المحددين.";
      let totalLabel = "إجمالي القيمة";
      const total = (list: ShopSnapshot["docs"]) => sum(list.map((doc) => doc.total));
      const profitBy = (keyFor: (entry: QueryLine) => string) => {
        const values = new Map<string, number>();
        linesOf(sales).forEach((entry) => values.set(keyFor(entry), (values.get(keyFor(entry)) || 0) + entry.line.q * (entry.line.p - entry.line.cost)));
        linesOf(salesReturns).forEach((entry) => values.set(keyFor(entry), (values.get(keyFor(entry)) || 0) - entry.line.q * (entry.line.p - entry.line.cost)));
        return Array.from(values.entries()).sort((a, b) => b[1] - a[1]).map(([key, amount]) => row(key, key, [key, formatMoney(amount)], amount));
      };
      switch (reportId) {
        case "sales_gross":
          headers = ["التاريخ", "عدد الفواتير", "قبل الخصم", "الخصومات", "الصافي"];
          rows = sales.map((doc) => row(doc.id, partyName(doc.partyId), [dateText(doc.date), 1, formatMoney(doc.total + doc.disc), formatMoney(doc.disc), formatMoney(doc.total)], doc.total + doc.disc));
          totalLabel = "إجمالي ما قبل الخصم";
          break;
        case "sales_net":
        case "sret_net_sales":
          headers = ["البيان", "عدد الفواتير", "القيمة"];
          rows = [
            row("sales", "مبيعات", ["المبيعات", sales.length, formatMoney(total(sales))], total(sales)),
            row("returns", "مرتجعات", ["مرتجعات المبيعات", salesReturns.length, formatMoney(total(salesReturns))], -total(salesReturns)),
            row("net", "الصافي", ["صافي المبيعات بعد المرتجعات", sales.length + salesReturns.length, formatMoney(total(sales) - total(salesReturns))], total(sales) - total(salesReturns))
          ];
          totalLabel = "صافي المبيعات";
          explanation = "صافي المبيعات = إجمالي فواتير البيع ناقص مرتجعات البيع المسجلة بتاريخ المرتجع، مع تطبيق الخصومات الموجودة في الفواتير.";
          break;
        case "sales_avg_inv":
          headers = ["المؤشر", "القيمة"];
          rows = [row("count", "عدد الفواتير", ["عدد فواتير البيع", sales.length], sales.length), row("average", "متوسط الفاتورة", ["متوسط قيمة فاتورة البيع", formatMoney(sales.length ? total(sales) / sales.length : 0)], sales.length ? total(sales) / sales.length : 0)];
          totalLabel = "إجمالي المبيعات";
          break;
        case "sales_daily":
        case "sales_monthly":
        case "purch_daily":
        case "purch_monthly": {
          const list = reportId.startsWith("sales") ? sales : purchases;
          const monthly = reportId.endsWith("monthly");
          headers = [monthly ? "الشهر" : "التاريخ", "عدد الفواتير", "الإجمالي", "متوسط الفاتورة"];
          rows = groupedDocs(list, (doc) => monthly ? doc.date.slice(0, 7) : doc.date);
          break;
        }
        case "sales_invoices":
        case "purch_detail":
          headers = ["رقم الفاتورة", "التاريخ", "الفرع", "العميل / المورد", "البنود", "طريقة الدفع", "الخصم", "الصافي"];
          rows = invoiceRows(reportId === "sales_invoices" ? sales : purchases);
          totalLabel = reportId === "sales_invoices" ? "إجمالي المبيعات" : "إجمالي المشتريات";
          break;
        case "sales_items_detail":
        case "purch_detailed_items": {
          const list = reportId === "sales_items_detail" ? sales : purchases;
          headers = ["رقم الفاتورة", "التاريخ", "المنتج", "الكمية", "سعر الوحدة", "تكلفة الوحدة", "قيمة البند"];
          rows = linesOf(list).map((entry) => row(entry.doc.id + "-" + entry.index, itemName(entry.line.itemId), [
            entry.doc.id.slice(0, 12), dateText(entry.doc.date), itemName(entry.line.itemId), entry.line.q,
            formatMoney(entry.line.p), formatMoney(entry.line.cost), formatMoney(entry.line.q * entry.line.p)
          ], entry.line.q * entry.line.p));
          break;
        }
        case "sales_by_customer":
          headers = ["العميل", "عدد الفواتير", "الإجمالي", "متوسط الفاتورة"];
          rows = groupedDocs(sales, (doc) => partyName(doc.partyId));
          break;
        case "sales_by_item":
          headers = ["المنتج", "عدد البنود", "قيمة البيع", "إجمالي الكمية"];
          rows = groupedLines(sales, (entry) => itemName(entry.line.itemId), (entry) => entry.line.q * entry.line.p);
          break;
        case "sales_by_branch":
          headers = ["الفرع", "عدد الفواتير", "الإجمالي", "متوسط الفاتورة"];
          rows = groupedDocs(sales, branchOf);
          break;
        case "sales_by_payment":
        case "sales_credit_cash":
          headers = ["طريقة الدفع", "عدد الفواتير", "الإجمالي", "متوسط الفاتورة"];
          rows = groupedDocs(sales, (doc) => reportId === "sales_credit_cash" ? (doc.pay === -1 ? "آجل" : "نقدي / حساب") : payName(doc.pay));
          break;
        case "sales_by_hour":
          headers = ["الساعة", "عدد الفواتير", "الإجمالي", "متوسط الفاتورة"];
          rows = groupedDocs(sales, (doc) => String(doc.hour).padStart(2, "0") + ":00");
          break;
        case "sales_by_category":
          headers = ["القسم", "عدد البنود", "الإجمالي", "الكمية"];
          rows = groupedLines(sales, (entry) => snapshot.items.find((item) => item.id === entry.line.itemId)?.cat || "بدون قسم", (entry) => entry.line.q * entry.line.p);
          break;
        case "sales_by_seller":
        case "sellers_performance": {
          headers = ["البائع", "عدد الفواتير", "المبيعات", "المرتجعات", "العمولة"];
          rows = activeSellers.map((seller) => {
            const sellerIds = new Set([seller.id, ...snapshot.sellers.filter(entry => entry.employeeId === seller.id).map(entry => entry.id)]);
            const sellerSales = sales.filter(doc => sellerIds.has(String(doc.sellerId || "")));
            const sellerReturns = salesReturns.filter(doc => sellerIds.has(String(doc.sellerId || "")));
            const sold = total(sellerSales);
            const returned = total(sellerReturns);
            const commission = (sold - returned) * seller.rate / 100;
            return row(seller.id, seller.n, [seller.n, sellerSales.length, formatMoney(sold), formatMoney(returned), formatMoney(commission)], commission);
          });
          totalLabel = "إجمالي العمولات";
          break;
        }
        case "pret_net_purch":
          headers = ["البيان", "عدد الفواتير", "القيمة"];
          rows = [
            row("purchases", "مشتريات", ["المشتريات", purchases.length, formatMoney(total(purchases))], total(purchases)),
            row("returns", "مرتجعات", ["مرتجعات المشتريات", purchaseReturns.length, formatMoney(total(purchaseReturns))], -total(purchaseReturns)),
            row("net", "الصافي", ["صافي المشتريات", purchases.length + purchaseReturns.length, formatMoney(total(purchases) - total(purchaseReturns))], total(purchases) - total(purchaseReturns))
          ];
          totalLabel = "صافي المشتريات";
          explanation = "صافي المشتريات = فواتير الشراء ناقص مرتجعات الشراء خلال الفترة المختارة.";
          break;
        case "sret_total":
        case "pret_total":
        case "sret_detail":
        case "pret_detail": {
          const list = reportId.startsWith("sret") ? salesReturns : purchaseReturns;
          headers = ["رقم المرتجع", "التاريخ", "الفرع", "الطرف", "السبب", "عدد البنود", "القيمة"];
          rows = list.map((doc) => row(doc.id, partyName(doc.partyId), [
            doc.id.slice(0, 12), dateText(doc.date), branchOf(doc), partyName(doc.partyId), doc.reason || "غير مسجل", doc.cart.length, formatMoney(doc.total)
          ], doc.total));
          totalLabel = "إجمالي المرتجعات";
          break;
        }
        case "sret_by_customer":
        case "pret_by_supplier":
          headers = ["الطرف", "عدد المرتجعات", "الإجمالي", "متوسط المرتجع"];
          rows = groupedDocs(reportId === "sret_by_customer" ? salesReturns : purchaseReturns, (doc) => partyName(doc.partyId));
          totalLabel = "إجمالي المرتجعات";
          break;
        case "sret_by_item":
        case "pret_by_item":
          headers = ["المنتج", "عدد البنود", "قيمة المرتجع", "الكمية"];
          rows = groupedLines(reportId === "sret_by_item" ? salesReturns : purchaseReturns, (entry) => itemName(entry.line.itemId), (entry) => entry.line.q * entry.line.p);
          totalLabel = "قيمة المرتجعات";
          break;
        case "sret_by_reason":
        case "pret_reasons":
          headers = ["سبب الإرجاع", "عدد المرتجعات", "الإجمالي", "متوسط المرتجع"];
          rows = groupedDocs(reportId === "sret_by_reason" ? salesReturns : purchaseReturns, (doc) => doc.reason || "غير مسجل");
          totalLabel = "إجمالي المرتجعات";
          break;
        case "purch_total":
          headers = ["المؤشر", "القيمة"];
          rows = [row("count", "عدد الفواتير", ["عدد فواتير الشراء", purchases.length], purchases.length), row("sum", "الإجمالي", ["إجمالي المشتريات", formatMoney(total(purchases))], total(purchases))];
          totalLabel = "إجمالي المشتريات";
          break;
        case "purch_by_supplier":
          headers = ["المورد", "عدد الفواتير", "إجمالي الشراء", "متوسط الفاتورة"];
          rows = groupedDocs(purchases, (doc) => partyName(doc.partyId));
          break;
        case "purch_by_item":
          headers = ["المنتج", "عدد البنود", "قيمة الشراء", "الكمية"];
          rows = groupedLines(purchases, (entry) => itemName(entry.line.itemId), (entry) => entry.line.q * entry.line.p);
          break;
        case "purch_by_branch":
          headers = ["الفرع", "عدد الفواتير", "إجمالي الشراء", "متوسط الفاتورة"];
          rows = groupedDocs(purchases, branchOf);
          break;
        case "purch_last_price": {
          headers = ["الكود", "المنتج", "المورد", "التاريخ", "آخر سعر شراء"];
          rows = activeItems.map((item) => {
            const latest = snapshot.docs.filter((doc) => doc.name === "المشتريات" && doc.cart.some((line) => line.itemId === item.id))
              .sort((a, b) => b.date.localeCompare(a.date))[0];
            const line = latest?.cart.find((entry) => entry.itemId === item.id);
            return row(item.id, item.n, [item.code, item.n, latest ? partyName(latest.partyId) : "—", latest?.date ? dateText(latest.date) : "—", line ? formatMoney(line.p) : "—"], line?.p || 0);
          });
          break;
        }
        case "inv_balances":
        case "branches_stock_compare": {
          headers = ["المنتج", "الفرع", "الكمية", "تكلفة الوحدة", "قيمة الرصيد"];
          rows = activeItems.flatMap((item) => snapshot.branches.filter((branch) => !branch.off &&
            (appliedFilters.branch === "all" || branch.id === appliedFilters.branch)).map((branch) => {
            const qty = getItemStock(item, branch.id);
            return row(item.id + "-" + branch.id, item.n, [item.n, branch.n, qty, formatMoney(item.cost), formatMoney(qty * item.cost)], qty * item.cost);
          }));
          totalLabel = "قيمة الرصيد بالتكلفة";
          explanation = "الرصيد الحالي من بطاقة المنتج لكل فرع، والقيمة محسوبة بالتكلفة الحالية المسجلة للمنتج.";
          break;
        }
        case "inv_valuation":
        case "inv_cost": {
          headers = ["الكود", "المنتج", "إجمالي الكمية", "التكلفة", "قيمة المخزون"];
          rows = activeItems.map((item) => {
            const qty = reportStockFor(item);
            return row(item.id, item.cat || "بدون قسم", [item.code, item.n, qty, formatMoney(item.cost), formatMoney(qty * item.cost)], qty * item.cost);
          });
          totalLabel = "قيمة المخزون بالتكلفة";
          break;
        }
        case "inv_low_stock":
          headers = ["الكود", "المنتج", "الرصيد", "حد الطلب", "العجز"];
          rows = activeItems.filter((item) => item.min > 0 && reportStockFor(item) < item.min).map((item) =>
            row(item.id, item.n, [item.code, item.n, reportStockFor(item), item.min, item.min - reportStockFor(item)], item.min - reportStockFor(item)));
          totalLabel = "إجمالي العجز بالوحدات";
          break;
        case "inv_out_of_stock":
          headers = ["الكود", "المنتج", "القسم", "التكلفة"];
          rows = activeItems.filter((item) => reportStockFor(item) <= 0).map((item) =>
            row(item.id, item.cat || "بدون", [item.code, item.n, item.cat || "بدون", formatMoney(item.cost)], item.cost));
          break;
        case "inv_stagnant": {
          const moved = new Set(sales.flatMap((doc) => doc.cart.map((line) => line.itemId)));
          headers = ["الكود", "المنتج", "الرصيد الحالي", "قيمة الرصيد"];
          rows = activeItems.filter((item) => !moved.has(item.id)).map((item) => {
            const qty = reportStockFor(item);
            return row(item.id, item.n, [item.code, item.n, qty, formatMoney(qty * item.cost)], qty * item.cost);
          });
          break;
        }
        case "inv_no_price":
        case "items_no_price":
        case "inv_no_cost":
        case "items_no_cost":
        case "items_catalog":
        case "items_by_cat":
        case "inv_by_category": {
          let list = activeItems;
          if (reportId.includes("no_price")) list = list.filter((item) => item.price <= 0);
          else if (reportId.includes("no_cost")) list = list.filter((item) => item.cost <= 0);
          if (reportId === "items_by_cat" || reportId === "inv_by_category") {
            headers = ["القسم", "عدد المنتجات", "إجمالي الكمية", "قيمة المخزون"];
            const map = new Map<string, { count: number; quantity: number; value: number }>();
            list.forEach((item) => {
              const key = item.cat || "بدون قسم";
              const current = map.get(key) || { count: 0, quantity: 0, value: 0 };
              const qty = reportStockFor(item);
              current.count += 1; current.quantity += qty; current.value += qty * item.cost; map.set(key, current);
            });
            rows = Array.from(map.entries()).map(([key, value]) => row(key, key, [key, value.count, value.quantity, formatMoney(value.value)], value.value));
          } else {
            headers = ["كود الصنف", "اسم الصنف", "القسم", "الوحدة", "سعر الشراء", "سعر البيع", "الكمية", "حد الطلب"];
            rows = list.map((item) => row(item.id, item.cat || "بدون", [item.code, item.n, item.cat || "بدون", item.unit, formatMoney(item.cost), formatMoney(item.price), reportStockFor(item), Number(item.min || 0)], reportStockFor(item) * item.cost));
          }
          break;
        }
        case "inv_item_movement":
        case "inv_period_movement":
        case "inv_item_card":
        case "trf_detailed":
        case "trf_by_item":
        case "trf_by_branch":
        case "adj_detailed":
        case "adj_surplus":
        case "adj_deficit":
        case "adj_by_branch":
        case "adj_by_item":
        case "adj_waste": {
          let list = stockMoves;
          if (reportId.startsWith("trf_")) list = list.filter((entry) => entry.type.includes("تحويل"));
          if (reportId.startsWith("adj_")) {
            list = list.filter((entry) => !["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"].includes(entry.type));
            if (reportId === "adj_surplus") list = list.filter((entry) => entry.quantity > 0);
            if (reportId === "adj_deficit") list = list.filter((entry) => entry.quantity < 0);
            if (reportId === "adj_waste") list = list.filter((entry) => entry.type.includes("تالف") || entry.type.includes("هالك"));
          }
          if (reportId === "inv_item_card" || reportId === "inv_item_movement") list = list.filter((entry) => entry.itemId === selectedItemId);
          if (reportId === "trf_by_item" || reportId === "adj_by_item") {
            headers = ["المنتج", "عدد الحركات", "إجمالي الكمية", "قيمة الحركة"];
            rows = groupValues(list.map((entry) => ({ key: itemName(entry.itemId), amount: Math.abs(entry.quantity) * entry.unitCost, quantity: Math.abs(entry.quantity) })));
          } else if (reportId === "trf_by_branch" || reportId === "adj_by_branch") {
            headers = ["الفرع", "عدد الحركات", "إجمالي الكمية", "قيمة الحركة"];
            rows = groupValues(list.map((entry) => ({ key: branchName(entry.branchId), amount: Math.abs(entry.quantity) * entry.unitCost, quantity: Math.abs(entry.quantity) })));
          } else {
            headers = ["التاريخ", "الحركة", "المنتج", "الفرع", "الكمية", "قيمة الحركة", "البيان"];
            rows = list.slice().reverse().map((entry) => row(entry.id, itemName(entry.itemId), [
              dateText(entry.date), entry.type, itemName(entry.itemId), branchName(entry.branchId), entry.quantity,
              formatMoney(Math.abs(entry.quantity) * entry.unitCost), entry.note || "—"
            ], entry.quantity * entry.unitCost));
          }
          totalLabel = "قيمة الحركة بالتكلفة";
          break;
        }
        case "cust_balances":
        case "supp_balances": {
          const customer = reportId === "cust_balances";
          const kind = customer ? 1 : 0;
          headers = ["الاسم", "الهاتف", "الرصيد الحالي", "وصف الرصيد"];
          rows = activeParties.filter((party) => party.c === kind).map((party) =>
            row(party.id, party.n, [party.n, party.phone || "—", formatMoney(reportPartyBalance(party)),
              reportPartyBalance(party) > 0 ? (customer ? "مستحق لنا" : "مستحق للمورد") : reportPartyBalance(party) < 0 ? "رصيد لصالح الطرف" : "متزن"], reportPartyBalance(party)));
          totalLabel = "صافي الأرصدة الحالية";
          explanation = "الرصيد الحالي لا يتأثر بفلتر التاريخ؛ فهو يعكس الرصيد الموجود الآن في حساب الطرف.";
          break;
        }
        case "cust_analysis": {
          const customers = activeParties.filter((party) => party.c === 1);
          headers = ["العميل", "عدد فواتير الفترة", "مبيعات الفترة", "أول تعامل", "آخر تعامل", "الرصيد الحالي", "الحالة"];
          rows = customers.map((party) => {
            const allSales = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.partyId === party.id).sort((a, b) => a.date.localeCompare(b.date));
            const periodSales = sales.filter((doc) => doc.partyId === party.id);
            const firstDate = allSales[0]?.date || "";
            const lastDate = allSales.length ? allSales[allSales.length - 1].date : "";
            return row(party.id, party.n, [
              party.n, periodSales.length, formatMoney(total(periodSales)),
              firstDate ? dateText(firstDate) : "لم يتعامل",
              lastDate ? dateText(lastDate) : "—",
              formatMoney(reportPartyBalance(party)), periodSales.length ? "نشط في الفترة" : allSales.length ? "بلا تعامل في الفترة" : "لم يتعامل مطلقًا"
            ], total(periodSales));
          });
          explanation = "عدد الفواتير والإجمالي محسوبان داخل الفترة، بينما أول وآخر تعامل والرصيد الحالي محسوبة من كامل سجل العميل.";
          break;
        }
        case "cust_statement":
        case "supp_statement": {
          const kind = reportId === "cust_statement" ? 1 : 0;
          headers = ["التاريخ", "الحساب", "الحركة", "التغير", "الرصيد بعدها"];
          rows = partyMoves.filter((entry) => snapshot.parties.find((party) => party.id === entry.partyId)?.c === kind).map((entry) =>
            row(entry.id, partyName(entry.partyId), [dateText(entry.date), partyName(entry.partyId), entry.type, formatMoney(entry.amount), formatMoney(entry.after)], entry.amount));
          break;
        }
        case "cust_sales":
        case "supp_purchases":
        case "supp_returns": {
          const customer = reportId === "cust_sales";
          const kind = customer ? 1 : 0;
          const list = customer ? sales : reportId === "supp_returns" ? purchaseReturns : purchases;
          headers = ["الطرف", "عدد المستندات", "الإجمالي", "متوسط المستند"];
          rows = activeParties.filter((party) => party.c === kind).map((party) => {
            const mine = list.filter((doc) => doc.partyId === party.id);
            const value = total(mine);
            return row(party.id, party.n, [party.n, mine.length, formatMoney(value), formatMoney(mine.length ? value / mine.length : 0)], value);
          }).filter((entry) => Number(entry.cells[1]) > 0);
          break;
        }
        case "suppliers_analysis": {
          const suppliers = activeParties.filter((party) => party.c === 0);
          headers = ["المورد", "عدد الفواتير", "إجمالي المشتريات", "المرتجع", "الصافي في الفترة", "آخر تعامل", "يوم بلا تعامل", "الرصيد الحالي"];
          rows = suppliers.map((party) => {
            const buys = purchases.filter((doc) => doc.partyId === party.id);
            const returns = purchaseReturns.filter((doc) => doc.partyId === party.id);
            const allSupplierDocs = snapshot.docs.filter((doc) =>
              (doc.name === "المشتريات" || doc.name === "مرتجع مشتريات") && doc.partyId === party.id
            ).sort((a, b) => b.date.localeCompare(a.date));
            const lastDate = allSupplierDocs[0]?.date || "";
            const idleDays = lastDate ? Math.max(0, Math.floor((Date.parse(today()) - Date.parse(lastDate)) / 86400000)) : null;
            const bought = total(buys);
            const returned = total(returns);
            return row(party.id, party.n, [
              party.n, buys.length, formatMoney(bought), formatMoney(returned), formatMoney(bought - returned),
              lastDate ? dateText(lastDate) : "لم يشترِ مطلقًا", idleDays === null ? "—" : idleDays, formatMoney(reportPartyBalance(party))
            ], bought - returned);
          });
          explanation = "يظهر كل مورد نشط حتى لو لم يحدث تعامل معه في الفترة. بيانات آخر تعامل محسوبة من كل التاريخ، بينما عدد الفواتير والمشتريات والمرتجعات محسوبة داخل الفترة. الرصيد الحالي من كشف الحساب.";
          totalLabel = "صافي المشتريات في الفترة";
          break;
        }
        case "supp_aging":
        case "cust_aging": {
          const customer = reportId === "cust_aging";
          const kind = customer ? 1 : 0;
          const labels = ["حتى 30 يومًا", "31 إلى 60 يومًا", "61 إلى 90 يومًا", "أكثر من 90 يومًا", "غير مؤرخ"];
          const agingRows: QueryDataRow[] = [];
          activeParties.filter((party) => party.c === kind && reportPartyBalance(party) > 0).forEach((party) => {
            let remaining = reportPartyBalance(party);
            const invoices = snapshot.docs.filter((doc) => doc.name === (customer ? "المبيعات" : "المشتريات") && doc.pay === -1 && doc.partyId === party.id)
              .slice().sort((a, b) => b.date.localeCompare(a.date));
            invoices.forEach((doc) => {
              if (remaining <= 0) return;
              const amount = Math.min(remaining, doc.total);
              const age = Math.max(0, Math.floor((Date.parse(today()) - Date.parse(doc.date)) / 86400000));
              const label = age <= 30 ? labels[0] : age <= 60 ? labels[1] : age <= 90 ? labels[2] : labels[3];
              agingRows.push(row(party.id + "-" + doc.id, label, [party.n, label, dateText(doc.date), formatMoney(amount)], amount));
              remaining -= amount;
            });
            if (remaining > 0) agingRows.push(row(party.id + "-unmatched", labels[4], [party.n, labels[4], "—", formatMoney(remaining)], remaining));
          });
          headers = [customer ? "العميل" : "المورد", "عمر الدين", "تاريخ الفاتورة", "المبلغ"];
          rows = agingRows;
          totalLabel = "إجمالي المديونية";
          explanation = "تقدير يعتمد على الفواتير الآجلة والرصيد الحالي، ويفترض تغطية السداد للأقدم أولًا. الرصيد الذي لا يقابله مستند آجل يظهر كغير مؤرخ.";
          break;
        }
        case "supp_payments": {
          const supplierIds = new Set(activeParties.filter((party) => party.c === 0).map((party) => party.id));
          const vouchers = snapshot.vouchers.filter((voucher) => !voucher.off && inDateRange(voucher.date) && supplierIds.has(voucher.partyId));
          headers = ["التاريخ", "نوع السند", "المورد", "المبلغ", "البيان"];
          rows = vouchers.map((voucher) => row(voucher.id, partyName(voucher.partyId), [
            dateText(voucher.date), voucher.type, partyName(voucher.partyId), formatMoney(sum(voucher.parts)), voucher.note || "—"
          ], sum(voucher.parts)));
          break;
        }
        case "cash_balances":
          headers = ["الحساب", "الرصيد الحالي"];
          rows = ACCOUNTS.map((name, index) => row(String(index), name, [name, formatMoney(snapshot.balances[index] || 0)], snapshot.balances[index] || 0));
          totalLabel = "إجمالي الأرصدة الحالية";
          explanation = "الأرصدة الحالية لا تتغير بفلتر التاريخ.";
          break;
        case "cash_movements":
          headers = ["التاريخ", "الحساب", "البيان", "وارد", "صادر", "صافي الحركة"];
          rows = ledger.map((entry) => row(entry.id, ACCOUNTS[entry.a], [
            dateText(entry.date), ACCOUNTS[entry.a], entry.text,
            entry.amount > 0 ? formatMoney(entry.amount) : "—",
            entry.amount < 0 ? formatMoney(-entry.amount) : "—", formatMoney(entry.amount)
          ], entry.amount));
          break;
        case "cash_vouchers": {
          const list = snapshot.vouchers.filter((voucher) => !voucher.off && inDateRange(voucher.date) &&
            (!reportBranchId || String(voucher.branchId || snapshot.parties.find((party)=>party.id===voucher.partyId)?.branchId || primaryBranchId) === reportBranchId));
          headers = ["التاريخ", "نوع السند", "الطرف", "المبلغ", "البيان"];
          rows = list.map((voucher) => row(voucher.id, partyName(voucher.partyId), [
            dateText(voucher.date), voucher.type, partyName(voucher.partyId), formatMoney(sum(voucher.parts)), voucher.note || "—"
          ], sum(voucher.parts)));
          break;
        }
        case "cash_checks": {
          const list = snapshot.checks.filter((check) => inDateRange(check.due));
          headers = ["رقم الشيك", "الطرف", "النوع", "المبلغ", "الاستحقاق", "الحالة"];
          rows = list.map((check) => row(check.id, check.status, [
            check.no, partyName(check.partyId), check.direction === "in" ? "وارد" : "صادر", formatMoney(check.amount), dateText(check.due), check.status
          ], check.amount));
          break;
        }
        case "cash_matches": {
          const list = snapshot.matches.filter((match) => inDateRange(match.date));
          headers = ["تاريخ المطابقة", "رصيد كشف البنك", "رصيد الدفاتر", "الفرق", "الحالة"];
          rows = list.map((match) => {
            const difference = match.statement - match.book;
            return row(match.id, difference ? "يوجد فرق" : "مطابق", [dateText(match.date), formatMoney(match.statement), formatMoney(match.book), formatMoney(difference), difference ? "يوجد فرق" : "مطابق"], difference);
          });
          break;
        }
        case "expenses_detail":
        case "expenses_by_category":
        case "income_by_category": {
          const kind = reportId === "income_by_category" ? "إيراد" : "مصروف";
          const list = reportId === "expenses_detail" ? expenses : expenses.filter((entry) => entry.kind === kind);
          if (reportId === "expenses_detail") {
            headers = ["التاريخ", "النوع", "البند", "الحساب", "المبلغ", "البيان"];
            rows = list.map((entry) => row(entry.id, entry.category, [
              dateText(entry.date), entry.kind, entry.category, ACCOUNTS[entry.account], formatMoney(entry.amount), entry.note || "—"
            ], entry.kind === "مصروف" ? -entry.amount : entry.amount));
          } else {
            headers = ["البند", "عدد الحركات", "الإجمالي", "متوسط الحركة"];
            rows = groupValues(list.map((entry) => ({ key: entry.category, amount: entry.amount })));
          }
          totalLabel = reportId === "income_by_category" ? "إجمالي الإيرادات" : reportId === "expenses_by_category" ? "إجمالي المصروفات" : "صافي الحركة";
          break;
        }
        case "invoices_profit": {
          const returnByInvoice = new Map<string, number>();
          salesReturns.forEach((doc) => { if (doc.refId) returnByInvoice.set(doc.refId, (returnByInvoice.get(doc.refId) || 0) + doc.total); });
          headers = ["رقم الفاتورة", "التاريخ", "الفرع", "العميل", "المبيعات", "التكلفة", "المرتجع المرتبط", "الربح التقديري"];
          rows = sales.map((doc) => {
            const cost = sum(doc.cart.map((line) => line.q * line.cost));
            const returned = returnByInvoice.get(doc.id) || 0;
            const profit = doc.total - cost - returned;
            return row(doc.id, partyName(doc.partyId), [
              doc.id.slice(0, 12), dateText(doc.date), branchOf(doc), partyName(doc.partyId),
              formatMoney(doc.total), formatMoney(cost), formatMoney(returned), formatMoney(profit)
            ], profit);
          });
          totalLabel = "الربح التقديري";
          explanation = "الربح التقديري = صافي الفاتورة − تكلفة البضاعة − المرتجعات المرتبطة. لا يشمل المصروفات التشغيلية أو الضرائب.";
          break;
        }
        case "items_profit":
        case "customers_profit":
        case "branches_profit": {
          const keyOf = (entry: QueryLine) => reportId === "items_profit" ? itemName(entry.line.itemId) :
            reportId === "customers_profit" ? partyName(entry.doc.partyId) : branchOf(entry.doc);
          rows = profitBy(keyOf);
          headers = ["الكيان", "الربح التقديري"];
          totalLabel = "صافي الربح التقديري";
          break;
        }
        case "losing_items": {
          const losing = linesOf(sales).filter((entry) => entry.line.p < entry.line.cost);
          headers = ["المنتج", "رقم الفاتورة", "الكمية", "سعر البيع", "التكلفة", "الخسارة"];
          rows = losing.map((entry) => {
            const loss = entry.line.q * (entry.line.cost - entry.line.p);
            return row(entry.doc.id + "-" + entry.index, itemName(entry.line.itemId), [
              itemName(entry.line.itemId), entry.doc.id.slice(0, 10), entry.line.q, formatMoney(entry.line.p), formatMoney(entry.line.cost), formatMoney(loss)
            ], -loss);
          });
          totalLabel = "إجمالي الخسارة التقديرية";
          break;
        }
        case "cost_analysis": {
          const lines = linesOf(sales);
          const ids = Array.from(new Set(lines.map((entry) => entry.line.itemId)));
          headers = ["المنتج", "الكمية", "قيمة البيع", "التكلفة", "هامش الربح"];
          rows = ids.map((id) => {
            const mine = lines.filter((entry) => entry.line.itemId === id);
            const quantity = sum(mine.map((entry) => entry.line.q));
            const revenue = sum(mine.map((entry) => entry.line.q * entry.line.p));
            const cost = sum(mine.map((entry) => entry.line.q * entry.line.cost));
            return row(id, itemName(id), [itemName(id), quantity, formatMoney(revenue), formatMoney(cost), formatMoney(revenue - cost)], revenue - cost);
          });
          break;
        }
        case "cost_center_activity":
        case "cost_center_profitability":
        case "cost_center_balances": {
          const selected = snapshot.costCenters.find((center) => center.id === costCenterReportId);
          const centerIds = new Set<string>();
          if (selected) {
            centerIds.add(selected.id);
            if (costCenterIncludeChildren) {
              let changed = true;
              while (changed) {
                changed = false;
                snapshot.costCenters.forEach((center) => {
                  if (center.parentId && centerIds.has(center.parentId) && !centerIds.has(center.id)) {
                    centerIds.add(center.id);
                    changed = true;
                  }
                });
              }
            }
          }
          const reportEntries = snapshot.journalEntries.filter((entry) =>
            entry.status === "تمت" &&
            (reportId === "cost_center_balances"
              ? (!appliedFilters.to || entry.date <= appliedFilters.to)
              : inDateRange(entry.date)) &&
            (appliedFilters.branch === "all" || (() => {
              const invoice = snapshot.docs.find((doc) => doc.id === entry.sourceDocumentId);
              const expense = snapshot.expenses.find((item) => item.id === entry.sourceDocumentId);
              const voucher = snapshot.vouchers.find((item) => item.id === entry.sourceDocumentId);
              return (entry.branchId || invoice?.branchId || expense?.branchId || voucher?.branchId || primaryBranchId) === appliedFilters.branch;
            })())
          );
          const allocationsFor = (line: ShopSnapshot["journalEntries"][number]["lines"][number]) =>
            line.costCenterAllocations?.length ? line.costCenterAllocations :
              line.costCenterId ? [{ costCenterId: line.costCenterId, percentage: 100 }] : [];
          const mapped = reportEntries.flatMap((entry) => entry.lines.flatMap((line, lineIndex) =>
            allocationsFor(line)
              .filter((allocation) => (!selected || centerIds.has(allocation.costCenterId)) &&
                snapshot.costCenters.some((center) => center.id === allocation.costCenterId))
              .filter((allocation) => reportId !== "cost_center_profitability" || line.account.startsWith("4") || line.account.startsWith("5"))
              .filter((allocation) => reportId !== "cost_center_balances" || line.account.startsWith("1") || line.account.startsWith("2") || line.account.startsWith("3"))
              .map((allocation, allocationIndex) => {
                const center = snapshot.costCenters.find((item) => item.id === allocation.costCenterId);
                const percentage = Number(allocation.percentage || 0);
                const debit = Math.round(Number(line.debit || 0) * percentage) / 100;
                const credit = Math.round(Number(line.credit || 0) * percentage) / 100;
                return { id: entry.id + ":" + lineIndex + ":" + allocationIndex, entry, line, centerName: center?.name || "مركز محذوف", centerCode: center?.code || "", percentage, debit, credit };
              })
          ));
          if (reportId === "cost_center_activity") {
            headers = ["مركز التكلفة", "رقم القيد", "التاريخ", "الحساب", "البيان", "نسبة التحميل", "مدين", "دائن"];
            rows = mapped.map((item) => row(item.id, item.centerName, [
              item.centerCode + " · " + item.centerName, item.entry.no, dateText(item.entry.date),
              item.line.account + " · " + (snapshot.financeAccounts.find((account) => account.code === item.line.account)?.name || ""),
              item.line.note || item.entry.description, item.percentage.toFixed(2) + "%",
              formatMoney(item.debit), formatMoney(item.credit)
            ], item.debit - item.credit));
            totalLabel = "صافي حركة المراكز";
          } else if (reportId === "cost_center_profitability") {
            const grouped = new Map<string, { revenue: number; expenses: number; count: number }>();
            mapped.forEach((item) => {
              const current = grouped.get(item.centerCode + " · " + item.centerName) || { revenue: 0, expenses: 0, count: 0 };
              if (item.line.account.startsWith("4")) current.revenue += item.credit - item.debit;
              if (item.line.account.startsWith("5")) current.expenses += item.debit - item.credit;
              current.count += 1;
              grouped.set(item.centerCode + " · " + item.centerName, current);
            });
            headers = ["مركز التكلفة", "عدد السطور", "الإيرادات", "المصروفات", "صافي النتيجة"];
            rows = Array.from(grouped.entries()).sort((a,b) => (b[1].revenue-b[1].expenses) - (a[1].revenue-a[1].expenses)).map(([name,value]) =>
              row(name, name, [name, value.count, formatMoney(value.revenue), formatMoney(value.expenses), formatMoney(value.revenue-value.expenses)], value.revenue-value.expenses)
            );
            totalLabel = "صافي نتيجة مراكز التكلفة";
          } else {
            const grouped = new Map<string, { debit: number; credit: number }>();
            mapped.forEach((item) => {
              const key = item.line.account + " · " + (snapshot.financeAccounts.find((account) => account.code === item.line.account)?.name || "");
              const current = grouped.get(key) || { debit: 0, credit: 0 };
              current.debit += item.debit;
              current.credit += item.credit;
              grouped.set(key, current);
            });
            headers = ["الحساب", "مدين", "دائن", "الرصيد"];
            rows = Array.from(grouped.entries()).sort((a,b) => a[0].localeCompare(b[0])).map(([name,value]) =>
              row(name, name, [name, formatMoney(value.debit), formatMoney(value.credit), formatMoney(value.debit-value.credit)], value.debit-value.credit)
            );
            explanation = "يعرض أرصدة الحسابات المرتبطة بالمركز حتى تاريخ النهاية، ولا يطبق تاريخ البداية على الأرصدة الافتتاحية.";
            totalLabel = "صافي أرصدة الحسابات";
          }
          if (!selected) explanation += " اختر مركزًا محددًا لتصفية التقرير، أو اترك الاختيار فارغًا لعرض كل المراكز.";
          break;
        }
        case "branches_compare": {
          headers = ["الفرع", "المستندات", "المبيعات", "مرتجع البيع", "المشتريات", "مرتجع الشراء", "صافي المبيعات"];
          rows = snapshot.branches.filter((branch) => !branch.off && (appliedFilters.branch === "all" || branch.id === appliedFilters.branch)).map((branch) => {
            const branchDocs = docs.filter((doc) => (doc.branchId || primaryBranchId) === branch.id);
            const sold = total(branchDocs.filter((doc) => doc.name === "المبيعات"));
            const soldRet = total(branchDocs.filter((doc) => doc.name === "مرتجع مبيعات"));
            const bought = total(branchDocs.filter((doc) => doc.name === "المشتريات"));
            const boughtRet = total(branchDocs.filter((doc) => doc.name === "مرتجع مشتريات"));
            return row(branch.id, branch.n, [branch.n, branchDocs.length, formatMoney(sold), formatMoney(soldRet), formatMoney(bought), formatMoney(boughtRet), formatMoney(sold - soldRet)], sold - soldRet);
          });
          break;
        }
        case "tax_detail":
        case "tax_summary": {
          const taxDocs = docs.filter((doc) => doc.status !== "cancelled" &&
            (Number(doc.taxAmount || 0) + Number(doc.taxIncludedAmount || 0)) > 0);
          const taxRows = [
            ...taxDocs.map((doc) => ({
              id: doc.id, group: doc.name,
              date: doc.date, type: doc.name, party: partyName(doc.partyId),
              base: Math.max(0, Number(doc.total || 0) - Number(doc.taxAmount || 0) - Number(doc.taxIncludedAmount || 0)),
              tax: Number(doc.taxAmount || 0) + Number(doc.taxIncludedAmount || 0),
              amount: Number(doc.total || 0)
            })),
            ...expenses.filter((entry) => Number(entry.taxAmount || 0) > 0).map((entry) => ({
              id: entry.id, group: entry.kind, date: entry.date, type: entry.kind,
              party: entry.category, base: Math.max(0, Number(entry.total || entry.amount || 0) - Number(entry.taxAmount || 0)),
              tax: Number(entry.taxAmount || 0), amount: Number(entry.total || entry.amount || 0)
            }))
          ];
          if (reportId === "tax_summary") {
            headers = ["نوع الحركة", "عدد المستندات", "وعاء الضريبة", "قيمة الضريبة", "الإجمالي"];
            const grouped = new Map<string, { count: number; base: number; tax: number; amount: number }>();
            taxRows.forEach((entry) => {
              const value = grouped.get(entry.type) || { count: 0, base: 0, tax: 0, amount: 0 };
              value.count += 1; value.base += entry.base; value.tax += entry.tax; value.amount += entry.amount;
              grouped.set(entry.type, value);
            });
            rows = Array.from(grouped.entries()).map(([type, value]) =>
              row(type, type, [type, value.count, formatMoney(value.base), formatMoney(value.tax), formatMoney(value.amount)], value.tax));
          } else {
            headers = ["التاريخ", "نوع الحركة", "الطرف / البند", "وعاء الضريبة", "الضريبة", "الإجمالي"];
            rows = taxRows.map((entry) => row(entry.id, entry.group, [
              dateText(entry.date), entry.type, entry.party, formatMoney(entry.base), formatMoney(entry.tax), formatMoney(entry.amount)
            ], entry.tax));
          }
          totalLabel = "إجمالي الضريبة المسجلة";
          explanation = "يعرض الضريبة المسجلة فعليًا في فواتير البيع والشراء والمرتجعات والمصروفات ضمن الفترة والفرع. لا يُنشئ ضريبة تقديرية للسجلات التي لا تحتوي على قيمة ضريبية.";
          break;
        }
        case "serials_detail": {
          const serialRows = specializedRecords.filter(({ record }) => String(record.serial || "").trim())
            .filter(({ record }) => (!reportBranchId || !record.branchId || String(record.branchId) === reportBranchId) &&
              inDateRange(String(record.purchaseDate || record.warrantyStart || "")));
          const serialMap = new Map<string, { itemCode: string; device: string; customer: string; purchaseDate: string; warrantyStart: string; warrantyEnd: string; status: string }>();
          serialRows.forEach(({ record }) => {
            const serial = String(record.serial || "").trim();
            const current = serialMap.get(serial) || { itemCode: "", device: "", customer: "", purchaseDate: "", warrantyStart: "", warrantyEnd: "", status: "" };
            current.itemCode ||= String(record.itemCode || record.code || "");
            current.device ||= String(record.device || record.itemName || record.name || "");
            current.customer ||= String(record.customer || "");
            current.purchaseDate ||= String(record.purchaseDate || "");
            current.warrantyStart ||= String(record.warrantyStart || "");
            current.warrantyEnd ||= String(record.warrantyEnd || "");
            current.status ||= String(record.status || "");
            serialMap.set(serial, current);
          });
          headers = ["الرقم التسلسلي", "كود الصنف", "الجهاز", "العميل", "تاريخ الشراء", "بداية الضمان", "نهاية الضمان", "الحالة"];
          rows = Array.from(serialMap.entries()).map(([serial, value]) => row(serial, value.device || value.itemCode || serial, [
            serial, value.itemCode || "—", value.device || "—", value.customer || "—",
            value.purchaseDate ? dateText(value.purchaseDate) : "—",
            value.warrantyStart ? dateText(value.warrantyStart) : "—",
            value.warrantyEnd ? dateText(value.warrantyEnd) : "—", value.status || "مسجل"
          ]));
          explanation = "السجل مجمّع من بيانات السيريالات والضمان المسجلة في وحدات الأنشطة. لا تظهر أرقام غير مسجلة.";
          break;
        }
        case "expiry_batches": {
          const batches = specializedRecords.filter(({ record }) => String(record.expiry || "").trim() && String(record.batchNo || "").trim())
            .filter(({ record }) => (!reportBranchId || !record.branchId || String(record.branchId) === reportBranchId) &&
              inDateRange(String(record.expiry || "")));
          headers = ["الصنف", "رقم التشغيلة", "الكمية", "تاريخ الانتهاء", "الحالة", "الأيام المتبقية"];
          rows = batches.map(({ record }, index) => {
            const expiry = String(record.expiry);
            const days = Math.ceil((Date.parse(expiry + "T00:00:00") - Date.parse(today() + "T00:00:00")) / 86400000);
            const status = days < 0 ? "منتهية" : days <= 30 ? "تنتهي خلال 30 يومًا" : "سارية";
            return row(String(record.id || record.batchNo || index), String(record.name || record.code || "تشغيلة"), [
              String(record.name || record.code || "—"), String(record.batchNo), Number(record.quantity || 0),
              dateText(expiry), status, days
            ], Number(record.quantity || 0));
          });
          explanation = "يعتمد التقرير على التشغيلات التي تحتوي على رقم تشغيلة وتاريخ انتهاء وكمية مسجلة. فترة التقرير تحدد تاريخ انتهاء السجلات المعروضة.";
          break;
        }
        case "installments_due": {
          const specializedInstallments = specializedRecords.filter(({ record }) =>
            String(record.dueDate || "").trim() && Number(record.amount || 0) > 0 &&
            (record.contractNo !== undefined || record.installmentAmount !== undefined || record.remaining !== undefined)
          ).map(({ systemKey, record }) => ({
            id: String(record.id || systemKey + "-" + record.dueDate),
            party: String(record.customer || record.client || record.name || "غير محدد"),
            reference: String(record.contractNo || record.invoiceNo || "—"),
            dueDate: String(record.dueDate), amount: Number(record.amount || 0),
            paid: Number(record.paid || 0), remaining: Math.max(0, Number(record.remaining ?? (Number(record.amount || 0) - Number(record.paid || 0)))),
            status: String(record.status || "")
          }));
          const loanInstallments = snapshot.hrms.loans.filter((loan) => String(loan.dueDate || loan.firstInstallmentDate || "").trim())
            .map((loan) => ({
              id: loan.id, party: String(loan.name || loan.employee || "موظف"),
              reference: String(loan.contractNo || "سلفة موظف"),
              dueDate: String(loan.dueDate || loan.firstInstallmentDate),
              amount: Number(loan.installmentAmount || loan.monthly || (Number(loan.amount || 0) / Math.max(1, Number(loan.installments || 1)))),
              paid: Number(loan.paid || 0), remaining: Number(loan.remaining ?? Math.max(0, Number(loan.amount || 0) - Number(loan.paid || 0))),
              status: String(loan.status || "")
            }));
          const allInstallments = [...specializedInstallments, ...loanInstallments].filter((entry) => inDateRange(entry.dueDate));
          headers = ["الطرف", "رقم العقد / المرجع", "تاريخ الاستحقاق", "قيمة القسط", "المحصل", "المتبقي", "الحالة"];
          rows = allInstallments.map((entry) => {
            const status = entry.remaining <= 0 ? "مدفوع" : entry.dueDate < today() ? "متأخر" : entry.paid > 0 ? "مدفوع جزئيًا" : "مستحق";
            return row(entry.id, status, [entry.party, entry.reference, dateText(entry.dueDate), formatMoney(entry.amount),
              formatMoney(entry.paid), formatMoney(entry.remaining), entry.status || status], entry.remaining);
          });
          totalLabel = "إجمالي الأقساط المتبقية";
          explanation = "يعرض الأقساط التي لها تاريخ استحقاق مسجل في وحدات العقارات والسلف الوظيفية، ويحسب المتبقي من القيمة والتحصيل المسجلين.";
          break;
        }
        case "maintenance_tickets": {
          const tickets = specializedRecords.filter(({ systemKey, moduleKey, record }) =>
            (systemKey === "computer-shop" && moduleKey === "module-08") ||
            (String(record.requestNo || "").trim() && String(record.issue || "").trim())
          ).filter(({ record }) => (!reportBranchId || !record.branchId || String(record.branchId) === reportBranchId) &&
            inDateRange(String(record.receivedAt || record.date || "")));
          headers = ["رقم الطلب", "الجهاز", "الرقم التسلسلي", "العميل", "العطل", "تاريخ الاستلام", "الحالة"];
          rows = tickets.map(({ record }, index) => row(String(record.id || record.requestNo || index), String(record.status || "مستلم"), [
            String(record.requestNo || record.code || "—"), String(record.device || record.name || "—"),
            String(record.serial || "—"), String(record.customer || "—"), String(record.issue || "—"),
            String(record.receivedAt || record.date || "—"), String(record.status || "—")
          ]));
          explanation = "يعرض تذاكر الصيانة المسجلة فعليًا في نظام محلات الكمبيوتر أو السجلات التي تحتوي على رقم طلب وعطل.";
          break;
        }
        case "shift_closing": {
          const shifts = snapshot.cashierShifts.filter((shift) =>
            (!reportBranchId || shift.branchId === reportBranchId) &&
            inDateRange(String(shift.closedAt || shift.openedAt || "").slice(0, 10))
          );
          headers = ["رقم الوردية", "الكاشير", "الجهاز", "الفرع", "الفتح", "الإغلاق", "المتوقع", "الفعلي", "الفرق", "الحالة"];
          rows = shifts.map((shift) => {
            const variance = Number(shift.variance ?? (Number(shift.closingCash || 0) - Number(shift.expectedCash ?? shift.openingCash)));
            return row(shift.id, shift.status, [
              shift.code || shift.id.slice(-8), shift.cashier, shift.deviceName || "—", branchName(shift.branchId),
              dateText(String(shift.openedAt).slice(0, 10)), shift.closedAt ? dateText(String(shift.closedAt).slice(0, 10)) : "مفتوحة",
              formatMoney(Number(shift.expectedCash ?? shift.openingCash)), shift.closingCash === undefined ? "—" : formatMoney(shift.closingCash),
              shift.status === "مغلقة" ? formatMoney(variance) : "—", shift.status
            ], shift.status === "مغلقة" ? variance : 0);
          });
          totalLabel = "صافي فروق الورديات المغلقة";
          explanation = "يعرض الورديات المفتوحة والمغلقة، ويحسب فرق النقدية من القيم المسجلة عند الإغلاق فقط.";
          break;
        }
        case "users_directory":
        case "users_permissions":
          headers = ["الاسم", "اسم المستخدم", "الفرع", "الدور", "الهاتف", "الحالة"];
          rows = snapshot.users.map((user) => row(user.id, user.role, [
            user.n, user.user, branchName(user.branchId), user.role, user.phone || "—", user.off ? "موقوف" : "نشط"
          ]));
          explanation = "هذا دليل المستخدمين والأدوار المسجلة. لا يعرض عدد العمليات لكل مستخدم لأن سجل العمليات الحالي لا يربط كل حركة بمستخدم منفذ.";
          break;
        default:
          headers = ["البيان", "القيمة"];
          rows = [];
      }
      return { headers, rows, explanation, totalLabel };
    })();

    const filteredRows = data.rows.filter((entry) => !rowSearch.trim() || entry.cells.join(" ").toLowerCase().includes(rowSearch.trim().toLowerCase()));
    const amountTotal = (() => {
      if (reportId === "sales_net" || reportId === "sret_net_sales") return filteredRows.find((entry) => entry.id === "net")?.amount || 0;
      if (reportId === "purch_total") return filteredRows.find((entry) => entry.id === "sum")?.amount || 0;
      if (reportId === "sales_avg_inv") return filteredRows.find((entry) => entry.id === "average")?.amount || 0;
      return sum(filteredRows.map((entry) => entry.amount));
    })();
    const groupedRows = (() => {
      const map = new Map<string, { count: number; amount: number }>();
      filteredRows.forEach((entry) => {
        const value = map.get(entry.group) || { count: 0, amount: 0 };
        value.count += 1; value.amount += entry.amount; map.set(entry.group, value);
      });
      return Array.from(map.entries()).sort((a, b) => b[1].amount - a[1].amount).map(([key, value]) =>
        row(key, key, [key, value.count, formatMoney(value.amount)], value.amount));
    })();
    const visibleRows = displayMode === "grouped" ? groupedRows : filteredRows;
    const visibleHeaders = displayMode === "grouped" ? [data.headers[0] || "الكيان", "عدد السجلات", "الإجمالي"] : data.headers;
    const baseKpis: Array<[string, string | number]> = [
      ["عدد السجلات", filteredRows.length],
      [data.totalLabel, formatMoney(amountTotal)],
      ["عدد الكيانات", new Set(filteredRows.map((entry) => entry.group)).size],
      ["متوسط القيمة", formatMoney(filteredRows.length ? amountTotal / filteredRows.length : 0)]
    ];
    const supplierList = snapshot.parties.filter((party) => party.c === 0 && !party.off);
    const supplierBuyDocs = snapshot.docs.filter((doc) => doc.name === "المشتريات");
    const suppliersWithPeriodActivity = new Set([...purchases, ...purchaseReturns].map((doc) => doc.partyId));
    const suppliersEverBought = new Set(supplierBuyDocs.map((doc) => doc.partyId));
    const firstBuyDates = supplierList.map((party) => {
      const dates = supplierBuyDocs.filter((doc) => doc.partyId === party.id).map((doc) => doc.date).sort();
      return dates[0] || "";
    });
    const newSupplierCount = firstBuyDates.filter((date) => Boolean(date && inDateRange(date))).length;
    const supplierReceivable = sum(supplierList.filter((party) => reportPartyBalance(party) < 0).map((party) => -reportPartyBalance(party)));
    const supplierPayable = sum(supplierList.filter((party) => reportPartyBalance(party) > 0).map((party) => reportPartyBalance(party)));
    const kpis: Array<[string, string | number]> = reportId === "suppliers_analysis" ? [
      ["عدد الموردين", supplierList.length],
      ["تعاملوا في المدى", suppliersWithPeriodActivity.size],
      ["بلا تعامل في المدى", supplierList.length - suppliersWithPeriodActivity.size],
      ["موردون جدد", newSupplierCount],
      ["لم يتعاملوا إطلاقًا", supplierList.filter((party) => !suppliersEverBought.has(party.id)).length],
      ["عدد فواتير الشراء", purchases.length],
      ["إجمالي المشتريات", formatMoney(sum(purchases.map((doc) => doc.total)))],
      ["مرتجعات الشراء", formatMoney(sum(purchaseReturns.map((doc) => doc.total)))],
      ["متوسط الفاتورة", formatMoney(purchases.length ? sum(purchases.map((doc) => doc.total)) / purchases.length : 0)],
      ["مستحق لنا", formatMoney(supplierReceivable)],
      ["مستحق علينا", formatMoney(supplierPayable)],
      ["صافي أرصدة الموردين", formatMoney(supplierPayable - supplierReceivable)]
    ] : reportId === "branches_compare" ? [
      ["عدد الفروع", snapshot.branches.filter((branch) => !branch.off).length],
      ["فروع لها حركة", new Set(docs.map((doc) => doc.branchId || primaryBranchId)).size],
      ["عدد المستندات", docs.length],
      ["صافي المبيعات", formatMoney(sum(sales.map((doc) => doc.total)) - sum(salesReturns.map((doc) => doc.total)))],
      ["صافي المشتريات", formatMoney(sum(purchases.map((doc) => doc.total)) - sum(purchaseReturns.map((doc) => doc.total)))],
      ["مرتجع المبيعات", formatMoney(sum(salesReturns.map((doc) => doc.total)))],
      ["مرتجع المشتريات", formatMoney(sum(purchaseReturns.map((doc) => doc.total)))]
    ] : baseKpis;
    const filteredCategories = QUERY_CATEGORIES.filter((category) => {
      const search = categorySearch.trim().toLowerCase();
      return !search || (category.title + " " + category.description).toLowerCase().includes(search) ||
        category.reports.some((report) => (report.title + " " + report.description).toLowerCase().includes(search));
    });

    function openReport(id: string) {
      const category = QUERY_CATEGORIES.find((entry) => entry.reports.some((report) => report.id === id));
      if (!category) return;
      setCategoryId(category.id);
      setReportId(id);
      setDisplayMode("summary");
      setRowSearch("");
      setView("analytics");
    }

    function exportCsv() {
      const quote = (value: string) => '"' + value.replace(/"/g, '""') + '"';
      const csv = "\uFEFF" + [visibleHeaders.map(quote).join(","), ...visibleRows.map((entry) => entry.cells.map(quote).join(","))].join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = (activeReport?.title || "تقرير-REE") + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      feedback("تم تصدير CSV المتوافق مع Excel.");
    }

    async function shareReport() {
      const url = window.location.href.split("#")[0] + "#report-" + reportId;
      try {
        if (navigator.share) await navigator.share({ title: activeReport?.title || "تقرير REE", url });
        else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
          feedback("تم نسخ رابط الصفحة.");
        } else feedback("المتصفح لا يدعم نسخ الرابط تلقائيًا.", "error");
      } catch { /* user cancelled sharing */ }
    }

    const unavailable = ["سجل التدقيق التفصيلي"];
    return <>
      <div className="query-layout">
        <details className="query-category-dropdown erp-panel no-print">
          <summary className="query-category-dropdown-summary">
            <span className="query-category-dropdown-mark">{activeCategory.icon}</span>
            <span className="query-category-dropdown-copy">
              <small>القسم الحالي · اختر قسمًا آخر</small>
              <b>{activeCategory.title}</b>
            </span>
            <span className="query-category-dropdown-count">{activeCategory.reports.length} تقرير</span>
            <span className="query-category-dropdown-arrow">⌄</span>
          </summary>
          <div className="query-category-dropdown-panel">
            <div className="query-search">
              <TextInput id="query-category-search" value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} placeholder="ابحث عن أي تقرير..." aria-label="ابحث عن تقرير" />
              <kbd>Ctrl+K</kbd>
            </div>
            <nav className="query-category-list">
              {filteredCategories.map((category) => (
                <button key={category.id} type="button" className={"query-category-button " + (view === "hub" && category.id === categoryId ? "active" : "")}
                  onClick={(event) => {
                    setCategoryId(category.id);
                    setView("hub");
                    (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
                  }}>
                  <span className="query-category-icon">{category.icon}</span>
                  <span className="query-category-name">{category.title}</span>
                  <small>{category.reports.length}</small>
                </button>
              ))}
              {!filteredCategories.length && <p className="erp-muted">لا توجد أقسام مطابقة.</p>}
            </nav>
            <div className="query-side-links">
              <b>التقارير التحليلية السريعة</b>
              <button type="button" onClick={(event) => { openReport("suppliers_analysis"); (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); }}>تحليل الموردين</button>
              <button type="button" onClick={(event) => { openReport("branches_compare"); (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); }}>مقارنة الفروع</button>
            </div>
            <div className="query-side-foot"><span>مصدر البيانات: قاعدة المتجر</span><b>{snapshot.docs.length.toLocaleString("en")} مستند</b></div>
          </div>
        </details>

        <section className="query-main">
          <div className="query-utility erp-panel no-print">
            <div className="query-breadcrumb">
              <button type="button" className={view === "hub" ? "active" : ""} onClick={() => setView("hub")}>مركز التقارير</button>
              <span>‹</span><b>{view === "analytics" ? activeReport?.title : activeCategory.title}</b>
            </div>
            <span className="query-live-tag"><i /> بيانات المتجر الحالية</span>
          </div>

          {view === "hub" ? <>
            <div className="query-category-header erp-panel">
              <div className="query-category-header-icon">{activeCategory.icon}</div>
              <div className="query-category-heading"><span>مركز الاستعلامات</span><h2>{activeCategory.title}</h2><p>{activeCategory.description}</p></div>
              <div className="query-report-count"><b>{activeCategory.reports.length}</b><small>تقرير متاح</small></div>
            </div>
            <div className="query-report-grid">
              {activeCategory.reports.map((report) => (
                <button type="button" className="query-report-card" key={report.id} onClick={() => openReport(report.id)}>
                  <span className="query-report-card-top"><i>▤</i><b>تقرير</b></span>
                  <strong>{report.title}</strong><small>{report.description}</small>
                  <span className="query-report-card-bottom"><span>فتح التقرير</span><b>‹</b></span>
                </button>
              ))}
            </div>
            <Panel title="حالة مصادر البيانات" hint="التقارير المعروضة مرتبطة بالسجلات الفعلية">
              <p className="erp-muted">المستندات: {snapshot.docs.length.toLocaleString("en")} · المنتجات النشطة: {activeItems.length.toLocaleString("en")} · العملاء والموردون: {activeParties.length.toLocaleString("en")} · الفروع: {snapshot.branches.filter((branch) => !branch.off).length.toLocaleString("en")}.</p>
              <p className="erp-muted">الأقسام التي تحتاج بيانات غير موجودة في هيكل المتجر الحالي لم تُملأ بأرقام افتراضية: {unavailable.join("، ")}.</p>
            </Panel>
          </> : <>
            <Panel title={activeReport?.title || "التقرير التحليلي"} hint={activeReport?.description || activeCategory.description}>
              <div className="query-analytics-top">
                <div className="query-display-modes no-print">
                  {(["summary", "grouped", "detailed"] as const).map((mode) =>
                    <button type="button" key={mode} className={displayMode === mode ? "active" : ""} onClick={() => setDisplayMode(mode)}>
                      {mode === "summary" ? "ملخص" : mode === "grouped" ? "مجمع" : "تفصيلي"}
                    </button>
                  )}
                </div>
                <span className="query-category-chip">{activeCategory.title}</span>
              </div>
              <div className="query-filters no-print">
                <Field label="من تاريخ"><TextInput type="date" value={filterFrom} onChange={(event) => setFilterFrom(event.target.value)} /></Field>
                <Field label="إلى تاريخ"><TextInput type="date" value={filterTo} onChange={(event) => setFilterTo(event.target.value)} /></Field>
                <Field label="الفرع"><SelectInput value={filterBranch} onChange={(event) => setFilterBranch(event.target.value)}>
                  <option value="all">كل الفروع</option>
                  {snapshot.branches.filter((branch) => !branch.off).map((branch) => <option value={branch.id} key={branch.id}>{branch.n}</option>)}
                </SelectInput></Field>
                {reportId.startsWith("cost_center_") && <>
                  <Field label="مركز التكلفة"><SelectInput value={costCenterReportId} onChange={(event) => setCostCenterReportId(event.target.value)}>
                    <option value="">كل مراكز التكلفة</option>
                    {snapshot.costCenters.filter((center) => center.active).map((center) => <option value={center.id} key={center.id}>{center.code} · {center.name}</option>)}
                  </SelectInput></Field>
                  <label className="erp-finance-check"><input type="checkbox" checked={costCenterIncludeChildren} onChange={(event) => setCostCenterIncludeChildren(event.target.checked)} /> تضمين المراكز الفرعية</label>
                </>}
                {(reportId === "inv_item_card" || reportId === "inv_item_movement") && <Field label="المنتج"><SelectInput value={selectedItemId} onChange={(event) => setSelectedItemId(event.target.value)}>
                  {activeItems.map((item) => <option value={item.id} key={item.id}>{item.n}</option>)}
                </SelectInput></Field>}
                <div className="query-filter-actions">
                  <Action type="button" onClick={() => {
                    if (filterFrom && filterTo && filterFrom > filterTo) return feedback("تاريخ البداية يجب أن يكون قبل تاريخ النهاية.", "error");
                    setAppliedFilters({ from: filterFrom, to: filterTo, branch: filterBranch });
                  }}>تشغيل</Action>
                  <Action type="button" kind="secondary" onClick={() => void printDocument()}>طباعة / PDF</Action>
                  <Action type="button" kind="secondary" onClick={exportCsv}>Excel / CSV</Action>
                  <Action type="button" kind="secondary" onClick={shareReport}>مشاركة</Action>
                </div>
              </div>
              <p className="query-explanation"><b>ماذا تقرأ في هذا التقرير؟</b> {data.explanation} الفترة المطبقة: {appliedFilters.from || "كل التواريخ"} إلى {appliedFilters.to || "اليوم"}.</p>
            </Panel>
            <SummaryCards items={kpis} />
            {displayMode === "summary" ? (
              <Panel title="ملخص التقرير"><p className="query-summary-message">هذا عرض الملخص. بدّل إلى العرض المجمع لمقارنة الكيانات أو العرض التفصيلي لعرض السجلات.</p>
                <div className="query-summary-actions no-print"><Action kind="secondary" type="button" onClick={() => setDisplayMode("grouped")}>عرض مجمع</Action><Action kind="secondary" type="button" onClick={() => setDisplayMode("detailed")}>عرض تفصيلي</Action></div>
              </Panel>
            ) : (
              <Panel title={displayMode === "grouped" ? "النتائج المجمعة" : "السجل التفصيلي"} hint={"عدد الصفوف: " + visibleRows.length.toLocaleString("en")}>
                <div className="query-table-tools no-print"><Field label="بحث داخل النتائج"><TextInput value={rowSearch} onChange={(event) => setRowSearch(event.target.value)} placeholder="ابحث بالاسم أو البيان..." /></Field><span>{filteredRows.length.toLocaleString("en")} نتيجة</span></div>
                <DataTable headers={visibleHeaders}>{visibleRows.length ? visibleRows.map((entry) =>
                  <tr key={entry.id}>{entry.cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>
                ) : <Empty>لا توجد بيانات مطابقة للفترة والفرع المحددين.</Empty>}</DataTable>
              </Panel>
            )}
            <div className="query-quick-reports no-print">
              <b>تقارير سريعة</b>
              <button type="button" onClick={() => openReport("suppliers_analysis")}>تحليل الموردين</button>
              <button type="button" onClick={() => openReport("branches_compare")}>مقارنة الفروع</button>
              <button type="button" onClick={() => openReport("sales_net")}>صافي المبيعات</button>
              <button type="button" onClick={() => openReport("inv_valuation")}>تقييم المخزون</button>
              <button type="button" onClick={() => openReport("invoices_profit")}>ربح الفواتير</button>
              <button type="button" onClick={() => openReport("items_catalog")}>قائمة المنتجات</button>
            </div>
          </>}
        </section>
      </div>
      {messageBox()}
    </>;
  }

  function StockReports() {
    const [reportType, setReportType] = useState("حركة المخزون الداخلية");
    const [mode, setMode] = useState("تفصيلي");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const inRange = (row: { date: string }) => (!from || row.date >= from) && (!to || row.date <= to);
    const itemName = (id: string) => snapshot.items.find((x) => x.id === id)?.n || "منتج محذوف";
    const branchName = (id: string) => snapshot.branches.find((x) => x.id === id)?.n || id;
    const stockRows = snapshot.stockLog.filter(inRange);
    let headers: string[] = [];
    let rows: ReactNode[] = [];
    let summary: Array<[string, string | number]> = [];
    if (reportType === "حركة المخزون الداخلية") {
      const totalIn = sum(stockRows.filter((x) => x.quantity > 0).map((x) => x.quantity));
      const totalOut = sum(stockRows.filter((x) => x.quantity < 0).map((x) => -x.quantity));
      summary = [
        ["عدد الحركات", stockRows.length],
        ["عدد المنتجات المتحركة", new Set(stockRows.map((x) => x.itemId)).size],
        ["إجمالي الوارد", totalIn],
        ["إجمالي المنصرف", totalOut],
        ["صافي الحركة", totalIn - totalOut],
        ["قيمة الحركة بالتكلفة", formatMoney(sum(stockRows.map((x) => Math.abs(x.quantity) * x.unitCost)))]
      ];
      headers = ["التاريخ", "نوع الحركة", "المنتج", "الفرع", "الكمية", "قيمة الحركة", "البيان"];
      rows = stockRows.slice().reverse().map((entry) => <tr key={entry.id}>
        <td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{itemName(entry.itemId)}</td><td>{branchName(entry.branchId)}</td>
        <td className={entry.quantity >= 0 ? "erp-positive" : "erp-negative"}>{entry.quantity}</td>
        <td>{formatMoney(Math.abs(entry.quantity) * entry.unitCost)}</td><td>{entry.note || "—"}</td>
      </tr>);
    } else if (reportType === "كتالوج المنتجات") {
      const sales = snapshot.docs.filter((d) => d.name === "المبيعات" && inRange(d));
      const purchases = snapshot.docs.filter((d) => d.name === "المشتريات" && inRange(d));
      const rowsData = activeItems.map((item) => ({
        item,
        sold: sum(sales.flatMap((d) => d.cart.filter((l) => l.itemId === item.id).map((l) => l.q))),
        bought: sum(purchases.flatMap((d) => d.cart.filter((l) => l.itemId === item.id).map((l) => l.q))),
        stock: getItemStock(item)
      }));
      summary = [
        ["عدد المنتجات", rowsData.length],
        ["تحركت بيع", rowsData.filter((x) => x.sold > 0).length],
        ["تحركت شراء", rowsData.filter((x) => x.bought > 0).length],
        ["المنتجات الراكدة", rowsData.filter((x) => !x.sold && !x.bought).length],
        ["الكمية المباعة", sum(rowsData.map((x) => x.sold))],
        ["الكمية المشتراة", sum(rowsData.map((x) => x.bought))],
        ["إجمالي المخزون", sum(rowsData.map((x) => x.stock))]
      ];
      headers = ["الكود", "المنتج", "القسم", "السعر", "المباع", "المشتَرى", "الرصيد الحالي"];
      rows = rowsData.map(({ item, sold, bought, stock }) => <tr key={item.id}>
        <td>{item.code}</td><td>{item.n}</td><td>{item.cat || "بدون"}</td><td>{formatMoney(item.price)}</td>
        <td>{sold}</td><td>{bought}</td><td>{stock}</td>
      </tr>);
    } else if (reportType === "أرصدة المخزون") {
      const totalQuantity = sum(activeItems.map((item) => getItemStock(item)));
      const totalValue = sum(activeItems.map((item) => getItemStock(item) * item.cost));
      summary = [["إجمالي الكمية", totalQuantity], ["قيمة المخزون بالتكلفة", formatMoney(totalValue)], ["عدد المنتجات", activeItems.length], ["عدد الفروع", activeBranches.length]];
      headers = ["المنتج", "الفرع", "الكمية", "التكلفة", "قيمة الرصيد"];
      rows = activeItems.flatMap((item) => activeBranches.map((branch) => {
        const q = getItemStock(item, branch.id);
        return <tr key={item.id + "-" + branch.id}><td>{item.n}</td><td>{branch.n}</td><td>{q}</td><td>{formatMoney(item.cost)}</td><td>{formatMoney(q * item.cost)}</td></tr>;
      }));
    } else if (reportType === "منتجات تحت الحد الأدنى") {
      const withMinimum = activeItems.filter((item) => item.min > 0);
      const low = withMinimum.filter((item) => getItemStock(item) < item.min);
      summary = [
        ["لها حد طلب", withMinimum.length],
        ["بدون حد طلب", activeItems.length - withMinimum.length],
        ["نفدت تمامًا", activeItems.filter((item) => getItemStock(item) === 0).length],
        ["تحت الحد الأدنى", low.length],
        ["عند الحد", withMinimum.filter((item) => getItemStock(item) === item.min).length],
        ["فوق الحد", withMinimum.filter((item) => getItemStock(item) > item.min).length],
        ["إجمالي العجز", sum(low.map((item) => item.min - getItemStock(item)))]
      ];
      headers = ["الكود", "المنتج", "القسم", "الرصيد", "حد الطلب", "العجز"];
      rows = low.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.n}</td><td>{item.cat || "بدون"}</td><td>{getItemStock(item)}</td><td>{item.min}</td><td className="erp-negative">{item.min - getItemStock(item)}</td></tr>);
    } else {
      const all = snapshot.stockLog.filter((entry) => entry.itemId === itemId);
      const item = snapshot.items.find((x) => x.id === itemId);
      let running = item ? getItemStock(item) - sum(all.map((x) => x.quantity)) : 0;
      const chronological = all.slice().sort((a, b) => a.date.localeCompare(b.date));
      const withBalance = chronological.map((entry) => {
        running += entry.quantity;
        return { ...entry, after: running };
      }).filter(inRange).reverse();
      summary = [
        ["الرصيد الحالي", item ? getItemStock(item) : 0],
        ["عدد الحركات", withBalance.length],
        ["الوارد", sum(withBalance.filter((x) => x.quantity > 0).map((x) => x.quantity))],
        ["المنصرف", sum(withBalance.filter((x) => x.quantity < 0).map((x) => -x.quantity))],
        ["قيمة الوارد", formatMoney(sum(withBalance.filter((x) => x.quantity > 0).map((x) => x.quantity * x.unitCost)))],
        ["قيمة المنصرف", formatMoney(sum(withBalance.filter((x) => x.quantity < 0).map((x) => -x.quantity * x.unitCost)))]
      ];
      headers = ["التاريخ", "الحركة", "الفرع", "الوارد / المنصرف", "الرصيد بعدها", "البيان"];
      rows = withBalance.map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{branchName(entry.branchId)}</td><td>{entry.quantity}</td><td>{entry.after}</td><td>{entry.note || "—"}</td></tr>);
    }
    const summaryOnly = mode === "ملخص";
    const groupedRows = mode === "مجمّع" && reportType === "حركة المخزون الداخلية"
      ? Array.from(stockRows.reduce((map, entry) => {
          const label = itemName(entry.itemId);
          const old = map.get(label) || { count: 0, quantity: 0, value: 0 };
          old.count += 1; old.quantity += entry.quantity; old.value += Math.abs(entry.quantity) * entry.unitCost; map.set(label, old); return map;
        }, new Map<string, { count: number; quantity: number; value: number }>()).entries())
          .map(([label, value]) => <tr key={label}><td>{label}</td><td>{value.count}</td><td>{value.quantity}</td><td>{formatMoney(value.value)}</td></tr>)
      : rows;
    const displayHeaders = mode === "مجمّع" && reportType === "حركة المخزون الداخلية" ? ["المنتج", "عدد الحركات", "صافي الكمية", "قيمة الحركة"] : headers;
    return <>
      <Panel title="تقارير المخزون" hint="حركة المخزون، كتالوج المنتجات، الأرصدة، الحدود الدنيا وكارت المنتج">
        <div className="erp-form-grid">
          <Field label="التقرير"><SelectInput value={reportType} onChange={(e) => setReportType(e.target.value)}>{["حركة المخزون الداخلية", "كتالوج المنتجات", "أرصدة المخزون", "منتجات تحت الحد الأدنى", "كارت المنتج"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          {reportType === "كارت المنتج" && <Field label="المنتج"><SelectInput value={itemId} onChange={(e) => setItemId(e.target.value)}>{activeItems.map((item) => <option key={item.id} value={item.id}>{item.n}</option>)}</SelectInput></Field>}
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Panel>
      <SummaryCards items={summary} />
      {!summaryOnly && <Panel title={reportType}><DataTable headers={displayHeaders}>{groupedRows.length ? groupedRows : <Empty>لا توجد حركات مطابقة.</Empty>}</DataTable></Panel>}
    </>;
  }

  function AccountReports() {
    const [reportType, setReportType] = useState("الخزينة والبنوك والمحافظ");
    const [mode, setMode] = useState("تفصيلي");
    const [partyId, setPartyId] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const inRange = (row: { date: string }) => (!from || row.date >= from) && (!to || row.date <= to);
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    let summary: Array<[string, string | number]> = [];
    let headers: string[] = [];
    let rows: ReactNode[] = [];
    if (reportType === "الخزينة والبنوك والمحافظ") {
      const entries = snapshot.ledger.filter(inRange);
      const income = sum(entries.filter((x) => x.amount > 0).map((x) => x.amount));
      const expense = sum(entries.filter((x) => x.amount < 0).map((x) => -x.amount));
      summary = [["عدد الحركات", entries.length], ["الوارد", formatMoney(income)], ["المنصرف", formatMoney(expense)], ["الصافي", formatMoney(income - expense)], ...ACCOUNTS.map((name, i): [string, string] => [name, formatMoney(snapshot.balances[i])])];
      headers = ["التاريخ", "الحساب", "البيان", "وارد", "صادر"];
      rows = entries.slice().reverse().map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{ACCOUNTS[entry.a]}</td><td>{entry.text}</td><td>{entry.amount > 0 ? formatMoney(entry.amount) : "—"}</td><td>{entry.amount < 0 ? formatMoney(-entry.amount) : "—"}</td></tr>);
    } else if (reportType === "المصروفات والإيرادات") {
      const entries = snapshot.expenses.filter((entry) => !entry.cancelledAt && inRange(entry));
      const expenses = sum(entries.filter((x) => x.kind === "مصروف").map((x) => x.amount));
      const income = sum(entries.filter((x) => x.kind === "إيراد").map((x) => x.amount));
      summary = [["إجمالي المصروفات", formatMoney(expenses)], ["إجمالي الإيرادات", formatMoney(income)], ["الصافي", formatMoney(income - expenses)], ["عدد الحركات", entries.length], ["عدد البنود", new Set(entries.map((x) => x.category)).size]];
      headers = ["التاريخ", "النوع", "البند", "الحساب", "المبلغ", "البيان"];
      rows = entries.slice().reverse().map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.kind}</td><td>{entry.category}</td><td>{ACCOUNTS[entry.account]}</td><td>{formatMoney(entry.amount)}</td><td>{entry.note || "—"}</td></tr>);
      if (mode === "مجمّع") {
        const map = new Map<string, number>();
        entries.forEach((entry) => map.set(entry.category, (map.get(entry.category) || 0) + (entry.kind === "مصروف" ? -entry.amount : entry.amount)));
        headers = ["البند", "صافي الإيرادات بعد المصروفات"];
        rows = Array.from(map.entries()).map(([name, total]) => <tr key={name}><td>{name}</td><td>{formatMoney(total)}</td></tr>);
      }
    } else if (reportType === "كشف حساب العملاء والموردين") {
      const entries = snapshot.partyLog.filter((entry) => (!partyId || entry.partyId === partyId) && inRange(entry));
      const selected = partyId ? snapshot.parties.filter((x) => x.id === partyId) : activeParties;
      summary = [
        ["عدد الحسابات", selected.length],
        ["مستحقات العملاء", formatMoney(sum(selected.filter((x) => x.c === 1).map((x) => x.bal)))],
        ["مستحقات الموردين", formatMoney(sum(selected.filter((x) => x.c === 0).map((x) => x.bal)))],
        ["عدد الحركات", entries.length]
      ];
      headers = ["التاريخ", "الحساب", "الحركة", "التغير", "الرصيد بعدها"];
      rows = entries.slice().reverse().map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{partyName(entry.partyId)}</td><td>{entry.type}</td><td>{formatMoney(entry.amount)}</td><td>{formatMoney(entry.after)}</td></tr>);
    } else if (reportType === "أعمار الديون") {
      const buckets = ["حتى 30 يوم", "31 إلى 60 يوم", "61 إلى 90 يوم", "أكثر من 90 يوم", "غير مؤرخ"];
      const debtRows: Array<{ name: string; age: string; amount: number }> = [];
      activeParties.filter((party) => party.c === 1 && party.bal > 0).forEach((party) => {
        let remaining = party.bal;
        const invoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.pay === -1 && doc.partyId === party.id).slice().sort((a, b) => b.date.localeCompare(a.date));
        invoices.forEach((doc) => {
          if (remaining <= 0) return;
          const due = Math.min(remaining, doc.total);
          const days = Math.max(0, Math.floor((Date.now() - Date.parse(doc.date)) / 86400000));
          const age = days <= 30 ? buckets[0] : days <= 60 ? buckets[1] : days <= 90 ? buckets[2] : buckets[3];
          debtRows.push({ name: party.n, age, amount: due });
          remaining -= due;
        });
        if (remaining > 0) debtRows.push({ name: party.n, age: buckets[4], amount: remaining });
      });
      summary = [["عدد العملاء المدينين", new Set(debtRows.map((x) => x.name)).size], ["إجمالي الديون", formatMoney(sum(debtRows.map((x) => x.amount)))], ...buckets.map((bucket): [string, string] => [bucket, formatMoney(sum(debtRows.filter((x) => x.age === bucket).map((x) => x.amount)))])];
      headers = ["العميل", "عمر الدين", "المبلغ"];
      rows = debtRows.map((entry, index) => <tr key={entry.name + index}><td>{entry.name}</td><td>{entry.age}</td><td>{formatMoney(entry.amount)}</td></tr>);
    } else {
      const customer = reportType === "تحليل العملاء";
      const kind = customer ? 1 : 0;
      const mainName = customer ? "المبيعات" : "المشتريات";
      const returnName = customer ? "مرتجع مبيعات" : "مرتجع مشتريات";
      const parties = activeParties.filter((party) => party.c === kind);
      const records = parties.map((party) => {
        const docs = snapshot.docs.filter((doc) => doc.partyId === party.id && doc.name === mainName && inRange(doc));
        const returned = snapshot.docs.filter((doc) => doc.partyId === party.id && doc.name === returnName && inRange(doc));
        const allDocs = snapshot.docs.filter((doc) => doc.partyId === party.id && doc.name === mainName);
        const first = allDocs.map((doc) => doc.date).sort()[0] || "";
        const last = allDocs.map((doc) => doc.date).sort().at(-1) || "";
        return { party, docs, returned, first, last, total: sum(docs.map((x) => x.total)), returns: sum(returned.map((x) => x.total)) };
      });
      summary = [
        ["عدد الحسابات", parties.length],
        ["تعاملوا خلال الفترة", records.filter((x) => x.docs.length > 0).length],
        ["جدد خلال الفترة", records.filter((x) => x.first && inRange({ date: x.first })).length],
        ["بلا تعامل", records.filter((x) => !x.docs.length).length],
        ["عدد الفواتير", sum(records.map((x) => x.docs.length))],
        ["إجمالي الحركة", formatMoney(sum(records.map((x) => x.total)))],
        ["المرتجعات", formatMoney(sum(records.map((x) => x.returns)))],
        ["صافي الأرصدة", formatMoney(sum(records.map((x) => x.party.bal)))]
      ];
      headers = [customer ? "العميل" : "المورد", "الحالة", "عدد الفواتير", "الإجمالي", "المرتجعات", "آخر تعامل", "الرصيد الحالي"];
      rows = records.map((entry) => <tr key={entry.party.id}><td>{entry.party.n}</td><td>{entry.docs.length ? "نشط" : "بلا تعامل في الفترة"}</td><td>{entry.docs.length}</td><td>{formatMoney(entry.total)}</td><td>{formatMoney(entry.returns)}</td><td>{entry.last ? dateText(entry.last) : "—"}</td><td>{formatMoney(entry.party.bal)}</td></tr>);
    }

    if (mode === "مجمّع" && reportType === "الخزينة والبنوك والمحافظ") {
      const entries = snapshot.ledger.filter(inRange);
      headers = ["الحساب", "عدد الحركات", "وارد", "صادر", "الصافي"];
      rows = ACCOUNTS.map((accountName, index) => {
        const mine = entries.filter((entry) => entry.a === index);
        const incoming = sum(mine.filter((entry) => entry.amount > 0).map((entry) => entry.amount));
        const outgoing = sum(mine.filter((entry) => entry.amount < 0).map((entry) => -entry.amount));
        return <tr key={accountName}><td>{accountName}</td><td>{mine.length}</td><td>{formatMoney(incoming)}</td><td>{formatMoney(outgoing)}</td><td>{formatMoney(incoming - outgoing)}</td></tr>;
      });
    } else if (mode === "مجمّع" && reportType === "كشف حساب العملاء والموردين") {
      const entries = snapshot.partyLog.filter((entry) => (!partyId || entry.partyId === partyId) && inRange(entry));
      const grouped = new Map<string, { count: number; change: number; after: number }>();
      entries.forEach((entry) => {
        const current = grouped.get(entry.partyId) || { count: 0, change: 0, after: entry.after };
        current.count += 1;
        current.change += entry.amount;
        current.after = entry.after;
        grouped.set(entry.partyId, current);
      });
      headers = ["الحساب", "عدد الحركات", "صافي التغير", "الرصيد الحالي"];
      rows = Array.from(grouped.entries()).map(([id, value]) => <tr key={id}><td>{partyName(id)}</td><td>{value.count}</td><td>{formatMoney(value.change)}</td><td>{formatMoney(snapshot.parties.find((party) => party.id === id)?.bal ?? value.after)}</td></tr>);
    } else if (mode === "مجمّع" && reportType === "أعمار الديون") {
      // Group the same aging buckets by total amount.
      const debtAges = ["حتى 30 يوم", "31 إلى 60 يوم", "61 إلى 90 يوم", "أكثر من 90 يوم", "غير مؤرخ"];
      headers = ["عمر الدين", "إجمالي المديونية"];
      rows = debtAges.map((age) => {
        const totalForAge = snapshot.parties.filter((party) => party.c === 1 && !party.off).reduce((sumForParty, party) => {
          const invoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.pay === -1 && doc.partyId === party.id);
          let remaining = party.bal;
          let owed = 0;
          invoices.slice().sort((a, b) => b.date.localeCompare(a.date)).forEach((doc) => {
            if (remaining <= 0) return;
            const amount = Math.min(remaining, doc.total);
            const days = Math.max(0, Math.floor((Date.now() - Date.parse(doc.date)) / 86400000));
            const bucket = days <= 30 ? debtAges[0] : days <= 60 ? debtAges[1] : days <= 90 ? debtAges[2] : debtAges[3];
            if (bucket === age) owed += amount;
            remaining -= amount;
          });
          if (remaining > 0 && age === debtAges[4]) owed += remaining;
          return sumForParty + owed;
        }, 0);
        return <tr key={age}><td>{age}</td><td>{formatMoney(totalForAge)}</td></tr>;
      });
    }
    const summaryOnly = mode === "ملخص";
    return <>
      <Panel title="تقارير الحسابات" hint="تحليل الخزائن والمصروفات والديون والعملاء والموردين">
        <div className="erp-form-grid">
          <Field label="نوع التقرير"><SelectInput value={reportType} onChange={(e) => setReportType(e.target.value)}>{["الخزينة والبنوك والمحافظ", "المصروفات والإيرادات", "كشف حساب العملاء والموردين", "أعمار الديون", "تحليل العملاء", "تحليل الموردين"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          {reportType === "كشف حساب العملاء والموردين" && <Field label="الحساب"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)}><option value="">كل الحسابات</option>{activeParties.map((party) => <option key={party.id} value={party.id}>{party.n}</option>)}</SelectInput></Field>}
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Panel>
      <SummaryCards items={summary} />
      {!summaryOnly && <Panel title={reportType}><DataTable headers={headers}>{rows.length ? rows : <Empty>لا توجد بيانات مطابقة.</Empty>}</DataTable></Panel>}
    </>;
  }

  function FinalAccounts() {
    const customerDebts = sum(snapshot.parties.filter((p) => p.c === 1 && p.bal > 0).map((p) => p.bal));
    const supplierDebts = sum(snapshot.parties.filter((p) => p.c === 0 && p.bal > 0).map((p) => p.bal));
    const inventory = sum(activeItems.map((x) => getItemStock(x) * x.cost));
    const assets: Array<[string, number]> = [
      ["الخزينة", snapshot.balances[0]], ["البنك", snapshot.balances[1]], ["المحفظة", snapshot.balances[2]],
      ["العملاء المدينون", customerDebts], ["المخزون بالتكلفة", inventory]
    ];
    const debts: Array<[string, number]> = [["الموردون الدائنون", supplierDebts]];
    const assetsTotal = sum(assets.map((x) => x[1]));
    const debtsTotal = sum(debts.map((x) => x[1]));
    return <>
      <SummaryCards items={[["إجمالي الأصول", formatMoney(assetsTotal)], ["إجمالي الخصوم", formatMoney(debtsTotal)], ["صافي المركز المالي", formatMoney(assetsTotal - debtsTotal)]]} />
      <div className="erp-two-col">
        <Panel title="الأصول"><DataTable headers={["البند", "المبلغ"]}>{assets.map(([n, v]) => <tr key={n}><td>{n}</td><td>{formatMoney(Number(v))}</td></tr>)}</DataTable></Panel>
        <Panel title="الخصوم"><DataTable headers={["البند", "المبلغ"]}>{debts.map(([n, v]) => <tr key={n}><td>{n}</td><td>{formatMoney(Number(v))}</td></tr>)}</DataTable></Panel>
      </div>
    </>;
  }

  function BankReports() {
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const entries = snapshot.ledger.filter((m) => m.a === 1 && (!from || m.date >= from) && (!to || m.date <= to));
    return <>
      <Panel title="تقارير البنك">
        <div className="erp-form-grid"><Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      </Panel>
      <SummaryCards items={[["رصيد البنك", formatMoney(snapshot.balances[1])], ["إجمالي الوارد", formatMoney(sum(entries.filter((x) => x.amount > 0).map((x) => x.amount)))], ["إجمالي الصادر", formatMoney(sum(entries.filter((x) => x.amount < 0).map((x) => -x.amount)))]]} />
      <Panel title="حركات البنك"><DataTable headers={["التاريخ", "البيان", "وارد", "صادر"]}>{entries.map((x) => <tr key={x.id}><td>{dateText(x.date)}</td><td>{x.text}</td><td>{x.amount > 0 ? formatMoney(x.amount) : "—"}</td><td>{x.amount < 0 ? formatMoney(-x.amount) : "—"}</td></tr>)}{!entries.length && <Empty />}</DataTable></Panel>
    </>;
  }

  function CommissionScreen() {
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const reports = activeSellers.map((seller) => {
      const sellerIds = new Set([seller.id, ...snapshot.sellers.filter(entry => entry.employeeId === seller.id).map(entry => entry.id)]);
      const docs = snapshot.docs.filter((doc) => sellerIds.has(String(doc.sellerId || "")) && (!from || doc.date >= from) && (!to || doc.date <= to));
      const sales = sum(docs.filter((d) => d.name === "المبيعات").map((d) => d.total));
      const returns = sum(docs.filter((d) => d.name === "مرتجع مبيعات").map((d) => d.total));
      return { seller, sales, returns, commission: (sales - returns) * seller.rate / 100 };
    });
    return <>
      <Panel title="تقرير عمولات البائعين">
        <div className="erp-form-grid"><Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      </Panel>
      <SummaryCards items={[["عدد البائعين", reports.length], ["إجمالي المبيعات", formatMoney(sum(reports.map((r) => r.sales - r.returns)))], ["إجمالي العمولات", formatMoney(sum(reports.map((r) => r.commission)))]]} />
      <Panel title="تفاصيل العمولات"><DataTable headers={["البائع", "المبيعات", "المرتجعات", "النسبة", "العمولة"]}>{reports.map((r) => <tr key={r.seller.id}><td>{r.seller.n}</td><td>{formatMoney(r.sales)}</td><td>{formatMoney(r.returns)}</td><td>{r.seller.rate}%</td><td>{formatMoney(r.commission)}</td></tr>)}{!reports.length && <Empty />}</DataTable></Panel>
    </>;
  }

  function CashLedger() {
    const [account, setAccount] = useState("all");
    const entries = snapshot.ledger.filter((x) => account === "all" || x.a === Number(account)).slice().sort((a, b) => b.date.localeCompare(a.date));
    return <Panel title="كشف حساب تفصيلي" hint="حركة الوارد والصادر على الحسابات">
      <Field label="الحساب"><SelectInput value={account} onChange={(e) => setAccount(e.target.value)}><option value="all">كل الحسابات</option>{ACCOUNTS.map((x, i) => <option key={x} value={i}>{x}</option>)}</SelectInput></Field>
      <DataTable headers={["التاريخ", "الحساب", "البيان", "وارد", "صادر"]}>{entries.map((x) => <tr key={x.id}><td>{dateText(x.date)}</td><td>{ACCOUNTS[x.a]}</td><td>{x.text}</td><td>{x.amount > 0 ? formatMoney(x.amount) : "—"}</td><td>{x.amount < 0 ? formatMoney(-x.amount) : "—"}</td></tr>)}{!entries.length && <Empty />}</DataTable>
    </Panel>;
  }

  function OpeningBalances() {
    const [values, setValues] = useState(snapshot.balances.map(String));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      await run("balances.set", { balances: values.map(Number) });
    };
    return <Panel title="الأرصدة الافتتاحية" hint="تحديد رصيد بداية الحسابات">
      <form className="erp-form-grid" onSubmit={save}>
        {ACCOUNTS.map((a, i) => <Field key={a} label={a}><TextInput type="number" step="0.01" value={values[i]} onChange={(e) => setValues((old) => old.map((x, index) => index === i ? e.target.value : x))} /></Field>)}
        <div className="erp-form-actions"><Action type="submit">حفظ الأرصدة الافتتاحية</Action></div>
      </form>
      {messageBox()}
    </Panel>;
  }

  function ShiftScreen() {
    const [openShiftFormOpen, setOpenShiftFormOpen] = useState(false);
    const posDevices = Array.isArray(posSettings.devices) ? posSettings.devices as Array<{id:string;name:string;branchId:string;treasuryId:string;sessionMode?:"custody"|"drawer";active?:boolean}> : [];
    const activePosDevices = posDevices.filter((device) => device.active !== false);
    const [cashier, setCashier] = useState(username || "");
    const [branchId, setBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [openingCash, setOpeningCash] = useState("0");
    const [deviceId, setDeviceId] = useState(activePosDevices[0]?.id || "");
    const [openingTreasuryId, setOpeningTreasuryId] = useState("");
    useEffect(() => {
      const device = activePosDevices.find((entry) => entry.id === deviceId && entry.branchId === branchId);
      if (device?.sessionMode !== "drawer") { setOpeningCash("0"); setOpeningTreasuryId(""); return; }
      const last = snapshot.cashierShifts.filter((shift) => shift.deviceId === device.id && shift.branchId === branchId && shift.status === "مغلقة" && Number.isFinite(Number(shift.closingCash)))
        .sort((a,b) => Date.parse(String(b.closedAt||b.openedAt))-Date.parse(String(a.closedAt||a.openedAt)))[0];
      if (last?.deviceMode === "drawer") { setOpeningCash(String(Number(last.drawerCarryForward ?? last.closingCash ?? 0))); setOpeningTreasuryId(""); }
      else { setOpeningCash("0"); setOpeningTreasuryId(""); }
    }, [deviceId,branchId,snapshot.cashierShifts]);
    const [closingShiftId, setClosingShiftId] = useState("");
    const [closingCash, setClosingCash] = useState("");
    const [closingNotes, setClosingNotes] = useState("");
    const [settlementLines, setSettlementLines] = useState<Array<{id:string;treasuryId:string;amount:string}>>([]);
    const [settlementTargetId, setSettlementTargetId] = useState("");
    const [settlementTargetAmount, setSettlementTargetAmount] = useState("");
    const [detailShiftId, setDetailShiftId] = useState("");
    const [detailTab, setDetailTab] = useState("summary");
    const openShifts = snapshot.cashierShifts.filter((shift) => shift.status === "مفتوحة");
    const closedShifts = snapshot.cashierShifts.filter((shift) => shift.status === "مغلقة");
    const detailShift = snapshot.cashierShifts.find((shift) => shift.id === detailShiftId);
    const detailDocs = detailShift ? snapshot.docs.filter((doc) => doc.shiftId === detailShift.id) : [];
    const detailVouchers = detailShift ? snapshot.vouchers.filter((voucher) => voucher.shiftId === detailShift.id) : [];
    const detailExpenses = detailShift ? snapshot.expenses.filter((expense) => expense.shiftId === detailShift.id) : [];
    const detailPaymentRows = [
      ...detailDocs.flatMap((doc) => (doc.paymentParts || []).map((part) => ({ id: doc.id + "-" + String(part.paymentMethodId || part.account), source: doc.code || doc.name, method: part.methodName || ["نقدي","بنك","محفظة"][part.account] || "دفع", amount: Number(part.amount || 0), date: doc.date }))),
      ...detailVouchers.flatMap((voucher) => (voucher.paymentLines || []).map((part,index) => ({ id: voucher.id + "-" + index, source: voucher.code || voucher.type, method: part.methodName || ["نقدي","بنك","محفظة"][part.account] || "دفع", amount: Number(part.amount || 0), date: voucher.date })))
    ];
    const detailSalesTotal = sum(detailDocs.filter((doc)=>doc.name==="المبيعات").map((doc)=>Number(doc.total||0)));
    const detailReturnsTotal = sum(detailDocs.filter((doc)=>doc.name==="مرتجع مبيعات").map((doc)=>Number(doc.total||0)));
    const detailPaymentTotals = detailPaymentRows.reduce<Record<string,number>>((totals,payment)=>{totals[payment.method]=(totals[payment.method]||0)+payment.amount;return totals;},{});
    const sessionSummaryText = (shift: ShopSnapshot["cashierShifts"][number]) => [
      "ملخص جلسة نقاط البيع",
      "رقم الجلسة: " + (shift.code || shift.id),
      "الكاشير: " + shift.cashier,
      "الجهاز: " + (shift.deviceName || "غير محدد"),
      "النمط: " + (shift.deviceMode === "drawer" ? "Drawer" : "Custody"),
      "وقت الفتح: " + new Date(shift.openedAt).toLocaleString("ar-EG"),
      "وقت الإغلاق: " + (shift.closedAt ? new Date(shift.closedAt).toLocaleString("ar-EG") : "مفتوحة"),
      "إجمالي المبيعات: " + formatMoney(detailSalesTotal),
      "إجمالي المرتجعات: " + formatMoney(detailReturnsTotal),
      "صافي المبيعات: " + formatMoney(detailSalesTotal-detailReturnsTotal),
      "النقدية المتوقعة: " + formatMoney(shift.expectedCash ?? expectedForShift(shift)),
      "النقدية الفعلية: " + formatMoney(shift.closingCash || 0),
      ...(shift.deviceMode === "drawer" ? ["رصيد الدرج المرحّل: " + formatMoney(shift.drawerCarryForward ?? shift.closingCash ?? 0)] : []),
      "العجز / الزيادة: " + formatMoney(shift.variance || 0),
      "المدفوعات حسب الوسيلة: " + Object.entries(detailPaymentTotals).map(([method,amount])=>method+" "+formatMoney(amount)).join("، "),
      "تسليم النقدية: " + (shift.settlements||[]).map((item)=>item.treasuryName+" "+formatMoney(item.amount)).join("، "),
      "حركات الصندوق: " + (shift.cashMovements||[]).map((movement)=>movement.kind+" "+formatMoney(movement.amount)+" إلى/من "+(movement.treasuryName||"—")).join("، "),
      "ملاحظات: " + (shift.notes || "—")
    ].join("\n");
    const printSessionSummary = () => {
      if (!detailShift) return;
      const style = document.createElement("style");
      style.id = "rrr-pos-session-print-style";
      style.textContent = "@media print { body * { visibility:hidden !important; } #rrrPosShiftPrintSummary, #rrrPosShiftPrintSummary * { visibility:visible !important; } #rrrPosShiftPrintSummary { position:absolute !important; inset:0 !important; width:100% !important; max-width:none !important; padding:24px !important; margin:0 !important; border:0 !important; box-shadow:none !important; background:#fff !important; color:#111 !important; } }";
      document.head.appendChild(style);
      const cleanup = () => { style.remove(); window.removeEventListener("afterprint", cleanup); };
      window.addEventListener("afterprint", cleanup, { once: true });
      window.print();
      window.setTimeout(cleanup, 1500);
    };
    const shareSessionSummary = async () => {
      if (!detailShift) return;
      const title = "ملخص جلسة نقاط البيع " + (detailShift.code || detailShift.id);
      const text = sessionSummaryText(detailShift);
      try {
        if (typeof navigator.share === "function") {
          await navigator.share({ title, text });
          feedback("تم فتح مشاركة ملخص الجلسة.");
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(title + "\n" + text);
          feedback("تم نسخ ملخص الجلسة للمشاركة.");
        } else {
          window.prompt("انسخ ملخص الجلسة للمشاركة:", title + "\n" + text);
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) feedback("تعذر مشاركة الملخص: " + String(error), "error");
      }
    };
    const selectedDevice = activePosDevices.find((device) => device.id === deviceId && device.branchId === branchId && !openShifts.some((shift) => shift.deviceId === device.id));
    const latestClosedDeviceShift = selectedDevice?.sessionMode === "drawer"
      ? snapshot.cashierShifts.filter((shift) => shift.deviceId === selectedDevice.id && shift.branchId === branchId && shift.status === "مغلقة" && Number.isFinite(Number(shift.closingCash)))
          .sort((a,b) => Date.parse(String(b.closedAt||b.openedAt))-Date.parse(String(a.closedAt||a.openedAt)))[0]
      : undefined;
    const previousDrawerShift = latestClosedDeviceShift?.deviceMode === "drawer" ? latestClosedDeviceShift : undefined;
    const selectedPosTill = selectedDevice ? snapshot.treasuries.find((treasury) =>
      treasury.id === selectedDevice.treasuryId && treasury.active && treasury.branchId === branchId &&
      treasury.type === "cash" && treasury.category === "pos" && treasury.receive && treasury.issue
    ) : undefined;
    const openingTreasuries = snapshot.treasuries.filter((treasury) =>
      treasury.active && treasury.branchId === branchId && treasury.type === "cash" && treasury.issue && treasury.category !== "pos" &&
      treasury.id !== selectedPosTill?.id && treasury.code !== selectedPosTill?.code
    );
    const selectedClosingShift = openShifts.find((shift) => shift.id === closingShiftId);
    const selectedClosingSource = snapshot.treasuries.find((treasury) => treasury.id === selectedClosingShift?.posTreasuryId);
    const settlementTargets = snapshot.treasuries.filter((treasury) =>
      treasury.active && (treasury.type === "bank"
        ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(selectedClosingShift?.branchId || "")
        : treasury.branchId === selectedClosingShift?.branchId) && treasury.receive && treasury.category !== "pos" &&
      treasury.id !== selectedClosingShift?.posTreasuryId && treasury.code !== selectedClosingSource?.code && ["cash","bank","wallet"].includes(treasury.type)
    );
    const cashForShift = (shiftId: string) => {
      const currentShift = snapshot.cashierShifts.find((entry) => entry.id === shiftId);
      const invoiceCash = snapshot.docs.filter((doc) => doc.shiftId === shiftId && doc.status !== "cancelled" && !doc.cancelledAt).reduce((total, doc) => {
        const cash = Array.isArray(doc.paymentParts)
          ? doc.paymentParts.filter((part) => Number(part.account) === 0 && (!currentShift?.posTreasuryId || !part.treasuryId || part.treasuryId === currentShift.posTreasuryId)).reduce((sum, part) => sum + Number(part.amount || 0), 0)
          : (Number(doc.pay) === 0 ? Math.max(0, Number(doc.paidAmount ?? doc.total ?? 0) - (doc.name === "مرتجع مبيعات" ? Number(doc.returnDueOffset || 0) : 0)) : 0);
        return total + (doc.name === "مرتجع مبيعات" ? -cash : cash);
      }, 0);
      const voucherCash = snapshot.vouchers.filter((voucher) => voucher.shiftId === shiftId && !voucher.off && !voucher.cancelledAt).reduce((total, voucher) => {
        const cash = Array.isArray(voucher.paymentLines) && voucher.paymentLines.length
          ? voucher.paymentLines.filter((part) => Number(part.account) === 0 && (!currentShift?.posTreasuryId || !part.treasuryId || part.treasuryId === currentShift.posTreasuryId)).reduce((sum, part) => sum + Number(part.amount || 0), 0)
          : Number(voucher.parts?.[0] || 0);
        return total + (voucher.type === "قبض من عميل" ? cash : voucher.type === "رد لعميل" ? -cash : 0);
      }, 0);
      const expenseCash = snapshot.expenses.filter((expense) => expense.shiftId === shiftId && !expense.cancelledAt && Number(expense.account) === 0 &&
        (!currentShift?.posTreasuryId || !expense.treasuryId || expense.treasuryId === currentShift.posTreasuryId))
        .reduce((total, expense) => total + (expense.kind === "مصروف" ? -Number(expense.total || expense.amount || 0) : Number(expense.total || expense.amount || 0)), 0);
      const manualCash = (currentShift?.cashMovements || []).reduce((total, movement) =>
        total + (movement.kind === "استلام نقدي" ? Number(movement.amount || 0) : -Number(movement.amount || 0)), 0);
      return Math.round((invoiceCash + voucherCash + expenseCash + manualCash) * 100) / 100;
    };
    const expectedForShift = (shift: ShopSnapshot["cashierShifts"][number]) =>
      Math.round((Number(shift.openingCash || 0) + cashForShift(shift.id)) * 100) / 100;
    const settlementTotal = Math.round(settlementLines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0) * 100) / 100;
    const settlementRemainder = Math.round((Number(closingCash || 0) - settlementTotal) * 100) / 100;
    const openShift = async (event: FormEvent) => {
      event.preventDefault();
      const initialCash = Number(openingCash);
      if (!cashier.trim() || !branchId || !Number.isFinite(initialCash) || initialCash < 0) return feedback("راجع اسم الكاشير والفرع والعهدة الافتتاحية.", "error");
      if (activePosDevices.length && !selectedDevice) return feedback("اختر جهاز نقاط بيع نشطًا للفرع المحدد.", "error");
      if (selectedDevice && !selectedPosTill) return feedback("صندوق جهاز نقاط البيع غير متاح أو لا يسمح بالاستلام والصرف.", "error");
      if (selectedPosTill && initialCash > 0 && !previousDrawerShift && !openingTreasuries.some((treasury) => treasury.id === openingTreasuryId)) return feedback("اختر الخزينة التي ستُصرف منها عهدة بداية الوردية.", "error");
      const shiftCode = "POS-" + today().replace(/-/g, "") + "-" + String(snapshot.cashierShifts.length + 1).padStart(4, "0");
      if (await run("shift.open", {
        shiftId: makeId(), code: shiftCode, cashier: cashier.trim(), branchId, openingCash: initialCash,
        ...(selectedDevice && selectedPosTill ? {
          deviceId: selectedDevice.id, deviceName: selectedDevice.name,
          posTreasuryId: selectedPosTill.id, posTreasuryName: selectedPosTill.name,
          openingTreasuryId
        } : {})
      })) {
        setOpeningCash("0");
        setOpenShiftFormOpen(false);
        feedback("تم فتح الوردية وربطها بالكاشير والفرع" + (selectedDevice ? " وجهاز " + selectedDevice.name : "") + ".");
      }
    };
    const beginClosing = (shift: ShopSnapshot["cashierShifts"][number]) => {
      const expected = expectedForShift(shift);
      const isAvailableForShiftBranch = (treasury: ShopSnapshot["treasuries"][number]) => treasury.type === "bank"
        ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(shift.branchId)
        : treasury.branchId === shift.branchId;
      const firstTarget = snapshot.treasuries.find((treasury) =>
        treasury.active && isAvailableForShiftBranch(treasury) && treasury.receive && treasury.category !== "pos" && treasury.id !== shift.posTreasuryId &&
        (treasury.category === "cash" || treasury.category === "bank" || treasury.category === "employee")
      ) || snapshot.treasuries.find((treasury) => treasury.active && isAvailableForShiftBranch(treasury) && treasury.receive && treasury.category !== "pos" && treasury.id !== shift.posTreasuryId);
      setClosingShiftId(shift.id);
      setClosingCash(String(expected));
      setClosingNotes("");
      setSettlementTargetId(firstTarget?.id || "");
      setSettlementTargetAmount(String(expected));
      setSettlementLines(shift.posTreasuryId && expected > 0 && firstTarget ? [{id:makeId(),treasuryId:firstTarget.id,amount:String(expected)}] : []);
    };
    const addSettlementLine = () => {
      const amount = Math.round(Number(settlementTargetAmount) * 100) / 100;
      if (!settlementTargetId || !Number.isFinite(amount) || amount <= 0) return feedback("اختر وجهة التسليم وأدخل مبلغًا أكبر من صفر.", "error");
      if (settlementLines.some((line) => line.treasuryId === settlementTargetId)) return feedback("وجهة التسليم مضافة بالفعل؛ عدّل مبلغها في السطر الموجود.", "error");
      setSettlementLines((old) => [...old, {id:makeId(),treasuryId:settlementTargetId,amount:String(amount)}]);
      setSettlementTargetAmount("");
    };
    const closeShift = async (event: FormEvent) => {
      event.preventDefault();
      const actual = Math.round(Number(closingCash) * 100) / 100;
      if (!closingShiftId || closingCash === "" || !Number.isFinite(actual) || actual < 0) return feedback("أدخل النقدية الفعلية الموجودة في درج الكاشير.", "error");
      if (selectedClosingShift?.posTreasuryId) {
        if (Math.abs(settlementTotal - actual) > 0.01) return feedback("وزّع كامل النقدية الفعلية على وجهات التسليم قبل الإغلاق. المتبقي: " + formatMoney(actual - settlementTotal), "error");
        if (actual > 0 && !settlementLines.length) return feedback("أضف خزينة أو بنكًا أو عهدة موظف لاستلام النقدية.", "error");
      }
      const settlements = settlementLines.map((line) => ({treasuryId:line.treasuryId,amount:Number(line.amount)}));
      if (await run("shift.close", { shiftId: closingShiftId, closingCash: actual, notes: closingNotes, settlements })) {
        setClosingShiftId("");
        setClosingCash("");
        setClosingNotes("");
        setSettlementLines([]);
        setSettlementTargetAmount("");
        feedback("تم إغلاق الوردية وحساب الفرق" + (selectedClosingShift?.posTreasuryId ? " وترحيل العهدة إلى وجهاتها." : "."));
      }
    };
    if (!canViewPosSessions) return <Panel title="جلسات نقاط البيع">ليس لديك صلاحية عرض جلسات نقاط البيع.</Panel>;
    return <>
      <SummaryCards items={[
        ["الورديات المفتوحة", openShifts.length],
        ["الورديات المغلقة", closedShifts.length],
        ["نقدية الورديات المفتوحة", formatMoney(openShifts.reduce((sum, shift) => sum + expectedForShift(shift) - Number(shift.openingCash || 0), 0))],
        ["أجهزة نقاط البيع النشطة", activePosDevices.length]
      ]} />
      {!activePosDevices.length && <div className="erp-message">لم يتم إعداد أجهزة نقاط البيع بعد. أضف جهازًا من الإعدادات ← نقاط البيع، واربطه بصندوق نقاط بيع نقديًا.</div>}
      {canAddPosSessions && <Panel title="الورديات">
        <div className="erp-form-actions"><Action type="button" onClick={() => setOpenShiftFormOpen(true)}>＋ فتح وردية كاشير</Action></div>
      </Panel>}
      {canAddPosSessions && openShiftFormOpen && <ErpModal title="فتح وردية كاشير" description="سجّل الكاشير والفرع والجهاز وعهدة البداية قبل بدء البيع." onClose={() => setOpenShiftFormOpen(false)}>
        <form className="erp-form-grid" onSubmit={openShift}>
          <Field label="اسم الكاشير"><TextInput value={cashier} onChange={(event) => setCashier(event.target.value)} required /></Field>
          <Field label="الفرع"><SelectInput value={branchId} onChange={(event) => {setBranchId(event.target.value);setDeviceId("");setOpeningTreasuryId("");}} required>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
          {activePosDevices.length > 0 && <Field label="جهاز نقاط البيع"><SelectInput value={deviceId} onChange={(event) => {setDeviceId(event.target.value);setOpeningTreasuryId("");}} required><option value="">اختر الجهاز</option>{activePosDevices.filter((device) => device.branchId === branchId).map((device) => {const busy=openShifts.some((shift)=>shift.deviceId===device.id);return <option key={device.id} value={device.id} disabled={busy}>{device.name}{busy?" · جلسة مفتوحة":""}</option>;})}</SelectInput></Field>}
          <Field label="عهدة بداية الوردية"><TextInput type="number" min="0" step="0.01" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} required readOnly={Boolean(previousDrawerShift)} /></Field>
          {previousDrawerShift && <div className="erp-message">وضع Drawer: رصيد الدرج المتبقي بعد التسليم من الجلسة السابقة هو {formatMoney(previousDrawerShift.drawerCarryForward ?? previousDrawerShift.closingCash ?? 0)}، وسيُستخدم تلقائيًا دون سحب عهدة جديدة.</div>}
          {selectedPosTill && Number(openingCash) > 0 && !previousDrawerShift && <Field label="الخزينة مصدر عهدة البداية"><SelectInput value={openingTreasuryId} onChange={(event) => setOpeningTreasuryId(event.target.value)} required><option value="">اختر خزينة الصرف</option>{openingTreasuries.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.code}</option>)}</SelectInput></Field>}
          {selectedPosTill && <div className="erp-message">صندوق الجهاز: {selectedPosTill.name}. {previousDrawerShift ? "سيبدأ الدرج برصيده المرحّل من الجلسة السابقة دون إنشاء تحويل عهدة جديد." : "ستُسجل عهدة البداية كتحويل داخلي إلى صندوق الجهاز."}</div>}
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setOpenShiftFormOpen(false)}>إلغاء</Action><Action type="submit">فتح الوردية</Action></div>
        </form>
      </ErpModal>}
      <Panel title="الورديات المفتوحة" hint="كل فاتورة بيع تُربط بالوردية والجهاز والكاشير">
        <DataTable headers={["رقم الجلسة","الكاشير","الفرع","الجهاز","وقت الفتح","عهدة البداية","مبيعات نقدية","النقدية المتوقعة","الإجراء"]}>
          {openShifts.map((shift) => <tr key={shift.id}>
            <td>{shift.code || shift.id.slice(-8)}</td><td>{shift.cashier}</td><td>{activeBranches.find((branch) => branch.id === shift.branchId)?.n || "—"}</td>
            <td>{shift.deviceName || "غير محدد"}</td><td>{new Date(shift.openedAt).toLocaleString("ar-EG")}</td><td>{formatMoney(shift.openingCash)}</td>
            <td>{formatMoney(cashForShift(shift.id))}</td><td>{formatMoney(expectedForShift(shift))}</td>
            <td><div className="erp-toolbar"><Action type="button" kind="secondary" onClick={() => {setDetailShiftId(shift.id);setDetailTab("summary");}}>التفاصيل</Action>{canEditPosSessions && <Action onClick={() => beginClosing(shift)}>إغلاق وتسوية</Action>}</div></td>
          </tr>)}
          {!openShifts.length && <Empty>لا توجد ورديات مفتوحة.</Empty>}
        </DataTable>
        {selectedClosingShift && canEditPosSessions && <ErpModal title={"إغلاق وتسوية الوردية " + (selectedClosingShift.code || selectedClosingShift.id.slice(-8))} description="راجع النقدية الفعلية ووزّع عهدة الإغلاق على الوجهات قبل التأكيد." onClose={() => setClosingShiftId("")} wide><form className="erp-form-grid" onSubmit={closeShift}>
          <h3>إغلاق الجلسة {selectedClosingShift.code || selectedClosingShift.id.slice(-8)}</h3>
          <Field label="الكاشير"><TextInput value={selectedClosingShift.cashier} readOnly /></Field>
          <Field label="الجهاز"><TextInput value={selectedClosingShift.deviceName || "غير محدد"} readOnly /></Field>
          <Field label="النقدية المتوقعة"><TextInput value={formatMoney(expectedForShift(selectedClosingShift))} readOnly /></Field>
          <Field label="النقدية الفعلية عند الإغلاق"><TextInput type="number" min="0" step="0.01" value={closingCash} onChange={(event) => {const value=event.target.value;setClosingCash(value);setSettlementLines((old)=>old.length===1?[{...old[0],amount:value}]:old);}} required /></Field>
          {closingCash.trim()!=="" && selectedClosingShift && <div className="erp-message" style={{gridColumn:"1 / -1"}}>فرق الجرد: <b>{formatMoney(Number(closingCash)-expectedForShift(selectedClosingShift))}</b> · {Number(closingCash)<expectedForShift(selectedClosingShift)?"عجز":Number(closingCash)>expectedForShift(selectedClosingShift)?"زيادة":"مطابق"} · النقدية المتوقعة {formatMoney(expectedForShift(selectedClosingShift))}</div>}
          {selectedClosingShift.posTreasuryId && <section style={{gridColumn:"1 / -1",display:"grid",gap:10,border:"1px solid var(--erp-line,#e5e7eb)",borderRadius:10,padding:12}}>
            <b>توزيع وتسليم العهدة</b>
            {settlementLines.map((line) => <div key={line.id} className="erp-toolbar">
              <Field label="جهة التسليم"><SelectInput value={line.treasuryId} onChange={(event) => setSettlementLines((old)=>old.map((entry)=>entry.id===line.id?{...entry,treasuryId:event.target.value}:entry))}><option value="">اختر الوجهة</option>{settlementTargets.map((treasury)=><option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.category==="employee"?"عهدة موظف":treasury.type==="bank"?"بنك":"خزينة"}</option>)}</SelectInput></Field>
              <Field label="المبلغ"><TextInput type="number" min="0" step="0.01" value={line.amount} onChange={(event) => setSettlementLines((old)=>old.map((entry)=>entry.id===line.id?{...entry,amount:event.target.value}:entry))}/></Field>
              <Action kind="danger" type="button" onClick={()=>setSettlementLines((old)=>old.filter((entry)=>entry.id!==line.id))}>حذف</Action>
            </div>)}
            <div className="erp-toolbar">
              <Field label="إضافة وجهة أخرى"><SelectInput value={settlementTargetId} onChange={(event)=>setSettlementTargetId(event.target.value)}><option value="">اختر خزينة أو بنك أو عهدة</option>{settlementTargets.filter((treasury)=>!settlementLines.some((line)=>line.treasuryId===treasury.id)).map((treasury)=><option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.category==="employee"?"عهدة موظف":treasury.type==="bank"?"بنك":"خزينة"}</option>)}</SelectInput></Field>
              <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={settlementTargetAmount} onChange={(event)=>setSettlementTargetAmount(event.target.value)}/></Field>
              <Action type="button" onClick={addSettlementLine}>إضافة</Action>
            </div>
            <div className="erp-row"><b>إجمالي التسليم: {formatMoney(settlementTotal)}</b><b>{selectedClosingShift.deviceMode==="drawer"?"المتبقي في الدرج بعد الإغلاق":"المتبقي المطلوب تسليمه"}: {formatMoney(settlementRemainder)}</b></div>
            {selectedClosingShift.deviceMode==="drawer" && <small className="erp-muted">سيُرحّل هذا المبلغ تلقائيًا إلى الجلسة التالية على الجهاز نفسه.</small>}
          </section>}
          <Field label="ملاحظات التسوية"><TextInput value={closingNotes} onChange={(event) => setClosingNotes(event.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setClosingShiftId("")}>إلغاء</Action><Action type="submit">تأكيد الإغلاق وترحيل العهدة</Action></div>
        </form></ErpModal>}
      </Panel>
      <Panel title="سجل الجلسات المغلقة">
        <DataTable headers={["رقم الجلسة","الكاشير","الفرع","الجهاز","وقت الفتح","وقت الإغلاق","المتوقع","الفعلي","الفرق","وجهات التسليم","ملاحظات","التفاصيل"]}>
          {closedShifts.map((shift) => <tr key={shift.id}>
            <td>{shift.code || shift.id.slice(-8)}</td><td>{shift.cashier}</td><td>{activeBranches.find((branch) => branch.id === shift.branchId)?.n || "—"}</td>
            <td>{shift.deviceName || "غير محدد"}</td><td>{new Date(shift.openedAt).toLocaleString("ar-EG")}</td><td>{shift.closedAt ? new Date(shift.closedAt).toLocaleString("ar-EG") : "—"}</td>
            <td>{formatMoney(shift.expectedCash ?? expectedForShift(shift))}</td><td>{formatMoney(shift.closingCash || 0)}</td><td>{formatMoney(shift.variance || 0)}</td>
            <td>{(shift.settlements || []).map((item)=>item.treasuryName+" · "+formatMoney(item.amount)).join("، ") || "لم يتم الترحيل"}</td><td>{shift.notes || "—"}</td><td><Action type="button" kind="secondary" onClick={() => {setDetailShiftId(shift.id);setDetailTab("summary");}}>التفاصيل</Action></td>
          </tr>)}
          {!closedShifts.length && <Empty>لم يتم إغلاق أي وردية حتى الآن.</Empty>}
        </DataTable>
      </Panel>
      {detailShift && <div style={{position:"fixed",zIndex:1000,inset:0,background:"#0008",display:"flex",alignItems:"flex-start",justifyContent:"center",padding:20,overflow:"auto"}} role="dialog" aria-modal="true" aria-label="تفاصيل جلسة نقاط البيع">
        <section style={{width:"min(900px,100%)",background:"var(--erp-card,#fff)",color:"var(--erp-text,#202938)",borderRadius:12,padding:18,boxShadow:"0 15px 50px #0003"}}>
          <div className="erp-toolbar rrr-no-print" style={{justifyContent:"space-between"}}><div><h2 style={{margin:0}}>تفاصيل الجلسة {detailShift.code || detailShift.id.slice(-8)}</h2><small>{detailShift.cashier} · {detailShift.deviceName || "جهاز غير محدد"} · {detailShift.deviceMode === "drawer" ? "Drawer" : "Custody"}</small></div><div className="erp-toolbar">{detailTab==="summary" && <Action type="button" kind="secondary" onClick={printSessionSummary}>طباعة / حفظ PDF</Action>}<Action type="button" kind="secondary" onClick={()=>void shareSessionSummary()}>مشاركة</Action><Action type="button" kind="secondary" onClick={() => setDetailShiftId("")}>إغلاق</Action></div></div>
          <div className="erp-toolbar" style={{margin:"14px 0"}}>{[["summary","الملخص"],["invoices","الفواتير"],["payments","المدفوعات"],["vouchers","السندات"]].map(([key,label])=><Action key={key} type="button" kind={detailTab===key?"primary":"secondary"} onClick={()=>setDetailTab(key)}>{label}</Action>)}</div>
          {detailTab==="summary" && <div id="rrrPosShiftPrintSummary" className="erp-summary-grid">
            {[[ "الكاشير",detailShift.cashier ],["الفرع",activeBranches.find((branch)=>branch.id===detailShift.branchId)?.n||"—"],["وقت الفتح",new Date(detailShift.openedAt).toLocaleString("ar-EG")],["وقت الإغلاق",detailShift.closedAt?new Date(detailShift.closedAt).toLocaleString("ar-EG"):"مفتوحة"],["الرصيد الافتتاحي",formatMoney(detailShift.openingCash)],["إجمالي المبيعات",formatMoney(detailSalesTotal)],["إجمالي المرتجعات",formatMoney(detailReturnsTotal)],["صافي المبيعات",formatMoney(detailSalesTotal-detailReturnsTotal)],["النقدية المتوقعة",formatMoney(detailShift.expectedCash ?? expectedForShift(detailShift))],["النقدية الفعلية",formatMoney(detailShift.closingCash || 0)],...(detailShift.deviceMode==="drawer"?[["رصيد الدرج المرحّل",formatMoney(detailShift.drawerCarryForward ?? detailShift.closingCash ?? 0)]]:[]),["العجز / الزيادة",formatMoney(detailShift.variance || 0)]].map(([label,value])=><article className="erp-summary" key={label}><small>{label}</small><b>{value}</b></article>)}
            <div style={{gridColumn:"1/-1",padding:12,border:"1px solid var(--erp-line,#e5e7eb)",borderRadius:8}}><b>المدفوعات حسب الوسيلة</b><div className="erp-toolbar">{Object.entries(detailPaymentTotals).map(([method,amount])=><span key={method} className="erp-summary"><small>{method}</small><b>{formatMoney(amount)}</b></span>)}</div></div>
            <div style={{gridColumn:"1/-1",padding:12,border:"1px solid var(--erp-line,#e5e7eb)",borderRadius:8}}><b>توزيعات التسليم</b><p>{(detailShift.settlements||[]).map((item)=>item.treasuryName+" · "+formatMoney(item.amount)).join("، ")||"لا يوجد تسليم نقدي لهذه الجلسة (قد يكون الجهاز في وضع Drawer)."}</p><small>{detailShift.notes||"لا توجد ملاحظات"}</small></div>
            {(detailShift.cashMovements||[]).length>0 && <div style={{gridColumn:"1/-1",padding:12,border:"1px solid var(--erp-line,#e5e7eb)",borderRadius:8}}><b>حركات الصندوق أثناء الجلسة</b>{(detailShift.cashMovements||[]).map((movement)=><div className="erp-row" key={movement.id}><span>{movement.kind} · {movement.treasuryName||"—"}<small>{movement.note||""}</small></span><b>{formatMoney(movement.amount)}</b></div>)}</div>}
          </div>}{detailTab==="invoices" && <div style={{maxHeight:460,overflow:"auto"}}>{detailDocs.map((doc)=><div className="erp-row" key={doc.id}><span><b>{doc.code||doc.id}</b><small>{doc.name} · {dateText(doc.date)} · {activeParties.find((party)=>party.id===doc.partyId)?.n||"—"}</small></span><b>{formatMoney(doc.total)}</b></div>)}{!detailDocs.length&&<p>لا توجد فواتير مرتبطة بهذه الجلسة.</p>}</div>}
          {detailTab==="payments" && <div style={{maxHeight:460,overflow:"auto"}}>{detailPaymentRows.map((payment)=><div className="erp-row" key={payment.id}><span><b>{payment.source}</b><small>{payment.method} · {dateText(payment.date)}</small></span><b>{formatMoney(payment.amount)}</b></div>)}{!detailPaymentRows.length&&<p>لا توجد دفعات مسجلة لهذه الجلسة.</p>}</div>}
          {detailTab==="vouchers" && <div style={{maxHeight:460,overflow:"auto"}}>{detailVouchers.map((voucher)=><div className="erp-row" key={voucher.id}><span><b>{voucher.code||voucher.type}</b><small>{voucher.type} · {voucher.note||""} · {dateText(voucher.date)}</small></span><b>{formatMoney(voucher.parts.reduce((sum,value)=>sum+Number(value||0),0))}</b></div>)}{detailExpenses.map((expense)=><div className="erp-row" key={expense.id}><span><b>{expense.code||expense.category}</b><small>{expense.kind} · {expense.category} · {dateText(expense.date)}</small></span><b>{formatMoney(expense.total||expense.amount)}</b></div>)}{(detailShift.cashMovements||[]).map((movement)=><div className="erp-row" key={movement.id}><span><b>{movement.kind}</b><small>{movement.treasuryName||"—"} · {movement.note||""} · قيد: shift-cash-movement:{movement.id}</small></span><b>{formatMoney(movement.amount)}</b></div>)}{!detailVouchers.length&&!detailExpenses.length&&!(detailShift.cashMovements||[]).length&&<p>لا توجد سندات أو مصروفات أو حركات نقدية مرتبطة بهذه الجلسة.</p>}</div>}
        </section>
      </div>}
    </>;
  }

    function BarcodeScreen() {
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [copies, setCopies] = useState("4");
    const [expiryDate, setExpiryDate] = useState("");
    const [includeExpiry, setIncludeExpiry] = useState(false);
    const [creatingBarcode, setCreatingBarcode] = useState(false);
    const item = activeItems.find((x) => x.id === itemId);
    const variants = item?.variants?.filter((variant) => !variant.off) || [];
    const variant = variants.find((entry) => entry.id === variantId);
    const labelName = item ? item.n + (variant ? " · " + variant.color + " · " + variant.size + (variant.model ? " · " + variant.model : "") + (variant.season ? " · " + variant.season : "") : "") : "";
    const barcode = variantId ? (variant?.bar || "") : (item?.bar || "");
    const price = variant?.price ?? item?.price ?? 0;
    const lastPurchase = item ? snapshot.docs
      .filter((doc) => doc.name === "المشتريات" && doc.status !== "cancelled" && !doc.deletedAt &&
        doc.cart.some((line) => line.itemId === item.id && (!variantId || String(line.variantId || "") === variantId)))
      .sort((left, right) => String(right.createdAt || right.date).localeCompare(String(left.createdAt || left.date)))[0] : undefined;
    const lastPurchaseQuantity = item && lastPurchase
      ? lastPurchase.cart.filter((line) => line.itemId === item.id && (!variantId || String(line.variantId || "") === variantId))
        .reduce((total, line) => total + Math.max(0, Number(line.q || 0)), 0)
      : 0;
    const createBarcode = async () => {
      if (!item) return feedback("اختر المنتج أولًا.", "error");
      if (item.kind === "service") return feedback("الخدمات لا تحتاج إلى باركود مخزني.", "error");
      if (barcode) return feedback("المنتج أو المتغير لديه باركود بالفعل.");
      setCreatingBarcode(true);
      try {
        const itemToSave: ShopItem = {
          ...item,
          bar: String(item.bar || "").trim(),
          variants: (item.variants || []).map((entry) => ({ ...entry, bar: String(entry.bar || "").trim() }))
        };
        if (await run("item.save", { item: itemToSave })) {
          feedback("تم إنشاء الباركود وحفظه في بيانات المنتج. يمكنك طباعة الملصق الآن.");
        }
      } finally {
        setCreatingBarcode(false);
      }
    };
    return <Panel title="ملصقات الباركود" hint="اختر المنتج أو المتغير، وأنشئ باركوده من هنا مباشرة أو اطبع الملصقات">
      <div className="erp-form-grid">
        <Field label="المنتج"><SelectInput value={itemId} onChange={(e) => { setItemId(e.target.value); setVariantId(""); }}>{activeItems.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.n}</option>)}</SelectInput></Field>
        {variants.length > 0 && <Field label="المقاس واللون"><SelectInput value={variantId} onChange={(e) => setVariantId(e.target.value)}><option value="">باركود المنتج الرئيسي</option>{variants.map((entry) => <option key={entry.id} value={entry.id}>{entry.color} · {entry.size} · {entry.model || "بدون موديل"} · {entry.bar || "بدون باركود"}</option>)}</SelectInput></Field>}
        <Field label="عدد الملصقات"><TextInput type="number" min="1" max="100" value={copies} onChange={(e) => setCopies(e.target.value)} /></Field>
        {lastPurchase && <div className="erp-message" style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}>
          <span>آخر فاتورة شراء: {lastPurchase.code || lastPurchase.id} · {lastPurchase.date} · الكمية: {lastPurchaseQuantity}</span>
          <Action type="button" kind="secondary" disabled={lastPurchaseQuantity <= 0} onClick={() => setCopies(String(Math.min(100, Math.max(1, Math.floor(lastPurchaseQuantity)))))}>استخدام كمية الشراء</Action>
        </div>}
        <Field label="تاريخ الصلاحية"><TextInput type="date" value={expiryDate} onChange={(e) => { setExpiryDate(e.target.value); setIncludeExpiry(Boolean(e.target.value)); }} /></Field>
        <label className="erp-inline-check"><input type="checkbox" checked={includeExpiry} onChange={(e) => setIncludeExpiry(e.target.checked)} /> إظهار تاريخ الصلاحية على الملصق</label>
        <div className="erp-form-actions no-print">
          {item && !barcode && item.kind !== "service" && <Action type="button" kind="secondary" onClick={() => void createBarcode()} disabled={creatingBarcode}>{creatingBarcode ? "جارٍ إنشاء الباركود..." : "إنشاء باركود للمنتج"}</Action>}
          <Action onClick={() => void printDocument("label")} disabled={!barcode}>طباعة الملصقات</Action>
        </div>
      </div>
      <div className="erp-labels" data-print-purpose="label">{item && barcode && Array.from({ length: Math.min(100, Math.max(1, Number(copies) || 1)) }, (_, i) => <div className="erp-barcode-label" key={i}><b>{snapshot.name}</b><b>{labelName}</b><strong>{formatMoney(price)}</strong><BarcodePattern value={barcode} /><small>{barcode}</small>{includeExpiry && <small>الصلاحية: {expiryDate || "—"}</small>}</div>)}</div>
      {item && !barcode && item.kind !== "service" && <div className="erp-message warning">لا يوجد باركود لهذا الاختيار. اضغط «إنشاء باركود للمنتج» ليتم توليده وحفظه مباشرة.</div>}
      {item?.kind === "service" && <div className="erp-message">الخدمات لا تحتاج إلى باركود مخزني، لذلك لا يمكن إنشاء ملصق لها.</div>}
    </Panel>;
  }

  function FinanceAccountingScreen() {
    const [tab, setTab] = useState("transactions");
    const [approvalStatusFilter, setApprovalStatusFilter] = useState<"معلق" | "معتمد" | "مرفوض" | "الكل">("معلق");
    const [showEntry, setShowEntry] = useState(false);
    const [approvalRequired, setApprovalRequired] = useState(false);
    const [statementCode, setStatementCode] = useState("");
    const [date, setDate] = useState(today());
    const [description, setDescription] = useState("");
    const emptyJournalLine = () => ({ account: "", note: "", debit: "", credit: "", costCenterAllocations: [] as Array<{ costCenterId: string; percentage: string }> });
    const [lines, setLines] = useState([emptyJournalLine(), emptyJournalLine()]);
    const [accountCode, setAccountCode] = useState("");
    const [accountName, setAccountName] = useState("");
    const [accountParent, setAccountParent] = useState("");
    const [editingAccount, setEditingAccount] = useState("");
    const [accountFormOpen, setAccountFormOpen] = useState(false);
    const [treasuryName, setTreasuryName] = useState("");
    const [editingTreasuryId, setEditingTreasuryId] = useState("");
    const [treasuryFormOpen, setTreasuryFormOpen] = useState(false);
    const [treasuryCode, setTreasuryCode] = useState("1101");
    const [treasuryType, setTreasuryType] = useState<"cash" | "bank" | "wallet">("cash");
    const [treasuryCategory, setTreasuryCategory] = useState<"cash" | "bank" | "wallet" | "employee" | "pos">("cash");
    const [treasuryTab, setTreasuryTab] = useState<"cash" | "bank" | "wallet" | "employee" | "pos">("cash");
    const [selectedTreasuryLedgerId, setSelectedTreasuryLedgerId] = useState("");
    const [treasuryBranch, setTreasuryBranch] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [treasuryBranches, setTreasuryBranches] = useState<string[]>(selectedBranchId ? [selectedBranchId] : activeBranches[0]?.id ? [activeBranches[0].id] : []);
    const [treasuryReceive, setTreasuryReceive] = useState(true);
    const [treasuryIssue, setTreasuryIssue] = useState(true);
    const [centerCode, setCenterCode] = useState("");
    const [centerName, setCenterName] = useState("");
    const [centerParentId, setCenterParentId] = useState("");
    const [editingCenterId, setEditingCenterId] = useState("");
    const [centerFormOpen, setCenterFormOpen] = useState(false);
    const [centerActive, setCenterActive] = useState(true);
    const [journalBranchId, setJournalBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [periodName, setPeriodName] = useState("");
    const [periodDate, setPeriodDate] = useState(() => {
      const value = new Date();
      value.setDate(value.getDate() - 1);
      return value.getFullYear() + "-" + String(value.getMonth() + 1).padStart(2, "0") + "-" + String(value.getDate()).padStart(2, "0");
    });
    const [search, setSearch] = useState("");
    const [journalFrom, setJournalFrom] = useState("");
    const [journalTo, setJournalTo] = useState("");
    const [journalStatus, setJournalStatus] = useState("all");
    const [transactionSearch, setTransactionSearch] = useState("");
    const [transactionType, setTransactionType] = useState("all");
    const [transactionFrom, setTransactionFrom] = useState(today().slice(0, 7) + "-01");
    const [transactionTo, setTransactionTo] = useState(today());
    const [transactionPage, setTransactionPage] = useState(1);
    const [generalVoucherKind, setGeneralVoucherKind] = useState<"مصروف" | "إيراد" | null>(null);
    const [generalVoucherBranchId, setGeneralVoucherBranchId] = useState(selectedBranchId || activeBranches[0]?.id || "");
    const [generalVoucherDate, setGeneralVoucherDate] = useState(today());
    const [generalVoucherAccountCode, setGeneralVoucherAccountCode] = useState("");
    const [generalVoucherTreasuryId, setGeneralVoucherTreasuryId] = useState("");
    const [generalVoucherAmount, setGeneralVoucherAmount] = useState("");
    const [generalVoucherNote, setGeneralVoucherNote] = useState("");
    const transactionPageSize = 15;
    const accounts = snapshot.financeAccounts || [];
    const leafAccounts = accounts.filter((a) => a.active && !accounts.some((child) => child.parent === a.code && child.active));
    const transactionTypes = Array.from(new Set((snapshot.transactions || []).map((entry) => String(entry.type || "")).filter(Boolean)));
    const filteredTransactions = (snapshot.transactions || [])
      .filter((entry) => {
        const dateValue = String(entry.createdAt || "").slice(0, 10);
        const matchesDate = (!transactionFrom || dateValue >= transactionFrom) && (!transactionTo || dateValue <= transactionTo);
        const matchesType = transactionType === "all" || entry.type === transactionType;
        const branchName = snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || "";
        const treasuryName = entry.treasuryName || snapshot.treasuries.find((treasury) => treasury.id === entry.treasuryId)?.name || "";
        const searchable = [entry.id, entry.type, entry.note, treasuryName, branchName, entry.account === -1 ? "متعدد الحسابات" : ACCOUNTS[entry.account] || ""].join(" ").toLowerCase();
        return matchesDate && matchesType && (!transactionSearch.trim() || searchable.includes(transactionSearch.trim().toLowerCase()));
      })
      .slice()
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const transactionPageCount = Math.max(1, Math.ceil(filteredTransactions.length / transactionPageSize));
    const visibleTransactions = filteredTransactions.slice((transactionPage - 1) * transactionPageSize, transactionPage * transactionPageSize);
    const isFinancialTransaction = (entry: ShopSnapshot["transactions"][number]) => entry.financial !== false && !/(مخزني|مخزون|توالف|جرد|كمية)/.test(entry.type);
    const financialTransactions = filteredTransactions.filter(isFinancialTransaction);
    const transactionAmountTotal = sum(financialTransactions.map((entry) => Number(entry.amount) || 0));
    const transactionAccountName = (entry: ShopSnapshot["transactions"][number]) => entry.treasuryName || snapshot.treasuries.find((treasury) => treasury.id === entry.treasuryId)?.name || (entry.account === -1 ? "أكثر من حساب" : ACCOUNTS[entry.account] || "غير محدد");
    const selectedTreasuryLedger = snapshot.treasuries.find((treasury) => treasury.id === selectedTreasuryLedgerId);
    const selectedTreasuryTransactions = selectedTreasuryLedger ? (() => {
      const transactionRows = (snapshot.transactions || []).filter((entry) => entry.treasuryId === selectedTreasuryLedger.id);
      const representedSources = new Set(transactionRows.flatMap((entry) => [entry.id, entry.sourceDocumentId || ""]));
      const journalRows = (snapshot.journalEntries || [])
        .filter((entry) => entry.status === "تمت" && !representedSources.has(entry.id) && !(entry.sourceDocumentId && representedSources.has(entry.sourceDocumentId)))
        .flatMap((entry) => {
          const lines = entry.lines.filter((line) => line.account === selectedTreasuryLedger.code);
          if (!lines.length) return [];
          const net = sum(lines.map((line) => Number(line.debit || 0) - Number(line.credit || 0)));
          if (!net) return [];
          return [{ id: "journal:" + entry.id, type: net > 0 ? "قيد يومية · مدين" : "قيد يومية · دائن", note: entry.description, amount: Math.abs(net), createdAt: entry.date, branchId: entry.branchId }];
        });
      return [...transactionRows, ...journalRows].sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")));
    })() : [];
    const transactionDestination = (type: string) => {
      if (/صرف لمورد|قبض من مورد/.test(type)) return "مدفوعات الموردين";
      if (/قبض من عميل|رد لعميل|إلغاء سند/.test(type)) return "إضافة عملية دفع عميل";
      if (["المبيعات", "مرتجع مبيعات"].includes(type)) return "المبيعات";
      if (["المشتريات", "مرتجع مشتريات"].includes(type)) return "المشتريات";
      if (/راتب|سلفة|قسط سلفة/.test(type)) return "نظام إدارة الموارد البشرية (HRMS)";
      return "المالية والمحاسبة";
    };
    const debitTotal = sum(lines.map((line) => Number(line.debit) || 0));
    const creditTotal = sum(lines.map((line) => Number(line.credit) || 0));
    const fmt = (value: number) => formatMoney(value);
    const clearEntry = () => { setDescription(""); setDate(today()); setLines([emptyJournalLine(), emptyJournalLine()]); setShowEntry(false); };
    const saveEntry = async (event: FormEvent) => {
      event.preventDefault();
      const clean = lines.map((line) => ({ account: line.account, note: line.note, debit: Number(line.debit) || 0, credit: Number(line.credit) || 0, ...(enableCostCenters ? { costCenterAllocations: line.costCenterAllocations.filter((row) => row.costCenterId).map((row) => ({ costCenterId: row.costCenterId, percentage: Number(row.percentage) })) } : {}) }));
      if (clean.some((line) => !line.account || ((line.debit > 0) === (line.credit > 0)))) return feedback("اختر حسابًا وأدخل مدينًا أو دائنًا واحدًا لكل سطر.", "error");
      if (enableCostCenters && lines.some((line) => { const selected=line.costCenterAllocations.filter((row)=>row.costCenterId); return selected.length>0 && (selected.some((row)=>!Number.isFinite(Number(row.percentage))||Number(row.percentage)<=0||Number(row.percentage)>100) || Math.abs(selected.reduce((sum,row)=>sum+Number(row.percentage),0)-100)>0.001); })) return feedback("يجب أن يساوي إجمالي نسب مراكز التكلفة في كل سطر 100%.", "error");
      if (debitTotal <= 0 || Math.abs(debitTotal - creditTotal) > 0.001) return feedback("القيد غير متزن: المدين يجب أن يساوي الدائن.", "error");
      if (!(await run("finance.entry.save", { entry: { id: makeId(), no: "", date, branchId: journalBranchId || undefined, description, source: "يدوي", lines: clean, total: debitTotal, status: approvalRequired ? "معلق" : "تمت", requestedBy: username || authSession?.user.username || "", createdAt: new Date().toISOString() } }))) return;
      clearEntry(); setApprovalRequired(false);
    };
    const treasuryIsAvailableForBranch = (entry: ShopSnapshot["treasuries"][number], branchId: string) => entry.type === "bank"
      ? (Array.isArray(entry.branchIds) && entry.branchIds.length ? entry.branchIds : [entry.branchId]).includes(branchId)
      : entry.branchId === branchId;
    const generalVoucherTreasuries = snapshot.treasuries.filter((entry) =>
      entry.active && treasuryIsAvailableForBranch(entry, generalVoucherBranchId) &&
      (generalVoucherKind === "إيراد" ? entry.receive : entry.issue)
    );
    const saveGeneralVoucher = async (event: FormEvent) => {
      event.preventDefault();
      if (!generalVoucherKind) return;
      const value = Math.round(Number(generalVoucherAmount) * 100) / 100;
      const account = leafAccounts.find((entry) => entry.code === generalVoucherAccountCode);
      const treasury = generalVoucherTreasuries.find((entry) => entry.id === generalVoucherTreasuryId);
      if (!generalVoucherDate || !Number.isFinite(value) || value <= 0) return feedback("أدخل تاريخًا ومبلغًا صحيحين أكبر من صفر.", "error");
      if (!account) return feedback("اختر حسابًا تفصيليًا نشطًا من شجرة الحسابات.", "error");
      if (!treasury) return feedback(generalVoucherKind === "إيراد" ? "اختر خزينة أو حسابًا بنكيًا يسمح بالاستلام." : "اختر خزينة أو حسابًا بنكيًا يسمح بالصرف.", "error");
      const accountIndex = treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0;
      if (await run("expense.create", {
        kind: generalVoucherKind,
        category: generalVoucherNote.trim() || (generalVoucherKind === "إيراد" ? "عملية قبض مالية عامة" : "عملية صرف مالية عامة"),
        account: accountIndex,
        amount: value,
        note: generalVoucherNote.trim(),
        date: generalVoucherDate,
        paymentMethod: treasury.type === "bank" ? "تحويل بنكي" : "نقدي",
        accountCode: account.code,
        generalAccountSelection: true,
        treasuryId: treasury.id,
        branchId: generalVoucherBranchId,
        createdBy: username || ""
      })) {
        setGeneralVoucherKind(null);
        setGeneralVoucherDate(today());
        setGeneralVoucherAccountCode("");
        setGeneralVoucherTreasuryId("");
        setGeneralVoucherAmount("");
        setGeneralVoucherNote("");
      }
    };
    const saveAccount = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.account.save", { originalCode: editingAccount, account: { code: accountCode, name: accountName, parent: accountParent, active: true } }))) return;
      setAccountCode(""); setAccountName(""); setAccountParent(""); setEditingAccount(""); setAccountFormOpen(false);
    };
    const startAccountCreate = () => { setAccountCode(""); setAccountName(""); setAccountParent(""); setEditingAccount(""); setAccountFormOpen(true); };
    const saveTreasury = async (event: FormEvent) => {
      event.preventDefault();
      const assignedBranches = treasuryType === "bank" ? treasuryBranches : [treasuryBranch];
      if (!assignedBranches.length) return feedback("حدد فرعًا واحدًا على الأقل لإتاحة الحساب البنكي.", "error");
      if (!(await run("finance.treasury.save", { treasury: { id: editingTreasuryId || makeId(), name: treasuryName, code: treasuryCode, type: treasuryType, category: treasuryCategory, branchId: assignedBranches[0], branchIds: assignedBranches, receive: treasuryReceive, issue: treasuryIssue, active: editingTreasuryId ? snapshot.treasuries.find((entry) => entry.id === editingTreasuryId)?.active !== false : true } }))) return;
      setTreasuryName(""); setEditingTreasuryId(""); setTreasuryFormOpen(false);
    };
    const editTreasury = (treasury: ShopSnapshot["treasuries"][number]) => {
      const category = (treasury.category || (treasury.type === "bank" ? "bank" : treasury.type === "wallet" ? "wallet" : "cash")) as "cash" | "bank" | "wallet" | "employee" | "pos";
      setEditingTreasuryId(treasury.id); setTreasuryName(treasury.name); setTreasuryCode(treasury.code);
      setTreasuryType(treasury.type); setTreasuryCategory(category); setTreasuryTab(category);
      setTreasuryBranch(treasury.branchId); setTreasuryBranches(treasury.branchIds?.length ? treasury.branchIds : [treasury.branchId]);
      setTreasuryReceive(treasury.receive); setTreasuryIssue(treasury.issue); setTreasuryFormOpen(true);
    };
    const startTreasuryCreate = () => { clearTreasuryForm(); setTreasuryCategory(treasuryTab); setTreasuryType(treasuryTab === "bank" ? "bank" : treasuryTab === "wallet" ? "wallet" : "cash"); setTreasuryCode(treasuryTab === "wallet" ? "1103" : treasuryTab === "bank" ? "1102" : "1101"); setTreasuryFormOpen(true); };
    const clearTreasuryForm = () => {
      setEditingTreasuryId(""); setTreasuryName(""); setTreasuryCode(treasuryCategory === "wallet" ? "1103" : treasuryCategory === "bank" ? "1102" : "1101");
      setTreasuryReceive(true); setTreasuryIssue(true); setTreasuryFormOpen(false);
    };
    const saveCenter = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.center.save", { center: { id: editingCenterId || makeId(), code: centerCode, name: centerName, parentId: centerParentId || undefined, active: centerActive } }))) return;
      setCenterCode(""); setCenterName(""); setCenterParentId(""); setEditingCenterId(""); setCenterActive(true); setCenterFormOpen(false);
    };
    const startCenterCreate = () => { setCenterCode(""); setCenterName(""); setCenterParentId(""); setEditingCenterId(""); setCenterActive(true); setCenterFormOpen(true); };
    const editCenter = (center: ShopSnapshot["costCenters"][number]) => {
      setEditingCenterId(center.id); setCenterCode(center.code); setCenterName(center.name); setCenterParentId(center.parentId || ""); setCenterActive(center.active); setCenterFormOpen(true);
    };
    const beginSubCenter = (parent: ShopSnapshot["costCenters"][number]) => {
      setEditingCenterId(""); setCenterCode(""); setCenterName(""); setCenterParentId(parent.id); setCenterActive(true); setCenterFormOpen(true);
    };
    const centerRows = (parentId?: string, depth = 0): ReactNode[] => (snapshot.costCenters || []).filter((center) => (center.parentId || "") === (parentId || "")).map((center) => <Fragment key={center.id}>
      <tr><td>{center.code}</td><td><span style={{paddingInlineStart:depth*18}}>{depth ? "↳ " : ""}{center.name}</span></td><td>{center.active ? "نشط" : "موقوف"}</td><td><Action kind="secondary" onClick={() => editCenter(center)}>تعديل</Action> <Action kind="secondary" onClick={() => beginSubCenter(center)}>+ فرعي</Action> <Action kind="secondary" onClick={() => void run("finance.center.save", { center: { ...center, active: !center.active } })}>{center.active ? "إيقاف" : "تفعيل"}</Action> <Action kind="danger" onClick={() => void run("finance.center.delete", { centerId: center.id })}>حذف</Action></td></tr>
      {centerRows(center.id, depth + 1)}
    </Fragment>);
    const savePeriod = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.period.close", { name: periodName, date: periodDate }))) return;
      setPeriodName("");
    };
    const accountBalance = (code: string): number => {
      const treasuryIndex: Record<string, number> = { "1101": 0, "1102": 1, "1103": 2 };
      const ownBalance = (accountCode: string) => sum((snapshot.journalEntries || []).filter((entry) => entry.status === "تمت").flatMap((entry) => entry.lines.filter((line) => line.account === accountCode).map((line) => line.debit - line.credit)));
      if (treasuryIndex[code] !== undefined) {
        const index = treasuryIndex[code];
        const customTreasuryCodes = Array.from(new Set(snapshot.treasuries
          .filter((treasury) => treasury.code !== code && (index === 1 ? treasury.type === "bank" : treasury.type === "cash"))
          .map((treasury) => treasury.code)));
        return Number(snapshot.balances[index] || 0) - sum(customTreasuryCodes.map(ownBalance));
      }
      const own = ownBalance(code);
      return own + sum(accounts.filter((a) => a.parent === code).map((a) => accountBalance(a.code)));
    };
    const treeRows = (parent: string, depth = 0): ReactNode[] => accounts.filter((a) => a.parent === parent).map((a) => <Fragment key={a.code}>
      <tr><td><span style={{ paddingInlineStart: depth * 18 }}>{a.code} · {a.name}</span></td><td>{fmt(accountBalance(a.code))}</td><td>{a.active ? "نشط" : "موقوف"}</td><td><Action kind="secondary" onClick={() => setStatementCode(a.code)}>كشف</Action> <Action kind="secondary" onClick={() => { setEditingAccount(a.code); setAccountCode(a.code); setAccountName(a.name); setAccountParent(a.parent); setAccountFormOpen(true); setTab("accounts"); }}>تعديل</Action> <Action kind="danger" onClick={() => run("finance.account.delete", { code: a.code })}>حذف</Action></td></tr>
      {treeRows(a.code, depth + 1)}
    </Fragment>);
    const nav = [["transactions", "المعاملات المالية"], ["requisitions", "الأذونات المالية"], ["treasuries", "الخزائن"], ["journal", "قيود اليومية"], ["accounts", "شجرة الحسابات"], ["centers", "مراكز التكلفة"], ["periods", "الفترات المغلقة"]];
    const financeRoleName = String(currentRoleName || userRole || authSession?.user.role || "").trim();
    const financeRole = financeRoleName.toLowerCase();
    const financeRolePermissions = currentRolePermissions;
    const canUseFinancePermission = (module: string, action: "view" | "add" | "edit") =>
      ["owner", "admin"].includes(financeRole) || financeRolePermissions[module]?.[action] === true;
    const canViewJournalApprovals = canUseFinancePermission("المحاسبة", "view");
    const canDecideJournalApprovals = canUseFinancePermission("المحاسبة", "edit");
    const canViewExpenseApprovals = canUseFinancePermission("الموافقات", "view");
    const canDecideExpenseApprovals = canUseFinancePermission("الموافقات", "edit");
    const canCreateExpenseApprovalRequest = canViewExpenseApprovals && canUseFinancePermission("الموافقات", "add") && canUseFinancePermission("المصروفات والإيرادات", "view") && canUseFinancePermission("المصروفات والإيرادات", "add");
    const canCreateJournalApprovalRequest = canViewJournalApprovals && canUseFinancePermission("المحاسبة", "add");
    const approvalStatusMatches = (status: string) => approvalStatusFilter === "الكل" || (approvalStatusFilter === "معتمد" ? status === "معتمد" || status === "تمت" : status === approvalStatusFilter);
    const askRejectionReason = () => { const note = window.prompt("سبب الرفض (إجباري):") || ""; if (!note.trim()) { feedback("يجب كتابة سبب الرفض قبل حفظ القرار.", "error"); return null; } return note.trim(); };
    const canReopenAccountingPeriod = ["owner", "admin", "manager", "مالك", "المالك", "مدير", "مدير النظام"].includes(financeRole) ||
      Boolean(authSession?.deviceOwner && !authSession.remoteStaff);
    const latestClosedPeriod = (snapshot.accountingPeriods || [])
      .filter((period) => period.status !== "reopened")
      .slice()
      .sort((left, right) => right.date.localeCompare(left.date))[0];
    const reopenAccountingPeriod = async (periodId: string) => {
      if (!canReopenAccountingPeriod) return feedback("إعادة فتح الفترة متاحة لمدير النظام أو مالك المؤسسة فقط.", "error");
      if (periodId !== latestClosedPeriod?.id) return feedback("يمكن إعادة فتح أحدث فترة مغلقة فقط.", "error");
      await run("finance.period.reopen", { periodId, reopenedBy: username || authSession?.user.username || "admin" });
    };

    const journals = (snapshot.journalEntries || []).filter((entry) =>
      (!journalFrom || entry.date >= journalFrom) && (!journalTo || entry.date <= journalTo) &&
      (journalStatus === "all" || entry.status === journalStatus) &&
      (!search.trim() || (entry.no + entry.description + entry.source + entry.status).toLowerCase().includes(search.trim().toLowerCase()))
    ).slice().sort((left, right) => right.date.localeCompare(left.date) || String(right.no || "").localeCompare(String(left.no || "")));
    const journalReference = (entry: ShopSnapshot["journalEntries"][number]) => {
      if (!entry.sourceDocumentId) return entry.reversalOf ? "عكس " + entry.reversalOf.slice(-8) : "—";
      const invoice = snapshot.docs.find((doc) => doc.id === entry.sourceDocumentId);
      if (invoice) return invoice.code || invoice.id.slice(-8);
      const voucher = snapshot.vouchers.find((row) => row.id === entry.sourceDocumentId);
      if (voucher) return voucher.code || voucher.id.slice(-8);
      const expense = snapshot.expenses.find((row) => row.id === entry.sourceDocumentId);
      if (expense) return expense.code || expense.id.slice(-8);
      return entry.sourceDocumentId.slice(-8);
    };
    return <>
      <SummaryCards items={[
        ["عدد الحسابات", accounts.length],
        ["القيود المرحلة", (snapshot.journalEntries || []).filter((x) => x.status === "تمت").length],
        ["قيود معلقة", (snapshot.journalEntries || []).filter((x) => x.status === "معلق").length],
        ["الفترات المغلقة", (snapshot.accountingPeriods || []).length]
      ]} />
      <Panel>
        <div className="erp-finance-tabs">{nav.map(([key, label]) => <button type="button" key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
        {tab === "transactions" && <>
          <div className="erp-finance-toolbar">
            <Field label="بحث في المعاملات"><TextInput value={transactionSearch} onChange={(event) => { setTransactionSearch(event.target.value); setTransactionPage(1); }} placeholder="ابحث بالنوع أو البيان أو رقم الحركة" /></Field>
            <div className="erp-form-actions">
              <Action type="button" onClick={() => onNavigate?.("إضافة عملية دفع عميل")}>+ سند عميل</Action>
              <Action type="button" onClick={() => { setGeneralVoucherKind("إيراد"); setGeneralVoucherBranchId(selectedBranchId || activeBranches[0]?.id || ""); setGeneralVoucherDate(today()); setGeneralVoucherAccountCode(leafAccounts[0]?.code || ""); setGeneralVoucherTreasuryId(""); setGeneralVoucherAmount(""); setGeneralVoucherNote(""); }}>+ عملية قبض مالية</Action>
              <Action type="button" kind="secondary" onClick={() => { setGeneralVoucherKind("مصروف"); setGeneralVoucherBranchId(selectedBranchId || activeBranches[0]?.id || ""); setGeneralVoucherDate(today()); setGeneralVoucherAccountCode(leafAccounts[0]?.code || ""); setGeneralVoucherTreasuryId(""); setGeneralVoucherAmount(""); setGeneralVoucherNote(""); }}>+ عملية صرف مالية</Action>
              <Action type="button" kind="secondary" onClick={() => { setTransactionSearch(""); setTransactionType("all"); setTransactionFrom(""); setTransactionTo(""); setTransactionPage(1); }}>إعادة ضبط</Action>
            </div>
          </div>
          <div className="erp-form-grid">
            <Field label="نوع العملية"><SelectInput value={transactionType} onChange={(event) => { setTransactionType(event.target.value); setTransactionPage(1); }}><option value="all">كل العمليات</option>{transactionTypes.map((type) => <option key={type} value={type}>{type}</option>)}</SelectInput></Field>
            <Field label="من تاريخ"><TextInput type="date" value={transactionFrom} onChange={(event) => { setTransactionFrom(event.target.value); setTransactionPage(1); }} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={transactionTo} onChange={(event) => { setTransactionTo(event.target.value); setTransactionPage(1); }} /></Field>
          </div>
          <SummaryCards items={[
            ["عدد الحركات المالية", financialTransactions.length],
            ["إجمالي قيمة الحركات المالية", fmt(transactionAmountTotal)],
            ["حركات تشغيلية غير مالية", filteredTransactions.length - financialTransactions.length]
          ]} />
          <DataTable headers={["الكود", "نوع الحركة", "البيان", "المبلغ", "التاريخ", "الخزينة / الحساب", "الفرع", "الحالة", "إجراءات"]}>
            {visibleTransactions.map((entry) => <tr key={entry.id}>
              <td><span dir="ltr">{entry.id.slice(-8)}</span></td>
              <td>{entry.type}</td>
              <td>{entry.note || "—"}</td>
              <td><b>{isFinancialTransaction(entry) ? fmt(Number(entry.amount) || 0) : "—"}</b></td>
              <td>{dateText(String(entry.createdAt || ""))}</td>
              <td>{transactionAccountName(entry)}</td>
              <td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || "—"}</td>
              <td>{entry.status || (String(entry.type || "").startsWith("إلغاء") ? "معكوسة" : "مسجلة")}</td>
              <td><Action type="button" kind="secondary" onClick={() => onNavigate?.(transactionDestination(entry.type))}>فتح المصدر</Action></td>
            </tr>)}
            {!visibleTransactions.length && <Empty>لا توجد معاملات محفوظة تطابق البحث والفلاتر المحددة.</Empty>}
          </DataTable>
          {generalVoucherKind && <div className="erp-modal-backdrop"><div className="erp-modal" role="dialog" aria-modal="true" aria-label={generalVoucherKind === "إيراد" ? "إضافة عملية قبض مالية" : "إضافة عملية صرف مالية"}>
            <form className="erp-form-grid" onSubmit={(event) => void saveGeneralVoucher(event)}>
              <h3>{generalVoucherKind === "إيراد" ? "عملية قبض مالية" : "عملية صرف مالية"}</h3>
              <Field label="التاريخ"><TextInput type="date" value={generalVoucherDate} onChange={(event) => setGeneralVoucherDate(event.target.value)} required /></Field>
              <Field label="الفرع"><SelectInput value={generalVoucherBranchId} onChange={(event)=>{setGeneralVoucherBranchId(event.target.value);setGeneralVoucherTreasuryId("");}}>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
              <Field label="الحساب من شجرة الحسابات"><SelectInput value={generalVoucherAccountCode} onChange={(event) => setGeneralVoucherAccountCode(event.target.value)} required><option value="">اختر الحساب</option>{leafAccounts.map((entry) => <option key={entry.code} value={entry.code}>{entry.code} · {entry.name}</option>)}</SelectInput></Field>
              <Field label="الخزينة / الحساب البنكي"><SelectInput value={generalVoucherTreasuryId} onChange={(event) => setGeneralVoucherTreasuryId(event.target.value)} required><option value="">اختر الخزينة أو البنك</option>{generalVoucherTreasuries.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.code}</option>)}</SelectInput></Field>
              <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={generalVoucherAmount} onChange={(event) => setGeneralVoucherAmount(event.target.value)} required /></Field>
              <Field label="البيان"><TextInput value={generalVoucherNote} onChange={(event) => setGeneralVoucherNote(event.target.value)} /></Field>
              <div className="erp-form-actions"><Action type="submit">حفظ وترحيل العملية</Action><Action type="button" kind="secondary" onClick={() => setGeneralVoucherKind(null)}>إلغاء</Action></div>
            </form>
          </div></div>}
          <div className="erp-form-actions">
            <Action type="button" kind="secondary" disabled={transactionPage <= 1} onClick={() => setTransactionPage((page) => Math.max(1, page - 1))}>السابق</Action>
            <span>صفحة {transactionPage} من {transactionPageCount} · إجمالي السجل {snapshot.transactions.length} حركة محفوظة</span>
            <Action type="button" kind="secondary" disabled={transactionPage >= transactionPageCount} onClick={() => setTransactionPage((page) => Math.min(transactionPageCount, page + 1))}>التالي</Action>
          </div>
        </>}
        {tab === "journal" && <>
          <div className="erp-finance-toolbar"><Field label="بحث في القيود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="رقم القيد أو البيان أو المصدر" /></Field><Action onClick={() => { setLines([emptyJournalLine(), emptyJournalLine()]); setDate(today()); setDescription(""); setApprovalRequired(false); setShowEntry(true); }}>＋ إضافة قيد يومية</Action></div>
          <div className="erp-form-grid">
            <Field label="من تاريخ"><TextInput type="date" value={journalFrom} onChange={(event) => setJournalFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={journalTo} onChange={(event) => setJournalTo(event.target.value)} /></Field>
            <Field label="الحالة"><SelectInput value={journalStatus} onChange={(event) => setJournalStatus(event.target.value)}><option value="all">كل الحالات</option><option value="تمت">مرحلة</option><option value="معلق">معلقة</option><option value="مرفوض">مرفوضة</option></SelectInput></Field>
          </div>
          {showEntry && <ErpModal title="إضافة قيد يومية" description="أدخل أطراف القيد بحيث يتساوى إجمالي المدين مع إجمالي الدائن." onClose={() => setShowEntry(false)} wide><form className="erp-finance-entry" onSubmit={saveEntry}>
            <div className="erp-form-grid"><Field label="التاريخ"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field><Field label="الفرع"><SelectInput value={journalBranchId} onChange={(e)=>setJournalBranchId(e.target.value)}><option value="">بدون تحديد فرع</option>{activeBranches.map((branch)=><option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field><Field label="البيان"><TextInput value={description} onChange={(e) => setDescription(e.target.value)} /></Field><label className="erp-finance-check"><input type="checkbox" checked={approvalRequired} onChange={(e) => setApprovalRequired(e.target.checked)} /> يتطلب اعتمادًا قبل الترحيل</label></div>
            <DataTable headers={enableCostCenters ? ["الحساب", "مراكز التكلفة / النسب", "البيان", "مدين", "دائن", ""] : ["الحساب", "البيان", "مدين", "دائن", ""]}>
              {lines.map((line, index) => <tr key={index}>
                <td><SelectInput value={line.account} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, account: e.target.value } : x))}><option value="">اختر حسابًا</option>{leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</SelectInput></td>
                {enableCostCenters && <td><div style={{display:"grid",gap:6,minWidth:190}}>{line.costCenterAllocations.map((allocation,allocationIndex)=><div key={allocationIndex} style={{display:"grid",gridTemplateColumns:"minmax(100px,1fr) 70px auto",gap:4}}><SelectInput value={allocation.costCenterId} onChange={(event)=>setLines(old=>old.map((row,rowIndex)=>rowIndex===index?{...row,costCenterAllocations:row.costCenterAllocations.map((item,itemIndex)=>itemIndex===allocationIndex?{...item,costCenterId:event.target.value}:item)}:row))}><option value="">اختر مركزًا</option>{snapshot.costCenters.filter((center)=>center.active).map((center)=><option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</SelectInput><TextInput type="number" min="0.01" max="100" step="0.01" value={allocation.percentage} onChange={(event)=>setLines(old=>old.map((row,rowIndex)=>rowIndex===index?{...row,costCenterAllocations:row.costCenterAllocations.map((item,itemIndex)=>itemIndex===allocationIndex?{...item,percentage:event.target.value}:item)}:row))}/><Action type="button" kind="danger" onClick={()=>setLines(old=>old.map((row,rowIndex)=>rowIndex===index?{...row,costCenterAllocations:row.costCenterAllocations.filter((_,itemIndex)=>itemIndex!==allocationIndex)}:row))}>×</Action></div>)}<Action type="button" kind="secondary" onClick={()=>setLines(old=>old.map((row,rowIndex)=>rowIndex===index?{...row,costCenterAllocations:[...row.costCenterAllocations,{costCenterId:"",percentage:"0"}]}:row))}>+ توزيع</Action>{line.costCenterAllocations.some((row)=>row.costCenterId)&&<small>المجموع: {line.costCenterAllocations.filter((row)=>row.costCenterId).reduce((sum,row)=>sum+(Number(row.percentage)||0),0).toFixed(2)}%</small>}</div></td>}
                <td><TextInput value={line.note} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, note: e.target.value } : x))} /></td>
                <td><TextInput type="number" min="0" step="0.01" value={line.debit} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, debit: e.target.value, credit: e.target.value ? "" : x.credit } : x))} /></td>
                <td><TextInput type="number" min="0" step="0.01" value={line.credit} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, credit: e.target.value, debit: e.target.value ? "" : x.debit } : x))} /></td>
                <td><Action type="button" kind="danger" onClick={() => setLines((old) => old.length > 2 ? old.filter((_, i) => i !== index) : old)}>×</Action></td>
              </tr>)}
            </DataTable>
            <div className="erp-finance-total"><span>المدين: {fmt(debitTotal)}</span><span>الدائن: {fmt(creditTotal)}</span><b>{Math.abs(debitTotal-creditTotal)<0.001 && debitTotal>0 ? "القيد متزن" : "القيد غير متزن"}</b></div>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setLines((old) => [...old, emptyJournalLine()])}>+ إضافة سطر</Action><Action type="button" kind="secondary" onClick={clearEntry}>إلغاء</Action><Action type="submit">حفظ وترحيل القيد</Action></div>
          </form></ErpModal>}
          <DataTable headers={["رقم القيد اليومي", "المصدر / البيان", "المرجع", "التاريخ", "المبلغ", "الحالة"]}>
            {journals.map((entry) => <tr key={entry.id}><td>{entry.no}</td><td>{entry.description || entry.source}</td><td>{journalReference(entry)}</td><td>{dateText(entry.date)}</td><td>{fmt(entry.total)}</td><td>{entry.status}</td></tr>)}
            {!journals.length && <Empty>لا توجد قيود يومية تطابق البحث والفترة والحالة المحددة.</Empty>}
          </DataTable>
        </>}
        {tab === "accounts" && <>
          <div className="erp-form-actions"><Action type="button" onClick={startAccountCreate}>＋ إضافة حساب</Action></div>
          {accountFormOpen && <ErpModal title={editingAccount ? "تعديل الحساب" : "إضافة حساب"} onClose={() => setAccountFormOpen(false)}>
          <form className="erp-form-grid" onSubmit={saveAccount}>
            <Field label="كود الحساب"><TextInput value={accountCode} onChange={(e) => setAccountCode(e.target.value)} required disabled={!!editingAccount} /></Field>
            <Field label="اسم الحساب"><TextInput value={accountName} onChange={(e) => setAccountName(e.target.value)} required /></Field>
            <Field label="الحساب الرئيسي"><SelectInput value={accountParent} onChange={(e) => setAccountParent(e.target.value)}><option value="">حساب رئيسي</option>{accounts.filter((a) => a.active && a.code !== editingAccount).map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</SelectInput></Field>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setAccountFormOpen(false)}>إلغاء</Action><Action type="submit">{editingAccount ? "حفظ التعديل" : "حفظ الحساب"}</Action></div>
          </form></ErpModal>}
          <DataTable headers={["الحساب", "الرصيد", "الحالة", "الإجراءات"]}>{treeRows("")}{!accounts.length && <Empty />}</DataTable>
          {statementCode && <ErpModal title={"كشف حساب · " + (accounts.find((a) => a.code === statementCode)?.name || statementCode)} description={"كود الحساب " + statementCode + " · الحركات المرحلة على الحساب"} onClose={() => setStatementCode("")} wide>
            <DataTable headers={["رقم القيد", "التاريخ", "البيان", "مدين", "دائن"]}>
              {(snapshot.journalEntries || []).filter((entry) => entry.status === "تمت").flatMap((entry) => entry.lines.filter((line) => line.account === statementCode).map((line, index) => <tr key={entry.id + statementCode + index}><td>{entry.no}</td><td>{dateText(entry.date)}</td><td>{line.note || entry.description}</td><td>{fmt(line.debit)}</td><td>{fmt(line.credit)}</td></tr>))}
            </DataTable>
          </ErpModal>}
        </>}
        {tab === "treasuries" && <>
          <div className="erp-finance-tabs">{[["cash", "الخزائن النقدية"], ["bank", "الحسابات البنكية"], ["wallet", "المحافظ الإلكترونية"], ["employee", "عهد الموظفين"], ["pos", "صناديق نقاط البيع"]].map(([key, label]) => <button type="button" key={key} className={treasuryTab === key ? "active" : ""} onClick={() => { const category = key as "cash" | "bank" | "wallet" | "employee" | "pos"; setTreasuryTab(category); setSelectedTreasuryLedgerId(""); setTreasuryCategory(category); setTreasuryType(category === "bank" ? "bank" : category === "wallet" ? "wallet" : "cash"); setTreasuryCode(category === "wallet" ? "1103" : category === "bank" ? "1102" : "1101"); setTreasuryReceive(true); setTreasuryIssue(true); }}>{label}</button>)}</div>
          <div className="erp-form-actions"><Action type="button" onClick={startTreasuryCreate}>＋ إضافة خزينة / بنك</Action></div>
          {treasuryFormOpen && <ErpModal title={editingTreasuryId ? "تعديل الخزينة / الحساب" : "إضافة خزينة / بنك"} description="حدد الحساب المحاسبي والفرع وأذونات الاستلام والصرف." onClose={clearTreasuryForm} wide>
          <form id="finance-treasury-form" className="erp-form-grid" onSubmit={saveTreasury}>
            <div className="erp-message" style={{gridColumn:"1 / -1"}}>أنت الآن تضيف إلى قسم: {treasuryTab === "pos" ? "صناديق نقاط البيع" : treasuryTab === "employee" ? "عهد الموظفين" : treasuryTab === "bank" ? "الحسابات البنكية" : treasuryTab === "wallet" ? "المحافظ الإلكترونية" : "الخزائن النقدية"}. اختر الحساب المحاسبي والفرع، ثم فعّل أذونات الاستلام والصرف حسب الاستخدام.</div>
            <Field label="اسم الخزنة / الصندوق / العهدة"><TextInput value={treasuryName} onChange={(e) => setTreasuryName(e.target.value)} required /></Field>
            <Field label="قسم الخزينة / الصندوق"><SelectInput value={treasuryCategory} onChange={(e) => { const category = e.target.value as "cash" | "bank" | "wallet" | "employee" | "pos"; setTreasuryTab(category); setTreasuryCategory(category); setTreasuryType(category === "bank" ? "bank" : category === "wallet" ? "wallet" : "cash"); setTreasuryCode(category === "wallet" ? "1103" : category === "bank" ? "1102" : "1101"); }}><option value="cash">خزينة نقدية</option><option value="bank">حساب بنكي</option><option value="wallet">محفظة إلكترونية</option><option value="employee">عهدة موظف</option><option value="pos">صندوق نقطة بيع</option></SelectInput></Field>
            <Field label="الحساب المحاسبي"><SelectInput value={treasuryCode} onChange={(e) => setTreasuryCode(e.target.value)}>{leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</SelectInput></Field>
            {treasuryType === "bank" ? <div className="erp-field" style={{gridColumn:"1 / -1",display:"grid",gap:8}}><b>الفروع المسموح لها باستخدام الحساب البنكي</b>{activeBranches.map((branch)=><label key={branch.id} className="erp-finance-check"><input type="checkbox" checked={treasuryBranches.includes(branch.id)} onChange={(event)=>setTreasuryBranches(old=>event.target.checked?Array.from(new Set([...old,branch.id])):old.filter(id=>id!==branch.id))}/>{branch.n}</label>)}</div> : <Field label="الفرع"><SelectInput value={treasuryBranch} onChange={(e) => setTreasuryBranch(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>}<label className="erp-finance-check"><input type="checkbox" checked={treasuryReceive} onChange={(e) => setTreasuryReceive(e.target.checked)} /> أذونات الاستلام</label><label className="erp-finance-check"><input type="checkbox" checked={treasuryIssue} onChange={(e) => setTreasuryIssue(e.target.checked)} /> أذونات الصرف</label>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={clearTreasuryForm}>إلغاء</Action><Action type="submit">حفظ الخزينة</Action></div>
          </form></ErpModal>}
          <DataTable headers={["الاسم", "القسم", "الحساب", "الفروع المتاحة", "الرصيد", "الصلاحيات", "إجراءات"]}>{(snapshot.treasuries || []).filter((t) => (t.category || (t.type === "bank" ? "bank" : t.type === "wallet" ? "wallet" : "cash")) === treasuryTab).map((t) => <tr key={t.id}><td>{t.name}</td><td>{t.category === "employee" ? "عهدة موظف" : t.category === "pos" ? "صندوق نقطة بيع" : t.type === "wallet" ? "محفظة إلكترونية" : t.type === "bank" ? "حساب بنكي" : "خزينة نقدية"}</td><td>{t.code}{snapshot.treasuries.some((other) => other.id !== t.id && other.code === t.code) && <small style={{display:"block",color:"#b42318"}}>تنبيه: كود الحساب مشترك؛ عدّل الخزينة إلى حساب مستقل لفصل الرصيد.</small>}</td><td>{(t.type === "bank" && t.branchIds?.length ? t.branchIds : [t.branchId]).map((id)=>snapshot.branches.find((b)=>b.id===id)?.n).filter(Boolean).join("، ") || "—"}</td><td>{fmt(accountBalance(t.code))}</td><td>{t.receive ? "استلام" : ""} {t.issue ? "صرف" : ""}</td><td><Action type="button" kind="secondary" onClick={() => editTreasury(t)}>تعديل / نقل للقسم الصحيح</Action> <Action type="button" kind="secondary" onClick={() => setSelectedTreasuryLedgerId(t.id)}>سجل الحركات</Action></td></tr>)}{!(snapshot.treasuries || []).some((t) => (t.category || (t.type === "bank" ? "bank" : t.type === "wallet" ? "wallet" : "cash")) === treasuryTab) && <Empty>{treasuryTab === "pos" ? "لا توجد صناديق نقاط بيع بعد. أضف صندوقًا هنا بحساب مستقل، ثم اربطه بجهاز من إعدادات نقاط البيع." : treasuryTab === "employee" ? "لا توجد عهد موظفين بعد. أضف عهدة باسم الموظف واربطها بحساب مستقل وحدد الفرع وأذونات الاستلام والصرف." : "لا توجد سجلات في هذا القسم."}</Empty>}</DataTable>
          {selectedTreasuryLedger && <Panel title={"سجل حركات · " + selectedTreasuryLedger.name} hint={"الحساب المحاسبي " + selectedTreasuryLedger.code + (snapshot.treasuries.some((other) => other.id !== selectedTreasuryLedger.id && other.code === selectedTreasuryLedger.code) ? " · تنبيه: الحساب مشترك ويجب تخصيص حساب مستقل" : " · الرصيد " + fmt(accountBalance(selectedTreasuryLedger.code)))}>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setSelectedTreasuryLedgerId("")}>إغلاق السجل</Action></div>
            <DataTable headers={["التاريخ", "نوع الحركة", "البيان", "قيمة الحركة", "الفرع"]}>
              {selectedTreasuryTransactions.map((entry) => <tr key={entry.id}><td>{dateText(entry.createdAt)}</td><td>{entry.type}</td><td>{entry.note || "—"}</td><td>{fmt(Number(entry.amount) || 0)}</td><td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || "—"}</td></tr>)}
              {!selectedTreasuryTransactions.length && <Empty>لا توجد حركات مسجلة لهذه الخزينة حتى الآن.</Empty>}
            </DataTable>
          </Panel>}
        </>}
        {tab === "requisitions" && <>
          <div className="erp-form-actions">
            {canCreateExpenseApprovalRequest && <Action type="button" kind="secondary" onClick={() => onNavigate?.("المصروفات والإيرادات")}>+ طلب اعتماد مصروف</Action>}
            {canCreateJournalApprovalRequest && <Action type="button" onClick={() => { setTab("journal"); setShowEntry(true); setApprovalRequired(true); }}>+ قيد جديد للاعتماد</Action>}
          </div>
          <div className="erp-finance-tabs">{(["معلق","معتمد","مرفوض","الكل"] as const).map((status)=><button type="button" key={status} className={approvalStatusFilter===status?"active":""} onClick={()=>setApprovalStatusFilter(status)}>{status==="معلق"?"بانتظار القرار":status==="معتمد"?"المعتمدة":status==="مرفوض"?"المرفوضة":"كل الطلبات"}</button>)}</div>
          <SummaryCards items={[["طلبات معلقة",(snapshot.approvals||[]).filter(x=>x.status==="معلق").length+(snapshot.journalEntries||[]).filter(x=>x.status==="معلق").length],["طلبات معتمدة",(snapshot.approvals||[]).filter(x=>x.status==="معتمد").length+(snapshot.journalEntries||[]).filter(x=>x.status==="تمت").length],["طلبات مرفوضة",(snapshot.approvals||[]).filter(x=>x.status==="مرفوض").length+(snapshot.journalEntries||[]).filter(x=>x.status==="مرفوض").length]]} />
          {!canViewJournalApprovals && !canViewExpenseApprovals
            ? <Empty>لا تملك صلاحية عرض الأذونات المالية. يلزم عرض المحاسبة أو عرض الموافقات حسب نوع الطلب.</Empty>
            : <>
              {canViewExpenseApprovals && <Panel title="طلبات اعتماد المصروفات" hint="راجع الفرع والخزينة والحساب وطريقة الدفع والضريبة ومراكز التكلفة والمرفقات قبل اعتماد المصروف؛ لا يُرحّل ولا يُخصم إلا بعد الموافقة.">
                <DataTable headers={["رقم الطلب", "البند والتفاصيل", "الفرع / الخزينة", "حساب المصروف", "الإجمالي", "تاريخ المصروف", "تاريخ الطلب", "الإجراء"]}>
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
                        <small>{requestedExpense.payer ? "الدافع: " + requestedExpense.payer + " · " : ""}{requestedExpense.paymentMethod ? "طريقة الدفع: " + requestedExpense.paymentMethod + " · " : ""}{entry.note || "—"}</small><small>الحالة: {entry.status}</small><small>مقدم الطلب: {entry.requestedBy || "—"}</small><small>{entry.decidedBy ? "القرار بواسطة: " + entry.decidedBy : ""}{entry.decidedAt ? " · " + dateText(entry.decidedAt) : ""}{entry.decisionNote ? " · " + entry.decisionNote : ""}</small>
                        {costCenterDetails && <small>مراكز التكلفة: {costCenterDetails}</small>}
                        {attachments.length > 0 && <small>المرفقات: {attachments.map((attachment, index) =>
                          <a key={attachment.name + "-" + index} href={attachment.dataUrl} download={attachment.name} target="_blank" rel="noopener noreferrer">{attachment.name}</a>
                        )}</small>}
                      </td>
                      <td>{branchName}<small>{treasuryName}</small></td>
                      <td>{requestedExpense.accountCode ? requestedExpense.accountCode + " · " + (snapshot.financeAccounts.find((account) => account.code === requestedExpense.accountCode)?.name || "حساب المصروف") : "—"}</td>
                      <td>{fmt(Number(requestedExpense.amount ?? entry.amount))}<small>الضريبة: {fmt(taxAmount)} ({taxRate}%)</small><b>الإجمالي: {fmt(amountWithTax)}</b></td>
                      <td>{dateText(requestedExpense.date || entry.requestedAt)}</td>
                      <td>{dateText(entry.requestedAt)}</td>
                      <td>{entry.status === "معلق" ? (canDecideExpenseApprovals
                        ? <><Action onClick={() => run("approval.decide", { approvalId: entry.id, status: "معتمد", decidedBy: username || authSession?.user.username || "" })}>اعتماد</Action> <Action kind="danger" onClick={() => { const note = askRejectionReason(); if (note !== null) void run("approval.decide", { approvalId: entry.id, status: "مرفوض", decidedBy: username || authSession?.user.username || "", note }); }}>رفض</Action></>
                        : "عرض فقط") : "—"}
                      </td>
                    </tr>;
                  })}
                  {!(snapshot.approvals || []).some((entry) => approvalStatusMatches(entry.status)) && <Empty>{approvalStatusFilter === "معلق" ? "لا توجد مصروفات معلقة حاليًا. أنشئ طلبًا من شاشة المصروفات والإيرادات ليظهر هنا." : "لا توجد طلبات مصروفات في هذه الحالة."}</Empty>}
                </DataTable>
              </Panel>}
              {canViewJournalApprovals && <Panel title="طلبات اعتماد القيود المحاسبية">
                <DataTable headers={["رقم القيد", "البيان", "الفرع", "المبلغ", "التاريخ", "الإجراء"]}>
                  {(snapshot.journalEntries || []).filter((entry) => approvalStatusMatches(entry.status)).map((entry) => <tr key={entry.id}>
                    <td>{entry.no}</td>
                    <td>{entry.description || entry.source}<small>مقدم الطلب: {entry.requestedBy || "—"}</small><small>{entry.decidedBy ? "القرار بواسطة: " + entry.decidedBy : ""}{entry.decidedAt ? " · " + dateText(entry.decidedAt) : ""}{entry.decisionNote ? " · " + entry.decisionNote : ""}</small></td>
                    <td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || entry.branchId || "—"}</td>
                    <td>{fmt(entry.total)}</td>
                    <td>{dateText(entry.date)}</td>
                    <td>{entry.status === "معلق" ? (canDecideJournalApprovals
                      ? <><Action onClick={() => run("finance.entry.status", { entryId: entry.id, status: "تمت", decidedBy: username || authSession?.user.username || "" })}>اعتماد</Action> <Action kind="danger" onClick={() => { const note = askRejectionReason(); if (note !== null) void run("finance.entry.status", { entryId: entry.id, status: "مرفوض", decidedBy: username || authSession?.user.username || "", note }); }}>رفض</Action></>
                      : "عرض فقط") : "—"}
                    </td>
                  </tr>)}
                  {!(snapshot.journalEntries || []).some((entry) => approvalStatusMatches(entry.status)) && <Empty>{approvalStatusFilter === "معلق" ? "لا توجد قيود يومية معلقة. لإنشاء طلب، أضف قيدًا من تبويب قيود اليومية وفعّل «يتطلب اعتمادًا قبل الترحيل»." : "لا توجد قيود في هذه الحالة."}</Empty>}
                </DataTable>
              </Panel>}
            </>}
        </>}
        {tab === "centers" && <>
          {!enableCostCenters ? <div className="erp-message">مراكز التكلفة غير مفعّلة. فعّلها من الإعدادات ← المحاسبة ثم احفظ الإعدادات قبل إنشاء المراكز أو استخدامها.</div> : <>
            <div className="erp-form-actions"><Action type="button" onClick={startCenterCreate}>＋ إضافة مركز تكلفة</Action></div>
            {centerFormOpen && <ErpModal title={editingCenterId ? "تعديل مركز التكلفة" : centerParentId ? "إضافة مركز فرعي" : "إضافة مركز رئيسي"} onClose={() => setCenterFormOpen(false)}>
            <form className="erp-form-grid" onSubmit={saveCenter}>
              <Field label="نوع المركز"><SelectInput value={centerParentId ? "child" : "main"} onChange={(event) => setCenterParentId(event.target.value === "child" ? centerParentId || snapshot.costCenters.find((center) => center.active && !center.parentId)?.id || "" : "")}><option value="main">رئيسي</option><option value="child">فرعي</option></SelectInput></Field>
              <Field label="المركز الرئيسي"><SelectInput value={centerParentId} onChange={(event) => setCenterParentId(event.target.value)}><option value="">بدون · مركز رئيسي</option>{(snapshot.costCenters || []).filter((center) => center.active && center.id !== editingCenterId).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</SelectInput></Field>
              <Field label="كود المركز (اختياري)"><TextInput value={centerCode} onChange={(event) => setCenterCode(event.target.value)} placeholder="يُنشأ تلقائيًا عند تركه فارغًا" /></Field>
              <Field label="اسم مركز التكلفة"><TextInput value={centerName} onChange={(event) => setCenterName(event.target.value)} required /></Field>
              <Field label="الحالة"><SelectInput value={centerActive ? "active" : "inactive"} onChange={(event) => setCenterActive(event.target.value === "active")}><option value="active">نشط</option><option value="inactive">موقوف</option></SelectInput></Field>
              <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setCenterFormOpen(false)}>إلغاء</Action><Action type="submit">{editingCenterId ? "حفظ التعديل" : centerParentId ? "حفظ المركز الفرعي" : "حفظ المركز الرئيسي"}</Action></div>
            </form></ErpModal>}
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
    ItemsScreen, PartiesScreen, SupplierAddScreen, CustomerAddScreen, CustomersScreen, CustomerPaymentScreen, InvoiceScreen, PurchaseOrderScreen, QuotesScreen, VoucherScreen, InventoryScreen, FinanceAccountingScreen, StockScreen, SalesReportsScreen, ExtendedReportsScreen,
    TransferScreen, AccountScreen, ExpensesScreen, ChecksScreen, BankMatchScreen,
    MoneyTransferScreen, BranchesScreen, CrudPeopleScreen, ReportsScreen, PosScreen,
    QueryScreen, StockReports, AccountReports, FinalAccounts, BankReports,
    CommissionScreen, CashLedger, OpeningBalances, ShiftScreen, BarcodeScreen
  });
  screenRenderersRef.current = {
    ItemsScreen, PartiesScreen, SupplierAddScreen, CustomerAddScreen, CustomersScreen, CustomerPaymentScreen, InvoiceScreen, PurchaseOrderScreen, QuotesScreen, VoucherScreen, InventoryScreen, FinanceAccountingScreen, StockScreen, SalesReportsScreen, ExtendedReportsScreen,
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
    CustomersScreen: (props?: { initialMode?: "list" | "add" }) => ReactNode;
    CustomerPaymentScreen: () => ReactNode;
    InvoiceScreen: (props: { name: string; initialEditorOpen?: boolean; accessToken?: string }) => ReactNode;
    PurchaseOrderScreen: () => ReactNode;
    QuotesScreen: () => ReactNode;
    VoucherScreen: () => ReactNode;
    StockScreen: (props: { mode: "opening" | "set" | "waste" | "count" }) => ReactNode;
    TransferScreen: () => ReactNode;
    AccountScreen: (props: { account: number; name: string }) => ReactNode;
    ExpensesScreen: (props?: { supplierOnly?: boolean }) => ReactNode;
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
      CustomersScreen: (props) => renderers.current.CustomersScreen(props || {}),
      CustomerPaymentScreen: () => renderers.current.CustomerPaymentScreen(),
      InvoiceScreen: (props) => renderers.current.InvoiceScreen(props),
      PurchaseOrderScreen: () => renderers.current.PurchaseOrderScreen(),
      QuotesScreen: () => renderers.current.QuotesScreen(),
      VoucherScreen: () => renderers.current.VoucherScreen(),
      StockScreen: (props) => renderers.current.StockScreen(props),
      TransferScreen: () => renderers.current.TransferScreen(),
      AccountScreen: (props) => renderers.current.AccountScreen(props),
      ExpensesScreen: (props) => renderers.current.ExpensesScreen(props),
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
    const contentPage=page==="الخزينة والمالية"?"المالية والمحاسبة":page;
    if (page === "نظام الكاشير" || page === "نقاط البيع" || page === "الكاشير") return <Stable.PosScreen />;
    if (page === "المخزون") return <Stable.InventoryScreen />;
    if (contentPage === "المالية والمحاسبة") return <Stable.FinanceAccountingScreen />;
    if (page === "عروض الأسعار") return <Stable.QuotesScreen />;
    if (page === "إضافة طلب شراء") return <Stable.PurchaseOrderScreen />;
    if (page === "إضافة فاتورة") return <Stable.InvoiceScreen key="المبيعات" name="المبيعات" accessToken={authSession?.localUser ? (authSession.remoteStaff ? authSession.token : authSession.deviceOwner ? authSession.deviceToken || "" : "") : authSession?.token || authSession?.deviceToken || ""} />;
    if (page === "المبيعات" || page === "المشتريات" || page === "مرتجع مبيعات" || page === "مرتجع مشتريات") return <Stable.InvoiceScreen name={contentPage} accessToken={authSession?.localUser ? (authSession.remoteStaff ? authSession.token : authSession.deviceOwner ? authSession.deviceToken || "" : "") : authSession?.token || authSession?.deviceToken || ""} />;
    if (contentPage === "السداد") return <Stable.VoucherScreen />;
    if (contentPage === "مدفوعات الموردين") return <Stable.ExpensesScreen supplierOnly />;
    if (contentPage === "إضافة عملية دفع عميل") return <Stable.CustomerPaymentScreen />;
    if (page === "المنتجات") return <Stable.ItemsScreen />;
    if (page === "الموردون") return <Stable.SupplierAddScreen />;
    if (page === "إضافة مورد") return <Stable.SupplierAddScreen />;
    if (page === "العملاء") return <Stable.CustomersScreen key={page} />;
    if (page === "إضافة عميل") return <Stable.CustomersScreen key={page} initialMode="add" />;
    if (page === "تحويلات بين الفروع") return <Stable.TransferScreen />;
    if (page === "مخزون أول المدة") return <Stable.StockScreen mode="opening" />;
    if (page === "تسوية سريعة") return <Stable.StockScreen mode="set" />;
    if (page === "التوالف والهالك") return <Stable.StockScreen mode="waste" />;
    if (page === "الجرد") return <Stable.StockScreen mode="count" />;
    if (page === "ملصقات الباركود") return <Stable.BarcodeScreen />;
    if (contentPage === "الخزينة") return <Stable.AccountScreen account={0} name="الخزينة" />;
    if (contentPage === "البنوك") return <Stable.AccountScreen account={1} name="البنك" />;
    if (contentPage === "المحافظ") return <Stable.AccountScreen account={2} name="المحفظة" />;
    if (contentPage === "المصروفات والإيرادات") return <Stable.ExpensesScreen />;
    if (contentPage === "الحسابات" || contentPage === "تقارير الحسابات") return <Stable.AccountReports />;
    if (contentPage === "كشف حساب تفصيلي") return <Stable.CashLedger />;
    if (contentPage === "الرصيد الافتتاحي") return <Stable.OpeningBalances />;
    if (contentPage === "الشيكات") return <Stable.ChecksScreen />;
    if (contentPage === "تقارير البنوك") return <Stable.BankReports />;
    if (contentPage === "المطابقة البنكية") return <Stable.BankMatchScreen />;
    if (contentPage === "التحويلات المالية") return <Stable.MoneyTransferScreen />;
    if (contentPage === "الشركاء") return <PartnerManagementScreen snapshot={snapshot} selectedBranchId={selectedBranchId} username={username} onCommit={onCommit} />;
    if (page === "مركز التقارير") return <Stable.ReportsScreen />;
    if (page === "مركز التنبيهات") return <OperationsCenterScreen mode="alerts" snapshot={snapshot} selectedBranchId={selectedBranchId} />;
    if (page === "سجل العمليات") return <OperationsCenterScreen mode="audit" snapshot={snapshot} selectedBranchId={selectedBranchId} onLoadAudit={onLoadAudit} />;
    if (page === "تقارير المبيعات") return <Stable.SalesReportsScreen />;
    if (HRMS_NAVIGATION_PAGE_TABS[page] || page === "نظام إدارة الموارد البشرية (HRMS)") return <HrmsScreen key={page} initialTab={getHRMSTabForNavigationPage(page === "نظام إدارة الموارد البشرية (HRMS)" ? "لوحة HRMS" : page)} snapshot={snapshot} onCommit={onCommit} userRole={userRole || ""} username={username || ""} authSession={authSession} />;
    if (page === "إدارة العملاء والصفقات" || page === "المشاريع والمهام") return <ManagementWorkspaces page={page} snapshot={snapshot} onCommit={onCommit} username={username || ""} />;
    if (page === "الموافقات") return <ApprovalsScreen snapshot={snapshot} onCommit={onCommit} username={username || ""} />;
    if (page === "المنيو الإلكتروني") return <DigitalCommerceScreen snapshot={snapshot} authSession={authSession} />;
    if (page === "إدارة نشاط الملابس" || page === "نظام إدارة الملابس") return <CommerceOperationsScreen snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} viewMode="management" sourceSystem="clothing-commerce" businessLabel="محل الملابس" />;
    if (page === "نظام الكاشير") return <Stable.PosScreen />;
    if (BUSINESS_SYSTEM_PAGES.includes(page)) return <BusinessSystemsScreen page={page} snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} allowedSystemKeys={allowedSystemKeys} textOverrides={textOverrides} userRole={userRole || ""} username={username || ""} />;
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
    if (page === "الإعدادات") return <SystemSettingsScreen snapshot={snapshot} onCommit={onCommit} authSession={authSession} allowedPages={allowedPages} />;
    if (page === "البائعين") return <Stable.CrudPeopleScreen mode="sellers" />;
    if (page === "العمولات") return <CommissionManagementScreen snapshot={snapshot} onCommit={onCommit} selectedBranchId={selectedBranchId} username={username} />;
    if (contentPage === "الورديات") return <Stable.ShiftScreen />;
    return <Panel title={contentPage}><p className="erp-muted">هذه الشاشة غير مفعّلة بعد.</p></Panel>;
  }

  return <PageTextOverridesContext.Provider value={textOverrides}><div className="erp-workspace">
    {page!=="الخزينة والمالية"&&<div className="erp-page-title">
      <div><span>REE ERP</span><h1>{pageLabel || fallbackPageLabel}</h1></div>
      <small>بيانات محدثة من قاعدة المتجر · {new Date().toLocaleDateString("ar-EG")}</small>
    </div>}
    {PageContent()}
    {messageBox()}
  </div></PageTextOverridesContext.Provider>;
}
