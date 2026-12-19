"use client";

import SystemAdminScreen from "@/components/system-admin-screen";
import { getUserFacingError } from "@/lib/user-facing-error";
import { printDocument, saveDocumentPdf } from "@/lib/desktop-print";
import DigitalCommerceScreen from "@/components/digital-commerce-screen";
import ClothingCommerceScreen from "@/components/clothing-commerce-screen";
import ManagementWorkspaces from "@/components/management-workspaces-screen";
import ApprovalsScreen from "@/components/approvals-screen";
import SystemSettingsScreen from "@/components/system-settings-screen";
import HrmsScreen from "@/components/hrms-screen";
import BusinessSystemsScreen from "@/components/business-systems-screen";
import LocalUsersScreen from "@/components/local-users-screen";
import DataImportScreen from "@/components/data-import-screen";
import LocalBackupScreen from "@/components/local-backup-screen";
import NotesScreen from "@/components/notes-screen";
import InvoiceManagementScreen from "@/components/invoice-management-screen";
import type { AuthSession } from "@/lib/local-db";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type ButtonHTMLAttributes, Fragment, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import {
  formatMoney, getAvailableReturnQuantity, getItemStock,
  type ShopSnapshot, type ShopItem, type Branch, type InvoiceLine, type InvoiceDoc, type SalesQuote, type PurchaseOrder, type PartyAttachment
} from "@/lib/shop-data";

type Props = {
  page: string;
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
  userRole?: string;
  username?: string;
  authSession?: AuthSession;
  onAuthSessionUpdate?: (session: AuthSession) => void;
  onNavigate?: (page: string) => void;
  allowedSystemKeys?: string[];
  allowedPages?: string[];
  textOverrides?: Record<string, string>;
};

const PageTextOverridesContext = createContext<Record<string, string>>({});
const usePageText = (value: string) => useContext(PageTextOverridesContext)[value] || value;

const ACCOUNTS = ["الخزينة", "البنك", "المحفظة"];
const BUSINESS_SYSTEM_PAGES = ["نظام الكاشير", "نظام إدارة العيادات", "نظام إدارة المدرسين", "نظام إدارة السوبر ماركت", "نظام إدارة المزارع", "نظام إدارة المصانع", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة", "نظام إدارة المطاعم"];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};
function configuredInvoiceCode(snapshot: ShopSnapshot, kind: "sale" | "purchase" | "return", date: string, existingCount: number) {
  const preferences = snapshot.systemSettings.preferences || {};
  const raw = preferences.coding;
  const coding = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const prefix = String(coding.prefix || "INV").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 16) || "INV";
  const length = Math.min(12, Math.max(1, Math.trunc(Number(coding.length) || 6)));
  const configuredSequence = Math.max(1, Math.trunc(Number(coding.sequence) || 1));
  const year = /^\d{4}-/.test(date) ? date.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
  const kindSuffix = kind === "return" ? "-RET" : kind === "purchase" ? "-PUR" : "";
  const codePrefix = prefix + kindSuffix + "-" + year + "-";
  const documentName = kind === "return" ? "مرتجع مبيعات" : kind === "purchase" ? "المشتريات" : "المبيعات";
  // Invoice codes are globally unique across all document types. Include every
  // issued document and every saved draft when choosing the next sequence.
  const usedCodes = [
    ...snapshot.docs.map((doc) => doc.code),
    ...(snapshot.invoiceDrafts || []).map((draft) => draft.code)
  ];
  const usedSequences = usedCodes
    .filter((code) => String(code || "").startsWith(codePrefix))
    .map((code) => Number(String(code).slice(codePrefix.length)))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  const sequence = Math.max(configuredSequence, existingCount + 1, ...usedSequences.map((value) => value + 1));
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
  ]}
];

const CODE39: Record<string, string> = {
  "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000",
  "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101",
  "8": "100100100", "9": "001100100", "*": "010010100"
};
function BarcodePattern({ value }: { value: string }) {
  const sequence = "*" + value.replace(/[^0-9]/g, "") + "*";
  const bars: Array<{ x: number; width: number }> = [];
  let cursor = 10;
  for (const char of sequence) {
    const pattern = CODE39[char] || CODE39["0"];
    [...pattern].forEach((wide, index) => {
      const width = wide === "1" ? 3 : 1;
      if (index % 2 === 0) bars.push({ x: cursor, width });
      cursor += width;
    });
    cursor += 1;
  }
  const totalWidth = cursor + 10;
  return <div className="erp-barcode-lines" role="img" aria-label={"باركود Code 39 " + value}>
    <svg width="100%" height="34" viewBox={"0 0 " + totalWidth + " 40"} preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="0" y="0" width={totalWidth} height="40" fill="#fff" />
      {bars.map((bar, index) => <rect key={index} x={bar.x} y="0" width={bar.width} height="40" fill="#101010" />)}
    </svg>
  </div>;
}

export default function ErpWorkspace({ page, snapshot, onCommit, userRole, username, authSession, onAuthSessionUpdate, onNavigate, allowedSystemKeys, allowedPages, textOverrides = {} }: Props) {
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const activeItems = snapshot.items.filter((item) => !item.off);
  const activeParties = snapshot.parties.filter((party) => !party.off);
  const activeSellers = snapshot.sellers.filter((seller) => !seller.off);
  const preferences = snapshot.systemSettings.preferences || {};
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

  const customPartyFields = Array.isArray(preferences.customFields)
    ? preferences.customFields as Array<{ id: string; name: string; entity: string; type: string; required: boolean }>
    : [];  const run = async (type: string, payload: Record<string, unknown>): Promise<boolean> => {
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
    const [search, setSearch] = useState("");
    const deferredSearch = useDeferredValue(search);
    const [newCategoryName, setNewCategoryName] = useState("");
    const [showCategoryCreator, setShowCategoryCreator] = useState(false);
    const categories = useMemo(() => categoriesFor(snapshot), [snapshot.categories, snapshot.items]);
    const blank = (): Omit<ShopItem, "id"> => ({
      code: "", n: "", bar: "", cat: "", unit: "قطعة", cost: 0, price: 0, min: 0, minimumSalePrice: 0, kind: "stock", components: [],
      stock: Object.fromEntries(snapshot.branches.map((branch) => [branch.id, 0])),
      variants: []
    });
    const [form, setForm] = useState<ShopItem | Omit<ShopItem, "id">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const itemSearchIndex = useMemo(() => snapshot.items.map((item) => ({
      item,
      searchText: (item.code + item.n + item.bar + item.cat + (item.variants || []).map((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model, variant.season].join(" ")).join(" ")).toLowerCase()
    })), [snapshot.items]);
    const searchTerm = deferredSearch.trim().toLowerCase();
    const visible = useMemo(() => searchTerm
      ? itemSearchIndex.filter((entry) => entry.searchText.includes(searchTerm)).map((entry) => entry.item)
      : snapshot.items,
      [itemSearchIndex, searchTerm, snapshot.items]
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
      if (await run("category.save", { name })) {
        set("cat", name);
        setNewCategoryName("");
        setShowCategoryCreator(false);
      }
    };
    const variants = form.variants || [];
    const components = form.components || [];
    const componentCandidates = useMemo(() => snapshot.items.filter((item) => !item.off && item.id !== editing && item.kind !== "service" && item.kind !== "composite"), [snapshot.items, editing]);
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
        stock: form.stock || {}
      };
      if (!(await run("item.save", { item }))) return;
      setForm(blank());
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
          <Field label="كود المنتج"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required /></Field>
          <Field label="اسم المنتج"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="الباركود (أرقام)"><TextInput value={form.bar} onChange={(e) => set("bar", e.target.value)} inputMode="numeric" required={form.kind !== "service"} /></Field>
          <Field label="نوع المنتج"><SelectInput value={form.kind || "stock"} onChange={(e) => set("kind", e.target.value)}><option value="stock">منتج مخزني</option><option value="service">خدمة غير مخزنية</option><option value="composite">منتج مجمع</option></SelectInput></Field>
          <Field label="القسم">
            <div className="item-category-controls">
              <SelectInput value={form.cat} onChange={(e) => set("cat", e.target.value)}>
                <option value="">بدون قسم</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </SelectInput>
              <Action kind="secondary" type="button" onClick={() => setShowCategoryCreator((value) => !value)}>＋ إضافة قسم</Action>
            </div>
          </Field>
          {showCategoryCreator && <div className="item-category-create">
            <Field label="اسم القسم الجديد"><TextInput value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="مثال: الجبن" /></Field>
            <Action type="button" onClick={() => void addCategory()}>حفظ القسم</Action>
            <Action kind="secondary" type="button" onClick={() => { setShowCategoryCreator(false); setNewCategoryName(""); }}>إلغاء</Action>
          </div>}
          <Field label="الوحدة"><TextInput value={form.unit} onChange={(e) => set("unit", e.target.value)} /></Field>
          <Field label="سعر الشراء"><TextInput type="number" min="0" step="0.01" value={form.cost} onChange={(e) => set("cost", Number(e.target.value))} /></Field>
          <Field label="سعر البيع"><TextInput type="number" min="0" step="0.01" value={form.price} onChange={(e) => set("price", Number(e.target.value))} /></Field>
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
              <Field label="باركود المتغير"><TextInput value={variant.bar} onChange={(event) => updateVariant(index, "bar", event.target.value)} inputMode="numeric" required /></Field>
              <Field label="سعر الشراء"><TextInput type="number" min="0" step="0.01" value={variant.cost} onChange={(event) => updateVariant(index, "cost", Number(event.target.value))} /></Field>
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
        <div className="erp-toolbar"><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اكتب كلمة البحث..." /></Field></div>
        <DataTable headers={["الكود", "المنتج", "النوع", "القسم", "المتغيرات", "سعر الشراء", "سعر البيع", "المخزون", "الإجراءات"]}>
          {visible.map((item) => <tr key={item.id}>
            <td>{item.code}</td><td>{item.n}</td><td>{item.kind === "service" ? "خدمة" : item.kind === "composite" ? "منتج مجمع" : "مخزني"}</td><td>{item.cat || "—"}</td>
            <td>{item.kind === "composite" ? (item.components?.length || 0) + " مكوّن" : item.variants?.length ? item.variants.length + " متغير" : "—"}</td>
            <td>{formatMoney(item.cost)}</td><td>{formatMoney(item.price)}</td><td>{getItemStock(item)}</td>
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
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [kind, setKind] = useState("1");
    const [opening, setOpening] = useState("0");
    const [creditLimit, setCreditLimit] = useState("");
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const [responsibleUserId, setResponsibleUserId] = useState("");
    const partyFields = customPartyFields.filter((field) => field.entity === (kind === "1" ? "العملاء" : "الموردون"));
    const visible = snapshot.parties.filter((party) => (party.n + party.phone).toLowerCase().includes(search.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!name.trim()) return feedback("اكتب اسم الحساب.");
      const party = { id: editing, n: name.trim(), phone, c: Number(kind), branchId: snapshot.parties.find((entry) => entry.id === editing)?.branchId || activeBranches[0]?.id || "", customData: customValues, ...(kind === "1" && creditLimit.trim() ? { creditLimit: Number(creditLimit) } : { creditLimit: undefined }), ...(enableResponsibleEmployee && responsibleUserId ? { responsibleUserId } : {}), ...(!editing || allowEditCustomerAccount ? { bal: Number(opening) || 0 } : {}) };
      if (!(await run("party.save", { party }))) return;
      setEditing(null); setName(""); setPhone(""); setOpening("0"); setCreditLimit(""); setCustomValues({}); setResponsibleUserId("");
    };
    return <>
      <SummaryCards items={[["عدد العملاء", activeParties.filter((p) => p.c === 1).length], ["عدد الموردين", activeParties.filter((p) => p.c === 0).length], ["مستحقات العملاء", formatMoney(customerDue)], ["مستحقات الموردين", formatMoney(supplierDue)]]} />
      <Panel title="إضافة / تعديل عميل أو مورد">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الاسم"><TextInput value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="النوع"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)} disabled={Boolean(editing)}><option value="1">عميل</option><option value="0">مورد</option></SelectInput></Field>
          <Field label="رصيد افتتاحي"><TextInput type="number" value={opening} onChange={(e) => setOpening(e.target.value)} disabled={Boolean(editing) && !allowEditCustomerAccount} /></Field>
          {kind === "1" && <Field label="حد ائتمان العميل (اتركه فارغًا بلا حد)"><TextInput type="number" min="0" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} placeholder="بدون حد ائتماني" /></Field>}
          {enableResponsibleEmployee && <Field label="الموظف المسؤول"><SelectInput value={responsibleUserId} onChange={(e) => setResponsibleUserId(e.target.value)}><option value="">بدون موظف مسؤول</option>{snapshot.users.filter((user) => !user.off).map((user) => <option key={user.id} value={user.id}>{user.n}</option>)}</SelectInput></Field>}
          {partyFields.map((field) => <Field key={field.id} label={field.name}><TextInput type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(e) => setCustomValues((old) => ({ ...old, [field.id]: e.target.value }))} required={field.required} /></Field>)}
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ الحساب"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setName(""); setPhone(""); setOpening("0"); setCreditLimit(""); setCustomValues({}); setResponsibleUserId(""); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title="العملاء والموردون" hint={visible.length + " حساب"}>
        <Field label="بحث"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم أو هاتف" /></Field>
        <DataTable headers={["الاسم", "النوع", "الهاتف", "الرصيد", "حد الائتمان", "الحالة", "إجراءات"]}>
          {visible.map((party) => <tr key={party.id}>
            <td>{party.n}</td><td>{party.c ? "عميل" : "مورد"}</td><td>{party.phone || "—"}</td><td>{formatMoney(party.bal)}</td><td>{party.c === 1 && party.creditLimit !== undefined ? formatMoney(party.creditLimit) : "—"}</td>
            <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
            <td className="erp-actions">
              <Action kind="secondary" onClick={() => { setEditing(party.id); setName(party.n); setPhone(party.phone); setKind(String(party.c)); setCustomValues(party.customData || {}); setOpening(String(party.bal || 0)); setCreditLimit(party.creditLimit === undefined ? "" : String(party.creditLimit)); setResponsibleUserId(party.responsibleUserId || ""); }}>تعديل</Action>
              <Action kind={party.off ? "secondary" : "danger"} onClick={() => run("party.toggle", { partyId: party.id, off: !party.off })}>{party.off ? "تفعيل" : "إيقاف"}</Action>
            </td>
          </tr>)}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
    </>;
  }

  function SupplierAddScreen() {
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
    const customFields = customPartyFields.filter((field) => field.entity === "الموردون");
    const [saving, setSaving] = useState(false);
    const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const reset = () => {
      setDraft(blank()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setFiles([]); setContacts([]); setCustomValues({});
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
          c: 0, bal: Number(draft.opening) || 0, branchId: activeBranches[0]?.id || "", code: draft.code.trim(),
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
    return <Panel title="إضافة مورد" hint="إدخال بيانات المورد وحفظها محليًا">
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
            <Field label="ملاحظات"><textarea className="supplier-textarea" value={draft.notes} onChange={(event) => set("notes", event.target.value)} /></Field>
            {customFields.map((field) => <Field key={field.id} label={field.name}><TextInput type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(event) => setCustomValues((old) => ({ ...old, [field.id]: event.target.value }))} required={field.required} /></Field>)}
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
    </Panel>;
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
    const customFields = customPartyFields.filter((field) => field.entity === "العملاء");
    const [customerSearch, setCustomerSearch] = useState("");
    const [customerStatus, setCustomerStatus] = useState("all");
    const [customerPage, setCustomerPage] = useState(1);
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
      if (!window.confirm("حذف العميل نهائيًا: " + party.n + "؟ لا يمكن التراجع عن هذا الإجراء.")) return;
      await run("party.delete", { partyId: party.id });
    };
    const [saving, setSaving] = useState(false);
    const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const reset = () => {
      setDraft(blank()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setFiles([]); setContacts([]); setCustomValues({});
    };
    const readFile = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!draft.name.trim()) return feedback("اسم العميل مطلوب.", "error");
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
    <Panel title="إضافة عميل" hint="إدخال بيانات العميل وحفظها محليًا">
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
            {customFields.map((field) => <Field key={field.id} label={field.name}><TextInput type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(event) => setCustomValues((old) => ({ ...old, [field.id]: event.target.value }))} required={field.required} /></Field>)}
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
    </Panel>
    <Panel title="قائمة العملاء" hint={filteredCustomers.length.toLocaleString("ar-EG") + " عميل"}>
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
          <td>{formatMoney(party.bal)}</td>
          <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
          <td className="erp-actions">
            <Action kind="danger" onClick={() => void removeCustomer(party)}>حذف نهائي</Action>
          </td>
        </tr>)}
        {!visibleCustomers.length && <Empty />}
      </DataTable>
      <div className="erp-form-actions">
        <span className="erp-muted">عرض {visibleCustomers.length.toLocaleString("ar-EG")} من {filteredCustomers.length.toLocaleString("ar-EG")} عميل — 7 عملاء كحد أقصى في الصفحة.</span>
        <Action kind="secondary" type="button" disabled={customerPage <= 1} onClick={() => setCustomerPage((page) => Math.max(1, page - 1))}>السابق</Action>
        <span className="erp-muted">صفحة {customerPage.toLocaleString("ar-EG")} من {customerPageCount.toLocaleString("ar-EG")}</span>
        <Action kind="secondary" type="button" disabled={customerPage >= customerPageCount} onClick={() => setCustomerPage((page) => Math.min(customerPageCount, page + 1))}>التالي</Action>
      </div>
    </Panel>
    </>;
  }

  function InvoiceScreen({ name }: { name: string }) {
    const isSaleInvoice = name === "المبيعات" || name === "مرتجع مبيعات";
    const isReturnInvoice = name === "مرتجع مبيعات" || name === "مرتجع مشتريات";
    const editablePrice = isSaleInvoice ? canEditSalePrice : canEditPurchasePrice;
    const getInvoiceCode = (date: string) => isReturnInvoice ? getReturnCode(date) : configuredInvoiceCode(
      snapshot,
      name === "المشتريات" ? "purchase" : "sale",
      date,
      snapshot.docs.filter((doc) => doc.name === name || doc.originalName === name).length +
        snapshot.invoiceDrafts.filter((draft) => draft.name === name).length
    );
    const getReturnCode = (date: string) => configuredInvoiceCode(
      snapshot,
      "return",
      date,
      snapshot.docs.filter((doc) =>
        doc.name === "مرتجع مبيعات" || doc.name === "مرتجع مشتريات" ||
        doc.originalName === "مرتجع مبيعات" || doc.originalName === "مرتجع مشتريات"
      ).length +
        snapshot.invoiceDrafts.filter((draft) =>
          draft.name === "مرتجع مبيعات" || draft.name === "مرتجع مشتريات"
        ).length
    );
    return <InvoiceManagementScreen
      name={name as "المبيعات" | "المشتريات" | "مرتجع مبيعات" | "مرتجع مشتريات"}
      snapshot={snapshot}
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
    />;
  }

  function PurchaseOrderScreen() {
    type DraftLine = { itemId: string; variantId: string; description: string; quantity: string; price: string; discount: string; discountType: "p" | "v"; tax: string; taxId: string; taxIncluded: boolean };
    const configuredTaxes = Array.isArray(preferences.taxRates) ? preferences.taxRates as Array<{id:string;name:string;rate:number;included:boolean}> : [];
    const purchaseSettings = preferences.purchases && typeof preferences.purchases === "object" ? preferences.purchases as Record<string, unknown> : {};
    const defaultTaxId = String((preferences.inventory && typeof preferences.inventory === "object" ? (preferences.inventory as Record<string, unknown>).defaultTaxId : "") || "");
    const defaultTax = configuredTaxes.find((tax) => tax.id === defaultTaxId);
    const blankLine = (): DraftLine => ({ itemId: activeItems[0]?.id || "", variantId: "", description: activeItems[0]?.n || "", quantity: "1", price: String(activeItems[0]?.cost || 0), discount: "0", discountType: "p", tax: String(defaultTax?.rate || 0), taxId: defaultTax?.id || "", taxIncluded: Boolean(defaultTax?.included) });
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingId, setEditingId] = useState("");
    const [partyId, setPartyId] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [date, setDate] = useState(today());
    const [code, setCode] = useState("");
    const [editingCode, setEditingCode] = useState(false);
    const [lines, setLines] = useState<DraftLine[]>([blankLine()]);
    const [invoiceDiscount, setInvoiceDiscount] = useState("0");
    const [invoiceDiscountType, setInvoiceDiscountType] = useState<"p" | "v">("p");
    const [notes, setNotes] = useState("");
    const [attachments, setAttachments] = useState<PurchaseOrder["attachments"]>([]);
    const [tab, setTab] = useState<"discount" | "store">("discount");
    const [saving, setSaving] = useState(false);
    const [receivingId, setReceivingId] = useState("");
    const suppliers = activeParties.filter((party) => party.c === 0);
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
      setLines([blankLine()]); setInvoiceDiscount("0"); setInvoiceDiscountType("p"); setNotes(""); setAttachments([]);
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
      setInvoiceDiscountType(order.invoiceDiscountType); setNotes(order.notes || ""); setAttachments(order.attachments || []);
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
      if (!lines.length || lines.some((line) => !line.itemId || Number(line.quantity) <= 0 || Number(line.price) < 0 || (activeItems.find((item) => item.id === line.itemId)?.variants?.length && !line.variantId))) return feedback("راجع المنتجات والكميات والأسعار وحدد المقاس واللون للمنتجات التي لها متغيرات.", "error");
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
        invoiceDiscountType, total: Math.round(total * 100) / 100, notes, attachments, status,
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
        <div className="rrr-invoice-table-wrap">
          <table className="rrr-invoice-table">
            <thead><tr><th>الإجراءات</th><th>الحالة</th><th>التاريخ</th><th>الإجمالي</th><th>رقم الطلب / المورد</th></tr></thead>
            <tbody>
              {snapshot.purchaseOrders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((order) => {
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
            <Panel title="بنود طلب الشراء">
              <div className="erp-purchase-lines"><DataTable headers={["المنتج *", "المقاس / اللون", "الوصف", "الكمية", "السعر", "الخصم", "الضريبة", "الإجمالي", ""]}>
                {lines.map((line, index) => {
                  return <tr key={index}>
                    <td><SelectInput value={line.itemId} onChange={(e) => { const selected = activeItems.find((entry) => entry.id === e.target.value); const firstVariant = selected?.variants?.find((variant) => !variant.off); updateLine(index, { itemId: e.target.value, variantId: firstVariant?.id || "", description: selected?.n || "", price: String(firstVariant?.cost ?? selected?.cost ?? 0) }); }}><option value="">اختر منتجًا</option>{activeItems.map((entry) => <option key={entry.id} value={entry.id}>{entry.n} · {entry.code}</option>)}</SelectInput></td>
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
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [quoteCode, setQuoteCode] = useState("");
    const [quoteDate, setQuoteDate] = useState(today());
    const [validUntil, setValidUntil] = useState("");
    const [notes, setNotes] = useState("");
    const [discountPercent, setDiscountPercent] = useState("0");
    const [bottomTab, setBottomTab] = useState<"discount" | "warehouse">("discount");
    const [warehouseMode, setWarehouseMode] = useState<"single" | "per-item">("single");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [price, setPrice] = useState("");
    const [lineDescription, setLineDescription] = useState("");
    const [lineDiscount, setLineDiscount] = useState("0");
    const [lineDiscountType, setLineDiscountType] = useState<"p" | "v">("p");
    const [lineTaxId, setLineTaxId] = useState(defaultQuoteTaxId);
    const [lineBranchId, setLineBranchId] = useState(activeBranches[0]?.id || "");
    const [cart, setCart] = useState<InvoiceLine[]>([]);
    const [attachments, setAttachments] = useState<QuoteAttachment[]>([]);
    const [invoicePay, setInvoicePay] = useState("-1");
    const [invoiceDate, setInvoiceDate] = useState(today());

    const selected = snapshot.quotes.find((quote) => quote.id === selectedId) || null;
    const activeCustomer = activeParties.filter((party) => party.c === 1);
    const currentItem = activeItems.find((item) => item.id === itemId);
    const currentVariant = currentItem?.variants?.find((variant) => variant.id === variantId && !variant.off);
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
      const searchable = [quote.code, party?.n || "", quote.status, quote.invoiceRef || ""].join(" ").toLowerCase();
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
      setValidUntil(""); setNotes(""); setDiscountPercent("0"); setBottomTab("discount"); setWarehouseMode("single");
      setItemId(activeItems[0]?.id || ""); setVariantId(""); setQuantity("1"); setPrice(""); setLineDescription("");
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
      setValidUntil(quote.validUntil || ""); setNotes(quote.notes || "");
      setDiscountPercent(String(baseAfterLineDiscount > 0 ? Math.round((globalDiscount / baseAfterLineDiscount) * 10000) / 100 : 0));
      setBottomTab("discount"); setWarehouseMode(quote.warehouseMode || (quote.cart.some((line) => line.branchId && line.branchId !== quote.branchId) ? "per-item" : "single"));
      setCart(quote.cart.map((line) => ({ ...line })));
      setAttachments(Array.isArray(quote.attachments) ? quote.attachments.map((file) => ({ ...file })) : []);
      setItemId(activeItems[0]?.id || ""); setVariantId(""); setQuantity("1"); setPrice(""); setLineDescription("");
      setLineDiscount("0"); setLineDiscountType("p"); setLineTaxId(defaultQuoteTaxId); setLineBranchId(quote.branchId);
      setMode("edit"); setActionMenuId("");
    };
    const addLine = () => {
      if (!itemId || !currentItem) return feedback("اختر المنتج أولًا.", "error");
      if (currentItem.variants?.length && !currentVariant) return feedback("اختر المقاس واللون للمنتج أولًا.", "error");
      const q = Number(quantity);
      const p = canEditSalePrice && price.trim() ? Number(price) : Number(currentVariant?.price ?? currentItem.price ?? 0);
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
        cost: Number(currentVariant?.cost ?? currentItem.cost ?? 0),
        description: lineDescription.trim() || currentItem.n,
        unit: currentItem.unit || "—",
        discount: canApplyQuoteItemDiscount ? rawLineDiscount : 0,
        discountType: lineDiscountType,
        taxId: selectedTax?.id || "",
        taxRate: Number(selectedTax?.rate || 0),
        taxIncluded: Boolean(selectedTax?.included),
        branchId: selectedBranchId
      };
      const rowKey = (line: InvoiceLine) =>
        line.itemId + "::" + String(line.variantId || "") + "::" + String(line.branchId || branchId);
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
      setSelectedId(quote.id); setInvoiceDate(today()); setInvoicePay("-1"); setMode("convert"); setActionMenuId("");
    };
    const convertToInvoice = async () => {
      if (!selected || selected.invoiceRef || !["مفتوح", "أمر بيع"].includes(selected.status)) return feedback("عرض السعر غير متاح للتحويل.", "error");
      const ok = await run("quote.convert", { quoteId: selected.id, invoiceDate, pay: Number(invoicePay) });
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
      <div className="quote-items-section">
        <div className="quote-section-heading"><b>بنود عرض السعر</b><span>{cart.length} بند</span></div>
        <div className="quote-add-line quote-add-line--extended">
          <label className="quote-field"><span>المنتج</span><select value={itemId} onChange={(event) => { setItemId(event.target.value); setVariantId(""); setPrice(""); }}>
            <option value="">اختر منتجًا مسجلًا</option>{activeItems.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.n}</option>)}
          </select></label>
          {currentItem?.variants?.length ? <label className="quote-field"><span>المقاس واللون / المتغير</span><select value={variantId} onChange={(event) => { setVariantId(event.target.value); setPrice(""); }}>
            <option value="">اختر المتغير</option>{currentItem.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</option>)}
          </select></label> : null}
          {warehouseMode === "per-item" && <label className="quote-field"><span>المستودع</span><select value={lineBranchId} onChange={(event) => setLineBranchId(event.target.value)}>
            {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
          </select></label>}
          <label className="quote-field"><span>الوصف</span><input value={lineDescription} onChange={(event) => setLineDescription(event.target.value)} placeholder={currentItem?.n || "وصف البند"} /></label>
          <label className="quote-field quote-quantity-field"><span>الكمية</span><input type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="quote-field quote-price-field"><span>السعر</span><input type="number" min="0" step="0.01" value={price} placeholder={String(currentVariant?.price ?? currentItem?.price ?? "")} disabled={!canEditSalePrice} onChange={(event) => setPrice(event.target.value)} /></label>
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
              return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + String(line.branchId || branchId)}>
                <td>{item?.n || "منتج غير موجود"}{variant ? <small className="quote-row-subtext">{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</small> : null}</td>
                {warehouseMode === "per-item" && <td><select className="quote-inline-select" value={line.branchId || branchId} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, branchId: event.target.value } : entry))}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></td>}
                <td><input className="quote-inline-description" value={line.description || item?.n || ""} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, description: event.target.value } : entry))} /></td>
                <td><input className="quote-inline-number" type="number" min="0.01" step="0.01" value={line.q} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, q: Number(event.target.value) || 0 } : entry))} /></td>
                <td><input className="quote-inline-description" aria-label="الوحدة" value={line.unit || item?.unit || "—"} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, unit: event.target.value } : entry))} /></td>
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
      <div className="quote-items-section"><div className="quote-section-heading"><b>بنود الفاتورة التي سيتم إنشاؤها</b><span>{selected.cart.length} بند</span></div>
        <div className="quote-items-table-wrap"><table className="quote-items-table"><thead><tr><th>المنتج</th><th>المستودع</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
          <tbody>{selected.cart.map((line, index) => {
            const item = lineItem(line); const variant = lineVariant(line);
            return <tr key={line.itemId + index}>
              <td>{item?.n || "منتج محذوف"}{variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""}</td>
              <td>{branchName(String(line.branchId || selected.branchId))}</td>
              <td>{line.q}</td><td>{formatMoney(line.p)}</td><td>{formatMoney(line.q * line.p)}</td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
      <div className="quote-totals">
        <div><span>الخصم</span><b>{formatMoney(selected.disc)}</b></div>
        <div><span>الضريبة</span><b>{formatMoney(selected.taxAmount || 0)}</b></div>
        <div className="quote-grand-total"><span>الإجمالي النهائي</span><strong>{formatMoney(selected.total)}</strong></div>
      </div>
      <p className="quote-convert-note">لن يتم ترحيل المخزون أو الحسابات عند حفظ عرض السعر أو أمر البيع. عند تأكيد إصدار الفاتورة سيتم تمرير المستند عبر دورة المبيعات والمخزون والقيود المحاسبية الحالية، مرة واحدة فقط.</p>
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
    const [date, setDate] = useState(today());
    const [partyId, setPartyId] = useState("");
    const [methodId, setMethodId] = useState(
      paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.id ||
      paymentMethodsForUI[0]?.id || "cash"
    );
    const [type, setType] = useState<"قبض" | "صرف">("قبض");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [saving, setSaving] = useState(false);
    const [isDraggingFiles, setIsDraggingFiles] = useState(false);
    const [linkedRows, setLinkedRows] = useState<LinkedRow[]>([]);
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
    const selectedTreasury = selectedMethod?.treasuryId
      ? snapshot.treasuries.find((entry) => entry.id === selectedMethod.treasuryId && entry.active)
      : undefined;
    const accountNames = ["الخزينة", "البنك", "المحفظة"];
    const customerVouchers = snapshot.vouchers
      .filter((voucher) => voucher.type === "قبض من عميل" || voucher.type === "رد لعميل")
      .slice()
      .sort((left, right) => String(right.createdAt || right.date).localeCompare(String(left.createdAt || left.date)));
    const selectedVoucher = customerVouchers.find((voucher) => voucher.id === selectedId);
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
      setType("قبض");
      setAmount("");
      setNote("");
      setFiles([]);
      setSaving(false);
      setIsDraggingFiles(false);
      setLinkedRows([]);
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
      setLinkedRows(type === "قبض" ? distribute(nextPartyId, value) : []);
    };
    const handleAmountChange = (raw: string) => {
      setAmount(raw);
      setLinkedRows(type === "قبض" && partyId ? distribute(partyId, Number(raw) || 0) : []);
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
          paymentMethodId: selectedMethod.id,
          methodName: selectedMethod.name,
          treasuryId: selectedMethod.treasuryId || "",
          treasuryName: selectedTreasury?.name || "",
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
            <select value={methodId} onChange={(event) => setMethodId(event.target.value)} required>
              {paymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
            </select>
          </label>
          <div className="payment-field"><span>الخزينة / الحساب المرتبط</span><div className="payment-readonly-number">{selectedTreasury?.name || accountNames[selectedAccount] || "—"}</div></div>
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
        <div className="payment-section-heading"><b>ربط الفواتير بالدفعة</b><span>الفواتير الفعلية المفتوحة لهذا العميل، مرتبة من الأقدم</span></div>
        {renderAllocationRows()}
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
      </div>}
    </section>;
  }


    function PosScreen() {
    type Payment = { account: number; amount: number };
    type Cart = { id: string; partyId: string; lines: InvoiceLine[]; discount: number; discountApprovedBy?: string; payments: Payment[] };
    const blank = (): Cart => ({ id: makeId(), partyId: activeParties.find((x) => x.c === 1)?.id || "", lines: [], discount: 0, payments: [] });
    const [carts, setCarts] = useState<Cart[]>([blank()]);
    const [at, setAt] = useState(0);
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const deferredSearch = useDeferredValue(search);
    const [category, setCategory] = useState("");
    const [selected, setSelected] = useState(0);
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [payOpen, setPayOpen] = useState(false);
    const [receiptId, setReceiptId] = useState("");
    const [receiptDraft, setReceiptDraft] = useState<InvoiceDoc | null>(null);
    const [returnId, setReturnId] = useState("");
    const [returnReason, setReturnReason] = useState("مرتجع من نقاط البيع");
    const cart = carts[at] || carts[0];
    const update = (patch: Partial<Cart>) => setCarts((old) => old.map((x, i) => i === at ? { ...x, ...patch } : x));
    const customer = activeParties.find((x) => x.id === cart.partyId && x.c === 1);
    const subtotal = sum(cart.lines.map((x) => x.q * x.p));
    const total = Math.max(0, Math.round((subtotal - cart.discount) * 100) / 100);
    const paid = sum(cart.payments.map((x) => x.amount));
    const cash = sum(cart.payments.filter((x) => x.account === 0).map((x) => x.amount));
    const productSearchIndex = useMemo(() => activeItems.map((item) => ({
      item,
      searchText: (item.n + item.code + item.bar + (item.variants || []).map((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model].join(" ")).join(" ")).toLowerCase()
    })), [activeItems]);
    const productSearchTerm = deferredSearch.trim().toLowerCase();
    const products = useMemo(() => productSearchIndex
      .filter((entry) => (!category || String(entry.item.cat || "").trim().toLocaleLowerCase() === category.trim().toLocaleLowerCase()) && (!productSearchTerm || entry.searchText.includes(productSearchTerm)))
      .map((entry) => entry.item), [productSearchIndex, category, productSearchTerm]);
    const categories = useMemo(() => Array.from(new Set(activeItems.map((item) => String(item.cat || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ar")), [activeItems]);
    const invoices = useMemo(() => snapshot.docs.filter((x) => x.name === "المبيعات" || x.name === "مرتجع مبيعات"), [snapshot.docs]);
    const activeShift = snapshot.cashierShifts.find((shift) => shift.cashier === username && shift.branchId === branchId && shift.status === "مفتوحة");
    const receipt = receiptDraft?.id === receiptId ? receiptDraft : snapshot.docs.find((x) => x.id === receiptId);
    const receiptBranch = receipt ? snapshot.branches.find((entry) => entry.id === receipt.branchId) : undefined;
    const receiptHeaderLines = receipt ? [
      snapshot.name,
      [receiptBranch?.n, receiptBranch?.address].filter(Boolean).join(" · "),
      [receiptBranch?.phone, receiptBranch?.tax ? "الرقم الضريبي: " + receiptBranch.tax : ""].filter(Boolean).join(" · ")
    ].filter((line) => Boolean(line.trim())) : [];
    const receiptSubtotal = receipt ? sum(receipt.cart.map((line) => Number(line.q || 0) * Number(line.p || 0))) : 0;
    const receiptPaid = receipt ? Math.min(Number(receipt.total || 0), Math.max(0, Number(receipt.paidAmount ?? (receipt.pay === -1 ? 0 : receipt.total)))) : 0;
    const receiptDue = receipt ? Math.max(0, Number(receipt.total || 0) - receiptPaid) : 0;
    const receiptFormatMoney = (amount: number) => Number(amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const receiptPaymentNames = receipt ? Array.from(new Set((receipt.paymentParts || [])
      .filter((part) => Number(part.amount || 0) > 0)
      .map((part) => paymentMethodsForUI.find((method) => resolvePaymentAccount(method) === part.account)?.name || ["الخزينة", "البنك", "المحفظة"][part.account] || "غير محدد"))) : [];
    const receiptPaymentMethod = receiptPaymentNames.length
      ? receiptPaymentNames.join("، ")
      : receipt?.pay === -1 ? "آجل"
      : receipt?.pay !== null && receipt?.pay !== undefined ? ["الخزينة", "البنك", "المحفظة"][receipt.pay] || "غير محدد"
      : "غير محدد";
    const addItem = (item: ShopItem, variant?: NonNullable<ShopItem["variants"]>[number]) => {
      const variantId = variant?.id;
      const currentQuantity = cart.lines.filter((line) => line.itemId === item.id && String(line.variantId || "") === String(variantId || "")).reduce((sum, line) => sum + line.q, 0);
      const available = variant ? Number(variant.stock[branchId] || 0) : Number(item.stock[branchId] || 0);
      if (item.kind !== "service" && available <= currentQuantity) return feedback("الكمية غير متاحة لهذا المقاس واللون في الفرع المحدد.", "error");
      const basePrice = variant?.price ?? item.price;
      const todayKey = today();
      const promotion = snapshot.clothingPromotions.filter((offer) => offer.active && offer.startsAt <= todayKey && offer.endsAt >= todayKey &&
        (offer.target === "all" || (offer.target === "category" && offer.targetId === item.cat) || (offer.target === "item" && offer.targetId === item.id)))
        .sort((a, b) => (b.kind === "p" ? basePrice * b.value / 100 : b.value) - (a.kind === "p" ? basePrice * a.value / 100 : a.value))[0];
      const salePrice = promotion ? Math.max(0, basePrice - (promotion.kind === "p" ? basePrice * promotion.value / 100 : promotion.value)) : basePrice;
      const index = cart.lines.findIndex((line) => line.itemId === item.id && String(line.variantId || "") === String(variantId || ""));
      const lines = cart.lines.slice();
      if (index >= 0) lines[index] = { ...lines[index], q: lines[index].q + 1 };
      else lines.push({ itemId: item.id, ...(variantId ? { variantId } : {}), q: 1, p: salePrice, cost: variant?.cost ?? item.cost });
      update({ lines }); setSelected(index >= 0 ? index : lines.length - 1);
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
      const otherQuantity = cart.lines.filter((entry, index) => index !== selected && entry.itemId === line.itemId && String(entry.variantId || "") === String(line.variantId || "")).reduce((sum, entry) => sum + entry.q, 0);
      if (field === "q" && item?.kind !== "service" && value + otherQuantity > available) return feedback("الكمية أكبر من المخزون المتاح لهذا المتغير.", "error");
      update({ lines: cart.lines.map((x, i) => i === selected ? { ...x, [field]: value } : x) });
    };
    const confirmSale = async () => {
      if (!cart.lines.length || !customer) return feedback("أضف منتجاتًا واختر العميل.", "error");
      if (!activeShift) return feedback("افتح وردية للكاشير في الفرع المحدد قبل تسجيل البيع.", "error");
      if (total <= 0) return feedback("إجمالي الفاتورة يجب أن يكون أكبر من صفر.", "error");
      if (!canApplyInvoiceDiscount && cart.discount > 0) return feedback("خصم الفاتورة معطل حسب إعدادات المبيعات.", "error");
      if (cart.discount < 0 || cart.discount > subtotal) return feedback("الخصم غير صحيح.", "error");
      if (cart.payments.some((x) => !Number.isFinite(x.amount) || x.amount < 0)) return feedback("راجع مبالغ الدفع.", "error");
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
        id: makeId(), code: configuredInvoiceCode(snapshot, "sale", today(), snapshot.docs.filter((x) => x.name === "المبيعات").length),
        name: "المبيعات", partyId: cart.partyId, branchId, cart: cart.lines, disc: cart.discount, total,
        refId: null, sellerId: null, pay: due > 0 ? -1 : (payments.find((x) => x.amount > 0)?.account ?? -1),
        paidAmount: paidTotal, paymentParts: payments.filter((x) => x.amount > 0), discountApprovedBy: cart.discountApprovedBy,
        shiftId: activeShift?.id, cashier: username || "غير محدد",
        date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString()
      };
      if (!(await run("invoice.create", { invoice, autoCode: true }))) return;
      setReceiptDraft(invoice);
      setReceiptId(invoice.id);
      setCarts((old) => old.map((x, i) => i === at ? blank() : x));
      setPayOpen(false);
      feedback("تم تسجيل فاتورة البيع وتحديث المخزون والحسابات.");
    };
    const doReturn = async () => {
      const doc = snapshot.docs.find((x) => x.id === returnId);
      if (!doc) return;
      if (!returnReason.trim()) return feedback("اكتب سبب المرتجع.", "error");
      const lines = doc.cart.map((x) => ({ ...x, q: getAvailableReturnQuantity(snapshot, doc.id, x.itemId, x.variantId) })).filter((x) => x.q > 0);
      if (!lines.length) return feedback("لا توجد كمية متبقية قابلة للإرجاع.", "error");
      const gross = sum(lines.map((x) => x.q * x.p));
      const originalGross = sum(doc.cart.map((x) => x.q * x.p));
      const discount = originalGross ? Math.min(gross, doc.disc * gross / originalGross) : 0;
      const taxAmount = originalGross ? Math.round((Number(doc.taxAmount || 0) * gross / originalGross) * 100) / 100 : 0;
      if (!window.confirm("تأكيد إرجاع الكميات المتبقية من الفاتورة؟")) return;
      if (await run("invoice.create", { autoCode: true, invoice: {
        id: makeId(), code: configuredInvoiceCode(snapshot, "return", today(), invoices.filter((x) => x.name === "مرتجع مبيعات").length),
        name: "مرتجع مبيعات", partyId: doc.partyId, branchId: doc.branchId || branchId, cart: lines,
        disc: discount, taxAmount, total: Math.round((gross - discount + taxAmount) * 100) / 100, refId: doc.id,
        sellerId: doc.sellerId || null, pay: doc.pay ?? -1, reason: returnReason.trim(),
        shiftId: doc.shiftId, cashier: doc.cashier,
        date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString()
      } })) setReturnId("");
    };
    const openPay = () => {
      if (!cart.lines.length) return feedback("أضف منتجاتًا للسلة أولًا.", "error");
      setPayOpen(true);
      if (!cart.payments.length) update({ payments: [{ account: defaultPaymentAccount, amount: total }] });
    };
    const addPay = (account: number) => update({ payments: [...cart.payments, { account, amount: Math.max(0, total - paid) }] });
    return <div className="pos-shell">
      <style>{".pos-shell{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:12px;min-height:calc(100vh - 170px)}.pos-main,.pos-side{background:var(--erp-card,#fff);border:1px solid var(--erp-line,#e5e7eb);border-radius:12px;min-width:0;overflow:hidden}.pos-main{display:flex;flex-direction:column}.pos-tabs,.pos-cart-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:10px;background:var(--erp-soft,#f4f6fb)}.pos-tabs button,.pos-cart-tabs button,.pos-chip{border:1px solid var(--erp-line,#e5e7eb);border-radius:8px;padding:8px 12px;background:var(--erp-card,#fff);cursor:pointer}.pos-tabs button.active,.pos-cart-tabs button.active{background:var(--erp-primary,#4f46e5);color:#fff}.pos-content{padding:12px;overflow:auto;flex:1}.pos-toolbar{display:grid;grid-template-columns:1fr 190px;gap:8px}.pos-products{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:9px;margin-top:12px}.pos-product{border:1px solid var(--erp-line,#e5e7eb);border-radius:10px;padding:12px;text-align:right;background:var(--erp-card,#fff);cursor:pointer;display:grid;gap:6px}.pos-product:disabled{opacity:.45;cursor:not-allowed}.pos-product strong{color:var(--erp-primary,#4f46e5)}.pos-categories{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.pos-chip.active{background:var(--erp-soft,#eef2ff);border-color:var(--erp-primary,#4f46e5)}.pos-side{display:flex;flex-direction:column}.pos-cart-list{padding:8px;overflow:auto;flex:1;min-height:170px}.pos-line{display:grid;grid-template-columns:1fr auto;gap:8px;padding:10px;border-bottom:1px solid var(--erp-line,#e5e7eb);cursor:pointer}.pos-line.active{background:var(--erp-soft,#eef2ff)}.pos-line small{display:block;color:var(--erp-muted,#667085);margin-top:4px}.pos-actions{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;padding:8px}.pos-actions button{padding:8px 3px}.pos-total{display:flex;justify-content:space-between;padding:9px 12px;border-top:1px solid var(--erp-line,#e5e7eb)}.pos-pay{margin:8px;background:#16a34a;color:white;border:0;border-radius:9px;padding:14px;font-weight:700;font-size:17px;cursor:pointer}.pos-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.pos-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border-bottom:1px solid var(--erp-line,#e5e7eb)}.pos-modal{position:fixed;z-index:1000;inset:0;background:#0008;display:flex;align-items:flex-start;justify-content:center;padding:24px;overflow:auto}.pos-dialog{width:min(760px,100%);background:var(--erp-card,#fff);color:var(--erp-text,#202938);border-radius:12px;padding:18px;box-shadow:0 15px 50px #0003}.pos-payment{display:grid;grid-template-columns:1fr 160px 70px;gap:8px;align-items:center;margin:8px 0}.pos-receipt{max-width:360px;margin:auto;background:#fff;color:#111;padding:18px;font-size:13px}.pos-receipt table{width:100%;border-collapse:collapse}.pos-receipt td,.pos-receipt th{border-bottom:1px solid #ddd;padding:6px 3px;text-align:right}.pos-muted{color:var(--erp-muted,#667085)}@media(max-width:850px){.pos-shell{grid-template-columns:1fr}.pos-toolbar{grid-template-columns:1fr}}@media print{body *{visibility:hidden!important}.pos-receipt-sheet,.pos-receipt-sheet *{visibility:visible!important}.pos-receipt-sheet{position:fixed!important;inset:0 auto auto 0!important;width:80mm!important;max-width:80mm!important;margin:0!important;padding:8px!important;box-shadow:none!important}.pos-receipt-toolbar{display:none!important}.pos-receipt-modal,.pos-receipt-dialog,.pos-receipt-stage{position:static!important;display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;background:#fff!important;box-shadow:none!important;overflow:visible!important}}"} </style>
      <div className="pos-main">{!activeShift && <div className="erp-message">لا توجد وردية مفتوحة للكاشير الحالي في هذا الفرع؛ افتح وردية قبل تسجيل أي عملية بيع.</div>}<div className="pos-tabs"><button className={tab === "products" ? "active" : ""} onClick={() => setTab("products")}>المنتجات</button><button className={tab === "customers" ? "active" : ""} onClick={() => setTab("customers")}>العميل</button><button className={tab === "invoices" ? "active" : ""} onClick={() => setTab("invoices")}>الفواتير</button></div>
        <div className="pos-content">
          {tab === "products" && <><div className="pos-toolbar"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { const barcode = search.trim();
                const parent = activeItems.find((x) => x.bar === barcode || x.code.toLowerCase() === barcode.toLowerCase());
                const variantMatch = activeItems.flatMap((item) => (item.variants || []).map((variant) => ({ item, variant }))).find(({ variant }) => variant.bar === barcode || variant.code.toLowerCase() === barcode.toLowerCase());
                if (variantMatch) { addItem(variantMatch.item, variantMatch.variant); setSearch(""); }
                else if (parent) { addItem(parent); setSearch(""); } } }} placeholder="مرر قارئ الباركود أو اكتب الاسم / الكود / الباركود ثم Enter..." /><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></div><div className="pos-categories"><button className={"pos-chip " + (!category ? "active" : "")} onClick={() => setCategory("")}>كل الأقسام</button>{categories.map((x) => <button key={x} className={"pos-chip " + (category === x ? "active" : "")} aria-pressed={category === x} onClick={() => { setCategory(x); setSearch(""); }}>{x} ({activeItems.filter((item) => String(item.cat || "").trim().toLocaleLowerCase() === x.toLocaleLowerCase()).length})</button>)}</div><div className="pos-products">{products.map((item) => <article key={item.id} className="pos-product">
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
            </article>)}{!products.length && <p className="pos-muted">لا توجد منتجات مطابقة.</p>}</div></>}
          {tab === "customers" && <><Field label="العميل"><SelectInput value={cart.partyId} onChange={(e) => update({ partyId: e.target.value })}><option value="">اختر العميل</option>{activeParties.filter((x) => x.c === 1).map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field><div className="pos-row"><span>رصيد العميل</span><b>{formatMoney(customer?.bal || 0)}</b></div></>}
          {tab === "invoices" && <><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث برقم الفاتورة أو العميل..." />{invoices.filter((x) => ((x.code || "") + (activeParties.find((p) => p.id === x.partyId)?.n || "")).toLowerCase().includes(search.toLowerCase())).slice(0,100).map((doc) => <div className="pos-row" key={doc.id}><span><b>{doc.code || "فاتورة"}</b><br/><small>{activeParties.find((x) => x.id === doc.partyId)?.n || "عميل"} · {dateText(doc.date)}</small></span><b>{formatMoney(doc.total)}</b><span><Action kind="secondary" onClick={() => setReceiptId(doc.id)}>عرض</Action>{doc.name === "المبيعات" && <Action kind="danger" onClick={() => setReturnId(doc.id)}>مرتجع</Action>}</span></div>)}</>}
        </div>
      </div>
      <aside className="pos-side"><div className="pos-cart-tabs">{carts.map((x,i) => <button key={x.id} className={i === at ? "active" : ""} onClick={() => { setAt(i); setSelected(0); }}>سلة {i+1}</button>)}<button onClick={() => { setCarts((old) => [...old, blank()]); setAt(carts.length); }}>+</button></div><div className="pos-row"><span>{customer?.n || "اختر عميلًا"}</span><button onClick={() => setTab("customers")}>تغيير العميل</button></div><div className="pos-cart-list">{cart.lines.map((line,i) => <div key={line.itemId} className={"pos-line " + (selected === i ? "active" : "")} onClick={() => setSelected(i)}><span><b>{activeItems.find((x) => x.id === line.itemId)?.n || line.itemId}{(() => { const variant = activeItems.find((x) => x.id === line.itemId)?.variants?.find((entry) => entry.id === line.variantId); return variant ? " · " + variant.color + " · " + variant.size : ""; })()}</b><small>الكمية: {line.q} · السعر: {formatMoney(line.p)}</small></span><b>{formatMoney(line.q*line.p)}</b></div>)}{!cart.lines.length && <p className="pos-muted">السلة فارغة.</p>}</div><div className="pos-actions"><Action kind="secondary" onClick={() => editLine("q")}>الكمية</Action>{canEditSalePrice && <Action kind="secondary" onClick={() => editLine("p")}>السعر</Action>}{canApplyInvoiceDiscount && <Action kind="secondary" onClick={() => { const x = window.prompt("قيمة الخصم", String(cart.discount)); if (x === null) return; const value = Number(x); const limit = Number(snapshot.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10); const manager = ["admin", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(String(userRole || "").toLowerCase()); if (!Number.isFinite(value) || value < 0 || value > subtotal) return feedback("قيمة الخصم غير صحيحة.", "error"); if (subtotal > 0 && value / subtotal * 100 > limit && !manager) return feedback("تجاوزت حد الخصم المسموح للكاشير (" + limit + "%).", "error"); if (subtotal > 0 && value / subtotal * 100 > limit && !window.confirm("تأكيد اعتماد الخصم الاستثنائي؟")) return; update({ discount: value, discountApprovedBy: subtotal > 0 && value / subtotal * 100 > limit ? (username || userRole || "مدير") : "" }); }}>الخصم</Action>}<Action kind="danger" onClick={() => update({ lines: cart.lines.filter((_,i) => i !== selected), payments: [] })}>حذف</Action></div><div className="pos-total"><span>عدد البنود</span><b>{cart.lines.length}</b></div><div className="pos-total"><span>الإجمالي</span><b>{formatMoney(total)}</b></div><button className="pos-pay" onClick={() => { if (!cart.lines.length) return feedback("السلة فارغة."); setPayOpen(true); if (!cart.payments.length) update({ payments: [{account:defaultPaymentAccount,amount:total}] }); }} disabled={!cart.lines.length}>عملية الدفع</button></aside>
      {payOpen && <div className="pos-modal"><div className="pos-dialog"><h2>إتمام عملية البيع</h2><Field label="العميل"><SelectInput value={cart.partyId} onChange={(e) => update({ partyId: e.target.value })}><option value="">اختر العميل</option>{activeParties.filter((x) => x.c === 1).map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field><div className="pos-grid">{paymentMethodsForUI.map((method) => <button key={method.id} onClick={() => update({payments:[...cart.payments,{account:resolvePaymentAccount(method),amount:Math.max(0,total-paid)}]})}>+ {method.name}</button>)}<button onClick={() => update({payments:[]})}>مسح الدفعات</button></div>{cart.payments.map((x,i) => <div className="pos-payment" key={i}><SelectInput value={String(x.account)} onChange={(e) => update({payments:cart.payments.map((v,j)=>j===i?{...v,account:Number(e.target.value)}:v)})}>{paymentMethodsForUI.map((method) => <option key={method.id} value={resolvePaymentAccount(method)}>{method.name}</option>)}</SelectInput><TextInput type="number" min="0" step="0.01" value={x.amount} onChange={(e) => update({payments:cart.payments.map((v,j)=>j===i?{...v,amount:Math.max(0,Number(e.target.value)||0)}:v)})}/><Action kind="danger" onClick={() => update({payments:cart.payments.filter((_,j)=>j!==i)})}>حذف</Action></div>)}<div className="pos-total"><span>الإجمالي</span><b>{formatMoney(total)}</b></div><div className="pos-total"><span>المدفوع</span><b>{formatMoney(paid)}</b></div><div className="pos-total"><span>{paid > total ? "الباقي للعميل" : "المستحق"}</span><b>{formatMoney(Math.abs(total-paid))}</b></div><div className="pos-grid"><Action onClick={confirmSale}>تأكيد الدفع</Action><Action kind="secondary" onClick={() => setPayOpen(false)}>رجوع</Action></div></div></div>}
      {returnId && <div className="pos-modal"><div className="pos-dialog"><h2>مرتجع فاتورة</h2><Field label="سبب المرتجع"><TextInput value={returnReason} onChange={(e) => setReturnReason(e.target.value)}/></Field><p>سيتم إرجاع الكميات المتبقية فقط.</p><div className="pos-grid"><Action kind="danger" onClick={() => void doReturn()}>تأكيد المرتجع</Action><Action kind="secondary" onClick={() => setReturnId("")}>إلغاء</Action></div></div></div>}
      {receipt && <div className="pos-modal pos-receipt-modal">
        <section className="pos-dialog pos-receipt-dialog" role="dialog" aria-modal="true" aria-label="معاينة فاتورة البيع">
          <header className="pos-receipt-toolbar">
            <b>معاينة الفاتورة وتصدير PDF</b>
            <div>
              <button type="button" onClick={() => void printDocument()}>طباعة / حفظ كـ PDF</button>
              <button type="button" className="primary" onClick={() => void saveDocumentPdf()}>تحميل ملف PDF</button>
              <button type="button" onClick={() => setReceiptId("")}>إغلاق</button>
            </div>
          </header>
          <div className="pos-receipt-stage">
            <div className="pos-receipt-sheet" id="posReceiptPdfArea" dir="rtl">
              <div className="pos-receipt-header-lines">
                {receiptHeaderLines.map((line, index) => <div key={index}>{line}</div>)}
              </div>
              <div className="pos-receipt-doc-title">فاتورة ضريبية مبسطة</div>
              <div className="pos-receipt-doc-number" dir="ltr">{receipt.code || receipt.id.slice(0, 12)}</div>
              <div className="pos-receipt-date" dir="ltr">{String(receipt.date || "").replace(/-/g, "/")}</div>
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
                  {Number(receipt.disc || 0) > 0 && <tr><td colSpan={3} className="pos-receipt-summary-label">الخصم</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receipt.disc)}</td></tr>}
                  {Number(receipt.taxAmount || 0) > 0 && <tr><td colSpan={3} className="pos-receipt-summary-label">الضريبة</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(Number(receipt.taxAmount || 0))}</td></tr>}
                  <tr><td colSpan={3} className="pos-receipt-summary-label">الإجمالي (ج.م)</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receipt.total)}</td></tr>
                  <tr><td colSpan={3} className="pos-receipt-summary-label">المدفوع</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptPaid)}</td></tr>
                  <tr className="pos-receipt-summary-last"><td colSpan={3} className="pos-receipt-summary-label">المستحق (ج.م)</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptDue)}</td></tr>
                </tbody>
              </table>
              <div className="pos-receipt-notes-label">ملاحظات</div>
            </div>
          </div>
        </section>
      </div>}
    </div>;
  }

  function VoucherScreen() {
    const [type, setType] = useState("قبض من عميل");
    const [partyId, setPartyId] = useState("");
    const [parts, setParts] = useState(["0", "0", "0"]);
    const [note, setNote] = useState("");
    const kind = type === "صرف لمورد" ? 0 : 1;
    const parties = activeParties.filter((p) => p.c === kind);
    const amount = sum(parts.map(Number));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId || amount <= 0) return feedback("اختر الحساب وأدخل مبلغًا صحيحًا.");
      if (!(await run("voucher.create", { voucher: { id: makeId(), type, partyId, parts: parts.map(Number), note, date: today() } }))) return;
      setParts(["0", "0", "0"]); setNote("");
    };
    return <>
      <SummaryCards items={[
        ["سندات القبض", snapshot.vouchers.filter((x) => x.type === "قبض من عميل" && !x.off).length],
        ["سندات الصرف", snapshot.vouchers.filter((x) => x.type !== "قبض من عميل" && !x.off).length],
        ["إجمالي السند الحالي", formatMoney(amount)]
      ]} />
      <Panel title="سند قبض / صرف">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع السند"><SelectInput value={type} onChange={(e) => { setType(e.target.value); setPartyId(""); }}><option>قبض من عميل</option><option>صرف لمورد</option><option>رد لعميل</option></SelectInput></Field>
          <Field label="العميل / المورد"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر الحساب</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.n} · {formatMoney(p.bal)}</option>)}</SelectInput></Field>
          {ACCOUNTS.map((account, index) => <Field label={account} key={account}><TextInput type="number" min="0" step="0.01" value={parts[index]} onChange={(e) => setParts((old) => old.map((x, i) => i === index ? e.target.value : x))} /></Field>)}
          <Field label="ملاحظات"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">حفظ السند · {formatMoney(amount)}</Action></div>
        </form>
      </Panel>
      <Panel title="السندات المسجلة">
        <DataTable headers={["التاريخ", "النوع", "الحساب", "الخزينة", "البنك", "المحفظة", "الإجمالي"]}>
          {snapshot.vouchers.filter((v) => !v.off).map((v) => <tr key={v.id}><td>{dateText(v.date)}</td><td>{v.type}</td><td>{snapshot.parties.find((p) => p.id === v.partyId)?.n || "—"}</td>{v.parts.map((part, i) => <td key={i}>{formatMoney(part)}</td>)}<td>{formatMoney(sum(v.parts))}</td></tr>)}
          {!snapshot.vouchers.some((v) => !v.off) && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function InventoryScreen() {
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const [categoryName, setCategoryName] = useState("");
    const [editingCategory, setEditingCategory] = useState("");
    const [branchName, setBranchName] = useState("");
    const [branchAddress, setBranchAddress] = useState("");
    const [branchPhone, setBranchPhone] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [countValues, setCountValues] = useState<Record<string, string>>({});
    const [movementType, setMovementType] = useState<"استلام" | "صرف">("استلام");
    const [source, setSource] = useState("");
    const [note, setNote] = useState("");
    const [movementLines, setMovementLines] = useState<Array<{ itemId: string; quantity: string }>>([{ itemId: activeItems.find((item) => item.kind !== "service")?.id || "", quantity: "1" }]);
    const [compositionItemId, setCompositionItemId] = useState(activeItems.find((item) => item.kind === "composite")?.id || "");
    const [compositionQuantity, setCompositionQuantity] = useState("1");
    const [compositionNote, setCompositionNote] = useState("");
    const categories = categoriesFor(snapshot);
    const trackedItems = activeItems.filter((item) => item.kind !== "service");
    const compositeItems = activeItems.filter((item) => item.kind === "composite");
    const selectedComposite = compositeItems.find((item) => item.id === compositionItemId);
    const filtered = activeItems.filter((item) => (item.n + item.code + item.bar + item.cat).toLowerCase().includes(search.toLowerCase()));
    const pending = snapshot.stockRequests.filter((request) => request.status === "في انتظار الإذن");
    const totalUnits = trackedItems.reduce((sum, item) => sum + getItemStock(item), 0);
    const lowItems = trackedItems.filter((item) => getItemStock(item) <= Number(item.min || 0));
    const submitCategory = async (event: FormEvent) => {
      event.preventDefault();
      const name = categoryName.trim();
      if (!name) return feedback("اكتب اسم القسم.", "error");
      if (await run("category.save", { name, previous: editingCategory })) {
        setCategoryName(""); setEditingCategory("");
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
    const tabs = [["products","المنتجات"],["categories","الأقسام"],["composition","التجميع والتفكيك"],["transactions","العمليات"],["requisitions","الأذونات"],["stores","المستودعات"],["takes","الجرد"]];
    return <>
      <SummaryCards items={[[ "عدد المنتجات", activeItems.length ], [ "إجمالي الوحدات", totalUnits ], [ "منتجات منخفضة", lowItems.length ], [ "أذونات معلقة", pending.length ]]} />
      <Panel title="إدارة المخزون" hint="بيانات موحدة مرتبطة بالمنتجات والفروع وحركات المخزون ونقاط البيع">
        <div className="erp-toolbar">{tabs.map(([key, label]) => <Action key={key} type="button" kind={tab === key ? "primary" : "secondary"} onClick={() => setTab(key)}>{label}</Action>)}</div>
        {tab === "products" && <>
          <div className="erp-toolbar"><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن منتج..." /></Field></div>
          <DataTable headers={["الكود","المنتج","النوع","القسم","سعر البيع","إجمالي الرصيد","حالة المخزون"]}>
            {filtered.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.n}</td><td>{item.kind === "service" ? "خدمة" : item.kind === "composite" ? "منتج مجمع" : "مخزني"}</td><td>{item.cat || "—"}</td><td>{formatMoney(item.price)}</td><td>{item.kind === "service" ? "—" : getItemStock(item)}</td><td>{item.kind === "service" ? "غير مخزني" : getItemStock(item) <= Number(item.min || 0) ? "منخفض" : "متاح"}</td></tr>)}
            {!filtered.length && <Empty />}
          </DataTable>
        </>}
        {tab === "categories" && <>
          <form className="erp-form-grid" onSubmit={submitCategory}><Field label={editingCategory ? "تعديل اسم القسم" : "اسم القسم الجديد"}><TextInput value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required /></Field><div className="erp-form-actions"><Action type="submit">{editingCategory ? "حفظ التعديل" : "إضافة قسم"}</Action><Action kind="secondary" type="button" onClick={() => { setEditingCategory(""); setCategoryName(""); }}>إلغاء</Action></div></form>
          <DataTable headers={["القسم","عدد المنتجات","الإجراءات"]}>{categories.map((name) => <tr key={name}><td>{name}</td><td>{snapshot.items.filter((item) => item.cat === name && !item.off).length}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditingCategory(name); setCategoryName(name); }}>تعديل</Action><Action kind="danger" onClick={() => run("category.delete", { name })}>حذف</Action></td></tr>)}{!categories.length && <Empty />}</DataTable>
        </>}
        {tab === "transactions" && <DataTable headers={["التاريخ","نوع الحركة","المنتج","المستودع / الفرع","الكمية","البيان"]}>{snapshot.stockLog.map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{snapshot.items.find((item) => item.id === entry.itemId)?.n || "منتج محذوف"}</td><td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || "—"}</td><td className={entry.quantity < 0 ? "erp-danger-text" : "erp-success-text"}>{entry.quantity > 0 ? "+" : ""}{entry.quantity}</td><td>{entry.note || "—"}</td></tr>)}{!snapshot.stockLog.length && <Empty />}</DataTable>}
        {tab === "requisitions" && <>
          <form className="erp-form-grid" onSubmit={submitMovement}>
            <Field label="نوع الإذن"><SelectInput value={movementType} onChange={(event) => setMovementType(event.target.value as "استلام" | "صرف")}><option>استلام</option><option>صرف</option></SelectInput></Field>
            <Field label="المستودع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            <Field label="المصدر / المرجع"><TextInput value={source} onChange={(event) => setSource(event.target.value)} required /></Field>
            <Field label="ملاحظات"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
            {movementLines.map((line, index) => <div className="erp-form-grid" key={index}><Field label="المنتج"><SelectInput value={line.itemId} onChange={(event) => setMovementLines((old) => old.map((entry, i) => i === index ? { ...entry, itemId: event.target.value } : entry))}>{trackedItems.map((item) => <option key={item.id} value={item.id}>{item.n} · المتاح {getItemStock(item, branchId)}</option>)}</SelectInput></Field><Field label="الكمية"><TextInput type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => setMovementLines((old) => old.map((entry, i) => i === index ? { ...entry, quantity: event.target.value } : entry))} required /></Field><Action kind="danger" type="button" onClick={() => setMovementLines((old) => old.filter((_, i) => i !== index))}>حذف البند</Action></div>)}
            <div className="erp-form-actions"><Action kind="secondary" type="button" onClick={() => setMovementLines((old) => [...old, { itemId: trackedItems[0]?.id || "", quantity: "1" }])}>＋ إضافة منتج</Action><Action type="submit">إرسال الإذن للمراجعة</Action></div>
          </form>
          <DataTable headers={["التاريخ","النوع","المصدر","المستودع","الحالة","الإجراءات"]}>{snapshot.stockRequests.map((request) => <tr key={request.id}><td>{dateText(request.date)}</td><td>{request.type}</td><td>{request.source}</td><td>{snapshot.branches.find((branch) => branch.id === request.branchId)?.n || "—"}</td><td>{request.status}</td><td className="erp-actions">{request.status === "في انتظار الإذن" && <><Action onClick={() => run("stock.request.approve", { requestId: request.id, decidedBy: username || "" })}>موافقة</Action><Action kind="danger" onClick={() => run("stock.request.reject", { requestId: request.id, decidedBy: username || "", note: window.prompt("سبب الرفض (اختياري):") || "" })}>رفض</Action></>}</td></tr>)}{!snapshot.stockRequests.length && <Empty />}</DataTable>
        </>}
        {tab === "stores" && <>
          <form className="erp-form-grid" onSubmit={saveBranch}><Field label="اسم المستودع / الفرع"><TextInput value={branchName} onChange={(event) => setBranchName(event.target.value)} required /></Field><Field label="العنوان"><TextInput value={branchAddress} onChange={(event) => setBranchAddress(event.target.value)} /></Field><Field label="الهاتف"><TextInput value={branchPhone} onChange={(event) => setBranchPhone(event.target.value)} /></Field><div className="erp-form-actions"><Action type="submit">إضافة مستودع</Action></div></form>
          <DataTable headers={["المستودع","العنوان","الهاتف","عدد المنتجات ذات الرصيد"]}>{activeBranches.map((branch) => <tr key={branch.id}><td>{branch.n}</td><td>{branch.address || "—"}</td><td>{branch.phone || "—"}</td><td>{activeItems.filter((item) => Number(item.stock[branch.id] || 0) > 0).length}</td></tr>)}{!activeBranches.length && <Empty />}</DataTable>
          <p className="erp-muted">المستودعات مرتبطة بسجلات الفروع الحالية؛ أي حركة مخزون تنعكس على رصيد الفرع نفسه.</p>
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
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [quantities, setQuantities] = useState<Record<string, string>>({});
    const [note, setNote] = useState("");
    const title = mode === "opening" ? "مخزون أول المدة" : mode === "set" ? "تسوية سريعة" : mode === "waste" ? "التوالف والهالك" : "جلسة الجرد";
    const canOpen = mode !== "opening" || !snapshot.openedBranches.includes(branchId);
    const countSession = mode === "count" ? snapshot.counts.find((session) => session.branchId === branchId) : undefined;
    const startCount = () => run("stock.count.start", { branchId });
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
          <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => { setBranchId(e.target.value); setQuantities({}); }}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          {mode === "waste" && <Field label="سبب الهالك"><TextInput value={note} onChange={(e) => setNote(e.target.value)} required /></Field>}
        </div>
        {mode === "opening" && !canOpen && <div className="erp-message warning">تم تسجيل مخزون أول المدة لهذا الفرع بالفعل.</div>}
        {mode === "count" && !countSession && <Action onClick={startCount}>＋ بدء جلسة جرد جديدة</Action>}
        {mode === "count" && countSession && <div className="erp-message warning">جلسة جرد مفتوحة منذ {dateText(countSession.openedAt)}. أدخل الكميات ثم احفظ العدّ قبل الاعتماد.</div>}
        {(mode !== "count" || Boolean(countSession)) && canOpen && <>
          <DataTable headers={["المنتج / المتغير", "رصيد النظام", mode === "count" ? "الكمية المعدودة" : "الكمية الجديدة / التالفة", ...(mode === "count" ? ["الفرق"] : [])]}>
            {stockRows.map((row) => {
              const baseline = countSession?.start[row.key] ?? row.current;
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
    const [from, setFrom] = useState(activeBranches[0]?.id || "");
    const [to, setTo] = useState(activeBranches[1]?.id || activeBranches[0]?.id || "");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [quantity, setQuantity] = useState("1");
    const selected = activeItems.find((x) => x.id === itemId);
    const selectedVariant = selected?.variants?.find((variant) => variant.id === variantId);
    const available = selected?.variants?.length ? Number(selectedVariant?.stock[from] || 0) : selected ? getItemStock(selected, from) : 0;
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (selected?.variants?.length && !selectedVariant) return feedback("اختر المقاس واللون قبل التحويل.", "error");
      await run("transfer.create", { from, to, itemId, ...(variantId ? { variantId } : {}), quantity: Number(quantity) });
    };
    return <>
      <Panel title="تحويل مخزون بين الفروع">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="من فرع"><SelectInput value={from} onChange={(e) => setFrom(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="إلى فرع"><SelectInput value={to} onChange={(e) => setTo(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="المنتج"><SelectInput value={itemId} onChange={(e) => { setItemId(e.target.value); setVariantId(""); }}>{activeItems.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field>
          {selected?.variants?.length ? <Field label="المقاس واللون"><SelectInput value={variantId} onChange={(e) => setVariantId(e.target.value)}><option value="">اختر المتغير</option>{selected.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{variant.color} · {variant.size} · {variant.model || ""} · المتاح {variant.stock[from] || 0}</option>)}</SelectInput></Field> : null}
          <Field label="الكمية"><TextInput type="number" value={quantity} min="0.01" step="0.01" onChange={(e) => setQuantity(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ التحويل</Action><span className="erp-muted">المتاح في الفرع المصدر: {available}</span></div>
        </form>
      </Panel>
      <Panel title="سجل التحويلات"><DataTable headers={["التاريخ", "البيان"]}>{snapshot.moves.filter((m) => m.name === "تحويلات بين الفروع").map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>)}{!snapshot.moves.some((m) => m.name === "تحويلات بين الفروع") && <Empty />}</DataTable></Panel>
      {messageBox()}
    </>;
  }

  function AccountScreen({ account, name }: { account: number; name: string }) {
    const [direction, setDirection] = useState("1");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const currentLedger = snapshot.ledger.filter((entry) => entry.a === account);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("account.adjust", { account, amount: Number(amount), direction: Number(direction), note }))) return;
      setAmount(""); setNote("");
    };
    return <>
      <SummaryCards items={[["الرصيد الحالي", formatMoney(snapshot.balances[account])], ["عدد الحركات", currentLedger.length], ["إجمالي الوارد", formatMoney(sum(currentLedger.filter((x) => x.amount > 0).map((x) => x.amount)))], ["إجمالي الصادر", formatMoney(sum(currentLedger.filter((x) => x.amount < 0).map((x) => -x.amount)))]]} />
      <Panel title={name + " · حركة جديدة"}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع العملية"><SelectInput value={direction} onChange={(e) => setDirection(e.target.value)}><option value="1">إيداع</option><option value="-1">سحب / دفع</option></SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ الحركة</Action></div>
        </form>
      </Panel>
      <Panel title={"كشف حركة " + name}><DataTable headers={["التاريخ", "البيان", "وارد", "صادر", "الرصيد بعد الحركة"]}>
        {currentLedger.map((entry, index) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.text}</td><td>{entry.amount > 0 ? formatMoney(entry.amount) : "—"}</td><td>{entry.amount < 0 ? formatMoney(-entry.amount) : "—"}</td><td>{formatMoney(snapshot.balances[account] - sum(currentLedger.slice(0, index).map((x) => x.amount)))}</td></tr>)}
        {!currentLedger.length && <Empty />}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function ExpensesScreen() {
    const [section, setSection] = useState<"expenses" | "supplierPayments">("expenses");
    const [searchText, setSearchText] = useState("");
    const [kind, setKind] = useState("مصروف");
    const [category, setCategory] = useState("");
    const [account, setAccount] = useState("0");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [payer, setPayer] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("نقدي");
    const [expenseAccountCode, setExpenseAccountCode] = useState(() => snapshot.financeAccounts.find((entry) => entry.active && entry.code.startsWith("5") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active))?.code || "");
    const [treasuryId, setTreasuryId] = useState(() => snapshot.treasuries.find((entry) => entry.active && entry.issue)?.id || "");
    const [taxRate, setTaxRate] = useState("0");
    const [costCenterId, setCostCenterId] = useState("");
    const [expenseFiles, setExpenseFiles] = useState<File[]>([]);
    const [selectedExpenseId, setSelectedExpenseId] = useState("");
    const [date, setDate] = useState(today());
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [supplierId, setSupplierId] = useState("");
    const [supplierAmount, setSupplierAmount] = useState("");
    const [supplierAccount, setSupplierAccount] = useState("0");
    const [supplierDate, setSupplierDate] = useState(today());
    const [supplierNote, setSupplierNote] = useState("");
    const [supplierSearch, setSupplierSearch] = useState("");
    const [busy, setBusy] = useState(false);
"use client";

import SystemAdminScreen from "@/components/system-admin-screen";
import { getUserFacingError } from "@/lib/user-facing-error";
import { printDocument, saveDocumentPdf } from "@/lib/desktop-print";
import DigitalCommerceScreen from "@/components/digital-commerce-screen";
import ClothingCommerceScreen from "@/components/clothing-commerce-screen";
import ManagementWorkspaces from "@/components/management-workspaces-screen";
import ApprovalsScreen from "@/components/approvals-screen";
import SystemSettingsScreen from "@/components/system-settings-screen";
import HrmsScreen from "@/components/hrms-screen";
import BusinessSystemsScreen from "@/components/business-systems-screen";
import LocalUsersScreen from "@/components/local-users-screen";
import DataImportScreen from "@/components/data-import-screen";
import LocalBackupScreen from "@/components/local-backup-screen";
import NotesScreen from "@/components/notes-screen";
import InvoiceManagementScreen from "@/components/invoice-management-screen";
import type { AuthSession } from "@/lib/local-db";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type ButtonHTMLAttributes, Fragment, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import {
  formatMoney, getAvailableReturnQuantity, getItemStock,
  type ShopSnapshot, type ShopItem, type Branch, type InvoiceLine, type InvoiceDoc, type SalesQuote, type PurchaseOrder, type PartyAttachment
} from "@/lib/shop-data";

type Props = {
  page: string;
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
  userRole?: string;
  username?: string;
  authSession?: AuthSession;
  onAuthSessionUpdate?: (session: AuthSession) => void;
  onNavigate?: (page: string) => void;
  allowedSystemKeys?: string[];
  allowedPages?: string[];
  textOverrides?: Record<string, string>;
};

const PageTextOverridesContext = createContext<Record<string, string>>({});
const usePageText = (value: string) => useContext(PageTextOverridesContext)[value] || value;

const ACCOUNTS = ["الخزينة", "البنك", "المحفظة"];
const BUSINESS_SYSTEM_PAGES = ["نظام الكاشير", "نظام إدارة العيادات", "نظام إدارة المدرسين", "نظام إدارة السوبر ماركت", "نظام إدارة المزارع", "نظام إدارة المصانع", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة", "نظام إدارة المطاعم"];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};
function configuredInvoiceCode(snapshot: ShopSnapshot, kind: "sale" | "purchase" | "return", date: string, existingCount: number) {
  const preferences = snapshot.systemSettings.preferences || {};
  const raw = preferences.coding;
  const coding = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const prefix = String(coding.prefix || "INV").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 16) || "INV";
  const length = Math.min(12, Math.max(1, Math.trunc(Number(coding.length) || 6)));
  const configuredSequence = Math.max(1, Math.trunc(Number(coding.sequence) || 1));
  const year = /^\d{4}-/.test(date) ? date.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
  const kindSuffix = kind === "return" ? "-RET" : kind === "purchase" ? "-PUR" : "";
  const codePrefix = prefix + kindSuffix + "-" + year + "-";
  const documentName = kind === "return" ? "مرتجع مبيعات" : kind === "purchase" ? "المشتريات" : "المبيعات";
  // Invoice codes are globally unique across all document types. Include every
  // issued document and every saved draft when choosing the next sequence.
  const usedCodes = [
    ...snapshot.docs.map((doc) => doc.code),
    ...(snapshot.invoiceDrafts || []).map((draft) => draft.code)
  ];
  const usedSequences = usedCodes
    .filter((code) => String(code || "").startsWith(codePrefix))
    .map((code) => Number(String(code).slice(codePrefix.length)))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  const sequence = Math.max(configuredSequence, existingCount + 1, ...usedSequences.map((value) => value + 1));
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
  ]}
];

const CODE39: Record<string, string> = {
  "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000",
  "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101",
  "8": "100100100", "9": "001100100", "*": "010010100"
};
function BarcodePattern({ value }: { value: string }) {
  const sequence = "*" + value.replace(/[^0-9]/g, "") + "*";
  const bars: Array<{ x: number; width: number }> = [];
  let cursor = 10;
  for (const char of sequence) {
    const pattern = CODE39[char] || CODE39["0"];
    [...pattern].forEach((wide, index) => {
      const width = wide === "1" ? 3 : 1;
      if (index % 2 === 0) bars.push({ x: cursor, width });
      cursor += width;
    });
    cursor += 1;
  }
  const totalWidth = cursor + 10;
  return <div className="erp-barcode-lines" role="img" aria-label={"باركود Code 39 " + value}>
    <svg width="100%" height="34" viewBox={"0 0 " + totalWidth + " 40"} preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="0" y="0" width={totalWidth} height="40" fill="#fff" />
      {bars.map((bar, index) => <rect key={index} x={bar.x} y="0" width={bar.width} height="40" fill="#101010" />)}
    </svg>
  </div>;
}

export default function ErpWorkspace({ page, snapshot, onCommit, userRole, username, authSession, onAuthSessionUpdate, onNavigate, allowedSystemKeys, allowedPages, textOverrides = {} }: Props) {
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const activeItems = snapshot.items.filter((item) => !item.off);
  const activeParties = snapshot.parties.filter((party) => !party.off);
  const activeSellers = snapshot.sellers.filter((seller) => !seller.off);
  const preferences = snapshot.systemSettings.preferences || {};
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

  const customPartyFields = Array.isArray(preferences.customFields)
    ? preferences.customFields as Array<{ id: string; name: string; entity: string; type: string; required: boolean }>
    : [];  const run = async (type: string, payload: Record<string, unknown>): Promise<boolean> => {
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
    const [search, setSearch] = useState("");
    const deferredSearch = useDeferredValue(search);
    const [newCategoryName, setNewCategoryName] = useState("");
    const [showCategoryCreator, setShowCategoryCreator] = useState(false);
    const categories = useMemo(() => categoriesFor(snapshot), [snapshot.categories, snapshot.items]);
    const blank = (): Omit<ShopItem, "id"> => ({
      code: "", n: "", bar: "", cat: "", unit: "قطعة", cost: 0, price: 0, min: 0, minimumSalePrice: 0, kind: "stock", components: [],
      stock: Object.fromEntries(snapshot.branches.map((branch) => [branch.id, 0])),
      variants: []
    });
    const [form, setForm] = useState<ShopItem | Omit<ShopItem, "id">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const itemSearchIndex = useMemo(() => snapshot.items.map((item) => ({
      item,
      searchText: (item.code + item.n + item.bar + item.cat + (item.variants || []).map((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model, variant.season].join(" ")).join(" ")).toLowerCase()
    })), [snapshot.items]);
    const searchTerm = deferredSearch.trim().toLowerCase();
    const visible = useMemo(() => searchTerm
      ? itemSearchIndex.filter((entry) => entry.searchText.includes(searchTerm)).map((entry) => entry.item)
      : snapshot.items,
      [itemSearchIndex, searchTerm, snapshot.items]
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
      if (await run("category.save", { name })) {
        set("cat", name);
        setNewCategoryName("");
        setShowCategoryCreator(false);
      }
    };
    const variants = form.variants || [];
    const components = form.components || [];
    const componentCandidates = useMemo(() => snapshot.items.filter((item) => !item.off && item.id !== editing && item.kind !== "service" && item.kind !== "composite"), [snapshot.items, editing]);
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
        stock: form.stock || {}
      };
      if (!(await run("item.save", { item }))) return;
      setForm(blank());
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
          <Field label="كود المنتج"><TextInput value={form.code} onChange={(e) => set("code", e.target.value)} required /></Field>
          <Field label="اسم المنتج"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="الباركود (أرقام)"><TextInput value={form.bar} onChange={(e) => set("bar", e.target.value)} inputMode="numeric" required={form.kind !== "service"} /></Field>
          <Field label="نوع المنتج"><SelectInput value={form.kind || "stock"} onChange={(e) => set("kind", e.target.value)}><option value="stock">منتج مخزني</option><option value="service">خدمة غير مخزنية</option><option value="composite">منتج مجمع</option></SelectInput></Field>
          <Field label="القسم">
            <div className="item-category-controls">
              <SelectInput value={form.cat} onChange={(e) => set("cat", e.target.value)}>
                <option value="">بدون قسم</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </SelectInput>
              <Action kind="secondary" type="button" onClick={() => setShowCategoryCreator((value) => !value)}>＋ إضافة قسم</Action>
            </div>
          </Field>
          {showCategoryCreator && <div className="item-category-create">
            <Field label="اسم القسم الجديد"><TextInput value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="مثال: الجبن" /></Field>
            <Action type="button" onClick={() => void addCategory()}>حفظ القسم</Action>
            <Action kind="secondary" type="button" onClick={() => { setShowCategoryCreator(false); setNewCategoryName(""); }}>إلغاء</Action>
          </div>}
          <Field label="الوحدة"><TextInput value={form.unit} onChange={(e) => set("unit", e.target.value)} /></Field>
          <Field label="سعر الشراء"><TextInput type="number" min="0" step="0.01" value={form.cost} onChange={(e) => set("cost", Number(e.target.value))} /></Field>
          <Field label="سعر البيع"><TextInput type="number" min="0" step="0.01" value={form.price} onChange={(e) => set("price", Number(e.target.value))} /></Field>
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
              <Field label="باركود المتغير"><TextInput value={variant.bar} onChange={(event) => updateVariant(index, "bar", event.target.value)} inputMode="numeric" required /></Field>
              <Field label="سعر الشراء"><TextInput type="number" min="0" step="0.01" value={variant.cost} onChange={(event) => updateVariant(index, "cost", Number(event.target.value))} /></Field>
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
        <div className="erp-toolbar"><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اكتب كلمة البحث..." /></Field></div>
        <DataTable headers={["الكود", "المنتج", "النوع", "القسم", "المتغيرات", "سعر الشراء", "سعر البيع", "المخزون", "الإجراءات"]}>
          {visible.map((item) => <tr key={item.id}>
            <td>{item.code}</td><td>{item.n}</td><td>{item.kind === "service" ? "خدمة" : item.kind === "composite" ? "منتج مجمع" : "مخزني"}</td><td>{item.cat || "—"}</td>
            <td>{item.kind === "composite" ? (item.components?.length || 0) + " مكوّن" : item.variants?.length ? item.variants.length + " متغير" : "—"}</td>
            <td>{formatMoney(item.cost)}</td><td>{formatMoney(item.price)}</td><td>{getItemStock(item)}</td>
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
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [kind, setKind] = useState("1");
    const [opening, setOpening] = useState("0");
    const [creditLimit, setCreditLimit] = useState("");
    const [customValues, setCustomValues] = useState<Record<string, string>>({});
    const [responsibleUserId, setResponsibleUserId] = useState("");
    const partyFields = customPartyFields.filter((field) => field.entity === (kind === "1" ? "العملاء" : "الموردون"));
    const visible = snapshot.parties.filter((party) => (party.n + party.phone).toLowerCase().includes(search.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!name.trim()) return feedback("اكتب اسم الحساب.");
      const party = { id: editing, n: name.trim(), phone, c: Number(kind), branchId: snapshot.parties.find((entry) => entry.id === editing)?.branchId || activeBranches[0]?.id || "", customData: customValues, ...(kind === "1" && creditLimit.trim() ? { creditLimit: Number(creditLimit) } : { creditLimit: undefined }), ...(enableResponsibleEmployee && responsibleUserId ? { responsibleUserId } : {}), ...(!editing || allowEditCustomerAccount ? { bal: Number(opening) || 0 } : {}) };
      if (!(await run("party.save", { party }))) return;
      setEditing(null); setName(""); setPhone(""); setOpening("0"); setCreditLimit(""); setCustomValues({}); setResponsibleUserId("");
    };
    return <>
      <SummaryCards items={[["عدد العملاء", activeParties.filter((p) => p.c === 1).length], ["عدد الموردين", activeParties.filter((p) => p.c === 0).length], ["مستحقات العملاء", formatMoney(customerDue)], ["مستحقات الموردين", formatMoney(supplierDue)]]} />
      <Panel title="إضافة / تعديل عميل أو مورد">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الاسم"><TextInput value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="النوع"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)} disabled={Boolean(editing)}><option value="1">عميل</option><option value="0">مورد</option></SelectInput></Field>
          <Field label="رصيد افتتاحي"><TextInput type="number" value={opening} onChange={(e) => setOpening(e.target.value)} disabled={Boolean(editing) && !allowEditCustomerAccount} /></Field>
          {kind === "1" && <Field label="حد ائتمان العميل (اتركه فارغًا بلا حد)"><TextInput type="number" min="0" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} placeholder="بدون حد ائتماني" /></Field>}
          {enableResponsibleEmployee && <Field label="الموظف المسؤول"><SelectInput value={responsibleUserId} onChange={(e) => setResponsibleUserId(e.target.value)}><option value="">بدون موظف مسؤول</option>{snapshot.users.filter((user) => !user.off).map((user) => <option key={user.id} value={user.id}>{user.n}</option>)}</SelectInput></Field>}
          {partyFields.map((field) => <Field key={field.id} label={field.name}><TextInput type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(e) => setCustomValues((old) => ({ ...old, [field.id]: e.target.value }))} required={field.required} /></Field>)}
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ الحساب"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setName(""); setPhone(""); setOpening("0"); setCreditLimit(""); setCustomValues({}); setResponsibleUserId(""); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title="العملاء والموردون" hint={visible.length + " حساب"}>
        <Field label="بحث"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم أو هاتف" /></Field>
        <DataTable headers={["الاسم", "النوع", "الهاتف", "الرصيد", "حد الائتمان", "الحالة", "إجراءات"]}>
          {visible.map((party) => <tr key={party.id}>
            <td>{party.n}</td><td>{party.c ? "عميل" : "مورد"}</td><td>{party.phone || "—"}</td><td>{formatMoney(party.bal)}</td><td>{party.c === 1 && party.creditLimit !== undefined ? formatMoney(party.creditLimit) : "—"}</td>
            <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
            <td className="erp-actions">
              <Action kind="secondary" onClick={() => { setEditing(party.id); setName(party.n); setPhone(party.phone); setKind(String(party.c)); setCustomValues(party.customData || {}); setOpening(String(party.bal || 0)); setCreditLimit(party.creditLimit === undefined ? "" : String(party.creditLimit)); setResponsibleUserId(party.responsibleUserId || ""); }}>تعديل</Action>
              <Action kind={party.off ? "secondary" : "danger"} onClick={() => run("party.toggle", { partyId: party.id, off: !party.off })}>{party.off ? "تفعيل" : "إيقاف"}</Action>
            </td>
          </tr>)}
          {!visible.length && <Empty />}
        </DataTable>
      </Panel>
    </>;
  }

  function SupplierAddScreen() {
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
    const customFields = customPartyFields.filter((field) => field.entity === "الموردون");
    const [saving, setSaving] = useState(false);
    const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const reset = () => {
      setDraft(blank()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setFiles([]); setContacts([]); setCustomValues({});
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
          c: 0, bal: Number(draft.opening) || 0, branchId: activeBranches[0]?.id || "", code: draft.code.trim(),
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
    return <Panel title="إضافة مورد" hint="إدخال بيانات المورد وحفظها محليًا">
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
            <Field label="ملاحظات"><textarea className="supplier-textarea" value={draft.notes} onChange={(event) => set("notes", event.target.value)} /></Field>
            {customFields.map((field) => <Field key={field.id} label={field.name}><TextInput type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(event) => setCustomValues((old) => ({ ...old, [field.id]: event.target.value }))} required={field.required} /></Field>)}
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
    </Panel>;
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
    const customFields = customPartyFields.filter((field) => field.entity === "العملاء");
    const [customerSearch, setCustomerSearch] = useState("");
    const [customerStatus, setCustomerStatus] = useState("all");
    const [customerPage, setCustomerPage] = useState(1);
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
      if (!window.confirm("حذف العميل نهائيًا: " + party.n + "؟ لا يمكن التراجع عن هذا الإجراء.")) return;
      await run("party.delete", { partyId: party.id });
    };
    const [saving, setSaving] = useState(false);
    const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const reset = () => {
      setDraft(blank()); setCodeEditable(false); setShowPhone(true); setShowEmail(true);
      setShowAddress(true); setFiles([]); setContacts([]); setCustomValues({});
    };
    const readFile = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!draft.name.trim()) return feedback("اسم العميل مطلوب.", "error");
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
    <Panel title="إضافة عميل" hint="إدخال بيانات العميل وحفظها محليًا">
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
            {customFields.map((field) => <Field key={field.id} label={field.name}><TextInput type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : field.type === "بريد إلكتروني" ? "email" : "text"} value={customValues[field.id] || ""} onChange={(event) => setCustomValues((old) => ({ ...old, [field.id]: event.target.value }))} required={field.required} /></Field>)}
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
    </Panel>
    <Panel title="قائمة العملاء" hint={filteredCustomers.length.toLocaleString("ar-EG") + " عميل"}>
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
          <td>{formatMoney(party.bal)}</td>
          <td><span className="erp-tag">{party.off ? "موقوف" : "نشط"}</span></td>
          <td className="erp-actions">
            <Action kind="danger" onClick={() => void removeCustomer(party)}>حذف نهائي</Action>
          </td>
        </tr>)}
        {!visibleCustomers.length && <Empty />}
      </DataTable>
      <div className="erp-form-actions">
        <span className="erp-muted">عرض {visibleCustomers.length.toLocaleString("ar-EG")} من {filteredCustomers.length.toLocaleString("ar-EG")} عميل — 7 عملاء كحد أقصى في الصفحة.</span>
        <Action kind="secondary" type="button" disabled={customerPage <= 1} onClick={() => setCustomerPage((page) => Math.max(1, page - 1))}>السابق</Action>
        <span className="erp-muted">صفحة {customerPage.toLocaleString("ar-EG")} من {customerPageCount.toLocaleString("ar-EG")}</span>
        <Action kind="secondary" type="button" disabled={customerPage >= customerPageCount} onClick={() => setCustomerPage((page) => Math.min(customerPageCount, page + 1))}>التالي</Action>
      </div>
    </Panel>
    </>;
  }

  function InvoiceScreen({ name }: { name: string }) {
    const isSaleInvoice = name === "المبيعات" || name === "مرتجع مبيعات";
    const isReturnInvoice = name === "مرتجع مبيعات" || name === "مرتجع مشتريات";
    const editablePrice = isSaleInvoice ? canEditSalePrice : canEditPurchasePrice;
    const getInvoiceCode = (date: string) => isReturnInvoice ? getReturnCode(date) : configuredInvoiceCode(
      snapshot,
      name === "المشتريات" ? "purchase" : "sale",
      date,
      snapshot.docs.filter((doc) => doc.name === name || doc.originalName === name).length +
        snapshot.invoiceDrafts.filter((draft) => draft.name === name).length
    );
    const getReturnCode = (date: string) => configuredInvoiceCode(
      snapshot,
      "return",
      date,
      snapshot.docs.filter((doc) =>
        doc.name === "مرتجع مبيعات" || doc.name === "مرتجع مشتريات" ||
        doc.originalName === "مرتجع مبيعات" || doc.originalName === "مرتجع مشتريات"
      ).length +
        snapshot.invoiceDrafts.filter((draft) =>
          draft.name === "مرتجع مبيعات" || draft.name === "مرتجع مشتريات"
        ).length
    );
    return <InvoiceManagementScreen
      name={name as "المبيعات" | "المشتريات" | "مرتجع مبيعات" | "مرتجع مشتريات"}
      snapshot={snapshot}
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
    />;
  }

  function PurchaseOrderScreen() {
    type DraftLine = { itemId: string; variantId: string; description: string; quantity: string; price: string; discount: string; discountType: "p" | "v"; tax: string; taxId: string; taxIncluded: boolean };
    const configuredTaxes = Array.isArray(preferences.taxRates) ? preferences.taxRates as Array<{id:string;name:string;rate:number;included:boolean}> : [];
    const purchaseSettings = preferences.purchases && typeof preferences.purchases === "object" ? preferences.purchases as Record<string, unknown> : {};
    const defaultTaxId = String((preferences.inventory && typeof preferences.inventory === "object" ? (preferences.inventory as Record<string, unknown>).defaultTaxId : "") || "");
    const defaultTax = configuredTaxes.find((tax) => tax.id === defaultTaxId);
    const blankLine = (): DraftLine => ({ itemId: activeItems[0]?.id || "", variantId: "", description: activeItems[0]?.n || "", quantity: "1", price: String(activeItems[0]?.cost || 0), discount: "0", discountType: "p", tax: String(defaultTax?.rate || 0), taxId: defaultTax?.id || "", taxIncluded: Boolean(defaultTax?.included) });
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingId, setEditingId] = useState("");
    const [partyId, setPartyId] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [date, setDate] = useState(today());
    const [code, setCode] = useState("");
    const [editingCode, setEditingCode] = useState(false);
    const [lines, setLines] = useState<DraftLine[]>([blankLine()]);
    const [invoiceDiscount, setInvoiceDiscount] = useState("0");
    const [invoiceDiscountType, setInvoiceDiscountType] = useState<"p" | "v">("p");
    const [notes, setNotes] = useState("");
    const [attachments, setAttachments] = useState<PurchaseOrder["attachments"]>([]);
    const [tab, setTab] = useState<"discount" | "store">("discount");
    const [saving, setSaving] = useState(false);
    const [receivingId, setReceivingId] = useState("");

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
      setLines([blankLine()]); setInvoiceDiscount("0"); setInvoiceDiscountType("p"); setNotes(""); setAttachments([]);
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
      setInvoiceDiscountType(order.invoiceDiscountType); setNotes(order.notes || ""); setAttachments(order.attachments || []);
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
      if (!lines.length || lines.some((line) => !line.itemId || Number(line.quantity) <= 0 || Number(line.price) < 0 || (activeItems.find((item) => item.id === line.itemId)?.variants?.length && !line.variantId))) return feedback("راجع المنتجات والكميات والأسعار وحدد المقاس واللون للمنتجات التي لها متغيرات.", "error");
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
        invoiceDiscountType, total: Math.round(total * 100) / 100, notes, attachments, status,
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
        <div className="rrr-invoice-table-wrap">
          <table className="rrr-invoice-table">
            <thead><tr><th>الإجراءات</th><th>الحالة</th><th>التاريخ</th><th>الإجمالي</th><th>رقم الطلب / المورد</th></tr></thead>
            <tbody>
              {snapshot.purchaseOrders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((order) => {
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
            <Panel title="بنود طلب الشراء">
              <div className="erp-purchase-lines"><DataTable headers={["المنتج *", "المقاس / اللون", "الوصف", "الكمية", "السعر", "الخصم", "الضريبة", "الإجمالي", ""]}>
                {lines.map((line, index) => {
                  return <tr key={index}>
                    <td><SelectInput value={line.itemId} onChange={(e) => { const selected = activeItems.find((entry) => entry.id === e.target.value); const firstVariant = selected?.variants?.find((variant) => !variant.off); updateLine(index, { itemId: e.target.value, variantId: firstVariant?.id || "", description: selected?.n || "", price: String(firstVariant?.cost ?? selected?.cost ?? 0) }); }}><option value="">اختر منتجًا</option>{activeItems.map((entry) => <option key={entry.id} value={entry.id}>{entry.n} · {entry.code}</option>)}</SelectInput></td>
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
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [quoteCode, setQuoteCode] = useState("");
    const [quoteDate, setQuoteDate] = useState(today());
    const [validUntil, setValidUntil] = useState("");
    const [notes, setNotes] = useState("");
    const [discountPercent, setDiscountPercent] = useState("0");
    const [bottomTab, setBottomTab] = useState<"discount" | "warehouse">("discount");
    const [warehouseMode, setWarehouseMode] = useState<"single" | "per-item">("single");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [price, setPrice] = useState("");
    const [lineDescription, setLineDescription] = useState("");
    const [lineDiscount, setLineDiscount] = useState("0");
    const [lineDiscountType, setLineDiscountType] = useState<"p" | "v">("p");
    const [lineTaxId, setLineTaxId] = useState(defaultQuoteTaxId);
    const [lineBranchId, setLineBranchId] = useState(activeBranches[0]?.id || "");
    const [cart, setCart] = useState<InvoiceLine[]>([]);
    const [attachments, setAttachments] = useState<QuoteAttachment[]>([]);
    const [invoicePay, setInvoicePay] = useState("-1");
    const [invoiceDate, setInvoiceDate] = useState(today());

    const selected = snapshot.quotes.find((quote) => quote.id === selectedId) || null;
    const activeCustomer = activeParties.filter((party) => party.c === 1);
    const currentItem = activeItems.find((item) => item.id === itemId);
    const currentVariant = currentItem?.variants?.find((variant) => variant.id === variantId && !variant.off);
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
      const searchable = [quote.code, party?.n || "", quote.status, quote.invoiceRef || ""].join(" ").toLowerCase();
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
      setValidUntil(""); setNotes(""); setDiscountPercent("0"); setBottomTab("discount"); setWarehouseMode("single");
      setItemId(activeItems[0]?.id || ""); setVariantId(""); setQuantity("1"); setPrice(""); setLineDescription("");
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
      setValidUntil(quote.validUntil || ""); setNotes(quote.notes || "");
      setDiscountPercent(String(baseAfterLineDiscount > 0 ? Math.round((globalDiscount / baseAfterLineDiscount) * 10000) / 100 : 0));
      setBottomTab("discount"); setWarehouseMode(quote.warehouseMode || (quote.cart.some((line) => line.branchId && line.branchId !== quote.branchId) ? "per-item" : "single"));
      setCart(quote.cart.map((line) => ({ ...line })));
      setAttachments(Array.isArray(quote.attachments) ? quote.attachments.map((file) => ({ ...file })) : []);
      setItemId(activeItems[0]?.id || ""); setVariantId(""); setQuantity("1"); setPrice(""); setLineDescription("");
      setLineDiscount("0"); setLineDiscountType("p"); setLineTaxId(defaultQuoteTaxId); setLineBranchId(quote.branchId);
      setMode("edit"); setActionMenuId("");
    };
    const addLine = () => {
      if (!itemId || !currentItem) return feedback("اختر المنتج أولًا.", "error");
      if (currentItem.variants?.length && !currentVariant) return feedback("اختر المقاس واللون للمنتج أولًا.", "error");
      const q = Number(quantity);
      const p = canEditSalePrice && price.trim() ? Number(price) : Number(currentVariant?.price ?? currentItem.price ?? 0);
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
        cost: Number(currentVariant?.cost ?? currentItem.cost ?? 0),
        description: lineDescription.trim() || currentItem.n,
        unit: currentItem.unit || "—",
        discount: canApplyQuoteItemDiscount ? rawLineDiscount : 0,
        discountType: lineDiscountType,
        taxId: selectedTax?.id || "",
        taxRate: Number(selectedTax?.rate || 0),
        taxIncluded: Boolean(selectedTax?.included),
        branchId: selectedBranchId
      };
      const rowKey = (line: InvoiceLine) =>
        line.itemId + "::" + String(line.variantId || "") + "::" + String(line.branchId || branchId);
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
      setSelectedId(quote.id); setInvoiceDate(today()); setInvoicePay("-1"); setMode("convert"); setActionMenuId("");
    };
    const convertToInvoice = async () => {
      if (!selected || selected.invoiceRef || !["مفتوح", "أمر بيع"].includes(selected.status)) return feedback("عرض السعر غير متاح للتحويل.", "error");
      const ok = await run("quote.convert", { quoteId: selected.id, invoiceDate, pay: Number(invoicePay) });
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
      <div className="quote-items-section">
        <div className="quote-section-heading"><b>بنود عرض السعر</b><span>{cart.length} بند</span></div>
        <div className="quote-add-line quote-add-line--extended">
          <label className="quote-field"><span>المنتج</span><select value={itemId} onChange={(event) => { setItemId(event.target.value); setVariantId(""); setPrice(""); }}>
            <option value="">اختر منتجًا مسجلًا</option>{activeItems.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.n}</option>)}
          </select></label>
          {currentItem?.variants?.length ? <label className="quote-field"><span>المقاس واللون / المتغير</span><select value={variantId} onChange={(event) => { setVariantId(event.target.value); setPrice(""); }}>
            <option value="">اختر المتغير</option>{currentItem.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</option>)}
          </select></label> : null}
          {warehouseMode === "per-item" && <label className="quote-field"><span>المستودع</span><select value={lineBranchId} onChange={(event) => setLineBranchId(event.target.value)}>
            {activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
          </select></label>}
          <label className="quote-field"><span>الوصف</span><input value={lineDescription} onChange={(event) => setLineDescription(event.target.value)} placeholder={currentItem?.n || "وصف البند"} /></label>
          <label className="quote-field quote-quantity-field"><span>الكمية</span><input type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="quote-field quote-price-field"><span>السعر</span><input type="number" min="0" step="0.01" value={price} placeholder={String(currentVariant?.price ?? currentItem?.price ?? "")} disabled={!canEditSalePrice} onChange={(event) => setPrice(event.target.value)} /></label>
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
              return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + String(line.branchId || branchId)}>
                <td>{item?.n || "منتج غير موجود"}{variant ? <small className="quote-row-subtext">{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")}</small> : null}</td>
                {warehouseMode === "per-item" && <td><select className="quote-inline-select" value={line.branchId || branchId} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, branchId: event.target.value } : entry))}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></td>}
                <td><input className="quote-inline-description" value={line.description || item?.n || ""} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, description: event.target.value } : entry))} /></td>
                <td><input className="quote-inline-number" type="number" min="0.01" step="0.01" value={line.q} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, q: Number(event.target.value) || 0 } : entry))} /></td>
                <td><input className="quote-inline-description" aria-label="الوحدة" value={line.unit || item?.unit || "—"} onChange={(event) => setCart((old) => old.map((entry, at) => at === index ? { ...entry, unit: event.target.value } : entry))} /></td>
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
      <div className="quote-items-section"><div className="quote-section-heading"><b>بنود الفاتورة التي سيتم إنشاؤها</b><span>{selected.cart.length} بند</span></div>
        <div className="quote-items-table-wrap"><table className="quote-items-table"><thead><tr><th>المنتج</th><th>المستودع</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
          <tbody>{selected.cart.map((line, index) => {
            const item = lineItem(line); const variant = lineVariant(line);
            return <tr key={line.itemId + index}>
              <td>{item?.n || "منتج محذوف"}{variant ? " · " + [variant.color, variant.size, variant.model].filter(Boolean).join(" · ") : ""}</td>
              <td>{branchName(String(line.branchId || selected.branchId))}</td>
              <td>{line.q}</td><td>{formatMoney(line.p)}</td><td>{formatMoney(line.q * line.p)}</td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
      <div className="quote-totals">
        <div><span>الخصم</span><b>{formatMoney(selected.disc)}</b></div>
        <div><span>الضريبة</span><b>{formatMoney(selected.taxAmount || 0)}</b></div>
        <div className="quote-grand-total"><span>الإجمالي النهائي</span><strong>{formatMoney(selected.total)}</strong></div>
      </div>
      <p className="quote-convert-note">لن يتم ترحيل المخزون أو الحسابات عند حفظ عرض السعر أو أمر البيع. عند تأكيد إصدار الفاتورة سيتم تمرير المستند عبر دورة المبيعات والمخزون والقيود المحاسبية الحالية، مرة واحدة فقط.</p>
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
    const [date, setDate] = useState(today());
    const [partyId, setPartyId] = useState("");
    const [methodId, setMethodId] = useState(
      paymentMethodsForUI.find((method) => method.id === defaultPaymentName || method.name === defaultPaymentName)?.id ||
      paymentMethodsForUI[0]?.id || "cash"
    );
    const [type, setType] = useState<"قبض" | "صرف">("قبض");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [saving, setSaving] = useState(false);
    const [isDraggingFiles, setIsDraggingFiles] = useState(false);
    const [linkedRows, setLinkedRows] = useState<LinkedRow[]>([]);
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
    const selectedTreasury = selectedMethod?.treasuryId
      ? snapshot.treasuries.find((entry) => entry.id === selectedMethod.treasuryId && entry.active)
      : undefined;
    const accountNames = ["الخزينة", "البنك", "المحفظة"];
    const customerVouchers = snapshot.vouchers
      .filter((voucher) => voucher.type === "قبض من عميل" || voucher.type === "رد لعميل")
      .slice()
      .sort((left, right) => String(right.createdAt || right.date).localeCompare(String(left.createdAt || left.date)));
    const selectedVoucher = customerVouchers.find((voucher) => voucher.id === selectedId);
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
      setType("قبض");
      setAmount("");
      setNote("");
      setFiles([]);
      setSaving(false);
      setIsDraggingFiles(false);
      setLinkedRows([]);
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
      setLinkedRows(type === "قبض" ? distribute(nextPartyId, value) : []);
    };
    const handleAmountChange = (raw: string) => {
      setAmount(raw);
      setLinkedRows(type === "قبض" && partyId ? distribute(partyId, Number(raw) || 0) : []);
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
          paymentMethodId: selectedMethod.id,
          methodName: selectedMethod.name,
          treasuryId: selectedMethod.treasuryId || "",
          treasuryName: selectedTreasury?.name || "",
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
            <select value={methodId} onChange={(event) => setMethodId(event.target.value)} required>
              {paymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
            </select>
          </label>
          <div className="payment-field"><span>الخزينة / الحساب المرتبط</span><div className="payment-readonly-number">{selectedTreasury?.name || accountNames[selectedAccount] || "—"}</div></div>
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
        <div className="payment-section-heading"><b>ربط الفواتير بالدفعة</b><span>الفواتير الفعلية المفتوحة لهذا العميل، مرتبة من الأقدم</span></div>
        {renderAllocationRows()}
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
      </div>}
    </section>;
  }


    function PosScreen() {
    type Payment = { account: number; amount: number };
    type Cart = { id: string; partyId: string; lines: InvoiceLine[]; discount: number; discountApprovedBy?: string; payments: Payment[] };
    const blank = (): Cart => ({ id: makeId(), partyId: activeParties.find((x) => x.c === 1)?.id || "", lines: [], discount: 0, payments: [] });
    const [carts, setCarts] = useState<Cart[]>([blank()]);
    const [at, setAt] = useState(0);
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const deferredSearch = useDeferredValue(search);
    const [category, setCategory] = useState("");
    const [selected, setSelected] = useState(0);
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [payOpen, setPayOpen] = useState(false);
    const [receiptId, setReceiptId] = useState("");
    const [receiptDraft, setReceiptDraft] = useState<InvoiceDoc | null>(null);
    const [returnId, setReturnId] = useState("");
    const [returnReason, setReturnReason] = useState("مرتجع من نقاط البيع");
    const cart = carts[at] || carts[0];
    const update = (patch: Partial<Cart>) => setCarts((old) => old.map((x, i) => i === at ? { ...x, ...patch } : x));
    const customer = activeParties.find((x) => x.id === cart.partyId && x.c === 1);
    const subtotal = sum(cart.lines.map((x) => x.q * x.p));
    const total = Math.max(0, Math.round((subtotal - cart.discount) * 100) / 100);
    const paid = sum(cart.payments.map((x) => x.amount));
    const cash = sum(cart.payments.filter((x) => x.account === 0).map((x) => x.amount));
    const productSearchIndex = useMemo(() => activeItems.map((item) => ({
      item,
      searchText: (item.n + item.code + item.bar + (item.variants || []).map((variant) => [variant.code, variant.bar, variant.color, variant.size, variant.model].join(" ")).join(" ")).toLowerCase()
    })), [activeItems]);
    const productSearchTerm = deferredSearch.trim().toLowerCase();
    const products = useMemo(() => productSearchIndex
      .filter((entry) => (!category || String(entry.item.cat || "").trim().toLocaleLowerCase() === category.trim().toLocaleLowerCase()) && (!productSearchTerm || entry.searchText.includes(productSearchTerm)))
      .map((entry) => entry.item), [productSearchIndex, category, productSearchTerm]);
    const categories = useMemo(() => Array.from(new Set(activeItems.map((item) => String(item.cat || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ar")), [activeItems]);
    const invoices = useMemo(() => snapshot.docs.filter((x) => x.name === "المبيعات" || x.name === "مرتجع مبيعات"), [snapshot.docs]);
    const activeShift = snapshot.cashierShifts.find((shift) => shift.cashier === username && shift.branchId === branchId && shift.status === "مفتوحة");
    const receipt = receiptDraft?.id === receiptId ? receiptDraft : snapshot.docs.find((x) => x.id === receiptId);
    const receiptBranch = receipt ? snapshot.branches.find((entry) => entry.id === receipt.branchId) : undefined;
    const receiptHeaderLines = receipt ? [
      snapshot.name,
      [receiptBranch?.n, receiptBranch?.address].filter(Boolean).join(" · "),
      [receiptBranch?.phone, receiptBranch?.tax ? "الرقم الضريبي: " + receiptBranch.tax : ""].filter(Boolean).join(" · ")
    ].filter((line) => Boolean(line.trim())) : [];
    const receiptSubtotal = receipt ? sum(receipt.cart.map((line) => Number(line.q || 0) * Number(line.p || 0))) : 0;
    const receiptPaid = receipt ? Math.min(Number(receipt.total || 0), Math.max(0, Number(receipt.paidAmount ?? (receipt.pay === -1 ? 0 : receipt.total)))) : 0;
    const receiptDue = receipt ? Math.max(0, Number(receipt.total || 0) - receiptPaid) : 0;
    const receiptFormatMoney = (amount: number) => Number(amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const receiptPaymentNames = receipt ? Array.from(new Set((receipt.paymentParts || [])
      .filter((part) => Number(part.amount || 0) > 0)
      .map((part) => paymentMethodsForUI.find((method) => resolvePaymentAccount(method) === part.account)?.name || ["الخزينة", "البنك", "المحفظة"][part.account] || "غير محدد"))) : [];
    const receiptPaymentMethod = receiptPaymentNames.length
      ? receiptPaymentNames.join("، ")
      : receipt?.pay === -1 ? "آجل"
      : receipt?.pay !== null && receipt?.pay !== undefined ? ["الخزينة", "البنك", "المحفظة"][receipt.pay] || "غير محدد"
      : "غير محدد";
    const addItem = (item: ShopItem, variant?: NonNullable<ShopItem["variants"]>[number]) => {
      const variantId = variant?.id;
      const currentQuantity = cart.lines.filter((line) => line.itemId === item.id && String(line.variantId || "") === String(variantId || "")).reduce((sum, line) => sum + line.q, 0);
      const available = variant ? Number(variant.stock[branchId] || 0) : Number(item.stock[branchId] || 0);
      if (item.kind !== "service" && available <= currentQuantity) return feedback("الكمية غير متاحة لهذا المقاس واللون في الفرع المحدد.", "error");
      const basePrice = variant?.price ?? item.price;
      const todayKey = today();
      const promotion = snapshot.clothingPromotions.filter((offer) => offer.active && offer.startsAt <= todayKey && offer.endsAt >= todayKey &&
        (offer.target === "all" || (offer.target === "category" && offer.targetId === item.cat) || (offer.target === "item" && offer.targetId === item.id)))
        .sort((a, b) => (b.kind === "p" ? basePrice * b.value / 100 : b.value) - (a.kind === "p" ? basePrice * a.value / 100 : a.value))[0];
      const salePrice = promotion ? Math.max(0, basePrice - (promotion.kind === "p" ? basePrice * promotion.value / 100 : promotion.value)) : basePrice;
      const index = cart.lines.findIndex((line) => line.itemId === item.id && String(line.variantId || "") === String(variantId || ""));
      const lines = cart.lines.slice();
      if (index >= 0) lines[index] = { ...lines[index], q: lines[index].q + 1 };
      else lines.push({ itemId: item.id, ...(variantId ? { variantId } : {}), q: 1, p: salePrice, cost: variant?.cost ?? item.cost });
      update({ lines }); setSelected(index >= 0 ? index : lines.length - 1);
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
      const otherQuantity = cart.lines.filter((entry, index) => index !== selected && entry.itemId === line.itemId && String(entry.variantId || "") === String(line.variantId || "")).reduce((sum, entry) => sum + entry.q, 0);
      if (field === "q" && item?.kind !== "service" && value + otherQuantity > available) return feedback("الكمية أكبر من المخزون المتاح لهذا المتغير.", "error");
      update({ lines: cart.lines.map((x, i) => i === selected ? { ...x, [field]: value } : x) });
    };
    const confirmSale = async () => {
      if (!cart.lines.length || !customer) return feedback("أضف منتجاتًا واختر العميل.", "error");
      if (!activeShift) return feedback("افتح وردية للكاشير في الفرع المحدد قبل تسجيل البيع.", "error");
      if (total <= 0) return feedback("إجمالي الفاتورة يجب أن يكون أكبر من صفر.", "error");
      if (!canApplyInvoiceDiscount && cart.discount > 0) return feedback("خصم الفاتورة معطل حسب إعدادات المبيعات.", "error");
      if (cart.discount < 0 || cart.discount > subtotal) return feedback("الخصم غير صحيح.", "error");
      if (cart.payments.some((x) => !Number.isFinite(x.amount) || x.amount < 0)) return feedback("راجع مبالغ الدفع.", "error");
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
        id: makeId(), code: configuredInvoiceCode(snapshot, "sale", today(), snapshot.docs.filter((x) => x.name === "المبيعات").length),
        name: "المبيعات", partyId: cart.partyId, branchId, cart: cart.lines, disc: cart.discount, total,
        refId: null, sellerId: null, pay: due > 0 ? -1 : (payments.find((x) => x.amount > 0)?.account ?? -1),
        paidAmount: paidTotal, paymentParts: payments.filter((x) => x.amount > 0), discountApprovedBy: cart.discountApprovedBy,
        shiftId: activeShift?.id, cashier: username || "غير محدد",
        date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString()
      };
      if (!(await run("invoice.create", { invoice, autoCode: true }))) return;
      setReceiptDraft(invoice);
      setReceiptId(invoice.id);
      setCarts((old) => old.map((x, i) => i === at ? blank() : x));
      setPayOpen(false);
      feedback("تم تسجيل فاتورة البيع وتحديث المخزون والحسابات.");
    };
    const doReturn = async () => {
      const doc = snapshot.docs.find((x) => x.id === returnId);
      if (!doc) return;
      if (!returnReason.trim()) return feedback("اكتب سبب المرتجع.", "error");
      const lines = doc.cart.map((x) => ({ ...x, q: getAvailableReturnQuantity(snapshot, doc.id, x.itemId, x.variantId) })).filter((x) => x.q > 0);
      if (!lines.length) return feedback("لا توجد كمية متبقية قابلة للإرجاع.", "error");
      const gross = sum(lines.map((x) => x.q * x.p));
      const originalGross = sum(doc.cart.map((x) => x.q * x.p));
      const discount = originalGross ? Math.min(gross, doc.disc * gross / originalGross) : 0;
      const taxAmount = originalGross ? Math.round((Number(doc.taxAmount || 0) * gross / originalGross) * 100) / 100 : 0;
      if (!window.confirm("تأكيد إرجاع الكميات المتبقية من الفاتورة؟")) return;
      if (await run("invoice.create", { autoCode: true, invoice: {
        id: makeId(), code: configuredInvoiceCode(snapshot, "return", today(), invoices.filter((x) => x.name === "مرتجع مبيعات").length),
        name: "مرتجع مبيعات", partyId: doc.partyId, branchId: doc.branchId || branchId, cart: lines,
        disc: discount, taxAmount, total: Math.round((gross - discount + taxAmount) * 100) / 100, refId: doc.id,
        sellerId: doc.sellerId || null, pay: doc.pay ?? -1, reason: returnReason.trim(),
        shiftId: doc.shiftId, cashier: doc.cashier,
        date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString()
      } })) setReturnId("");
    };
    const openPay = () => {
      if (!cart.lines.length) return feedback("أضف منتجاتًا للسلة أولًا.", "error");
      setPayOpen(true);
      if (!cart.payments.length) update({ payments: [{ account: defaultPaymentAccount, amount: total }] });
    };
    const addPay = (account: number) => update({ payments: [...cart.payments, { account, amount: Math.max(0, total - paid) }] });
    return <div className="pos-shell">
      <style>{".pos-shell{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:12px;min-height:calc(100vh - 170px)}.pos-main,.pos-side{background:var(--erp-card,#fff);border:1px solid var(--erp-line,#e5e7eb);border-radius:12px;min-width:0;overflow:hidden}.pos-main{display:flex;flex-direction:column}.pos-tabs,.pos-cart-tabs{display:flex;gap:6px;flex-wrap:wrap;padding:10px;background:var(--erp-soft,#f4f6fb)}.pos-tabs button,.pos-cart-tabs button,.pos-chip{border:1px solid var(--erp-line,#e5e7eb);border-radius:8px;padding:8px 12px;background:var(--erp-card,#fff);cursor:pointer}.pos-tabs button.active,.pos-cart-tabs button.active{background:var(--erp-primary,#4f46e5);color:#fff}.pos-content{padding:12px;overflow:auto;flex:1}.pos-toolbar{display:grid;grid-template-columns:1fr 190px;gap:8px}.pos-products{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:9px;margin-top:12px}.pos-product{border:1px solid var(--erp-line,#e5e7eb);border-radius:10px;padding:12px;text-align:right;background:var(--erp-card,#fff);cursor:pointer;display:grid;gap:6px}.pos-product:disabled{opacity:.45;cursor:not-allowed}.pos-product strong{color:var(--erp-primary,#4f46e5)}.pos-categories{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.pos-chip.active{background:var(--erp-soft,#eef2ff);border-color:var(--erp-primary,#4f46e5)}.pos-side{display:flex;flex-direction:column}.pos-cart-list{padding:8px;overflow:auto;flex:1;min-height:170px}.pos-line{display:grid;grid-template-columns:1fr auto;gap:8px;padding:10px;border-bottom:1px solid var(--erp-line,#e5e7eb);cursor:pointer}.pos-line.active{background:var(--erp-soft,#eef2ff)}.pos-line small{display:block;color:var(--erp-muted,#667085);margin-top:4px}.pos-actions{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;padding:8px}.pos-actions button{padding:8px 3px}.pos-total{display:flex;justify-content:space-between;padding:9px 12px;border-top:1px solid var(--erp-line,#e5e7eb)}.pos-pay{margin:8px;background:#16a34a;color:white;border:0;border-radius:9px;padding:14px;font-weight:700;font-size:17px;cursor:pointer}.pos-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.pos-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border-bottom:1px solid var(--erp-line,#e5e7eb)}.pos-modal{position:fixed;z-index:1000;inset:0;background:#0008;display:flex;align-items:flex-start;justify-content:center;padding:24px;overflow:auto}.pos-dialog{width:min(760px,100%);background:var(--erp-card,#fff);color:var(--erp-text,#202938);border-radius:12px;padding:18px;box-shadow:0 15px 50px #0003}.pos-payment{display:grid;grid-template-columns:1fr 160px 70px;gap:8px;align-items:center;margin:8px 0}.pos-receipt{max-width:360px;margin:auto;background:#fff;color:#111;padding:18px;font-size:13px}.pos-receipt table{width:100%;border-collapse:collapse}.pos-receipt td,.pos-receipt th{border-bottom:1px solid #ddd;padding:6px 3px;text-align:right}.pos-muted{color:var(--erp-muted,#667085)}@media(max-width:850px){.pos-shell{grid-template-columns:1fr}.pos-toolbar{grid-template-columns:1fr}}@media print{body *{visibility:hidden!important}.pos-receipt-sheet,.pos-receipt-sheet *{visibility:visible!important}.pos-receipt-sheet{position:fixed!important;inset:0 auto auto 0!important;width:80mm!important;max-width:80mm!important;margin:0!important;padding:8px!important;box-shadow:none!important}.pos-receipt-toolbar{display:none!important}.pos-receipt-modal,.pos-receipt-dialog,.pos-receipt-stage{position:static!important;display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;background:#fff!important;box-shadow:none!important;overflow:visible!important}}"} </style>
      <div className="pos-main">{!activeShift && <div className="erp-message">لا توجد وردية مفتوحة للكاشير الحالي في هذا الفرع؛ افتح وردية قبل تسجيل أي عملية بيع.</div>}<div className="pos-tabs"><button className={tab === "products" ? "active" : ""} onClick={() => setTab("products")}>المنتجات</button><button className={tab === "customers" ? "active" : ""} onClick={() => setTab("customers")}>العميل</button><button className={tab === "invoices" ? "active" : ""} onClick={() => setTab("invoices")}>الفواتير</button></div>
        <div className="pos-content">
          {tab === "products" && <><div className="pos-toolbar"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { const barcode = search.trim();
                const parent = activeItems.find((x) => x.bar === barcode || x.code.toLowerCase() === barcode.toLowerCase());
                const variantMatch = activeItems.flatMap((item) => (item.variants || []).map((variant) => ({ item, variant }))).find(({ variant }) => variant.bar === barcode || variant.code.toLowerCase() === barcode.toLowerCase());
                if (variantMatch) { addItem(variantMatch.item, variantMatch.variant); setSearch(""); }
                else if (parent) { addItem(parent); setSearch(""); } } }} placeholder="مرر قارئ الباركود أو اكتب الاسم / الكود / الباركود ثم Enter..." /><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></div><div className="pos-categories"><button className={"pos-chip " + (!category ? "active" : "")} onClick={() => setCategory("")}>كل الأقسام</button>{categories.map((x) => <button key={x} className={"pos-chip " + (category === x ? "active" : "")} aria-pressed={category === x} onClick={() => { setCategory(x); setSearch(""); }}>{x} ({activeItems.filter((item) => String(item.cat || "").trim().toLocaleLowerCase() === x.toLocaleLowerCase()).length})</button>)}</div><div className="pos-products">{products.map((item) => <article key={item.id} className="pos-product">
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
            </article>)}{!products.length && <p className="pos-muted">لا توجد منتجات مطابقة.</p>}</div></>}
          {tab === "customers" && <><Field label="العميل"><SelectInput value={cart.partyId} onChange={(e) => update({ partyId: e.target.value })}><option value="">اختر العميل</option>{activeParties.filter((x) => x.c === 1).map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field><div className="pos-row"><span>رصيد العميل</span><b>{formatMoney(customer?.bal || 0)}</b></div></>}
          {tab === "invoices" && <><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث برقم الفاتورة أو العميل..." />{invoices.filter((x) => ((x.code || "") + (activeParties.find((p) => p.id === x.partyId)?.n || "")).toLowerCase().includes(search.toLowerCase())).slice(0,100).map((doc) => <div className="pos-row" key={doc.id}><span><b>{doc.code || "فاتورة"}</b><br/><small>{activeParties.find((x) => x.id === doc.partyId)?.n || "عميل"} · {dateText(doc.date)}</small></span><b>{formatMoney(doc.total)}</b><span><Action kind="secondary" onClick={() => setReceiptId(doc.id)}>عرض</Action>{doc.name === "المبيعات" && <Action kind="danger" onClick={() => setReturnId(doc.id)}>مرتجع</Action>}</span></div>)}</>}
        </div>
      </div>
      <aside className="pos-side"><div className="pos-cart-tabs">{carts.map((x,i) => <button key={x.id} className={i === at ? "active" : ""} onClick={() => { setAt(i); setSelected(0); }}>سلة {i+1}</button>)}<button onClick={() => { setCarts((old) => [...old, blank()]); setAt(carts.length); }}>+</button></div><div className="pos-row"><span>{customer?.n || "اختر عميلًا"}</span><button onClick={() => setTab("customers")}>تغيير العميل</button></div><div className="pos-cart-list">{cart.lines.map((line,i) => <div key={line.itemId} className={"pos-line " + (selected === i ? "active" : "")} onClick={() => setSelected(i)}><span><b>{activeItems.find((x) => x.id === line.itemId)?.n || line.itemId}{(() => { const variant = activeItems.find((x) => x.id === line.itemId)?.variants?.find((entry) => entry.id === line.variantId); return variant ? " · " + variant.color + " · " + variant.size : ""; })()}</b><small>الكمية: {line.q} · السعر: {formatMoney(line.p)}</small></span><b>{formatMoney(line.q*line.p)}</b></div>)}{!cart.lines.length && <p className="pos-muted">السلة فارغة.</p>}</div><div className="pos-actions"><Action kind="secondary" onClick={() => editLine("q")}>الكمية</Action>{canEditSalePrice && <Action kind="secondary" onClick={() => editLine("p")}>السعر</Action>}{canApplyInvoiceDiscount && <Action kind="secondary" onClick={() => { const x = window.prompt("قيمة الخصم", String(cart.discount)); if (x === null) return; const value = Number(x); const limit = Number(snapshot.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10); const manager = ["admin", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(String(userRole || "").toLowerCase()); if (!Number.isFinite(value) || value < 0 || value > subtotal) return feedback("قيمة الخصم غير صحيحة.", "error"); if (subtotal > 0 && value / subtotal * 100 > limit && !manager) return feedback("تجاوزت حد الخصم المسموح للكاشير (" + limit + "%).", "error"); if (subtotal > 0 && value / subtotal * 100 > limit && !window.confirm("تأكيد اعتماد الخصم الاستثنائي؟")) return; update({ discount: value, discountApprovedBy: subtotal > 0 && value / subtotal * 100 > limit ? (username || userRole || "مدير") : "" }); }}>الخصم</Action>}<Action kind="danger" onClick={() => update({ lines: cart.lines.filter((_,i) => i !== selected), payments: [] })}>حذف</Action></div><div className="pos-total"><span>عدد البنود</span><b>{cart.lines.length}</b></div><div className="pos-total"><span>الإجمالي</span><b>{formatMoney(total)}</b></div><button className="pos-pay" onClick={() => { if (!cart.lines.length) return feedback("السلة فارغة."); setPayOpen(true); if (!cart.payments.length) update({ payments: [{account:defaultPaymentAccount,amount:total}] }); }} disabled={!cart.lines.length}>عملية الدفع</button></aside>
      {payOpen && <div className="pos-modal"><div className="pos-dialog"><h2>إتمام عملية البيع</h2><Field label="العميل"><SelectInput value={cart.partyId} onChange={(e) => update({ partyId: e.target.value })}><option value="">اختر العميل</option>{activeParties.filter((x) => x.c === 1).map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field><div className="pos-grid">{paymentMethodsForUI.map((method) => <button key={method.id} onClick={() => update({payments:[...cart.payments,{account:resolvePaymentAccount(method),amount:Math.max(0,total-paid)}]})}>+ {method.name}</button>)}<button onClick={() => update({payments:[]})}>مسح الدفعات</button></div>{cart.payments.map((x,i) => <div className="pos-payment" key={i}><SelectInput value={String(x.account)} onChange={(e) => update({payments:cart.payments.map((v,j)=>j===i?{...v,account:Number(e.target.value)}:v)})}>{paymentMethodsForUI.map((method) => <option key={method.id} value={resolvePaymentAccount(method)}>{method.name}</option>)}</SelectInput><TextInput type="number" min="0" step="0.01" value={x.amount} onChange={(e) => update({payments:cart.payments.map((v,j)=>j===i?{...v,amount:Math.max(0,Number(e.target.value)||0)}:v)})}/><Action kind="danger" onClick={() => update({payments:cart.payments.filter((_,j)=>j!==i)})}>حذف</Action></div>)}<div className="pos-total"><span>الإجمالي</span><b>{formatMoney(total)}</b></div><div className="pos-total"><span>المدفوع</span><b>{formatMoney(paid)}</b></div><div className="pos-total"><span>{paid > total ? "الباقي للعميل" : "المستحق"}</span><b>{formatMoney(Math.abs(total-paid))}</b></div><div className="pos-grid"><Action onClick={confirmSale}>تأكيد الدفع</Action><Action kind="secondary" onClick={() => setPayOpen(false)}>رجوع</Action></div></div></div>}
      {returnId && <div className="pos-modal"><div className="pos-dialog"><h2>مرتجع فاتورة</h2><Field label="سبب المرتجع"><TextInput value={returnReason} onChange={(e) => setReturnReason(e.target.value)}/></Field><p>سيتم إرجاع الكميات المتبقية فقط.</p><div className="pos-grid"><Action kind="danger" onClick={() => void doReturn()}>تأكيد المرتجع</Action><Action kind="secondary" onClick={() => setReturnId("")}>إلغاء</Action></div></div></div>}
      {receipt && <div className="pos-modal pos-receipt-modal">
        <section className="pos-dialog pos-receipt-dialog" role="dialog" aria-modal="true" aria-label="معاينة فاتورة البيع">
          <header className="pos-receipt-toolbar">
            <b>معاينة الفاتورة وتصدير PDF</b>
            <div>
              <button type="button" onClick={() => void printDocument()}>طباعة / حفظ كـ PDF</button>
              <button type="button" className="primary" onClick={() => void saveDocumentPdf()}>تحميل ملف PDF</button>
              <button type="button" onClick={() => setReceiptId("")}>إغلاق</button>
            </div>
          </header>
          <div className="pos-receipt-stage">
            <div className="pos-receipt-sheet" id="posReceiptPdfArea" dir="rtl">
              <div className="pos-receipt-header-lines">
                {receiptHeaderLines.map((line, index) => <div key={index}>{line}</div>)}
              </div>
              <div className="pos-receipt-doc-title">فاتورة ضريبية مبسطة</div>
              <div className="pos-receipt-doc-number" dir="ltr">{receipt.code || receipt.id.slice(0, 12)}</div>
              <div className="pos-receipt-date" dir="ltr">{String(receipt.date || "").replace(/-/g, "/")}</div>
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
                  {Number(receipt.disc || 0) > 0 && <tr><td colSpan={3} className="pos-receipt-summary-label">الخصم</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receipt.disc)}</td></tr>}
                  {Number(receipt.taxAmount || 0) > 0 && <tr><td colSpan={3} className="pos-receipt-summary-label">الضريبة</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(Number(receipt.taxAmount || 0))}</td></tr>}
                  <tr><td colSpan={3} className="pos-receipt-summary-label">الإجمالي (ج.م)</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receipt.total)}</td></tr>
                  <tr><td colSpan={3} className="pos-receipt-summary-label">المدفوع</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptPaid)}</td></tr>
                  <tr className="pos-receipt-summary-last"><td colSpan={3} className="pos-receipt-summary-label">المستحق (ج.م)</td><td className="pos-receipt-summary-value" dir="ltr">{receiptFormatMoney(receiptDue)}</td></tr>
                </tbody>
              </table>
              <div className="pos-receipt-notes-label">ملاحظات</div>
            </div>
          </div>
        </section>
      </div>}
    </div>;
  }

  function VoucherScreen() {
    const [type, setType] = useState("قبض من عميل");
    const [partyId, setPartyId] = useState("");
    const [parts, setParts] = useState(["0", "0", "0"]);
    const [note, setNote] = useState("");
    const kind = type === "صرف لمورد" ? 0 : 1;
    const parties = activeParties.filter((p) => p.c === kind);
    const amount = sum(parts.map(Number));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId || amount <= 0) return feedback("اختر الحساب وأدخل مبلغًا صحيحًا.");
      if (!(await run("voucher.create", { voucher: { id: makeId(), type, partyId, parts: parts.map(Number), note, date: today() } }))) return;
      setParts(["0", "0", "0"]); setNote("");
    };
    return <>
      <SummaryCards items={[
        ["سندات القبض", snapshot.vouchers.filter((x) => x.type === "قبض من عميل" && !x.off).length],
        ["سندات الصرف", snapshot.vouchers.filter((x) => x.type !== "قبض من عميل" && !x.off).length],
        ["إجمالي السند الحالي", formatMoney(amount)]
      ]} />
      <Panel title="سند قبض / صرف">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع السند"><SelectInput value={type} onChange={(e) => { setType(e.target.value); setPartyId(""); }}><option>قبض من عميل</option><option>صرف لمورد</option><option>رد لعميل</option></SelectInput></Field>
          <Field label="العميل / المورد"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر الحساب</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.n} · {formatMoney(p.bal)}</option>)}</SelectInput></Field>
          {ACCOUNTS.map((account, index) => <Field label={account} key={account}><TextInput type="number" min="0" step="0.01" value={parts[index]} onChange={(e) => setParts((old) => old.map((x, i) => i === index ? e.target.value : x))} /></Field>)}
          <Field label="ملاحظات"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">حفظ السند · {formatMoney(amount)}</Action></div>
        </form>
      </Panel>
      <Panel title="السندات المسجلة">
        <DataTable headers={["التاريخ", "النوع", "الحساب", "الخزينة", "البنك", "المحفظة", "الإجمالي"]}>
          {snapshot.vouchers.filter((v) => !v.off).map((v) => <tr key={v.id}><td>{dateText(v.date)}</td><td>{v.type}</td><td>{snapshot.parties.find((p) => p.id === v.partyId)?.n || "—"}</td>{v.parts.map((part, i) => <td key={i}>{formatMoney(part)}</td>)}<td>{formatMoney(sum(v.parts))}</td></tr>)}
          {!snapshot.vouchers.some((v) => !v.off) && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function InventoryScreen() {
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const [categoryName, setCategoryName] = useState("");
    const [editingCategory, setEditingCategory] = useState("");
    const [branchName, setBranchName] = useState("");
    const [branchAddress, setBranchAddress] = useState("");
    const [branchPhone, setBranchPhone] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [countValues, setCountValues] = useState<Record<string, string>>({});
    const [movementType, setMovementType] = useState<"استلام" | "صرف">("استلام");
    const [source, setSource] = useState("");
    const [note, setNote] = useState("");
    const [movementLines, setMovementLines] = useState<Array<{ itemId: string; quantity: string }>>([{ itemId: activeItems.find((item) => item.kind !== "service")?.id || "", quantity: "1" }]);
    const [compositionItemId, setCompositionItemId] = useState(activeItems.find((item) => item.kind === "composite")?.id || "");
    const [compositionQuantity, setCompositionQuantity] = useState("1");
    const [compositionNote, setCompositionNote] = useState("");
    const categories = categoriesFor(snapshot);
    const trackedItems = activeItems.filter((item) => item.kind !== "service");
    const compositeItems = activeItems.filter((item) => item.kind === "composite");
    const selectedComposite = compositeItems.find((item) => item.id === compositionItemId);
    const filtered = activeItems.filter((item) => (item.n + item.code + item.bar + item.cat).toLowerCase().includes(search.toLowerCase()));
    const pending = snapshot.stockRequests.filter((request) => request.status === "في انتظار الإذن");
    const totalUnits = trackedItems.reduce((sum, item) => sum + getItemStock(item), 0);
    const lowItems = trackedItems.filter((item) => getItemStock(item) <= Number(item.min || 0));
    const submitCategory = async (event: FormEvent) => {
      event.preventDefault();
      const name = categoryName.trim();
      if (!name) return feedback("اكتب اسم القسم.", "error");
      if (await run("category.save", { name, previous: editingCategory })) {
        setCategoryName(""); setEditingCategory("");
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
    const tabs = [["products","المنتجات"],["categories","الأقسام"],["composition","التجميع والتفكيك"],["transactions","العمليات"],["requisitions","الأذونات"],["stores","المستودعات"],["takes","الجرد"]];
    return <>
      <SummaryCards items={[[ "عدد المنتجات", activeItems.length ], [ "إجمالي الوحدات", totalUnits ], [ "منتجات منخفضة", lowItems.length ], [ "أذونات معلقة", pending.length ]]} />
      <Panel title="إدارة المخزون" hint="بيانات موحدة مرتبطة بالمنتجات والفروع وحركات المخزون ونقاط البيع">
        <div className="erp-toolbar">{tabs.map(([key, label]) => <Action key={key} type="button" kind={tab === key ? "primary" : "secondary"} onClick={() => setTab(key)}>{label}</Action>)}</div>
        {tab === "products" && <>
          <div className="erp-toolbar"><Field label="بحث بالاسم أو الكود أو الباركود"><TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن منتج..." /></Field></div>
          <DataTable headers={["الكود","المنتج","النوع","القسم","سعر البيع","إجمالي الرصيد","حالة المخزون"]}>
            {filtered.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.n}</td><td>{item.kind === "service" ? "خدمة" : item.kind === "composite" ? "منتج مجمع" : "مخزني"}</td><td>{item.cat || "—"}</td><td>{formatMoney(item.price)}</td><td>{item.kind === "service" ? "—" : getItemStock(item)}</td><td>{item.kind === "service" ? "غير مخزني" : getItemStock(item) <= Number(item.min || 0) ? "منخفض" : "متاح"}</td></tr>)}
            {!filtered.length && <Empty />}
          </DataTable>
        </>}
        {tab === "categories" && <>
          <form className="erp-form-grid" onSubmit={submitCategory}><Field label={editingCategory ? "تعديل اسم القسم" : "اسم القسم الجديد"}><TextInput value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required /></Field><div className="erp-form-actions"><Action type="submit">{editingCategory ? "حفظ التعديل" : "إضافة قسم"}</Action><Action kind="secondary" type="button" onClick={() => { setEditingCategory(""); setCategoryName(""); }}>إلغاء</Action></div></form>
          <DataTable headers={["القسم","عدد المنتجات","الإجراءات"]}>{categories.map((name) => <tr key={name}><td>{name}</td><td>{snapshot.items.filter((item) => item.cat === name && !item.off).length}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditingCategory(name); setCategoryName(name); }}>تعديل</Action><Action kind="danger" onClick={() => run("category.delete", { name })}>حذف</Action></td></tr>)}{!categories.length && <Empty />}</DataTable>
        </>}
        {tab === "transactions" && <DataTable headers={["التاريخ","نوع الحركة","المنتج","المستودع / الفرع","الكمية","البيان"]}>{snapshot.stockLog.map((entry) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.type}</td><td>{snapshot.items.find((item) => item.id === entry.itemId)?.n || "منتج محذوف"}</td><td>{snapshot.branches.find((branch) => branch.id === entry.branchId)?.n || "—"}</td><td className={entry.quantity < 0 ? "erp-danger-text" : "erp-success-text"}>{entry.quantity > 0 ? "+" : ""}{entry.quantity}</td><td>{entry.note || "—"}</td></tr>)}{!snapshot.stockLog.length && <Empty />}</DataTable>}
        {tab === "requisitions" && <>
          <form className="erp-form-grid" onSubmit={submitMovement}>
            <Field label="نوع الإذن"><SelectInput value={movementType} onChange={(event) => setMovementType(event.target.value as "استلام" | "صرف")}><option>استلام</option><option>صرف</option></SelectInput></Field>
            <Field label="المستودع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)}>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
            <Field label="المصدر / المرجع"><TextInput value={source} onChange={(event) => setSource(event.target.value)} required /></Field>
            <Field label="ملاحظات"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
            {movementLines.map((line, index) => <div className="erp-form-grid" key={index}><Field label="المنتج"><SelectInput value={line.itemId} onChange={(event) => setMovementLines((old) => old.map((entry, i) => i === index ? { ...entry, itemId: event.target.value } : entry))}>{trackedItems.map((item) => <option key={item.id} value={item.id}>{item.n} · المتاح {getItemStock(item, branchId)}</option>)}</SelectInput></Field><Field label="الكمية"><TextInput type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => setMovementLines((old) => old.map((entry, i) => i === index ? { ...entry, quantity: event.target.value } : entry))} required /></Field><Action kind="danger" type="button" onClick={() => setMovementLines((old) => old.filter((_, i) => i !== index))}>حذف البند</Action></div>)}
            <div className="erp-form-actions"><Action kind="secondary" type="button" onClick={() => setMovementLines((old) => [...old, { itemId: trackedItems[0]?.id || "", quantity: "1" }])}>＋ إضافة منتج</Action><Action type="submit">إرسال الإذن للمراجعة</Action></div>
          </form>
          <DataTable headers={["التاريخ","النوع","المصدر","المستودع","الحالة","الإجراءات"]}>{snapshot.stockRequests.map((request) => <tr key={request.id}><td>{dateText(request.date)}</td><td>{request.type}</td><td>{request.source}</td><td>{snapshot.branches.find((branch) => branch.id === request.branchId)?.n || "—"}</td><td>{request.status}</td><td className="erp-actions">{request.status === "في انتظار الإذن" && <><Action onClick={() => run("stock.request.approve", { requestId: request.id, decidedBy: username || "" })}>موافقة</Action><Action kind="danger" onClick={() => run("stock.request.reject", { requestId: request.id, decidedBy: username || "", note: window.prompt("سبب الرفض (اختياري):") || "" })}>رفض</Action></>}</td></tr>)}{!snapshot.stockRequests.length && <Empty />}</DataTable>
        </>}
        {tab === "stores" && <>
          <form className="erp-form-grid" onSubmit={saveBranch}><Field label="اسم المستودع / الفرع"><TextInput value={branchName} onChange={(event) => setBranchName(event.target.value)} required /></Field><Field label="العنوان"><TextInput value={branchAddress} onChange={(event) => setBranchAddress(event.target.value)} /></Field><Field label="الهاتف"><TextInput value={branchPhone} onChange={(event) => setBranchPhone(event.target.value)} /></Field><div className="erp-form-actions"><Action type="submit">إضافة مستودع</Action></div></form>
          <DataTable headers={["المستودع","العنوان","الهاتف","عدد المنتجات ذات الرصيد"]}>{activeBranches.map((branch) => <tr key={branch.id}><td>{branch.n}</td><td>{branch.address || "—"}</td><td>{branch.phone || "—"}</td><td>{activeItems.filter((item) => Number(item.stock[branch.id] || 0) > 0).length}</td></tr>)}{!activeBranches.length && <Empty />}</DataTable>
          <p className="erp-muted">المستودعات مرتبطة بسجلات الفروع الحالية؛ أي حركة مخزون تنعكس على رصيد الفرع نفسه.</p>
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
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [quantities, setQuantities] = useState<Record<string, string>>({});
    const [note, setNote] = useState("");
    const title = mode === "opening" ? "مخزون أول المدة" : mode === "set" ? "تسوية سريعة" : mode === "waste" ? "التوالف والهالك" : "جلسة الجرد";
    const canOpen = mode !== "opening" || !snapshot.openedBranches.includes(branchId);
    const countSession = mode === "count" ? snapshot.counts.find((session) => session.branchId === branchId) : undefined;
    const startCount = () => run("stock.count.start", { branchId });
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
          <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => { setBranchId(e.target.value); setQuantities({}); }}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          {mode === "waste" && <Field label="سبب الهالك"><TextInput value={note} onChange={(e) => setNote(e.target.value)} required /></Field>}
        </div>
        {mode === "opening" && !canOpen && <div className="erp-message warning">تم تسجيل مخزون أول المدة لهذا الفرع بالفعل.</div>}
        {mode === "count" && !countSession && <Action onClick={startCount}>＋ بدء جلسة جرد جديدة</Action>}
        {mode === "count" && countSession && <div className="erp-message warning">جلسة جرد مفتوحة منذ {dateText(countSession.openedAt)}. أدخل الكميات ثم احفظ العدّ قبل الاعتماد.</div>}
        {(mode !== "count" || Boolean(countSession)) && canOpen && <>
          <DataTable headers={["المنتج / المتغير", "رصيد النظام", mode === "count" ? "الكمية المعدودة" : "الكمية الجديدة / التالفة", ...(mode === "count" ? ["الفرق"] : [])]}>
            {stockRows.map((row) => {
              const baseline = countSession?.start[row.key] ?? row.current;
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
    const [from, setFrom] = useState(activeBranches[0]?.id || "");
    const [to, setTo] = useState(activeBranches[1]?.id || activeBranches[0]?.id || "");
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [quantity, setQuantity] = useState("1");
    const selected = activeItems.find((x) => x.id === itemId);
    const selectedVariant = selected?.variants?.find((variant) => variant.id === variantId);
    const available = selected?.variants?.length ? Number(selectedVariant?.stock[from] || 0) : selected ? getItemStock(selected, from) : 0;
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (selected?.variants?.length && !selectedVariant) return feedback("اختر المقاس واللون قبل التحويل.", "error");
      await run("transfer.create", { from, to, itemId, ...(variantId ? { variantId } : {}), quantity: Number(quantity) });
    };
    return <>
      <Panel title="تحويل مخزون بين الفروع">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="من فرع"><SelectInput value={from} onChange={(e) => setFrom(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="إلى فرع"><SelectInput value={to} onChange={(e) => setTo(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="المنتج"><SelectInput value={itemId} onChange={(e) => { setItemId(e.target.value); setVariantId(""); }}>{activeItems.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field>
          {selected?.variants?.length ? <Field label="المقاس واللون"><SelectInput value={variantId} onChange={(e) => setVariantId(e.target.value)}><option value="">اختر المتغير</option>{selected.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{variant.color} · {variant.size} · {variant.model || ""} · المتاح {variant.stock[from] || 0}</option>)}</SelectInput></Field> : null}
          <Field label="الكمية"><TextInput type="number" value={quantity} min="0.01" step="0.01" onChange={(e) => setQuantity(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ التحويل</Action><span className="erp-muted">المتاح في الفرع المصدر: {available}</span></div>
        </form>
      </Panel>
      <Panel title="سجل التحويلات"><DataTable headers={["التاريخ", "البيان"]}>{snapshot.moves.filter((m) => m.name === "تحويلات بين الفروع").map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>)}{!snapshot.moves.some((m) => m.name === "تحويلات بين الفروع") && <Empty />}</DataTable></Panel>
      {messageBox()}
    </>;
  }

  function AccountScreen({ account, name }: { account: number; name: string }) {
    const [direction, setDirection] = useState("1");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const currentLedger = snapshot.ledger.filter((entry) => entry.a === account);
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("account.adjust", { account, amount: Number(amount), direction: Number(direction), note }))) return;
      setAmount(""); setNote("");
    };
    return <>
      <SummaryCards items={[["الرصيد الحالي", formatMoney(snapshot.balances[account])], ["عدد الحركات", currentLedger.length], ["إجمالي الوارد", formatMoney(sum(currentLedger.filter((x) => x.amount > 0).map((x) => x.amount)))], ["إجمالي الصادر", formatMoney(sum(currentLedger.filter((x) => x.amount < 0).map((x) => -x.amount)))]]} />
      <Panel title={name + " · حركة جديدة"}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="نوع العملية"><SelectInput value={direction} onChange={(e) => setDirection(e.target.value)}><option value="1">إيداع</option><option value="-1">سحب / دفع</option></SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="البيان"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ الحركة</Action></div>
        </form>
      </Panel>
      <Panel title={"كشف حركة " + name}><DataTable headers={["التاريخ", "البيان", "وارد", "صادر", "الرصيد بعد الحركة"]}>
        {currentLedger.map((entry, index) => <tr key={entry.id}><td>{dateText(entry.date)}</td><td>{entry.text}</td><td>{entry.amount > 0 ? formatMoney(entry.amount) : "—"}</td><td>{entry.amount < 0 ? formatMoney(-entry.amount) : "—"}</td><td>{formatMoney(snapshot.balances[account] - sum(currentLedger.slice(0, index).map((x) => x.amount)))}</td></tr>)}
        {!currentLedger.length && <Empty />}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function ExpensesScreen() {
    const [section, setSection] = useState<"expenses" | "supplierPayments">("expenses");
    const [searchText, setSearchText] = useState("");
    const [kind, setKind] = useState("مصروف");
    const [category, setCategory] = useState("");
    const [account, setAccount] = useState("0");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [payer, setPayer] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("نقدي");
    const [expenseAccountCode, setExpenseAccountCode] = useState(() => snapshot.financeAccounts.find((entry) => entry.active && entry.code.startsWith("5") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active))?.code || "");
    const [treasuryId, setTreasuryId] = useState(() => snapshot.treasuries.find((entry) => entry.active && entry.issue)?.id || "");
    const [taxRate, setTaxRate] = useState("0");
    const [costCenterId, setCostCenterId] = useState("");
    const [expenseFiles, setExpenseFiles] = useState<File[]>([]);
    const [selectedExpenseId, setSelectedExpenseId] = useState("");
    const [date, setDate] = useState(today());
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [supplierId, setSupplierId] = useState("");
    const [supplierAmount, setSupplierAmount] = useState("");
    const [supplierAccount, setSupplierAccount] = useState("0");
    const [supplierDate, setSupplierDate] = useState(today());
    const [supplierNote, setSupplierNote] = useState("");
    const [supplierSearch, setSupplierSearch] = useState("");
    const [busy, setBusy] = useState(false);
    const readExpenseFile = (file: File) => new Promise<{ name: string; type: string; size: number; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: String(reader.result || "") });
      reader.onerror = () => reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
    const suppliers = activeParties.filter((party) => party.c === 0);
    const expenseAccounts = snapshot.financeAccounts.filter((entry) => entry.active && entry.code.startsWith("5") && !snapshot.financeAccounts.some((child) => child.parent === entry.code && child.active));
    const issueTreasuries = snapshot.treasuries.filter((entry) => entry.active && entry.issue);
    const selectedExpense = snapshot.expenses.find((entry) => entry.id === selectedExpenseId);
    const selectedExpenseJournal = selectedExpense ? snapshot.journalEntries.find((entry) => entry.id === "expense-journal:" + selectedExpense.id) : undefined;
    const entries = snapshot.expenses.filter((entry) =>
      (!from || entry.date >= from) && (!to || entry.date <= to) &&
      [entry.category, entry.note, entry.payer || "", entry.paymentMethod || ""].join(" ").toLowerCase().includes(searchText.trim().toLowerCase())
    ).slice().sort((left, right) => right.date.localeCompare(left.date));
    const vouchers = snapshot.vouchers.filter((voucher) =>
      voucher.type === "صرف لمورد" &&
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
      if (kind === "مصروف" && !expenseAccounts.some((entry) => entry.code === expenseAccountCode)) return feedback("اختر حساب المصروف من شجرة الحسابات.", "error");
      const treasury = issueTreasuries.find((entry) => entry.id === treasuryId);
      if (!treasury) return feedback("الرجاء تحديد الخزنة أو الحساب البنكي.", "error");
      if (expenseFiles.some((file) => file.size > 2 * 1024 * 1024) || expenseFiles.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) return feedback("الحد الأقصى للمرفق الواحد 2 ميجابايت وإجمالي المرفقات 5 ميجابايت.", "error");
      const accountIndex = treasury.code === "1102" ? 1 : treasury.code === "1103" ? 2 : 0;
      let attachments: Array<{name:string;type:string;size:number;dataUrl:string}> = [];
      try { attachments = await Promise.all(expenseFiles.map(readExpenseFile)); }
      catch (error) { return feedback(getUserFacingError(error, "تعذر قراءة المرفقات."), "error"); }
      if (!(await run("expense.create", {
        kind, category, account: accountIndex, amount: Number(amount), note,
        date, payer: payer.trim(), paymentMethod, createdBy: username || "",
        accountCode: kind === "مصروف" ? expenseAccountCode : undefined,
        treasuryId, taxRate: Number(taxRate), costCenterId, attachments
      }))) return;
      setAmount(""); setNote(""); setPayer(""); setCategory(""); setDate(today()); setExpenseFiles([]); setTaxRate("0"); setCostCenterId("");
    };
    const requestApproval = async () => {
      const value = Number(amount);
      if (kind !== "مصروف" || !category.trim() || !Number.isFinite(value) || value <= 0) return feedback("طلبات الاعتماد متاحة للمصروفات؛ أدخل بندًا ومبلغًا صحيحًا.", "error");
      if (!(await run("approval.submit", { approval: {
        id: makeId(), kind: "مصروف", category: category.trim(), amount: value, account: Number(account),
        note: note.trim(), requestedBy: username || "", requestedAt: new Date().toISOString()
      } }))) return;
      setAmount(""); setNote("");
    };
    const saveSupplierPayment = async (event: FormEvent) => {
      event.preventDefault();
      const value = Number(supplierAmount);
      if (!supplierId || !suppliers.some((party) => party.id === supplierId)) return feedback("اختر موردًا نشطًا.", "error");
      if (!Number.isFinite(value) || value <= 0 || !supplierDate) return feedback("أدخل مبلغًا وتاريخًا صحيحين لمدفوعات المورد.", "error");
      const selectedAccount = Number(supplierAccount);
      if (!Number.isInteger(selectedAccount) || selectedAccount < 0 || selectedAccount > 2) return feedback("اختر حساب صرف صحيحًا.", "error");
      const parts = [0, 0, 0];
      parts[selectedAccount] = value;
      setBusy(true);
      try {
        const saved = await run("voucher.create", { voucher: {
          id: makeId(), type: "صرف لمورد", partyId: supplierId, parts,
          note: supplierNote.trim(), date: supplierDate,
          methodName: ["نقدي", "تحويل بنكي", "محفظة إلكترونية"][selectedAccount],
          createdBy: username || "", createdAt: new Date().toISOString()
        } });
        if (!saved) return;
        setSupplierId(""); setSupplierAmount(""); setSupplierNote(""); setSupplierDate(today());
        feedback("تم تسجيل سند صرف المورد وتحديث رصيد المورد والحساب والقيد المحاسبي.");
      } finally {
        setBusy(false);
      }
    };
    const cancelSupplierPayment = async (voucher: ShopSnapshot["vouchers"][number]) => {
      if (voucher.off || voucher.cancelledAt) return;
      const label = voucher.code || voucher.id.slice(-8);
      if (!window.confirm("إلغاء سند الصرف " + label + " وعكس أثره على رصيد المورد والحساب والقيد المحاسبي؟")) return;
      await run("voucher.cancel", { voucherId: voucher.id, cancelledBy: username || "" });
    };
    return <>
      <div className="erp-finance-tabs">
        <button type="button" className={section === "expenses" ? "active" : ""} onClick={() => setSection("expenses")}>المصروفات والإيرادات</button>
        <button type="button" className={section === "supplierPayments" ? "active" : ""} onClick={() => setSection("supplierPayments")}>مدفوعات الموردين</button>
      </div>
      {section === "expenses" ? <>
        <SummaryCards items={[
          ["إجمالي المصروفات", formatMoney(expensesTotal)],
          ["إجمالي الإيرادات", formatMoney(incomeTotal)],
          ["الصافي", formatMoney(incomeTotal - expensesTotal)],
          ["عدد الحركات", entries.length]
        ]} />
        <Panel title="تسجيل مصروف أو إيراد" hint="يحفظ المصروف أو الإيراد في سجل الحركة ويُرحّل قيده للحسابات تلقائيًا.">
          <form className="erp-form-grid" onSubmit={save}>
            <Field label="نوع الحركة"><SelectInput value={kind} onChange={(event) => setKind(event.target.value)}><option>مصروف</option><option>إيراد</option></SelectInput></Field>
            <Field label="بند المصروف / الإيراد"><TextInput value={category} onChange={(event) => setCategory(event.target.value)} placeholder="اكتب بند الحركة" required /></Field>
            <Field label="التاريخ"><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
            {kind === "مصروف" && <Field label="الدافع / الجهة"><TextInput value={payer} onChange={(event) => setPayer(event.target.value)} required /></Field>}
            <Field label="الخزنة / الحساب البنكي"><SelectInput value={treasuryId} onChange={(event) => { const value = event.target.value; setTreasuryId(value); const selected = issueTreasuries.find((entry) => entry.id === value); const index = selected?.code === "1102" ? 1 : selected?.code === "1103" ? 2 : 0; setAccount(String(index)); setPaymentMethod(index === 1 ? "تحويل بنكي" : index === 2 ? "محفظة إلكترونية" : "نقدي"); }} required><option value="">اختر الخزنة أو البنك</option>{issueTreasuries.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.code}</option>)}</SelectInput></Field>
            {kind === "مصروف" && <Field label="حساب المصروف من شجرة الحسابات"><SelectInput value={expenseAccountCode} onChange={(event) => setExpenseAccountCode(event.target.value)} required><option value="">اختر حساب المصروف</option>{expenseAccounts.map((entry) => <option key={entry.code} value={entry.code}>{entry.code} · {entry.name}</option>)}</SelectInput></Field>}
            <Field label="المبلغ قبل الضريبة"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field>
            <Field label="الضريبة"><SelectInput value={taxRate} onChange={(event) => setTaxRate(event.target.value)}><option value="0">بدون ضرائب</option><option value="5">5%</option><option value="14">14%</option><option value="15">15%</option></SelectInput></Field>
            <Field label="مركز التكلفة"><SelectInput value={costCenterId} onChange={(event) => setCostCenterId(event.target.value)}><option value="">بدون مركز تكلفة</option>{snapshot.costCenters.filter((entry) => entry.active).map((entry) => <option key={entry.id} value={entry.id}>{entry.code} · {entry.name}</option>)}</SelectInput></Field>
            <Field label="الوصف"><TextInput value={note} onChange={(event) => setNote(event.target.value)} /></Field>
            <Field label="المرفقات"><div className="erp-upload"><label>إرفاق فاتورة أو إيصال<input type="file" multiple onChange={(event) => { setExpenseFiles((old) => [...old, ...Array.from(event.target.files || [])]); event.currentTarget.value = ""; }} /></label>{expenseFiles.map((file, index) => <div key={file.name + index}>{file.name}<Action type="button" kind="danger" onClick={() => setExpenseFiles((old) => old.filter((_, at) => at !== index))}>حذف</Action></div>)}</div></Field>
            <div className="erp-form-actions"><Action type="submit">تسجيل الحركة</Action>{kind === "مصروف" && <Action kind="secondary" type="button" onClick={() => void requestApproval()}>إرسال للموافقة</Action>}</div>
          </form>
        </Panel>
        <Panel title="سجل المصروفات والإيرادات">
          <div className="erp-form-grid">
            <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
            <Field label="بحث بالبند أو الدافع أو البيان"><TextInput value={searchText} onChange={(event) => setSearchText(event.target.value)} /></Field>
          </div>
          <DataTable headers={["التاريخ", "النوع", "البند", "الدافع", "الخزنة", "الحساب المحاسبي", "المبلغ", "الإجمالي", "الحالة", "إجراءات"]}>
            {entries.map((entry) => <tr key={entry.id}>
              <td>{dateText(entry.date)}</td><td>{entry.kind}</td><td>{entry.category}</td>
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
          ["عدد سندات الصرف", vouchers.length],
          ["إجمالي المدفوعات", formatMoney(sum(vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt).map((voucher) => sum(voucher.parts.map(Number)))))],
          ["موردون تم الدفع لهم", new Set(vouchers.filter((voucher) => !voucher.off && !voucher.cancelledAt).map((voucher) => voucher.partyId)).size]
        ]} />
        <Panel title="تسجيل مدفوعات مورد" hint="يُحدّث رصيد المورد والحساب المحدد، ويحفظ سند الصرف وقيده المحاسبي في نفس العملية.">
          <form className="erp-form-grid" onSubmit={saveSupplierPayment}>
            <Field label="المورد"><SelectInput value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required><option value="">اختر المورد</option>{suppliers.map((party) => <option key={party.id} value={party.id}>{party.n} · الرصيد {formatMoney(party.bal)}</option>)}</SelectInput></Field>
            <Field label="التاريخ"><TextInput type="date" value={supplierDate} onChange={(event) => setSupplierDate(event.target.value)} required /></Field>
            <Field label="طريقة الدفع / الحساب"><SelectInput value={supplierAccount} onChange={(event) => setSupplierAccount(event.target.value)}><option value="0">نقدي · الخزينة</option><option value="1">تحويل بنكي</option><option value="2">محفظة إلكترونية</option></SelectInput></Field>
            <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={supplierAmount} onChange={(event) => setSupplierAmount(event.target.value)} required /></Field>
            <Field label="البيان"><TextInput value={supplierNote} onChange={(event) => setSupplierNote(event.target.value)} /></Field>
            <div className="erp-form-actions"><Action type="submit" disabled={busy}>حفظ سند الصرف</Action></div>
          </form>
        </Panel>
        <Panel title="مدفوعات الموردين المسجلة">
          <div className="erp-form-grid">
            <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
            <Field label="بحث برقم السند أو المورد أو البيان"><TextInput value={supplierSearch} onChange={(event) => setSupplierSearch(event.target.value)} /></Field>
          </div>
          <DataTable headers={["سند الصرف", "المورد", "التاريخ", "الخزينة", "البنك", "المحفظة", "الإجمالي", "الحالة", "الإجراء"]}>
            {vouchers.map((voucher) => <tr key={voucher.id}>
              <td>{voucher.code || voucher.id.slice(-8)}</td>
              <td>{snapshot.parties.find((party) => party.id === voucher.partyId)?.n || "مورد غير موجود"}</td>
              <td>{dateText(voucher.date)}</td>
              {voucher.parts.map((part, index) => <td key={index}>{formatMoney(Number(part || 0))}</td>)}
              <td>{formatMoney(sum(voucher.parts.map(Number)))}</td>
              <td>{voucher.cancelledAt || voucher.off ? "ملغي" : "تمت"}</td>
              <td>{!voucher.off && !voucher.cancelledAt ? <Action type="button" kind="danger" onClick={() => void cancelSupplierPayment(voucher)}>إلغاء وعكس</Action> : "—"}</td>
            </tr>)}
            {!vouchers.length && <Empty>لا توجد مدفوعات موردين مسجلة تطابق البحث والفترة.</Empty>}
          </DataTable>
        </Panel>
      </>}
      {selectedExpense && <div className="erp-modal-backdrop"><div className="erp-modal" role="dialog" aria-modal="true" aria-label="عرض سند الصرف">
        <div id="expenseVoucherPrintArea" dir="rtl" style={{background:"#fff",color:"#111",padding:24,borderRadius:10}}>
          <h2 style={{textAlign:"center"}}>سند صرف مالي</h2>
          <p style={{textAlign:"center"}}>رقم السند: {selectedExpense.id.slice(-8)}</p>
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
    const [number, setNumber] = useState("");
    const [partyId, setPartyId] = useState("");
    const [amount, setAmount] = useState("");
    const [due, setDue] = useState(today());
    const [direction, setDirection] = useState("in");
    const [account, setAccount] = useState("1");
    const parties = activeParties.filter((p) => p.c === (direction === "in" ? 1 : 0));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!partyId || !number.trim()) return feedback("أكمل رقم الشيك والحساب.");
      if (!(await run("check.create", { check: { id: makeId(), no: number, partyId, amount: Number(amount), due, direction, status: "منتظر" } }))) return;
      setNumber(""); setAmount("");
    };
    const pending = snapshot.checks.filter((c) => c.status === "منتظر");
    const status = async (checkId: string, value: string) => run("check.status", { checkId, status: value, account: Number(account) });
    return <>
      <SummaryCards items={[
        ["شيكات منتظرة", pending.length],
        ["متأخرة", pending.filter((c) => c.due < today()).length],
        ["تستحق اليوم", pending.filter((c) => c.due === today()).length],
        ["خلال 7 أيام", pending.filter((c) => c.due > today() && c.due <= new Date(Date.now() + 7 * 86400000).toLocaleDateString("en-CA")).length]
      ]} />
      <Panel title="تسجيل شيك">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="اتجاه الشيك"><SelectInput value={direction} onChange={(e) => { setDirection(e.target.value); setPartyId(""); }}><option value="in">وارد من عميل</option><option value="out">صادر لمورد</option></SelectInput></Field>
          <Field label="رقم الشيك"><TextInput value={number} onChange={(e) => setNumber(e.target.value)} required /></Field>
          <Field label="العميل / المورد"><SelectInput value={partyId} onChange={(e) => setPartyId(e.target.value)} required><option value="">اختر الحساب</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.n}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="تاريخ الاستحقاق"><TextInput type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></Field>
          <div className="erp-form-actions"><Action type="submit">تسجيل الشيك</Action></div>
        </form>
      </Panel>
      <Panel title="الشيكات المسجلة">
        <div className="erp-toolbar"><Field label="حساب الصرف / الإيداع"><SelectInput value={account} onChange={(e) => setAccount(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field></div>
        <DataTable headers={["رقم الشيك", "الطرف", "الاتجاه", "المبلغ", "الاستحقاق", "الحالة", "إجراءات"]}>
          {snapshot.checks.map((c) => <tr key={c.id}><td>{c.no}</td><td>{snapshot.parties.find((p) => p.id === c.partyId)?.n || "—"}</td><td>{c.direction === "in" ? "وارد" : "صادر"}</td><td>{formatMoney(c.amount)}</td><td>{dateText(c.due)}</td><td><span className="erp-tag">{c.status}</span></td><td className="erp-actions">{c.status === "منتظر" && <><Action kind="secondary" onClick={() => status(c.id, "تم الصرف")}>تم الصرف</Action><Action kind="danger" onClick={() => status(c.id, "مرتد")}>مرتد</Action></>}</td></tr>)}
          {!snapshot.checks.length && <Empty />}
        </DataTable>
      </Panel>
      {messageBox()}
    </>;
  }

  function BankMatchScreen() {
    const [date, setDate] = useState(today());
    const [statement, setStatement] = useState("");
    const sorted = snapshot.matches;
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("bank.match", { date, statement: Number(statement) }))) return;
      setStatement("");
    };
    return <>
      <SummaryCards items={[["رصيد البنك", formatMoney(snapshot.balances[1])], ["عدد المطابقات", sorted.length], ["آخر مطابقة", sorted[0] ? dateText(sorted[0].date) : "—"]]} />
      <Panel title="مطابقة كشف البنك">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="تاريخ المطابقة"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="رصيد كشف البنك"><TextInput type="number" step="0.01" value={statement} onChange={(e) => setStatement(e.target.value)} required /></Field>
          <div className="erp-form-actions"><Action type="submit">طابق واحفظ</Action></div>
        </form>
      </Panel>
      <Panel title="نتائج المطابقة"><DataTable headers={["التاريخ", "كشف البنك", "رصيد الدفاتر", "الفرق", "الحالة"]}>
        {sorted.map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{formatMoney(m.statement)}</td><td>{formatMoney(m.book)}</td><td>{formatMoney(m.statement - m.book)}</td><td><span className="erp-tag">{Math.abs(m.statement - m.book) < 0.01 ? "مطابق" : "يوجد فرق"}</span></td></tr>)}
        {!sorted.length && <Empty />}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function MoneyTransferScreen() {
    const [from, setFrom] = useState("0");
    const [to, setTo] = useState("1");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("money.transfer", { from: Number(from), to: Number(to), amount: Number(amount), note }))) return;
      setAmount(""); setNote("");
    };
    return <>
      <SummaryCards items={ACCOUNTS.map((name, i): [string, string] => [name, formatMoney(snapshot.balances[i])])} />
      <Panel title="تحويل بين الحسابات">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="من حساب"><SelectInput value={from} onChange={(e) => setFrom(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field>
          <Field label="إلى حساب"><SelectInput value={to} onChange={(e) => setTo(e.target.value)}>{ACCOUNTS.map((n, i) => <option key={n} value={i}>{n}</option>)}</SelectInput></Field>
          <Field label="المبلغ"><TextInput type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="ملاحظات"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تنفيذ التحويل</Action></div>
        </form>
      </Panel>
      <Panel title="حركات التحويل المالي"><DataTable headers={["التاريخ", "البيان"]}>{snapshot.moves.filter((m) => m.name === "التحويلات المالية").map((m) => <tr key={m.id}><td>{dateText(m.date)}</td><td>{m.text}</td></tr>)}{!snapshot.moves.some((m) => m.name === "التحويلات المالية") && <Empty />}</DataTable></Panel>
      {messageBox()}
    </>;
  }

  function BranchesScreen() {
    const blank = (): Omit<Branch, "id" | "key"> => ({ n: "", phone: "", activity: "", address: "", register: "", tax: "", email: "" });
    const [form, setForm] = useState<Branch | Omit<Branch, "id" | "key">>(blank());
    const [editing, setEditing] = useState<string | null>(null);
    const set = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (!form.n.trim()) return feedback("اسم الفرع مطلوب.");
      if (!(await run("branch.save", { branch: { ...form, id: editing || makeId(), key: editing ? (form as Branch).key : makeId() } }))) return;
      setForm(blank()); setEditing(null);
    };
    return <>
      <Panel title="بيانات الفرع">
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="اسم الفرع"><TextInput value={form.n} onChange={(e) => set("n", e.target.value)} required /></Field>
          <Field label="الهاتف"><TextInput value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="نوع النشاط"><TextInput value={form.activity || ""} onChange={(e) => set("activity", e.target.value)} /></Field>
          <Field label="العنوان"><TextInput value={form.address || ""} onChange={(e) => set("address", e.target.value)} /></Field>
          <Field label="السجل التجاري"><TextInput value={form.register || ""} onChange={(e) => set("register", e.target.value)} /></Field>
          <Field label="الرقم الضريبي"><TextInput value={form.tax || ""} onChange={(e) => set("tax", e.target.value)} /></Field>
          <Field label="البريد"><TextInput type="email" value={form.email || ""} onChange={(e) => set("email", e.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديلات" : "إضافة فرع"}</Action><Action kind="secondary" type="button" onClick={() => { setForm(blank()); setEditing(null); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title="الفروع"><DataTable headers={["الفرع", "الهاتف", "العنوان", "الحالة", "الإجراءات"]}>
        {snapshot.branches.map((branch) => <tr key={branch.id}><td>{branch.n}{branch.primary ? " · رئيسي" : ""}</td><td>{branch.phone || "—"}</td><td>{branch.address || "—"}</td><td>{branch.off ? "موقوف" : "نشط"}</td><td className="erp-actions"><Action kind="secondary" onClick={() => { setEditing(branch.id); setForm({ ...branch }); }}>تعديل</Action>{!branch.primary && <Action kind="danger" onClick={() => run("branch.toggle", { branchId: branch.id, off: !branch.off })}>{branch.off ? "تفعيل" : "إيقاف"}</Action>}</td></tr>)}
      </DataTable></Panel>
      {messageBox()}
    </>;
  }

  function CrudPeopleScreen({ mode }: { mode: "users" | "sellers" }) {
    const isUser = mode === "users";
    const [editing, setEditing] = useState<string | null>(null);
    const [n, setN] = useState("");
    const [user, setUser] = useState("");
    const [code, setCode] = useState("");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [role, setRole] = useState("كاشير");
    const [rate, setRate] = useState("0");
    const [searchText, setSearchText] = useState("");
    const list = isUser ? snapshot.users : snapshot.sellers;
    const visible = list.filter((x) => (x.n + ("role" in x ? x.user : x.code)).toLowerCase().includes(searchText.toLowerCase()));
    const save = async (event: FormEvent) => {
      event.preventDefault();
      if (isUser) {
        if (!n.trim() || !/^[A-Za-z0-9@._-]{3,}$/.test(user)) return feedback("أدخل الاسم واسم مستخدم صحيحًا.", "error");
        if (!(await run("user.save", { user: { id: editing || makeId(), n, user, branchId, phone, email, role } }))) return;
      } else {
        if (!n.trim() || Number(rate) < 0 || Number(rate) > 100) return feedback("أدخل اسم البائع ونسبة عمولة من 0 إلى 100.");
        if (!(await run("seller.save", { seller: { id: editing || makeId(), n, code, branchId, user, rate: Number(rate) } }))) return;
      }
      setEditing(null); setN(""); setUser(""); setCode(""); setPhone(""); setEmail(""); setRate("0");
    };
    return <>
      {isUser && <div className="erp-message warning">هذه الشاشة لإدارة بيانات المستخدمين وصلاحياتهم داخل النظام. إنشاء حسابات دخول فعلية لكل مستخدم وربط أدوارها بتسجيل الدخول يحتاج استكمال طبقة المصادقة.</div>}
      <Panel title={isUser ? "إضافة مستخدم" : "إضافة بائع"}>
        <form className="erp-form-grid" onSubmit={save}>
          <Field label="الاسم الكامل"><TextInput value={n} onChange={(e) => setN(e.target.value)} required /></Field>
          <Field label={isUser ? "اسم المستخدم" : "الكود"}><TextInput value={isUser ? user : code} onChange={(e) => isUser ? setUser(e.target.value) : setCode(e.target.value)} /></Field>
          {!isUser && <Field label="اسم المستخدم المرتبط"><SelectInput value={user} onChange={(e) => setUser(e.target.value)}><option value="">غير مرتبط</option>{snapshot.users.filter((u) => !u.off).map((u) => <option key={u.id} value={u.user}>{u.n}</option>)}</SelectInput></Field>}
          <Field label="الفرع"><SelectInput value={branchId} onChange={(e) => setBranchId(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field>
          <Field label="الهاتف"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          {isUser ? <><Field label="البريد"><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field><Field label="الصلاحية"><SelectInput value={role} onChange={(e) => setRole(e.target.value)}><option>كاشير</option><option>مدير</option><option>مالك</option></SelectInput></Field></> : <Field label="نسبة العمولة %"><TextInput type="number" min="0" max="100" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>}
          <div className="erp-form-actions"><Action type="submit">{editing ? "حفظ التعديل" : "حفظ"}</Action><Action kind="secondary" type="button" onClick={() => { setEditing(null); setN(""); setUser(""); setCode(""); }}>جديد</Action></div>
        </form>
      </Panel>
      <Panel title={isUser ? "المستخدمون" : "البائعون"}>
        <Field label="بحث"><TextInput value={searchText} onChange={(e) => setSearchText(e.target.value)} /></Field>
        <DataTable headers={isUser ? ["الاسم", "اسم المستخدم", "الفرع", "الهاتف", "الصلاحية", "الحالة", "إجراءات"] : ["الاسم", "الكود", "الفرع", "مرتبط بمستخدم", "العمولة", "الحالة", "إجراءات"]}>
          {visible.map((row) => {
            const isUserRow = "role" in row;
            return (
              <tr key={row.id}>
                <td>{row.n}</td>
                <td>{isUserRow ? row.user : row.code}</td>
                <td>{snapshot.branches.find((b) => b.id === row.branchId)?.n || "—"}</td>
                <td>{isUserRow ? row.phone || "—" : row.user || "—"}</td>
                {isUserRow ? <td>{row.role}</td> : <td>{row.rate}%</td>}
                <td>{row.off ? "موقوف" : "نشط"}</td>
                <td className="erp-actions">
                  <Action kind="secondary" onClick={() => {
                    setEditing(row.id); setN(row.n); setBranchId(row.branchId);
                    if ("role" in row) {
                      setUser(row.user); setPhone(row.phone); setEmail(row.email); setRole(row.role);
                    } else {
                      setCode(row.code); setUser(row.user); setRate(String(row.rate));
                    }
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
        { key: "hr_leave_balances", label: "تقرير أرصدة الإجازات" }, { key: "hr_advances_detailed", label: "تقرير السلف" },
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
        { key: "trial_balance", label: "ميزان المراجعة" }, { key: "account_ledger", label: "حساب الأستاذ" },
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
      balance_sheet:"الميزانية العمومية", income_statement:"قائمة الدخل", account_ledger:"حساب الأستاذ", client_ledger:"كشف حساب العميل",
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
      const allMovements=[
        ...(snapshot.ledger||[]).map((entry)=>({id:entry.id,date:entry.date,number:entry.id,source:"حركة خزينة",description:entry.text,account:cashCodes[entry.a],debit:Math.max(0,entry.amount),credit:Math.max(0,-entry.amount)})).filter((entry)=>Boolean(entry.account)),
        ...(snapshot.journalEntries||[]).filter((entry)=>entry.status==="تمت").flatMap((entry)=>entry.lines.filter((line)=>!cashCodes.includes(line.account)).map((line,index)=>({id:entry.id+"-"+index,date:entry.date,number:entry.no,source:entry.source,description:line.note||entry.description,account:line.account,debit:Number(line.debit||0),credit:Number(line.credit||0)})))
      ];
      const values=allMovements.filter((entry)=>entry.account===accountCode).sort((a,b)=>a.date.localeCompare(b.date)||a.number.localeCompare(b.number));
      if(!accountCode){
        headers=["الحساب","التاريخ","رقم القيد","المصدر","البيان","مدين","دائن","الرصيد"];
        rows=<tr><td colSpan={8} className="erp-empty">اختر الحساب لعرض حركات الأستاذ.</td></tr>;
      }else{
        const cashIndex=cashCodes.indexOf(accountCode);
        const cashOpening=cashIndex>=0?Number(snapshot.balances[cashIndex]||0)-sum((snapshot.ledger||[]).filter((entry)=>entry.a===cashIndex).map((entry)=>entry.amount)):0;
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
      const postedEntries = (snapshot.journalEntries || []).filter((entry) => entry.status === "تمت");
      const cashCodes = ["1101", "1102", "1103"];
      const cashMovements = (snapshot.ledger || []).map((entry) => ({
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
        const startingBalance = cashIndex >= 0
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
        <tr><td>صافي المبيعات بعد المرتجعات</td><td>{fmt(netSales)}</td></tr>
        <tr><td>تكلفة البضاعة المباعة</td><td>{fmt(costOfSales)}</td></tr>
        <tr><td>مجمل الربح التقديري</td><td>{fmt(netSales-costOfSales)}</td></tr>
        <tr><td>إيرادات أخرى مسجلة</td><td>{fmt(otherIncome)}</td></tr>
        <tr><td>مصروفات مسجلة</td><td>{fmt(expenseTotal)}</td></tr>
        <tr className="erp-total-row"><td>صافي نتيجة الفترة التقديرية</td><td>{fmt(netSales-costOfSales+otherIncome-expenseTotal)}</td></tr>
      </>;
      csvRows = [["صافي المبيعات",netSales],["تكلفة البضاعة المباعة",costOfSales],["مجمل الربح التقديري",netSales-costOfSales],["إيرادات أخرى",otherIncome],["المصروفات",expenseTotal],["صافي نتيجة الفترة",netSales-costOfSales+otherIncome-expenseTotal]];
      summary = [["صافي المبيعات",fmt(netSales)],["تكلفة المبيعات",fmt(costOfSales)],["مجمل الربح",fmt(netSales-costOfSales)],["المصروفات",fmt(expenseTotal)]];
    } else if (report === "balance_sheet") {
      const cash = sum(snapshot.balances);
      const receivables = sum(snapshot.parties.filter((p) => p.c === 1 && !p.off && p.bal > 0).map((p) => p.bal));
      const payables = sum(snapshot.parties.filter((p) => p.c === 0 && !p.off && p.bal > 0).map((p) => p.bal));
      const stockValue = sum(inventoryRows.map((r) => r.value));
      const assetTotal = cash + receivables + stockValue;
      headers = ["الحساب","مدين / أصول","دائن / خصوم"];
      rows = <>
        <tr><td>النقدية والبنوك والمحافظ</td><td>{fmt(cash)}</td><td>—</td></tr>
        <tr><td>العملاء المدينون</td><td>{fmt(receivables)}</td><td>—</td></tr>
        <tr><td>المخزون بالتكلفة</td><td>{fmt(stockValue)}</td><td>—</td></tr>
        <tr><td>الموردون الدائنون</td><td>—</td><td>{fmt(payables)}</td></tr>
        <tr className="erp-total-row"><td>الإجمالي المتاح</td><td>{fmt(assetTotal)}</td><td>{fmt(payables)}</td></tr>
      </>;
      csvRows = [["النقدية والبنوك والمحافظ",cash,0],["العملاء المدينون",receivables,0],["المخزون بالتكلفة",stockValue,0],["الموردون الدائنون",0,payables]];
      summary = [["إجمالي الأصول المتاحة",fmt(assetTotal)],["الخصوم المسجلة",fmt(payables)],["صافي الأصول بعد الخصوم",fmt(assetTotal-payables)]];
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
        const employees = hr.employees.filter((employee) => employeeInBranch(employee.id));
        const balanceYear=(to||today()).slice(0,4);
        const values = employees.map((employee) => {
          const records = hr.leaves.filter((record) => record.employeeId === employee.id && String(record.from||"").slice(0,4)===balanceYear && (!to || String(record.from||"")<=to));
          const approved= sum(records.filter((record) => record.status === "معتمد" && String(record.deductAnnualBalance||"نعم")!=="لا").map((record) => Number(record.days || 0)));
          const pending= sum(records.filter((record) => record.status === "معلق" && String(record.deductAnnualBalance||"نعم")!=="لا").map((record) => Number(record.days || 0)));
          const entitlement=employee.annualLeaveDays;
          return {employee,approved,pending,entitlement,remaining:entitlement===undefined||entitlement===null?null:Math.max(0,Number(entitlement)-approved)};
        });
        headers = ["الموظف","القسم","الاستحقاق السنوي","أيام معتمدة مستخدمة","أيام معلقة","المتبقي"];
        rows = values.map((record) => <tr key={record.employee.id}><td>{String(record.employee.name || record.employee.code || "—")}</td><td>{String(record.employee.department || "—")}</td><td>{record.entitlement===undefined||record.entitlement===null?"غير محدد":Number(record.entitlement)}</td><td>{record.approved}</td><td>{record.pending}</td><td>{record.remaining===null?"غير محدد":record.remaining}</td></tr>);
        csvRows = values.map((record) => [String(record.employee.name || record.employee.code || ""),String(record.employee.department || ""),record.entitlement===undefined||record.entitlement===null?"غير محدد":Number(record.entitlement),record.approved,record.pending,record.remaining===null?"غير محدد":record.remaining]);
        summary = [["عدد الموظفين",values.length],["إجمالي الأيام المعتمدة المستخدمة",sum(values.map((record) => record.approved))],["إجمالي الأيام المعلقة",sum(values.map((record) => record.pending))],["سنة الرصيد",balanceYear]];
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
            <Field label="الفترة"><SelectInput value={period} onChange={(e)=>{const value=e.target.value;setPeriod(value);if(value==="month"){const date=today();setFrom(date.slice(0,7)+"-01");setTo(date);}else{setFrom("");setTo("");}}}><option value="month">الشهر الحالي</option><option value="custom">مخصص</option></SelectInput></Field>
            <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e)=>{setFrom(e.target.value);setPeriod("custom");}} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e)=>{setTo(e.target.value);setPeriod("custom");}} /></Field>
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
        {report === "income_statement" && <p className="erp-muted">القائمة مبنية على فواتير البيع والمرتجعات وتكلفة المنتجات والمصروفات والإيرادات المسجلة. لا تشمل بعد ترحيلًا آليًا شاملًا لكل القيود أو الضرائب، كما أن المصروفات الحالية غير مرتبطة بفرع.</p>}
        {report === "tax_report" && <p className="erp-muted">هذا كشف استرشادي لقيم الضريبة المسجلة في المستندات المحفوظة، ويعرض أثر المرتجعات بالسالب. لا يحل محل الإقرار الضريبي أو مراجعة المعالجة الضريبية المعتمدة.</p>}
        {report === "trial_balance" && <p className="erp-muted">يعتمد التقرير على القيود المرحلة للحسابات غير النقدية وعلى سجل حركة الخزائن والبنوك والمحافظ للحسابات النقدية. بعض الحركات التشغيلية القديمة قد لا يكون لها قيد مقابل مستقل؛ لذلك لا يُعد التقرير ميزانًا قانونيًا مكتملًا قبل استكمال ترحيل جميع تلك الحركات.</p>}
        {report === "balance_sheet" && <p className="erp-muted">هذه لقطة تشغيلية للأرصدة المتاحة وليست ميزانية قانونية مكتملة؛ لا تتضمن بعد جميع حسابات حقوق الملكية والضرائب والأصول والالتزامات.</p>}
        {report === "hr_leave_balances" && <p className="erp-muted">يُحسب المتبقي من استحقاق الإجازة السنوي المسجل لكل موظف، ويُخصم منه المعتمد فقط والمحدد عليه الخصم من الرصيد. الموظف الذي لم يُحدد له استحقاق يظهر رصيده «غير محدد».</p>}{report.startsWith("hr_advances") && <p className="erp-muted">المتبقي محسوب من قيمة السلفة ناقص المبالغ المسددة المسجلة؛ بيانات السداد الفعلية تُحدّث من شاشة السلف والقروض.</p>}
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
    const [search, setSearch] = useState("");
    const [applied, setApplied] = useState({ from: "", to: "", branch: "all", customer: "all", payment: "all", treasury: "all" });
    const [purchaseMode, setPurchaseMode] = useState<"summary" | "detailed">("summary");
    const fmt = (value: number) => formatMoney(Number(value) || 0);
    const accountName = (index: number) => ACCOUNTS[index] || "غير محدد";
    const inRange = (date: string) => (!applied.from || date >= applied.from) && (!applied.to || date <= applied.to);
    const partyName = (id: string) => snapshot.parties.find((party) => party.id === id)?.n || "حساب محذوف";
    const branchName = (id?: string) => snapshot.branches.find((entry) => entry.id === id)?.n || "الفرع الرئيسي";
    const allSales = snapshot.docs.filter((doc) => doc.name === "المبيعات" && inRange(doc.date));
    const allReturns = snapshot.docs.filter((doc) => doc.name === "مرتجع مبيعات" && inRange(doc.date));
    const invoiceRows = [...allSales, ...allReturns].filter((doc) =>
      (applied.branch === "all" || (doc.branchId || snapshot.branches.find((b) => b.primary)?.id) === applied.branch) &&
      (applied.customer === "all" || doc.partyId === applied.customer) &&
      (applied.payment === "all" || String(doc.pay) === applied.payment)
    );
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
      if (isProfit) return profitRows.map(({doc,cost,returned,invoiceProfit}) => [
        doc.code || doc.id, doc.date, partyName(doc.partyId), branchName(doc.branchId),
        fmt(doc.total), fmt(cost), fmt(returned.amount), fmt(invoiceProfit)
      ]);
      return filteredInvoices.map((doc) => [
        doc.code || doc.id, doc.name, doc.date, partyName(doc.partyId), branchName(doc.branchId),
        fmt(doc.disc), fmt(sumBy(doc.cart.map((line) => line.q * line.p))), fmt(doc.total)
      ]);
    })();
    const exportHeaders = isPayments
      ? ["رقم سند القبض/الصرف","النوع","التاريخ","العميل","تفصيل الحسابات","الإجمالي","البيان"]
      : isProfit
        ? ["رقم الفاتورة","التاريخ","العميل","الفرع","صافي الفاتورة","التكلفة","المرتجع المرتبط","الربح التقديري"]
        : ["رقم الفاتورة","النوع","التاريخ","العميل","الفرع","الخصم","قبل الخصم","الإجمالي"];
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
      setApplied({ from, to, branch, customer, payment, treasury });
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
            <Action type="button" kind="secondary" onClick={() => { setFrom(""); setTo(""); setBranch("all"); setCustomer("all"); setPayment("all"); setTreasury("all"); setSearch(""); setApplied({from:"",to:"",branch:"all",customer:"all",payment:"all",treasury:"all"}); }}>مسح الفلاتر</Action>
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
            <DataTable headers={["رقم الفاتورة","التاريخ","العميل","الفرع","صافي الفاتورة","التكلفة","المرتجع المرتبط","الربح التقديري"]}>
              {profitRows.map(({doc,cost,returned,invoiceProfit}) => <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{dateText(doc.date)}</td><td>{partyName(doc.partyId)}</td><td>{branchName(doc.branchId)}</td><td>{fmt(doc.total)}</td><td>{fmt(cost)}</td><td>{fmt(returned.amount)}</td><td>{fmt(invoiceProfit)}</td></tr>)}
              {!profitRows.length && <Empty>لا توجد فواتير بيع في الفترة المحددة.</Empty>}
            </DataTable>
          ) : (
            <DataTable headers={["رقم الفاتورة","النوع","التاريخ","العميل","الفرع","الخصم","قبل الخصم","الإجمالي"]}>
              {filteredInvoices.map((doc) => <tr key={doc.id}><td>{doc.code || doc.id}</td><td>{doc.name === "المبيعات" ? "فاتورة" : "مرتجع"}</td><td>{dateText(doc.date)}</td><td>{partyName(doc.partyId)}</td><td>{branchName(doc.branchId)}</td><td>{fmt(doc.disc)}</td><td>{fmt(sumBy(doc.cart.map((line) => line.q * line.p)))}</td><td>{fmt(doc.total)}</td></tr>)}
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
    const sale = kind === "المبيعات";
    const sourceName = kind;
    const returnName = sale ? "مرتجع مبيعات" : "مرتجع مشتريات";
    const inRange = (doc: { date: string }) => (!from || doc.date >= from) && (!to || doc.date <= to);
    const sourceDocs = snapshot.docs.filter((doc) => doc.name === sourceName && inRange(doc));
    const returnDocs = snapshot.docs.filter((doc) => doc.name === returnName && inRange(doc));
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
      ? snapshot.docs.filter((doc) => doc.name === sourceName && doc.date >= previousRange.from && doc.date <= previousRange.to)
      : [];
    const previousReturns = previousRange
      ? snapshot.docs.filter((doc) => doc.name === returnName && doc.date >= previousRange.from && doc.date <= previousRange.to)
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
        const sellerDocs = snapshot.docs.filter((doc) => doc.sellerId === seller.id && (!from || doc.date >= from) && (!to || doc.date <= to));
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
      headers = ["التاريخ", "الساعة", "الطرف", "الدفع", "المنتج", "الكمية", "السعر", "الإجمالي"];
      rows = docs.flatMap((doc) => doc.cart.map((line, index) =>
        <tr key={doc.id + "-" + index}><td>{dateText(doc.date)}</td><td>{String(doc.hour).padStart(2, "0")}:00</td><td>{partyName(doc.partyId)}</td><td>{paymentName(doc.pay)}</td><td>{itemName(line.itemId)}</td><td>{line.q}</td><td>{formatMoney(line.p)}</td><td>{formatMoney(line.q * line.p)}</td></tr>
      ));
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
    return <>
      <Panel title="مركز التقارير" hint="تحليل المبيعات والمشتريات والمرتجعات والربحية">
        <div className="erp-form-grid">
          <Field label="القسم"><SelectInput value={kind} onChange={(e) => setKind(e.target.value)}><option>المبيعات</option><option>المشتريات</option></SelectInput></Field>
          <Field label="نوع التقرير"><SelectInput value={view} onChange={(e) => setView(e.target.value)}>{["التقرير الكامل", "المرتجعات", "مقارنة فترتين", "ذروة الساعة واليوم", "طرق الدفع", "عمولات البائعين"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="طريقة العرض"><SelectInput value={mode} onChange={(e) => setMode(e.target.value)}><option>ملخص</option><option>مجمّع</option><option>تفصيلي</option></SelectInput></Field>
          <Field label="التجميع حسب"><SelectInput value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>{["المنتج", "العميل / المورد", "اليوم", "الساعة", "طريقة الدفع"].map((x) => <option key={x}>{x}</option>)}</SelectInput></Field>
          <Field label="من تاريخ"><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Panel>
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
    const defaultFrom = () => {
      const date = new Date();
      date.setDate(date.getDate() - 29);
      return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
    };
    const [filterFrom, setFilterFrom] = useState(defaultFrom);
    const [filterTo, setFilterTo] = useState(today());
    const [filterBranch, setFilterBranch] = useState("all");
    const [appliedFilters, setAppliedFilters] = useState({ from: defaultFrom(), to: today(), branch: "all" });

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
    const expenses = snapshot.expenses.filter((entry) => !entry.cancelledAt && inDateRange(entry.date));
    const ledger = snapshot.ledger.filter((entry) => inDateRange(entry.date));
    const partyMoves = snapshot.partyLog.filter((entry) => inDateRange(entry.date));
    const activeParties = snapshot.parties.filter((party) => !party.off);
    const activeItems = snapshot.items.filter((item) => !item.off);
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
          rows = snapshot.sellers.filter((seller) => !seller.off).map((seller) => {
            const sold = total(sales.filter((doc) => doc.sellerId === seller.id));
            const returned = total(salesReturns.filter((doc) => doc.sellerId === seller.id));
            const commission = (sold - returned) * seller.rate / 100;
            return row(seller.id, seller.n, [seller.n, sales.filter((doc) => doc.sellerId === seller.id).length, formatMoney(sold), formatMoney(returned), formatMoney(commission)], commission);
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
            const qty = getItemStock(item);
            return row(item.id, item.cat || "بدون قسم", [item.code, item.n, qty, formatMoney(item.cost), formatMoney(qty * item.cost)], qty * item.cost);
          });
          totalLabel = "قيمة المخزون بالتكلفة";
          break;
        }
        case "inv_low_stock":
          headers = ["الكود", "المنتج", "الرصيد", "حد الطلب", "العجز"];
          rows = activeItems.filter((item) => item.min > 0 && getItemStock(item) < item.min).map((item) =>
            row(item.id, item.n, [item.code, item.n, getItemStock(item), item.min, item.min - getItemStock(item)], item.min - getItemStock(item)));
          totalLabel = "إجمالي العجز بالوحدات";
          break;
        case "inv_out_of_stock":
          headers = ["الكود", "المنتج", "القسم", "التكلفة"];
          rows = activeItems.filter((item) => getItemStock(item) <= 0).map((item) =>
            row(item.id, item.cat || "بدون", [item.code, item.n, item.cat || "بدون", formatMoney(item.cost)], item.cost));
          break;
        case "inv_stagnant": {
          const moved = new Set(sales.flatMap((doc) => doc.cart.map((line) => line.itemId)));
          headers = ["الكود", "المنتج", "الرصيد الحالي", "قيمة الرصيد"];
          rows = activeItems.filter((item) => !moved.has(item.id)).map((item) => {
            const qty = getItemStock(item);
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
              const qty = getItemStock(item);
              current.count += 1; current.quantity += qty; current.value += qty * item.cost; map.set(key, current);
            });
            rows = Array.from(map.entries()).map(([key, value]) => row(key, key, [key, value.count, value.quantity, formatMoney(value.value)], value.value));
          } else {
            headers = ["الكود", "المنتج", "القسم", "الوحدة", "التكلفة", "سعر البيع", "الرصيد"];
            rows = list.map((item) => row(item.id, item.cat || "بدون", [item.code, item.n, item.cat || "بدون", item.unit, formatMoney(item.cost), formatMoney(item.price), getItemStock(item)], getItemStock(item) * item.cost));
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
            row(party.id, party.n, [party.n, party.phone || "—", formatMoney(party.bal),
              party.bal > 0 ? (customer ? "مستحق لنا" : "مستحق للمورد") : party.bal < 0 ? "رصيد لصالح الطرف" : "متزن"], party.bal));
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
              formatMoney(party.bal), periodSales.length ? "نشط في الفترة" : allSales.length ? "بلا تعامل في الفترة" : "لم يتعامل مطلقًا"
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
              lastDate ? dateText(lastDate) : "لم يشترِ مطلقًا", idleDays === null ? "—" : idleDays, formatMoney(party.bal)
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
          activeParties.filter((party) => party.c === kind && party.bal > 0).forEach((party) => {
            let remaining = party.bal;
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
          const list = snapshot.vouchers.filter((voucher) => !voucher.off && inDateRange(voucher.date));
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
    const supplierReceivable = sum(supplierList.filter((party) => party.bal < 0).map((party) => -party.bal));
    const supplierPayable = sum(supplierList.filter((party) => party.bal > 0).map((party) => party.bal));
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

    const unavailable = ["تقارير الضرائب", "تقارير السيريالات", "الصلاحية والدفعات", "تقارير الأقساط", "سجل التدقيق التفصيلي"];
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
      const entries = snapshot.expenses.filter((entry) => !entry.cancelledAt && inRange(entry.date));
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
      const docs = snapshot.docs.filter((doc) => doc.sellerId === seller.id && (!from || doc.date >= from) && (!to || doc.date <= to));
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
    const [cashier, setCashier] = useState(username || "");
    const [branchId, setBranchId] = useState(activeBranches[0]?.id || "");
    const [openingCash, setOpeningCash] = useState("0");
    const [closingShiftId, setClosingShiftId] = useState("");
    const [closingCash, setClosingCash] = useState("");
    const [closingNotes, setClosingNotes] = useState("");
    const openShifts = snapshot.cashierShifts.filter((shift) => shift.status === "مفتوحة");
    const closedShifts = snapshot.cashierShifts.filter((shift) => shift.status === "مغلقة");
    const cashForShift = (shiftId: string) => snapshot.docs.filter((doc) => doc.shiftId === shiftId).reduce((total, doc) => {
      const cash = (doc.paymentParts || []).filter((part) => part.account === 0).reduce((sum, part) => sum + Number(part.amount || 0), 0);
      return total + (doc.name === "مرتجع مبيعات" ? -cash : cash);
    }, 0);
    const openShift = async (event: FormEvent) => {
      event.preventDefault();
      if (!cashier.trim() || !branchId || Number(openingCash) < 0) return feedback("راجع اسم الكاشير والفرع والعهدة الافتتاحية.", "error");
      if (await run("shift.open", { shiftId: makeId(), cashier: cashier.trim(), branchId, openingCash: Number(openingCash) })) {
        setOpeningCash("0");
        feedback("تم فتح الوردية وتسجيل عهدة البداية.");
      }
    };
    const closeShift = async (event: FormEvent) => {
      event.preventDefault();
      if (!closingShiftId || closingCash === "" || !Number.isFinite(Number(closingCash)) || Number(closingCash) < 0) return feedback("أدخل النقدية الفعلية الموجودة في درج الكاشير.", "error");
      if (await run("shift.close", { shiftId: closingShiftId, closingCash: Number(closingCash), notes: closingNotes })) {
        setClosingShiftId("");
        setClosingCash("");
        setClosingNotes("");
        feedback("تم إغلاق الوردية وحساب العجز أو الزيادة.");
      }
    };
    const selectedShift = openShifts.find((shift) => shift.id === closingShiftId);
    return <>
      <SummaryCards items={[
        ["الورديات المفتوحة", openShifts.length],
        ["الورديات المغلقة", closedShifts.length],
        ["مبيعات نقدية مرتبطة بورديات مفتوحة", formatMoney(openShifts.reduce((sum, shift) => sum + cashForShift(shift.id), 0))],
        ["حركات الخزينة اليوم", snapshot.ledger.filter((x) => x.date === today() && x.a === 0).length]
      ]} />
      <Panel title="فتح وردية كاشير" hint="تسجيل الكاشير والفرع وعهدة بداية الوردية">
        <form className="erp-form-grid" onSubmit={openShift}>
          <Field label="اسم الكاشير"><TextInput value={cashier} onChange={(event) => setCashier(event.target.value)} required /></Field>
          <Field label="الفرع"><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)} required>{activeBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</SelectInput></Field>
          <Field label="عهدة بداية الوردية"><TextInput type="number" min="0" step="0.01" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} required /></Field>
          <div className="erp-form-actions"><Action type="submit">فتح الوردية</Action></div>
        </form>
      </Panel>
      <Panel title="الورديات المفتوحة" hint="تُربط فواتير نقاط البيع بالوردية المفتوحة للكاشير والفرع">
        <DataTable headers={["الكاشير", "الفرع", "وقت الفتح", "عهدة البداية", "مبيعات نقدية", "النقدية المتوقعة", "الإجراء"]}>
          {openShifts.map((shift) => <tr key={shift.id}>
            <td>{shift.cashier}</td><td>{activeBranches.find((branch) => branch.id === shift.branchId)?.n || "—"}</td>
            <td>{new Date(shift.openedAt).toLocaleString("ar-EG")}</td><td>{formatMoney(shift.openingCash)}</td>
            <td>{formatMoney(cashForShift(shift.id))}</td><td>{formatMoney(shift.openingCash + cashForShift(shift.id))}</td>
            <td><Action onClick={() => { setClosingShiftId(shift.id); setClosingCash(""); setClosingNotes(""); }}>إغلاق وتسوية</Action></td>
          </tr>)}
          {!openShifts.length && <Empty>لا توجد ورديات مفتوحة.</Empty>}
        </DataTable>
        {selectedShift && <form className="erp-form-grid" onSubmit={closeShift}>
          <Field label="الكاشير"><TextInput value={selectedShift.cashier} readOnly /></Field>
          <Field label="النقدية المتوقعة"><TextInput value={formatMoney(selectedShift.openingCash + cashForShift(selectedShift.id))} readOnly /></Field>
          <Field label="النقدية الفعلية عند الإغلاق"><TextInput type="number" min="0" step="0.01" value={closingCash} onChange={(event) => setClosingCash(event.target.value)} required /></Field>
          <Field label="ملاحظات التسوية"><TextInput value={closingNotes} onChange={(event) => setClosingNotes(event.target.value)} /></Field>
          <div className="erp-form-actions"><Action type="submit">تأكيد الإغلاق وحساب الفرق</Action><Action kind="secondary" type="button" onClick={() => setClosingShiftId("")}>إلغاء</Action></div>
        </form>}
      </Panel>
      <Panel title="سجل الورديات المغلقة">
        <DataTable headers={["الكاشير", "الفرع", "وقت الفتح", "وقت الإغلاق", "المتوقع", "الفعلي", "الفرق", "ملاحظات"]}>
          {closedShifts.map((shift) => <tr key={shift.id}>
            <td>{shift.cashier}</td><td>{activeBranches.find((branch) => branch.id === shift.branchId)?.n || "—"}</td>
            <td>{new Date(shift.openedAt).toLocaleString("ar-EG")}</td><td>{shift.closedAt ? new Date(shift.closedAt).toLocaleString("ar-EG") : "—"}</td>
            <td>{formatMoney(shift.expectedCash || 0)}</td><td>{formatMoney(shift.closingCash || 0)}</td>
            <td>{formatMoney(shift.variance || 0)}</td><td>{shift.notes || "—"}</td>
          </tr>)}
          {!closedShifts.length && <Empty>لم يتم إغلاق أي وردية حتى الآن.</Empty>}
        </DataTable>
      </Panel>
    </>;
  }

  function BarcodeScreen() {
    const [itemId, setItemId] = useState(activeItems[0]?.id || "");
    const [variantId, setVariantId] = useState("");
    const [copies, setCopies] = useState("4");
    const item = snapshot.items.find((x) => x.id === itemId);
    const variants = item?.variants?.filter((variant) => !variant.off) || [];
    const variant = variants.find((entry) => entry.id === variantId);
    const labelName = item ? item.n + (variant ? " · " + variant.color + " · " + variant.size + (variant.model ? " · " + variant.model : "") + (variant.season ? " · " + variant.season : "") : "") : "";
    const barcode = variant?.bar || item?.bar || "";
    const price = variant?.price ?? item?.price ?? 0;
    return <Panel title="ملصقات الباركود" hint="اختر المنتج أو المتغير ثم حدّد عدد الملصقات واطبع">
      <div className="erp-form-grid">
        <Field label="المنتج"><SelectInput value={itemId} onChange={(e) => { setItemId(e.target.value); setVariantId(""); }}>{activeItems.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</SelectInput></Field>
        {variants.length > 0 && <Field label="المقاس واللون"><SelectInput value={variantId} onChange={(e) => setVariantId(e.target.value)}><option value="">باركود المنتج الرئيسي</option>{variants.map((entry) => <option key={entry.id} value={entry.id}>{entry.color} · {entry.size} · {entry.model || "بدون موديل"} · {entry.bar}</option>)}</SelectInput></Field>}
        <Field label="عدد الملصقات"><TextInput type="number" min="1" max="100" value={copies} onChange={(e) => setCopies(e.target.value)} /></Field>
        <div className="erp-form-actions no-print"><Action onClick={() => void printDocument()} disabled={!barcode}>طباعة الملصقات</Action></div>
      </div>
      <div className="erp-labels">{item && barcode && Array.from({ length: Math.min(100, Math.max(1, Number(copies) || 1)) }, (_, i) => <div className="erp-barcode-label" key={i}><b>{labelName}</b><strong>{formatMoney(price)}</strong><BarcodePattern value={barcode} /><small>{barcode}</small></div>)}</div>
      {item && !barcode && <div className="erp-message warning">لا يوجد باركود لهذا المنتج؛ أضف باركودًا قبل الطباعة.</div>}
    </Panel>;
  }

  function FinanceAccountingScreen() {
    const [tab, setTab] = useState("transactions");
    const [showEntry, setShowEntry] = useState(false);
    const [approvalRequired, setApprovalRequired] = useState(false);
    const [statementCode, setStatementCode] = useState("");
    const [date, setDate] = useState(today());
    const [description, setDescription] = useState("");
    const [lines, setLines] = useState([{ account: "", note: "", debit: "", credit: "", costCenterId: "" }, { account: "", note: "", debit: "", credit: "", costCenterId: "" }]);
    const [accountCode, setAccountCode] = useState("");
    const [accountName, setAccountName] = useState("");
    const [accountParent, setAccountParent] = useState("");
    const [editingAccount, setEditingAccount] = useState("");
    const [treasuryName, setTreasuryName] = useState("");
    const [treasuryCode, setTreasuryCode] = useState("1101");
    const [treasuryType, setTreasuryType] = useState<"cash" | "bank">("cash");
    const [treasuryCategory, setTreasuryCategory] = useState<"cash" | "bank" | "employee" | "pos">("cash");
    const [treasuryTab, setTreasuryTab] = useState<"cash" | "bank" | "employee" | "pos">("cash");
    const [treasuryBranch, setTreasuryBranch] = useState(activeBranches[0]?.id || "");
    const [treasuryReceive, setTreasuryReceive] = useState(true);
    const [treasuryIssue, setTreasuryIssue] = useState(true);
    const [centerCode, setCenterCode] = useState("");
    const [centerName, setCenterName] = useState("");
    const [editingCenterId, setEditingCenterId] = useState("");
    const [centerActive, setCenterActive] = useState(true);
    const [periodName, setPeriodName] = useState("");
    const [periodDate, setPeriodDate] = useState(today());
    const [search, setSearch] = useState("");
    const [journalFrom, setJournalFrom] = useState("");
    const [journalTo, setJournalTo] = useState("");
    const [journalStatus, setJournalStatus] = useState("all");
    const [ledgerAccountCode, setLedgerAccountCode] = useState("");
    const [ledgerFrom, setLedgerFrom] = useState(today().slice(0, 7) + "-01");
    const [ledgerTo, setLedgerTo] = useState(today());
    const [ledgerSearch, setLedgerSearch] = useState("");
    const [transactionSearch, setTransactionSearch] = useState("");
    const [transactionType, setTransactionType] = useState("all");
    const [transactionFrom, setTransactionFrom] = useState(today().slice(0, 7) + "-01");
    const [transactionTo, setTransactionTo] = useState(today());
    const [transactionPage, setTransactionPage] = useState(1);
    const transactionPageSize = 15;
    const accounts = snapshot.financeAccounts || [];
    const leafAccounts = accounts.filter((a) => a.active && !accounts.some((child) => child.parent === a.code && child.active));
    const ledgerAccount = ledgerAccountCode || leafAccounts[0]?.code || accounts.find((account) => account.active)?.code || "";
    const ledgerAccountCodes = new Set<string>();
    if (ledgerAccount) {
      const pendingAccounts = [ledgerAccount];
      while (pendingAccounts.length) {
        const current = pendingAccounts.pop() as string;
        if (ledgerAccountCodes.has(current)) continue;
        ledgerAccountCodes.add(current);
        accounts.filter((account) => account.parent === current).forEach((account) => pendingAccounts.push(account.code));
      }
    }
    const cashAccountCodes = ["1101", "1102", "1103"];
    const selectedCashIndexes = new Set(
      cashAccountCodes.map((code, index) => ledgerAccountCodes.has(code) ? index : -1).filter((index) => index >= 0)
    );
    const cashLedgerMovements = (snapshot.ledger || [])
      .filter((entry) => selectedCashIndexes.has(entry.a))
      .map((entry) => {
        const amount = Number(entry.amount) || 0;
        return {
          id: entry.id,
          no: entry.id.slice(-8),
          source: "حركة خزينة / بنك",
          date: entry.date,
          description: entry.text,
          account: cashAccountCodes[entry.a],
          debit: Math.max(0, amount),
          credit: Math.max(0, -amount)
        };
      });
    const journalMovements = (snapshot.journalEntries || [])
      .filter((entry) => entry.status === "تمت")
      .flatMap((entry) => entry.lines.map((line, index) => ({
        id: entry.id + "-" + index,
        no: entry.no || entry.id.slice(0, 12),
        source: entry.source || "قيد يومية",
        date: entry.date,
        description: line.note || entry.description,
        account: line.account,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0
      })).filter((line) => ledgerAccountCodes.has(line.account) && !cashAccountCodes.includes(line.account)));
    const ledgerMovements = [...cashLedgerMovements, ...journalMovements]
      .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
    const cashBaseBalance = sum(cashAccountCodes.map((code, index) => {
      if (!ledgerAccountCodes.has(code)) return 0;
      const recordedMovements = sum((snapshot.ledger || []).filter((entry) => entry.a === index).map((entry) => Number(entry.amount) || 0));
      return Number(snapshot.balances[index] || 0) - recordedMovements;
    }));
    const ledgerOpeningBalance = cashBaseBalance + sum(ledgerMovements
      .filter((line) => Boolean(ledgerFrom) && line.date < ledgerFrom)
      .map((line) => line.debit - line.credit));
    const ledgerPeriodRows = ledgerMovements.filter((line) =>
      (!ledgerFrom || line.date >= ledgerFrom) && (!ledgerTo || line.date <= ledgerTo));
    let ledgerRunningBalance = ledgerOpeningBalance;
    const ledgerRows = ledgerPeriodRows.map((line) => {
      ledgerRunningBalance += line.debit - line.credit;
      return { ...line, balance: ledgerRunningBalance };
    });
    const visibleLedgerRows = ledgerRows.filter((line) =>
      !ledgerSearch.trim() || [line.no, line.source, line.date, line.description, line.account]
        .join(" ").toLowerCase().includes(ledgerSearch.trim().toLowerCase()));
    const ledgerDebitTotal = sum(ledgerPeriodRows.map((line) => line.debit));
    const ledgerCreditTotal = sum(ledgerPeriodRows.map((line) => line.credit));
    const ledgerClosingBalance = ledgerOpeningBalance + ledgerDebitTotal - ledgerCreditTotal;
    const accountsForLedger = accounts.filter((account) => account.active);
    const transactionTypes = Array.from(new Set((snapshot.transactions || []).map((entry) => String(entry.type || "")).filter(Boolean)));
    const filteredTransactions = (snapshot.transactions || [])
      .filter((entry) => {
        const dateValue = String(entry.createdAt || "").slice(0, 10);
        const matchesDate = (!transactionFrom || dateValue >= transactionFrom) && (!transactionTo || dateValue <= transactionTo);
        const matchesType = transactionType === "all" || entry.type === transactionType;
        const searchable = [entry.id, entry.type, entry.note, entry.account === -1 ? "متعدد الحسابات" : ACCOUNTS[entry.account] || ""].join(" ").toLowerCase();
        return matchesDate && matchesType && (!transactionSearch.trim() || searchable.includes(transactionSearch.trim().toLowerCase()));
      })
      .slice()
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const transactionPageCount = Math.max(1, Math.ceil(filteredTransactions.length / transactionPageSize));
    const visibleTransactions = filteredTransactions.slice((transactionPage - 1) * transactionPageSize, transactionPage * transactionPageSize);
    const transactionAmountTotal = sum(filteredTransactions.map((entry) => Number(entry.amount) || 0));
    const transactionAccountName = (account: number) => account === -1 ? "أكثر من حساب" : ACCOUNTS[account] || "غير محدد";
    const transactionDestination = (type: string) => {
      if (/قبض|صرف لمورد|رد لعميل|إلغاء سند/.test(type)) return "إضافة عملية دفع عميل";
      if (["المبيعات", "مرتجع مبيعات"].includes(type)) return "المبيعات";
      if (["المشتريات", "مرتجع مشتريات"].includes(type)) return "المشتريات";
      if (/راتب|سلفة|قسط سلفة/.test(type)) return "نظام إدارة الموارد البشرية (HRMS)";
      return "المالية والمحاسبة";
    };
    const debitTotal = sum(lines.map((line) => Number(line.debit) || 0));
    const creditTotal = sum(lines.map((line) => Number(line.credit) || 0));
    const fmt = (value: number) => formatMoney(value);
    const clearEntry = () => { setDescription(""); setDate(today()); setLines([{ account: "", note: "", debit: "", credit: "", costCenterId: "" }, { account: "", note: "", debit: "", credit: "", costCenterId: "" }]); setShowEntry(false); };
    const saveEntry = async (event: FormEvent) => {
      event.preventDefault();
      const clean = lines.map((line) => ({ account: line.account, note: line.note, debit: Number(line.debit) || 0, credit: Number(line.credit) || 0, ...(enableCostCenters && line.costCenterId ? { costCenterId: line.costCenterId } : {}) }));
      if (clean.some((line) => !line.account || ((line.debit > 0) === (line.credit > 0)))) return feedback("اختر حسابًا وأدخل مدينًا أو دائنًا واحدًا لكل سطر.", "error");
      if (debitTotal <= 0 || Math.abs(debitTotal - creditTotal) > 0.001) return feedback("القيد غير متزن: المدين يجب أن يساوي الدائن.", "error");
      if (!(await run("finance.entry.save", { entry: { id: makeId(), no: "", date, description, source: "يدوي", lines: clean, total: debitTotal, status: approvalRequired ? "معلق" : "تمت", createdAt: new Date().toISOString() } }))) return;
      clearEntry(); setApprovalRequired(false);
    };
    const saveAccount = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.account.save", { originalCode: editingAccount, account: { code: accountCode, name: accountName, parent: accountParent, active: true } }))) return;
      setAccountCode(""); setAccountName(""); setAccountParent(""); setEditingAccount("");
    };
    const saveTreasury = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.treasury.save", { treasury: { id: makeId(), name: treasuryName, code: treasuryCode, type: treasuryType, category: treasuryCategory, branchId: treasuryBranch, receive: treasuryReceive, issue: treasuryIssue, active: true } }))) return;
      setTreasuryName("");
    };
    const saveCenter = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.center.save", { center: { id: editingCenterId || makeId(), code: centerCode, name: centerName, active: centerActive } }))) return;
      setCenterCode(""); setCenterName(""); setEditingCenterId(""); setCenterActive(true);
    };
    const editCenter = (center: ShopSnapshot["costCenters"][number]) => {
      setEditingCenterId(center.id); setCenterCode(center.code); setCenterName(center.name); setCenterActive(center.active);
    };
    const savePeriod = async (event: FormEvent) => {
      event.preventDefault();
      if (!(await run("finance.period.close", { name: periodName, date: periodDate }))) return;
      setPeriodName("");
    };
    const accountBalance = (code: string): number => {
      const treasuryIndex: Record<string, number> = { "1101": 0, "1102": 1, "1103": 2 };
      if (treasuryIndex[code] !== undefined) return Number(snapshot.balances[treasuryIndex[code]] || 0);
      const own = sum((snapshot.journalEntries || []).filter((entry) => entry.status === "تمت").flatMap((entry) => entry.lines.filter((line) => line.account === code).map((line) => line.debit - line.credit)));
      return own + sum(accounts.filter((a) => a.parent === code).map((a) => accountBalance(a.code)));
    };
    const treeRows = (parent: string, depth = 0): ReactNode[] => accounts.filter((a) => a.parent === parent).map((a) => <Fragment key={a.code}>
      <tr><td><span style={{ paddingInlineStart: depth * 18 }}>{a.code} · {a.name}</span></td><td>{fmt(accountBalance(a.code))}</td><td>{a.active ? "نشط" : "موقوف"}</td><td><Action kind="secondary" onClick={() => setStatementCode(a.code)}>كشف</Action> <Action kind="secondary" onClick={() => { setEditingAccount(a.code); setAccountCode(a.code); setAccountName(a.name); setAccountParent(a.parent); setTab("accounts"); }}>تعديل</Action> <Action kind="danger" onClick={() => run("finance.account.delete", { code: a.code })}>حذف</Action></td></tr>
      {treeRows(a.code, depth + 1)}
    </Fragment>);
    const nav = [["transactions", "المعاملات المالية"], ["requisitions", "الأذونات المالية"], ["treasuries", "الخزائن"], ["ledger", "تقرير حساب الأستاذ"], ["journal", "قيود اليومية"], ["accounts", "شجرة الحسابات"], ["centers", "مراكز التكلفة"], ["periods", "الفترات المغلقة"]];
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
              <Action type="button" onClick={() => onNavigate?.("إضافة عملية دفع عميل")}>+ إضافة عملية دفع</Action>
              <Action type="button" kind="secondary" onClick={() => { setTransactionSearch(""); setTransactionType("all"); setTransactionFrom(""); setTransactionTo(""); setTransactionPage(1); }}>إعادة ضبط</Action>
            </div>
          </div>
          <div className="erp-form-grid">
            <Field label="نوع العملية"><SelectInput value={transactionType} onChange={(event) => { setTransactionType(event.target.value); setTransactionPage(1); }}><option value="all">كل العمليات</option>{transactionTypes.map((type) => <option key={type} value={type}>{type}</option>)}</SelectInput></Field>
            <Field label="من تاريخ"><TextInput type="date" value={transactionFrom} onChange={(event) => { setTransactionFrom(event.target.value); setTransactionPage(1); }} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={transactionTo} onChange={(event) => { setTransactionTo(event.target.value); setTransactionPage(1); }} /></Field>
          </div>
          <SummaryCards items={[
            ["عدد المعاملات المطابقة", filteredTransactions.length],
            ["إجمالي قيمة المعاملات", fmt(transactionAmountTotal)],
            ["عدد أنواع العمليات", new Set(filteredTransactions.map((entry) => entry.type)).size]
          ]} />
          <DataTable headers={["الكود", "المصدر", "البيان", "المبلغ", "التاريخ", "الخزينة / الحساب", "الحالة", "إجراءات"]}>
            {visibleTransactions.map((entry) => <tr key={entry.id}>
              <td><span dir="ltr">{entry.id.slice(-8)}</span></td>
              <td>{entry.type}</td>
              <td>{entry.note || "—"}</td>
              <td><b>{fmt(Number(entry.amount) || 0)}</b></td>
              <td>{dateText(String(entry.createdAt || ""))}</td>
              <td>{transactionAccountName(entry.account)}</td>
              <td>{String(entry.type || "").startsWith("إلغاء") ? "عكس حركة" : "مسجلة"}</td>
              <td><Action type="button" kind="secondary" onClick={() => onNavigate?.(transactionDestination(entry.type))}>فتح المصدر</Action></td>
            </tr>)}
            {!visibleTransactions.length && <Empty>لا توجد معاملات محفوظة تطابق البحث والفلاتر المحددة.</Empty>}
          </DataTable>
          <div className="erp-form-actions">
            <Action type="button" kind="secondary" disabled={transactionPage <= 1} onClick={() => setTransactionPage((page) => Math.max(1, page - 1))}>السابق</Action>
            <span>صفحة {transactionPage} من {transactionPageCount} · آخر {snapshot.transactions.length} حركة محفوظة في سجل العمليات</span>
            <Action type="button" kind="secondary" disabled={transactionPage >= transactionPageCount} onClick={() => setTransactionPage((page) => Math.min(transactionPageCount, page + 1))}>التالي</Action>
          </div>
        </>}
        {tab === "journal" && <>
          <div className="erp-finance-toolbar"><Field label="بحث في القيود"><TextInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="رقم القيد أو البيان أو المصدر" /></Field><Action onClick={() => setShowEntry((v) => !v)}>{showEntry ? "إغلاق نموذج القيد" : "+ إضافة قيد يومية"}</Action></div>
          <div className="erp-form-grid">
            <Field label="من تاريخ"><TextInput type="date" value={journalFrom} onChange={(event) => setJournalFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={journalTo} onChange={(event) => setJournalTo(event.target.value)} /></Field>
            <Field label="الحالة"><SelectInput value={journalStatus} onChange={(event) => setJournalStatus(event.target.value)}><option value="all">كل الحالات</option><option value="تمت">مرحلة</option><option value="معلق">معلقة</option><option value="مرفوض">مرفوضة</option></SelectInput></Field>
          </div>
          {showEntry && <form className="erp-finance-entry" onSubmit={saveEntry}>
            <div className="erp-form-grid"><Field label="التاريخ"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field><Field label="البيان"><TextInput value={description} onChange={(e) => setDescription(e.target.value)} /></Field><label className="erp-finance-check"><input type="checkbox" checked={approvalRequired} onChange={(e) => setApprovalRequired(e.target.checked)} /> يتطلب اعتمادًا قبل الترحيل</label></div>
            <DataTable headers={enableCostCenters ? ["الحساب", "مركز التكلفة", "البيان", "مدين", "دائن", ""] : ["الحساب", "البيان", "مدين", "دائن", ""]}>
              {lines.map((line, index) => <tr key={index}>
                <td><SelectInput value={line.account} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, account: e.target.value } : x))}><option value="">اختر حسابًا</option>{leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</SelectInput></td>
                {enableCostCenters && <td><SelectInput value={line.costCenterId || ""} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, costCenterId: e.target.value } : x))}><option value="">بدون مركز</option>{(snapshot.costCenters || []).filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</SelectInput></td>}
                <td><TextInput value={line.note} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, note: e.target.value } : x))} /></td>
                <td><TextInput type="number" min="0" step="0.01" value={line.debit} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, debit: e.target.value, credit: e.target.value ? "" : x.credit } : x))} /></td>
                <td><TextInput type="number" min="0" step="0.01" value={line.credit} onChange={(e) => setLines((old) => old.map((x, i) => i === index ? { ...x, credit: e.target.value, debit: e.target.value ? "" : x.debit } : x))} /></td>
                <td><Action type="button" kind="danger" onClick={() => setLines((old) => old.length > 2 ? old.filter((_, i) => i !== index) : old)}>×</Action></td>
              </tr>)}
            </DataTable>
            <div className="erp-finance-total"><span>المدين: {fmt(debitTotal)}</span><span>الدائن: {fmt(creditTotal)}</span><b>{Math.abs(debitTotal-creditTotal)<0.001 && debitTotal>0 ? "القيد متزن" : "القيد غير متزن"}</b></div>
            <div className="erp-form-actions"><Action type="button" kind="secondary" onClick={() => setLines((old) => [...old, { account: "", note: "", debit: "", credit: "", costCenterId: "" }])}>+ إضافة سطر</Action><Action type="submit">حفظ وترحيل القيد</Action></div>
          </form>}
          <DataTable headers={["رقم القيد اليومي", "المصدر / البيان", "المرجع", "التاريخ", "المبلغ", "الحالة"]}>
            {journals.map((entry) => <tr key={entry.id}><td>{entry.no}</td><td>{entry.description || entry.source}</td><td>{journalReference(entry)}</td><td>{dateText(entry.date)}</td><td>{fmt(entry.total)}</td><td>{entry.status}</td></tr>)}
            {!journals.length && <Empty>لا توجد قيود يومية تطابق البحث والفترة والحالة المحددة.</Empty>}
          </DataTable>
        </>}
        {tab === "accounts" && <>
          <form className="erp-form-grid" onSubmit={saveAccount}>
            <Field label="كود الحساب"><TextInput value={accountCode} onChange={(e) => setAccountCode(e.target.value)} required disabled={!!editingAccount} /></Field>
            <Field label="اسم الحساب"><TextInput value={accountName} onChange={(e) => setAccountName(e.target.value)} required /></Field>
            <Field label="الحساب الرئيسي"><SelectInput value={accountParent} onChange={(e) => setAccountParent(e.target.value)}><option value="">حساب رئيسي</option>{accounts.filter((a) => a.active && a.code !== editingAccount).map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</SelectInput></Field>
            <div className="erp-form-actions"><Action type="submit">{editingAccount ? "حفظ التعديل" : "إضافة حساب"}</Action>{editingAccount && <Action type="button" kind="secondary" onClick={() => { setEditingAccount(""); setAccountCode(""); setAccountName(""); setAccountParent(""); }}>إلغاء التعديل</Action>}</div>
          </form>
          <DataTable headers={["الحساب", "الرصيد", "الحالة", "الإجراءات"]}>{treeRows("")}{!accounts.length && <Empty />}</DataTable>
          {statementCode && <Panel title={"كشف حساب · " + (accounts.find((a) => a.code === statementCode)?.name || statementCode)}><Action kind="secondary" onClick={() => setStatementCode("")}>إغلاق الكشف</Action><DataTable headers={["القيد", "التاريخ", "البيان", "مدين", "دائن"]}>{(snapshot.journalEntries || []).filter((entry) => entry.status === "تمت").flatMap((entry) => entry.lines.filter((line) => line.account === statementCode).map((line) => <tr key={entry.id + statementCode}><td>{entry.no}</td><td>{dateText(entry.date)}</td><td>{line.note || entry.description}</td><td>{fmt(line.debit)}</td><td>{fmt(line.credit)}</td></tr>))}</DataTable></Panel>}
        </>}
        {tab === "treasuries" && <>
          <div className="erp-finance-tabs">{[["cash", "الخزائن النقدية"], ["bank", "الحسابات البنكية"], ["employee", "عهد الموظفين"], ["pos", "صناديق نقاط البيع"]].map(([key, label]) => <button type="button" key={key} className={treasuryTab === key ? "active" : ""} onClick={() => setTreasuryTab(key as "cash" | "bank" | "employee" | "pos")}>{label}</button>)}</div>
          <form className="erp-form-grid" onSubmit={saveTreasury}>
            <Field label="اسم الخزنة / البنك"><TextInput value={treasuryName} onChange={(e) => setTreasuryName(e.target.value)} required /></Field>
            <Field label="قسم الخزينة / الصندوق"><SelectInput value={treasuryCategory} onChange={(e) => { const category = e.target.value as "cash" | "bank" | "employee" | "pos"; setTreasuryCategory(category); setTreasuryType(category === "bank" ? "bank" : "cash"); }}><option value="cash">خزينة نقدية</option><option value="bank">حساب بنكي</option><option value="employee">عهدة موظف</option><option value="pos">صندوق نقطة بيع</option></SelectInput></Field>
            <Field label="الحساب المحاسبي"><SelectInput value={treasuryCode} onChange={(e) => setTreasuryCode(e.target.value)}>{leafAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</SelectInput></Field>
            <Field label="الفرع"><SelectInput value={treasuryBranch} onChange={(e) => setTreasuryBranch(e.target.value)}>{activeBranches.map((b) => <option key={b.id} value={b.id}>{b.n}</option>)}</SelectInput></Field><label className="erp-finance-check"><input type="checkbox" checked={treasuryReceive} onChange={(e) => setTreasuryReceive(e.target.checked)} /> أذونات الاستلام</label><label className="erp-finance-check"><input type="checkbox" checked={treasuryIssue} onChange={(e) => setTreasuryIssue(e.target.checked)} /> أذونات الصرف</label>
            <div className="erp-form-actions"><Action type="submit">إضافة خزنة / بنك</Action></div>
          </form>
          <DataTable headers={["الاسم", "القسم", "الحساب", "الفرع", "الرصيد", "الصلاحيات"]}>{(snapshot.treasuries || []).filter((t) => (t.category || (t.type === "bank" ? "bank" : "cash")) === treasuryTab).map((t) => <tr key={t.id}><td>{t.name}</td><td>{t.category === "employee" ? "عهدة موظف" : t.category === "pos" ? "صندوق نقطة بيع" : t.type === "bank" ? "حساب بنكي" : "خزينة نقدية"}</td><td>{t.code}</td><td>{snapshot.branches.find((b) => b.id === t.branchId)?.n || "—"}</td><td>{fmt(accountBalance(t.code))}</td><td>{t.receive ? "استلام" : ""} {t.issue ? "صرف" : ""}</td></tr>)}{!(snapshot.treasuries || []).some((t) => (t.category || (t.type === "bank" ? "bank" : "cash")) === treasuryTab) && <Empty>لا توجد سجلات في هذا القسم.</Empty>}</DataTable>
        </>}
        {tab === "requisitions" && <DataTable headers={["رقم القيد", "البيان", "المبلغ", "التاريخ", "الإجراء"]}>
          {(snapshot.journalEntries || []).filter((entry) => entry.status === "معلق").map((entry) => <tr key={entry.id}><td>{entry.no}</td><td>{entry.description}</td><td>{fmt(entry.total)}</td><td>{dateText(entry.date)}</td><td><Action onClick={() => run("finance.entry.status", { entryId: entry.id, status: "تمت" })}>اعتماد</Action> <Action kind="danger" onClick={() => run("finance.entry.status", { entryId: entry.id, status: "مرفوض" })}>رفض</Action></td></tr>)}
          {!(snapshot.journalEntries || []).some((entry) => entry.status === "معلق") && <Empty>لا توجد أذونات مالية معلقة.</Empty>}
        </DataTable>}
        {tab === "centers" && <>
          <form className="erp-form-grid" onSubmit={saveCenter}>
            <Field label="كود المركز"><TextInput value={centerCode} onChange={(event) => setCenterCode(event.target.value)} required /></Field>
            <Field label="اسم مركز التكلفة"><TextInput value={centerName} onChange={(event) => setCenterName(event.target.value)} required /></Field>
            <Field label="الحالة"><SelectInput value={centerActive ? "active" : "inactive"} onChange={(event) => setCenterActive(event.target.value === "active")}><option value="active">نشط</option><option value="inactive">موقوف</option></SelectInput></Field>
            <div className="erp-form-actions"><Action type="submit">{editingCenterId ? "حفظ التعديل" : "إضافة مركز تكلفة"}</Action>{editingCenterId && <Action type="button" kind="secondary" onClick={() => { setEditingCenterId(""); setCenterCode(""); setCenterName(""); setCenterActive(true); }}>إلغاء التعديل</Action>}</div>
          </form>
          <DataTable headers={["الكود", "مركز التكلفة", "الحالة", "الإجراءات"]}>{(snapshot.costCenters || []).map((center) => <tr key={center.id}><td>{center.code}</td><td>{center.name}</td><td>{center.active ? "نشط" : "موقوف"}</td><td><Action kind="secondary" onClick={() => editCenter(center)}>تعديل</Action> <Action kind="secondary" onClick={() => void run("finance.center.save", { center: { ...center, active: !center.active } })}>{center.active ? "إيقاف" : "تفعيل"}</Action></td></tr>)}{!(snapshot.costCenters || []).length && <Empty>لا توجد مراكز تكلفة.</Empty>}</DataTable>
        </>}
        {tab === "periods" && <>
          <form className="erp-form-grid" onSubmit={savePeriod}><Field label="اسم الفترة"><TextInput value={periodName} onChange={(e) => setPeriodName(e.target.value)} required /></Field><Field label="إقفال حتى تاريخ"><TextInput type="date" value={periodDate} onChange={(e) => setPeriodDate(e.target.value)} required /></Field><div className="erp-form-actions"><Action type="submit" kind="danger">إقفال الفترة</Action></div></form>
          <p className="erp-muted">الإقفال يمنع تسجيل أو اعتماد أي قيد بتاريخ يساوي أو يسبق تاريخ الإقفال. لا يتم إنشاء قيد إقفال للأرباح والخسائر تلقائيًا في هذه المرحلة.</p>
          <DataTable headers={["اسم الفترة", "مغلقة حتى", "تاريخ التسجيل"]}>{(snapshot.accountingPeriods || []).map((p) => <tr key={p.id}><td>{p.name}</td><td>{dateText(p.date)}</td><td>{dateText(p.closedAt.slice(0,10))}</td></tr>)}{!(snapshot.accountingPeriods || []).length && <Empty>لا توجد فترات مغلقة.</Empty>}</DataTable>
        </>}
        {tab === "ledger" && <Panel title={"تقرير حساب الأستاذ · " + (accounts.find((account) => account.code === ledgerAccount)?.name || "الحساب غير محدد")} hint="حركات الخزينة والبنوك من سجل النقدية، وبقية الحسابات من القيود المرحلة، دون تكرار حركة النقدية مرتين.">
          <div className="erp-form-grid">
            <Field label="الحساب"><SelectInput value={ledgerAccount} onChange={(event) => setLedgerAccountCode(event.target.value)}><option value="">اختر حسابًا</option>{accountsForLedger.map((account) => <option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}</SelectInput></Field>
            <Field label="من تاريخ"><TextInput type="date" value={ledgerFrom} onChange={(event) => setLedgerFrom(event.target.value)} /></Field>
            <Field label="إلى تاريخ"><TextInput type="date" value={ledgerTo} onChange={(event) => setLedgerTo(event.target.value)} /></Field>
            <Field label="بحث في القيود"><TextInput value={ledgerSearch} onChange={(event) => setLedgerSearch(event.target.value)} placeholder="رقم القيد أو المصدر أو البيان" /></Field>
          </div>
          <SummaryCards items={[
            ["الرصيد السابق", fmt(ledgerOpeningBalance)],
            ["إجمالي المدين", fmt(ledgerDebitTotal)],
            ["إجمالي الدائن", fmt(ledgerCreditTotal)],
            ["الرصيد حتى نهاية الفترة", fmt(ledgerClosingBalance)]
          ]} />
          <DataTable headers={["قيد اليومية", "المصدر", "التاريخ", "الوصف", "مدين", "دائن", "الرصيد"]}>
            {visibleLedgerRows.map((line) => <tr key={line.id}>
              <td>{line.no}</td><td>{line.source}</td><td>{dateText(line.date)}</td><td>{line.description || "—"}</td>
              <td>{fmt(line.debit)}</td><td>{fmt(line.credit)}</td><td><b>{fmt(line.balance)}</b></td>
            </tr>)}
            {!visibleLedgerRows.length && <Empty>لا توجد قيود مرحلة على الحساب خلال الفترة المحددة.</Empty>}
          </DataTable>
          {!accountsForLedger.length && <p className="erp-muted">أضف حسابًا نشطًا في شجرة الحسابات أولًا حتى يظهر كشف الأستاذ.</p>}
        </Panel>}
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
    SupplierAddScreen: () => ReactNode;
    CustomerAddScreen: () => ReactNode;
    CustomerPaymentScreen: () => ReactNode;
    InvoiceScreen: (props: { name: string }) => ReactNode;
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
      SupplierAddScreen: () => renderers.current.SupplierAddScreen(),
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
    if (page === "نقاط البيع" || page === "نظام الكاشير") return <Stable.PosScreen />;
    if (page === "المخزون") return <Stable.InventoryScreen />;
    if (page === "المالية والمحاسبة") return <Stable.FinanceAccountingScreen />;
    if (page === "عروض الأسعار") return <Stable.QuotesScreen />;
    if (page === "إضافة طلب شراء") return <Stable.PurchaseOrderScreen />;
    if (page === "إضافة فاتورة") return <Stable.InvoiceScreen name="المبيعات" />;
    if (page === "المبيعات" || page === "المشتريات" || page === "مرتجع مبيعات" || page === "مرتجع مشتريات") return <Stable.InvoiceScreen name={page} />;
    if (page === "السداد") return <Stable.VoucherScreen />;
    if (page === "إضافة عملية دفع عميل") return <Stable.CustomerPaymentScreen />;
    if (page === "المنتجات") return <Stable.ItemsScreen />;
    if (page === "العملاء والموردون") return <Stable.PartiesScreen />;
    if (page === "إضافة مورد") return <Stable.SupplierAddScreen />;
    if (page === "إضافة عميل") return <Stable.CustomerAddScreen />;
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
    if (page === "مركز التقارير") return <Stable.ReportsScreen />;
    if (page === "تقارير المبيعات") return <Stable.SalesReportsScreen />;
    if (page === "نظام إدارة الموارد البشرية (HRMS)") return <HrmsScreen snapshot={snapshot} onCommit={onCommit} userRole={userRole || ""} username={username || ""} authSession={authSession} />;
    if (page === "إدارة العملاء والصفقات" || page === "المشاريع والمهام") return <ManagementWorkspaces page={page} snapshot={snapshot} onCommit={onCommit} username={username || ""} />;
    if (page === "الموافقات") return <ApprovalsScreen snapshot={snapshot} onCommit={onCommit} username={username || ""} />;
    if (page === "المنيو الإلكتروني") return <DigitalCommerceScreen snapshot={snapshot} authSession={authSession} />;
    if (page === "إدارة نشاط الملابس" || page === "نظام إدارة الملابس") return <ClothingCommerceScreen snapshot={snapshot} onCommit={onCommit} />;
    if (page === "دليل الأنظمة" || BUSINESS_SYSTEM_PAGES.includes(page)) return <BusinessSystemsScreen page={page} snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate || (() => undefined)} allowedSystemKeys={allowedSystemKeys} />;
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
          ? <LocalUsersScreen currentRole={userRole} roles={snapshot.systemSettings.roles.map(role => role.name)} branches={activeBranches.map(branch => ({ id: branch.id, n: branch.n }))} />
          : <Panel title="المستخدمون"><p>إدارة المستخدمين المحليين متاحة لمدير البرنامج فقط.</p></Panel>;
      }
      return <SystemAdminScreen snapshot={snapshot} onCommit={onCommit} authToken={authSession?.token} allowedPages={allowedPages} />;
    }
    if (page === "الإعدادات") return <SystemSettingsScreen snapshot={snapshot} onCommit={onCommit} authSession={authSession} />;
    if (page === "البائعين") return <Stable.CrudPeopleScreen mode="sellers" />;
    if (page === "العمولات") return <Stable.CommissionScreen />;
    if (page === "الورديات") return <Stable.ShiftScreen />;
    return <Panel title={page}><p className="erp-muted">هذه الشاشة غير مفعّلة بعد.</p></Panel>;
  }

  return <PageTextOverridesContext.Provider value={textOverrides}><div className="erp-workspace">
    <div className="erp-page-title">
      <div><span>REE ERP</span><h1>{usePageText(page)}</h1></div>
      <small>بيانات محدثة من قاعدة المتجر · {new Date().toLocaleDateString("ar-EG")}</small>
    </div>
    {PageContent()}
    {messageBox()}
  </div></PageTextOverridesContext.Provider>;
}