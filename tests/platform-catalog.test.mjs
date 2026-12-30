test("the standalone systems guide is removed while specialized system pages remain", () => {
  const pageNames = DEFAULT_PLATFORM_CATALOG.pages.map((page) => page.targetPage);
  assert.equal(pageNames.includes("دليل الأنظمة"), false);
  assert.equal(pageNames.includes("نظام إدارة المطاعم"), true);
  assert.equal(pageNames.includes("نظام إدارة الملابس"), true);
  assert.equal(pageNames.includes("نظام إدارة العيادات"), true);

  const normalized = normalisePlatformCatalog({
    pages: [{ id: "page:دليل الأنظمة", label: "دليل الأنظمة", targetPage: "دليل الأنظمة", group: "إدارة النظام", enabled: true }]
  });
  assert.equal(normalized.pages.some((page) => page.id === "page:دليل الأنظمة"), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { BOOKING_ENABLED_SYSTEM_KEYS, BOOKING_PAGE_TARGETS, DEFAULT_PLATFORM_CATALOG, PAGE_GROUPS, SHARED_BUSINESS_PAGE_IDS, normalisePlatformCatalog, pageLabelForDomain, pagesForDomain, removeCustomSystem, removePageFromEverywhere, removePageFromSystem } from "../lib/platform-catalog.ts";
import { HRMS_NAVIGATION_PAGES } from "../lib/access-control.ts";

test("shipping is available as a shared workspace across business domains", () => {
  const catalog = normalisePlatformCatalog({});
  const shipping = catalog.systems.find(system => system.key === "shipping");
  assert.ok(shipping);
  assert.equal(shipping.targetPage, "نظام إدارة الشحن");
  assert.equal(shipping.pageIds.includes("page:نظام إدارة الشحن"), true);
  const clothing = catalog.systems.find(system => system.key === "clothing-commerce");
  assert.equal(clothing.pageIds.includes("page:نظام إدارة الشحن"), true);
});

test("playgrounds is a built-in domain with all shared ERP pages and its own booking workspace", () => {
  const catalog = normalisePlatformCatalog({});
  const playgrounds = catalog.systems.find(system => system.key === "playgrounds");
  assert.ok(playgrounds);
  assert.equal(playgrounds.targetPage, "نظام إدارة الملاعب");
  assert.equal(playgrounds.pageIds.includes("page:نظام إدارة الملاعب"), true);
  assert.equal(SHARED_BUSINESS_PAGE_IDS.every(pageId => playgrounds.pageIds.includes(pageId)), true);
  assert.equal(pagesForDomain(catalog, "playgrounds").has("page:نظام إدارة الملاعب"), true);
  assert.equal(pagesForDomain(catalog, "playgrounds").has("page:الحجوزات"), true, "playgrounds expose the shared bookings page alongside their dedicated sports workspace");
  assert.equal(pagesForDomain(catalog, "playgrounds").has("page:نظام إدارة العيادات"), false);
});

test("existing booking domains migrate their old single booking page into child pages", () => {
  const catalog = normalisePlatformCatalog({
    groupOrder: ["المبيعات", "المشتريات"],
    systems: [{ key: "clinic", name: "عيادة", targetPage: "نظام إدارة العيادات", enabled: true, pageIds: ["page:الحجوزات"] }]
  });
  const clinic = catalog.systems.find((system) => system.key === "clinic");
  assert.equal(BOOKING_PAGE_TARGETS.every((page) => clinic?.pageIds.includes("page:" + page)), true);
  assert.equal(catalog.groupOrder.indexOf("الحجوزات"), catalog.groupOrder.indexOf("الخزينة والمالية") + 1);
});

test("saved navigation order moves bookings to immediately after treasury and finance", () => {
  const catalog = normalisePlatformCatalog({
    groupOrder: ["المبيعات", "الحجوزات", "الشحن", "المشتريات", "المخزون والمنتجات", "الخزينة والمالية", "التقارير"]
  });
  assert.equal(catalog.groupOrder.indexOf("الحجوزات"), catalog.groupOrder.indexOf("الخزينة والمالية") + 1);
});

test("booking pages are grouped under one section and scoped to booking activities", () => {
  const catalog = normalisePlatformCatalog({});
  const clinic = catalog.systems.find((system) => system.key === "clinic");
  const retail = catalog.systems.find((system) => system.key === "clothing-commerce");
  assert.deepEqual(PAGE_GROUPS["الحجوزات"], BOOKING_PAGE_TARGETS);
  assert.equal(SHARED_BUSINESS_PAGE_IDS.includes("page:مواعيد الحجوزات"), false);
  assert.equal(BOOKING_PAGE_TARGETS.every((page) => clinic?.pageIds.includes("page:" + page)), true);
  assert.equal(BOOKING_PAGE_TARGETS.some((page) => retail?.pageIds.includes("page:" + page)), false);
  assert.equal(pagesForDomain(catalog, "clinic").has("page:مقدمو الخدمة"), true);
});

test("custom domains receive common ERP pages but only owner-selected specialized pages", () => {
  const catalog = normalisePlatformCatalog({
    pages: [
      { id: "custom-page:repairs", label: "طلبات الصيانة", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:portal", label: "بوابة المورد", targetPage: "external:https://supplier.example.com", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:unsafe", label: "رابط غير آمن", targetPage: "external:javascript:alert(1)", group: "صفحات مخصصة", enabled: true }
    ],
    customDomains: [
      { id: "domain-repairs", name: "مركز الصيانة", enabled: true, pageIds: ["custom-page:repairs", "custom-page:portal", "custom-page:unsafe", "page:المبيعات", "page:نظام إدارة قطع الغيار", "page:المنيو الإلكتروني"] }
    ]
  });

  const assigned = pagesForDomain(catalog, "custom", "  مركز الصيانة ");
  assert.equal(SHARED_BUSINESS_PAGE_IDS.every(pageId => assigned.has(pageId)), true);
  assert.equal(assigned.has("page:نظام إدارة قطع الغيار"), true);
  assert.equal(assigned.has("page:المنيو الإلكتروني"), false, "custom domains cannot restore the removed digital menu");
  assert.equal(assigned.has("page:نظام إدارة حجز الطيران"), false);
  assert.equal(assigned.has("page:نظام إدارة العيادات"), false);
  assert.equal(assigned.has("custom-page:portal"), true);
  assert.equal(assigned.has("custom-page:repairs"), true);
  assert.equal(assigned.has("custom-page:unsafe"), false);
  assert.equal(catalog.pages.some(page => page.id === "custom-page:portal"), true);
  assert.equal(catalog.pages.some(page => page.id === "custom-page:unsafe"), false);
});

test("custom-domain matching ignores letter case and surrounding whitespace", () => {
  const catalog = normalisePlatformCatalog({
    pages: [{ id: "custom-page:one", label: "صفحة", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true }],
    customDomains: [{ id: "domain-one", name: "Repair Center", enabled: true, pageIds: ["custom-page:one"] }]
  });

  const assigned = pagesForDomain(catalog, "custom", " repair center ");
  assert.equal(assigned.has("custom-page:one"), true);
  assert.equal(SHARED_BUSINESS_PAGE_IDS.every(pageId => assigned.has(pageId)), true);
  assert.equal(assigned.has("page:نظام إدارة حجز الطيران"), false);
});

test("duplicate custom-domain names keep the first owner's custom-page assignment", () => {
  const catalog = normalisePlatformCatalog({
    pages: [
      { id: "custom-page:first", label: "صفحة أولى", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:second", label: "صفحة ثانية", targetPage: "المشتريات", group: "صفحات مخصصة", enabled: true }
    ],
    customDomains: [
      { id: "domain-first", name: "مركز الصيانة", enabled: true, pageIds: ["custom-page:first"] },
      { id: "domain-second", name: " مركز الصيانة ", enabled: true, pageIds: ["custom-page:second"] }
    ]
  });

  assert.equal(catalog.customDomains.length, 1);
  assert.equal(catalog.customDomains[0].id, "domain-first");
  const assigned = pagesForDomain(catalog, "custom", "مركز الصيانة");
  assert.equal(assigned.has("custom-page:first"), true);
  assert.equal(assigned.has("custom-page:second"), false);
  assert.equal(assigned.has("page:المبيعات"), true);
  assert.equal(assigned.has("page:المشتريات"), true);
});

test("an unconfigured custom name receives the booking section pages and no owner-assigned pages", () => {
  const catalog = normalisePlatformCatalog({
    customDomains: [{ id: "domain-one", name: "مركز الصيانة", enabled: true, pageIds: ["page:المبيعات"] }]
  });

  const pages = pagesForDomain(catalog, "custom", "اسم غير معروف");
  assert.equal(pages.size, BOOKING_PAGE_TARGETS.length);
  assert.equal(BOOKING_PAGE_TARGETS.every((page) => pages.has("page:" + page)), true);
  assert.equal(pages.has("page:المبيعات"), false);
});

test("malformed HTTP URLs without a hostname are rejected", () => {
  const catalog = normalisePlatformCatalog({
    pages: [
      { id: "custom-page:bad-host", label: "رابط ناقص", targetPage: "external:https://", group: "صفحات مخصصة", enabled: true },
      { id: "custom-page:good-host", label: "رابط صحيح", targetPage: "external:https://example.com", group: "صفحات مخصصة", enabled: true }
    ]
  });
  assert.equal(catalog.pages.some(page => page.id === "custom-page:bad-host"), false);
  assert.equal(catalog.pages.some(page => page.id === "custom-page:good-host"), true);
});

test("renaming a managed domain preserves page access through its previous name", () => {
  const catalog = normalisePlatformCatalog({
    pages: [{ id: "custom-page:service", label: "صفحة الخدمة", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true }],
    customDomains: [{
      id: "domain-service",
      name: "مركز خدمة جديد",
      aliases: ["مركز الخدمة القديم"],
      enabled: true,
      pageIds: ["custom-page:service"]
    }]
  });

  assert.equal(pagesForDomain(catalog, "custom", "مركز خدمة جديد").has("custom-page:service"), true);
  assert.equal(pagesForDomain(catalog, "custom", "مركز الخدمة القديم").has("custom-page:service"), true);
  assert.equal(pagesForDomain(catalog, "custom", "مركز الخدمة القديم").has("page:لوحة HRMS"), true);
});


test("shared ERP pages cannot be removed from one activity while specialized pages can be scoped", () => {
  const original = normalisePlatformCatalog({});
  const updated = removePageFromSystem(original, "clothing-commerce", "page:المشتريات");

  const clothing = updated.systems.find(system => system.key === "clothing-commerce");
  const restaurant = updated.systems.find(system => system.key === "restaurant");
  assert.equal(clothing.pageIds.includes("page:المشتريات"), true);
  assert.equal(restaurant.pageIds.includes("page:المشتريات"), true);
  assert.equal(updated.pages.find(page => page.id === "page:المشتريات").enabled, true);
  const scoped = removePageFromSystem(original, "clothing-commerce", "page:نظام إدارة الملابس");
  const clothingAfterScope = scoped.systems.find(system => system.key === "clothing-commerce");
  assert.equal(clothingAfterScope.pageIds.includes("page:نظام إدارة الملابس"), false);
});

test("removing a built-in page globally disables it and clears every assignment without deleting its definition", () => {
  const original = normalisePlatformCatalog({});
  const updated = removePageFromEverywhere(original, "page:المبيعات");

  assert.equal(updated.pages.some(page => page.id === "page:المبيعات"), true);
  assert.equal(updated.pages.find(page => page.id === "page:المبيعات").enabled, false);
  assert.equal(updated.systems.every(system => !system.pageIds.includes("page:المبيعات")), true);
  assert.equal(updated.customDomains.every(domain => !domain.pageIds.includes("page:المبيعات")), true);
});

test("removing an owner-created page deletes it and clears its system/domain links", () => {
  const original = normalisePlatformCatalog({
    pages: [{ id: "custom-page:returns", label: "طلبات الإرجاع", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true }],
    systems: [{ key: "custom-repairs", name: "الصيانة", targetPage: "المبيعات", enabled: true, pageIds: ["page:المبيعات", "custom-page:returns"] }],
    customDomains: [{ id: "domain-repairs", name: "مركز الصيانة", enabled: true, pageIds: ["custom-page:returns"] }]
  });
  const updated = removePageFromEverywhere(original, "custom-page:returns");

  assert.equal(updated.pages.some(page => page.id === "custom-page:returns"), false);
  assert.equal(updated.systems.find(system => system.key === "custom-repairs").pageIds.includes("custom-page:returns"), false);
  assert.equal(updated.customDomains[0].pageIds.includes("custom-page:returns"), false);
});

test("only owner-created systems can be hard-deleted from the catalogue", () => {
  const original = normalisePlatformCatalog({
    systems: [{ key: "custom-repairs", name: "الصيانة", targetPage: "المبيعات", enabled: true, pageIds: ["page:المبيعات"] }]
  });
  const withCustomRemoved = removeCustomSystem(original, "custom-repairs");
  const builtInUnaffected = removeCustomSystem(original, "clothing-commerce");

  assert.equal(withCustomRemoved.systems.some(system => system.key === "custom-repairs"), false);
  assert.equal(withCustomRemoved.systems.some(system => system.key === "clothing-commerce"), true);
  assert.equal(builtInUnaffected.systems.some(system => system.key === "clothing-commerce"), true);
});

test("built-in systems receive independent homepage cards linked only to their assigned pages", () => {
  const catalog = normalisePlatformCatalog({});
  const clothing = catalog.systems.find(system => system.key === "clothing-commerce");
  const restaurant = catalog.systems.find(system => system.key === "restaurant");

  assert.ok(clothing.dashboardCards.length > 0);
  assert.ok(restaurant.dashboardCards.length > 0);
  assert.ok(clothing.dashboardCards.every(card => clothing.pageIds.includes("page:" + card.targetPage)));
  assert.ok(restaurant.dashboardCards.every(card => restaurant.pageIds.includes("page:" + card.targetPage)));
  assert.notDeepEqual(clothing.dashboardCards, restaurant.dashboardCards);
});

test("all built-in and owner-created activities receive shared pages and scoped specialized pages", () => {
  const catalog = normalisePlatformCatalog({
    systems: [
      { key: "custom-repairs", name: "الصيانة", targetPage: "المبيعات", enabled: true, pageIds: ["page:المبيعات"] }
    ],
    customDomains: [
      { id: "domain-repairs", name: "مركز صيانة", enabled: true, pageIds: ["page:المنتجات"] }
    ]
  });
  const hrmsPageIds = HRMS_NAVIGATION_PAGES.map(page => "page:" + page);
  assert.equal(new Set(SHARED_BUSINESS_PAGE_IDS).size, SHARED_BUSINESS_PAGE_IDS.length);
  assert.equal(hrmsPageIds.every(pageId => SHARED_BUSINESS_PAGE_IDS.includes(pageId)), true);
  assert.equal(SHARED_BUSINESS_PAGE_IDS.includes("page:نظام إدارة الموارد البشرية (HRMS)"), false);
  assert.equal(SHARED_BUSINESS_PAGE_IDS.includes("page:الخزينة والمالية"), false);
  assert.equal(SHARED_BUSINESS_PAGE_IDS.includes("page:الخزينة"), true);

  for (const system of catalog.systems.filter(entry => !entry.key.startsWith("custom-"))) {
    assert.equal(SHARED_BUSINESS_PAGE_IDS.every(pageId => system.pageIds.includes(pageId)), true, "missing shared pages in " + system.key);
    assert.equal(hrmsPageIds.every(pageId => system.pageIds.includes(pageId)), true, "missing HRMS section from " + system.key);
  }
  for (const system of catalog.systems.filter(entry => entry.key.startsWith("custom-"))) {
    assert.equal(SHARED_BUSINESS_PAGE_IDS.every(pageId => system.pageIds.includes(pageId)), true, "missing shared pages in custom system " + system.key);
    assert.equal(system.pageIds.includes("page:نظام إدارة حجز الطيران"), false);
  }
  for (const domain of catalog.customDomains) {
    assert.equal(SHARED_BUSINESS_PAGE_IDS.every(pageId => domain.pageIds.includes(pageId)), true, "missing shared pages in " + domain.name);
    assert.equal(hrmsPageIds.every(pageId => domain.pageIds.includes(pageId)), true);
    assert.equal(domain.pageIds.includes("page:نظام إدارة حجز الطيران"), false);
  }

  const legacyExpandedCustom = normalisePlatformCatalog({
    systems: [{ key: "custom-legacy", name: "نشاط مخصص", targetPage: "المبيعات", enabled: true,
      pageIds: [...DEFAULT_PLATFORM_CATALOG.pages.map(page => page.id), "page:الرئيسية"] }],
    customDomains: [{ id: "legacy-domain", name: "مجال قديم", enabled: true,
      pageIds: [...DEFAULT_PLATFORM_CATALOG.pages.map(page => page.id), "page:الرئيسية"] }]
  });
  assert.equal(legacyExpandedCustom.systems.find(system => system.key === "custom-legacy").pageIds.includes("page:نظام إدارة حجز الطيران"), false);
  assert.equal(legacyExpandedCustom.customDomains[0].pageIds.includes("page:نظام إدارة حجز الطيران"), false);

  const clinic = catalog.systems.find(system => system.key === "clinic");
  const flight = catalog.systems.find(system => system.key === "flight-booking");
  const realEstate = catalog.systems.find(system => system.key === "real-estate");
  const drivingSchool = catalog.systems.find(system => system.key === "driving-school");
  const cafe = catalog.systems.find(system => system.key === "cafe");
  const clothing = catalog.systems.find(system => system.key === "clothing-commerce");
  const cashier = catalog.systems.find(system => system.key === "cashier");
  assert.equal(clinic.pageIds.includes("page:نظام إدارة حجز الطيران"), false);
  assert.equal(clinic.pageIds.includes("page:نظام إدارة العيادات"), true);
  assert.equal(flight.pageIds.includes("page:نظام إدارة حجز الطيران"), true);
  const lawOffice = catalog.systems.find(system => system.key === "law-office");
  assert.equal(lawOffice.pageIds.includes("page:الحجوزات"), true);
  assert.equal(flight.pageIds.includes("page:الحجوزات"), true);
  assert.equal(clinic.pageIds.includes("page:الحجوزات"), true);
  assert.equal(realEstate.pageIds.includes("page:الحجوزات"), true);
  assert.equal(drivingSchool.pageIds.includes("page:الحجوزات"), true);
  assert.equal(cafe.pageIds.includes("page:المنيو الإلكتروني"), false);
  assert.equal(pageLabelForDomain(catalog, "real-estate", "", "page:الحجوزات"), "معاينات العملاء");
  const customSystem = normalisePlatformCatalog({systems:[{key:"custom-training",name:"نشاط مخصص",targetPage:"المبيعات",enabled:true,pageIds:["page:المبيعات"]}]}).systems.find(system=>system.key==="custom-training");
  assert.equal(customSystem?.pageIds.includes("page:الحجوزات"), true);
  assert.equal(pagesForDomain(catalog, "custom", "أي مجال مخصص").has("page:الحجوزات"), true);
  assert.equal(clothing.pageIds.includes("page:نظام إدارة الملابس"), true);
  assert.equal(clothing.pageIds.includes("page:إدارة نشاط الملابس"), false);
  assert.equal(cashier.pageLabels["page:نظام الكاشير"], "لوحة الكاشير");
  assert.equal(cashier.pageIds.includes("page:نقاط البيع"), true);
});

test("owner-managed dashboard cards persist per system and custom systems start with no cards", () => {
  const catalog = normalisePlatformCatalog({
    systems: [
      { key: "custom-repairs", name: "الصيانة", targetPage: "المبيعات", enabled: true, pageIds: ["page:المبيعات"], dashboardCards: [
        { id: "card-repairs", label: "طلبات الصيانة", targetPage: "المبيعات", icon: "🔧", enabled: true }
      ] },
      { key: "custom-sales", name: "المبيعات الخاصة", targetPage: "المبيعات", enabled: true, pageIds: ["page:المبيعات"] }
    ]
  });
  const repairs = catalog.systems.find(system => system.key === "custom-repairs");
  const sales = catalog.systems.find(system => system.key === "custom-sales");

  assert.deepEqual(repairs.dashboardCards, [{ id: "card-repairs", label: "طلبات الصيانة", targetPage: "المبيعات", icon: "🔧", enabled: true }]);
  assert.deepEqual(sales.dashboardCards, []);
});


test("owner appearance palette defaults to the violet brand and validates persisted colors", () => {
  const defaults = normalisePlatformCatalog({});
  assert.equal(defaults.appearance.sidebar, "#49338f");
  assert.equal(defaults.appearance.primary, "#593ba6");
  assert.equal(defaults.appearance.accent, "#7654c5");

  const saved = normalisePlatformCatalog({ appearance: {
    background: "#101010",
    surface: "#202020",
    sidebar: "not-a-color",
    primary: "#123456",
    accent: "#abcdef",
    text: "#fefefe"
  } });
  assert.equal(saved.appearance.background, "#101010");
  assert.equal(saved.appearance.surface, "#202020");
  assert.equal(saved.appearance.sidebar, defaults.appearance.sidebar);
  assert.equal(saved.appearance.primary, "#123456");
  assert.equal(saved.appearance.accent, "#abcdef");
  assert.equal(saved.appearance.text, "#fefefe");
});

test("owner navigation order, icons, and page-scoped content labels are preserved", () => {
  const catalog = normalisePlatformCatalog({
    groupOrder: ["التقارير", "العمليات"],
    groupIcons: { "التقارير": "🧭" },
    pages: [{
      id: "page:المبيعات",
      label: "فواتير المتجر",
      targetPage: "المبيعات",
      group: "العمليات",
      enabled: true,
      icon: "🧾",
      sortOrder: 2,
      contentLabels: { "العميل": "اسم المشتري" }
    }]
  });

  const sales = catalog.pages.find(page => page.id === "page:المبيعات");
  assert.equal(catalog.groupOrder[0], "التقارير");
  assert.equal(catalog.groupIcons["التقارير"], "🧭");
  assert.equal(sales.label, "فواتير المتجر");
  assert.equal(sales.icon, "🧾");
  assert.equal(sales.sortOrder, 2);
  assert.deepEqual(sales.contentLabels, { "العميل": "اسم المشتري" });
});


test("custom page labels are isolated per built-in system and fall back to the default label", () => {
  const catalog = normalisePlatformCatalog({ systems: [
    { key: "clothing-commerce", pageIds: ["page:المنتجات", "page:العملاء"], pageLabels: { "page:المنتجات": "الملابس", "page:العملاء": "الزبائن", "page:المبيعات": "يجب تجاهله لأنه غير مربوط بهذا النظام" } },
    { key: "clinic", pageIds: ["page:المنتجات", "page:العملاء"], pageLabels: { "page:العملاء": "المرضى" } }
  ] });
  assert.equal(pageLabelForDomain(catalog, "clothing-commerce", "", "page:المنتجات"), "الملابس");
  assert.equal(pageLabelForDomain(catalog, "clothing-commerce", "", "page:العملاء"), "الزبائن");
  assert.equal(pageLabelForDomain(catalog, "clinic", "", "page:العملاء"), "المرضى");
  assert.equal(pageLabelForDomain(catalog, "clinic", "", "page:المنتجات"), "المنتجات");
  assert.equal(pageLabelForDomain(catalog, "clinic", "", "page:المبيعات"), "المبيعات");
});

test("custom domain page labels are isolated and fall back to the default label", () => {
  const catalog = normalisePlatformCatalog({
    pages: [{ id: "custom-page:visits", label: "الزيارات", targetPage: "المبيعات", group: "صفحات مخصصة", enabled: true }],
    customDomains: [{ id: "domain-clinic", name: "عيادة", enabled: true, pageIds: ["custom-page:visits"], pageLabels: { "custom-page:visits": "الكشوفات" } }]
  });
  assert.equal(pageLabelForDomain(catalog, "custom", "عيادة", "custom-page:visits"), "الكشوفات");
  assert.equal(pageLabelForDomain(catalog, "custom", "مجال آخر", "custom-page:visits"), "الزيارات");
});


test("built-in industry domains include teachers, clinic, supermarket, farms and factories with relevant page links", () => {
  const catalog = normalisePlatformCatalog({});
  const byKey = new Map(catalog.systems.map(system => [system.key, system]));
  for (const key of ["teachers", "clinic", "supermarket", "farms", "factories"]) {
    assert.ok(byKey.has(key), "missing domain " + key);
    assert.ok(byKey.get(key).pageIds.includes("page:الرئيسية"));
    assert.ok(byKey.get(key).pageIds.includes("page:ملاحظاتي"));
  }
  assert.ok(byKey.get("teachers").pageIds.includes("page:نظام إدارة المدرسين"));
  assert.ok(byKey.get("teachers").pageIds.includes("page:الموظفون"));
  assert.ok(byKey.get("supermarket").pageIds.includes("page:نظام الكاشير"));
  assert.ok(byKey.get("supermarket").pageIds.includes("page:المخزون"));
  assert.ok(byKey.get("farms").pageIds.includes("page:المنتجات"));
  assert.ok(byKey.get("farms").pageIds.includes("page:المشتريات"));
  assert.ok(byKey.get("factories").pageIds.includes("page:الورديات"));
  assert.ok(byKey.get("factories").pageIds.includes("page:الموظفون"));
  assert.ok(byKey.get("clinic").pageIds.includes("page:العملاء"));
});


test("business identity labels are customizable per built-in system, custom system, and custom domain", () => {
  const defaults = normalisePlatformCatalog({});
  const restaurantDefaults = defaults.systems.find(system => system.key === "restaurant");
  assert.equal(restaurantDefaults.businessNameLabel, "اسم المطعم");
  assert.equal(restaurantDefaults.businessSpecializationLabel, "نوع المطعم");

  const saved = normalisePlatformCatalog({
    systems: [
      { key: "restaurant", businessNameLabel: "اسم المطعم", businessSpecializationLabel: "نوع المطعم" },
      { key: "custom-repairs", name: "الصيانة", targetPage: "المبيعات", enabled: true, pageIds: ["page:المبيعات"], businessNameLabel: "اسم المركز", businessSpecializationLabel: "نوع الصيانة" }
    ],
    customDomains: [
      { id: "domain-clothing", name: "ملابس", enabled: true, pageIds: ["page:المبيعات"], businessNameLabel: "اسم المحل", businessSpecializationLabel: "نوع الملابس" }
    ]
  });

  assert.equal(saved.systems.find(system => system.key === "restaurant").businessNameLabel, "اسم المطعم");
  assert.equal(saved.systems.find(system => system.key === "restaurant").businessSpecializationLabel, "نوع المطعم");
  assert.equal(saved.systems.find(system => system.key === "custom-repairs").businessNameLabel, "اسم المركز");
  assert.equal(saved.systems.find(system => system.key === "custom-repairs").businessSpecializationLabel, "نوع الصيانة");
  assert.equal(saved.customDomains[0].businessNameLabel, "اسم المحل");
  assert.equal(saved.customDomains[0].businessSpecializationLabel, "نوع الملابس");
});


test("supplier list and cashier core pages cannot be hidden globally", () => {
  const catalog = normalisePlatformCatalog({
    pages: [
      { id: "page:الموردون", label: "الموردون", enabled: false },
      { id: "page:نقاط البيع", label: "نقاط البيع", enabled: false }
    ]
  });
  for (const id of ["page:الموردون", "page:نقاط البيع"]) {
    assert.equal(catalog.pages.find(page => page.id === id)?.enabled, true);
    const afterRemove = removePageFromEverywhere(catalog, id);
    assert.equal(afterRemove.pages.find(page => page.id === id)?.enabled, true);
  }
  assert.equal(catalog.pages.some(page => page.id === "page:إضافة مورد"), false);
});

test("clothing domain includes the administration, supplier, receivables, and purchasing pages", () => {
  const catalog = normalisePlatformCatalog({});
  const clothing = catalog.systems.find(system => system.key === "clothing-commerce");
  assert.ok(clothing);
  for (const page of [
    "المخزون", "المنتجات", "العملاء", "المبيعات", "نقاط البيع",
    "المشتريات", "مرتجع مشتريات", "إضافة طلب شراء", "الموردون",
    "إضافة عملية دفع عميل", "كشف حساب تفصيلي", "المالية والمحاسبة", "مركز الاستعلامات"
  ]) {
    assert.ok(clothing.pageIds.includes("page:" + page), "missing clothing page: " + page);
  }
});


test("every built-in business domain receives the unique shared ERP catalogue from groups one to seven", () => {
  const catalog = normalisePlatformCatalog({});
  assert.ok(catalog.systems.length > 0);
  for (const system of catalog.systems.filter(entry => !entry.key.startsWith("custom-"))) {
    for (const pageId of SHARED_BUSINESS_PAGE_IDS) {
      assert.ok(system.pageIds.includes(pageId), system.key + " is missing " + pageId);
    }
  }
  const clinic = catalog.systems.find(system => system.key === "clinic");
  const flight = catalog.systems.find(system => system.key === "flight-booking");
  assert.equal(clinic.pageIds.includes("page:نظام إدارة حجز الطيران"), false);
  assert.equal(flight.pageIds.includes("page:نظام إدارة حجز الطيران"), true);
});

test("physical-goods business domains receive stock and warehouse tools while service domains keep service-oriented screens", () => {
  const catalog = normalisePlatformCatalog({});
  const byKey = new Map(catalog.systems.map(system => [system.key, system]));
  for (const key of ["cashier","clothing-commerce","supermarket","pharmacy","computer-shop","spare-parts","farms","factories","mobile-electronics","building-materials"]) {
    assert.ok(byKey.get(key)?.pageIds.includes("page:المخزون"), key + " is missing inventory");
    assert.ok(byKey.get(key)?.pageIds.includes("page:تقارير المخزون"), key + " is missing stock reports");
  }
  for (const key of ["teachers","law-office","driving-school","flight-booking","salon"]) {
    assert.ok(byKey.get(key)?.pageIds.includes("page:نقاط البيع"), key + " is missing shared cashier entry");
    assert.ok(byKey.get(key)?.pageIds.includes("page:المالية والمحاسبة"), key + " is missing finance entry");
  }
});


test("digital menu is fully removed from all business domains and legacy catalogs", () => {
  const catalog = normalisePlatformCatalog({
    systems: [
      { key: "restaurant", pageIds: ["page:الرئيسية", "page:المنيو الإلكتروني"], dashboardCards: [{ id: "legacy-menu", label: "المنيو الإلكتروني", targetPage: "المنيو الإلكتروني", icon: "📱", enabled: true }] },
      { key: "cafe", pageIds: ["page:الرئيسية", "page:المنيو الإلكتروني"] },
      { key: "clothing-commerce", pageIds: ["page:الرئيسية", "page:المنيو الإلكتروني"] }
    ],
    customDomains: [{ id: "legacy-custom", name: "نشاط مخصص", enabled: true, pageIds: ["page:المنيو الإلكتروني"] }]
  });
  assert.equal(catalog.pages.some(page => page.id === "page:المنيو الإلكتروني"), false);
  for (const system of catalog.systems) {
    assert.equal(system.pageIds.includes("page:المنيو الإلكتروني"), false, system.key);
    assert.equal(system.dashboardCards.some(card => card.targetPage === "المنيو الإلكتروني"), false, system.key);
  }
  assert.equal(catalog.customDomains[0]?.pageIds.includes("page:المنيو الإلكتروني"), false);
});

test("booking workspace is assigned to teachers and receives domain-specific labels", () => {
  const catalog = normalisePlatformCatalog({});
  const teachers = catalog.systems.find(system => system.key === "teachers");
  assert.ok(teachers);
  assert.equal(teachers.pageIds.includes("page:الحجوزات"), true);
  assert.equal(pageLabelForDomain(catalog, "clinic", "", "page:الحجوزات"), "حجوزات المرضى");
  assert.equal(pageLabelForDomain(catalog, "teachers", "", "page:الحجوزات"), "حجوزات الحصص والطلاب");
  assert.equal(pageLabelForDomain(catalog, "real-estate", "", "page:الحجوزات"), "معاينات العملاء");
});


test("all booking-enabled domains receive every booking subpage even from legacy single-page catalogs", () => {
  const savedSystems = BOOKING_ENABLED_SYSTEM_KEYS.map((key) => ({
    key,
    pageIds: ["page:الرئيسية", "page:الحجوزات"]
  }));
  const catalog = normalisePlatformCatalog({ systems: savedSystems });
  for (const key of BOOKING_ENABLED_SYSTEM_KEYS) {
    const system = catalog.systems.find((entry) => entry.key === key);
    assert.ok(system, "missing booking system: " + key);
    for (const target of BOOKING_PAGE_TARGETS) {
      assert.ok(system.pageIds.includes("page:" + target), key + " is missing " + target);
      assert.ok(pagesForDomain(catalog, key).has("page:" + target), key + " cannot navigate to " + target);
    }
  }
  assert.equal(pageLabelForDomain(catalog, "teachers", "", "page:الحجوزات"), "حجوزات الحصص والطلاب");
});



test("printing and photography replaces the old treasury domain in defaults and saved owner catalog", () => {
  const currentPage = "نظام إدارة الطباعة والتصوير";
  const legacyPage = "نظام إدارة الخزينة والتصوير";
  const currentPageId = "page:" + currentPage;
  const legacyPageId = "page:" + legacyPage;

  const defaults = normalisePlatformCatalog({});
  const defaultSystem = defaults.systems.find((entry) => entry.key === "treasury-photography");
  assert.ok(defaultSystem);
  assert.equal(defaultSystem.name, "مجال الطباعة والتصوير");
  assert.equal(defaultSystem.targetPage, currentPage);
  assert.ok(defaultSystem.pageIds.includes(currentPageId));
  assert.equal(PAGE_GROUPS["الأنظمة المتخصصة"].includes(currentPage), true);
  assert.equal(PAGE_GROUPS["الأنظمة المتخصصة"].includes(legacyPage), false);

  const migrated = normalisePlatformCatalog({
    pages: [{
      id: legacyPageId,
      label: legacyPage,
      targetPage: legacyPage,
      group: "الأنظمة المتخصصة",
      enabled: true
    }],
    systems: [{
      key: "treasury-photography",
      name: "مجال الخزينة والتصوير",
      targetPage: legacyPage,
      pageIds: [legacyPageId],
      pageLabels: { [legacyPageId]: legacyPage },
      dashboardCards: [{
        id: "legacy-photography-card",
        label: legacyPage,
        targetPage: legacyPage,
        icon: "📷",
        enabled: true
      }]
    }]
  });

  const migratedSystem = migrated.systems.find((entry) => entry.key === "treasury-photography");
  assert.ok(migratedSystem);
  assert.equal(migratedSystem.name, "مجال الطباعة والتصوير");
  assert.equal(migratedSystem.targetPage, currentPage);
  assert.ok(migratedSystem.pageIds.includes(currentPageId));
  assert.equal(migratedSystem.pageIds.includes(legacyPageId), false);
  assert.equal(migratedSystem.pageLabels[currentPageId], currentPage);

  const migratedPage = migrated.pages.find((entry) => entry.id === currentPageId);
  assert.ok(migratedPage);
  assert.equal(migratedPage.label, currentPage);
  assert.equal(migratedPage.targetPage, currentPage);

  const migratedCard = migratedSystem.dashboardCards.find((card) => card.id === "legacy-photography-card");
  assert.ok(migratedCard);
  assert.equal(migratedCard.label, currentPage);
  assert.equal(migratedCard.targetPage, currentPage);
  assert.equal(migrated.pages.some((page) => page.id === legacyPageId || page.label === legacyPage), false);
});
