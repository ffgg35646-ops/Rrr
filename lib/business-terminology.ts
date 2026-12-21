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
  invoiceNumber: "رقم الفاتورة"
};

const TERMINOLOGY_BY_DOMAIN: Record<string, Partial<BusinessTerminology>> = {
  restaurant: {
    customer: "الزبون", customers: "الزبائن", customerSearch: "بحث عن زبون",
    customerList: "قائمة الزبائن", customerName: "اسم الزبون",
    item: "الوجبة", items: "الوجبات", itemName: "اسم الوجبة", invoice: "الأوردر", invoiceNumber: "رقم الأوردر"
  },
  "clothing-commerce": {
    item: "الموديل", items: "الموديلات", itemName: "اسم الموديل", invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  clinic: {
    customer: "المريض", customers: "المرضى", customerSearch: "بحث عن مريض",
    customerList: "قائمة المرضى", customerName: "اسم المريض",
    item: "الخدمة الطبية", items: "الخدمات الطبية", itemName: "اسم الخدمة الطبية", invoice: "إيصال كشف", invoiceNumber: "رقم إيصال الكشف"
  },
  pharmacy: {
    item: "الدواء", items: "الأدوية", itemName: "اسم الدواء", invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  teachers: {
    customer: "الطالب", customers: "الطلاب", customerSearch: "بحث عن طالب",
    customerList: "قائمة الطلاب", customerName: "اسم الطالب",
    item: "المادة أو الحصة", items: "المواد والحصص", itemName: "اسم المادة أو الحصة",
    invoice: "إيصال مصروفات", invoiceNumber: "رقم إيصال المصروفات"
  },
  "driving-school": {
    customer: "المتدرب", customers: "المتدربون", customerSearch: "بحث عن متدرب",
    customerList: "قائمة المتدربين", customerName: "اسم المتدرب",
    item: "الباقة التدريبية", items: "الباقات التدريبية", itemName: "اسم الباقة التدريبية",
    invoice: "إيصال تدريب", invoiceNumber: "رقم إيصال التدريب"
  },
  gym: {
    customer: "المشترك", customers: "المشتركون", customerSearch: "بحث عن مشترك",
    customerList: "قائمة المشتركين", customerName: "اسم المشترك",
    item: "الاشتراك", items: "الاشتراكات", itemName: "اسم الاشتراك", invoice: "إيصال اشتراك", invoiceNumber: "رقم إيصال الاشتراك"
  },
  salon: {
    item: "الخدمة", items: "الخدمات", itemName: "اسم الخدمة", invoice: "إيصال خدمة", invoiceNumber: "رقم إيصال الخدمة"
  },
  "law-office": {
    customer: "الموكل", customers: "الموكلون", customerSearch: "بحث عن موكل",
    customerList: "قائمة الموكلين", customerName: "اسم الموكل",
    item: "القضية", items: "القضايا", itemName: "رقم القضية", invoice: "مطالبة أتعاب", invoiceNumber: "رقم مطالبة الأتعاب"
  },
  "real-estate": {
    customer: "المشتري أو المستأجر", customers: "العملاء", customerSearch: "بحث عن عميل",
    customerList: "قائمة العملاء", customerName: "اسم المشتري أو المستأجر",
    item: "الوحدة", items: "الوحدات", itemName: "رقم الوحدة", invoice: "العقد أو الإيصال", invoiceNumber: "رقم العقد أو الإيصال"
  },
  "flight-booking": {
    customer: "المسافر", customers: "المسافرون", customerSearch: "بحث عن مسافر",
    customerList: "قائمة المسافرين", customerName: "اسم المسافر",
    item: "الرحلة", items: "الرحلات", itemName: "بيانات الرحلة", invoice: "التذكرة", invoiceNumber: "رقم التذكرة"
  },
  farms: {
    customer: "التاجر", customers: "التجار", customerSearch: "بحث عن تاجر",
    customerList: "قائمة التجار", customerName: "اسم التاجر",
    item: "المحصول أو القطيع", items: "المحاصيل والقطعان", itemName: "المحصول أو القطيع",
    invoice: "فاتورة توريد", invoiceNumber: "رقم فاتورة التوريد"
  },
  factories: {
    item: "المنتج والخامة", items: "المنتجات والخامات", itemName: "اسم المنتج أو الخامة",
    invoice: "فاتورة توريد", invoiceNumber: "رقم فاتورة التوريد"
  },
  "mobile-electronics": {
    item: "الجهاز أو الصنف", items: "الأجهزة والأصناف", itemName: "اسم الجهاز أو الصنف",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "home-electrical": {
    item: "الجهاز أو الصنف", itemName: "اسم الجهاز أو الصنف",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "computers-laptops": {
    item: "الجهاز أو الصنف", itemName: "اسم الجهاز أو الصنف",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "watches-accessories": {
    item: "الجهاز أو الصنف", itemName: "اسم الجهاز أو الصنف",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "spare-parts": {
    customer: "العميل أو الورشة", customers: "العملاء والورش",
    customerSearch: "بحث عن عميل أو ورشة", customerList: "قائمة العملاء والورش",
    customerName: "اسم العميل أو الورشة", item: "القطعة", items: "القطع", itemName: "اسم القطعة",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "car-parts": {
    customer: "العميل أو الورشة", customers: "العملاء والورش",
    customerSearch: "بحث عن عميل أو ورشة", customerList: "قائمة العملاء والورش",
    customerName: "اسم العميل أو الورشة", item: "القطعة", itemName: "اسم القطعة",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "motorcycle-parts": {
    customer: "العميل أو الورشة", customers: "العملاء والورش",
    customerSearch: "بحث عن عميل أو ورشة", customerList: "قائمة العملاء والورش",
    customerName: "اسم العميل أو الورشة", item: "القطعة", itemName: "اسم القطعة",
    invoice: "فاتورة بيع", invoiceNumber: "رقم فاتورة البيع"
  },
  "building-materials": {
    customer: "العميل أو المقاول", customers: "العملاء والمقاولون",
    customerSearch: "بحث عن عميل أو مقاول", customerList: "قائمة العملاء والمقاولين",
    customerName: "اسم العميل أو المقاول", item: "الصنف", itemName: "اسم الصنف"
  },
  "tools-hardware": {
    customer: "العميل أو المقاول", customers: "العملاء والمقاولون",
    customerSearch: "بحث عن عميل أو مقاول", customerList: "قائمة العملاء والمقاولين",
    customerName: "اسم العميل أو المقاول", item: "الصنف", itemName: "اسم الصنف"
  },
  "electrical-lighting": {
    customer: "العميل أو المقاول", customers: "العملاء والمقاولون",
    customerSearch: "بحث عن عميل أو مقاول", customerList: "قائمة العملاء والمقاولين",
    customerName: "اسم العميل أو المقاول", item: "الصنف", itemName: "اسم الصنف"
  },
  paints: {
    customer: "العميل أو المقاول", customers: "العملاء والمقاولون",
    customerSearch: "بحث عن عميل أو مقاول", customerList: "قائمة العملاء والمقاولين",
    customerName: "اسم العميل أو المقاول", item: "الصنف", itemName: "اسم الصنف"
  },
  furniture: {
    item: "القطعة", itemName: "اسم القطعة", invoice: "أمر توريد", invoiceNumber: "رقم أمر التوريد"
  }
};

export function getBusinessTerminology(domainKey: string): BusinessTerminology {
  return { ...DEFAULT_TERMINOLOGY, ...(TERMINOLOGY_BY_DOMAIN[domainKey] || {}) };
}

export function getBusinessTerminologyOverrides(domainKey: string): Record<string, string> {
  const terms = getBusinessTerminology(domainKey);
  return {
    "العميل": terms.customer,
    "العملاء": terms.customers,
    "عملاء": terms.customers,
    "عميل": terms.customer,
    "اسم العميل": terms.customerName,
    "اسم عميل": terms.customerName,
    "بحث عن عميل": terms.customerSearch,
    "قائمة العملاء": terms.customerList,
    "المنتج": terms.item,
    "المنتجات": terms.items,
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
