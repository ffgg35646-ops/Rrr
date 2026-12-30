import test from "node:test";
import assert from "node:assert/strict";
import { getBusinessNavigationLabel, getBusinessTerminology, getBusinessTerminologyOverrides, shouldShowPointOfSale } from "../lib/business-terminology.ts";

test("business terminology replaces generic customer, item and invoice words by activity", () => {
  const clinic = getBusinessTerminologyOverrides("clinic");
  assert.equal(clinic["العميل"], "المريض");
  assert.equal(clinic["العملاء"], "المرضى");
  assert.equal(getBusinessNavigationLabel("clinic", "العملاء", "العملاء"), "المرضى");
  assert.equal(clinic["اسم العميل"], "اسم المريض");
  assert.equal(clinic["المنتج"], "الخدمة الطبية");
  assert.equal(clinic["الفاتورة"], "إيصال كشف");

  const teachers = getBusinessTerminologyOverrides("teachers");
  assert.equal(teachers["العميل"], "الطالب");
  assert.equal(teachers["العملاء"], "الطلاب وأولياء الأمور");
  assert.equal(getBusinessNavigationLabel("teachers", "العملاء", "العملاء"), "الطلاب وأولياء الأمور");
  assert.equal(teachers["المنتج"], "الحصة أو المذكرة");
  assert.equal(teachers["رقم الفاتورة"], "رقم إيصال المصروفات");

  const restaurant = getBusinessTerminology("restaurant");
  assert.equal(restaurant.customer, "الزبون");
  assert.equal(restaurant.item, "الوجبة");
  assert.equal(restaurant.invoice, "الأوردر");
});

test("shipping terminology distinguishes merchants, recipients, couriers and shipment documents", () => {
  const terms = getBusinessTerminology("shipping");
  assert.equal(terms.customer, "التاجر");
  assert.equal(terms.customersScreen, "التجار");
  assert.equal(terms.item, "الشحنة");
  assert.equal(terms.invoice, "بوليصة الشحن");
  assert.equal(terms.pointOfSale, null);
  assert.equal(getBusinessNavigationLabel("shipping", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessTerminologyOverrides("shipping")["الموردون"], "الموردون");
});

test("supplier navigation labels follow the active business domain", () => {
  assert.equal(getBusinessNavigationLabel("clinic", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessNavigationLabel("restaurant", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessNavigationLabel("gym", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessNavigationLabel("teachers", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessNavigationLabel("salon", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessNavigationLabel("custom", "الموردون", "الموردون"), "الموردون");
  assert.equal(getBusinessTerminologyOverrides("clinic")["الموردون"], "الموردون");
});

test("booking navigation labels follow the selected business domain", () => {
  assert.equal(getBusinessNavigationLabel("clinic", "مواعيد الحجوزات", "مواعيد الحجوزات"), "مواعيد المرضى");
  assert.equal(getBusinessNavigationLabel("clinic", "عملاء الحجوزات", "عملاء الحجوزات"), "المرضى");
  assert.equal(getBusinessNavigationLabel("clinic", "مقدمو الخدمة", "مقدمو الخدمة"), "الأطباء");
  assert.equal(getBusinessNavigationLabel("restaurant", "مقدمو الخدمة", "مقدمو الخدمة"), "الشيفات");
  assert.equal(getBusinessNavigationLabel("cafe", "مواعيد الحجوزات", "مواعيد الحجوزات"), "جدول حجوزات الكافيه");
  assert.equal(getBusinessNavigationLabel("cafe", "مقدمو الخدمة", "مقدمو الخدمة"), "الشيفات");
  assert.equal(getBusinessNavigationLabel("teachers", "مواعيد الحجوزات", "مواعيد الحجوزات"), "جدول الحصص");
  assert.equal(getBusinessNavigationLabel("playgrounds", "خدمات الحجوزات", "خدمات الحجوزات"), "أنواع الحجز");
  assert.equal(getBusinessNavigationLabel("custom", "مواعيد الحجوزات", "مواعيد الحجوزات"), "جدول المواعيد");
});

test("retail domains preserve generic customer terminology but can rename product and invoice terms", () => {
  const terms = getBusinessTerminologyOverrides("mobile-electronics");
  assert.equal(terms["العميل"], "العميل");
  assert.equal(terms["المنتج"], "الجهاز");
  assert.equal(getBusinessNavigationLabel("mobile-electronics", "المنتجات", "المنتجات"), "الأجهزة والسيريال");
  assert.equal(getBusinessNavigationLabel("mobile-electronics", "المخزون", "المخزون"), "أرصدة الأجهزة والأرقام التسلسلية");
  assert.equal(terms["الفاتورة"], "فاتورة بيع وصيانة");
});

test("all 36 activities use their exact workspace labels and hide POS only for non-counter activities", () => {
  const cases = [
    ["cashier", "فواتير البيع", "الكاشير", "العملاء", "الأصناف", "ورديات الكاشير"],
    ["restaurant", "الطلبات والشيكات", "كاشير الصالة والتيك أواي", "العملاء", "المنيو والخامات", "ورديات التشغيل"],
    ["clothing-commerce", "فواتير البيع", "الكاشير", "العملاء", "الموديلات والمقاسات", "ورديات المحل"],
    ["clinic", "مطالبات الكشف", "الاستقبال", "المرضى", "الخدمات الطبية", "مناوبات الأطباء"],
    ["teachers", "فواتير الاشتراكات", "تحصيل الرسوم", "الطلاب وأولياء الأمور", "الحصص والمذكرات", "مواعيد المجموعات"],
    ["supermarket", "فواتير البيع", "الكاشير", "العملاء", "الأصناف والباركود", "ورديات الكاشير"],
    ["farms", "مبيعات المحصول والإنتاج", "البيع المباشر", "التجار والعملاء", "الأعلاف والمستلزمات", "ورديات العمال"],
    ["factories", "أوامر البيع والتوريد", null, "الموزعون والعملاء", "الخامات والمنتج التام", "ورديات الإنتاج"],
    ["pharmacy", "فواتير الصرف", "كاشير الصيدلية", "المرضى والعملاء", "الأدوية والتشغيلات", "مناوبات الصيادلة"],
    ["gym", "فواتير العضويات", "الكاونتر", "الأعضاء", "الباقات والمكملات", "مواعيد المدربين"],
    ["real-estate", "مطالبات الإيجار والأقساط", null, "المستأجرون والملاك", "الوحدات والعقارات", "مواعيد المعاينات"],
    ["computer-shop", "فواتير البيع والصيانة", "الكاشير", "العملاء", "الأجهزة وقطع الغيار", "ورديات المحل"],
    ["law-office", "فواتير الأتعاب", null, "الموكلون", "القضايا والملفات", "مواعيد الجلسات"],
    ["spare-parts", "فواتير البيع", "الكاشير", "العملاء والورش", "القطع والبدائل", "ورديات المحل"],
    ["salon", "فواتير الخدمات", "الكاشير والاستقبال", "الزبائن", "الخدمات ومنتجات العناية", "ورديات الحلاقين"],
    ["flight-booking", "حجوزات وتذاكر", "مكتب الحجز", "المسافرون", "الرحلات والعروض", "ورديات الموظفين"],
    ["driving-school", "فواتير الدورات", "الاستقبال", "المتدربون", "الباقات والحصص", "جداول التدريب"],
    ["business-management", "فواتير وعقود", null, "العملاء والشركات", "الخدمات والأصناف", "ورديات العمل"],
    ["mobile-electronics", "فواتير البيع والصيانة", "الكاشير", "العملاء", "الأجهزة والسيريال", "ورديات المحل"],
    ["mobile-spare-parts", "فواتير بيع قطع الغيار", "كاشير قطع الغيار", "العملاء والفنيون", "قطع الغيار والتوافق", "ورديات المحل"],
    ["home-electrical", "فواتير البيع", "الكاشير", "العملاء", "الأصناف والأجهزة", "ورديات المحل"],
    ["building-materials", "فواتير التوريد والبيع", "الكاشير", "المقاولون والعملاء", "الخامات والأطقم", "ورديات المخزن"],
    ["cosmetics-perfumes", "فواتير البيع", "الكاشير", "العملاء", "المنتجات والعطور", "ورديات المحل"],
    ["car-parts", "فواتير البيع", "الكاشير", "العملاء والميكانيكية", "القطع وأرقامها", "ورديات المحل"],
    ["bookstores", "فواتير البيع", "الكاشير", "العملاء والطلاب", "الكتب والأدوات", "ورديات المحل"],
    ["computers-laptops", "فواتير البيع والضمان", "الكاشير", "العملاء", "الأجهزة والإكسسوارات", "ورديات المحل"],
    ["electrical-lighting", "فواتير البيع", "الكاشير", "الفنيون والعملاء", "الأسلاك والكشافات", "ورديات المحل"],
    ["tools-hardware", "فواتير البيع", "الكاشير", "الصنايعية والعملاء", "العدد والخردوات", "ورديات المحل"],
    ["paints", "فواتير البيع والتلوين", "الكاشير", "النقاشون والعملاء", "البويات والألوان", "ورديات المحل"],
    ["furniture", "فواتير البيع والتعاقد", "المعرض", "العملاء", "الغرف والقطع", "ورديات المعرض"],
    ["detergents-plastics", "فواتير البيع", "الكاشير", "العملاء", "الأصناف والعبوات", "ورديات المحل"],
    ["toys-gifts", "فواتير البيع", "الكاشير", "العملاء", "الألعاب والهدايا", "ورديات المحل"],
    ["medical-supplies", "فواتير التوريد والبيع", "الكاشير", "العيادات والعملاء", "المستلزمات والأجهزة", "ورديات المخزن"],
    ["agri-supplies", "فواتير البيع والآجل", "الكاشير", "المزارعون والعملاء", "الأعلاف والمبيدات", "ورديات المخزن"],
    ["motorcycle-parts", "فواتير البيع", "الكاشير", "العملاء والميكانيكية", "القطع والزيوت", "ورديات المحل"],
    ["watches-accessories", "فواتير البيع", "الكاشير", "العملاء", "الساعات والنظارات", "ورديات المحل"],
    ["other-business", "الفواتير", "نقاط البيع", "العملاء", "المنتجات / الخدمات", "الورديات"]
  ];

  assert.equal(cases.length, 37);
  for (const [key, sales, pos, customers, products, shifts] of cases) {
    const terms = getBusinessTerminology(key);
    assert.equal(terms.sales, sales, key + " sales label");
    assert.equal(terms.pointOfSale, pos, key + " POS label");
    assert.equal(terms.customersScreen, customers, key + " customers label");
    assert.equal(terms.productsScreen, products, key + " products label");
    assert.notEqual(terms.productsScreen, terms.inventoryScreen, key + " products and stock must have different labels");
    assert.equal(terms.shiftsScreen, shifts, key + " shifts label");
    const navigationLabels = [getBusinessNavigationLabel(key, "إضافة فاتورة", "إضافة فاتورة"), getBusinessNavigationLabel(key, "المبيعات", "المبيعات"), getBusinessNavigationLabel(key, "مرتجع مبيعات", "مرتجع مبيعات"), ...(pos === null ? [] : [getBusinessNavigationLabel(key, "نقاط البيع", "نقاط البيع")]), getBusinessNavigationLabel(key, "العملاء", "العملاء"), getBusinessNavigationLabel(key, "المنتجات", "المنتجات"), getBusinessNavigationLabel(key, "المخزون", "المخزون"), getBusinessNavigationLabel(key, "الورديات", "الورديات")];
    assert.equal(new Set(navigationLabels).size, navigationLabels.length, key + " must not repeat a navigation label across different screens");
    const contentOverrides = getBusinessTerminologyOverrides(key);
    assert.equal(contentOverrides["المنتجات"], products, key + " product content terminology");
    assert.equal(contentOverrides["المخزون"], terms.inventoryScreen, key + " stock content terminology");
    assert.equal(getBusinessNavigationLabel(key, "المنتجات", "المنتجات"), products, key + " navigation must use its page-specific product label");
    assert.equal(getBusinessNavigationLabel(key, "المخزون", "المخزون"), terms.inventoryScreen, key + " navigation must use its separate stock label");
    assert.equal(shouldShowPointOfSale(key), pos !== null, key + " POS visibility");
  }
});

test("custom and unlisted activities fall back to the 36th other-business terminology", () => {
  const custom = getBusinessTerminology("custom");
  assert.equal(custom.sales, "الفواتير");
  assert.equal(custom.pointOfSale, "نقاط البيع");
  assert.equal(custom.customersScreen, "العملاء");
  assert.equal(custom.productsScreen, "المنتجات / الخدمات");
  assert.equal(custom.shiftsScreen, "الورديات");
});


test("custom activity has distinct product and stock navigation labels", () => {
  assert.equal(getBusinessNavigationLabel("custom", "المنتجات", "المنتجات"), "المنتجات / الخدمات");
  assert.equal(getBusinessNavigationLabel("custom", "المخزون", "المخزون"), "حركة المخزون والأرصدة");
  assert.equal(getBusinessNavigationLabel("custom", "الإعدادات", "الإعدادات"), "الإعدادات");
});

test("mobile phone spare-parts activity has dedicated labels and remains distinct from phone retail", () => {
  const terms = getBusinessTerminology("mobile-spare-parts");
  assert.equal(terms.item, "قطعة الغيار");
  assert.equal(terms.items, "قطع الغيار");
  assert.equal(terms.productsScreen, "قطع الغيار والتوافق");
  assert.equal(terms.sales, "فواتير بيع قطع الغيار");
  assert.equal(getBusinessNavigationLabel("mobile-spare-parts", "المخزون", "المخزون"), "أرصدة قطع الغيار وأرقامها وتوافقها");
});
