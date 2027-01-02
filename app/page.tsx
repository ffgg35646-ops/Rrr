"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  AuthSession, EMPTY_SNAPSHOT, LocalOperation, ShopSnapshot, localDb, switchLocalDbScope, type LocalUserRecord
} from "@/lib/local-db";
import { applyShopOperation, normaliseSnapshot, formatMoney } from "@/lib/shop-data";
import { canApplyOperation, canAccessBranchOperation, hasModulePermission, getAllowedHRMSTabs, HRMS_NAVIGATION_PAGE_TABS, HRMS_NAVIGATION_PAGES } from "@/lib/access-control";
import { chunkSyncOperations } from "@/lib/sync-policy";
import { clearBusinessIdentity } from "@/lib/data-reset-policy";
import ErpWorkspace from "@/components/erp-workspace";
import type { AuditLogEntry } from "@/components/operations-center-screen";
import { type SyncModeName, type SyncSide } from "@/components/sync-management-screen";
import SyncWorkspaceScreen from "@/components/sync-workspace-screen";
import ScaleDiagnosticsScreen from "@/components/scale-diagnostics-screen";
import SystemLogo from "@/components/system-logo";
import LicenseGate, { type LicenseStatus } from "@/components/license-gate";
import LicenseHomeCard from "@/components/license-home-card";
import { apiUrl, licenseApiUrl, LICENSE_SERVER_BASE_URL } from "@/lib/license-server";
import { DEFAULT_PLATFORM_CATALOG, normalisePlatformCatalog, pagesForDomain, PAGE_GROUPS, BOOKING_ENABLED_SYSTEM_KEYS, type PlatformCatalog } from "@/lib/platform-catalog";
import { getBusinessNavigationLabel, getBusinessTerminology, getBusinessTerminologyOverrides } from "@/lib/business-terminology";

const PAGE_ICONS: Record<string, string> = {
  "الرئيسية": "⌂", "إضافة طلب شراء": "🛍️", "عروض الأسعار": "📑",
  "المبيعات": "🛒", "المشتريات": "📦", "مرتجع مبيعات": "↩️", "مرتجع مشتريات": "↪️",
  "السداد": "💳", "مدفوعات الموردين": "💸", "إضافة عملية دفع عميل": "💰", "نقاط البيع": "🧮",
  "العملاء": "👤", "الموردون": "🏭",
  "المخزون": "📦", "المنتجات": "🏷️", "تحويلات بين الفروع": "🔄", "الجرد": "📋", "الشركاء": "🤝",
  "الخزينة والمالية": "💰", "الخزينة": "🏦", "البنوك": "🏛️", "المحافظ": "👛", "المصروفات والإيرادات": "💵",
  "الحسابات": "🧮", "كشف حساب تفصيلي": "📃", "مركز التقارير": "📊", "مركز التنبيهات": "🔔", "سجل العمليات": "🧾",
  "مركز الاستعلامات": "🔎", "تقارير المبيعات": "📈", "تقارير المخزون": "📦",
  "المستخدمين": "👥", "المزامنة": "🔄", "استيراد وتصدير البيانات": "⇅", "الفروع": "🏢", "الإعدادات": "⚙️", "النسخ الاحتياطي": "💾",
  "الورديات": "🕒", "الموافقات": "✅", "المشاريع والمهام": "🗂️", "ملاحظاتي": "📝", "دليل الهاتف": "📇",
  "نظام إدارة المطاعم": "🍽️", "نظام إدارة الملابس": "👕", "نظام إدارة العيادات": "🩺", "نظام إدارة الشحن": "🚚", "نظام إدارة الملاعب": "⚽",
  "نظام إدارة المدرسين": "👨‍🏫", "نظام إدارة السوبر ماركت": "🛒", "نظام إدارة المزارع": "🌾", "نظام إدارة المصانع": "🏭", "نظام إدارة الفواكه والخضروات": "🍎", "نظام إدارة الخزينة والتصوير": "📸",
  "نظام إدارة الصيدليات": "💊", "نظام إدارة الجيمات": "🏋️", "نظام إدارة العقارات": "🏠", "الحجوزات": "📅",
  "مواعيد الحجوزات": "🗓️", "عملاء الحجوزات": "👥", "مقدمو الخدمة": "🧑‍💼", "خدمات الحجوزات": "🧾",
  "باقات الحجوزات": "🎟️", "اشتراكات الحجوزات": "🔖", "مدفوعات الحجوزات": "💳",
  "تقارير الحجوزات": "📊", "إعدادات الحجز": "⚙️"
};
function pageIcon(label: string, group = ""): string {
  if (PAGE_ICONS[label]) return PAGE_ICONS[label];
  if (group === "التقارير") return "📊";
  if (group === "الخزينة والمالية") return "💼";
  if (group === "الموارد البشرية") return "👥";
  if (group === "المخزون والمنتجات") return "📦";
  if (group === "إدارة النظام") return "⚙️";
  return "📁";
}

const DOMAIN_ICON_PATHS: Record<string, string> = {
  cashier: "M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 8h6M9 12h6M9 16h3",
  restaurant: "M7 3v7a3 3 0 0 0 6 0V3M10 3v18M18 3v18M18 3c-2 3-2 6 0 8",
  cafe: "M4 8h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Zm13 2h2a2 2 0 1 1 0 4h-2M7 4c-1 1 1 2 0 3m5-3c-1 1 1 2 0 3",
  "clothing-commerce": "M8 4 4 7l2 5 3-1v9h6v-9l3 1 2-5-4-3-2 2h-4L8 4Z",
  clinic: "M12 3v5m-2.5-2.5h5M7 8v5a5 5 0 0 0 10 0V8M12 18v3",
  shipping: "M3 6h11v11H3zM14 10h4l3 3v4h-7M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  playgrounds: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-3 1.5 3 4.5-3 4.5-5.5 1.5M15 4.5 12 9l3 4.5 5.5 1.5M12 9v12",
  teachers: "M3 5h18v13H3zM8 21h8M8 9h8M8 13h5",
  supermarket: "M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 1.9-1.4L22 8H6M10 21h.01M18 21h.01",
  farms: "M12 21V11m0 4C5 15 4 9 4 7c5 0 8 2 8 8Zm0-3c0-6 4-9 8-9 0 5-2 9-8 9Z",
  factories: "M3 21V10l6 3V9l6 4V6h3v7l3-2v10H3ZM7 17h2m3 0h2m3 0h2",
  pharmacy: "M8 4a4 4 0 0 0 0 8h8a4 4 0 0 0 0-8H8Zm4 0v8m-3 5h6m-3-3v6",
  gym: "M3 9v6m4-9v12m10-12v12m4-9v6M7 12h10",
  "real-estate": "m3 11 9-8 9 8M5 10v11h14V10M9 21v-7h6v7",
  "computer-shop": "M3 4h18v13H3zM8 21h8m-4-4v4",
  "law-office": "M12 3v17m-7 0h14M5 7h14M7 7l-4 7h8L7 7Zm10 0-4 7h8l-4-7ZM9 3h6",
  "spare-parts": "M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  salon: "M5 5l14 14M19 5 5 19M5 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm14 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  "flight-booking": "m3 11 18-6-6 18-3-8-9-4Zm9 4 5-5",
  "driving-school": "M3 15l2-6h14l2 6v5h-3v-2H6v2H3v-5Zm3-6 2-4h8l2 4M6 14h.01M18 14h.01",
  "business-management": "M3 21V7h18v14H3Zm5-14V4h8v3M7 11h10M7 15h10",
  "mobile-electronics": "M7 2h10v20H7zM10 5h4m-2 14h.01",
  "home-electrical": "M9 3v6m6-6v6M7 9h10v3a5 5 0 0 1-10 0V9Zm5 8v4m-3 0h6",
  "building-materials": "M3 7h8v6H3zM13 7h8v6h-8zM3 15h8v6H3zM13 15h8v6h-8z",
  "cosmetics-perfumes": "M9 3h6v4H9zM8 7h8l2 14H6L8 7Zm2 5h4",
  "car-parts": "M3 14l2-6h14l2 6v5h-3v-2H6v2H3v-5Zm4-6 2-3h6l2 3M7 14h.01M17 14h.01",
  bookstores: "M4 4h6a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4zM20 4h-4a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h4z",
  "computers-laptops": "M4 4h16v12H4zM2 20h20l-2-4H4l-2 4Z",
  "electrical-lighting": "M9 18h6m-5 3h4m-2-19a7 7 0 0 0-4 12c1 1 1 2 1 4h6c0-2 0-3 1-4a7 7 0 0 0-4-12Z",
  "tools-hardware": "m14 6 4-3 4 4-3 4-3-1-8 8a2 2 0 0 1-3-3l8-8-1-1Z",
  paints: "M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a1 1 0 0 1 0-2h3a5 5 0 0 0 5-5c0-4-4-7-9-7ZM7 11h.01M10 7h.01M15 7h.01M18 11h.01",
  furniture: "M4 11V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v4M3 12h18v6H3zM5 18v3m14-3v3M3 12V9m18 3V9",
  "detergents-plastics": "M9 3h6v3l2 2v13H7V8l2-2V3Zm0 5h6m-5 5h4",
  "toys-gifts": "M4 10h16v11H4zM2 7h20v3H2zM12 7v14m0-14c-5 0-7-5-3-5 2 0 3 3 3 5Zm0 0c5 0 7-5 3-5-2 0-3 3-3 5Z",
  "medical-supplies": "M8 3h8v18H8zM3 8h18v8H3z",
  "agri-supplies": "M12 21V9m0 5C5 14 4 9 4 6c5 0 8 2 8 8Zm0-4c0-5 4-8 8-8 0 5-2 8-8 8Z",
  "motorcycle-parts": "M5 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm14 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 14h5l3-5h3M10 9h3l3 5M4 11l3-4h4",
  "watches-accessories": "M9 2h6l1 4H8l1-4Zm-1 16h8l-1 4H9l-1-4Zm0-12h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z",
  "other-business": "M3 21V6h18v15H3ZM7 6V3h10v3M7 11h3m4 0h3m-10 5h3m4 0h3",
  custom: "M4 21V8l8-5 8 5v13H4Zm5 0v-7h6v7M8 10h.01M16 10h.01"
};

function businessDomainIconKey(key: string, name = ""): string {
  if (key !== "custom" && DOMAIN_ICON_PATHS[key]) return key;
  const value = name.toLocaleLowerCase();
  if (/مطعم|مقهى|كافيه|مخبز|طعام|restaurant|cafe/.test(value)) return "restaurant";
  if (/ملابس|أزياء|أقمشة|clothing|fashion/.test(value)) return "clothing-commerce";
  if (/ملاعب|ملعب|كرة|رياضي|sports|playground|football/.test(value)) return "playgrounds";
  if (/عياد|طبي|مستشفى|clinic|medical/.test(value)) return "clinic";
  if (/صيدل|دواء|pharmacy/.test(value)) return "pharmacy";
  if (/مدرس|تعليم|تدريب|teacher|school/.test(value)) return "teachers";
  if (/سوبر|بقال|ماركت|supermarket|grocery/.test(value)) return "supermarket";
  if (/مزرع|زراع|أعلاف|farm|agri/.test(value)) return "farms";
  if (/مصنع|تصنيع|factory/.test(value)) return "factories";
  if (/عقار|مقاول|بناء|real estate/.test(value)) return "real-estate";
  if (/كمبيوتر|إلكترون|موبايل|computer|electronics/.test(value)) return "computer-shop";
  if (/سيار|قطع غيار|car parts/.test(value)) return "car-parts";
  if (/صالون|حلاق|تجميل|salon/.test(value)) return "salon";
  if (/محاسب|كاشير|نقدية|cashier/.test(value)) return "cashier";
  return "custom";
}

const DOMAIN_ICON_PALETTES: Record<string, { background: string; stroke: string; accent: string }> = {
  restaurant: { background: "#fff0df", stroke: "#b85f28", accent: "#f2a65a" },
  "clothing-commerce": { background: "#fce8f0", stroke: "#a74470", accent: "#e58bad" },
  clinic: { background: "#e5f1ff", stroke: "#326da8", accent: "#82b7ed" },
  pharmacy: { background: "#e5f6ed", stroke: "#287a55", accent: "#83cda6" },
  teachers: { background: "#f1eaff", stroke: "#7050a5", accent: "#b39add" },
  supermarket: { background: "#e3f5f1", stroke: "#247d70", accent: "#7bc9ba" },
  farms: { background: "#edf5df", stroke: "#5d8135", accent: "#a9ca72" },
  factories: { background: "#e9eef4", stroke: "#52677d", accent: "#9aafc4" },
  "real-estate": { background: "#e9eefb", stroke: "#4d6398", accent: "#9caddd" },
  "computer-shop": { background: "#e5effb", stroke: "#3c6796", accent: "#91b8e3" },
  cashier: { background: "#e7f4f3", stroke: "#367d79", accent: "#8bcac5" },
  salon: { background: "#f8eafa", stroke: "#96549d", accent: "#d5a0d9" },
  "law-office": { background: "#f1eee7", stroke: "#776648", accent: "#c7b58d" },
  "flight-booking": { background: "#e8f3fb", stroke: "#39749b", accent: "#91c6e5" },
  "driving-school": { background: "#f8f0df", stroke: "#98712f", accent: "#d9b56e" },
  custom: { background: "#edf0f5", stroke: "#58677d", accent: "#a8b5c7" }
};

function BusinessDomainIcon({domainKey, name, size = 34}: {domainKey: string; name?: string; size?: number}) {
  const iconKey = businessDomainIconKey(domainKey, name);
  const palette = DOMAIN_ICON_PALETTES[iconKey] || DOMAIN_ICON_PALETTES.custom;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="46" height="46" rx="15" fill={palette.background} stroke={palette.accent} strokeOpacity=".48" />
      <path d={DOMAIN_ICON_PATHS[iconKey]} transform="translate(12 12)" stroke={palette.stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="38" cy="10" r="2.2" fill={palette.accent} />
    </svg>
  );
}

const ACCOUNT_NAMES = ["الخزينة", "البنك", "المحفظة"];
function friendlyError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (!message) return fallback;
  if (/(failed to fetch|networkerror|network request failed|fetch failed|econn|enotfound|timeout|timed out|err_name_not_resolved|err_connection|load failed)/i.test(message)) {
    return "تعذر الاتصال بموقع السيستم. تأكد من اتصال الإنترنت ورابط الموقع، ثم أعد المحاولة. لم يتم التحقق من البريد أو كلمة المرور.";
  }
  if (/(mongo|mongodb|database|server|internal server|writeconflict|transienttransaction|authentication failed|unsupported state|unable to authenticate|500|502|503|504)/i.test(message)) {
    return "وصلنا إلى موقع السيستم، لكن خدمة الحسابات غير متاحة حاليًا. المشكلة ليست حكمًا على البريد أو كلمة المرور؛ حاول لاحقًا أو راجع إعدادات السيرفر.";
  }
  return message;
}

const MENU: Record<string, string[]> = {
  "المبيعات": ["المبيعات", "مرتجع مبيعات", "عروض الأسعار", "العملاء", "إضافة عملية دفع عميل", "نقاط البيع"],
  "الحجوزات": ["الحجوزات", "مواعيد الحجوزات", "عملاء الحجوزات", "مقدمو الخدمة", "خدمات الحجوزات", "باقات الحجوزات", "اشتراكات الحجوزات", "مدفوعات الحجوزات", "تقارير الحجوزات", "إعدادات الحجز"],
  "المشتريات": ["المشتريات", "مرتجع مشتريات", "إضافة طلب شراء", "الموردون", "مدفوعات الموردين"],
  "المخزون والمنتجات": ["المخزون", "المنتجات", "تحويلات بين الفروع", "مخزون أول المدة", "الجرد", "تسوية سريعة", "التوالف والهالك", "ملصقات الباركود"],
  "الخزينة والمالية": ["المالية والمحاسبة", "الورديات", "الخزينة", "البنوك", "المحافظ", "المصروفات والإيرادات", "الحسابات", "كشف حساب تفصيلي", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "التحويلات المالية", "الشركاء"],
  "التقارير": ["مركز التقارير", "مركز التنبيهات", "تقارير المبيعات", "التقارير المالية والموارد البشرية", "مركز الاستعلامات", "تقارير المخزون", "تقارير الحسابات", "الحسابات الختامية"],
  "الموارد البشرية": HRMS_NAVIGATION_PAGES,
  "إدارة النظام": ["المستخدمين", "سجل العمليات", "المزامنة", "استيراد وتصدير البيانات", "النسخ الاحتياطي", "الفروع", "البائعين", "العمولات", "الإعدادات", "ملاحظاتي"],
  "الأنظمة المتخصصة": PAGE_GROUPS["الأنظمة المتخصصة"],
};

const BOOKING_NAVIGATION_PAGES = new Set([
  "الحجوزات", "مواعيد الحجوزات", "عملاء الحجوزات", "مقدمو الخدمة", "خدمات الحجوزات",
  "باقات الحجوزات", "اشتراكات الحجوزات", "مدفوعات الحجوزات",
  "تقارير الحجوزات", "إعدادات الحجز"
]);

type LoginResponse = {
  token: string;
  user: AuthSession["user"];
  offlineCredential: AuthSession["offlineCredential"];
  error?: string;
  message?: string;
  verificationRequired?: boolean;
};


function buildGlobalSearchResults(snapshot: ShopSnapshot, query: string, pages: string[]) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [] as Array<{ title: string; detail: string; page: string; kind: string }>;
  const results: Array<{ title: string; detail: string; page: string; kind: string }> = [];
  const add = (title: string, detail: string, page: string, kind: string) => {
    if ((title + " " + detail).toLocaleLowerCase().includes(term) && results.length < 120 &&
        !results.some((item) => item.page === page && item.title === title && item.detail === detail)) {
      results.push({ title, detail, page, kind });
    }
  };
  for (const page of pages) add(page, "صفحة في النظام", page, "صفحة");
  const collectionPages: Record<string, string> = {
    items: "المنتجات", categories: "المنتجات", docs: "المبيعات", invoiceDrafts: "المبيعات", quotes: "عروض الأسعار",
    parties: "العملاء", users: "المستخدمين", sellers: "البائعين", branches: "الفروع", businessPartners: "الشركاء",
    expenses: "المصروفات والإيرادات", transactions: "الخزينة", financeAccounts: "الحسابات", treasuries: "الخزينة",
    costCenters: "الحسابات", accountingPeriods: "الحسابات", stockLog: "المخزون", moves: "المخزون",
    counts: "الجرد", stockRequests: "المخزون", purchaseOrders: "المشتريات", projects: "المشاريع والمهام",
    projectTasks: "المشاريع والمهام", notes: "ملاحظاتي", contacts: "دليل الهاتف", checks: "الشيكات",
    vouchers: "الحسابات", journalEntries: "الحسابات", ledger: "كشف حساب تفصيلي", approvals: "الموافقات",
    cashierShifts: "الورديات", deliveryOrders: "المبيعات", crmLeads: "العملاء", capitalMovements: "الشركاء",
    partnerMovements: "الشركاء", clothingPromotions: "المنتجات"
  };
  const preferred = ["name", "title", "fullName", "username", "customerName", "supplierName", "productName", "n", "number", "code", "invoiceNumber", "phone", "email", "description", "note", "address"];
  const addCollection = (rows: unknown, page: string, kind: string) => {
    if (!Array.isArray(rows)) return;
    for (const raw of rows.slice(0, 5000)) {
      if (typeof raw === "string" || typeof raw === "number") {
        const value = String(raw).trim();
        if (value.toLocaleLowerCase().includes(term)) add(value, page, page, kind);
        continue;
      }
      if (!raw || typeof raw !== "object") continue;
      const record = raw as Record<string, unknown>;
      const strings: string[] = [];
      const seen = new Set<object>();
      const visit = (node: unknown, depth: number) => {
        if (depth > 5 || node == null) return;
        if (typeof node === "string" || typeof node === "number") {
          const value = String(node).trim();
          if (value && value.length < 180) strings.push(value);
          return;
        }
        if (typeof node !== "object" || seen.has(node)) return;
        seen.add(node);
        if (Array.isArray(node)) { for (const child of node.slice(0, 40)) visit(child, depth + 1); return; }
        for (const child of Object.values(node as Record<string, unknown>)) visit(child, depth + 1);
      };
      visit(record, 0);
      if (!strings.some((value) => value.toLocaleLowerCase().includes(term))) continue;
      const title = preferred.map((field) => record[field]).find((value) => typeof value === "string" || typeof value === "number");
      const displayTitle = title == null ? strings[0] || "سجل" : String(title);
      const detail = strings.filter((value) => value !== displayTitle).slice(0, 3).join(" · ") || page;
      add(displayTitle, detail, page, kind);
    }
  };
  const data = snapshot as unknown as Record<string, unknown>;
  for (const [key, rows] of Object.entries(data)) {
    const page = collectionPages[key];
    if (page) addCollection(rows, page, page);
  }
  const hrPages: Record<string, string> = {
    employees: "الموظفين", attendance: "الحضور والانصراف", leaves: "الإجازات", payroll: "مسيرات الرواتب",
    loans: "السلف", shifts: "الورديات", rewards: "المكافآت والجزاءات", applicants: "التوظيف",
    evaluations: "تقييم الأداء", contracts: "العقود"
  };
  const hrms = data.hrms && typeof data.hrms === "object" ? data.hrms as Record<string, unknown> : {};
  for (const [key, rows] of Object.entries(hrms)) addCollection(rows, hrPages[key] || "لوحة HRMS", "الموارد البشرية");
  const systems = data.businessSystems && typeof data.businessSystems === "object" ? data.businessSystems as Record<string, unknown> : {};
  for (const modules of Object.values(systems)) {
    if (!modules || typeof modules !== "object") continue;
    for (const [moduleKey, rows] of Object.entries(modules as Record<string, unknown>)) {
      const target = pages.find((page) => page.toLocaleLowerCase().includes(moduleKey.toLocaleLowerCase())) || "الأنظمة المتخصصة";
      addCollection(rows, target, "بيانات الأنظمة المتخصصة");
    }
  }
  const settings = data.systemSettings && typeof data.systemSettings === "object" ? data.systemSettings as Record<string, unknown> : {};
  for (const [key, rows] of Object.entries(settings)) {
    const target = key.toLowerCase().includes("role") ? "المستخدمين" : "الإعدادات";
    addCollection(rows, target, "الإعدادات");
  }
  return results.slice(0, 80);
}

function makeId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "op-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function syncBearerForSession(session: AuthSession) {
  // Remote staff must never inherit the paired device owner's bearer token.
  if (session.localUser) {
    if (session.remoteStaff) return session.token || "";
    return session.deviceOwner ? session.deviceToken || "" : "";
  }
  return session.token || session.deviceToken || "";
}

function canReplaceTenantSnapshot(session: AuthSession) {
  if (session.localUser) return Boolean(session.deviceOwner && !session.remoteStaff);
  return ["owner", "admin"].includes(String(session.user.role || "").trim().toLowerCase());
}

function hasBusinessSnapshotContent(snapshot: ShopSnapshot) {
  const defaults = EMPTY_SNAPSHOT;
  if (snapshot.name !== defaults.name ||
      JSON.stringify(snapshot.branches) !== JSON.stringify(defaults.branches) ||
      JSON.stringify(snapshot.financeAccounts) !== JSON.stringify(defaults.financeAccounts) ||
      JSON.stringify(snapshot.treasuries) !== JSON.stringify(defaults.treasuries) ||
      JSON.stringify(snapshot.systemSettings) !== JSON.stringify(defaults.systemSettings)) return true;
  const recordArrays = [
    "categories", "stockRequests", "items", "docs", "invoiceDrafts", "quotes", "crmLeads",
    "projects", "projectTasks", "cashierShifts", "deliveryOrders", "clothingPromotions",
    "capitalMovements", "approvals", "purchaseOrders", "journalEntries", "vouchers", "ledger",
    "checks", "matches", "stockLog", "partyLog", "expenses", "moves", "users", "notes",
    "sellers", "businessPartners", "partnerMovements", "openedBranches", "counts", "transactions"
  ] as const;
  if (recordArrays.some(key => Array.isArray(snapshot[key]) && snapshot[key].length > 0)) return true;
  if (snapshot.parties.length > 2 || snapshot.branches.length > 1) return true;
  if (snapshot.balances.some(value => Number(value || 0) !== 0) ||
      snapshot.week.some(value => Number(value || 0) !== 0) ||
      Number(snapshot.buy || 0) !== 0 || Number(snapshot.exp || 0) !== 0) return true;
  if (Object.values(snapshot.hrms || {}).some(rows => Array.isArray(rows) && rows.length > 0)) return true;
  if (Object.values(snapshot.businessSystems || {}).some(modules =>
    Object.values(modules || {}).some(rows => Array.isArray(rows) && rows.length > 0)
  )) return true;
  return Boolean(snapshot.businessDomainKey || snapshot.businessStoreName || snapshot.businessSpecialization);
}

function localStaffSyncSignature(users: LocalUserRecord[]) {
  return users
    .filter(user => !["admin", "owner"].includes(String(user.role || "").trim().toLowerCase()))
    .map(user => [
      user.id, user.username, user.fullName, user.email, user.phone, user.employeeId, user.role,
      user.branchId, user.updatedAt, user.active ? "1" : "0", user.salt, user.passwordHash,
      JSON.stringify(user.pages || {}), JSON.stringify(user.branchIds || [])
    ].join("~"))
    .sort()
    .join("|");
}

async function passwordDigest(password: string, salt: string) {
  const enc = new TextEncoder();
  const key = await window.crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: enc.encode(salt),
    iterations: 310000,
    hash: "SHA-256"
  }, key, 256);
  return Array.from(new Uint8Array(bits)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

export default function HomePage() {
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const authRef = useRef<AuthSession | null>(auth);
  const manualSyncRef = useRef<(() => Promise<void>) | null>(null);
  const webSnapshotHydrationRef = useRef<string>("");
  const [startupReady, setStartupReady] = useState(false);
  const [snapshot, setSnapshot] = useState<ShopSnapshot>(EMPTY_SNAPSHOT);
  // Keep long-lived polling callbacks on the newest session without restarting
  // their intervals whenever the license endpoint rotates a device token.
  useEffect(() => {
    authRef.current = auth;
    manualSyncRef.current = manualSync;
  });
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const money = (value: number) => formatMoney(value, currencyCode);
  const homeTodayDate = (() => {
    const date = new Date();
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  })();
  const homeTomorrowDate = (() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  })();
  const homeBookings = Object.entries(snapshot.businessSystems || {}).flatMap(([systemKey, modules]) => {
    const records = ((modules as Record<string, unknown>)?.["module-06"] || []) as Array<Record<string, unknown>>;
    return records.map((record): Record<string, unknown> & { __systemKey: string } => ({ ...record, __systemKey: systemKey }));
  }).map((record): Record<string, unknown> & { __systemKey: string; __date: string; __time: string } => ({
    ...record,
    __date: String(record.date || record.appointmentDate || record.visitDate || "").slice(0, 10),
    __time: String(record.time || record.appointmentTime || record.visitTime || "")
  })).filter((record) => /^\d{4}-\d{2}-\d{2}$/.test(record.__date))
    .sort((a, b) => a.__date.localeCompare(b.__date) || a.__time.localeCompare(b.__time));
  const homeActiveBookings = homeBookings.filter((record) =>
    !["ملغي", "ملغى", "ملغاة", "ملغيّة", "cancelled", "canceled", "محذوف"].includes(String(record.status || "").trim().toLowerCase())
  );
  const homeBookingsToday = homeActiveBookings.filter((record) => record.__date === homeTodayDate);
  const homeBookingsTomorrow = homeActiveBookings.filter((record) => record.__date === homeTomorrowDate);
  const homeBookingText = (value: unknown) => String(value ?? "").trim() || "—";
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const activeBranchOptions = snapshot.branches.filter((branch) => !branch.off);
  const currentRoleKey = String(auth?.user?.role || "").trim().toLowerCase();
  const assignedBranchIds = Array.isArray(auth?.user?.branchIds) && auth.user.branchIds.length ? auth.user.branchIds : [String(auth?.user?.branchId || "")];
  const canSwitchBranches = ["owner", "admin", "مالك", "المالك", "مدير النظام"].includes(currentRoleKey) || assignedBranchIds.includes("*") || assignedBranchIds.filter(Boolean).length > 1;
  const permittedBranchOptions = assignedBranchIds.includes("*") || ["owner", "admin", "مالك", "المالك", "مدير النظام"].includes(currentRoleKey)
    ? activeBranchOptions
    : activeBranchOptions.filter((branch) => assignedBranchIds.includes(branch.id));
  const resolvedBranchOptions = permittedBranchOptions.length ? permittedBranchOptions : activeBranchOptions.slice(0, 1);
  const selectedBranch = resolvedBranchOptions.find((branch) => branch.id === selectedBranchId) ||
    resolvedBranchOptions.find((branch) => branch.id === auth?.user?.branchId) ||
    resolvedBranchOptions.find((branch) => branch.primary) || resolvedBranchOptions[0];
  const [isOnline, setIsOnline] = useState(true);
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncMessage, setSyncMessage] = useState("");
  const [snapshotSizeNotice, setSnapshotSizeNotice] = useState("");
  useEffect(() => {
    if (!activeBranchOptions.length) { setSelectedBranchId(""); return; }
    const allowed = assignedBranchIds.includes("*") || ["owner", "admin", "مالك", "المالك", "مدير النظام"].includes(currentRoleKey)
      ? activeBranchOptions
      : activeBranchOptions.filter((branch) => assignedBranchIds.includes(branch.id));
    const preferred = allowed.find((branch) => branch.id === auth?.user?.branchId) ||
      allowed.find((branch) => branch.primary) || allowed[0] || activeBranchOptions.find((branch) => branch.primary) || activeBranchOptions[0];
    setSelectedBranchId((current) => allowed.some((branch) => branch.id === current) ? current : preferred?.id || "");
  }, [snapshot.branches, auth?.user?.branchId, auth?.user?.branchIds, auth?.user?.role]);
  function applySnapshotSizeMetadata(data: Record<string, unknown>) {
    if (typeof data.snapshotWarning !== "boolean") return;
    setSnapshotSizeNotice(data.snapshotWarning
      ? "تحذير للمالك: حجم بيانات المحل وصل إلى " + (Number(data.snapshotSizeBytes || 0) / (1024 * 1024)).toFixed(2) + " ميجابايت. الحد الأقصى 14 ميجابايت؛ راجع المرفقات والبيانات القديمة قبل أن تتوقف المزامنة."
      : "");
  }

  async function refreshWebAccountSnapshot(session: AuthSession): Promise<boolean> {
    if (session.localUser || !session.token || !navigator.onLine || syncInProgressRef.current) return false;
    syncInProgressRef.current = true;
    try {
      const db = localDb();
      const deviceId = await getLocalClientId();
      const headers = {
        Authorization: "Bearer " + session.token,
        "x-rrr-client-id": deviceId,
        "x-rrr-sync-purpose": "account-save"
      };
      const pending = await db.pending.orderBy("createdAt").toArray();
      if (pending.length) {
        const batches = chunkSyncOperations(pending, deviceId);
        for (const batch of batches) {
          const response = await fetch(apiUrl("/api/sync"), {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({
              ops: batch,
              deviceId,
              dataResetVersion: Number((await db.kv.get("dataResetVersion"))?.value || 0)
            })
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "تعذر حفظ عمليات هذا الحساب على السحابة.");
          const appliedIds = Array.isArray(result.appliedIds) ? result.appliedIds as string[] : [];
          const rejected = Array.isArray(result.rejected) ? result.rejected as Array<{ reason?: string }> : [];
          if (rejected.length || batch.some(operation => !appliedIds.includes(operation.id))) {
            throw new Error(rejected[0]?.reason || "بعض العمليات لم تُحفظ على السحابة؛ احتفظنا بها محليًا.");
          }
          await db.pending.bulkDelete(appliedIds);
          const version = Number(result.snapshot?.version);
          if (Number.isFinite(version) && version > 0) await db.kv.put({ key: "syncCursor", value: version });
        }
      }
      if (await db.pending.count() > 0) {
        setPendingCount(await db.pending.count());
        return false;
      }

      const readCloud = async () => {
        const response = await fetch(apiUrl("/api/sync?bootstrap=1") + (canReplaceTenantSnapshot(session) ? "&full=1" : ""), { headers, cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "تعذر تحميل بيانات الحساب من السحابة.");
        applySnapshotSizeMetadata(result);
        return result as {
          snapshot: Partial<ShopSnapshot>;
          cursor: number;
          dataResetVersion?: number;
          hasCloudActivity?: boolean;
        };
      };

      let cloud = await readCloud();
      const stored = await db.kv.get("snapshot");
      const local = stored?.value ? normaliseSnapshot(stored.value as Partial<ShopSnapshot>) : null;
      if (canReplaceTenantSnapshot(session) && !cloud.hasCloudActivity && local && hasBusinessSnapshotContent(local)) {
        const outgoing = normaliseSnapshot(local);
        if (session.user.businessDomainKey) outgoing.businessDomainKey = session.user.businessDomainKey;
        if (session.user.businessDomainName) outgoing.businessDomainName = session.user.businessDomainName;
        if (session.user.businessStoreName) outgoing.businessStoreName = session.user.businessStoreName;
        if (session.user.businessSpecialization) outgoing.businessSpecialization = session.user.businessSpecialization;
        const response = await fetch(apiUrl("/api/sync"), {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "replace",
            onlyIfEmpty: true,
            snapshot: outgoing,
            deviceId,
            baseCursor: Number(cloud.cursor || 0),
            dataResetVersion: Number(cloud.dataResetVersion || 0)
          })
        });
        const result = await response.json();
        if (response.ok && result.replaced === true) {
          cloud = { ...cloud, snapshot: result.snapshot, cursor: result.cursor, hasCloudActivity: true };
          applySnapshotSizeMetadata(result);
        } else if (response.status === 409 && result.alreadyInitialized) {
          cloud = await readCloud();
        } else {
          throw new Error(result.error || "تعذر حفظ بيانات المتصفح الحالية كبيانات الحساب الأساسية.");
        }
      }

      const confirmed = normaliseSnapshot(cloud.snapshot);
      confirmed.version = Number(cloud.cursor || confirmed.version);
      await db.transaction("rw", db.kv, db.pending, async () => {
        await db.kv.put({ key: "snapshot", value: confirmed });
        await db.kv.put({ key: "syncCursor", value: confirmed.version });
        await db.kv.put({ key: "autoSnapshotSyncVersion", value: confirmed.version });
        await db.kv.put({ key: "dataResetVersion", value: Number(cloud.dataResetVersion || 0) });
        await db.pending.clear();
      });
      setSnapshot(confirmed);
      setPendingCount(0);
      return true;
    } catch (error) {
      setSyncMessage(friendlyError(error, "تعذر تحديث بيانات الحساب المشتركة بين المتصفحات."));
      setPendingCount(await localDb().pending.count().catch(() => 0));
      return false;
    } finally {
      syncInProgressRef.current = false;
    }
  }
  const [loginUsername, setLoginUsername] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginMode, setLoginMode] = useState<"online" | "local">("online");
  const [loginSection, setLoginSection] = useState<"admin" | "user">("admin");
  const [localUsers, setLocalUsers] = useState<LocalUserRecord[]>([]);
  const [selectedLocalUser, setSelectedLocalUser] = useState("admin");
  const [loginError, setLoginError] = useState("");
  const [loginNotice, setLoginNotice] = useState("");
  const [localFirstSetupNeeded, setLocalFirstSetupNeeded] = useState(false);
  const [showLocalFirstSetup, setShowLocalFirstSetup] = useState(false);
  const [showTrainingGuide, setShowTrainingGuide] = useState(false);
  const [localFirstUsername, setLocalFirstUsername] = useState("admin");
  const [localFirstPassword, setLocalFirstPassword] = useState("");
  const [localFirstConfirmPassword, setLocalFirstConfirmPassword] = useState("");
  const [localFirstSetupError, setLocalFirstSetupError] = useState("");
  const [localPasswordSetupUser, setLocalPasswordSetupUser] = useState<LocalUserRecord | null>(null);
  const [localNewPassword, setLocalNewPassword] = useState("");
  const [localConfirmPassword, setLocalConfirmPassword] = useState("");
  const [localSetupError, setLocalSetupError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [activePage, setActivePage] = useState("الرئيسية");
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [showBookingsSummary, setShowBookingsSummary] = useState(false);
  useEffect(() => {
    const legacyPageRedirects: Record<string, string> = {
      "إضافة فاتورة": "المبيعات",
      "إضافة فاتورة بيع": "المبيعات",
      "إضافة فاتورة شراء": "المشتريات",
      "إضافة مورد": "الموردون",
      "الخزينة والمالية": "المالية والمحاسبة",
      "نظام إدارة الموارد البشرية (HRMS)": "لوحة HRMS"
    };
    const redirectedPage = legacyPageRedirects[activePage];
    if (redirectedPage) setActivePage(redirectedPage);
  }, [activePage]);
  const activePageStorageKey = auth ? "rrr.activePage.v1:" + String(auth.user.accountId || "local") + ":" + String(auth.user.storeId || "device") + ":" + String(auth.user.username || "user") + ":" + String(auth.user.businessDomainKey || "default") : "";
  const [restoredActivePageKey, setRestoredActivePageKey] = useState("");
  useEffect(() => {
    if (!startupReady || !activePageStorageKey || restoredActivePageKey === activePageStorageKey) return;
    try {
      const savedPage = window.sessionStorage.getItem(activePageStorageKey);
      if (savedPage && savedPage.trim()) setActivePage(savedPage);
    } catch {}
    setRestoredActivePageKey(activePageStorageKey);
  }, [startupReady, activePageStorageKey, restoredActivePageKey]);
  useEffect(() => {
    if (!activePageStorageKey || restoredActivePageKey !== activePageStorageKey) return;
    try { window.sessionStorage.setItem(activePageStorageKey, activePage); } catch {}
  }, [activePage, activePageStorageKey, restoredActivePageKey]);
  const [expandedMenu, setExpandedMenu] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [navSearch, setNavSearch] = useState("");
  const syncInProgressRef = useRef(false);
  const [manualSyncBusy, setManualSyncBusy] = useState(false);
  const [syncMode, setSyncMode] = useState<SyncModeName>("manual");
  const [syncIntervalSeconds, setSyncIntervalSeconds] = useState<10 | 60>(60);
  const [syncModeLoading, setSyncModeLoading] = useState(false);
  const [deviceLinked, setDeviceLinked] = useState(false);
  const [syncIsOwner, setSyncIsOwner] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>("checking");
  const [licenseMessage, setLicenseMessage] = useState("");
  const [licenseDeviceId, setLicenseDeviceId] = useState("");
  const [licensePlatform, setLicensePlatform] = useState<"web" | "windows">("web");
  const [licenseTrialEndsAt, setLicenseTrialEndsAt] = useState("");
  const [licenseLinkStatus, setLicenseLinkStatus] = useState<string>("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [platformCatalog, setPlatformCatalog] = useState<PlatformCatalog>(DEFAULT_PLATFORM_CATALOG);
  const [showDomainChooser, setShowDomainChooser] = useState(false);
  const [selectedDomainKey, setSelectedDomainKey] = useState("");
  const [customDomainName, setCustomDomainName] = useState("");
  const [businessStoreName, setBusinessStoreName] = useState("");
  const [businessSpecialization, setBusinessSpecialization] = useState("");
  const [domainBusy, setDomainBusy] = useState(false);
  const [domainError, setDomainError] = useState("");
  const getDomainLandingPage = (domainKey?: string) => platformCatalog.systems.find(item => item.enabled && item.key === domainKey)?.targetPage || "الرئيسية";

  async function refreshPendingCount() {
    const desktopOffline = Boolean((window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop?.offlineOnly);
    const count = desktopOffline ? 0 : await localDb().pending.count();
    setPendingCount(count);
  }

  async function getLocalClientId() {
    const db = localDb();
    const savedId = await db.kv.get("deviceId");
    const savedSecret = await db.kv.get("deviceSecret");
    const bridge = (window as Window & {
      rrrDesktop?: {
        getDeviceIdentity?: () => Promise<{ deviceId?: string; deviceSecret?: string } | null>;
        saveDeviceIdentity?: (identity: { deviceId: string; deviceSecret: string }) => Promise<{ ok?: boolean }>;
      }
    }).rrrDesktop;

    if (bridge) {
      // The Electron user-data identity is the source of truth on Windows.
      // Clearing browser storage must never create a new Windows license identity.
      const nativeIdentity = await bridge.getDeviceIdentity?.();
      if (nativeIdentity?.deviceId && nativeIdentity.deviceSecret) {
        await db.kv.put({ key: "deviceId", value: nativeIdentity.deviceId });
        await db.kv.put({ key: "deviceSecret", value: nativeIdentity.deviceSecret });
        return nativeIdentity.deviceId;
      }

      // Migrate a pairing identity created by older app versions into userData.
      if (typeof savedId?.value === "string" && savedId.value) {
        const secret = typeof savedSecret?.value === "string" && savedSecret.value.length >= 32
          ? savedSecret.value
          : Array.from(crypto.getRandomValues(new Uint8Array(32))).map(value => value.toString(16).padStart(2, "0")).join("");
        await bridge.saveDeviceIdentity?.({ deviceId: savedId.value, deviceSecret: secret });
        if (secret !== savedSecret?.value) await db.kv.put({ key: "deviceSecret", value: secret });
        return savedId.value;
      }
    }

    if (typeof savedId?.value === "string" && savedId.value) return savedId.value;
    const id = bridge ? "dev_" + makeId().replace(/[^a-f0-9]/gi, "").toLowerCase().padEnd(32, "0").slice(0, 32) : makeId();
    await db.kv.put({ key: "deviceId", value: id });
    if (bridge) {
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(32))).map(value => value.toString(16).padStart(2, "0")).join("");
      await db.kv.put({ key: "deviceSecret", value: secret });
      await bridge.saveDeviceIdentity?.({ deviceId: id, deviceSecret: secret });
    }
    return id;
  }

  async function getLocalDeviceSecret() {
    await getLocalClientId();
    const db = localDb();
    const saved = await db.kv.get("deviceSecret");
    if (typeof saved?.value === "string" && saved.value.length >= 32) return saved.value;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const secret = Array.from(bytes).map(value => value.toString(16).padStart(2, "0")).join("");
    await db.kv.put({ key: "deviceSecret", value: secret });
    return secret;
  }

  async function refreshLicense(session: AuthSession) {
    const platform: "web" | "windows" = session.localUser ? "windows" : "web";
    const db = localDb();
    const deviceId = await getLocalClientId();
    setLicenseDeviceId(deviceId);
    setLicensePlatform(platform);
    setLicenseMessage("");

    const cached = await db.kv.get("licenseState");
    const cachedValue = cached?.value as { status?: LicenseStatus; trialStartedAt?: string; trialEndsAt?: string; activatedAt?: string | null; linkStatus?: string; checkedAt?: string; localOnly?: boolean } | undefined;
    const ensureLocalTrial = async () => {
      const startedAt = cachedValue?.trialStartedAt && Number.isFinite(new Date(cachedValue.trialStartedAt).getTime())
        ? new Date(cachedValue.trialStartedAt)
        : new Date();
      const endsAt = cachedValue?.trialEndsAt && Number.isFinite(new Date(cachedValue.trialEndsAt).getTime())
        ? new Date(cachedValue.trialEndsAt)
        : new Date(startedAt.getTime() + 7 * 24 * 60 * 60 * 1000);
      const state = {
        status: endsAt.getTime() > Date.now() ? "trial" as const : "activation_required" as const,
        trialStartedAt: startedAt.toISOString(),
        trialEndsAt: endsAt.toISOString(),
        activatedAt: cachedValue?.activatedAt || null,
        linkStatus: cachedValue?.linkStatus || null,
        checkedAt: cachedValue?.checkedAt || startedAt.toISOString(),
        localOnly: !cachedValue?.activatedAt && cachedValue?.localOnly !== false
      };
      await db.kv.put({ key: "licenseState", value: state });
      return state;
    };
    const applyCached = async () => {
      if (cachedValue?.status === "blocked") {
        setLicenseStatus("blocked");
        return;
      }
      if (!cachedValue?.localOnly && (cachedValue?.activatedAt || cachedValue?.status === "active")) {
        setLicenseStatus("active");
        setLicenseTrialEndsAt(cachedValue?.trialEndsAt || "");
        setLicenseLinkStatus(cachedValue?.linkStatus || "");
        return;
      }
      const localTrial = await ensureLocalTrial();
      setLicenseTrialEndsAt(localTrial.trialEndsAt);
      setLicenseStatus(localTrial.status);
    };

    if (!navigator.onLine) {
      await applyCached();
      return;
    }

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const bearer = session.deviceToken || session.token;
      if (bearer) headers.Authorization = "Bearer " + bearer;
      const localTrial = await ensureLocalTrial();
      const payload: Record<string, string> = {
        deviceId, platform, username: session.user.username,
        trialStartedAt: localTrial.trialStartedAt
      };
      if (platform === "windows") payload.deviceSecret = await getLocalDeviceSecret();
      const response = await fetch(licenseApiUrl("/api/license/check"), {
        method: "POST", headers, body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (response.status === 403 && data.status === "blocked") {
        setLicenseStatus("blocked");
        setLicenseMessage(data.message || "");
        await db.kv.put({ key: "licenseState", value: { status: "blocked", checkedAt: new Date().toISOString() } });
        return;
      }
      if (!response.ok) throw new Error(data.error || "تعذر التحقق من ترخيص الجهاز.");
      const status = data.status as LicenseStatus;
      setLicenseStatus(status);
      setLicenseTrialEndsAt(data.trialEndsAt || "");
      setLicenseLinkStatus(data.linkStatus || "");
      const savedDeviceAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
      const isPairedDeviceOwner = platform === "windows" && session.localUser && !session.remoteStaff &&
        (session.deviceOwner === true || (Boolean(savedDeviceAdminId) && savedDeviceAdminId === session.user.id));
      if (isPairedDeviceOwner && typeof data.deviceToken === "string" && data.deviceToken.length > 20) {
        const updatedSession: AuthSession = {
          ...session,
          deviceToken: data.deviceToken,
          deviceOwner: true,
          offline: false
        };
        await db.kv.put({ key: "deviceToken", value: data.deviceToken });
        await db.kv.put({ key: "auth", value: updatedSession });
        setAuth(updatedSession);
      }
      await db.kv.put({ key: "licenseState", value: {
        status, trialEndsAt: data.trialEndsAt || null, activatedAt: data.activatedAt || null, linkStatus: data.linkStatus || null,
        checkedAt: data.checkedAt || new Date().toISOString()
      } });
      // Web-account hydration runs once per signed-in user, not on every
      // license poll. Repeated full bootstraps overwrite the visible snapshot
      // and compete with the incremental device-to-device receiver.
    } catch (error) {
      await applyCached();
      setLicenseMessage("");
    }
  }

  async function refreshSyncMode(session: AuthSession, quiet = false) {
    if (Boolean((window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop?.offlineOnly)) {
      setSyncMode("manual"); setDeviceLinked(false); setSyncIsOwner(false); setSyncModeLoading(false);
      return;
    }
    if (session.localUser && session.remoteStaff) return;
    const bearer = syncBearerForSession(session);
    const side: SyncSide = session.localUser ? "windows" : "web";
    const db = localDb();
    if (!quiet) setSyncModeLoading(true);
    try {
      const cached = await db.kv.get("syncMode");
      if (cached?.value && typeof cached.value === "object") {
        const value = cached.value as { mode?: SyncModeName; intervalSeconds?: number; linked?: boolean; isOwner?: boolean };
        if (value.mode === "manual" || value.mode === "auto-web" || value.mode === "auto-windows") setSyncMode(value.mode);
        setSyncIntervalSeconds(Number(value.intervalSeconds) === 10 ? 10 : 60);
        if (typeof value.linked === "boolean") setDeviceLinked(value.linked);
        setSyncIsOwner(Boolean(value.isOwner));
      }
      if (!bearer || !navigator.onLine) {
        if (side === "windows" && session.deviceToken) setDeviceLinked(true);
        return;
      }
      const clientId = await getLocalClientId();
      const response = await fetch(apiUrl("/api/sync/mode"), {
        headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": clientId }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر قراءة إعدادات المزامنة.");
      const mode = (data.mode === "auto-web" || data.mode === "auto-windows" ? data.mode : "manual") as SyncModeName;
      const intervalSeconds = Number(data.intervalSeconds) === 10 ? 10 : 60;
      setSyncMode(mode);
      setSyncIntervalSeconds(intervalSeconds);
      setDeviceLinked(Boolean(data.linked));
      setSyncIsOwner(Boolean(data.isOwner));
      await db.kv.put({ key: "syncMode", value: { mode, intervalSeconds, linked: Boolean(data.linked), isOwner: Boolean(data.isOwner), updatedAt: data.updatedAt || null } });
    } catch (error) {
      if (!quiet) setSyncMessage(friendlyError(error, "تعذر قراءة إعدادات المزامنة."));
    } finally {
      if (!quiet) setSyncModeLoading(false);
    }
  }

  async function changeSyncMode(mode: SyncModeName, intervalSeconds: 10 | 60) {
    if (Boolean((window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop?.offlineOnly)) {
      setSyncMessage("هذه نسخة محلية مستقلة ولا تستخدم المزامنة السحابية."); return;
    }
    if (!auth) return;
    if (auth.remoteStaff) {
      setSyncMessage("إدارة وضع المزامنة العام متاحة لمالك المؤسسة أو مديرها فقط.");
      return;
    }
    const bearer = syncBearerForSession(auth);
    if (!navigator.onLine || !bearer) {
      setSyncMessage("تغيير وضع المزامنة يحتاج اتصالًا بالإنترنت وجهازًا مرتبطًا.");
      return;
    }
    setSyncModeLoading(true);
    try {
      const clientId = await getLocalClientId();
      const response = await fetch(apiUrl("/api/sync/mode"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer, "x-rrr-client-id": clientId },
        body: JSON.stringify({ mode, intervalSeconds })
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.mode === "manual" || data.mode === "auto-web" || data.mode === "auto-windows") setSyncMode(data.mode);
        if (typeof data.isOwner === "boolean") setSyncIsOwner(data.isOwner);
        throw new Error(data.error || "تعذر تغيير وضع المزامنة.");
      }
      setSyncMode(data.mode);
      setSyncIntervalSeconds(Number(data.intervalSeconds) === 10 ? 10 : 60);
      setDeviceLinked(Boolean(data.linked));
      setSyncIsOwner(Boolean(data.isOwner));
      await localDb().kv.put({ key: "syncMode", value: { mode: data.mode, intervalSeconds: data.intervalSeconds, linked: Boolean(data.linked), isOwner: Boolean(data.isOwner), updatedAt: data.updatedAt || null } });
      setSyncMessage(mode === "manual"
        ? "تم إيقاف التحديث التلقائي. المزامنة الآن يدوية من الموقع أو Windows."
        : "تم تفعيل التحديث التلقائي من هذا الجهاز فقط. أزرار التحكم في الجهاز الآخر توقفت.");
    } catch (error) {
      setSyncMessage(friendlyError(error, "تعذر تغيير وضع المزامنة."));
      await refreshSyncMode(auth);
    } finally {
      setSyncModeLoading(false);
    }
  }

  async function uploadPendingOnly(session: AuthSession, purpose: "manual" | "automatic" | "passive-upload" = "passive-upload", quiet = false): Promise<boolean> {
    const bearer = syncBearerForSession(session);
    if (!navigator.onLine || !bearer || syncInProgressRef.current) return false;
    syncInProgressRef.current = true;
    try {
      const db = localDb();
      const savedDevice = await db.kv.get("deviceId");
      const deviceId = typeof savedDevice?.value === "string" ? savedDevice.value : makeId();
      if (!savedDevice?.value) await db.kv.put({ key: "deviceId", value: deviceId });
      if (canReplaceTenantSnapshot(session)) {
        const staffUsers = session.localUser && session.deviceOwner
          ? (await db.localUsers.toArray()).filter(user =>
              !["admin", "owner"].includes(String(user.role || "").trim().toLowerCase())
            )
          : undefined;
        const stored = await db.kv.get("snapshot");
        const outgoing = normaliseSnapshot(stored?.value as Partial<ShopSnapshot> | undefined);
        if (session.user.businessDomainKey) outgoing.businessDomainKey = session.user.businessDomainKey;
        if (session.user.businessDomainName) outgoing.businessDomainName = session.user.businessDomainName;
        if (session.user.businessStoreName) outgoing.businessStoreName = session.user.businessStoreName;
        if (session.user.businessSpecialization) outgoing.businessSpecialization = session.user.businessSpecialization;
        const response = await fetch(apiUrl("/api/sync"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + bearer,
            "x-rrr-client-id": deviceId,
            "x-rrr-sync-purpose": purpose
          },
          body: JSON.stringify({ mode: "replace", snapshot: outgoing, deviceId, baseCursor: Number((await db.kv.get("syncCursor"))?.value || 0), dataResetVersion: Number((await db.kv.get("dataResetVersion"))?.value || 0), ...(staffUsers ? { staffUsers } : {}) })
        });
        const data = await response.json();
        if (!response.ok || data.replaced !== true) throw new Error(data.error || "تعذر استبدال النسخة الكاملة على السحابة.");
        applySnapshotSizeMetadata(data);
        const confirmed = normaliseSnapshot(data.snapshot as Partial<ShopSnapshot>);
        confirmed.version = Number(data.cursor ?? confirmed.version);
        await db.transaction("rw", db.kv, db.pending, async () => {
          await db.kv.put({ key: "snapshot", value: confirmed });
          await db.kv.put({ key: "syncCursor", value: confirmed.version });
          await db.kv.put({ key: "autoSnapshotSyncVersion", value: confirmed.version });
          await db.pending.clear();
        });
        setSnapshot(confirmed);
        if (staffUsers) {
          await db.transaction("rw", db.localUsers, async () => {
            for (const user of staffUsers) await db.localUsers.update(user.id, { remoteUsername: "", updatedAt: new Date().toISOString() });
          });
          const refreshedLocalUsers = await db.localUsers.toArray();
          await db.kv.put({ key: "staffUsersSyncSignature", value: localStaffSyncSignature(refreshedLocalUsers) });
          setLocalUsers(refreshedLocalUsers.filter(user => user.active).sort((a,b)=>a.username.localeCompare(b.username)));
        }
        setPendingCount(0);
        return true;
      }

      const pending = await db.pending.orderBy("createdAt").toArray();
      if (!pending.length) return true;

      // Remote staff keep their scoped, permission-checked operation stream;
      // the device owner uses the complete replacement path above.
      const batches = chunkSyncOperations(pending, deviceId);
      const rejected: Array<{ id: string; reason: string; retryable?: boolean }> = [];
      let latestSnapshotVersion: number | null = null;

      for (const batch of batches) {
        const response = await fetch(apiUrl("/api/sync"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + bearer,
            "x-rrr-client-id": deviceId,
            ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}),
            "x-rrr-sync-purpose": purpose
          },
          body: JSON.stringify({ ops: batch, deviceId, dataResetVersion: Number((await db.kv.get("dataResetVersion"))?.value || 0) })
        });
        const data = await response.json();
        if (!response.ok && data.resetRequired) {
          const bootstrap = await fetch(apiUrl("/api/sync?bootstrap=1"), {
            headers: {
              Authorization: "Bearer " + bearer,
              "x-rrr-client-id": deviceId,
              ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}),
              "x-rrr-sync-purpose": "passive-pull"
            }
          });
          const resetData = await bootstrap.json();
          if (!bootstrap.ok) throw new Error(resetData.error || "تعذر تنزيل البيانات الافتراضية بعد إعادة الضبط.");
          const resetSnapshot = normaliseSnapshot(resetData.snapshot as Partial<ShopSnapshot>);
          resetSnapshot.version = Number(resetData.cursor ?? resetSnapshot.version);
          await db.transaction("rw", db.kv, db.pending, async () => {
            await db.kv.put({ key: "snapshot", value: resetSnapshot });
            await db.kv.put({ key: "syncCursor", value: resetSnapshot.version });
            await db.kv.put({ key: "dataResetVersion", value: Number(resetData.dataResetVersion || data.resetVersion || 0) });
            await db.pending.clear();
          });
          setSnapshot(resetSnapshot);
          setPendingCount(0);
          if (!quiet) setSyncMessage("تم استلام الاستعادة من الجهاز الآخر وحذف العمليات المحلية القديمة التي لم تكن قد زامنت.");
          return true;
        }
        if (!response.ok) throw new Error(data.error || "تعذر إرسال إحدى دفعات العمليات المحلية.");
        applySnapshotSizeMetadata(data);

        const acceptedIds = Array.isArray(data.appliedIds) ? data.appliedIds as string[] : [];
        if (acceptedIds.length) await db.pending.bulkDelete(acceptedIds);
        if (Array.isArray(data.rejected)) rejected.push(...data.rejected as Array<{ id: string; reason: string; retryable?: boolean }>);
        const version = Number(data.snapshot?.version);
        if (Number.isFinite(version) && version > 0) latestSnapshotVersion = version;
      }

      const remaining = await db.pending.count();
      setPendingCount(remaining);

      if (rejected.length || remaining > 0) {
        // Pull the authoritative cloud state, then re-apply the still-pending
        // local operations as an overlay. This keeps the user's edits visible
        // while preserving every unaccepted operation for review/retry.
        const bootstrap = await fetch(apiUrl("/api/sync?bootstrap=1"), {
          headers: {
            Authorization: "Bearer " + bearer,
            "x-rrr-client-id": deviceId,
            ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}),
            "x-rrr-sync-purpose": "passive-pull"
          }
        });
        const cloudData = await bootstrap.json();
        if (!bootstrap.ok) throw new Error(cloudData.error || "تعذر تحديث بيانات الأجهزة الأخرى بعد التعارض.");
        applySnapshotSizeMetadata(cloudData);

        const cloud = normaliseSnapshot(cloudData.snapshot as Partial<ShopSnapshot>);
        cloud.version = Number(cloudData.cursor ?? cloud.version);
        let reconciled = cloud;
        const overlayErrors: string[] = [];

        await db.transaction("rw", db.kv, db.pending, async () => {
          const queued = await db.pending.orderBy("createdAt").toArray();
          for (const operation of queued) {
            try {
              reconciled = applyShopOperation(reconciled, operation);
            } catch (error) {
              overlayErrors.push(error instanceof Error ? error.message : "تعذر عرض إحدى العمليات المحلية المعلقة.");
            }
          }
          await db.kv.put({ key: "snapshot", value: reconciled });
          await db.kv.put({ key: "syncCursor", value: cloud.version });
        });

        setSnapshot(reconciled);
        const firstReasons = rejected.slice(0, 2).map(item => item.reason).filter(Boolean);
        const overlayNotice = overlayErrors.length ? " وبعض العمليات المحلية تحتاج مراجعة قبل عرضها." : "";
        if (!quiet) setSyncMessage("تعارض يحتاج مراجعة: احتفظنا بكل العمليات غير المقبولة، وجلبنا تحديثات السحابة مع إبقاء التعديلات المحلية المعلقة." +
          (firstReasons.length ? " " + firstReasons.join(" — ") : "") + overlayNotice);
        setPendingCount(await db.pending.count());
        return false;
      }

      if (latestSnapshotVersion) {
        const stored = await db.kv.get("snapshot");
        if (stored?.value) {
          const local = normaliseSnapshot(stored.value as Partial<ShopSnapshot>);
          local.version = latestSnapshotVersion;
          await db.kv.put({ key: "snapshot", value: local });
          setSnapshot(local);
        }
      }
      return true;
    } catch (error) {
      if (!quiet) setSyncMessage(friendlyError(error, "تعذر إرسال العمليات المحلية."));
      return false;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  async function requestCounterpartTransfer(session: AuthSession): Promise<string | null> {
    const bearer = syncBearerForSession(session);
    if (!bearer || !navigator.onLine) return "يلزم اتصال الجهاز بالإنترنت لإرسال طلب التحديث.";
    const deviceId = await getLocalClientId();
    const response = await fetch(apiUrl("/api/sync/transfer"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}) },
      body: JSON.stringify({ action: "request" })
    });
    const data = await response.json();
    if (!response.ok) return data.error || "تعذر إرسال طلب التحديث للطرف الآخر.";
    return null;
  }

  async function pullRemoteOnly(session: AuthSession, quiet = false): Promise<boolean> {
    const bearer = syncBearerForSession(session);
    if (!navigator.onLine || !bearer || syncInProgressRef.current) return false;
    syncInProgressRef.current = true;
    try {
      const db = localDb();
      const savedDevice = await db.kv.get("deviceId");
      const deviceId = typeof savedDevice?.value === "string" ? savedDevice.value : makeId();
      if (!savedDevice?.value) await db.kv.put({ key: "deviceId", value: deviceId });

      if (canReplaceTenantSnapshot(session)) {
        const cursorCheck = await db.kv.get("syncCursor");
        const syncHeaders = {
          Authorization: "Bearer " + bearer,
          "x-rrr-client-id": deviceId,
          "x-rrr-sync-purpose": "passive-pull"
        };
        let remoteStaffIds = new Set<string>();
        if (session.localUser && session.deviceOwner) {
          const staffResponse = await fetch(apiUrl("/api/staff-users/sync"), { headers: syncHeaders });
          const staffData = await staffResponse.json();
          if (!staffResponse.ok) throw new Error(staffData.error || "تعذر استلام حسابات الموظفين من الموقع.");
          const remoteStaff = Array.isArray(staffData.users) ? staffData.users as Array<{
            id: string; username: string; role: string; branchId: string; salt: string;
            passwordHash: string; active: boolean; createdAt: string; updatedAt: string;
            fullName?: string; email?: string; phone?: string; pages?: Record<string, boolean>; branchIds?: string[]; employeeId?: string; employeeStatusDisabled?: boolean;
          }> : [];
          remoteStaffIds = new Set(remoteStaff.map(user => user.id));
          const remoteResetVersion = Number(staffData.resetVersion || 0);
          const localResetVersion = Number((await db.kv.get("dataResetVersion"))?.value || 0);
          await db.transaction("rw", db.localUsers, async () => {
            if (remoteResetVersion > localResetVersion) {
              const localAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
              const staleUsers = (await db.localUsers.toArray()).filter(user => user.id !== localAdminId);
              if (staleUsers.length) await db.localUsers.bulkDelete(staleUsers.map(user => user.id));
            }
            for (const remote of remoteStaff) {
              if (!remote.id || !remote.username || !remote.salt || !remote.passwordHash) continue;
              const existing = await db.localUsers.get(remote.id);
              await db.localUsers.put({
                id: remote.id,
                username: remote.username,
                fullName: remote.fullName || remote.username,
                email: remote.email || "",
                phone: remote.phone || "",
                pages: remote.pages && typeof remote.pages === "object" ? remote.pages : {},
                role: remote.role || "موظف",
                branchId: remote.branchId || "*",
                branchIds: Array.isArray(remote.branchIds) ? remote.branchIds.map(String) : [remote.branchId || "*"],
                employeeId: remote.employeeId || undefined,
                employeeStatusDisabled: remote.employeeStatusDisabled === true,
                remoteUsername: "",
                salt: remote.salt,
                passwordHash: remote.passwordHash,
                active: remote.active !== false,
                mustChangePassword: false,
                createdAt: existing?.createdAt || remote.createdAt || new Date().toISOString(),
                updatedAt: remote.updatedAt || new Date().toISOString(),
                ...(existing?.businessDomainKey ? { businessDomainKey: existing.businessDomainKey, businessDomainName: existing.businessDomainName || "" } : {})
              });
            }
          });
          const refreshedLocalUsers = (await db.localUsers.toArray()).filter(user => user.active).sort((a,b)=>a.username.localeCompare(b.username));
          setLocalUsers(current => JSON.stringify(current) === JSON.stringify(refreshedLocalUsers) ? current : refreshedLocalUsers);
        }
        let counterpartReplacedSnapshot = typeof cursorCheck?.value !== "number";
        if (typeof cursorCheck?.value === "number") {
          const probe = await fetch(apiUrl("/api/sync?since=") + encodeURIComponent(String(cursorCheck.value)), { headers: syncHeaders });
          const probeData = await probe.json();
          if (!probe.ok) throw new Error(probeData.error || "تعذر فحص تحديثات النسخة الكاملة.");
          const probeEvents = Array.isArray(probeData.events) ? probeData.events : [];
          counterpartReplacedSnapshot = probeEvents.some((event: { type?: string; deviceId?: string }) => event.type === "snapshot.replace" && event.deviceId !== deviceId);
          if (probeData.complete === true && probeEvents.length === 0 &&
              Number(probeData.cursor) === cursorCheck.value) return true;
        }
        const bootstrap = await fetch(apiUrl("/api/sync?bootstrap=1&full=1"), {
          headers: syncHeaders
        });
        const data = await bootstrap.json();
        if (!bootstrap.ok) throw new Error(data.error || "تعذر استلام النسخة الكاملة من الطرف الآخر.");
        applySnapshotSizeMetadata(data);
        const replacement = normaliseSnapshot(data.snapshot as Partial<ShopSnapshot>);
        replacement.version = Number(data.cursor ?? replacement.version);
        const remoteResetVersion = Number(data.dataResetVersion || 0);
        const localResetVersion = Number((await db.kv.get("dataResetVersion"))?.value || 0);
        const resetDetected = remoteResetVersion > localResetVersion;
        await db.transaction("rw", db.kv, db.pending, db.localUsers, async () => {
          if (session.localUser && session.deviceOwner && counterpartReplacedSnapshot) {
            const localAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
            const staleUsers = (await db.localUsers.toArray()).filter(user => user.id !== localAdminId && !remoteStaffIds.has(user.id));
            if (staleUsers.length) await db.localUsers.bulkDelete(staleUsers.map(user => user.id));
          }
          await db.kv.put({ key: "snapshot", value: replacement });
          await db.kv.put({ key: "syncCursor", value: replacement.version });
          await db.kv.put({ key: "autoSnapshotSyncVersion", value: replacement.version });
          await db.kv.put({ key: "dataResetVersion", value: remoteResetVersion });
          await db.pending.clear();
          await db.kv.delete("manualSyncRequestedAt");
        });
        if (session.localUser && session.deviceOwner) {
          await db.kv.put({ key: "staffUsersSyncSignature", value: localStaffSyncSignature(await db.localUsers.toArray()) });
        }
        if (resetDetected) {
          const savedSession = (await db.kv.get("auth"))?.value as AuthSession | undefined;
          if (savedSession) {
            const cleanedSession: AuthSession = { ...savedSession, user: clearBusinessIdentity({ ...savedSession.user }) };
            await db.kv.put({ key: "auth", value: cleanedSession });
            setAuth(cleanedSession);
          }
          const localAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
          const admin = localAdminId ? await db.localUsers.get(localAdminId) : undefined;
          if (admin) {
            const cleanAdmin = clearBusinessIdentity({ ...admin });
            cleanAdmin.updatedAt = new Date().toISOString();
            await db.localUsers.put(cleanAdmin);
          }
          const users = await db.localUsers.toArray();
          setLocalUsers(users.filter(user => user.active).sort((a,b)=>a.username.localeCompare(b.username)));
        }
        const domainKey = String(replacement.businessDomainKey || "").trim();
        const domainName = String(replacement.businessDomainName || "").trim();
        if (domainKey) {
          const profile = { businessDomainKey: domainKey, businessDomainName: domainName };
          if (session.localUser) {
            const users = await db.localUsers.toArray();
            await Promise.all(users.map(user => db.localUsers.update(user.id, { ...profile, updatedAt: new Date().toISOString() })));
            setLocalUsers(await db.localUsers.toArray());
          } else {
            const domainResponse = await fetch(apiUrl("/api/auth/domain"), {
              method: "PATCH",
              headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer },
              body: JSON.stringify({ domainKey, customDomainName: domainKey === "custom" ? domainName : "" })
            });
            const domainData = await domainResponse.json();
            if (!domainResponse.ok) throw new Error(domainData.error || "تم استلام البيانات لكن تعذر تحديث مجال النشاط.");
          }
          const identityChanged = session.user.businessDomainKey !== profile.businessDomainKey ||
            session.user.businessDomainName !== profile.businessDomainName;
          if (identityChanged) {
            const nextSession: AuthSession = { ...session, user: { ...session.user, ...profile } };
            await db.kv.put({ key: "auth", value: nextSession });
            setAuth(nextSession);
          }
        }
        // Publish the new snapshot only after its matching domain identity is
        // persisted, so React never renders the new data with the old system.
        setSnapshot(replacement);
        setPendingCount(0);
        return true;
      }

      let cursor = await db.kv.get("syncCursor");
      if (typeof cursor?.value !== "number") {
        const bootstrap = await fetch(apiUrl("/api/sync?bootstrap=1"), {
          headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}), "x-rrr-sync-purpose": "passive-pull" }
        });
        const initial = await bootstrap.json();
        if (!bootstrap.ok) throw new Error(initial.error || "تعذر تجهيز استقبال التحديثات.");
        const remoteResetVersion = Number(initial.dataResetVersion || 0);
        const localResetVersion = Number((await db.kv.get("dataResetVersion"))?.value || 0);
        applySnapshotSizeMetadata(initial);
        const local = await db.kv.get("snapshot");
        if (remoteResetVersion > localResetVersion) {
          const cloud = normaliseSnapshot(initial.snapshot as Partial<ShopSnapshot>);
          cloud.version = Number(initial.cursor ?? cloud.version);
          await db.transaction("rw", db.kv, db.pending, async () => {
            await db.kv.put({ key: "snapshot", value: cloud });
            await db.kv.put({ key: "syncCursor", value: cloud.version });
            await db.kv.put({ key: "dataResetVersion", value: remoteResetVersion });
            await db.pending.clear();
          });
          setSnapshot(cloud);
          setPendingCount(0);
          return true;
        }
        if (!local?.value) {
          const cloud = normaliseSnapshot(initial.snapshot as Partial<ShopSnapshot>);
          cloud.version = Number(initial.cursor ?? cloud.version);
          await db.transaction("rw", db.kv, async () => {
            await db.kv.put({ key: "snapshot", value: cloud });
            await db.kv.put({ key: "syncCursor", value: cloud.version });
          });
          setSnapshot(cloud);
          return true;
        }
        const localVersion = Number((local.value as Partial<ShopSnapshot>).version || 1);
        await db.kv.put({ key: "syncCursor", value: localVersion });
        cursor = { key: "syncCursor", value: localVersion };
      }

      if (await db.pending.count()) {
        setPendingCount(await db.pending.count());
        return false;
      }
      const response = await fetch(apiUrl("/api/sync?since=") + encodeURIComponent(String(cursor.value)), {
        headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}), "x-rrr-sync-purpose": "passive-pull" }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر استقبال تحديثات الجهاز الآخر.");
      const previousResetVersion = Number((await db.kv.get("dataResetVersion"))?.value || 0);
      const receivedResetVersion = Number(data.dataResetVersion || 0);
      if (receivedResetVersion > previousResetVersion) {
        await db.kv.put({ key: "dataResetVersion", value: receivedResetVersion });
      }
      applySnapshotSizeMetadata(data);
      const events = Array.isArray(data.events) ? data.events as Array<{ type?: string; sequence: number; deviceId?: string; operation?: LocalOperation }> : [];
      const replacementEvent = events.find(event => event.type === "snapshot.replace");
      if ((replacementEvent && replacementEvent.deviceId !== deviceId) || receivedResetVersion > previousResetVersion) {
        const bootstrap = await fetch(apiUrl("/api/sync?bootstrap=1"), {
          headers: {
            Authorization: "Bearer " + bearer,
            "x-rrr-client-id": deviceId,
            ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}),
            "x-rrr-sync-purpose": "passive-pull"
          }
        });
        const initial = await bootstrap.json();
        if (!bootstrap.ok) throw new Error(initial.error || "تعذر استلام النسخة الجديدة بعد استبدال بيانات المنشأة.");
        const replacement = normaliseSnapshot(initial.snapshot as Partial<ShopSnapshot>);
        replacement.version = Number(initial.cursor ?? replacement.version);
        const resetDetected = Number(initial.dataResetVersion || receivedResetVersion || 0) > previousResetVersion;
        await db.transaction("rw", db.kv, db.pending, async () => {
          await db.kv.put({ key: "snapshot", value: replacement });
          await db.kv.put({ key: "syncCursor", value: replacement.version });
          await db.kv.put({ key: "dataResetVersion", value: Number(initial.dataResetVersion || receivedResetVersion || 0) });
          if (resetDetected) await db.pending.clear();
        });
        if (resetDetected) {
          const cleanedSession: AuthSession = { ...session, user: clearBusinessIdentity({ ...session.user }) };
          await db.kv.put({ key: "auth", value: cleanedSession });
          setAuth(cleanedSession);
          if (session.localUser && session.user.id) {
            const localUser = await db.localUsers.get(session.user.id);
            if (localUser) {
              const cleanUser = clearBusinessIdentity({ ...localUser });
              cleanUser.updatedAt = new Date().toISOString();
              await db.localUsers.put(cleanUser);
              const refreshedLocalUsers = (await db.localUsers.toArray()).filter(user => user.active).sort((a,b)=>a.username.localeCompare(b.username));
          setLocalUsers(current => JSON.stringify(current) === JSON.stringify(refreshedLocalUsers) ? current : refreshedLocalUsers);
            }
          }
        }
        const domainKey = String(replacement.businessDomainKey || "").trim();
        if (domainKey) {
          const profile = { businessDomainKey: domainKey, businessDomainName: String(replacement.businessDomainName || "") };
          if (session.localUser && session.user.id) {
            await db.localUsers.update(session.user.id, { ...profile, updatedAt: new Date().toISOString() });
          }
          const identityChanged = session.user.businessDomainKey !== profile.businessDomainKey ||
            session.user.businessDomainName !== profile.businessDomainName;
          if (identityChanged) {
            const nextSession: AuthSession = { ...session, user: { ...session.user, ...profile } };
            await db.kv.put({ key: "auth", value: nextSession });
            setAuth(nextSession);
          }
        }
        // Commit the visible workspace and its domain identity together.
        setSnapshot(replacement);
        setPendingCount(await db.pending.count());
        if (!quiet) setSyncMessage("تم استلام النسخة الجديدة كاملة بعد استبدال بيانات المنشأة.");
        return true;
      }
      if (data.complete === false && !replacementEvent) throw new Error("سجل التغييرات غير مكتمل؛ لم نغيّر بيانات هذا الجهاز.");
      const remoteOperations = events.filter(event => event.deviceId !== deviceId && event.operation);
      const nextCursor = Number(data.cursor ?? cursor.value);
      if (!remoteOperations.length) {
        if (Number.isFinite(nextCursor) && nextCursor !== Number(cursor.value)) {
          await db.kv.put({ key: "syncCursor", value: nextCursor });
        }
        return true;
      }
      const stored = await db.kv.get("snapshot");
      let next = normaliseSnapshot(stored?.value as Partial<ShopSnapshot> | undefined);
      for (const event of remoteOperations) {
        if (event.operation) next = applyShopOperation(next, event.operation);
        next.version = Number(event.sequence || next.version);
      }
      next.version = nextCursor;
      await db.transaction("rw", db.kv, async () => {
        await db.kv.put({ key: "snapshot", value: next });
        await db.kv.put({ key: "syncCursor", value: next.version });
      });
      setSnapshot(next);
      setPendingCount(await db.pending.count());
      if (!quiet) setSyncMessage("استقبل هذا الجهاز " + remoteOperations.length + " تحديث من الجهاز المسؤول عن المزامنة.");
      return true;
    } catch (error) {
      if (!quiet) setSyncMessage(friendlyError(error, "تعذر استقبال التحديثات."));
      return false;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  async function passiveAutoCycle(session: AuthSession) {
    // The non-owner is the receiver in automatic mode; it does not upload
    // in the opposite direction while the other side owns automatic sync.
    await pullRemoteOnly(session, true);
  }

  useEffect(() => {
    const desktop = Boolean((window as Window & { rrrDesktop?: unknown }).rrrDesktop);
    setIsDesktopApp(desktop);
    setIsOnline(navigator.onLine);
    const verification = new URLSearchParams(window.location.search).get("verification");
    if (verification === "success") setLoginNotice("تم تأكيد البريد الإلكتروني بنجاح. يمكنك تسجيل الدخول الآن.");
    else if (verification === "expired" || verification === "invalid") setLoginNotice("رابط التأكيد غير صالح أو انتهت صلاحيته. يمكنك إعادة إرسال رابط جديد من صفحة التأكيد.");
    const onOnline = () => {
      setIsOnline(true);
      setSyncMessage("عاد الاتصال — يمكن مزامنة بيانات Windows مع الموقع.");
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncMessage("أوفلاين — العمليات الجديدة تحفظ محليًا وتنتظر عودة الاتصال.");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    (async () => {
      try {
        let db = localDb();
        const desktop = Boolean((window as Window & { rrrDesktop?: unknown }).rrrDesktop);
        if (!desktop) {
          // Restore the last explicitly selected tenant first. On the first
          // upgrade, the legacy session is the only safe ownership proof.
          let scope: { accountId?: string; storeId?: string } | undefined;
          try {
            const rawScope = window.sessionStorage.getItem("rrr.activeTenantScope.v1") ||
              window.localStorage.getItem("rrr.lastTenantScope.v1");
            if (rawScope) scope = JSON.parse(rawScope) as { accountId?: string; storeId?: string };
          } catch { /* fall back to the legacy session when stored scope is unreadable */ }
          if (scope?.accountId && scope?.storeId) {
            db = await switchLocalDbScope(scope.accountId, scope.storeId);
          } else {
            const legacyAuth = (await db.kv.get("auth"))?.value as AuthSession | undefined;
            if (legacyAuth?.user?.accountId && legacyAuth?.user?.storeId) {
              db = await switchLocalDbScope(legacyAuth.user.accountId, legacyAuth.user.storeId);
            }
          }
        }
        const savedCatalog = await db.kv.get("platformCatalog");
        const startupCatalog = savedCatalog?.value ? normalisePlatformCatalog(savedCatalog.value) : DEFAULT_PLATFORM_CATALOG;
        if (savedCatalog?.value) setPlatformCatalog(startupCatalog);
        // Restore the saved login immediately, before any network request for catalog updates.
        const savedAuth = await db.kv.get("auth");
        if (savedAuth?.value && !desktop && !(savedAuth.value as AuthSession).localUser) {
          const restoredSession = savedAuth.value as AuthSession;
          setLicenseStatus("trial");
          setAuth(restoredSession);
          // Always return to the dashboard after a browser refresh.
          setActivePage("الرئيسية"); setExpandedMenu("");
        }
        if (!desktop && navigator.onLine) {
          // Refresh the platform catalogue without holding the first screen hostage.
          // The cached catalogue and local workspace are rendered immediately; newer
          // navigation/settings arrive in the background and are cached for next time.
          void (async () => {
            try {
              const catalogResponse = await fetch(apiUrl("/api/platform/catalog"), { cache: "no-store" });
              const catalogData = await catalogResponse.json();
              if (catalogResponse.ok && catalogData.systemCatalog) {
                const nextCatalog = normalisePlatformCatalog(catalogData.systemCatalog);
                setPlatformCatalog(nextCatalog);
                await db.kv.put({ key: "platformCatalog", value: nextCatalog });
              }
            } catch { /* retain the last cached catalogue for offline use */ }
          })();
        }
        if (desktop) {
          setLoginMode("local");
          // Keep Windows authentication local and restore the last active local account
          // after an application restart. Explicit logout still removes this saved session.
          await db.kv.delete("syncMode");
          await db.kv.delete("manualSyncRequestedAt");
          const users = await db.localUsers.toArray();
          if (!users.length) {
            // A fresh Windows installation must explicitly create its first local owner.
            // Never create a predictable factory administrator/password.
            setLocalFirstSetupNeeded(true);
          }
          let localDeviceAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
          const adminRoles = ["admin", "owner", "مالك", "المالك", "مدير النظام"];
          // A saved ID is valid only while it still points to a reserved device-owner
          // role. Older migrations could leave a valid user ID here after that user
          // became a staff account; existence alone must not hide the real owner token.
          const savedDeviceAdmin = users.find((user) => user.id === localDeviceAdminId);
          const savedDeviceAdminIsOwner = Boolean(
            savedDeviceAdmin && adminRoles.includes(String(savedDeviceAdmin.role || "").trim().toLowerCase())
          );
          if (localDeviceAdminId && !savedDeviceAdminIsOwner) {
            localDeviceAdminId = "";
            await db.kv.delete("localDeviceAdminId");
          }
          if (!localDeviceAdminId) {
            const initialAdmin = users
              .filter((user) => adminRoles.includes(String(user.role || "").trim().toLowerCase()))
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
            if (initialAdmin) {
              localDeviceAdminId = initialAdmin.id;
              await db.kv.put({ key: "localDeviceAdminId", value: initialAdmin.id });
            }
          }

          // Upgrade existing installations only when the device owner still uses
          // the factory password. Custom passwords are left untouched.
          const localDeviceAdmin = users.find((user) => user.id === localDeviceAdminId);
          if (localDeviceAdmin && localDeviceAdmin.mustChangePassword !== true) {
            const factoryPasswordHash = await passwordDigest("1234", localDeviceAdmin.salt);
            if (localDeviceAdmin.passwordHash === factoryPasswordHash) {
              await db.localUsers.update(localDeviceAdmin.id, {
                mustChangePassword: true,
                updatedAt: new Date().toISOString()
              });
              localDeviceAdmin.mustChangePassword = true;
            }
          }
          const activeUsers = users.filter((user) => user.active).sort((x, y) => x.username.localeCompare(y.username));
          setLocalUsers(activeUsers);
          const firstActive = activeUsers[0];
          if (firstActive) setSelectedLocalUser(firstActive.id);
          const savedDesktopAuth = (await db.kv.get("auth"))?.value as AuthSession | undefined;
          if (savedDesktopAuth?.localUser && savedDesktopAuth.user?.id) {
            const stillActive = activeUsers.find((user) => user.id === savedDesktopAuth.user.id);
            if (stillActive) {
              setAuth(savedDesktopAuth);
              setLicenseStatus("trial");
              setActivePage("الرئيسية");
              setExpandedMenu("");
            } else {
              // Do not restore a session belonging to a removed or disabled local account.
              await db.kv.delete("auth");
            }
          }
        }
        const savedSnapshot = await db.kv.get("snapshot");
        if (savedSnapshot?.value) setSnapshot(normaliseSnapshot(savedSnapshot.value as Partial<ShopSnapshot>));
        setPendingCount(desktop ? 0 : await db.pending.count());
      } catch {
        setSyncMessage("تعذر فتح قاعدة البيانات المحلية في هذا المتصفح.");
      } finally {
        setStartupReady(true);
      }
    })();

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!auth) {
      setLicenseStatus("checking");
      webSnapshotHydrationRef.current = "";
      return;
    }
    // Token rotation updates authRef but must not restart this timer immediately.
    const check = () => {
      const current = authRef.current;
      if (current && navigator.onLine) void refreshLicense(current);
    };
    check();
    const interval = window.setInterval(check, 15000);
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
    };
  }, [auth?.user?.id, Boolean(auth?.localUser), Boolean(auth?.remoteStaff)]);

  useEffect(() => {
    if (Boolean((window as Window & { rrrDesktop?: unknown }).rrrDesktop)) return;
    void (async () => {
      try {
        const db = localDb();
        const cachedWhatsapp = await db.kv.get("ownerWhatsapp");
        const cachedFacebook = await db.kv.get("ownerFacebook");
        if (typeof cachedWhatsapp?.value === "string") setWhatsappNumber(cachedWhatsapp.value);
        if (typeof cachedFacebook?.value === "string") setFacebookUrl(cachedFacebook.value);
        const response = await fetch(apiUrl("/api/license/contact"));
        const data = await response.json();
        const value = String(data.whatsapp || "");
        const facebook = String(data.facebookUrl || "");
        setWhatsappNumber(value);
        setFacebookUrl(facebook);
        await localDb().kv.put({ key: "ownerWhatsapp", value });
        await localDb().kv.put({ key: "ownerFacebook", value: facebook });
      } catch {
        const cached = await localDb().kv.get("ownerWhatsapp").catch(() => undefined);
        if (typeof cached?.value === "string") setWhatsappNumber(cached.value);
        const cachedFacebook = await localDb().kv.get("ownerFacebook").catch(() => undefined);
        if (typeof cachedFacebook?.value === "string") setFacebookUrl(cachedFacebook.value);
      }
    })();
  }, []);

  useEffect(() => {
    const session = authRef.current;
    if (!session) {
      webSnapshotHydrationRef.current = "";
      return;
    }
    if (session.localUser || (licenseStatus !== "trial" && licenseStatus !== "active")) return;
    const hydrationKey = String(session.user.id || session.user.username || "");
    if (!hydrationKey || webSnapshotHydrationRef.current === hydrationKey) return;
    webSnapshotHydrationRef.current = hydrationKey;
    void refreshWebAccountSnapshot(session);
  }, [auth?.user?.id, Boolean(auth?.localUser), licenseStatus]);

  useEffect(() => {
    const session = authRef.current;
    if (!session || licenseStatus === "checking" || licenseStatus === "activation_required" || licenseStatus === "blocked" || licenseStatus === "offline_unverified") return;
    void refreshSyncMode(session);
    const statusPoll = window.setInterval(() => {
      const current = authRef.current;
      if (current && navigator.onLine) void refreshSyncMode(current, true);
    }, 15000);
    return () => window.clearInterval(statusPoll);
  }, [auth?.user?.id, Boolean(auth?.localUser), Boolean(auth?.remoteStaff), licenseStatus]);

  useEffect(() => {
    const initialSession = authRef.current;
    if (!initialSession || (licenseStatus !== "trial" && licenseStatus !== "active") || syncModeLoading) return;
    const isOwner = syncIsOwner;

    const runBackgroundCycle = async () => {
      const session = authRef.current;
      if (!session || !navigator.onLine) return;
      if (syncMode === "manual") {
        const queued = await localDb().kv.get("manualSyncRequestedAt");
        if (queued) await manualSyncRef.current?.();
        return;
      }
      if (isOwner) {
        const db = localDb();
        const storedSnapshot = await db.kv.get("snapshot");
        const localVersion = Number((storedSnapshot?.value as Partial<ShopSnapshot> | undefined)?.version || 0);
        const syncedVersion = await db.kv.get("autoSnapshotSyncVersion");
        const pendingOperations = await db.pending.count();
        let staffUsersChanged = false;
        if (session.localUser && session.deviceOwner) {
          const localUsers = await db.localUsers.toArray();
          const signature = localStaffSyncSignature(localUsers);
          const previousSignature = await db.kv.get("staffUsersSyncSignature");
          staffUsersChanged = !previousSignature || String(previousSignature.value || "") !== signature;
        }
        const snapshotChanged = !syncedVersion || Number(syncedVersion.value) !== localVersion;
        if (pendingOperations || snapshotChanged || staffUsersChanged) {
          const sent = await uploadPendingOnly(session, "automatic", true);
          if (sent) {
            const transferError = await requestCounterpartTransfer(session);
            if (transferError) console.warn("[sync-background] counterpart request failed:", transferError);
          }
        }
      } else await passiveAutoCycle(session);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setSyncMessage(syncMode === "manual"
        ? "عاد الإنترنت. الوضع اليدوي ينتظر ضغط زر التحديث."
        : "عاد الإنترنت — استئناف المزامنة التلقائية.");
      void runBackgroundCycle();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncMessage("وضع أوفلاين — جميع التعديلات محفوظة محليًا وتنتظر الاتصال.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    if (syncMode !== "manual") {
      void runBackgroundCycle();
      const interval = window.setInterval(runBackgroundCycle, syncIntervalSeconds * 1000);
      return () => {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
        window.clearInterval(interval);
      };
    }

    void runBackgroundCycle();
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [auth?.user?.id, Boolean(auth?.localUser), Boolean(auth?.remoteStaff), syncMode, syncIntervalSeconds, syncModeLoading, syncIsOwner, licenseStatus]);

  useEffect(() => {
    const initialSession = authRef.current;
    if (!initialSession || (licenseStatus !== "trial" && licenseStatus !== "active")) return;
    let checking = false;
    const receiveRequestedTransfer = async () => {
      const session = authRef.current;
      if (!session || !navigator.onLine || checking) return;
      checking = true;
      try {
        const side: SyncSide = session.localUser ? "windows" : "web";
        const bearer = syncBearerForSession(session);
        if (!bearer) return;
        const deviceId = await getLocalClientId();
        const headers = { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, ...(session.remoteStaff ? { "x-rrr-device-id": deviceId } : {}) };
        const response = await fetch(apiUrl("/api/sync/transfer"), { headers });
        const data = await response.json();
        if (!response.ok || !data.linked || !data.request || data.request.sourceSide === side) return;
        const received = await pullRemoteOnly(session, true);
        if (!received) return;
        const completed = await fetch(apiUrl("/api/sync/transfer"), {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete", requestId: data.request.id })
        });
        if (!completed.ok) throw new Error("تم تطبيق التحديث لكن تعذر تأكيد استلام الطلب.");
      } catch (error) {
        console.warn("[sync-background] incoming transfer failed:", error);
      } finally {
        checking = false;
      }
    };
    void receiveRequestedTransfer();
    const interval = window.setInterval(receiveRequestedTransfer, 15000);
    const onOnline = () => { void receiveRequestedTransfer(); };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
    };
  }, [auth?.user?.id, Boolean(auth?.localUser), Boolean(auth?.remoteStaff), licenseStatus]);

  async function saveBusinessDomain(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || !selectedDomainKey) return;
    if (auth.localUser && !auth.deviceOwner) { setDomainError("اختيار نظام المنشأة متاح لمدير الجهاز فقط."); return; }
    if (auth.token && !["owner", "admin"].includes(String(auth.user.role || "").toLowerCase())) { setDomainError("اختيار نظام المنشأة متاح للمالك أو المدير فقط."); return; }
    if (selectedDomainKey === "custom" && !customDomainName.trim()) {
      setDomainError("اكتب اسم المجال الذي تعمل فيه.");
      return;
    }
    const selectedSystemForDomain = platformCatalog.systems.find(item => item.key === selectedDomainKey);
    if (selectedSystemForDomain?.maintenanceMode) {
      setDomainError(selectedSystemForDomain.maintenanceMessage?.trim() || "هذا النظام غير متاح حاليًا.");
      return;
    }
    if (!businessStoreName.trim() || !businessSpecialization.trim()) {
      setDomainError("اكتب اسم النشاط والتخصص قبل المتابعة.");
      return;
    }
    const selectedDomainName = selectedDomainKey === "custom"
      ? customDomainName.trim()
      : platformCatalog.systems.find(item => item.key === selectedDomainKey)?.name || "";
    const changingExistingDomain = Boolean(auth.user.businessDomainKey && (
      auth.user.businessDomainKey !== selectedDomainKey ||
      (selectedDomainKey === "custom" && String(auth.user.businessDomainName || "").trim() !== selectedDomainName)
    ));
    if (changingExistingDomain && !window.confirm("تحذير: تغيير مجال النشاط سيحذف بيانات النشاط الحالي نهائيًا، وسيبدأ النظام بقاعدة بيانات فارغة ومخصصة للنشاط الجديد. لن يتأثر كود التفعيل أو الاشتراك أو ربط الجهاز. هل تريد المتابعة؟")) return;
    setDomainBusy(true); setDomainError("");
    try {
      const domainName = selectedDomainName;
      const profile = { businessDomainKey: selectedDomainKey, businessDomainName: domainName, businessStoreName: businessStoreName.trim(), businessSpecialization: businessSpecialization.trim() };
      let resetSnapshot: ShopSnapshot | null = null;
      let resetVersion = Number((await localDb().kv.get("dataResetVersion"))?.value || 0);
      if (changingExistingDomain) {
        if (auth.token && !auth.offline && navigator.onLine) {
          const resetResponse = await fetch(apiUrl("/api/data/reset"), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.token },
            body: JSON.stringify({ confirm: "RESTORE_DEFAULT_DATA" })
          });
          const resetData = await resetResponse.json();
          if (!resetResponse.ok || resetData.ok !== true || !resetData.snapshot) throw new Error(resetData.error || "تعذر إنشاء قاعدة بيانات جديدة؛ لم يتم تغيير مجال النشاط.");
          resetSnapshot = normaliseSnapshot(resetData.snapshot as Partial<ShopSnapshot>);
          resetVersion = Number(resetData.cursor || resetSnapshot.version || resetVersion + 1);
        } else {
          resetSnapshot = normaliseSnapshot(EMPTY_SNAPSHOT);
          resetSnapshot.version = Math.max(resetSnapshot.version, snapshot.version + 1);
          resetVersion = Math.max(resetVersion + 1, resetSnapshot.version);
        }
        resetSnapshot = { ...resetSnapshot, ...profile };
        const db = localDb();
        const localAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
        await db.transaction("rw", db.kv, db.pending, db.localUsers, async () => {
          await db.kv.put({ key: "snapshot", value: resetSnapshot! });
          await db.kv.put({ key: "syncCursor", value: resetSnapshot!.version });
          await db.kv.put({ key: "dataResetVersion", value: resetVersion });
          await db.pending.clear();
          const localUsers = await db.localUsers.toArray();
          const keepUsers = localUsers.filter(user => user.id === localAdminId || ["owner", "admin"].includes(String(user.role || "").toLowerCase()));
          const removeIds = localUsers.filter(user => !keepUsers.some(keep => keep.id === user.id)).map(user => user.id);
          if (removeIds.length) await db.localUsers.bulkDelete(removeIds);
          for (const user of keepUsers) await db.localUsers.update(user.id, { ...profile, updatedAt: new Date().toISOString() });
        });
        setSnapshot(resetSnapshot);
        setPendingCount(0);
        if (!(auth.token && !auth.offline && navigator.onLine)) {
          await db.kv.put({ key: "pendingBusinessDomain", value: profile });
        }
      }
      if (auth.token && !auth.offline && navigator.onLine) {
        const response = await fetch(apiUrl("/api/auth/domain"), {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.token },
          body: JSON.stringify({ domainKey: selectedDomainKey, customDomainName: selectedDomainKey === "custom" ? domainName : "", businessStoreName: profile.businessStoreName, businessSpecialization: profile.businessSpecialization })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر حفظ المجال.");
      } else {
        await localDb().kv.put({ key: "pendingBusinessDomain", value: profile });
      }
      if (auth.localUser) {
        const updatedAt = new Date().toISOString();
        if (auth.deviceOwner) {
          const localUsers = await localDb().localUsers.toArray();
          await Promise.all(localUsers.map(user => localDb().localUsers.update(user.id, { ...profile, updatedAt })));
        } else {
          await localDb().localUsers.update(auth.user.id, { ...profile, updatedAt });
        }
      }
      const currentSnapshot = resetSnapshot || normaliseSnapshot((await localDb().kv.get("snapshot"))?.value as Partial<ShopSnapshot> | undefined);
      const nextSnapshot: ShopSnapshot = { ...currentSnapshot, ...profile };
      await localDb().kv.put({ key: "snapshot", value: nextSnapshot });
      setSnapshot(nextSnapshot);
      const nextSession: AuthSession = { ...auth, user: { ...auth.user, ...profile } };
      await localDb().kv.put({ key: "auth", value: nextSession });
      setAuth(nextSession);
      setShowDomainChooser(false);
      setActivePage("الرئيسية");
      setDomainError("");
    } catch (error) {
      setDomainError(error instanceof Error ? error.message : "تعذر حفظ المجال.");
    } finally { setDomainBusy(false); }
  }

  async function openDomainChooser() {
    if (auth?.token && !auth.offline && navigator.onLine) {
      try {
        const response = await fetch(apiUrl("/api/platform/catalog"), { cache: "no-store" });
        const data = await response.json();
        if (response.ok && data.systemCatalog) {
          const nextCatalog = normalisePlatformCatalog(data.systemCatalog);
          setPlatformCatalog(nextCatalog);
          await localDb().kv.put({ key: "platformCatalog", value: nextCatalog });
        }
      } catch {
        // Keep the last locally cached catalogue if the owner settings cannot be reached.
      }
    }
    setSelectedDomainKey(auth?.user.businessDomainKey || "");
    setCustomDomainName(auth?.user.businessDomainKey === "custom" ? auth.user.businessDomainName || "" : "");
    setBusinessStoreName(auth?.user.businessStoreName || snapshot.businessStoreName || "");
    setBusinessSpecialization(auth?.user.businessSpecialization || snapshot.businessSpecialization || "");
    setDomainError("");
    setShowDomainChooser(true);
  }

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    const username = loginUsername.trim();
    let db = localDb();
    const installationId = await getLocalClientId();
    try {
      if (isDesktopApp && loginMode === "local") {
        const localRows = await db.localUsers.toArray();
        const selected = localRows.find(user => String(user.username || "").trim().toLowerCase() === username.toLowerCase() || String(user.email || "").trim().toLowerCase() === username.toLowerCase());
        if (!selected || !selected.active) throw new Error("اسم المستخدم المحلي غير موجود أو موقوف.");
        const isAdminAccount = ["admin", "owner", "مالك", "المالك", "مدير النظام"].includes(String(selected.role || "").trim().toLowerCase());
        if (loginSection === "admin" && !isAdminAccount) throw new Error("قسم الأدمن مخصص لحسابات الإدارة فقط.");
        if (loginSection === "user" && isAdminAccount) throw new Error("حساب الإدارة يجب أن يدخل من قسم الأدمن.");
        const digest = await passwordDigest(loginPassword, selected.salt);
        if (digest !== selected.passwordHash) throw new Error("كلمة المرور غير صحيحة.");
        if (selected.mustChangePassword) {
          setLocalPasswordSetupUser(selected);
          setLocalNewPassword(""); setLocalConfirmPassword(""); setLocalSetupError(""); setLoginPassword("");
          return;
        }

        const deviceToken = (await db.kv.get("deviceToken"))?.value as string | undefined;
        const localAdminId = (await db.kv.get("localDeviceAdminId"))?.value as string | undefined;
        const localAdminUser = localAdminId ? await db.localUsers.get(localAdminId) : undefined;
        const deviceOwner = Boolean(localAdminId && selected.id === localAdminId);
        const inheritedBusinessDomainKey = selected.businessDomainKey || localAdminUser?.businessDomainKey || "";
        const inheritedBusinessDomainName = selected.businessDomainName || localAdminUser?.businessDomainName || "";
        const inheritedBusinessStoreName = selected.businessStoreName || localAdminUser?.businessStoreName || "";
        const inheritedBusinessSpecialization = selected.businessSpecialization || localAdminUser?.businessSpecialization || "";
        const offlineCredential = { salt: selected.salt, hash: selected.passwordHash };
        let session: AuthSession;

        if (selected.remoteUsername?.trim()) {
          if (!String(selected.email || "").trim()) throw new Error("أضف البريد الإلكتروني ووثّقه لهذا المستخدم قبل تسجيل دخوله أونلاين أو مزامنته.");
          if (loginPassword.length < 10) throw new Error("كلمة مرور حساب الموظف المرتبط يجب ألا تقل عن 10 أحرف.");
          if (navigator.onLine) {
            let response: Response;
            try {
              response = await fetch(apiUrl("/api/auth/login"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: selected.remoteUsername.trim(), email: selected.email || "", password: loginPassword, loginType: "user", deviceId: installationId })
              });
            } catch {
              throw new Error("تعذر الاتصال بموقع السيستم للتحقق من حساب الموظف. حساب Windows المحلي لم يتغير.");
            }
            const data = await response.json().catch(() => ({})) as LoginResponse;
            if (!response.ok) {
              if (response.status === 401) throw new Error("اسم مستخدم الموظف أو كلمة مروره غير صحيح.");
              if (response.status >= 500) throw new Error(data.error || "موقع السيستم متاح، لكن خدمة التحقق من حساب الموظف بها عطل داخلي.");
              throw new Error(data.error || "تعذر التحقق من حساب الموظف الأونلاين.");
            }
            session = {
              token: data.token,
              deviceToken,
              user: { ...data.user, id: selected.id },
              offlineCredential,
              localUser: true,
              remoteStaff: true,
              remoteUsername: selected.remoteUsername.trim(),
              deviceOwner: false,
              offline: false
            };
            await db.kv.put({ key: "localAuth:" + selected.id, value: session });
          } else {
            const cached = (await db.kv.get("localAuth:" + selected.id))?.value as AuthSession | undefined;
            if (!cached?.remoteStaff || !cached.token || cached.remoteUsername !== selected.remoteUsername.trim()) {
              throw new Error("يجب تسجيل دخول هذا الموظف مرة واحدة بالإنترنت قبل استخدام حسابه أوفلاين.");
            }
            session = { ...cached, offlineCredential, deviceToken, offline: true, deviceOwner: false };
          }
        } else {
          session = {
            token: "",
            deviceToken: deviceOwner ? deviceToken : undefined,
            user: { id: selected.id, username: selected.username, fullName: selected.fullName, email: selected.email, phone: selected.phone, pages: selected.pages, role: selected.role, branchId: selected.branchId, branchIds:selected.branchIds, employeeId:selected.employeeId, employeeStatusDisabled:selected.employeeStatusDisabled, businessDomainKey: inheritedBusinessDomainKey, businessDomainName: inheritedBusinessDomainName, businessStoreName: inheritedBusinessStoreName, businessSpecialization: inheritedBusinessSpecialization },
            offlineCredential,
            localUser: true,
            deviceOwner,
            offline: !navigator.onLine
          };
        }

        await db.kv.put({ key: "auth", value: session });
        setLicenseStatus("trial");
        setAuth(session); setLoginPassword("");
        setActivePage("الرئيسية"); setExpandedMenu("");
        if (session.remoteStaff) {
          setSyncMessage(session.offline
            ? "تم الدخول أوفلاين بحساب الموظف المحفوظ. ستنتظر العمليات عودة الاتصال."
            : "تم التحقق من حساب الموظف على الخادم. ستُطبق صلاحياته وفرعه عند المزامنة.");
        } else if (session.deviceOwner && session.deviceToken) {
          setSyncMessage("تم الدخول كمدير الجهاز. الجهاز مرتبط ويمكنه مزامنة بيانات المؤسسة.");
        } else {
          setSyncMessage("تم الدخول محليًا. ستنتقل بيانات الحساب وصلاحياته مع مزامنة المدير.");
        }
      } else if (navigator.onLine) {
        const cached = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const endpoint = "/api/auth/login";
        if (loginSection === "user" && !username && !loginEmail.trim()) throw new Error("اكتب اسم المستخدم أو البريد الإلكتروني.");
        const loginIdentifier = username || loginEmail.trim();
        const payload = { username: loginIdentifier, email: loginEmail.trim().toLowerCase() || (loginIdentifier.includes("@") ? loginIdentifier.toLowerCase() : ""), password: loginPassword, loginType: loginSection, deviceId: installationId };
        let response: Response;
        try {
          response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        } catch {
          throw new Error("تعذر الاتصال بموقع السيستم. تأكد من اتصال الإنترنت ورابط الموقع. لم يتم إرسال بيانات الدخول إلى الخادم.");
        }
        let data: LoginResponse;
        try { data = await response.json() as LoginResponse; }
        catch { throw new Error("وصلنا إلى الموقع لكن استجابة خدمة الحسابات غير مفهومة. قد تكون الخدمة متوقفة أو يوجد خطأ في إعدادات النشر."); }
        if (!response.ok) {
          if (response.status === 401) throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة. راجع الاثنين ثم حاول مرة أخرى.");
          if (response.status === 403) throw new Error(data.error || "الحساب موقوف أو يحتاج إلى تأكيد البريد الإلكتروني.");
          if (response.status === 429) throw new Error(data.error || "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.");
          if (response.status >= 500) throw new Error(data.error || "وصلنا إلى موقع السيستم، لكن خدمة الحسابات بها عطل داخلي. راجع إعدادات قاعدة البيانات وسجلات السيرفر.");
          throw new Error(data.error || "تعذر تسجيل الدخول بسبب بيانات أو طلب غير صحيح.");
        }
        const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential };
        // Every browser account/store gets its own local cache, snapshot and queue.
        db = await switchLocalDbScope(String(data.user.accountId || ""), String(data.user.storeId || ""));
        const pendingDomain = await db.kv.get("pendingBusinessDomain");
        if (pendingDomain?.value && (pendingDomain.value as { businessDomainKey?: string }).businessDomainKey) {
          const pending = pendingDomain.value as { businessDomainKey: string; businessDomainName: string; businessStoreName?: string; businessSpecialization?: string };
          try {
            const profileResponse = await fetch(apiUrl("/api/auth/domain"), { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token }, body: JSON.stringify({ domainKey: pending.businessDomainKey, customDomainName: pending.businessDomainKey === "custom" ? pending.businessDomainName : "", businessStoreName: pending.businessStoreName || "", businessSpecialization: pending.businessSpecialization || "" }) });
            if (profileResponse.ok) {
              session.user.businessDomainKey = pending.businessDomainKey;
              session.user.businessDomainName = pending.businessDomainName;
              session.user.businessStoreName = pending.businessStoreName || "";
              session.user.businessSpecialization = pending.businessSpecialization || "";
              await db.kv.delete("pendingBusinessDomain");
            }
          } catch { /* keep the profile queued until the next online login */ }
        }
        await db.kv.put({ key: "auth", value: session }); setLicenseStatus("trial"); setAuth(session); setLoginPassword("");
        setActivePage("الرئيسية"); setExpandedMenu("");
        setSyncMessage("تم تسجيل الدخول. جارٍ مزامنة بيانات هذا المحل.");
        await refreshSyncMode(session);
      } else {
        const cached = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        if (!cached || (cached.user.username !== username && String(cached.user.email || "").trim().toLowerCase() !== username.toLowerCase()) || !cached.offlineCredential) throw new Error("لا يوجد حساب محفوظ على هذا الجهاز. أنشئ الحساب أو سجل الدخول أولًا.");
        const cachedIsAdmin = ["owner", "admin", "مالك", "المالك", "مدير النظام"].includes(String(cached.user.role || "").trim().toLowerCase());
        if (loginSection === "admin" && !cachedIsAdmin) throw new Error("قسم الأدمن مخصص لحسابات الإدارة فقط.");
        if (loginSection === "user" && cachedIsAdmin) throw new Error("حساب الإدارة يجب أن يدخل من قسم الأدمن.");
        const digest = await passwordDigest(loginPassword, cached.offlineCredential.salt);
        if (digest !== cached.offlineCredential.hash) throw new Error("كلمة المرور غير صحيحة.");
        const offlineSession = { ...cached, offline: true }; setLicenseStatus("trial"); setAuth(offlineSession); setLoginPassword("");
        setActivePage("الرئيسية"); setExpandedMenu("");
        setSyncMessage("وضع أوفلاين — التعديلات تُحفظ محليًا وتنتظر المزامنة.");
      }
    } catch (error) { setLoginError(friendlyError(error, "حدث خطأ أثناء تسجيل الدخول.")); }
    finally { setLoginBusy(false); }
  }
  async function completeLocalFirstSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalFirstSetupError("");
    const username = localFirstUsername.trim();
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
      setLocalFirstSetupError("اسم المدير يجب أن يكون من 3 إلى 40 حرفًا إنجليزيًا أو رقمًا.");
      return;
    }
    if (localFirstPassword.length < 8 || localFirstPassword.length > 256) {
      setLocalFirstSetupError("كلمة المرور يجب أن تكون بين 8 و256 حرفًا.");
      return;
    }
    if (localFirstPassword !== localFirstConfirmPassword) {
      setLocalFirstSetupError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setLoginBusy(true);
    try {
      const db = localDb();
      const salt = makeId().replace(/-/g, "");
      const passwordHash = await passwordDigest(localFirstPassword, salt);
      const now = new Date().toISOString();
      const firstAdmin: LocalUserRecord = {
        id: makeId(), username, role: "admin", salt, passwordHash,
        active: true, mustChangePassword: false, createdAt: now, updatedAt: now
      };
      await db.transaction("rw", db.localUsers, async () => {
        if (await db.localUsers.count() > 0) throw new Error("تم إنشاء مدير محلي بالفعل. حدّث الشاشة وسجّل الدخول.");
        await db.localUsers.add(firstAdmin);
      });
      await db.kv.put({ key: "localDeviceAdminId", value: firstAdmin.id });
      const saved = (await db.kv.get("auth"))?.value as AuthSession | undefined;
      const deviceToken = saved?.deviceToken || ((await db.kv.get("deviceToken"))?.value as string | undefined);
      const session: AuthSession = {
        token: "", deviceToken,
        user: { id: firstAdmin.id, username: firstAdmin.username, role: firstAdmin.role },
        offlineCredential: { salt, hash: passwordHash },
        localUser: true, deviceOwner: true, offline: !navigator.onLine
      };
      await db.kv.put({ key: "auth", value: session });
      setLocalUsers([firstAdmin]); setSelectedLocalUser(firstAdmin.id);
      setLocalFirstSetupNeeded(false);
      setShowLocalFirstSetup(false);
      setLocalFirstPassword(""); setLocalFirstConfirmPassword("");
      setLicenseStatus("trial"); setAuth(session);
      setSyncMessage("تم إنشاء حساب المدير المحلي وتأمين البرنامج.");
    } catch (cause) {
      setLocalFirstSetupError(friendlyError(cause, "تعذر إنشاء حساب المدير المحلي."));
    } finally { setLoginBusy(false); }
  }

  async function completeLocalPasswordSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalSetupError("");
    if (!localPasswordSetupUser) return;
    if (localNewPassword.length < 8 || localNewPassword.length > 256) {
      setLocalSetupError("كلمة المرور يجب أن تكون بين 8 و256 حرفًا.");
      return;
    }
    if (localNewPassword !== localConfirmPassword) {
      setLocalSetupError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setLoginBusy(true);
    try {
      const db = localDb();
      const salt = makeId().replace(/-/g, "");
      const passwordHash = await passwordDigest(localNewPassword, salt);
      await db.localUsers.update(localPasswordSetupUser.id, {
        salt, passwordHash, mustChangePassword: false, updatedAt: new Date().toISOString()
      });
      const saved = (await db.kv.get("auth"))?.value as AuthSession | undefined;
      const deviceToken = saved?.deviceToken || ((await db.kv.get("deviceToken"))?.value as string | undefined);
      const localAdminId = (await db.kv.get("localDeviceAdminId"))?.value as string | undefined;
      const session: AuthSession = {
        token: "", deviceToken: localPasswordSetupUser.id === localAdminId ? deviceToken : undefined,
        user: { id: localPasswordSetupUser.id, username: localPasswordSetupUser.username, role: localPasswordSetupUser.role },
        offlineCredential: { salt, hash: passwordHash },
        localUser: true, deviceOwner: localPasswordSetupUser.id === localAdminId, offline: !navigator.onLine
      };
      await db.kv.put({ key: "auth", value: session });
      setLocalUsers((current) => current.map((user) => user.id === localPasswordSetupUser.id
        ? { ...user, salt, passwordHash, mustChangePassword: false } : user));
      setLocalPasswordSetupUser(null);
      setLocalNewPassword(""); setLocalConfirmPassword("");
      setLicenseStatus("trial"); setAuth(session);
      setActivePage("الرئيسية"); setExpandedMenu("");
      setSyncMessage("تم تأمين كلمة مرور المدير المحلي وتسجيل الدخول بنجاح.");
    } catch (cause) {
      setLocalSetupError(friendlyError(cause, "تعذر حفظ كلمة المرور الجديدة."));
    } finally { setLoginBusy(false); }
  }

  async function manualSync() {
    if (Boolean((window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop?.offlineOnly)) {
      setSyncMessage("هذه النسخة تعمل محليًا ولا تحتاج إلى اتصال أو مزامنة."); return;
    }
    if (!auth || manualSyncBusy) return;
    let syncSession = auth;
    if (syncSession.localUser && !syncSession.remoteStaff && navigator.onLine) {
      const db = localDb();
      const savedDeviceAdminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
      const savedDeviceToken = String((await db.kv.get("deviceToken"))?.value || "");
      const isSavedDeviceOwner = Boolean(savedDeviceAdminId && savedDeviceAdminId === syncSession.user.id);
      // Recover the device-owner flag from the persisted local owner identity before
      // deciding whether this session may use the paired Windows sync bearer.
      if (isSavedDeviceOwner && (!syncSession.deviceOwner || (!syncSession.deviceToken && savedDeviceToken))) {
        syncSession = {
          ...syncSession,
          deviceOwner: true,
          deviceToken: syncSession.deviceToken || savedDeviceToken || undefined
        };
        await db.kv.put({ key: "auth", value: syncSession });
        setAuth(syncSession);
      }
      if (syncSession.deviceOwner && !syncSession.deviceToken) {
        await refreshLicense(syncSession);
        const refreshed = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        if (refreshed?.deviceOwner && refreshed.deviceToken) syncSession = refreshed;
      }
    }
    if (syncMode !== "manual") {
      setSyncMessage(syncMode === "auto-web"
        ? "التحديث التلقائي مفعّل من الويب. أوقفه من الموقع أولًا قبل استخدام التحديث اليدوي."
        : "التحديث التلقائي مفعّل من Windows. أوقفه من البرنامج أولًا قبل استخدام التحديث اليدوي.");
      return;
    }
    if (!navigator.onLine) {
      await localDb().kv.put({ key: "manualSyncRequestedAt", value: new Date().toISOString() });
      setSyncMessage("الجهاز غير متصل بالإنترنت. شغّل الإنترنت لإرسال التحديثات إلى الطرف الآخر.");
      return;
    }

    setManualSyncBusy(true);
    try {
      const bearer = syncBearerForSession(syncSession);
      if (!bearer) throw new Error("Windows غير مرتبط بعد. فعّل نفس كود الترخيص على الموقع أولًا.");
      const deviceId = await getLocalClientId();
      const headers = { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, ...(syncSession.remoteStaff ? { "x-rrr-device-id": deviceId } : {}) };
      const linkCheck = await fetch(apiUrl("/api/sync/transfer"), { headers });
      const linkData = await linkCheck.json();
      if (!linkCheck.ok || !linkData.linked) throw new Error(linkData.error || "أدخل نفس كود التفعيل على Windows والموقع لإكمال الربط.");
      const sent = await uploadPendingOnly(syncSession, "manual");
      if (!sent) return;
      const response = await fetch(apiUrl("/api/sync/transfer"), {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إرسال طلب التحديث للطرف الآخر.");
      await localDb().kv.delete("manualSyncRequestedAt");
      const target = syncSession.localUser ? "الويب" : "Windows";
      setSyncMessage(syncSession.remoteStaff
        ? "تم إرسال العمليات المسموح بها من حساب الموظف. سيستقبل الجهاز الآخر التحديث عند المزامنة."
        : "تم استبدال بيانات السحابة بالكامل ببيانات هذا الجهاز. ستُستبدل بيانات " + target + " عند استلام التحديث.");
    } catch (error) {
      setSyncMessage(friendlyError(error, "تعذر إرسال التحديثات."));
    } finally {
      setManualSyncBusy(false);
    }
  }
  async function logout() {
    if (!auth?.pendingRegistration) await localDb().kv.delete("auth");
    const activeLocalUsers = await localDb().localUsers.filter((user) => user.active).toArray();
    setLocalUsers(activeLocalUsers);
    if (activeLocalUsers[0]) setSelectedLocalUser(activeLocalUsers[0].id);
    setAuth(null);
    setActivePage("الرئيسية"); setExpandedMenu("");
  }

  const loadAuditEvents = useCallback(async () => {
    if (!auth) return [];
    const localStore = await localDb().kv.get("auditEvents");
    const localEvents = Array.isArray(localStore?.value) ? localStore.value as AuditLogEntry[] : [];
    const bearer = syncBearerForSession(auth);
    let cloudEvents: AuditLogEntry[] = [];
    if (bearer && navigator.onLine) {
      try {
        const clientId = await getLocalClientId();
        const response = await fetch(apiUrl("/api/sync?audit=1&limit=100"), {
          headers: {
            Authorization: "Bearer " + bearer,
            "x-rrr-client-id": clientId,
            ...(auth.remoteStaff ? { "x-rrr-device-id": clientId } : {})
          }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل سجل العمليات السحابي.");
        cloudEvents = Array.isArray(data.events) ? data.events as AuditLogEntry[] : [];
      } catch (error) {
        if (!localEvents.length) throw error;
      }
    }
    const merged = new Map<string, AuditLogEntry>();
    for (const event of [...localEvents, ...cloudEvents]) {
      const id = String(event.id || (String(event.sequence || "") + ":" + String(event.createdAt || "")));
      const previous = merged.get(id);
      if (!previous || Number(event.sequence || 0) >= Number(previous.sequence || 0)) merged.set(id, event);
    }
    return [...merged.values()]
      .sort((a, b) => Date.parse(String(b.createdAt || "")) - Date.parse(String(a.createdAt || "")))
      .slice(0, 100);
  }, [auth]);

  async function recordLocalAudit(id: string, type: string, createdAt: string, payload: Record<string, unknown> = {}) {
    try {
      const candidates = [payload.invoice, payload.item, payload.party, payload.doc, payload.record, payload.quote, payload.expense, payload.check, payload.customer, payload.supplier, payload.user, payload.note];
      const record = candidates.find((value) => value && typeof value === "object") as Record<string, unknown> | undefined;
      const action = /delete|remove|cancel/i.test(type) ? "حذف أو إلغاء"
        : /save|create|add|update|status|rename/i.test(type) ? "إضافة أو تعديل"
        : "تنفيذ عملية";
      const subject = String(record?.code || record?.n || record?.name || record?.title || payload.recordId || payload.itemId || payload.partyId || payload.name || type).slice(0, 120);
      const localEvent = {
        id,
        sequence: 0,
        type,
        action,
        subject,
        actorUsername: String(auth?.remoteUsername || auth?.user.username || "مستخدم محلي"),
        actorRole: String(auth?.user.role || ""),
        source: Boolean((window as Window & { rrrDesktop?: unknown }).rrrDesktop) ? "windows" : "web",
        deviceId: "",
        createdAt
      };
      const database = localDb();
      await database.transaction("rw", database.kv, async () => {
        const stored = await database.kv.get("auditEvents");
        const history = Array.isArray(stored?.value) ? stored.value as Record<string, unknown>[] : [];
        await database.kv.put({ key: "auditEvents", value: [localEvent, ...history.filter((event) => String(event.id) !== id)].slice(0, 1000) });
      });
    } catch (error) {
      console.warn("[local-audit] unable to save event", error);
    }
  }

  async function commitOperation(type: string, payload: Record<string, unknown>) {
    if (licenseStatus !== "trial" && licenseStatus !== "active") {
      setLicenseMessage("لا يمكن تنفيذ العمليات قبل تسجيل الجهاز أو تفعيل الترخيص.");
      return;
    }
    const operation: LocalOperation = {
      id: makeId(),
      type,
      payload,
      baseVersion: snapshot.version,
      createdAt: new Date().toISOString()
    };
    const isWebStaff = Boolean(auth && (
      auth.localUser && !auth.remoteStaff
        ? !auth.deviceOwner
        : !["owner", "admin"].includes(String(auth.user.role || "").toLowerCase())
    ));
    const isLocalAdmin = Boolean(auth?.localUser && !auth.remoteStaff && auth.deviceOwner && auth.user.role === "admin");
    const webBranchId = String(auth?.user.branchId || "");
    const webAccess = { privileged: isLocalAdmin, roleName: auth!.user.role, branchId: webBranchId, branchIds: auth!.user.branchIds };
    if (isWebStaff && (
      !canApplyOperation(snapshot, webAccess, operation) ||
      !canAccessBranchOperation(snapshot, webAccess, operation)
    )) {
      throw new Error("ليس لديك صلاحية تنفيذ هذه العملية. راجع مدير المنشأة لتعديل صلاحيات دورك.");
    }
    const next = applyShopOperation(snapshot, operation);
    if (type === "hrms.save" && String(payload.kind || "") === "employees") {
      const employee = payload.record && typeof payload.record === "object" ? payload.record as Record<string, unknown> : {};
      const employeeId = String(employee.id || "");
      if (employeeId) {
        const suspended = String(employee.status || "نشط") === "موقوف";
        const database = localDb();
        await database.transaction("rw", database.localUsers, async () => {
          const linkedUsers = (await database.localUsers.toArray()).filter(user => user.employeeId === employeeId);
          for (const linkedUser of linkedUsers) {
            if (suspended && linkedUser.active) {
              await database.localUsers.update(linkedUser.id, { active: false, employeeStatusDisabled: true, updatedAt: new Date().toISOString() });
            } else if (!suspended && linkedUser.employeeStatusDisabled) {
              await database.localUsers.update(linkedUser.id, { active: true, employeeStatusDisabled: false, updatedAt: new Date().toISOString() });
            }
          }
        });
        setLocalUsers((await database.localUsers.toArray()).filter(user => user.active).sort((a,b)=>a.username.localeCompare(b.username)));
        if (suspended && auth?.localUser && auth.user.employeeId === employeeId) {
          await database.kv.delete("auth");
          setAuth(null);
          setLoginMode("local");
          setLoginError("تم إيقاف حساب الدخول لأن ملف الموظف المرتبط أصبح موقوفًا.");
        }
      }
    }
    const desktopOffline = Boolean((window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop?.offlineOnly);
    if (desktopOffline) {
      await localDb().kv.put({ key: "snapshot", value: next });
    } else {
      await localDb().transaction("rw", localDb().kv, localDb().pending, async () => {
        await localDb().pending.put(operation);
        await localDb().kv.put({ key: "snapshot", value: next });
      });
    }
    await recordLocalAudit(operation.id, type, operation.createdAt, payload);
    setSnapshot(next);
    await refreshPendingCount();
    // Persist browser operations to the account cloud without triggering a
    // transfer to Windows. Device-to-device transfer keeps its own sync mode.
    if (auth && !auth.localUser && auth.token && navigator.onLine) {
      await refreshWebAccountSnapshot(auth);
    }
    if (auth && syncMode !== "manual" && navigator.onLine && (auth.token || auth.deviceToken)) {
      if (syncIsOwner) {
        // File attachments are already committed to IndexedDB. Never hold the
        // Windows form/UI open while a cloud upload is waiting on a weak or
        // unavailable internet connection; synchronization continues in background.
        void uploadPendingOnly(auth, "automatic", true).then(async (sent) => {
          if (!sent) return;
          const transferError = await requestCounterpartTransfer(auth);
          if (transferError) console.warn("[sync-background] counterpart request failed:", transferError);
        }).catch((error) => console.warn("[sync-background] upload failed:", error));
      } else {
        setSyncMessage("");
      }
    } else if (syncMode === "manual") {
      setSyncMessage("");
    } else {
      setSyncMessage("");
    }
  }

  const total = useMemo(() => snapshot.balances.reduce((sum, value) => sum + Number(value || 0), 0), [snapshot.balances]);
  const weekTotal = useMemo(() => snapshot.week.reduce((sum, value) => sum + Number(value || 0), 0), [snapshot.week]);
  const weekMax = Math.max(1, ...snapshot.week);
  const weekday = new Intl.DateTimeFormat("ar-EG", { weekday: "short" });

  if (!auth && localFirstSetupNeeded && showLocalFirstSetup) {
    return (
      <div className="login-screen">
        <form className="login-card auth-card" onSubmit={completeLocalFirstSetup}>
          <div className="login-brand"><div className="login-mark"><SystemLogo /></div><div><strong>السيستم</strong><small>إعداد برنامج Windows</small></div></div>
          <div className="auth-step">أول تشغيل · إنشاء حساب المدير</div>
          <h1>أنشئ حساب المدير المحلي</h1>
          <p className="login-help">هذا الحساب يحمي البرنامج على هذا الكمبيوتر. اختر اسم مستخدم وكلمة مرور قوية؛ لا توجد كلمة مرور افتراضية.</p>
          <label className="field">اسم المدير
            <input className="login-input" value={localFirstUsername} onChange={(event) => setLocalFirstUsername(event.target.value)} autoComplete="username" minLength={3} maxLength={40} required />
          </label>
          <label className="field">كلمة المرور
            <input className="login-input" type="password" value={localFirstPassword} onChange={(event) => setLocalFirstPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>
          <label className="field">تأكيد كلمة المرور
            <input className="login-input" type="password" value={localFirstConfirmPassword} onChange={(event) => setLocalFirstConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>
          {localFirstSetupError && <div className="login-error" role="alert">{localFirstSetupError}</div>}
          <button className="primary login-submit" disabled={loginBusy}>{loginBusy ? "جارٍ إعداد الحساب..." : "إنشاء المدير وفتح البرنامج"}</button>
          <div className="login-foot">الحساب وكلمة المرور محفوظان محليًا على هذا الكمبيوتر فقط.</div>
        </form>
      </div>
    );
  }

  if (!auth && localPasswordSetupUser) {
    return (
      <div className="login-screen">
        <form className="login-card auth-card" onSubmit={completeLocalPasswordSetup}>
          <div className="login-brand"><div className="login-mark"><SystemLogo /></div><div><strong>السيستم</strong><small>تأمين برنامج Windows</small></div></div>
          <div className="auth-step">إعداد أول تشغيل · 02</div>
          <h1>غيّر كلمة مرور المدير</h1>
          <p className="login-help">كلمة المرور الأولية لا تصلح للاستخدام الدائم. اختر كلمة مرور جديدة قبل فتح البرنامج.</p>
          <label className="field">كلمة المرور الجديدة
            <input className="login-input" type="password" value={localNewPassword} onChange={(event) => setLocalNewPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>
          <label className="field">تأكيد كلمة المرور
            <input className="login-input" type="password" value={localConfirmPassword} onChange={(event) => setLocalConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>
          {localSetupError && <div className="login-error" role="alert">{localSetupError}</div>}
          <button className="primary login-submit" disabled={loginBusy}>{loginBusy ? "جارٍ حفظ كلمة المرور..." : "حفظ وتأمين البرنامج"}</button>
          <div className="login-foot">سيظل حساب Windows محليًا على هذا الكمبيوتر، ولن تُرسل كلمة المرور إلى الموقع.</div>
        </form>
      </div>
    );
  }

  if (!startupReady) {
    return (
      <div className="login-screen">
        <div className="login-card" role="status" aria-live="polite">
          <div className="login-brand">
            <div className="login-mark"><SystemLogo /></div>
            <div><strong>السيستم</strong><small>جارٍ تجهيز مساحة العمل</small></div>
          </div>
        </div>
      </div>
    );
  }

  if (!auth) {
    return (
      <div className="system-login-page" dir="rtl">
        <header className="system-login-header"><div className="system-login-header-logo"><SystemLogo /></div></header>
        <main className="system-login-layout">
          <section className="system-login-intro">
            <div className="system-login-hero-logo"><SystemLogo /></div>
            <h1>أهلاً بيك في <span>السيستم</span></h1>
            <p>مبيعاتك ومخزونك وحساباتك في مكان واحد — من الكمبيوتر أو الموبايل.</p>
            <ul><li><i>▤</i> فواتير البيع والشراء والمرتجعات في ثواني</li><li><i>⬡</i> مخزونك كل فروعك لحظة بلحظة</li><li><i>▣</i> الخزينة وحسابات العملاء والموردين والتقارير</li></ul>
            <div className="system-login-divider" /><p className="system-login-new">جديد على السيستم؟</p>
            {isDesktopApp ? (localFirstSetupNeeded ? <button type="button" className="system-trial-link" onClick={() => setShowLocalFirstSetup(true)}><span>🚀</span><span><small>أول استخدام على هذا الكمبيوتر</small><b>جرّب مجانًا 7 أيام</b></span><i>‹</i></button> : null) : <a className="system-trial-link" href="/signup"><span>🚀</span><span><small>ما عندكش حساب؟</small><b>جرّب مجانًا 7 أيام</b></span><i>‹</i></a>}
            <button type="button" className="system-training-link" onClick={() => setShowTrainingGuide(true)} aria-haspopup="dialog">▶　إزاي تبدأ؟</button>
            {showTrainingGuide && (
              <div className="training-guide-overlay" role="presentation" onClick={() => setShowTrainingGuide(false)}>
                <section className="training-guide-modal" role="dialog" aria-modal="true" aria-labelledby="training-guide-title" onClick={event => event.stopPropagation()}>
                  <header className="training-guide-heading">
                    <div className="training-guide-symbol">▶</div>
                    <div><span>دليل البداية</span><h2 id="training-guide-title">الدخول إلى الشروحات</h2></div>
                    <button type="button" className="training-guide-close" onClick={() => setShowTrainingGuide(false)} aria-label="إغلاق">×</button>
                  </header>
                  <p className="training-guide-lead">لمشاهدة الشروحات وتنزيلها على جهازك، اتبع الخطوات التالية:</p>
                  <ol className="training-guide-steps">
                    <li><b>افتح رابط الشروحات</b><span>اضغط على الزر بالأسفل لفتح مجلد الفيديوهات على Google Drive.</span></li>
                    <li><b>افتح قائمة الفيديو</b><span>اضغط على الثلاث نقاط (⋮) بجانب الفيديو، ثم اختر «تنزيل».</span></li>
                    <li><b>نزّل الفيديوهات الثلاثة</b><span>كرر نفس الخطوات مع كل فيديو حتى تكتمل الشروحات على جهازك.</span></li>
                  </ol>
                  <a className="training-guide-drive-button" href="https://drive.google.com/drive/folders/1xi0pdVfh4ZJuTxORB3Q4OcdIi--QXgfP?usp=sharing" target="_blank" rel="noopener noreferrer">↗　الدخول إلى الشروحات</a>
                  <small className="training-guide-note">سيُفتح مجلد الشروحات على Google Drive في نافذة جديدة.</small>
                </section>
              </div>
            )}
          </section>
          <form className="system-login-card" onSubmit={handleLogin}>
            <h2>تسجيل الدخول</h2><p>نظام إدارة الأعمال — النسخة الإلكترونية</p>
            {!isDesktopApp && <p className="system-login-account-hint" style={{margin:0,color:"#64748b",fontSize:12,lineHeight:1.7}}>سجّل الدخول بحساب الموقع من قسم الأدمن أو المستخدم. حسابات Windows المحلية مستقلة وتستخدم اسم المستخدم وكلمة المرور فقط.</p>}
            <div className="system-login-tabs" role="tablist" aria-label="نوع الحساب">
              <button type="button" role="tab" aria-selected={loginSection === "admin"} className={"erp-action " + (loginSection === "admin" ? "primary" : "secondary")} onClick={() => { setLoginSection("admin"); setLoginError(""); }}>الأدمن</button>
              <button type="button" role="tab" aria-selected={loginSection === "user"} className={"erp-action " + (loginSection === "user" ? "primary" : "secondary")} onClick={() => { setLoginSection("user"); setLoginError(""); }}>مستخدم</button>
            </div>
            {isDesktopApp && loginMode==="local"
              ? <><label className="field">{loginSection === "admin" ? "اسم مستخدم الأدمن المحلي" : "اسم المستخدم أو البريد الإلكتروني المحلي"}<input className="login-input" type="text" value={loginUsername} onChange={e=>setLoginUsername(e.target.value)} autoComplete="username" required /></label></>
              : <><label className="field">{loginSection === "admin" ? "اسم مستخدم الأدمن" : "اسم المستخدم أو البريد الإلكتروني"}<input className="login-input" type="text" value={loginUsername} onChange={e=>setLoginUsername(e.target.value)} autoComplete="username" required /></label>

              </>}
            <label className="field">كلمة المرور<input className="login-input" type="password" value={loginPassword} onChange={e=>setLoginPassword(e.target.value)} autoComplete="current-password" required /></label>
            {loginNotice&&<div className="login-success auth-notice" role="status">{loginNotice}</div>}{loginError&&<div className="login-error" role="alert">{loginError}</div>}
            {loginMode==="online"&&loginError.includes("تأكيد بريدك")&&<a className="auth-button-link" href="/verify-email">إعادة إرسال رابط تأكيد الحساب</a>}
            {!isDesktopApp && loginMode==="online"&&<a className="system-forgot-link" href="/forgot-password">نسيت كلمة المرور؟</a>}
            <button className="system-login-submit" disabled={loginBusy || (isDesktopApp && loginMode==="local" && !localUsers.length)}>{loginBusy?"جارٍ تسجيل الدخول...":"تسجيل الدخول　←"}</button>
            {false&&loginMode==="local"&&!isDesktopApp&&<div className="auth-links"><a href="/" target="_blank" rel="noreferrer">لدي حساب موقع — تسجيل الدخول</a><a href="/signup" target="_blank" rel="noreferrer">إنشاء حساب الموقع من المتصفح</a><small>حساب Windows المحلي منفصل. استخدم حساب الموقع لربط الجهاز ومزامنة البيانات.</small></div>}
            <div className="system-login-policies"><a href="/privacy">سياسة الخصوصية</a><a href="/refund">سياسة الإلغاء والاسترداد</a></div>
            <div className="login-foot">{isDesktopApp?"الدخول محلي؛ والمزامنة متاحة عند الاتصال بالإنترنت":isOnline?"متصل بالإنترنت":"غير متصل — يلزم الاتصال بالإنترنت لتسجيل الدخول إلى الموقع"}</div>
            {whatsappNumber&&<a href={"https://wa.me/"+whatsappNumber.replace(/\D/g,"")} target="_blank" rel="noreferrer" className="system-login-support">تواصل معنا عبر واتساب</a>}
          </form>
        </main>
      </div>
    );
  }

  if (licenseStatus !== "trial" && licenseStatus !== "active") {
    return (
      <LicenseGate
        status={licenseStatus}
        platform={licensePlatform}
        deviceId={licenseDeviceId}
        username={auth.user.username}
        auth={auth}
        whatsapp={whatsappNumber}
        message={licenseMessage}
        onRetry={() => refreshLicense(auth)}
      />
    );
  }

  const initialDomainMissing = !String(auth.user.businessDomainKey || "").trim();
  if (initialDomainMissing || showDomainChooser) {
    const enabledSystems = platformCatalog.systems.filter(item => item.enabled);
    const enabledCustomDomains = platformCatalog.customDomains.filter(item => item.enabled);
    const selectedDomainSystem = platformCatalog.systems.find(item => item.key === selectedDomainKey);
    const selectedManagedCustomDomain = enabledCustomDomains.find(item =>
      item.name.trim().toLocaleLowerCase() === customDomainName.trim().toLocaleLowerCase() ||
      (item.aliases || []).some(alias => alias.trim().toLocaleLowerCase() === customDomainName.trim().toLocaleLowerCase())
    );
    const businessNameFieldLabel = selectedDomainSystem?.businessNameLabel || selectedManagedCustomDomain?.businessNameLabel || "اسم النشاط";
    const businessSpecializationFieldLabel = selectedDomainSystem?.businessSpecializationLabel || selectedManagedCustomDomain?.businessSpecializationLabel || "التخصص";
    const selectedCustomDomainIsManaged = enabledCustomDomains.some(item =>
      item.name.trim().toLocaleLowerCase() === customDomainName.trim().toLocaleLowerCase() ||
      (item.aliases || []).some(alias => alias.trim().toLocaleLowerCase() === customDomainName.trim().toLocaleLowerCase())
    );
    return (
      <div className="login-screen">
        <form className="login-card auth-card" onSubmit={saveBusinessDomain} style={{maxWidth:980,width:"min(94vw,980px)"}}>
          <div className="login-brand"><div className="login-mark"><SystemLogo /></div><div><strong>السيستم</strong><small>اختيار مجال النشاط</small></div></div>
          <div className="auth-step">{initialDomainMissing ? "إعداد أول دخول" : "تغيير مجال النشاط"}</div>
          <h1>{initialDomainMissing ? "تعمل في أي مجال؟" : "اختر المجال الجديد"}</h1>
          <p className="login-help">اختيارك يحدد الأنظمة والصفحات التي ستظهر في حسابك. يمكنك تغيير المجال لاحقًا، وتظل صلاحيات الدور الوظيفي مطبقة أيضًا.</p>
          <div className="domain-choice-grid">
            {enabledSystems.map(system=>(
              <button type="button" key={system.key} disabled={system.maintenanceMode===true} className={"domain-choice"+(selectedDomainKey===system.key?" selected":"")} aria-pressed={selectedDomainKey===system.key} onClick={()=>{setSelectedDomainKey(system.key);if(auth.user.businessDomainKey!==system.key){setBusinessStoreName("");setBusinessSpecialization("");}else{setBusinessStoreName(auth.user.businessStoreName||"");setBusinessSpecialization(auth.user.businessSpecialization||"");}}}>
                <span className="domain-choice-icon" aria-hidden="true"><BusinessDomainIcon domainKey={system.key} name={system.name} /></span>
                <span className="domain-choice-copy"><strong>{system.name}</strong><small>{system.maintenanceMode===true?(system.maintenanceMessage?.trim()||"غير متاح حاليًا"):"إدارة متكاملة لنشاطك"}</small></span>
                <span className="domain-choice-check">{system.maintenanceMode===true?"⏸":selectedDomainKey===system.key?"✓":""}</span>
              </button>
            ))}
            {enabledCustomDomains.map(domain=>{
              const selected = selectedDomainKey==="custom" && (
                customDomainName.trim().toLocaleLowerCase()===domain.name.trim().toLocaleLowerCase() ||
                (domain.aliases || []).some(alias => alias.trim().toLocaleLowerCase()===customDomainName.trim().toLocaleLowerCase())
              );
              return (
                <button type="button" key={domain.id} className={"domain-choice"+(selected?" selected":"")} aria-pressed={selected} onClick={()=>{setSelectedDomainKey("custom");setCustomDomainName(domain.name);if(auth.user.businessDomainKey!=="custom"||auth.user.businessDomainName!==domain.name){setBusinessStoreName("");setBusinessSpecialization("");}else{setBusinessStoreName(auth.user.businessStoreName||"");setBusinessSpecialization(auth.user.businessSpecialization||"");}}}>
                  <span className="domain-choice-icon" aria-hidden="true"><BusinessDomainIcon domainKey="custom" name={domain.name} /></span>
                  <span className="domain-choice-copy"><strong>{domain.name}</strong></span>
                  <span className="domain-choice-check">{selected?"✓":""}</span>
                </button>
              );
            })}
            <button type="button" className={"domain-choice domain-choice-custom"+(selectedDomainKey==="custom"&&!selectedCustomDomainIsManaged?" selected":"")} aria-pressed={selectedDomainKey==="custom"&&!selectedCustomDomainIsManaged} onClick={()=>{setSelectedDomainKey("custom");if(selectedCustomDomainIsManaged)setCustomDomainName("");if(auth.user.businessDomainKey!=="custom"){setBusinessStoreName("");setBusinessSpecialization("");}}}>
              <span className="domain-choice-icon" aria-hidden="true"><BusinessDomainIcon domainKey="custom" name="مجال باسم مخصص" /></span>
              <span className="domain-choice-copy"><strong>مجال باسم مخصص</strong><small>اكتب اسمًا غير موجود بالقائمة</small></span>
              <span className="domain-choice-check">{selectedDomainKey==="custom"&&!selectedCustomDomainIsManaged?"✓":""}</span>
            </button>
          </div>
          {selectedDomainKey==="custom"&&!selectedCustomDomainIsManaged&&<label className="field">اسم المجال<input className="login-input" value={customDomainName} onChange={e=>setCustomDomainName(e.target.value)} placeholder="اكتب اسم المجال" maxLength={100} required/></label>}
          {selectedDomainKey==="custom"&&selectedCustomDomainIsManaged&&<div className="domain-assignment-note">هذا المجال مُعدّ بواسطة المالك، وستظهر لك الصفحات التي خصصها لك فقط.</div>}
          {selectedDomainKey&&<div className="domain-business-identity-fields" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:12,marginTop:14}}>
            <label className="field">{businessNameFieldLabel}<input className="login-input" value={businessStoreName} onChange={e=>setBusinessStoreName(e.target.value)} placeholder={"اكتب "+businessNameFieldLabel} maxLength={120} required/></label>
            <label className="field">{businessSpecializationFieldLabel}<input className="login-input" value={businessSpecialization} onChange={e=>setBusinessSpecialization(e.target.value)} placeholder={"اكتب "+businessSpecializationFieldLabel} maxLength={120} required/></label>
          </div>}
          {selectedDomainKey==="custom"&&!selectedCustomDomainIsManaged&&customDomainName.trim()&&<div className="login-foot">هذا الاسم غير مضاف من المالك بعد؛ يمكنك المتابعة، لكن لن تظهر صفحات متخصصة حتى يضيفه المالك ويربط الصفحات به.</div>}
          {domainError&&<div className="login-error" role="alert">{domainError}</div>}
          <button className="primary login-submit" disabled={domainBusy||!selectedDomainKey||(selectedDomainKey==="custom"&&!customDomainName.trim())||!businessStoreName.trim()||!businessSpecialization.trim()}>{domainBusy?"جارٍ حفظ المجال...":"حفظ وفتح البرنامج"}</button>
          {!initialDomainMissing&&<button type="button" className="auth-button-link" onClick={()=>setShowDomainChooser(false)}>إلغاء والعودة</button>}
        </form>
      </div>
    );
  }

  const pageIsHome = activePage === "الرئيسية";
  const activeSystemMaintenance = platformCatalog.systems.find(system => system.key === auth?.user.businessDomainKey && system.enabled && system.maintenanceMode === true);
  const labelForType = (type: string) => type === "sale" ? "بيع" : type === "purchase" ? "شراء" : type === "expense" ? "مصروف" : type;
  const activeRoleName = String(auth?.user.role || "").toLowerCase();
  const isPrivilegedPageUser = Boolean(auth && (
    (!auth.localUser && ["owner", "admin"].includes(activeRoleName)) ||
    (auth.localUser && auth.remoteStaff && ["owner", "admin"].includes(activeRoleName)) ||
    (auth.localUser && !auth.remoteStaff && auth.deviceOwner && activeRoleName === "admin")
  ));
  const pageRoleAccess = auth && !isPrivilegedPageUser &&
    (!auth.localUser || auth.remoteStaff || !auth.deviceOwner)
    ? { privileged:false, roleName:auth.user.role }
    : null;
  const pagePermission: Record<string, string> = {
    "إضافة فاتورة":"المبيعات","عروض الأسعار":"المبيعات","المبيعات":"المبيعات","مرتجع مبيعات":"المبيعات",
    "إضافة طلب شراء":"المشتريات","المشتريات":"المشتريات","مرتجع مشتريات":"المشتريات",
    "السداد":"الخزينة والبنوك","مدفوعات الموردين":"المشتريات","إضافة عملية دفع عميل":"العملاء","نقاط البيع":"نقاط البيع","الورديات":"نقاط البيع",
    "المخزون":"المخزون","المنتجات":"المخزون","تحويلات بين الفروع":"المخزون","مخزون أول المدة":"المخزون","الجرد":"المخزون","تسوية سريعة":"المخزون","التوالف والهالك":"المخزون","ملصقات الباركود":"المخزون",
    "الخزينة والمالية":"الخزينة والبنوك","المالية والمحاسبة":"المحاسبة","الحسابات":"المحاسبة","الحسابات الختامية":"المحاسبة",
    "الخزينة":"الخزينة والبنوك","الشركاء":"الشركاء","البنوك":"الخزينة والبنوك","تقارير البنوك":"الخزينة والبنوك","المطابقة البنكية":"الخزينة والبنوك","الشيكات":"الخزينة والبنوك","المحافظ":"الخزينة والبنوك","التحويلات المالية":"الخزينة والبنوك","الرصيد الافتتاحي":"الخزينة والبنوك",
    "المصروفات والإيرادات":"المصروفات والإيرادات","كشف حساب تفصيلي":"العملاء","العملاء":"العملاء","الموردون":"المشتريات","العملاء والموردون":"العملاء","إضافة عميل":"العملاء","إضافة مورد":"المشتريات",
    "الحجوزات":"إدارة الحجوزات","مواعيد الحجوزات":"إدارة الحجوزات","عملاء الحجوزات":"عملاء الحجوزات","مقدمو الخدمة":"موارد الحجوزات","خدمات الحجوزات":"خدمات الحجوزات","باقات الحجوزات":"باقات الحجوزات","اشتراكات الحجوزات":"اشتراكات الحجوزات","مدفوعات الحجوزات":"إدارة الحجوزات","تقارير الحجوزات":"إدارة الحجوزات","إعدادات الحجز":"إعدادات الحجوزات",
    "مركز التقارير":"التقارير","تقارير المبيعات":"التقارير","تقارير المخزون":"التقارير","تقارير الحسابات":"التقارير","مركز الاستعلامات":"التقارير","التقارير المالية والموارد البشرية":"التقارير",
    "نظام إدارة الموارد البشرية (HRMS)":"الموارد البشرية",
    "لوحة HRMS":"الموارد البشرية","الموظفون":"الموارد البشرية","الحضور والانصراف":"الموارد البشرية","الإجازات":"الموارد البشرية",
    "المرتبات":"المرتبات","مسيرات الرواتب":"المرتبات","السلف والقروض":"الموارد البشرية","ورديات الموظفين":"الموارد البشرية",
    "الجزاءات والمكافآت":"الموارد البشرية","العقود":"الموارد البشرية","التوظيف":"الموارد البشرية","التقييمات":"الموارد البشرية","تقارير الموارد البشرية":"الموارد البشرية",
    "المستخدمين":"المستخدمون","المزامنة":"الإعدادات","المستخدمين المحليين":"المستخدمون","ربط الجهاز والمزامنة":"الإعدادات","مركز المزامنة":"الإعدادات","استيراد وتصدير البيانات":"الاستيراد","استيراد البيانات":"الاستيراد","الفروع":"الفروع","البائعين":"البائعون","العمولات":"البائعون","الإعدادات":"الإعدادات",
    "إدارة النظام":"الإعدادات","النسخ الاحتياطي":"النسخ الاحتياطي","ملاحظاتي":"ملاحظاتي","مركز التنبيهات":"التقارير","سجل العمليات":"المستخدمون","إدارة العملاء والصفقات":"إدارة العملاء والصفقات","المشاريع والمهام":"المشاريع والمهام","الموافقات":"الموافقات","إدارة نشاط الملابس":"المبيعات",
    "نظام الكاشير":"نقاط البيع","الكاشير":"نقاط البيع","نظام إدارة المطاعم":"الأنظمة المتخصصة","نظام إدارة الملابس":"الأنظمة المتخصصة","نظام إدارة العيادات":"الأنظمة المتخصصة","نظام إدارة المدرسين":"الأنظمة المتخصصة","نظام إدارة السوبر ماركت":"الأنظمة المتخصصة","نظام إدارة المزارع":"الأنظمة المتخصصة","نظام إدارة المصانع":"الأنظمة المتخصصة","نظام إدارة الصيدليات":"الأنظمة المتخصصة","نظام إدارة الجيمات":"الأنظمة المتخصصة","نظام إدارة العقارات":"الأنظمة المتخصصة","نظام إدارة محلات الكمبيوتر":"الأنظمة المتخصصة","نظام إدارة مكاتب المحاماة":"الأنظمة المتخصصة","نظام إدارة قطع الغيار":"الأنظمة المتخصصة","نظام إدارة صالونات الحلاقة":"الأنظمة المتخصصة","نظام إدارة حجز الطيران":"الأنظمة المتخصصة","نظام إدارة مدارس تعليم القيادة":"الأنظمة المتخصصة","نظام إدارة الملاعب":"الأنظمة المتخصصة","نظام إدارة الفواكه والخضروات":"الأنظمة المتخصصة","نظام إدارة الخزينة والتصوير":"الأنظمة المتخصصة"
  };
  const activeBusinessDomainName = auth.user.businessDomainKey === "custom"
    ? platformCatalog.customDomains.find(item => item.enabled && (
        item.name.trim().toLocaleLowerCase() === String(auth.user.businessDomainName || "").trim().toLocaleLowerCase() ||
        (item.aliases || []).some(alias => alias.trim().toLocaleLowerCase() === String(auth.user.businessDomainName || "").trim().toLocaleLowerCase())
      ))?.name || auth.user.businessDomainName
    : platformCatalog.systems.find(item => item.enabled && item.key === auth.user.businessDomainKey)?.name || auth.user.businessDomainName;
  const activeDomainConfiguration = auth.user.businessDomainKey === "custom"
    ? platformCatalog.customDomains.find(item => item.enabled && (item.name.trim().toLocaleLowerCase() === String(auth.user.businessDomainName || "").trim().toLocaleLowerCase() || (item.aliases || []).some(alias => alias.trim().toLocaleLowerCase() === String(auth.user.businessDomainName || "").trim().toLocaleLowerCase())))
    : platformCatalog.systems.find(item => item.enabled && item.key === auth.user.businessDomainKey);
  const activeDomainPageLabels = activeDomainConfiguration?.pageLabels || {};
  const activeDomainTerminology = getBusinessTerminologyOverrides(auth.user.businessDomainKey || "other-business");
  const activeBusinessDomainKey = auth.user.businessDomainKey || "other-business";
  const pageLabelForActiveDomain = (pageId: string, defaultLabel: string, pageTarget = defaultLabel) =>
    pageTarget === "الموردون"
      ? getBusinessNavigationLabel(activeBusinessDomainKey, pageTarget, defaultLabel)
      : activeDomainPageLabels[pageId]?.trim() || getBusinessNavigationLabel(activeBusinessDomainKey, pageTarget, defaultLabel);
  const rawDomainPageIds = pagesForDomain(platformCatalog, auth.user.businessDomainKey || "", auth.user.businessDomainName || "");
  const pageAliases: Record<string, string[]> = {
    "المزامنة": ["مركز المزامنة", "ربط الجهاز والمزامنة"],
    "استيراد وتصدير البيانات": ["استيراد البيانات"],
    "المستخدمين": ["المستخدمين المحليين"],
    "المبيعات": ["إضافة فاتورة", "إضافة فاتورة بيع"],
    "المشتريات": ["إضافة فاتورة شراء"],
    "العملاء": ["إضافة عميل", "العملاء والموردون"],
    "الموردون": ["إضافة مورد", "العملاء والموردون", "الموردين", "المشتريات"],
    "إضافة مورد": ["الموردون", "الموردين", "المشتريات"],
    "حجوزات الحصص والطلاب": ["الحجوزات", "مواعيد الحجوزات", "عملاء الحجوزات", "حجوزات الطلاب", "طلاب الحجوزات"],
    "مواعيد الحجوزات": ["الحجوزات"],
    "عملاء الحجوزات": ["الحجوزات"],
    "حجوزات الطلاب": ["الحجوزات"],
    "طلاب الحجوزات": ["الحجوزات"],
    "مقدمو الخدمة": ["الحجوزات"],
    "خدمات الحجوزات": ["الحجوزات"],
    "المواد والحصص": ["الحجوزات"],
    "باقات الحجوزات": ["الحجوزات"],
    "اشتراكات الحجوزات": ["الحجوزات"],
    "مدفوعات الحجوزات": ["الحجوزات"],
    "تقارير الحجوزات": ["الحجوزات"],
    "إعدادات الحجز": ["الحجوزات"],
    "نقاط البيع": ["نظام الكاشير", "الكاشير"],
    "نظام الكاشير": ["نقاط البيع", "الكاشير"],
    "الكاشير": ["نقاط البيع", "نظام الكاشير"],
    "نظام إدارة الموارد البشرية (HRMS)": HRMS_NAVIGATION_PAGES,
    "الخزينة والمالية": ["المالية والمحاسبة", "الخزينة", "البنوك", "المحافظ", "المصروفات والإيرادات", "السداد", "إضافة عملية دفع عميل", "الحسابات", "تقارير الحسابات", "كشف حساب تفصيلي", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "التحويلات المالية", "الشركاء", "الورديات"]
  };
  const domainPageIds = new Set([
    ...rawDomainPageIds,
    ...Object.entries(pageAliases).flatMap(([page, aliases]) =>
      aliases.some(alias => rawDomainPageIds.has("page:" + alias)) ? ["page:" + page] : []
    ),
    "page:الموردون",
    "page:نقاط البيع"
  ]);
  const hiddenDuplicateEntryPages = new Set(["إضافة فاتورة", "إضافة فاتورة بيع", "إضافة فاتورة شراء", "إضافة مورد"]);
  const isBuiltInBookingDomain = BOOKING_ENABLED_SYSTEM_KEYS.some((key) => key === activeBusinessDomainKey);
  const hiddenDuplicateBookingPages = isBuiltInBookingDomain ? new Set(["مواعيد الحجوزات", "عملاء الحجوزات", "حجوزات الطلاب", "طلاب الحجوزات"]) : new Set<string>();
  const domainPages = platformCatalog.pages.filter(page => page.enabled && !hiddenDuplicateEntryPages.has(page.targetPage) && !hiddenDuplicateBookingPages.has(page.targetPage) && (page.targetPage === "ملاحظاتي" || isPrivilegedPageUser || domainPageIds.has(page.id)));
  const activePageNavigationEntry = domainPages.find(entry => entry.targetPage === activePage);
  const activePageLabel = activePageNavigationEntry
    ? pageLabelForActiveDomain(activePageNavigationEntry.id, activePageNavigationEntry.label, activePageNavigationEntry.targetPage)
    : activePage;
  const roleDefinition = pageRoleAccess ? snapshot.systemSettings.roles.find(role => role.name === pageRoleAccess.roleName) : undefined;
  const isEmbeddedBookingPage = (page: string) => isBuiltInBookingDomain && ["اشتراكات الحجوزات", "مدفوعات الحجوزات"].includes(page);
  const roleAllowsPage = (page: string) => {
    if (isEmbeddedBookingPage(page)) return false;
    if (isPrivilegedPageUser) return true;
    if (page === "سجل العمليات" && !isPrivilegedPageUser) return false;
    const hrmsTab = HRMS_NAVIGATION_PAGE_TABS[page];
    if (hrmsTab) {
      const userPages = auth.user.pages;
      const explicitUserPage = userPages?.[page];
      if (typeof explicitUserPage === "boolean") return explicitUserPage;
      const legacyUserHrms = userPages?.["نظام إدارة الموارد البشرية (HRMS)"];
      if (legacyUserHrms === false) return false;
      if (userPages && legacyUserHrms === undefined) return false;
      const rolePages = roleDefinition?.pages;
      const explicitRolePage = rolePages?.[page];
      if (typeof explicitRolePage === "boolean") return explicitRolePage;
      const legacyRoleHrms = rolePages?.["نظام إدارة الموارد البشرية (HRMS)"];
      if (legacyRoleHrms === false) return false;
      if (rolePages && legacyRoleHrms === undefined &&
          HRMS_NAVIGATION_PAGES.some(target => typeof rolePages[target] === "boolean")) return false;
      const canViewHRMS = isPrivilegedPageUser || legacyUserHrms === true || legacyRoleHrms === true ||
        !pageRoleAccess || hasModulePermission(snapshot, pageRoleAccess, "الموارد البشرية", "view");
      const canViewPayroll = isPrivilegedPageUser || !pageRoleAccess ||
        hasModulePermission(snapshot, pageRoleAccess, "المرتبات", "view");
      const roleName = String(auth.user.role || "").trim().toLowerCase();
      return getAllowedHRMSTabs(Object.values(HRMS_NAVIGATION_PAGE_TABS), {
        canViewHRMS,
        canViewPayroll,
        employeeSelfService: roleName === "موظف" || roleName === "employee"
      }).includes(hrmsTab);
    }
    const financeNavigationPage = MENU["الخزينة والمالية"].includes(page);
    if (financeNavigationPage) {
      const explicitUserPage = auth.user.pages?.[page];
      if (typeof explicitUserPage === "boolean") return explicitUserPage;
      const legacyUserFinance = auth.user.pages?.["الخزينة والمالية"];
      if (typeof legacyUserFinance === "boolean") return legacyUserFinance;
      const explicitRolePage = roleDefinition?.pages?.[page];
      if (typeof explicitRolePage === "boolean") return explicitRolePage;
      const legacyRoleFinance = roleDefinition?.pages?.["الخزينة والمالية"];
      if (typeof legacyRoleFinance === "boolean") return legacyRoleFinance;
    }
    if (page === "الخزينة والمالية") {
      if (auth.user.pages) {
        if (typeof auth.user.pages[page] === "boolean") return auth.user.pages[page] === true;
        return (pageAliases[page] || []).some(alias => auth.user.pages?.[alias] === true);
      }
      if (!pageRoleAccess) return true;
      const hubPermission = roleDefinition?.pages?.[page];
      if (typeof hubPermission === "boolean") return hubPermission;
      const legacyFinancePermissions = (pageAliases[page] || []).map(alias => roleDefinition?.pages?.[alias]).filter((value): value is boolean => typeof value === "boolean");
      if (legacyFinancePermissions.length) return legacyFinancePermissions.some(Boolean);
      return ["الخزينة والبنوك", "المحاسبة", "المصروفات والإيرادات", "الشركاء", "العملاء"].some(module => hasModulePermission(snapshot, pageRoleAccess, module, "view"));
    }
    if (auth.user.pages) {
      const explicitUserPage = auth.user.pages[page];
      if (BOOKING_NAVIGATION_PAGES.has(page) && typeof explicitUserPage === "boolean") return explicitUserPage;
      return explicitUserPage === true || (pageAliases[page] || []).some(alias => auth.user.pages?.[alias] === true);
    }
    if (!pageRoleAccess) return true;
    if (page === "ملاحظاتي") return true;
    const explicit = roleDefinition?.pages?.[page];
    if (typeof explicit === "boolean") return explicit;
    const legacyExplicit = (pageAliases[page] || []).map(alias => roleDefinition?.pages?.[alias]).find(value => typeof value === "boolean");
    if (typeof legacyExplicit === "boolean") return legacyExplicit;
    const permissionModuleName = pagePermission[page];
    return Boolean(permissionModuleName && hasModulePermission(snapshot, pageRoleAccess, permissionModuleName, "view"));
  };
  const domainAllowsPage = (page: string) => !isEmbeddedBookingPage(page) && (page === "ملاحظاتي" || isPrivilegedPageUser || domainPageIds.has("page:" + page) || (pageAliases[page] || []).some(alias => domainPageIds.has("page:" + alias)) || domainPages.some(entry => entry.targetPage === page));
  const canViewActivePage = activePage === "الرئيسية" || (domainAllowsPage(activePage) && roleAllowsPage(activePage));
  const groupNames = [...new Set([...platformCatalog.groupOrder, ...Object.keys(MENU), ...domainPages.map(page => page.group), ...(domainPages.some(page => page.targetPage === "الحجوزات") ? ["الحجوزات"] : [])])].filter(group => group !== "الأنظمة المتخصصة");
  const navGroups = groupNames.map(group => ({
    group,
    items: domainPages.filter(page =>
      !isEmbeddedBookingPage(page.targetPage) &&
      (page.group === group || (group === "الحجوزات" && page.targetPage === "الحجوزات")) &&
      (group !== "الأنظمة المتخصصة" || domainPageIds.has(page.id)) &&
      (group !== "الحجوزات" || domainPageIds.has(page.id)) &&
      (MENU[group]?.includes(page.targetPage) || (group === "الحجوزات" && page.targetPage === "الحجوزات") || page.id.startsWith("custom-page:")) &&
      pageLabelForActiveDomain(page.id, page.label, page.targetPage).toLocaleLowerCase().includes(navSearch.trim().toLocaleLowerCase()) &&
      (page.targetPage.startsWith("external:") || roleAllowsPage(page.targetPage))
    ).map(page => ({ ...page, label: pageLabelForActiveDomain(page.id, page.label, page.targetPage), icon: page.icon || pageIcon(page.label, page.group) }))
      .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0))
  })).filter(entry => entry.items.length > 0);
  const isWindowsDeviceOwner = Boolean(auth.localUser && !auth.remoteStaff && auth.deviceOwner && activeRoleName === "admin" && (window as Window & { rrrDesktop?: unknown }).rrrDesktop);
  if (isWindowsDeviceOwner) {
    const systemGroup = navGroups.find(group => group.group === "إدارة النظام");
    if (systemGroup && !systemGroup.items.some(item => item.targetPage === "قراءة الميزان")) {
      systemGroup.items.push({ id: "windows-scale-diagnostics", targetPage: "قراءة الميزان", label: "قراءة الميزان", group: "إدارة النظام", enabled: true, sortOrder: 999, icon: "⚖️" } as typeof systemGroup.items[number]);
    }
  }
  const allowedBusinessSystemKeys = platformCatalog.systems
    .filter(system => system.enabled && system.pageIds.includes("page:" + system.targetPage) &&
      domainPageIds.has("page:" + system.targetPage) && roleAllowsPage(system.targetPage))
    .map(system => DEFAULT_PLATFORM_CATALOG.systems.find(builtin => builtin.targetPage === system.targetPage)?.key || system.key);

  return (
    <>
      <div className="mobile-head">
        <button className="mobile-menu-toggle" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="فتح القائمة">
          {mobileNavOpen ? "✕" : "☰"}
        </button>
        <div className="mobile-brand-mark"><SystemLogo /></div>
        <strong>السيستم</strong>
        <span className={"mobile-online-dot " + (isOnline ? "is-online" : "is-offline")} />
      </div>

      <div className="app-shell" style={{
          "--rrr-theme-bg": platformCatalog.appearance?.background || "#f4f5f8",
          "--rrr-theme-surface": platformCatalog.appearance?.surface || "#ffffff",
          "--rrr-theme-side": platformCatalog.appearance?.sidebar || "#49338f",
          "--rrr-theme-primary": platformCatalog.appearance?.primary || "#593ba6",
          "--rrr-theme-accent": platformCatalog.appearance?.accent || "#7654c5",
          "--rrr-theme-text": platformCatalog.appearance?.text || "#29283d",
          "--rrr-theme-button": platformCatalog.appearance?.button || "#593ba6",
          "--rrr-theme-success": platformCatalog.appearance?.successMessage || "#24784d"
        } as CSSProperties}>
        <aside className={"sidebar" + (mobileNavOpen ? " open" : "")}>
          <div className="brand">
            <div className="brand-logo"><SystemLogo /></div>
            <div className="brand-copy">
              <strong>السيستم</strong>
              <small>نظام إدارة الأعمال</small>
            </div>
            <span className="brand-version">PRO</span>
          </div>

          <div className="side-search">
            <span>⌕</span>
            <input value={navSearch} onChange={(event) => setNavSearch(event.target.value)} placeholder="ابحث عن شاشة..." aria-label="البحث في القائمة" />
            <kbd>Ctrl K</kbd>
          </div>

          <nav className="nav">
            <button
              className={"nav-home" + (pageIsHome ? " active" : "")}
              onClick={() => { setActivePage("الرئيسية"); setExpandedMenu(""); setMobileNavOpen(false); }}
            >
              <span className="nav-icon">⌂</span><span>الرئيسية</span><i />
            </button>

            {navGroups.map(({ group, items }) => (
              <details
                className="nav-group"
                key={group}
                open={expandedMenu === group || Boolean(navSearch.trim())}
                onToggle={(event) => {
                  if ((event.currentTarget as HTMLDetailsElement).open && !navSearch.trim()) setExpandedMenu(group);
                }}
              >
                <summary>
                  <span className="group-icon">{platformCatalog.groupIcons?.[group] || (group === "المبيعات" ? "🛒" : group === "المشتريات" ? "📦" : group === "المخزون والمنتجات" ? "📦" : group === "الخزينة والمالية" ? "💰" : group === "التقارير" ? "📊" : group === "الأنظمة المتخصصة" ? "🧩" : group === "إدارة النظام" ? "⚙️" : "👤")}</span>
                  <span className="group-copy">
                    <b>{group}</b>
                    <small>
                      {group === "المبيعات" ? "الفواتير والمرتجعات وعروض الأسعار والعملاء والمدفوعات" : group === "المشتريات" ? "فواتير الشراء والمرتجعات وطلبات الشراء والموردون والمدفوعات" :
                       group === "المخزون والمنتجات" ? "إدارة المنتجات والتحويلات" :
                       group === "الخزينة والمالية" ? "الخزائن والبنوك والمحافظ والحسابات والتحصيل" :
                       group === "الموارد البشرية" ? "الموظفون والحضور والإجازات والرواتب وشؤون العاملين" :
                       group === "التقارير" ? "المراكز والملخصات التحليلية" : group === "الأنظمة المتخصصة" ? "إدارة أنشطة ومجالات العمل المختلفة" : "المستخدمون والفروع"}
                    </small>
                  </span>
                  <span className="chevron">⌄</span>
                </summary>
                <div className="nav-children">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      className={"nav-item" + (activePage === item.targetPage ? " active" : "")}
                      onClick={() => { if (item.targetPage.startsWith("external:")) window.open(item.targetPage.slice("external:".length), "_blank", "noopener,noreferrer"); else setActivePage(item.targetPage); setMobileNavOpen(false); }}
                    >
                      <span className="nav-item-icon" aria-hidden="true">{item.icon || pageIcon(item.label, group)}</span>
                      <span className="nav-item-label">{item.label}</span>
                    </button>
                  ))}
                  {items.length === 0 && navSearch.trim() && <span className="nav-empty">لا توجد نتائج</span>}
                </div>
              </details>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="user-card">
              <div className="user-avatar">{(auth.user.username || "س").slice(0, 1).toUpperCase()}</div>
              <div className="user-meta"><b>{auth.user.username}</b><small>{activeBusinessDomainName || "مجال غير محدد"}</small></div>
              <span className="user-help">؟</span>
            </div>
            <button className="logout-button" onClick={() => void openDomainChooser()}>تغيير المجال: {activeBusinessDomainName || "غير محدد"}</button>
            <button className="logout-button" onClick={logout}><span>⇥</span> تسجيل الخروج</button>
            <div className="sidebar-copyright">السيستم · إدارة متكاملة للأعمال</div>
          </div>
        </aside>

        <div className="main-area">
          <header className="topbar">
            <div className="topbar-right">
              <div className="branch-meta">
                <b>الفرع الحالي</b>
                <select aria-label="تحديد الفرع" value={selectedBranch?.id || ""} disabled={resolvedBranchOptions.length <= 1} onChange={(event) => setSelectedBranchId(event.target.value)}>
                  {resolvedBranchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
                </select>
              </div>
              <div className="branch-avatar"><SystemLogo /></div>
              <button className="top-menu-button" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="القائمة">☰</button>
            </div>
            <div className="topbar-left">
              {licenseStatus === "trial" && licenseTrialEndsAt && <span className="pending-chip">تجربة حتى {new Date(licenseTrialEndsAt).toLocaleDateString("ar-EG")}</span>}
              {pendingCount > 0 && <span className="pending-chip">{pendingCount} معلقة</span>}
              <button type="button" className="sync-button" title="مزامنة البيانات" aria-label="مزامنة البيانات" onClick={() => syncMode === "manual" ? void manualSync() : setActivePage("مركز المزامنة")} disabled={manualSyncBusy}>↻</button>
              <div className="topbar-quick-actions" aria-label="اختصارات سريعة">
                {domainAllowsPage("ملاحظاتي") && roleAllowsPage("ملاحظاتي") && (
                  <button type="button" className="topbar-utility-button notes" onClick={() => setActivePage("ملاحظاتي")} title="فتح ملاحظاتي">✎ <span>ملاحظاتي</span></button>
                )}
                <details className="topbar-contact-menu">
                  <summary className="topbar-utility-button contact">☏ <span>تواصل معنا</span></summary>
                  <div className="topbar-contact-options">
                    {whatsappNumber && <a href={"https://wa.me/" + whatsappNumber.replace(/\D/g, "")} target="_blank" rel="noopener noreferrer">واتساب</a>}
                    {facebookUrl && <a href={facebookUrl} target="_blank" rel="noopener noreferrer">فيسبوك</a>}
                    {!whatsappNumber && !facebookUrl && <span>بيانات التواصل غير متاحة حاليًا.</span>}
                  </div>
                </details>
                <a className="topbar-utility-button download" href="https://github.com/ffgg35646-ops/Rrr/releases/latest/download/RRR-Windows-Portable.exe" target="_blank" rel="noopener noreferrer" title="تحميل نسخة Windows">↓ <span>تحميل البرنامج</span></a>
              </div>
            </div>
          </header>

          <main className="main">
            {snapshotSizeNotice && (
              <div className="sync-notice warning" role="alert">
                <span className="sync-notice-dot" />
                <span>{snapshotSizeNotice}</span>
                <button type="button" onClick={() => setSnapshotSizeNotice("")} aria-label="إغلاق التحذير">×</button>
              </div>
            )}
            {((pendingCount > 0 || !isOnline || /تعارض|رُفض|تعذر|تثبيت|استبدال|ربط/.test(syncMessage))) && (
              <div className={"sync-notice " + (!isOnline ? "offline" : pendingCount > 0 ? "pending" : "warning")} role="status">
                <span className="sync-notice-dot" />
                <span>{syncMessage}</span>
                {pendingCount > 0 && <b>{pendingCount} عملية تنتظر المزامنة</b>}
              </div>
            )}
            {activeSystemMaintenance ? (
              <div className="dashboard-content">
                <section className="panel" style={{maxWidth:760,margin:"48px auto",padding:32,textAlign:"center",border:"1px solid #e4d7f5"}}>
                  <div style={{fontSize:42,marginBottom:12}}>⏸</div>
                  <h2 style={{margin:"0 0 12px"}}>{activeSystemMaintenance.name}</h2>
                  <p style={{fontSize:18,lineHeight:1.9,whiteSpace:"pre-wrap",margin:0}}>{activeSystemMaintenance.maintenanceMessage?.trim() || "هذا النظام غير متاح حاليًا."}</p>
                  <small style={{display:"block",marginTop:16,color:"#777"}}>يرجى المحاولة مرة أخرى لاحقًا.</small>
                </section>
              </div>
            ) : pageIsHome ? (
              <div className="dashboard-content">
                <LicenseHomeCard status={licenseStatus === "active" ? "active" : "trial"} platform={licensePlatform} deviceId={licenseDeviceId} trialEndsAt={licenseTrialEndsAt} linkStatus={licenseLinkStatus} username={auth.user.username} auth={auth} onRetry={() => refreshLicense(auth)} />
                <section className="welcome-row">
                  <div>
                    <h1>صباح الخير، <span>{auth.user.username}</span> <i>✦</i></h1>
                    <small>نتمنى لك يومًا مليئًا بالإنجاز والنجاح.</small>
                  </div>
                </section>
                <section className="global-home-search" style={{ margin: "0 0 22px", position: "relative" }}>
                  <input aria-label="بحث شامل في النظام" value={globalSearchQuery} onChange={(event) => setGlobalSearchQuery(event.target.value)} placeholder="ابحث عن أي شيء في النظام..." autoComplete="off" style={{ width: "100%", minHeight: 48, border: "1px solid var(--rrr-theme-border, #d8e0e8)", borderRadius: 12, padding: "0 16px", background: "var(--rrr-theme-surface, #fff)", color: "var(--rrr-theme-text, #202938)", font: "inherit", outlineOffset: 2 }} />
                  {globalSearchQuery.trim() && (() => { const results = buildGlobalSearchResults(snapshot, globalSearchQuery, Array.from(new Set(["الرئيسية", ...navGroups.flatMap((group) => group.items.map((item) => item.targetPage))]))); return <div role="listbox" aria-label="نتائج البحث" style={{ position: "absolute", zIndex: 80, top: "calc(100% + 6px)", insetInline: 0, maxHeight: 420, overflowY: "auto", background: "var(--rrr-theme-surface, #fff)", border: "1px solid var(--rrr-theme-border, #d8e0e8)", borderRadius: 12, boxShadow: "0 12px 32px rgba(15,23,42,.14)" }}>
                    {results.length ? results.map((item, index) => <button type="button" role="option" aria-selected="false" key={item.page + item.title + index} onClick={() => { setActivePage(item.page); setExpandedMenu(""); setGlobalSearchQuery(""); }} style={{ display: "flex", flexDirection: "column", alignItems: "stretch", width: "100%", textAlign: "start", padding: "10px 14px", border: 0, borderBottom: "1px solid var(--rrr-theme-border, #edf0f4)", background: "transparent", color: "inherit", cursor: "pointer", font: "inherit" }}><strong>{item.title}</strong><small style={{ opacity: .7 }}>{item.kind} · {item.detail}</small></button>) : <div style={{ padding: 14, opacity: .7 }}>لا توجد نتائج مطابقة.</div>}
                  </div>; })()}
                </section>
                  </div>
                </section>
                {(auth.user.businessStoreName || snapshot.businessStoreName) && (
                  <section className="business-identity-home-card" data-domain-key={auth.user.businessDomainKey || "custom"} aria-label="اسم المنشأة">
                    <span className="business-domain-home-icon"><BusinessDomainIcon domainKey={auth.user.businessDomainKey || "custom"} name={activeBusinessDomainName || auth.user.businessDomainName || ""} size={40} /></span>
                    <strong>{auth.user.businessStoreName || snapshot.businessStoreName}</strong>
                  </section>
                )}

                <section className="dashboard-section dashboard-top-metrics">
                  <div className="section-heading"><b>ملخص النشاط</b><span /></div>
                  <div className="stats metric-grid metric-ledger">
                    {[
                      { label: "مبيعات اليوم", tag: "اليوم", value: snapshot.week[6] || 0, icon: "▱", color: "emerald", note: "إجمالي فواتير اليوم" },
                      { label: "مبيعات آخر 7 أيام", tag: "هذا الأسبوع", value: weekTotal, icon: "⌁", color: "gold", note: "ملخص حركة البيع" },
                      { label: "مشتريات", tag: "المشتريات", value: snapshot.buy, icon: "🛒", color: "amber", note: "إجمالي قيمة المشتريات" },
                      { label: "مصروفات", tag: "المصروفات", value: snapshot.exp, icon: "↶", color: "rose", note: "إجمالي المصروفات" },
                      { label: "إجمالي السيولة", tag: "الرصيد الحالي", value: total, icon: "▣", color: "cyan", note: "كل الأرصدة المتاحة" }
                    ].map((item) => {
                      const metricMaximum = Math.max(1, Number(snapshot.week[6] || 0), Number(weekTotal || 0), Number(snapshot.buy || 0), Number(snapshot.exp || 0), Number(total || 0));
                      const metricRatio = Math.max(0, Math.min(100, Number(item.value || 0) / metricMaximum * 100));
                      return (
                        <article className={"metric-card " + item.color} key={item.label}>
                          <div className="metric-top"><span className="metric-tag">{item.tag}</span><span className="metric-icon">{item.icon}</span></div>
                          <div className="metric-label">{item.label}</div>
                          <b className="metric-value">{money(item.value)}</b>
                          <div className="metric-visual" aria-label="مقارنة نسبية بين مؤشرات الملخص"><i style={{width: metricRatio + "%"}} /></div>
                          <small>{item.note}</small>
                        </article>
                      );
                    })}
                    <article className="metric-card purple">
                      <div className="metric-top"><span className="metric-tag">حسب تاريخ الموعد</span><span className="metric-icon">📅</span></div>
                      <div className="metric-label">الحجوزات</div>
                      <b className="metric-value">{homeBookingsToday.length.toLocaleString("ar-EG")}</b>
                      <div className="metric-visual" aria-label="عدد حجوزات اليوم"><i style={{ width: (homeBookingsToday.length ? 100 : 0) + "%" }} /></div>
                      <small>اليوم · {homeBookingsTomorrow.length.toLocaleString("ar-EG")} بكرة</small>
                      <button type="button" className="erp-action secondary" style={{ marginTop: 8, padding: "5px 10px", fontSize: 12 }} onClick={() => { setShowBookingsSummary(false); setActivePage("الحجوزات"); setExpandedMenu(""); }}>
                        فتح صفحة الحجوزات
                      </button>
                    </article>
                  </div>
                </section>
                {showBookingsSummary && (
                  <div role="presentation" onClick={() => setShowBookingsSummary(false)} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(20, 16, 35, .58)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                    <section role="dialog" aria-modal="true" aria-labelledby="home-bookings-title" onClick={(event) => event.stopPropagation()} style={{ width: "min(920px, 100%)", maxHeight: "85vh", overflow: "auto", background: "var(--rrr-theme-surface, #fff)", color: "var(--rrr-theme-text, #29283d)", borderRadius: 18, padding: 22, boxShadow: "0 20px 70px rgba(0,0,0,.25)" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
                        <div><h2 id="home-bookings-title" style={{ margin: 0 }}>الحجوزات والمواعيد</h2><small style={{ opacity: .72 }}>مرتبة حسب التاريخ والساعة · تشمل الحجوزات والمعاينات المسجلة</small></div>
                        <button type="button" className="erp-action secondary" onClick={() => setShowBookingsSummary(false)}>إغلاق</button>
                      </div>
                      <div className="stats metric-grid" style={{ marginBottom: 18 }}>
                        <article className="metric-card purple"><div className="metric-label">إجمالي الحجوزات المسجلة</div><b className="metric-value">{homeBookings.length.toLocaleString("ar-EG")}</b></article>
                        <article className="metric-card emerald"><div className="metric-label">حجوزات اليوم</div><b className="metric-value">{homeBookingsToday.length.toLocaleString("ar-EG")}</b></article>
                        <article className="metric-card gold"><div className="metric-label">حجوزات بكرة</div><b className="metric-value">{homeBookingsTomorrow.length.toLocaleString("ar-EG")}</b></article>
                      </div>
                      {homeBookings.length ? (
                        <div style={{ display: "grid", gap: 14 }}>
                          {Array.from(new Set(homeBookings.map((record) => record.__date))).map((date) => (
                            <section key={date} style={{ border: "1px solid var(--rrr-theme-border, #e7e2ef)", borderRadius: 12, padding: 14 }}>
                              <h3 style={{ margin: "0 0 10px" }}>{date === homeTodayDate ? "اليوم" : date === homeTomorrowDate ? "بكرة" : new Date(date + "T12:00:00").toLocaleDateString("ar-EG", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</h3>
                              <div style={{ display: "grid", gap: 9 }}>
                                {homeBookings.filter((record) => record.__date === date).map((record, index) => (
                                  <article key={String(record.id || record.bookingNo || date + "-" + index)} style={{ border: "1px solid var(--rrr-theme-border, #eee)", borderRadius: 10, padding: 12, display: "grid", gridTemplateColumns: "minmax(76px, auto) 1fr", gap: 10 }}>
                                    <strong style={{ color: "var(--rrr-theme-primary, #593ba6)" }}>{homeBookingText(record.__time)}</strong>
                                    <div>
                                      <b>{homeBookingText(record.customer || record.patient || record.student || record.client || record.name)}</b>
                                      <div style={{ fontSize: 13, opacity: .78, marginTop: 4 }}>{homeBookingText(record.service || record.appointmentType || record.visitType || record.activity || record.title)} · {homeBookingText(record.resource || record.doctor || record.teacher || record.field || record.provider)}</div>
                                      <div style={{ fontSize: 12, opacity: .72, marginTop: 4 }}>الحالة: {homeBookingText(record.status)}{record.phone ? " · الهاتف: " + String(record.phone) : ""}{record.notes || record.note ? " · " + String(record.notes || record.note) : ""}</div>
                                      <small style={{ opacity: .6 }}>رقم الحجز: {homeBookingText(record.bookingNo || record.id)}</small>
                                    </div>
                                  </article>
                                ))}
                              </div>
                            </section>
                          ))}
                        </div>
                      ) : <p style={{ textAlign: "center", padding: 28, opacity: .72 }}>لا توجد حجوزات أو معاينات مسجلة.</p>}
                    </section>
                  </div>
                )}

                <div className="dashboard-overview-grid">
                  <section className="panel chart-panel">
                    <div className="panel-heading"><h2>مبيعات آخر 7 أيام</h2><span>ملخص أسبوعي</span></div>
                    <div className="chart">
                      {snapshot.week.map((value, index) => {
                        const day = weekday.format(Date.now() - (6 - index) * 86400000);
                        return (
                          <div className="chart-col" key={index}>
                            <span className="chart-value">{value ? Number(value).toLocaleString("en-US") : ""}</span>
                            <div className="chart-bar-wrap"><i className="chart-bar" style={{ height: Math.max(2, Number(value) / weekMax * 112) }} /></div>
                            <span>{day}</span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                  <section className="panel follow-panel">
                    <div className="panel-heading"><h2>محتاج متابعة</h2><span>ملخص الحسابات</span></div>
                    <div className="follow-lines">
                      <div className="follow-line"><span>ليك عند العملاء</span><b>{money(snapshot.receivables)}</b></div>
                      <div className="follow-line"><span>عليك للموردين</span><b>{money(snapshot.payables)}</b></div>
                      <div className="follow-line"><span className="warn-text">منتجات تحت حد الطلب</span><b className="warn-text">{snapshot.lowStockCount}</b></div>
                    </div>
                  </section>
                  <section className="panel accounts-summary-panel">
                    <div className="panel-heading"><h2>ملخص الحسابات</h2><span>توزيع الأرصدة الحالية</span></div>
                    <div className="account-balance-lines">
                      {snapshot.balances.map((value, index) => {
                        const percentage = total > 0 ? Math.min(100, Math.max(0, Math.round((Number(value) / total) * 100))) : 0;
                        return (
                          <div className="account-balance-line" key={ACCOUNT_NAMES[index] || ("account-" + index)}>
                            <div className="account-balance-meta"><span>{ACCOUNT_NAMES[index] || "حساب إضافي"}</span><b>{money(value)}</b></div>
                            <div className="account-balance-track"><i style={{ width: percentage + "%" }} /></div>
                            <small>{percentage}% من إجمالي السيولة</small>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>

                <section className="panel recent-panel">
                  <div className="panel-heading"><h2>آخر العمليات</h2><span>أحدث الحركات المسجلة</span></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>النوع</th><th>البيان</th><th>الحساب</th><th>المبلغ</th><th>التاريخ والوقت</th></tr></thead>
                      <tbody>
                        {snapshot.transactions.length ? snapshot.transactions.slice(0, 12).map((item) => (
                          <tr key={item.id}>
                            <td><span className="pill">{labelForType(item.type)}</span></td>
                            <td>{item.note}</td>
                            <td>{ACCOUNT_NAMES[item.account] || "—"}</td>
                            <td>{money(item.amount)}</td>
                            <td dir="ltr">{item.createdAt ? new Date(item.createdAt).toLocaleString("ar-EG") : "—"}</td>
                          </tr>
                        )) : <tr><td colSpan={5} className="empty-state">لا توجد عمليات مسجلة.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            ) : !canViewActivePage ? (
              <div className="dashboard-content">
                <div className="empty-state">لا تملك صلاحية عرض هذه الصفحة. راجع مدير المنشأة لتعديل صلاحيات دورك.</div>
              </div>
            ) : activePage === "قراءة الميزان" && isWindowsDeviceOwner ? (
              <ScaleDiagnosticsScreen />
            ) : activePage === "المزامنة" ? (
              <SyncWorkspaceScreen
                session={auth}
                onSessionUpdate={(next) => { setAuth(next); void refreshSyncMode(next); }}
                side={auth.localUser ? "windows" : "web"}
                linked={deviceLinked && (!auth.localUser || Boolean(auth.deviceToken))}
                online={isOnline}
                pendingCount={pendingCount}
                message={syncMessage}
                busy={manualSyncBusy}
                loading={syncModeLoading}
                mode={syncMode}
                isOwner={syncIsOwner}
                intervalSeconds={syncIntervalSeconds}
                onManualSync={manualSync}
                onSetMode={changeSyncMode}
              />
            ) : (
              <ErpWorkspace key={activePage + ":" + (selectedBranch?.id || "")} selectedBranchId={selectedBranch?.id || ""} page={activePage} pageLabel={activePageLabel} textOverrides={{
                ...getBusinessTerminologyOverrides(auth.user.businessDomainKey || "other-business"),
                ...(platformCatalog.pages.find(entry => entry.targetPage === activePage)?.contentLabels || {}),
              }} snapshot={{ ...snapshot, businessStoreName: snapshot.businessStoreName || auth.user.businessStoreName, businessSpecialization: snapshot.businessSpecialization || auth.user.businessSpecialization }} onCommit={commitOperation} allowedSystemKeys={allowedBusinessSystemKeys} allowedPages={platformCatalog.pages.filter(page => page.enabled && (domainPageIds.has(page.id) || page.targetPage === "ملاحظاتي")  && !page.targetPage.startsWith("external:")).map(page => page.targetPage)} userRole={auth.user.role} username={auth.user.username} authSession={auth} onAuthSessionUpdate={(next) => { setAuth(next); void refreshSyncMode(next); }} onNavigate={(nextPage) => setActivePage(nextPage)} onLoadAudit={loadAuditEvents} />
            )}
          </main>
        </div>
      </div>


    </>
  );
}