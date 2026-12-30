export type BusinessTerminology = {
  customer: string;
  customers: string;
  customerSearch: string;
  customerList: string;
  customerName: string;
  item: string;
  items: string;
  itemName: string;
  invoice: string;
  invoiceNumber: string;
  sales: string;
  pointOfSale: string | null;
  customersScreen: string;
  productsScreen: string;
  inventoryScreen: string;
  shiftsScreen: string;
};

const DEFAULT_TERMINOLOGY: BusinessTerminology = {
  customer: "العميل",
  customers: "العملاء",
  customerSearch: "بحث عن عميل",
  customerList: "قائمة العملاء",
  customerName: "اسم العميل",
  item: "الصنف",
  items: "الأصناف",
  itemName: "اسم الصنف",
  invoice: "الفاتورة",
  invoiceNumber: "رقم الفاتورة",
  sales: "المبيعات",
  pointOfSale: "نقاط البيع",
  customersScreen: "العملاء",
  productsScreen: "المنتجات / الخدمات",
  inventoryScreen: "حركة المخزون",
  shiftsScreen: "الورديات"
};

type DomainWorkspaceLabels = Pick<BusinessTerminology, "sales" | "pointOfSale" | "customersScreen" | "productsScreen" | "shiftsScreen">;

const WORKSPACE_LABELS_BY_DOMAIN: Record<string, DomainWorkspaceLabels> = {
  shipping: { sales: "الشحنات", pointOfSale: null, customersScreen: "التجار", productsScreen: "الشحنات", shiftsScreen: "ورديات التشغيل" },
  cashier: { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأصناف", shiftsScreen: "ورديات الكاشير" },
  restaurant: { sales: "الطلبات والشيكات", pointOfSale: "كاشير الصالة والتيك أواي", customersScreen: "العملاء", productsScreen: "المنيو والخامات", shiftsScreen: "ورديات التشغيل" },
  "clothing-commerce": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الموديلات والمقاسات", shiftsScreen: "ورديات المحل" },
  clinic: { sales: "مطالبات الكشف", pointOfSale: "الاستقبال", customersScreen: "المرضى", productsScreen: "الخدمات الطبية", shiftsScreen: "مناوبات الأطباء" },
  teachers: { sales: "فواتير الاشتراكات", pointOfSale: "تحصيل الرسوم", customersScreen: "الطلاب وأولياء الأمور", productsScreen: "الحصص والمذكرات", shiftsScreen: "مواعيد المجموعات" },
  supermarket: { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأصناف والباركود", shiftsScreen: "ورديات الكاشير" },
  farms: { sales: "مبيعات المحصول والإنتاج", pointOfSale: "البيع المباشر", customersScreen: "التجار والعملاء", productsScreen: "الأعلاف والمستلزمات", shiftsScreen: "ورديات العمال" },
  factories: { sales: "أوامر البيع والتوريد", pointOfSale: null, customersScreen: "الموزعون والعملاء", productsScreen: "الخامات والمنتج التام", shiftsScreen: "ورديات الإنتاج" },
  pharmacy: { sales: "فواتير الصرف", pointOfSale: "كاشير الصيدلية", customersScreen: "المرضى والعملاء", productsScreen: "الأدوية والتشغيلات", shiftsScreen: "مناوبات الصيادلة" },
  gym: { sales: "فواتير العضويات", pointOfSale: "الكاونتر", customersScreen: "الأعضاء", productsScreen: "الباقات والمكملات", shiftsScreen: "مواعيد المدربين" },
  "real-estate": { sales: "مطالبات الإيجار والأقساط", pointOfSale: null, customersScreen: "المستأجرون والملاك", productsScreen: "الوحدات والعقارات", shiftsScreen: "مواعيد المعاينات" },
  "computer-shop": { sales: "فواتير البيع والصيانة", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأجهزة وقطع الغيار", shiftsScreen: "ورديات المحل" },
  "law-office": { sales: "فواتير الأتعاب", pointOfSale: null, customersScreen: "الموكلون", productsScreen: "القضايا والملفات", shiftsScreen: "مواعيد الجلسات" },
  "spare-parts": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء والورش", productsScreen: "القطع والبدائل", shiftsScreen: "ورديات المحل" },
  salon: { sales: "فواتير الخدمات", pointOfSale: "الكاشير والاستقبال", customersScreen: "الزبائن", productsScreen: "الخدمات ومنتجات العناية", shiftsScreen: "ورديات الحلاقين" },
  "flight-booking": { sales: "حجوزات وتذاكر", pointOfSale: "مكتب الحجز", customersScreen: "المسافرون", productsScreen: "الرحلات والعروض", shiftsScreen: "ورديات الموظفين" },
  "driving-school": { sales: "فواتير الدورات", pointOfSale: "الاستقبال", customersScreen: "المتدربون", productsScreen: "الباقات والحصص", shiftsScreen: "جداول التدريب" },
  "business-management": { sales: "فواتير وعقود", pointOfSale: null, customersScreen: "العملاء والشركات", productsScreen: "الخدمات والأصناف", shiftsScreen: "ورديات العمل" },
  "mobile-electronics": { sales: "فواتير البيع والصيانة", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأجهزة والسيريال", shiftsScreen: "ورديات المحل" },
  "mobile-spare-parts": { sales: "فواتير بيع قطع الغيار", pointOfSale: "كاشير قطع الغيار", customersScreen: "العملاء والفنيون", productsScreen: "قطع الغيار والتوافق", shiftsScreen: "ورديات المحل" },
  "home-electrical": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأصناف والأجهزة", shiftsScreen: "ورديات المحل" },
  "building-materials": { sales: "فواتير التوريد والبيع", pointOfSale: "الكاشير", customersScreen: "المقاولون والعملاء", productsScreen: "الخامات والأطقم", shiftsScreen: "ورديات المخزن" },
  "cosmetics-perfumes": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "المنتجات والعطور", shiftsScreen: "ورديات المحل" },
  "car-parts": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء والميكانيكية", productsScreen: "القطع وأرقامها", shiftsScreen: "ورديات المحل" },
  bookstores: { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء والطلاب", productsScreen: "الكتب والأدوات", shiftsScreen: "ورديات المحل" },
  "computers-laptops": { sales: "فواتير البيع والضمان", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأجهزة والإكسسوارات", shiftsScreen: "ورديات المحل" },
  "electrical-lighting": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "الفنيون والعملاء", productsScreen: "الأسلاك والكشافات", shiftsScreen: "ورديات المحل" },
  "tools-hardware": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "الصنايعية والعملاء", productsScreen: "العدد والخردوات", shiftsScreen: "ورديات المحل" },
  paints: { sales: "فواتير البيع والتلوين", pointOfSale: "الكاشير", customersScreen: "النقاشون والعملاء", productsScreen: "البويات والألوان", shiftsScreen: "ورديات المحل" },
  furniture: { sales: "فواتير البيع والتعاقد", pointOfSale: "المعرض", customersScreen: "العملاء", productsScreen: "الغرف والقطع", shiftsScreen: "ورديات المعرض" },
  "detergents-plastics": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الأصناف والعبوات", shiftsScreen: "ورديات المحل" },
  "toys-gifts": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الألعاب والهدايا", shiftsScreen: "ورديات المحل" },
  "medical-supplies": { sales: "فواتير التوريد والبيع", pointOfSale: "الكاشير", customersScreen: "العيادات والعملاء", productsScreen: "المستلزمات والأجهزة", shiftsScreen: "ورديات المخزن" },
  "agri-supplies": { sales: "فواتير البيع والآجل", pointOfSale: "الكاشير", customersScreen: "المزارعون والعملاء", productsScreen: "الأعلاف والمبيدات", shiftsScreen: "ورديات المخزن" },
  "motorcycle-parts": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء والميكانيكية", productsScreen: "القطع والزيوت", shiftsScreen: "ورديات المحل" },
  "watches-accessories": { sales: "فواتير البيع", pointOfSale: "الكاشير", customersScreen: "العملاء", productsScreen: "الساعات والنظارات", shiftsScreen: "ورديات المحل" },
  "other-business": { sales: "الفواتير", pointOfSale: "نقاط البيع", customersScreen: "العملاء", productsScreen: "المنتجات / الخدمات", shiftsScreen: "الورديات" }
};


type DomainPageLabels = {
  invoiceEntry: string;
  salesReturns: string;
  inventory: string;
};

const DOMAIN_PAGE_LABELS_BY_DOMAIN: Record<string, DomainPageLabels> = {
  shipping: { invoiceEntry: "تسجيل شحنة جديدة", salesReturns: "مرتجعات الشحنات", inventory: "حركة الشحنات وحالاتها" },
  cashier: { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات البيع", inventory: "حركة وأرصدة الأصناف" },
  restaurant: { invoiceEntry: "فتح طلب جديد", salesReturns: "مرتجعات الطلبات", inventory: "أرصدة الخامات وحركتها" },
  "clothing-commerce": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الموديلات", inventory: "أرصدة المقاسات وحركة المخزون" },
  clinic: { invoiceEntry: "تسجيل مطالبة كشف", salesReturns: "تسويات مطالبات الكشف", inventory: "مخزون المستلزمات الطبية" },
  teachers: { invoiceEntry: "إضافة اشتراك طالب", salesReturns: "استرداد رسوم الاشتراكات", inventory: "مخزون المذكرات والمواد التعليمية" },
  supermarket: { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الأصناف", inventory: "حركة وأرصدة الأصناف" },
  farms: { invoiceEntry: "تسجيل بيع محصول", salesReturns: "مرتجعات المحاصيل", inventory: "حركة مخزون الأعلاف والمستلزمات" },
  factories: { invoiceEntry: "إنشاء أمر توريد", salesReturns: "مرتجعات أوامر التوريد", inventory: "أرصدة الخامات والإنتاج التام" },
  pharmacy: { invoiceEntry: "تسجيل فاتورة صرف", salesReturns: "مرتجعات صرف الأدوية", inventory: "حركة مخزون الأدوية والتشغيلات" },
  gym: { invoiceEntry: "إضافة فاتورة عضوية", salesReturns: "تسويات العضويات والاشتراكات", inventory: "مخزون المكملات والأدوات الرياضية" },
  "real-estate": { invoiceEntry: "تسجيل مطالبة إيجار", salesReturns: "تسويات الإيجارات والمطالبات", inventory: "حالة الوحدات والإشغال" },
  "computer-shop": { invoiceEntry: "إصدار فاتورة بيع أو صيانة", salesReturns: "مرتجعات الأجهزة وقطع الغيار", inventory: "حركة مخزون الأجهزة وقطع الغيار" },
  "law-office": { invoiceEntry: "تسجيل مطالبة أتعاب", salesReturns: "تسويات الأتعاب والمطالبات", inventory: "حصر الملفات والمستندات" },
  "spare-parts": { invoiceEntry: "إصدار فاتورة قطع غيار", salesReturns: "مرتجعات قطع الغيار", inventory: "أرصدة قطع الغيار وحركتها" },
  salon: { invoiceEntry: "تسجيل فاتورة خدمة", salesReturns: "تسويات الخدمات", inventory: "مخزون منتجات العناية" },
  "flight-booking": { invoiceEntry: "إنشاء حجز وتذكرة", salesReturns: "إلغاء الحجوزات واسترداد التذاكر", inventory: "توافر الرحلات والمقاعد" },
  "driving-school": { invoiceEntry: "تسجيل اشتراك دورة", salesReturns: "استرداد رسوم الدورات", inventory: "توافر الحصص والمواد التدريبية" },
  "business-management": { invoiceEntry: "إنشاء فاتورة أو عقد", salesReturns: "تسويات العقود والمطالبات", inventory: "حصر أصول ومستلزمات العمل" },
  "mobile-electronics": { invoiceEntry: "إصدار فاتورة بيع أو صيانة", salesReturns: "مرتجعات الأجهزة والإلكترونيات", inventory: "أرصدة الأجهزة والأرقام التسلسلية" },
  "mobile-spare-parts": { invoiceEntry: "إصدار فاتورة بيع قطع غيار", salesReturns: "مرتجعات قطع غيار الموبايلات", inventory: "أرصدة قطع الغيار وأرقامها وتوافقها" },
  "home-electrical": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الأجهزة والأصناف", inventory: "حركة مخزون الأجهزة والأصناف" },
  "building-materials": { invoiceEntry: "إصدار فاتورة توريد أو بيع", salesReturns: "مرتجعات الخامات والأطقم", inventory: "أرصدة الخامات وحركة المخزن" },
  "cosmetics-perfumes": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات مستحضرات التجميل والعطور", inventory: "حركة مخزون المنتجات والعطور" },
  "car-parts": { invoiceEntry: "إصدار فاتورة قطع غيار", salesReturns: "مرتجعات قطع غيار السيارات", inventory: "أرصدة قطع الغيار وأرقامها" },
  bookstores: { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الكتب والأدوات", inventory: "أرصدة الكتب والأدوات المكتبية" },
  "computers-laptops": { invoiceEntry: "إصدار فاتورة بيع وضمان", salesReturns: "مرتجعات أجهزة الكمبيوتر واللابتوب", inventory: "حركة مخزون الأجهزة والإكسسوارات" },
  "electrical-lighting": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الأسلاك والكشافات", inventory: "أرصدة الأسلاك ومستلزمات الإضاءة" },
  "tools-hardware": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات العدد والخردوات", inventory: "حركة مخزون العدد والخردوات" },
  paints: { invoiceEntry: "إصدار فاتورة بيع وتلوين", salesReturns: "مرتجعات الدهانات والألوان", inventory: "أرصدة البويات والألوان" },
  furniture: { invoiceEntry: "إنشاء فاتورة بيع أو تعاقد", salesReturns: "مرتجعات الأثاث والمفروشات", inventory: "حالة مخزون الأثاث والمعروضات" },
  "detergents-plastics": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات المنظفات والعبوات", inventory: "أرصدة المنظفات والعبوات" },
  "toys-gifts": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الألعاب والهدايا", inventory: "حركة مخزون الألعاب والهدايا" },
  "medical-supplies": { invoiceEntry: "إصدار فاتورة توريد أو بيع", salesReturns: "مرتجعات المستلزمات الطبية", inventory: "أرصدة المستلزمات والأجهزة الطبية" },
  "agri-supplies": { invoiceEntry: "تسجيل فاتورة بيع آجل", salesReturns: "مرتجعات الأعلاف والمبيدات", inventory: "حركة مخزون الأعلاف والمبيدات" },
  "motorcycle-parts": { invoiceEntry: "إصدار فاتورة قطع غيار", salesReturns: "مرتجعات قطع غيار الموتوسيكلات", inventory: "أرصدة القطع والزيوت وحركتها" },
  "watches-accessories": { invoiceEntry: "إصدار فاتورة بيع", salesReturns: "مرتجعات الساعات والنظارات", inventory: "حركة مخزون الساعات والنظارات" },
  "other-business": { invoiceEntry: "إضافة فاتورة جديدة", salesReturns: "مرتجعات المبيعات", inventory: "حركة المخزون والأرصدة" }
};

const DOMAIN_PROVIDER_NAVIGATION_LABELS: Record<string, string> = {
  shipping: "المناديب",
  clinic: "الأطباء",
  restaurant: "الشيفات",
  cafe: "الشيفات",
  gym: "المدربون",
  teachers: "المدرسون",
  salon: "الحلاقون",
  "law-office": "المحامون",
  "flight-booking": "شركات الطيران",
  "driving-school": "المدربون",
  playgrounds: "الملاعب",
  "real-estate": "مندوبو المعاينة"
};

const DOMAIN_BOOKING_NAVIGATION_LABELS: Record<string, Record<string, string>> = {
  clinic: {
    "مواعيد الحجوزات": "مواعيد المرضى", "عملاء الحجوزات": "المرضى", "مقدمو الخدمة": "الأطباء",
    "خدمات الحجوزات": "الكشوف والخدمات الطبية", "باقات الحجوزات": "الباقات العلاجية",
    "اشتراكات الحجوزات": "اشتراكات المرضى", "مدفوعات الحجوزات": "مدفوعات المرضى",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد المواعيد", "تقارير الحجوزات": "تقارير العيادة", "إعدادات الحجز": "إعدادات العيادة"
  },
  restaurant: {
    "مواعيد الحجوزات": "جدول حجوزات المطعم", "عملاء الحجوزات": "الزبائن", "مقدمو الخدمة": "الشيفات",
    "خدمات الحجوزات": "الخدمات", "باقات الحجوزات": "باقات الحجوزات", "اشتراكات الحجوزات": "اشتراكات العملاء",
    "مدفوعات الحجوزات": "مدفوعات الحجوزات", "إلغاء واسترداد الحجوزات": "إلغاء واسترداد الحجوزات",
    "تقارير الحجوزات": "تقارير الحجوزات", "إعدادات الحجز": "إعدادات الحجز"
  },
  cafe: {
    "مواعيد الحجوزات": "جدول حجوزات الكافيه", "عملاء الحجوزات": "الزبائن", "مقدمو الخدمة": "الشيفات",
    "خدمات الحجوزات": "الخدمات", "باقات الحجوزات": "باقات الحجوزات", "اشتراكات الحجوزات": "اشتراكات العملاء",
    "مدفوعات الحجوزات": "مدفوعات الحجوزات", "إلغاء واسترداد الحجوزات": "إلغاء واسترداد الحجوزات",
    "تقارير الحجوزات": "تقارير الحجوزات", "إعدادات الحجز": "إعدادات الكافيه"
  },
  teachers: {
    "مواعيد الحجوزات": "جدول الحصص", "عملاء الحجوزات": "الطلاب", "مقدمو الخدمة": "المدرسون",
    "خدمات الحجوزات": "المواد والحصص", "باقات الحجوزات": "الباقات التعليمية",
    "اشتراكات الحجوزات": "اشتراكات الطلاب", "مدفوعات الحجوزات": "مدفوعات الطلاب",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد الحصص", "تقارير الحجوزات": "تقارير التعليم", "إعدادات الحجز": "إعدادات الجدول"
  },
  gym: {
    "مواعيد الحجوزات": "جدول حصص الأعضاء", "عملاء الحجوزات": "الأعضاء", "مقدمو الخدمة": "المدربون",
    "خدمات الحجوزات": "الحصص والخدمات", "باقات الحجوزات": "باقات التدريب",
    "اشتراكات الحجوزات": "اشتراكات الأعضاء", "مدفوعات الحجوزات": "مدفوعات الأعضاء",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد الحصص", "تقارير الحجوزات": "تقارير التدريب", "إعدادات الحجز": "إعدادات الجيم"
  },
  salon: {
    "مواعيد الحجوزات": "جدول حجوزات العملاء", "عملاء الحجوزات": "العملاء", "مقدمو الخدمة": "الحلاقون",
    "خدمات الحجوزات": "الخدمات والأسعار", "باقات الحجوزات": "باقات الخدمات",
    "اشتراكات الحجوزات": "اشتراكات العملاء", "مدفوعات الحجوزات": "مدفوعات العملاء",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد الحجوزات", "تقارير الحجوزات": "تقارير الحجوزات", "إعدادات الحجز": "إعدادات الصالون"
  },
  playgrounds: {
    "مواعيد الحجوزات": "جدول حجوزات الملاعب", "عملاء الحجوزات": "الفرق والعملاء", "مقدمو الخدمة": "الملاعب",
    "خدمات الحجوزات": "أنواع الحجز", "باقات الحجوزات": "باقات الملاعب",
    "اشتراكات الحجوزات": "اشتراكات العملاء", "مدفوعات الحجوزات": "المدفوعات والعربون",
    "إلغاء واسترداد الحجوزات": "الإلغاء والاسترداد", "تقارير الحجوزات": "تقارير الإشغال", "إعدادات الحجز": "إعدادات الملاعب"
  },
  "law-office": {
    "مواعيد الحجوزات": "مواعيد الموكلين والجلسات", "عملاء الحجوزات": "الموكلون", "مقدمو الخدمة": "المحامون",
    "خدمات الحجوزات": "الاستشارات والخدمات القانونية", "باقات الحجوزات": "باقات الاستشارات",
    "اشتراكات الحجوزات": "اتفاقيات الأتعاب", "مدفوعات الحجوزات": "الأتعاب والدفعات",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد المواعيد", "تقارير الحجوزات": "تقارير المكتب", "إعدادات الحجز": "إعدادات المواعيد"
  },
  "flight-booking": {
    "مواعيد الحجوزات": "حجوزات الرحلات", "عملاء الحجوزات": "المسافرون", "مقدمو الخدمة": "شركات الطيران",
    "خدمات الحجوزات": "الرحلات وخدمات السفر", "باقات الحجوزات": "عروض السفر",
    "اشتراكات الحجوزات": "برامج العملاء", "مدفوعات الحجوزات": "مدفوعات الحجوزات",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد التذاكر", "تقارير الحجوزات": "تقارير السفر", "إعدادات الحجز": "إعدادات السفر"
  },
  "driving-school": {
    "مواعيد الحجوزات": "جدول دروس القيادة", "عملاء الحجوزات": "المتدربون", "مقدمو الخدمة": "المدربون",
    "خدمات الحجوزات": "الدروس والاختبارات", "باقات الحجوزات": "باقات التدريب",
    "اشتراكات الحجوزات": "اشتراكات المتدربين", "مدفوعات الحجوزات": "رسوم التدريب",
    "إلغاء واسترداد الحجوزات": "إلغاء واسترداد الدروس", "تقارير الحجوزات": "تقارير التدريب", "إعدادات الحجز": "إعدادات التدريب"
  },
  "real-estate": {
    "مواعيد الحجوزات": "جدول معاينات العملاء", "عملاء الحجوزات": "العملاء", "مقدمو الخدمة": "مندوبو المعاينة",
    "خدمات الحجوزات": "العقارات والوحدات", "باقات الحجوزات": "عروض المعاينة",
    "اشتراكات الحجوزات": "اتفاقيات العملاء", "مدفوعات الحجوزات": "مدفوعات المعاينات",
    "إلغاء واسترداد الحجوزات": "إلغاء المعاينات", "تقارير الحجوزات": "تقارير المعاينات", "إعدادات الحجز": "إعدادات المعاينات"
  }
};

export function getBusinessNavigationLabel(domainKey: string, pageTarget: string, defaultLabel: string): string {
  const terms = getBusinessTerminology(domainKey);
  const pageLabels = DOMAIN_PAGE_LABELS_BY_DOMAIN[domainKey] || DOMAIN_PAGE_LABELS_BY_DOMAIN["other-business"];
  const bookingLabels = DOMAIN_BOOKING_NAVIGATION_LABELS[domainKey] || (domainKey === "cafe" ? DOMAIN_BOOKING_NAVIGATION_LABELS.restaurant : undefined) || {};
  switch (pageTarget) {
    case "مواعيد الحجوزات": return bookingLabels[pageTarget] || "جدول المواعيد";
    case "عملاء الحجوزات": return bookingLabels[pageTarget] || terms.customers;
    case "مقدمو الخدمة": return bookingLabels[pageTarget] || DOMAIN_PROVIDER_NAVIGATION_LABELS[domainKey] || "مقدمو الخدمة";
    case "خدمات الحجوزات": return bookingLabels[pageTarget] || "الخدمات";
    case "باقات الحجوزات": return bookingLabels[pageTarget] || "الباقات";
    case "اشتراكات الحجوزات": return bookingLabels[pageTarget] || "الاشتراكات";
    case "مدفوعات الحجوزات": return bookingLabels[pageTarget] || "مدفوعات الحجوزات";
    case "إلغاء واسترداد الحجوزات": return bookingLabels[pageTarget] || "إلغاء واسترداد الحجوزات";
    case "تقارير الحجوزات": return bookingLabels[pageTarget] || "تقارير الحجوزات";
    case "إعدادات الحجز": return bookingLabels[pageTarget] || "إعدادات الحجز";
    case "إضافة فاتورة": return "إضافة فاتورة";
    case "المبيعات": return "فواتير البيع";
    case "مرتجع مبيعات": return "فاتورة استرجاع";
    case "نقاط البيع": return terms.pointOfSale || defaultLabel;
    case "العملاء": return terms.customersScreen;
    case "الموردون": return "الموردون";
    case "المشتريات": return "فواتير الشراء";
    case "مرتجع مشتريات": return "فاتورة استرجاع شراء";
    case "إضافة طلب شراء": return "إضافة فاتورة شراء";
    case "المنتجات": return terms.productsScreen;
    case "المخزون": return pageLabels.inventory;
    case "الورديات": return terms.shiftsScreen;
    default: return defaultLabel;
  }
}

const VOCABULARY_BY_DOMAIN: Record<string, Partial<BusinessTerminology>> = {
  shipping: { customer: "التاجر", customers: "التجار", customerSearch: "بحث عن تاجر", customerList: "قائمة التجار", customerName: "اسم التاجر", item: "الشحنة", items: "الشحنات", itemName: "رقم التتبع", invoice: "بوليصة الشحن", invoiceNumber: "رقم البوليصة" },
  restaurant: { customer: "الزبون", customers: "الزبائن", customerSearch: "بحث عن زبون", customerList: "قائمة الزبائن", customerName: "اسم الزبون", item: "الوجبة", items: "الوجبات", itemName: "اسم الوجبة", invoice: "الأوردر", invoiceNumber: "رقم الأوردر" },
  "clothing-commerce": { item: "الموديل", items: "الموديلات", itemName: "اسم الموديل", invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع" },
  clinic: { customer: "المريض", customers: "المرضى", customerSearch: "بحث عن مريض", customerList: "قائمة المرضى", customerName: "اسم المريض", item: "الخدمة الطبية", items: "الخدمات الطبية", itemName: "اسم الخدمة الطبية", invoice: "إيصال كشف", invoiceNumber: "رقم إيصال الكشف" },
  pharmacy: { customer: "المريض", customers: "المرضى والعملاء", customerSearch: "بحث عن مريض أو عميل", customerList: "قائمة المرضى والعملاء", customerName: "اسم المريض أو العميل", item: "الدواء", items: "الأدوية", itemName: "اسم الدواء", invoice: "فاتورة صرف", invoiceNumber: "رقم فاتورة الصرف" },
  teachers: { customer: "الطالب", customers: "الطلاب وأولياء الأمور", customerSearch: "بحث عن طالب أو ولي أمر", customerList: "قائمة الطلاب وأولياء الأمور", customerName: "اسم الطالب أو ولي الأمر", item: "الحصة أو المذكرة", items: "الحصص والمذكرات", itemName: "اسم الحصة أو المذكرة", invoice: "إيصال مصروفات", invoiceNumber: "رقم إيصال المصروفات" },
  "driving-school": { customer: "المتدرب", customers: "المتدربون", customerSearch: "بحث عن متدرب", customerList: "قائمة المتدربين", customerName: "اسم المتدرب", item: "الباقة التدريبية", items: "الباقات التدريبية", itemName: "اسم الباقة التدريبية", invoice: "إيصال تدريب", invoiceNumber: "رقم إيصال التدريب" },
  gym: { customer: "المشترك", customers: "الأعضاء", customerSearch: "بحث عن عضو", customerList: "قائمة الأعضاء", customerName: "اسم العضو", item: "الباقة أو المكمل", items: "الباقات والمكملات", itemName: "اسم الباقة أو المكمل", invoice: "إيصال عضوية", invoiceNumber: "رقم إيصال العضوية" },
  salon: { customer: "الزبون", customers: "الزبائن", customerSearch: "بحث عن زبون", customerList: "قائمة الزبائن", customerName: "اسم الزبون", item: "الخدمة", items: "الخدمات", itemName: "اسم الخدمة", invoice: "إيصال خدمة", invoiceNumber: "رقم إيصال الخدمة" },
  "law-office": { customer: "الموكل", customers: "الموكلون", customerSearch: "بحث عن موكل", customerList: "قائمة الموكلين", customerName: "اسم الموكل", item: "القضية", items: "القضايا", itemName: "رقم القضية", invoice: "مطالبة أتعاب", invoiceNumber: "رقم مطالبة الأتعاب" },
  "real-estate": { customer: "المستأجر أو المالك", customers: "المستأجرون والملاك", customerSearch: "بحث عن مستأجر أو مالك", customerList: "قائمة المستأجرين والملاك", customerName: "اسم المستأجر أو المالك", item: "الوحدة العقارية", items: "الوحدات والعقارات", itemName: "رقم الوحدة", invoice: "مطالبة إيجار", invoiceNumber: "رقم المطالبة" },
  "flight-booking": { customer: "المسافر", customers: "المسافرون", customerSearch: "بحث عن مسافر", customerList: "قائمة المسافرين", customerName: "اسم المسافر", item: "الرحلة", items: "الرحلات", itemName: "بيانات الرحلة", invoice: "التذكرة", invoiceNumber: "رقم التذكرة" },
  farms: { customer: "التاجر", customers: "التجار والعملاء", customerSearch: "بحث عن تاجر أو عميل", customerList: "قائمة التجار والعملاء", customerName: "اسم التاجر أو العميل", item: "المحصول أو المستلزم", items: "المحاصيل والمستلزمات", itemName: "اسم المحصول أو المستلزم", invoice: "فاتورة توريد", invoiceNumber: "رقم فاتورة التوريد" },
  factories: { customer: "الموزع", customers: "الموزعون والعملاء", customerSearch: "بحث عن موزع أو عميل", customerList: "قائمة الموزعين والعملاء", customerName: "اسم الموزع أو العميل", item: "المنتج أو الخامة", items: "المنتجات والخامات", itemName: "اسم المنتج أو الخامة", invoice: "أمر توريد", invoiceNumber: "رقم أمر التوريد" },
  "mobile-electronics": { item: "الجهاز", items: "الأجهزة", itemName: "اسم الجهاز", invoice: "فاتورة بيع وصيانة", invoiceNumber: "رقم فاتورة البيع أو الصيانة" },
  "mobile-spare-parts": { item: "قطعة الغيار", items: "قطع الغيار", itemName: "اسم قطعة الغيار", invoice: "فاتورة بيع قطع غيار", invoiceNumber: "رقم فاتورة قطع الغيار" },
  "home-electrical": { item: "الجهاز أو الصنف", items: "الأصناف والأجهزة", itemName: "اسم الجهاز أو الصنف" },
  "computers-laptops": { item: "الجهاز", items: "الأجهزة", itemName: "اسم الجهاز", invoice: "فاتورة بيع وضمان", invoiceNumber: "رقم فاتورة البيع والضمان" },
  "watches-accessories": { item: "الساعة أو النظارة", items: "الساعات والنظارات", itemName: "اسم الساعة أو النظارة" },
  "spare-parts": { customer: "العميل أو الورشة", customers: "العملاء والورش", customerSearch: "بحث عن عميل أو ورشة", customerList: "قائمة العملاء والورش", customerName: "اسم العميل أو الورشة", item: "القطعة", items: "القطع والبدائل", itemName: "اسم القطعة" },
  "car-parts": { customer: "العميل أو الميكانيكي", customers: "العملاء والميكانيكية", customerSearch: "بحث عن عميل أو ميكانيكي", customerList: "قائمة العملاء والميكانيكية", customerName: "اسم العميل أو الميكانيكي", item: "قطعة الغيار", items: "قطع الغيار", itemName: "اسم قطعة الغيار" },
  "motorcycle-parts": { customer: "العميل أو الميكانيكي", customers: "العملاء والميكانيكية", customerSearch: "بحث عن عميل أو ميكانيكي", customerList: "قائمة العملاء والميكانيكية", customerName: "اسم العميل أو الميكانيكي", item: "قطعة الغيار", items: "القطع والزيوت", itemName: "اسم القطعة أو الزيت" },
  "building-materials": { customer: "المقاول أو العميل", customers: "المقاولون والعملاء", customerSearch: "بحث عن مقاول أو عميل", customerList: "قائمة المقاولين والعملاء", customerName: "اسم المقاول أو العميل", item: "الخامة أو الطقم", items: "الخامات والأطقم", itemName: "اسم الخامة أو الطقم" },
  "tools-hardware": { customer: "الصنايعي أو العميل", customers: "الصنايعية والعملاء", customerSearch: "بحث عن صنايعي أو عميل", customerList: "قائمة الصنايعية والعملاء", customerName: "اسم الصنايعي أو العميل", item: "العدة", items: "العدد والخردوات", itemName: "اسم العدة" },
  "electrical-lighting": { customer: "الفني أو العميل", customers: "الفنيون والعملاء", customerSearch: "بحث عن فني أو عميل", customerList: "قائمة الفنيين والعملاء", customerName: "اسم الفني أو العميل", item: "الصنف الكهربائي", items: "الأسلاك والكشافات", itemName: "اسم الصنف الكهربائي" },
  paints: { customer: "النقاش أو العميل", customers: "النقاشون والعملاء", customerSearch: "بحث عن نقاش أو عميل", customerList: "قائمة النقاشين والعملاء", customerName: "اسم النقاش أو العميل", item: "البوية أو اللون", items: "البويات والألوان", itemName: "اسم البوية أو اللون" },
  furniture: { item: "القطعة", items: "الغرف والقطع", itemName: "اسم القطعة", invoice: "فاتورة تعاقد", invoiceNumber: "رقم فاتورة التعاقد" },
  "medical-supplies": { customer: "العيادة أو العميل", customers: "العيادات والعملاء", customerSearch: "بحث عن عيادة أو عميل", customerList: "قائمة العيادات والعملاء", customerName: "اسم العيادة أو العميل", item: "المستلزم الطبي", items: "المستلزمات والأجهزة", itemName: "اسم المستلزم أو الجهاز" },
  "agri-supplies": { customer: "المزارع أو العميل", customers: "المزارعون والعملاء", customerSearch: "بحث عن مزارع أو عميل", customerList: "قائمة المزارعين والعملاء", customerName: "اسم المزارع أو العميل", item: "العلف أو المبيد", items: "الأعلاف والمبيدات", itemName: "اسم العلف أو المبيد" },
  "business-management": { customer: "العميل أو الشركة", customers: "العملاء والشركات", customerSearch: "بحث عن عميل أو شركة", customerList: "قائمة العملاء والشركات", customerName: "اسم العميل أو الشركة", item: "الخدمة أو الصنف", items: "الخدمات والأصناف", itemName: "اسم الخدمة أو الصنف" }
};

export function getBusinessTerminology(domainKey: string): BusinessTerminology {
  const fallbackDomain = WORKSPACE_LABELS_BY_DOMAIN["other-business"];
  return {
    ...DEFAULT_TERMINOLOGY,
    ...(VOCABULARY_BY_DOMAIN[domainKey] || {}),
    ...(WORKSPACE_LABELS_BY_DOMAIN[domainKey] || fallbackDomain),
    inventoryScreen: (DOMAIN_PAGE_LABELS_BY_DOMAIN[domainKey] || DOMAIN_PAGE_LABELS_BY_DOMAIN["other-business"]).inventory
  };
}

export function getBusinessTerminologyOverrides(domainKey: string): Record<string, string> {
  const terms = getBusinessTerminology(domainKey);
  return {
    "المبيعات": terms.sales,
    "نقاط البيع": terms.pointOfSale || "نقاط البيع",
    "الكاشير": terms.pointOfSale || "الكاشير",
    "العملاء": terms.customersScreen,
    "الموردون": getBusinessNavigationLabel(domainKey, "الموردون", "الموردون"),
    "المنتجات": terms.productsScreen,
    "المخزون": terms.inventoryScreen,
    "الورديات": terms.shiftsScreen,
    "العميل": terms.customer,
    "عميل": terms.customer,
    "عملاء": terms.customers,
    "اسم العميل": terms.customerName,
    "اسم عميل": terms.customerName,
    "بحث عن عميل": terms.customerSearch,
    "قائمة العملاء": terms.customerList,
    "المنتج": terms.item,
    "المنتجات والاصناف": terms.items,
    "اسم المنتج": terms.itemName,
    "الصنف": terms.item,
    "الأصناف": terms.items,
    "اسم الصنف": terms.itemName,
    "الفاتورة": terms.invoice,
    "فاتورة": terms.invoice,
    "رقم الفاتورة": terms.invoiceNumber,
    "الاسم *": terms.customerName + " *",
    "اسم العميل *": terms.customerName + " *",
    "إضافة عميل": "إضافة " + terms.customer,
    "إضافة مريض": "إضافة " + terms.customer,
    "إضافة طالب": "إضافة " + terms.customer,
    "إضافة زبون": "إضافة " + terms.customer
  };
}

export function shouldShowPointOfSale(domainKey: string): boolean {
  return getBusinessTerminology(domainKey).pointOfSale !== null;
}
