export type PlatformPage = {
  id: string;
  label: string;
  targetPage: string;
  group: string;
  enabled: boolean;
  kind?: "internal" | "external";
  icon?: string;
  sortOrder?: number;
  contentLabels?: Record<string, string>;
};

export type DashboardCard = {
  id: string;
  label: string;
  targetPage: string;
  icon: string;
  enabled: boolean;
};

export type PlatformSystem = {
  key: string;
  name: string;
  targetPage: string;
  enabled: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  pageIds: string[];
  pageLabels?: Record<string, string>;
  businessNameLabel?: string;
  businessSpecializationLabel?: string;
  dashboardCards: DashboardCard[];
};

export type CustomDomain = {
  id: string;
  name: string;
  enabled: boolean;
  pageIds: string[];
  pageLabels?: Record<string, string>;
  businessNameLabel?: string;
  businessSpecializationLabel?: string;
  aliases?: string[];
};

export type PlatformAppearance = {
  background: string;
  surface: string;
  sidebar: string;
  primary: string;
  accent: string;
  text: string;
  button: string;
  successMessage: string;
};

export type PlatformCatalog = {
  pages: PlatformPage[];
  systems: PlatformSystem[];
  customDomains: CustomDomain[];
  appearance: PlatformAppearance;
  groupOrder: string[];
  groupIcons: Record<string, string>;
};

export const DEFAULT_PLATFORM_APPEARANCE: PlatformAppearance = {
  background: "#f4f5f8",
  surface: "#ffffff",
  sidebar: "#49338f",
  primary: "#593ba6",
  accent: "#7654c5",
  text: "#29283d",
  button: "#593ba6",
  successMessage: "#24784d"
};

export const BOOKING_PAGE_TARGETS = [
  "الحجوزات",
  "مواعيد الحجوزات",
  "عملاء الحجوزات",
  "مقدمو الخدمة",
  "خدمات الحجوزات",
  "باقات الحجوزات",
  "اشتراكات الحجوزات",
  "مدفوعات الحجوزات",
  "إلغاء واسترداد الحجوزات",
  "تقارير الحجوزات",
  "إعدادات الحجز"
] as const;

export const BOOKING_ENABLED_SYSTEM_KEYS = [
  "restaurant", "cafe", "clinic", "playgrounds", "teachers", "gym", "real-estate", "treasury-photography",
  "law-office", "salon", "flight-booking", "driving-school"
] as const;

export const PAGE_GROUPS: Record<string, string[]> = {
  "المبيعات": ["المبيعات", "مرتجع مبيعات", "عروض الأسعار", "العملاء", "إضافة عملية دفع عميل", "نقاط البيع"],
  "الشحن": ["نظام إدارة الشحن"],
  "المشتريات": ["المشتريات", "مرتجع مشتريات", "إضافة طلب شراء", "الموردون", "مدفوعات الموردين"],
  "المخزون والمنتجات": ["المخزون", "المنتجات", "تحويلات بين الفروع", "مخزون أول المدة", "الجرد", "تسوية سريعة", "التوالف والهالك", "ملصقات الباركود"],
  "الخزينة والمالية": ["المالية والمحاسبة", "الورديات", "الخزينة", "البنوك", "المحافظ", "المصروفات والإيرادات", "الحسابات", "كشف حساب تفصيلي", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "التحويلات المالية", "الشركاء"],
  "الحجوزات": [...BOOKING_PAGE_TARGETS],
  "التقارير": ["مركز التقارير", "مركز التنبيهات", "تقارير المبيعات", "التقارير المالية والموارد البشرية", "مركز الاستعلامات", "تقارير المخزون", "تقارير الحسابات", "الحسابات الختامية"],
  "الموارد البشرية": ["لوحة HRMS", "الموظفون", "الحضور والانصراف", "الإجازات", "المرتبات", "مسيرات الرواتب", "السلف والقروض", "ورديات الموظفين", "الجزاءات والمكافآت", "العقود", "التوظيف", "التقييمات", "تقارير الموارد البشرية"],
  "إدارة النظام": ["المستخدمين", "سجل العمليات", "المزامنة", "استيراد وتصدير البيانات", "النسخ الاحتياطي", "الفروع", "البائعين", "العمولات", "الإعدادات", "ملاحظاتي"],
  "الأنظمة المتخصصة": ["نظام الكاشير", "نظام إدارة المطاعم", "نظام إدارة الملابس", "نظام إدارة العيادات", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة", "إدارة العملاء والصفقات", "المشاريع والمهام", "الموافقات", "نظام إدارة المدرسين", "نظام إدارة السوبر ماركت", "نظام إدارة المزارع", "نظام إدارة المصانع", "نظام إدارة الملاعب", "نظام إدارة الفواكه والخضروات", "نظام إدارة الطباعة والتصوير", "نظام إدارة قطع غيار الموبايلات"]
};

const LEGACY_TREASURY_PHOTOGRAPHY_DOMAIN_NAME = "مجال الخزينة والتصوير";
const RENAMED_TREASURY_PHOTOGRAPHY_DOMAIN_NAME = "مجال الطباعة والتصوير";
const LEGACY_TREASURY_PHOTOGRAPHY_PAGE = "نظام إدارة الخزينة والتصوير";
const RENAMED_TREASURY_PHOTOGRAPHY_PAGE = "نظام إدارة الطباعة والتصوير";
const LEGACY_TREASURY_PHOTOGRAPHY_PAGE_ID = "page:" + LEGACY_TREASURY_PHOTOGRAPHY_PAGE;
const RENAMED_TREASURY_PHOTOGRAPHY_PAGE_ID = "page:" + RENAMED_TREASURY_PHOTOGRAPHY_PAGE;
const migrateTreasuryPhotographyPageId = (pageId: string) =>
  pageId === LEGACY_TREASURY_PHOTOGRAPHY_PAGE_ID ? RENAMED_TREASURY_PHOTOGRAPHY_PAGE_ID : pageId;
const migrateTreasuryPhotographyPageLabel = (label: string) =>
  label === LEGACY_TREASURY_PHOTOGRAPHY_PAGE ? RENAMED_TREASURY_PHOTOGRAPHY_PAGE :
  label === LEGACY_TREASURY_PHOTOGRAPHY_DOMAIN_NAME ? RENAMED_TREASURY_PHOTOGRAPHY_DOMAIN_NAME : label;

const idForPage = (page: string) => "page:" + page;

/** Unique page IDs from the common ERP groups (sales through system administration). */
export const SHARED_BUSINESS_PAGE_IDS = [...new Set(
  Object.entries(PAGE_GROUPS)
    .filter(([group]) => group !== "الأنظمة المتخصصة" && group !== "الحجوزات")
    .flatMap(([, groupPages]) => groupPages.map(idForPage))
)];

const ALWAYS_AVAILABLE_PAGE_IDS = new Set(["page:الموردون", "page:نقاط البيع"]);

function isSafeExternalHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}
const pageEntries: PlatformPage[] = Object.entries(PAGE_GROUPS).flatMap(([group, pages]) =>
  pages.map((targetPage) => ({ id: idForPage(targetPage), label: targetPage, targetPage, group, enabled: true }))
);
const common = ["المبيعات", "المخزون", "المنتجات", "العملاء", "الموردون", "مدفوعات الموردين", "مركز التقارير"];
const systemDefinitions: Array<{ key: string; name: string; target: string; pages: string[] }> = [
  { key: "cashier", name: "نظام الكاشير", target: "نظام الكاشير", pages: ["نظام الكاشير", "نقاط البيع", "الورديات", "المخزون", "المنتجات", "المبيعات", "مركز التقارير"] },
  { key: "restaurant", name: "نظام إدارة المطاعم", target: "نظام إدارة المطاعم", pages: ["نظام إدارة المطاعم", "نقاط البيع", "الورديات", "المخزون", "المنتجات", "المشتريات", "العملاء", "الخزينة", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "cafe", name: "مجال الكافيه", target: "نظام إدارة المطاعم", pages: ["نظام إدارة المطاعم", "نقاط البيع", "الورديات", "المخزون", "المنتجات", "المشتريات", "العملاء", "الخزينة", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "clothing-commerce", name: "نظام إدارة الملابس", target: "نظام إدارة الملابس", pages: ["نظام إدارة الملابس", ...common, "نقاط البيع", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات", "إضافة طلب شراء", "الموردون", "إضافة عملية دفع عميل", "كشف حساب تفصيلي", "المالية والمحاسبة", "مركز الاستعلامات"] },
  { key: "shipping", name: "نظام إدارة الشحن", target: "نظام إدارة الشحن", pages: ["نظام إدارة الشحن"] },
  { key: "clinic", name: "نظام إدارة العيادات", target: "نظام إدارة العيادات", pages: ["نظام إدارة العيادات", "الحجوزات", ...common, "نقاط البيع"] },
  { key: "playgrounds", name: "نظام إدارة الملاعب", target: "نظام إدارة الملاعب", pages: ["نظام إدارة الملاعب", "الحجوزات", ...common, "نقاط البيع", "المشتريات", "الخزينة", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "teachers", name: "مجال المدرسين", target: "نظام إدارة المدرسين", pages: ["نظام إدارة المدرسين", "الحجوزات", "نظام إدارة الموارد البشرية (HRMS)", "العملاء", "المشاريع والمهام", "الموافقات", "مركز التقارير"] },
  { key: "supermarket", name: "مجال السوبر ماركت", target: "نظام إدارة السوبر ماركت", pages: ["نظام إدارة السوبر ماركت", "نظام الكاشير", "نقاط البيع", "المخزون", "المنتجات", "المبيعات", "المشتريات", "إضافة طلب شراء", "العملاء", "الخزينة", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "farms", name: "مجال المزارع", target: "نظام إدارة المزارع", pages: ["نظام إدارة المزارع", "المخزون", "المنتجات", "المشتريات", "إضافة طلب شراء", "العملاء", "نظام إدارة الموارد البشرية (HRMS)", "المصروفات والإيرادات", "المشاريع والمهام", "مركز التقارير"] },
  { key: "fruits-vegetables", name: "مجال الفواكه والخضروات", target: "نظام إدارة الفواكه والخضروات", pages: ["نظام إدارة الفواكه والخضروات", "نظام الكاشير", "نقاط البيع", "المخزون", "المنتجات", "المبيعات", "المشتريات", "إضافة طلب شراء", "الموردون", "العملاء", "الخزينة", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "treasury-photography", name: "مجال الطباعة والتصوير", target: "نظام إدارة الطباعة والتصوير", pages: ["نظام إدارة الطباعة والتصوير", "الحجوزات", "العملاء", "نقاط البيع", "المبيعات", "الخزينة", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "factories", name: "مجال المصانع", target: "نظام إدارة المصانع", pages: ["نظام إدارة المصانع", "المخزون", "المنتجات", "المشتريات", "إضافة طلب شراء", "نظام إدارة الموارد البشرية (HRMS)", "الورديات", "الموافقات", "المصروفات والإيرادات", "مركز التقارير"] },
  { key: "pharmacy", name: "نظام إدارة الصيدليات", target: "نظام إدارة الصيدليات", pages: ["نظام إدارة الصيدليات", ...common, "نقاط البيع", "المشتريات"] },
  { key: "gym", name: "نظام إدارة الجيمات", target: "نظام إدارة الجيمات", pages: ["نظام إدارة الجيمات", "الحجوزات", ...common, "نقاط البيع"] },
  { key: "real-estate", name: "نظام إدارة العقارات", target: "نظام إدارة العقارات", pages: ["نظام إدارة العقارات", "الحجوزات", ...common, "المشاريع والمهام"] },
  { key: "computer-shop", name: "نظام إدارة محلات الكمبيوتر", target: "نظام إدارة محلات الكمبيوتر", pages: ["نظام إدارة محلات الكمبيوتر", ...common, "نقاط البيع", "المشتريات"] },
  { key: "law-office", name: "نظام إدارة مكاتب المحاماة", target: "نظام إدارة مكاتب المحاماة", pages: ["نظام إدارة مكاتب المحاماة", "الحجوزات", "العملاء", "المبيعات", "المصروفات والإيرادات", "مركز التقارير", "المشاريع والمهام"] },
  { key: "spare-parts", name: "نظام إدارة قطع الغيار", target: "نظام إدارة قطع الغيار", pages: ["نظام إدارة قطع الغيار", ...common, "نقاط البيع", "المشتريات"] },
  { key: "salon", name: "نظام إدارة صالونات الحلاقة", target: "نظام إدارة صالونات الحلاقة", pages: ["نظام إدارة صالونات الحلاقة", "الحجوزات", ...common, "نقاط البيع"] },
  { key: "flight-booking", name: "نظام إدارة حجز الطيران", target: "نظام إدارة حجز الطيران", pages: ["نظام إدارة حجز الطيران", "الحجوزات", "العملاء", "المبيعات", "المشتريات", "مركز التقارير"] },
  { key: "driving-school", name: "نظام إدارة مدارس تعليم القيادة", target: "نظام إدارة مدارس تعليم القيادة", pages: ["نظام إدارة مدارس تعليم القيادة", "الحجوزات", ...common, "نظام إدارة الموارد البشرية (HRMS)"] },
  { key: "business-management", name: "إدارة الأعمال", target: "إدارة العملاء والصفقات", pages: ["إدارة العملاء والصفقات", "المشاريع والمهام", "الموافقات"] },
  { key: "mobile-electronics", name: "موبايلات وإلكترونيات", target: "نظام إدارة محلات الكمبيوتر", pages: ["نظام إدارة محلات الكمبيوتر", ...common, "نقاط البيع", "المشتريات"] },
  { key: "mobile-spare-parts", name: "قطع غيار موبايلات", target: "نظام إدارة قطع غيار الموبايلات", pages: ["نظام إدارة قطع غيار الموبايلات", ...common, "نقاط البيع", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات", "إضافة طلب شراء", "الموردون", "إضافة عملية دفع عميل", "كشف حساب تفصيلي", "المالية والمحاسبة", "مركز الاستعلامات"] },
  { key: "home-electrical", name: "أدوات منزلية وكهربائية", target: "نظام إدارة محلات الكمبيوتر", pages: ["نظام إدارة محلات الكمبيوتر", ...common, "نقاط البيع", "المشتريات"] },
  { key: "building-materials", name: "مواد بناء وأدوات صحية", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "cosmetics-perfumes", name: "مستحضرات تجميل وعطور", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "car-parts", name: "قطع غيار سيارات", target: "نظام إدارة قطع الغيار", pages: ["نظام إدارة قطع الغيار", ...common, "نقاط البيع", "المشتريات"] },
  { key: "bookstores", name: "مكتبات وأدوات مكتبية", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "computers-laptops", name: "كمبيوتر ولاب توب", target: "نظام إدارة محلات الكمبيوتر", pages: ["نظام إدارة محلات الكمبيوتر", ...common, "نقاط البيع", "المشتريات"] },
  { key: "electrical-lighting", name: "أدوات كهربائية وإضاءة", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "tools-hardware", name: "عدد وأدوات وخردوات", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "paints", name: "دهانات", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "furniture", name: "أثاث ومفروشات", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "detergents-plastics", name: "منظفات وبلاستيك", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "toys-gifts", name: "لعب أطفال وهدايا", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
  { key: "medical-supplies", name: "مستلزمات طبية", target: "نظام إدارة الصيدليات", pages: ["نظام إدارة الصيدليات", ...common, "نقاط البيع", "المشتريات"] },
  { key: "agri-supplies", name: "مستلزمات زراعية وأعلاف", target: "نظام إدارة المزارع", pages: ["نظام إدارة المزارع", ...common, "نقاط البيع", "المشتريات"] },
  { key: "motorcycle-parts", name: "قطع غيار موتوسيكلات", target: "نظام إدارة قطع الغيار", pages: ["نظام إدارة قطع الغيار", ...common, "نقاط البيع", "المشتريات"] },
  { key: "watches-accessories", name: "ساعات ونظارات وإكسسوارات", target: "نظام الكاشير", pages: ["نظام الكاشير", ...common, "نقاط البيع", "المشتريات"] },
];

const sharedBusinessPages = [...new Set(
  Object.entries(PAGE_GROUPS)
    .filter(([group]) => group !== "الأنظمة المتخصصة" && group !== "الحجوزات")
    .flatMap(([, groupPages]) => groupPages)
)];
const specializedPageNames = new Set(PAGE_GROUPS["الأنظمة المتخصصة"]);

const BOOKING_SYSTEM_KEYS = new Set([
  "restaurant", "cafe", "clinic", "playgrounds", "teachers", "gym",
  "real-estate", "law-office", "salon", "flight-booking", "driving-school"
]);
for (const system of systemDefinitions) {
  if (BOOKING_SYSTEM_KEYS.has(system.key)) system.pages.push(...BOOKING_PAGE_TARGETS);
}

// Groups in the shared ERP workspace are available across activities. Booking
// pages remain scoped to activities that use bookings, like the former
// specialized booking entry; only its internal modules become dedicated pages.
for (const system of systemDefinitions) {
  const relevantSpecializedPages = system.pages.filter((page) =>
    specializedPageNames.has(page) || (BOOKING_PAGE_TARGETS as readonly string[]).includes(page)
  );
  system.pages = [...new Set([...relevantSpecializedPages, ...sharedBusinessPages])];
}

function defaultSystemPageLabels(systemKey: string): Record<string, string> {
  if (systemKey === "cashier") return { "page:نظام الكاشير": "لوحة الكاشير" };
  if (systemKey === "restaurant") return { "page:الحجوزات": "لوحة حجوزات المطعم" };
  if (systemKey === "cafe") return { "page:الحجوزات": "لوحة حجوزات الكافيه" };
  if (systemKey === "clothing-commerce") return { "page:نظام إدارة الملابس": "إدارة الملابس" };
  if (systemKey === "cafe") return { "page:نظام إدارة المطاعم": "نظام إدارة الكافيه" };
  if (systemKey === "real-estate") return { "page:الحجوزات": "معاينات العملاء" };
  if (systemKey === "clinic") return { "page:الحجوزات": "حجوزات المرضى" };
  if (systemKey === "teachers") return { "page:الحجوزات": "حجوزات الحصص والطلاب" };
  if (systemKey === "law-office") return { "page:الحجوزات": "مواعيد الموكلين" };
  if (systemKey === "flight-booking") return { "page:الحجوزات": "حجوزات السفر" };
  if (systemKey === "driving-school") return { "page:الحجوزات": "دروس القيادة" };
  if (systemKey === "playgrounds") return { "page:الحجوزات": "حجوزات الملاعب" };
  if (systemKey === "gym") return { "page:الحجوزات": "حجوزات الأعضاء" };
  if (systemKey === "salon") return { "page:الحجوزات": "حجوزات العملاء" };
  return {};
}

export const DEFAULT_PLATFORM_CATALOG: PlatformCatalog = {
  pages: pageEntries,
  systems: systemDefinitions.map((system) => {
    const pageIds = [...new Set([ "page:الرئيسية", "page:ملاحظاتي", ...system.pages.map(idForPage) ])];
    const dashboardCards = system.pages.filter((page) => page !== system.target && page !== "مركز التقارير" && pageEntries.some((entry) => entry.targetPage === page)).slice(0, 6).map((page, index) => ({
      id: "default-" + system.key + "-" + index,
      label: page,
      targetPage: page,
      icon: ["▣", "↗", "◇", "▤", "⌂", "✦"][index % 6],
      enabled: true
    }));
    return { key: system.key, name: system.name, targetPage: system.target, enabled: true, pageIds, pageLabels: defaultSystemPageLabels(system.key), dashboardCards };
  }),
  customDomains: [],
  appearance: { ...DEFAULT_PLATFORM_APPEARANCE },
  groupOrder: Object.keys(PAGE_GROUPS),
  groupIcons: { "المبيعات": "🛒", "المشتريات": "📦", "المخزون والمنتجات": "📦", "الخزينة والمالية": "💰", "التقارير": "📊", "الموارد البشرية": "👥", "إدارة النظام": "⚙️", "الحجوزات": "📅", "الأنظمة المتخصصة": "🧩" }
};

function normalisePageLabels(value: unknown, pageIds: string[], pages: PlatformPage[]): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const assignedPageIds = new Set(pageIds);
  const validPageIds = new Set(pages.map(page => page.id));
  const labels: Record<string, string> = {};
  for (const [pageId, rawLabel] of Object.entries(value as Record<string, unknown>)) {
    const migratedPageId = migrateTreasuryPhotographyPageId(pageId);
    if (!assignedPageIds.has(migratedPageId) || !validPageIds.has(migratedPageId) || typeof rawLabel !== "string") continue;
    const label = migrateTreasuryPhotographyPageLabel(rawLabel.trim().slice(0, 80));
    if (label) labels[migratedPageId] = label;
  }
  return labels;
}

function defaultBusinessIdentityLabels(systemKey: string) {
  const labels: Record<string, { name: string; specialization: string }> = {
    restaurant: { name: "اسم المطعم", specialization: "نوع المطعم" },
    cafe: { name: "اسم الكافيه", specialization: "نوع الكافيه" },
    "clothing-commerce": { name: "اسم المحل", specialization: "نوع الملابس" },
    clinic: { name: "اسم العيادة", specialization: "التخصص الطبي" },
    playgrounds: { name: "اسم المنشأة الرياضية", specialization: "نوع الملاعب أو النشاط الرياضي" },
    supermarket: { name: "اسم المتجر", specialization: "نوع النشاط" },
    teachers: { name: "اسم المدرسة أو المركز", specialization: "التخصص التعليمي" },
    farms: { name: "اسم المزرعة", specialization: "نوع النشاط الزراعي" },
    factories: { name: "اسم المصنع", specialization: "نوع الصناعة" },
    "mobile-spare-parts": { name: "اسم محل قطع غيار الموبايلات", specialization: "تخصص قطع الغيار" }
  };
  return labels[systemKey] || { name: "اسم النشاط", specialization: "التخصص" };
}

export function normalisePlatformCatalog(value: unknown): PlatformCatalog {
  const defaults = DEFAULT_PLATFORM_CATALOG;
  const source = value && typeof value === "object" ? value as Partial<PlatformCatalog> : {};
  const savedPages = Array.isArray(source.pages) ? source.pages : [];
  const savedSystems = Array.isArray(source.systems) ? source.systems : [];
  const savedRules = Array.isArray(source.customDomains) ? source.customDomains : [];
  const pages = defaults.pages.map((item) => {
    const saved = savedPages.find((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const savedId = String((entry as PlatformPage).id);
      return savedId === item.id || (item.id === RENAMED_TREASURY_PHOTOGRAPHY_PAGE_ID && savedId === LEGACY_TREASURY_PHOTOGRAPHY_PAGE_ID);
    }) as Partial<PlatformPage> | undefined;
    const savedLabel = migrateTreasuryPhotographyPageLabel(String(saved?.label || item.label).trim() || item.label);
    return saved ? { ...item, ...saved, enabled: ALWAYS_AVAILABLE_PAGE_IDS.has(item.id) ? true : saved.enabled, id: item.id, label: item.targetPage === "ملاحظاتي" ? "ملاحظاتي" : savedLabel, targetPage: item.targetPage, group: item.group, sortOrder: Number.isFinite(Number(saved.sortOrder)) ? Number(saved.sortOrder) : defaults.pages.indexOf(item), contentLabels: saved.contentLabels && typeof saved.contentLabels === "object" ? saved.contentLabels : {} } as PlatformPage : { ...item, sortOrder: defaults.pages.indexOf(item), contentLabels: {} };
  });
  for (const raw of savedPages) {
    if (!raw || typeof raw !== "object") continue;
    const page = raw as PlatformPage;
    if (typeof page.id !== "string" || !page.id.startsWith("custom-page:") || !page.label?.trim()) continue;
    const target = String(page.targetPage || "");
    const targetExists = defaults.pages.some((entry) => entry.targetPage === target);
    const externalUrl = target.startsWith("external:") ? target.slice("external:".length) : "";
    const validExternal = isSafeExternalHttpUrl(externalUrl);
    if ((targetExists || validExternal) && !pages.some((entry) => entry.id === page.id)) {
      pages.push({ ...page, label: page.label.trim(), targetPage: target, kind: validExternal ? "external" : "internal", enabled: page.enabled !== false, sortOrder: Number.isFinite(Number(page.sortOrder)) ? Number(page.sortOrder) : pages.length, contentLabels: page.contentLabels && typeof page.contentLabels === "object" ? page.contentLabels : {} });
    }
  }
  const normaliseAssignedPageIds = (candidate: unknown, allowedSpecializedPageIds?: string[]): string[] => {
    const allowedSpecialized = allowedSpecializedPageIds ? new Set(allowedSpecializedPageIds) : null;
    const enabledSharedPageIds = SHARED_BUSINESS_PAGE_IDS.filter((id) =>
      pages.some((page) => page.id === id && page.enabled !== false)
    );
    const requestedIds = Array.isArray(candidate) ? candidate
      .filter((id): id is string => typeof id === "string")
      .map(migrateTreasuryPhotographyPageId)
      .filter((id) => {
        const page = pages.find((entry) => entry.id === id);
        if (!page || page.enabled === false) return false;
        if (page.group === "الأنظمة المتخصصة" && allowedSpecialized && !allowedSpecialized.has(id)) return false;
        return true;
      }) : [];
    return [...new Set(["page:الرئيسية", ...enabledSharedPageIds, ...requestedIds])];
  };
  const normaliseCustomAssignedPageIds = (candidate: unknown): string[] => {
    const rawIds = Array.isArray(candidate) ? candidate.filter((id): id is string => typeof id === "string" && id !== "page:المنيو الإلكتروني") : [];
    const specializedPageIds = pages.filter((page) => page.group === "الأنظمة المتخصصة" && page.enabled !== false).map((page) => page.id);
    const selectedSpecialized = rawIds.filter((id) => specializedPageIds.includes(id));
    // Older catalogue versions automatically persisted every specialty for every
    // custom domain. Treat that exact all-specialty set as legacy expansion rather
    // than a deliberate owner selection; retain intentionally selected specialties.
    const legacyExpandedCatalogue = specializedPageIds.length > 0 &&
      specializedPageIds.every((id) => selectedSpecialized.includes(id));
    const cleanedIds = legacyExpandedCatalogue
      ? rawIds.filter((id) => !specializedPageIds.includes(id))
      : rawIds;
    return normaliseAssignedPageIds([...cleanedIds, ...BOOKING_PAGE_TARGETS.map(idForPage)]);
  };
  const systems = defaults.systems.map((item) => {
    const saved = savedSystems.find((entry) => entry && typeof entry === "object" && String((entry as PlatformSystem).key) === item.key) as Partial<PlatformSystem> | undefined;
    const allowedSpecializedPageIds = item.pageIds.filter((id) => pages.some((page) => page.id === id && page.group === "الأنظمة المتخصصة"));
    const requestedPageIds = Array.isArray(saved?.pageIds) ? saved.pageIds : item.pageIds;
    const bookingPageIds = requestedPageIds.includes("page:الحجوزات") || BOOKING_ENABLED_SYSTEM_KEYS.includes(item.key as (typeof BOOKING_ENABLED_SYSTEM_KEYS)[number]) ? BOOKING_PAGE_TARGETS.map(idForPage) : [];
    const pageIds = normaliseAssignedPageIds([...requestedPageIds.filter((id) => id !== "page:المنيو الإلكتروني"), ...bookingPageIds], allowedSpecializedPageIds);
    const identityLabels = defaultBusinessIdentityLabels(item.key);
    const pageLabels = { ...(item.pageLabels || {}), ...normalisePageLabels(saved?.pageLabels, pageIds, pages) };
    if (!saved) return { ...item, pageIds, businessNameLabel: identityLabels.name, businessSpecializationLabel: identityLabels.specialization, pageLabels };
    const savedName = String(saved.name || item.name).trim();
    const systemName = item.key === "treasury-photography" && savedName === LEGACY_TREASURY_PHOTOGRAPHY_DOMAIN_NAME
      ? RENAMED_TREASURY_PHOTOGRAPHY_DOMAIN_NAME
      : savedName || item.name;
    return { ...item, ...saved, key: item.key, name: systemName, targetPage: item.targetPage, maintenanceMode: saved.maintenanceMode === true, maintenanceMessage: typeof saved.maintenanceMessage === "string" ? saved.maintenanceMessage : "", pageIds, businessNameLabel: String(saved.businessNameLabel || identityLabels.name).trim().slice(0, 60) || identityLabels.name, businessSpecializationLabel: String(saved.businessSpecializationLabel || identityLabels.specialization).trim().slice(0, 60) || identityLabels.specialization, pageLabels, dashboardCards: Array.isArray(saved.dashboardCards) ? saved.dashboardCards.filter((card) => card && typeof card.id === "string" && typeof card.label === "string" && typeof card.targetPage === "string" && card.targetPage !== "المنيو الإلكتروني").map((card) => {
      const legacyTarget = card.targetPage === LEGACY_TREASURY_PHOTOGRAPHY_PAGE;
      const label = migrateTreasuryPhotographyPageLabel(card.label);
      return { ...card, label, targetPage: legacyTarget ? RENAMED_TREASURY_PHOTOGRAPHY_PAGE : card.targetPage, icon: String(card.icon || "▣"), enabled: card.enabled !== false };
    }) : item.dashboardCards };
  });
  for (const raw of savedSystems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as PlatformSystem;
    if (typeof item.key !== "string" || !item.key.startsWith("custom-") || !item.name?.trim()) continue;
    if (!systems.some((entry) => entry.key === item.key)) {
      const pageIds = normaliseCustomAssignedPageIds(item.pageIds);
      systems.push({ ...item, name: item.name.trim(), targetPage: String(item.targetPage || ""), enabled: item.enabled !== false, pageIds, businessNameLabel: String(item.businessNameLabel || "اسم النشاط").trim().slice(0, 60) || "اسم النشاط", businessSpecializationLabel: String(item.businessSpecializationLabel || "التخصص").trim().slice(0, 60) || "التخصص", pageLabels: normalisePageLabels(item.pageLabels, pageIds, pages), dashboardCards: Array.isArray(item.dashboardCards) ? item.dashboardCards.filter((card) => card && typeof card.id === "string" && typeof card.label === "string" && typeof card.targetPage === "string" && card.targetPage !== "المنيو الإلكتروني").map((card) => ({ ...card, icon: String(card.icon || "▣"), enabled: card.enabled !== false })) : [] });
    }
  }
  const seenCustomDomainNames = new Set<string>();
  const customDomains: CustomDomain[] = savedRules.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as CustomDomain;
    if (typeof item.id !== "string" || !item.name?.trim()) return [];
    const name = item.name.trim();
    const nameKey = name.toLocaleLowerCase();
    if (seenCustomDomainNames.has(nameKey)) return [];
    seenCustomDomainNames.add(nameKey);
    const aliases = Array.isArray(item.aliases)
      ? [...new Set(item.aliases.filter((alias): alias is string => typeof alias === "string").map((alias) => alias.trim()).filter((alias) => alias && alias.toLocaleLowerCase() !== nameKey))]
      : [];
    const pageIds = normaliseCustomAssignedPageIds(item.pageIds);
    return [{ ...item, name, aliases, enabled: item.enabled !== false, pageIds, businessNameLabel: String(item.businessNameLabel || "اسم النشاط").trim().slice(0, 60) || "اسم النشاط", businessSpecializationLabel: String(item.businessSpecializationLabel || "التخصص").trim().slice(0, 60) || "التخصص", pageLabels: normalisePageLabels(item.pageLabels, pageIds, pages) }];
  });
  const rawAppearance = source.appearance && typeof source.appearance === "object" ? source.appearance as Partial<PlatformAppearance> : {};
  const validColor = (value: unknown, fallback: string) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
  const appearance: PlatformAppearance = {
    background: validColor(rawAppearance.background, DEFAULT_PLATFORM_APPEARANCE.background),
    surface: validColor(rawAppearance.surface, DEFAULT_PLATFORM_APPEARANCE.surface),
    sidebar: validColor(rawAppearance.sidebar, DEFAULT_PLATFORM_APPEARANCE.sidebar),
    primary: validColor(rawAppearance.primary, DEFAULT_PLATFORM_APPEARANCE.primary),
    accent: validColor(rawAppearance.accent, DEFAULT_PLATFORM_APPEARANCE.accent),
    text: validColor(rawAppearance.text, DEFAULT_PLATFORM_APPEARANCE.text),
    button: validColor(rawAppearance.button, DEFAULT_PLATFORM_APPEARANCE.button),
    successMessage: validColor(rawAppearance.successMessage, DEFAULT_PLATFORM_APPEARANCE.successMessage)
  };
  const groupOrder = Array.isArray(source.groupOrder) ? [...new Set(source.groupOrder.filter((group): group is string => typeof group === "string" && [...Object.keys(PAGE_GROUPS), ...pages.map(page => page.group)].includes(group)))] : [...defaults.groupOrder];
  for (const group of [...Object.keys(PAGE_GROUPS), ...pages.map(page => page.group)]) {
    if (groupOrder.includes(group)) continue;
    groupOrder.push(group);
  }
  const bookingsGroupIndex = groupOrder.indexOf("الحجوزات");
  const financeGroupIndex = groupOrder.indexOf("الخزينة والمالية");
  if (bookingsGroupIndex >= 0 && financeGroupIndex >= 0 && bookingsGroupIndex !== financeGroupIndex + 1) {
    groupOrder.splice(bookingsGroupIndex, 1);
    groupOrder.splice(groupOrder.indexOf("الخزينة والمالية") + 1, 0, "الحجوزات");
  }
  const rawGroupIcons = source.groupIcons && typeof source.groupIcons === "object" ? source.groupIcons as Record<string, unknown> : {};
  const groupIcons = Object.fromEntries(groupOrder.map(group => [group, typeof rawGroupIcons[group] === "string" ? String(rawGroupIcons[group]).slice(0, 8) : defaults.groupIcons[group] || "📁"]));
  return { pages: pages.map((page, index) => ({ ...page, sortOrder: Number.isFinite(Number(page.sortOrder)) ? Number(page.sortOrder) : index })), systems, customDomains, appearance, groupOrder, groupIcons };
}

export function pagesForDomain(catalogValue: unknown, domainKey: string, customDomainName = ""): Set<string> {
  const catalog = normalisePlatformCatalog(catalogValue);
  if (domainKey === "custom") {
    const name = customDomainName.trim().toLocaleLowerCase();
    const rule = catalog.customDomains.find((entry) => entry.enabled && (
      entry.name.trim().toLocaleLowerCase() === name ||
      (entry.aliases || []).some((alias) => alias.trim().toLocaleLowerCase() === name)
    ));
    return new Set([...(rule?.pageIds || []), ...BOOKING_PAGE_TARGETS.map(idForPage)]);
  }
  const system = catalog.systems.find((entry) => entry.key === domainKey && entry.enabled);
  return new Set(system?.pageIds || []);
}


export function pageLabelForDomain(catalogValue: unknown, domainKey: string, customDomainName: string, pageId: string): string {
  const catalog = normalisePlatformCatalog(catalogValue);
  const page = catalog.pages.find(entry => entry.id === pageId);
  if (!page) return "";
  const customName = customDomainName.trim().toLocaleLowerCase();
  const domain = domainKey === "custom"
    ? catalog.customDomains.find(entry => entry.enabled && (entry.name.toLocaleLowerCase() === customName || (entry.aliases || []).some(alias => alias.toLocaleLowerCase() === customName)))
    : catalog.systems.find(entry => entry.enabled && entry.key === domainKey);
  return domain?.pageLabels?.[pageId] || page.label;
}

/** Remove one existing page from a single system without changing the page itself. */
export function removePageFromSystem(catalogValue: unknown, systemKey: string, pageId: string): PlatformCatalog {
  const catalog = normalisePlatformCatalog(catalogValue);
  // Shared ERP pages remain available in every activity; specialized pages can be scoped per domain.
  if (SHARED_BUSINESS_PAGE_IDS.includes(pageId) || pageId === "page:الرئيسية") return catalog;
  return {
    ...catalog,
    systems: catalog.systems.map((system) => {
      if (system.key !== systemKey) return system;
      const pageLabels = { ...(system.pageLabels || {}) };
      delete pageLabels[pageId];
      return { ...system, pageIds: system.pageIds.filter((id) => id !== pageId), pageLabels };
    })
  };
}

/**
 * Remove a page from every system/domain. Built-in pages are disabled rather
 * than deleted so their underlying ERP screen and data remain intact.
 * Owner-created pages are removed from the catalogue after their assignments
 * are cleared.
 */
export function removePageFromEverywhere(catalogValue: unknown, pageId: string): PlatformCatalog {
  const catalog = normalisePlatformCatalog(catalogValue);
  const page = catalog.pages.find((entry) => entry.id === pageId);
  if (!page || ALWAYS_AVAILABLE_PAGE_IDS.has(pageId)) return catalog;

  return {
    ...catalog,
    pages: page.id.startsWith("custom-page:")
      ? catalog.pages.filter((entry) => entry.id !== pageId)
      : catalog.pages.map((entry) => entry.id === pageId ? { ...entry, enabled: false } : entry),
    systems: catalog.systems.map((system) => {
      const pageLabels = { ...(system.pageLabels || {}) };
      delete pageLabels[pageId];
      return { ...system, pageIds: system.pageIds.filter((id) => id !== pageId), pageLabels };
    }),
    customDomains: catalog.customDomains.map((domain) => {
      const pageLabels = { ...(domain.pageLabels || {}) };
      delete pageLabels[pageId];
      return { ...domain, pageIds: domain.pageIds.filter((id) => id !== pageId), pageLabels };
    })
  };
}

/** Only owner-created systems can be hard-deleted; built-in systems are disabled instead. */
export function removeCustomSystem(catalogValue: unknown, systemKey: string): PlatformCatalog {
  const catalog = normalisePlatformCatalog(catalogValue);
  if (!systemKey.startsWith("custom-")) return catalog;
  return { ...catalog, systems: catalog.systems.filter((system) => system.key !== systemKey) };
}
