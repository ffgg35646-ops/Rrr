"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import { printDocument, saveDocumentPdf } from "@/lib/desktop-print";
import { createInvoicePdf } from "@/lib/invoice-pdf";
import { formatMoney, getPartyBranchBalance, isPartyAvailableInBranch, type Party, type ShopSnapshot } from "@/lib/shop-data";
import { buildBusinessSystemReport } from "@/lib/business-system-reports";
import { buildBookingCalendarWeek, buildRecurringBookingDates, calculateBookingOccupancy, findBookingSlotIssue, normalizeBookingServiceName, findBookingServiceByName, isBookingServiceAvailable, mergeBookingRecords, type BookingOccupancyResource, type BookingScheduleDefinition, type BookingScheduleRecord, type BookingScheduleSettings } from "@/lib/booking-workflow";
import { getSpecializedWorkflowActions, getSpecializedWorkflowNextStep, type WorkflowAction } from "@/lib/business-workflow-actions";
import { getPackageAvailableCredit, getPackageEntitlementCount, getPackagePrepaidBalance, getPackageValidityDays, hasSufficientPackageCredit, isPackageAvailable } from "@/lib/package-sales";
import { getBusinessDomainSourceKey } from "@/lib/business-domain";
import CommerceOperationsScreen from "@/components/clothing-commerce-screen";
import ErpModal from "@/components/erp-modal";

type Field = { key: string; label: string; type?: string; options?: string[] };
type Module = { key: string; label: string };
type System = { key: string; name: string; english: string; description: string; modules: Module[]; fields: Field[]; note?: string };
type RecordRow = Record<string, unknown> & { id: string; name?: unknown; status?: unknown };

function parseBookingWorkingDays(value: unknown): string[] {
  const raw = String(value || "").trim();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((day) => String(day).trim()).filter(Boolean);
  } catch {}
  return raw.split(/[،,\s\n]+/).map((day) => day.trim()).filter(Boolean);
}

const moduleNames = (labels: string[]): Module[] => labels.map((label, index) => ({
  key: "module-" + String(index + 1).padStart(2, "0"),
  label
}));


const f = (key: string, label: string, type?: string, options?: string[]): Field => ({ key, label, type, options });

const systems: System[] = [
  { key: "clinic", name: "نظام إدارة العيادات", english: "Clinic Management", description: "إدارة المرضى والزيارات والخدمات الطبية ومواعيد الأطباء.", modules: moduleNames(["لوحة تحكم العيادة","المرضى والملفات الطبية","الأطباء والتخصصات","حجز المواعيد والاستقبال","الكشف والتشخيص","الروشتات الطبية","التحاليل والأشعة","الفواتير والتحصيل","التأمين الطبي","التقارير الطبية والمالية"]), fields: [{key:"code",label:"كود الملف"},{key:"name",label:"اسم المريض"},{key:"phone",label:"الهاتف",type:"tel"},{key:"date",label:"التاريخ",type:"date"},{key:"doctor",label:"الطبيب"},{key:"specialty",label:"التخصص"},{key:"service",label:"الخدمة"},{key:"amount",label:"القيمة",type:"number"},{key:"status",label:"الحالة",options:["جديد","مؤكد","تم","ملغي","مدفوع","غير مدفوع"]},{key:"notes",label:"ملاحظات"}] },
  { key: "pharmacy", name: "نظام إدارة الصيدليات", english: "Pharmacy Management", description: "إدارة الأدوية والمخزون والمبيعات والمشتريات والصلاحية.", modules: moduleNames(["لوحة تحكم الصيدلية","الأدوية والتصنيفات","الباركود والبيع السريع","المخزون والتشغيلات","تواريخ الصلاحية والتنبيهات","المشتريات والموردون","المرتجعات","الوصفات الطبية","الخزينة والحسابات","تقارير المبيعات والأرباح"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الدواء/الصنف"},{key:"barcode",label:"الباركود"},{key:"category",label:"التصنيف"},{key:"quantity",label:"الكمية",type:"number"},{key:"expiry",label:"تاريخ الصلاحية",type:"date"},{key:"cost",label:"سعر التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"supplier",label:"المورد"},{key:"status",label:"الحالة",options:["متاح","قارب على الانتهاء","منتهي","موقوف"]}] },
  { key: "gym", name: "نظام إدارة الجيمات", english: "Gym Management", description: "إدارة الأعضاء والاشتراكات والمدربين والحضور والخدمات.", modules: moduleNames(["لوحة تحكم الجيم","الأعضاء والاشتراكات","الباقات والأسعار","تجديد وتجميد الاشتراكات","الحضور والانصراف","المدربون والجداول","برامج التدريب","القياسات والمتابعة","المبيعات والخدمات","الخزينة والتقارير"]), fields: [{key:"code",label:"كود العضوية"},{key:"name",label:"اسم العضو"},{key:"phone",label:"الهاتف",type:"tel"},{key:"plan",label:"الباقة"},{key:"trainer",label:"المدرب"},{key:"startDate",label:"بداية الاشتراك",type:"date"},{key:"endDate",label:"نهاية الاشتراك",type:"date"},{key:"amount",label:"قيمة الاشتراك",type:"number"},{key:"status",label:"الحالة",options:["نشط","موقوف","مجمد","منتهي"]}] },
  { key: "real-estate", name: "نظام إدارة العقارات", english: "Real Estate Management", description: "إدارة العقارات والوحدات والملاك والعملاء والإيجارات والبيع.", modules: moduleNames(["لوحة العقارات","العقارات والوحدات","الملاك والعملاء","عقود الإيجار والبيع","الأقساط والتحصيل","العمولات والوسطاء","الصيانة والبلاغات","المصروفات والإيرادات","المستندات والمرفقات","تقارير الإشغال والتحصيل"]), fields: [{key:"code",label:"كود العقار/العقد"},{key:"name",label:"اسم العميل/المالك"},{key:"phone",label:"الهاتف",type:"tel"},{key:"property",label:"العقار"},{key:"unit",label:"رقم الوحدة"},{key:"contractDate",label:"تاريخ العقد",type:"date"},{key:"dueDate",label:"موعد الاستحقاق",type:"date"},{key:"amount",label:"القيمة",type:"number"},{key:"status",label:"الحالة",options:["متاح","مؤجر","مباع","نشط","منتهي","متأخر"]}] },
  { key: "computer-shop", name: "نظام إدارة محلات الكمبيوتر", english: "Computer Shop Management", description: "إدارة أجهزة الكمبيوتر وقطع الغيار والتجميعات والمبيعات والضمان.", modules: moduleNames(["لوحة المحل","الأجهزة وقطع الكمبيوتر","التجميعات والمكونات","الأرقام التسلسلية","المخزون والباركود","المبيعات والمشتريات","الضمان والصيانة","طلبات الصيانة","الموردون والعملاء","الأرباح والتقارير","مرتجعات المبيعات"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الجهاز/القطعة"},{key:"serial",label:"الرقم التسلسلي"},{key:"category",label:"التصنيف"},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"warrantyEnd",label:"نهاية الضمان",type:"date"},{key:"customer",label:"العميل"},{key:"status",label:"الحالة",options:["متاح","مباع","تحت الصيانة","داخل الضمان","خارج الضمان"]}] },
  { key: "law-office", name: "نظام إدارة مكاتب المحاماة", english: "Law Office Management", description: "إدارة الموكلين والقضايا والجلسات والمستندات والأتعاب.", modules: moduleNames(["لوحة المكتب","الموكلون والعملاء","القضايا والملفات","المحاكم والدوائر","الجلسات والمواعيد","المهام والتكليفات","المحامون وفريق العمل","المستندات والمذكرات","الأتعاب والمصروفات","التنبيهات والتقارير"]), fields: [{key:"caseNo",label:"رقم القضية"},{key:"name",label:"اسم الموكل"},{key:"phone",label:"الهاتف",type:"tel"},{key:"court",label:"المحكمة"},{key:"caseType",label:"نوع القضية"},{key:"lawyer",label:"المحامي المسؤول"},{key:"nextSession",label:"الجلسة القادمة",type:"date"},{key:"amount",label:"الأتعاب/المصروفات",type:"number"},{key:"status",label:"الحالة",options:["جديدة","منظورة","مؤجلة","تم الحكم","مغلقة"]}] },
  { key: "spare-parts", name: "نظام إدارة قطع الغيار", english: "Spare Parts Management", description: "إدارة قطع الغيار وأرقامها وتوافقها مع الموديلات والمخازن.", modules: moduleNames(["لوحة قطع الغيار","الأصناف وأرقام القطع","الماركات والموديلات","توافق القطع مع المركبات","المخازن والرفوف","الباركود والجرد","المبيعات والمشتريات","الموردون والعملاء","المرتجعات والضمان","تقارير الحركة والأرباح"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم قطعة الغيار"},{key:"partNo",label:"رقم القطعة"},{key:"brand",label:"الماركة"},{key:"vehicle",label:"السيارة/الموديل"},{key:"shelf",label:"المخزن/الرف"},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"status",label:"الحالة",options:["متاح","غير متاح","محجوز","مرتجع"]}] },
  { key: "mobile-spare-parts", name: "نظام إدارة قطع غيار الموبايلات", english: "Mobile Phone Spare Parts Management", description: "إدارة قطع غيار الهواتف وأرقام القطع والماركات والموديلات والتوافق والمخزون والضمان.", modules: moduleNames(["لوحة قطع غيار الموبايلات","الأصناف وأرقام القطع","ماركات وموديلات الموبايلات","توافق القطع مع الموديلات","الألوان والجودة والدرجات","المخازن والرفوف","الباركود والجرد","المبيعات والمشتريات","الموردون والعملاء","المرتجعات والضمان والتقارير"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم قطعة الغيار"},{key:"barcode",label:"الباركود"},{key:"partNo",label:"رقم القطعة"},{key:"category",label:"التصنيف"},{key:"brand",label:"ماركة الموبايل"},{key:"model",label:"موديل الموبايل"},{key:"compatibility",label:"الموديلات المتوافقة"},{key:"color",label:"اللون"},{key:"quality",label:"الجودة/الدرجة",options:["أصلي","OEM","درجة أولى","تجاري"]},{key:"shelf",label:"المخزن/الرف"},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"سعر الشراء",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"warranty",label:"مدة الضمان"},{key:"status",label:"الحالة",options:["متاح","غير متاح","محجوز","مرتجع","تحت الفحص"]}] },
  { key: "salon", name: "نظام إدارة صالونات الحلاقة", english: "Salon & Barbershop Management", description: "إدارة الحجوزات والعملاء والحلاقين والخدمات والعمولات.", modules: moduleNames(["لوحة الصالون","العملاء وسجل الزيارات","الحجوزات والمواعيد","الحلاقون والموظفون","الخدمات والأسعار","الطوابير وتنظيم الدور","العمولات والمكافآت","الباقات والاشتراكات","المبيعات والمصروفات","تقارير الأداء والإيرادات"]), fields: [{key:"name",label:"اسم العميل"},{key:"phone",label:"الهاتف",type:"tel"},{key:"service",label:"الخدمة"},{key:"employee",label:"الحلاق/الموظف"},{key:"date",label:"التاريخ",type:"date"},{key:"time",label:"الوقت",type:"time"},{key:"duration",label:"المدة بالدقائق",type:"number"},{key:"amount",label:"السعر",type:"number"},{key:"status",label:"الحالة",options:["محجوز","مؤكد","تم","لم يحضر","ملغي"]}] },
  { key: "flight-booking", name: "نظام إدارة حجز الطيران", english: "Flight Booking Management", description: "إدارة طلبات السفر والمسافرين والحجوزات والتذاكر ومتابعتها.", note: "إدارة ملفات العملاء والحجوزات تعمل دون إنترنت. البحث الحي عن الرحلات وتأكيد المقاعد وإصدار التذاكر يتطلب اتصالًا بمزود حجز أو شركة طيران.", modules: moduleNames(["لوحة الحجوزات","العملاء والمسافرون","طلبات وعروض السفر","الحجوزات ومسارات الرحلات","بيانات التذاكر","التعديلات والإلغاءات","المدفوعات والعمولات","الموردون وشركات الطيران","ملفات السفر والمستندات","تقارير الحجوزات والمبيعات"]), fields: [{key:"bookingNo",label:"رقم الحجز"},{key:"passenger",label:"اسم المسافر"},{key:"phone",label:"الهاتف",type:"tel"},{key:"route",label:"مسار الرحلة"},{key:"travelDate",label:"تاريخ السفر",type:"date"},{key:"airline",label:"شركة الطيران"},{key:"ticketNo",label:"رقم التذكرة"},{key:"amount",label:"القيمة",type:"number"},{key:"status",label:"الحالة",options:["طلب جديد","عرض سعر","مؤكد","صدر","ملغي","مسترد"]}] },
  { key: "driving-school", name: "نظام إدارة مدارس تعليم القيادة", english: "Driving School Management", description: "إدارة المتدربين والمدربين والمركبات والدروس والاختبارات.", modules: moduleNames(["لوحة المدرسة","المتدربون والتسجيل","المدربون","المركبات والفحص","جدولة الدروس العملية","الدروس النظرية","الحضور وساعات التدريب","الاختبارات والتقييم","الرسوم والمدفوعات","التقارير وشهادات الإتمام"]), fields: [{key:"code",label:"كود المتدرب"},{key:"name",label:"اسم المتدرب"},{key:"phone",label:"الهاتف",type:"tel"},{key:"instructor",label:"المدرب"},{key:"vehicle",label:"المركبة"},{key:"lessonDate",label:"تاريخ الدرس",type:"date"},{key:"hours",label:"ساعات التدريب",type:"number"},{key:"amount",label:"الرسوم",type:"number"},{key:"status",label:"الحالة",options:["مسجل","قيد التدريب","جاهز للاختبار","ناجح","راسب","مكتمل"]}] },
  { key: "restaurant", name: "نظام إدارة المطاعم", english: "Restaurant Management", description: "إدارة الطاولات والطلبات والتوصيل والمطبخ والمخزون والمشتريات والحسابات.", modules: moduleNames(["لوحة تحكم المطعم","الطاولات والصالات","قائمة الطعام","طلبات داخل المطعم","طلبات التوصيل والاستلام","تجهيزات المطبخ","المشتريات والموردون","المخزون والخامات","الخزينة والمصروفات","تقارير المطعم"]), fields: [{key:"orderNo",label:"رقم الطلب"},{key:"itemCode",label:"كود الصنف"},{key:"itemName",label:"اسم الصنف"},{key:"quantity",label:"الكمية",type:"number"},{key:"total",label:"الإجمالي",type:"number"},{key:"status",label:"الحالة",options:["جديد","قيد التجهيز","جاهز","تم التسليم","ملغي"]}] },
  { key: "clothing-commerce", name: "نظام إدارة الملابس", english: "Clothing Management", description: "إدارة الملابس والمقاسات والألوان والمخزون والمبيعات والمرتجعات.", modules: moduleNames(["لوحة نشاط الملابس","الأصناف والموديلات","الألوان والمقاسات","المخزون والباركود","المبيعات والمرتجعات","الموردون والمشتريات","العروض والخصومات","تقارير النشاط"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الصنف"},{key:"barcode",label:"الباركود"},{key:"size",label:"المقاس"},{key:"color",label:"اللون"},{key:"quantity",label:"الكمية",type:"number"},{key:"price",label:"سعر البيع",type:"number"}] },
  { key: "teachers", name: "نظام إدارة المدرسين", english: "Teachers Management", description: "إدارة المدرسين والمواد والصفوف والجداول والحضور والمستحقات.", modules: moduleNames(["لوحة المدرسين","بيانات المدرسين","المواد والتخصصات","الصفوف والمجموعات","الجداول والحصص","الحضور والغياب","الرواتب والمستحقات","التقارير"]), fields: [{key:"teacherNo",label:"كود المدرس"},{key:"name",label:"اسم المدرس"},{key:"phone",label:"الهاتف",type:"tel"},{key:"subject",label:"المادة/التخصص"},{key:"className",label:"الصف/المجموعة"},{key:"date",label:"التاريخ",type:"date"},{key:"status",label:"الحالة",options:["نشط","موقوف","إجازة"]}] },
  { key: "supermarket", name: "نظام إدارة السوبر ماركت", english: "Supermarket Management", description: "إدارة الأصناف والباركود والمخزون والموردين والمبيعات والمشتريات والصلاحية.", modules: moduleNames(["لوحة السوبر ماركت","الأصناف والباركود","الأقسام والتصنيفات","الموردون","المخزون والجرد","المشتريات","المبيعات ونقاط البيع","تواريخ الصلاحية","المصروفات","التقارير"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الصنف"},{key:"barcode",label:"الباركود"},{key:"category",label:"التصنيف"},{key:"quantity",label:"الكمية",type:"number"},{key:"unit",label:"الوحدة"},{key:"cost",label:"التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"expiry",label:"تاريخ الصلاحية",type:"date"},{key:"status",label:"الحالة",options:["متاح","قارب على الانتهاء","منتهي","موقوف"]}] },
  { key: "farms", name: "نظام إدارة المزارع", english: "Farm Management", description: "إدارة الأراضي والمحاصيل ودورات الزراعة والري والمستلزمات والحصاد والعمالة.", modules: moduleNames(["لوحة المزرعة","الأراضي والحقول","المحاصيل","دورات الزراعة والعمليات","الري والتسميد","المستلزمات الزراعية","الحصاد والإنتاج","المبيعات والمشتريات","العمالة والمصروفات","التقارير"]), fields: [{key:"code",label:"الكود"},{key:"name",label:"الاسم"},{key:"field",label:"الحقل/الأرض"},{key:"crop",label:"المحصول"},{key:"area",label:"المساحة"},{key:"date",label:"التاريخ",type:"date"},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"التكلفة",type:"number"},{key:"status",label:"الحالة",options:["مخطط","قيد التنفيذ","مكتمل","مؤجل"]}] },
  { key: "factories", name: "نظام إدارة المصانع", english: "Factory Management", description: "إدارة المنتجات والخامات وأوامر التصنيع ومراحل الإنتاج والجودة والصيانة والتكاليف.", modules: moduleNames(["لوحة المصنع","المنتجات وخطوط الإنتاج","الخامات والمواد الخام","أوامر التصنيع","مراحل الإنتاج والتشغيل","الجودة والفحص","الصيانة والأعطال","المخازن","الورديات والعمالة","التكاليف والتقارير"]), fields: [{key:"code",label:"الكود"},{key:"name",label:"المنتج/الخامة"},{key:"quantity",label:"الكمية",type:"number"},{key:"unit",label:"الوحدة"},{key:"productionOrder",label:"أمر التصنيع"},{key:"line",label:"خط الإنتاج"},{key:"date",label:"التاريخ",type:"date"},{key:"cost",label:"التكلفة",type:"number"},{key:"status",label:"الحالة",options:["جديد","قيد التشغيل","مكتمل","موقوف","مرفوض"]}] },
  { key: "fruits-vegetables", name: "نظام إدارة الفواكه والخضروات", english: "Fruits & Vegetables Management", description: "إدارة الفواكه والخضروات والأصناف الموسمية والأوزان والمخزون والتالف والمبيعات والمشتريات.", modules: moduleNames(["لوحة نشاط الفواكه والخضروات","الأصناف والأنواع","الأوزان ووحدات البيع","المخزون والجرد","المشتريات والموردون","المبيعات ونقاط البيع","التالف والفاقد","الأسعار والعروض","الخزينة والمصروفات","تقارير النشاط"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الصنف"},{key:"category",label:"النوع/التصنيف"},{key:"variety",label:"الصنف/النوع الفرعي"},{key:"unit",label:"وحدة البيع",options:["كيلو","جرام","صندوق","كرتونة","قطعة"]},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"سعر الشراء",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"waste",label:"التالف/الفاقد",type:"number"},{key:"supplier",label:"المورد"},{key:"status",label:"الحالة",options:["متاح","قارب على التلف","تالف","موقوف"]}] },
  { key: "treasury-photography", name: "نظام إدارة الطباعة والتصوير", english: "Printing & Photography Management", description: "إدارة خدمات الطباعة والتصوير والعملاء والطلبات والحجوزات وتسليم المطبوعات والصور.", modules: moduleNames(["لوحة النشاط","الخزينة والأرصدة","سندات القبض والصرف","الحركات والتحويلات المالية","العملاء","خدمات وباقات التصوير","حجوزات وجلسات التصوير","المصورون والاستوديوهات","الصور والملفات والتسليم","تقارير الإيرادات والمصروفات"]), fields: [{key:"code",label:"رقم العملية/الحجز"},{key:"name",label:"اسم العميل"},{key:"phone",label:"هاتف العميل",type:"tel"},{key:"service",label:"خدمة التصوير"},{key:"photographer",label:"المصور"},{key:"date",label:"التاريخ",type:"date"},{key:"time",label:"الوقت",type:"time"},{key:"amount",label:"القيمة",type:"number"},{key:"paid",label:"المدفوع",type:"number"},{key:"paymentType",label:"نوع الحركة",options:["قبض","صرف","تحويل","حجز تصوير"]},{key:"status",label:"الحالة",options:["جديد","مؤكد","تم التصوير","تم التسليم","ملغي"]},{key:"notes",label:"ملاحظات"}] },
  { key: "commerce-operations", name: "إدارة التجارة والتشغيل", english: "Commerce Operations", description: "إدارة التوصيل والشحن والمسوقين والولاء والعروض وخدمة العملاء وتسويات التشغيل.", modules: moduleNames(["لوحة متابعة التجارة والتشغيل","مناديب التوصيل","شركات الشحن","المحافظات والمدن والمناطق","طلبات التوصيل والشحن","تسويات مناديب التوصيل","تسويات شركات الشحن","المسوقون بالعمولة","أهداف المسوقين على الأصناف","تسوية عمولات المسوقين","حركات نقاط الولاء","العروض والخصومات والبونص","كوبونات الخصم","شرائح الأسعار حسب الكمية","الشركات المنتجة","شكاوى وخدمة العملاء","متابعة العميل بعد الطلب","الأصناف الراكدة والنافدة","الجرد الجزئي والكلي","توزيع تكاليف المشتريات","مشتريات الموظفين وخصوماتهم","المنتجات المفضلة للموردين","طلبات استبدال الأصناف","تجميعات المنتجات"]), fields: [{key:"name",label:"الاسم"},{key:"code",label:"الكود"},{key:"date",label:"التاريخ",type:"date"},{key:"status",label:"الحالة"}] },
  { key: "shipping", name: "نظام إدارة الشحن", english: "Shipping Management", description: "إدارة دورة الشحنة من التسجيل والاستلام والتوزيع والتسليم حتى التحصيل وتسوية حساب التاجر.", modules: moduleNames(["لوحة المتابعة","الشحنات","التوزيع على المناديب","المخزن والمرتجعات","التحصيل والتسويات","التجار","المناطق وتعريفة الشحن","المناديب","التقارير","تعريفات التجار الخاصة","الشكاوى"]), fields: [f("trackingNo","رقم التتبع"),f("merchant","التاجر"),f("recipient","المستلم"),f("recipientPhone","موبايل المستلم","tel"),f("region","المنطقة"),f("collectionAmount","مبلغ التحصيل","number"),f("shippingFee","رسوم الشحن","number"),f("courier","المندوب"),f("status","الحالة")] },
  { key: "custom-bookings", name: "الحجوزات", english: "Bookings", description: "إدارة إعدادات الحجز والعملاء والموارد والخدمات والمواعيد والاشتراكات والتحصيل.", modules: moduleNames(["ملخص الحجوزات","إعدادات الحجز","العملاء","الموارد ومقدمو الخدمة","الخدمات والأسعار","جدول الحجوزات","الباقات","المدفوعات والعربون","الإلغاء والاسترداد","تقارير الحجوزات","اشتراكات العملاء"]), fields: [f("customer","اسم العميل"),f("phone","الهاتف","tel"),f("service","الخدمة"),f("description","وصف الحجز","textarea"),f("date","تاريخ الحجز","date"),f("time","وقت الحجز","time"),f("duration","المدة بالدقائق","number"),f("price","السعر","number"),f("discount","الخصم","number"),f("paid","المدفوع","number"),f("total","إجمالي الخدمة","number"),f("invoiceTotal","إجمالي الفاتورة","number"),f("remaining","المتبقي","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل","محفظة"]),f("status","الحالة","select",["مبدئي","مؤكد","حضر","منتهي","مؤجل","ملغي","لم يحضر"])] },
  { key: "playgrounds", name: "نظام إدارة الملاعب", english: "Sports Facilities Management", description: "إدارة الملاعب والحجوزات الرياضية والعملاء والموارد والخدمات والباقات والتحصيل، مع جميع صفحات إدارة النشاط.", modules: moduleNames(["لوحة إدارة الملاعب","إعدادات الحجز وساعات العمل","العملاء والفرق","الملاعب والملاعب الفرعية","أنواع الحجز والأسعار","جدول حجوزات الملاعب","الباقات والاشتراكات","المدفوعات والعربون","الإلغاء والاسترداد","تقارير الحجوزات والإشغال","اشتراكات العملاء"]), fields: [f("customer","اسم العميل/الفريق"),f("phone","الهاتف","tel"),f("service","نوع الحجز"),f("description","تفاصيل الحجز","textarea"),f("date","تاريخ الحجز","date"),f("time","وقت الحجز","time"),f("duration","مدة اللعب بالدقائق","number"),f("price","السعر","number"),f("discount","الخصم","number"),f("paid","المدفوع","number"),f("total","إجمالي الحجز","number"),f("invoiceTotal","إجمالي الفاتورة","number"),f("remaining","المتبقي","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل","محفظة"]),f("status","الحالة","select",["مبدئي","مؤكد","حضر","منتهي","مؤجل","ملغي","لم يحضر"])] },

];

const moduleFields: Record<string, Field[][]> = {
  clinic: [
    [], 
    [f("patientNo","رقم الملف"),f("name","اسم المريض"),f("phone","الهاتف","tel"),f("birthDate","تاريخ الميلاد","date"),f("gender","النوع","select",["ذكر","أنثى"]),f("bloodType","فصيلة الدم"),f("allergies","الحساسية والأمراض المزمنة")],
    [f("name","اسم الطبيب"),f("specialty","التخصص"),f("license","رقم الترخيص"),f("phone","الهاتف","tel"),f("fee","سعر الكشف","number"),f("status","الحالة","select",["نشط","غير نشط"])],
    [f("patient","المريض"),f("doctor","الطبيب"),f("date","تاريخ الموعد","date"),f("time","وقت الموعد","time"),f("reason","سبب الزيارة"),f("status","الحالة","select",["جديد","مؤكد","حضر","لم يحضر","ملغي"])],
    [f("patient","المريض"),f("doctor","الطبيب"),f("date","تاريخ الكشف","date"),f("diagnosis","التشخيص"),f("treatment","العلاج"),f("followUp","موعد المتابعة","date")],
    [f("patient","المريض"),f("doctor","الطبيب"),f("date","التاريخ","date"),f("medicine","اسم الدواء"),f("dose","الجرعة"),f("duration","المدة"),f("instructions","تعليمات الاستخدام")],
    [f("patient","المريض"),f("testName","التحليل/الأشعة"),f("requestedAt","تاريخ الطلب","date"),f("result","النتيجة"),f("lab","المعمل"),f("status","الحالة","select",["مطلوب","قيد التنفيذ","جاهز","تم التسليم"])],
    [f("invoiceNo","رقم الفاتورة"),f("patient","المريض"),f("date","التاريخ","date"),f("total","الإجمالي","number"),f("paid","المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل","تأمين"]),f("status","الحالة","select",["مدفوعة","جزئية","آجلة"])],
    [f("insurer","شركة التأمين"),f("policyNo","رقم الوثيقة"),f("patient","المريض"),f("coverage","نسبة التغطية","number"),f("expiry","انتهاء الوثيقة","date"),f("status","الحالة","select",["سارية","منتهية","موقوفة"])],
    [f("reportName","اسم التقرير"),f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("notes","ملاحظات")]
  ],
  pharmacy: [
    [],
    [f("code","كود الدواء"),f("name","اسم الدواء"),f("barcode","الباركود"),f("activeIngredient","المادة الفعالة"),f("category","التصنيف"),f("unit","الوحدة"),f("minStock","حد إعادة الطلب","number")],
    [f("invoiceNo","رقم فاتورة البيع"),f("itemCode","كود/باركود الدواء"),f("batchNo","رقم التشغيلة"),f("itemName","اسم الدواء"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("discount","الخصم","number"),f("total","الإجمالي","number"),f("paid","المبلغ المحصل","number"),f("date","التاريخ","date"),f("customer","العميل"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"])],
    [f("code","كود/باركود الدواء"),f("name","اسم الدواء"),f("batchNo","رقم التشغيلة"),f("quantity","الكمية","number"),f("expiry","تاريخ الصلاحية","date"),f("purchasePrice","سعر الشراء","number"),f("sellingPrice","سعر البيع","number"),f("supplier","المورد")],
    [f("itemCode","كود الدواء"),f("batchNo","رقم التشغيلة"),f("quantity","الكمية","number"),f("expiry","تاريخ الصلاحية","date"),f("alertDays","تنبيه قبل الانتهاء بالأيام","number")],
    [f("invoiceNo","رقم فاتورة الشراء"),f("supplier","المورد"),f("date","التاريخ","date"),f("itemCode","كود الدواء"),f("batchNo","رقم التشغيلة"),f("expiry","تاريخ الصلاحية","date"),f("quantity","الكمية","number"),f("unitCost","تكلفة الوحدة","number"),f("sellingPrice","سعر البيع","number"),f("total","الإجمالي","number"),f("paid","المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"])],
    [f("returnNo","رقم المرتجع"),f("originalInvoice","فاتورة البيع الأصلية"),f("itemCode","كود الدواء"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("amount","قيمة المرتجع","number"),f("reason","سبب الإرجاع"),f("date","التاريخ","date"),f("status","حالة المرتجع","select",["قيد المراجعة","مقبول","مرفوض"])],
    [f("patient","اسم المريض"),f("doctor","الطبيب"),f("prescriptionNo","رقم الروشتة"),f("date","التاريخ","date"),f("notes","تفاصيل الروشتة")],
    [f("date","التاريخ","date"),f("transactionType","نوع الحركة","select",["قبض","صرف"]),f("description","البيان"),f("amount","المبلغ","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل"])],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير","select",["مبيعات","مخزون","صلاحية","أرباح"]),f("notes","ملاحظات")]
  ],
  gym: [
    [],
    [f("memberNo","رقم العضوية"),f("name","اسم العضو"),f("phone","الهاتف","tel"),f("birthDate","تاريخ الميلاد","date"),f("gender","النوع","select",["ذكر","أنثى"]),f("emergencyContact","جهة اتصال للطوارئ")],
    [f("name","اسم الباقة"),f("durationDays","المدة بالأيام","number"),f("price","السعر","number"),f("sessions","عدد الحصص","number"),f("description","الوصف")],
    [f("memberNo","رقم العضوية"),f("plan","الباقة"),f("startDate","بداية الاشتراك","date"),f("endDate","نهاية الاشتراك","date"),f("amount","إجمالي الاشتراك","number"),f("paid","المبلغ المحصل","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"]),f("status","الحالة","select",["نشط","مجمد","منتهي","ملغي"]) ],
    [f("memberNo","رقم العضوية"),f("date","التاريخ","date"),f("checkIn","وقت الدخول","time"),f("checkOut","وقت الخروج","time"),f("notes","ملاحظات")],
    [f("name","اسم المدرب"),f("specialty","التخصص"),f("phone","الهاتف","tel"),f("commission","العمولة","number"),f("status","الحالة","select",["نشط","غير نشط"])],
    [f("programName","اسم البرنامج"),f("memberNo","رقم العضوية"),f("trainer","المدرب"),f("startDate","البداية","date"),f("endDate","النهاية","date"),f("details","تفاصيل البرنامج")],
    [f("memberNo","رقم العضوية"),f("date","تاريخ القياس","date"),f("weight","الوزن","number"),f("height","الطول","number"),f("bodyFat","نسبة الدهون","number"),f("notes","ملاحظات")],
    [f("invoiceNo","رقم الفاتورة"),f("memberNo","رقم العضوية"),f("service","الخدمة/المنتج"),f("quantity","الكمية","number"),f("amount","الإجمالي","number"),f("date","التاريخ","date"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"])],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  "real-estate": [
    [],
    [f("propertyCode","كود العقار"),f("name","اسم العقار"),f("type","النوع","select",["سكني","تجاري","إداري","أرض","مصيفي"]),f("address","العنوان"),f("area","المساحة","number"),f("owner","المالك"),f("status","الحالة","select",["متاح","مؤجر","مباع","تحت الإنشاء"])],
    [f("owner","اسم المالك"),f("customer","اسم العميل"),f("phone","الهاتف","tel"),f("email","البريد","email"),f("role","الصفة","select",["مالك","مشتري","مستأجر","وسيط"])],
    [f("contractNo","رقم العقد"),f("property","العقار"),f("unit","الوحدة"),f("customer","العميل"),f("contractType","نوع العقد","select",["إيجار","بيع"]),f("startDate","بداية العقد","date"),f("endDate","نهاية العقد","date"),f("amount","قيمة العقد","number")],
    [f("contractNo","رقم العقد"),f("customer","العميل"),f("dueDate","تاريخ الاستحقاق","date"),f("amount","قيمة القسط","number"),f("paid","المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"]),f("status","الحالة","select",["مستحق","مدفوع جزئيًا","مدفوع","متأخر"])],
    [f("broker","اسم الوسيط"),f("property","العقار"),f("dealNo","رقم الصفقة"),f("rate","نسبة العمولة","number"),f("amount","قيمة العمولة","number"),f("status","الحالة","select",["مستحقة","مدفوعة"])],
    [f("property","العقار"),f("unit","الوحدة"),f("requestDate","تاريخ البلاغ","date"),f("description","وصف العطل"),f("cost","التكلفة","number"),f("paid","المبلغ المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"]),f("status","الحالة","select",["جديد","قيد التنفيذ","مكتمل"])],
    [f("date","التاريخ","date"),f("type","النوع","select",["إيراد","مصروف"]),f("property","العقار"),f("description","البيان"),f("amount","المبلغ","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"])],
    [f("documentNo","رقم المستند"),f("property","العقار"),f("documentType","نوع المستند"),f("issueDate","تاريخ الإصدار","date"),f("expiryDate","تاريخ الانتهاء","date"),f("notes","ملاحظات")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  "computer-shop": [
    [],
    [f("code","كود الصنف"),f("name","اسم الجهاز/القطعة"),f("brand","الماركة"),f("model","الموديل"),f("category","التصنيف"),f("serial","الرقم التسلسلي"),f("cost","التكلفة","number"),f("price","سعر البيع","number")],
    [f("buildNo","رقم التجميعة"),f("customer","العميل"),f("processor","المعالج"),f("motherboard","اللوحة الأم"),f("ram","الرام"),f("storage","التخزين"),f("gpu","كارت الشاشة"),f("total","الإجمالي","number")],
    [f("serial","الرقم التسلسلي"),f("itemCode","كود الصنف"),f("itemName","اسم الجهاز"),f("supplier","المورد"),f("purchaseDate","تاريخ الشراء","date"),f("warrantyEnd","نهاية الضمان","date")],
    [f("itemCode","كود الصنف"),f("itemName","اسم القطعة"),f("barcode","الباركود"),f("quantity","الكمية","number"),f("minStock","حد الطلب","number"),f("warehouse","المخزن")],
    [f("transactionType","نوع الحركة","select",["بيع","شراء"]),f("invoiceNo","رقم الفاتورة"),f("customer","العميل"),f("supplier","المورد"),f("itemCode","كود الصنف"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("paid","المبلغ المدفوع","number"),f("date","التاريخ","date"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"]),f("status","الحالة","select",["مكتملة","معلقة"])],
    [f("serial","الرقم التسلسلي"),f("customer","العميل"),f("warrantyStart","بداية الضمان","date"),f("warrantyEnd","نهاية الضمان","date"),f("issue","العطل"),f("status","الحالة","select",["ساري","منتهي","موقوف"])],
    [f("requestNo","رقم طلب الصيانة"),f("customer","العميل"),f("phone","الهاتف","tel"),f("device","الجهاز"),f("serial","الرقم التسلسلي"),f("issue","العطل"),f("receivedAt","تاريخ الاستلام","date"),f("status","الحالة","select",["مستلم","قيد الفحص","قيد الإصلاح","جاهز","تم التسليم"])],
    [f("name","اسم المورد/العميل"),f("phone","الهاتف","tel"),f("email","البريد","email"),f("address","العنوان"),f("balance","الرصيد الافتتاحي","number")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")],
    [f("returnNo","رقم المرتجع"),f("originalInvoice","فاتورة البيع الأصلية"),f("itemCode","كود الصنف"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("amount","قيمة المرتجع","number"),f("reason","سبب الإرجاع"),f("date","التاريخ","date"),f("status","حالة المرتجع","select",["قيد المراجعة","مقبول","مرفوض"])]
  ],
  "law-office": [
    [],
    [f("clientNo","رقم الموكل"),f("name","اسم الموكل"),f("phone","الهاتف","tel"),f("nationalId","رقم الهوية"),f("address","العنوان"),f("email","البريد","email")],
    [f("caseNo","رقم القضية"),f("client","الموكل"),f("caseType","نوع القضية"),f("court","المحكمة"),f("lawyer","المحامي المسؤول"),f("filingDate","تاريخ القيد","date"),f("status","الحالة","select",["جديدة","منظورة","مؤجلة","محكوم","مغلقة"])],
    [f("court","اسم المحكمة"),f("circuit","الدائرة"),f("address","العنوان"),f("phone","الهاتف","tel")],
    [f("caseNo","رقم القضية"),f("court","المحكمة"),f("sessionDate","تاريخ الجلسة","date"),f("sessionTime","وقت الجلسة","time"),f("agenda","موضوع الجلسة"),f("result","القرار/النتيجة"),f("nextDate","الجلسة القادمة","date")],
    [f("task","المهمة"),f("caseNo","رقم القضية"),f("assignedTo","المسؤول"),f("dueDate","موعد التسليم","date"),f("priority","الأولوية","select",["عادية","عالية","عاجلة"]),f("status","الحالة","select",["جديدة","قيد التنفيذ","مكتملة"])],
    [f("name","اسم المحامي/الموظف"),f("role","الصفة"),f("phone","الهاتف","tel"),f("email","البريد","email"),f("barNo","رقم القيد")],
    [f("caseNo","رقم القضية"),f("documentType","نوع المستند"),f("documentNo","رقم المستند"),f("date","التاريخ","date"),f("description","الوصف")],
    [f("caseNo","رقم القضية"),f("client","الموكل"),f("date","التاريخ","date"),f("type","النوع","select",["أتعاب","مصروف"]),f("amount","المبلغ","number"),f("paid","المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"]),f("description","البيان")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  "spare-parts": [
    [],
    [f("code","كود القطعة"),f("name","اسم القطعة"),f("partNo","رقم القطعة"),f("brand","الماركة"),f("category","التصنيف"),f("unit","الوحدة"),f("cost","التكلفة","number"),f("price","سعر البيع","number")],
    [f("brand","الماركة"),f("model","الموديل"),f("yearFrom","من سنة","number"),f("yearTo","إلى سنة","number"),f("engine","المحرك")],
    [f("partNo","رقم القطعة"),f("vehicle","المركبة"),f("model","الموديل"),f("year","السنة","number"),f("notes","ملاحظات")],
    [f("code","كود القطعة"),f("name","اسم القطعة"),f("quantity","الكمية","number"),f("warehouse","المخزن"),f("shelf","الرف"),f("minStock","حد الطلب","number")],
    [f("itemCode","كود القطعة"),f("barcode","الباركود"),f("counted","الكمية الفعلية","number"),f("systemQty","كمية النظام","number"),f("date","تاريخ الجرد","date"),f("notes","ملاحظات")],
    [f("transactionType","نوع الحركة","select",["بيع","شراء"]),f("invoiceNo","رقم الفاتورة"),f("customer","العميل"),f("supplier","المورد"),f("itemCode","كود القطعة"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("paid","المبلغ المدفوع","number"),f("date","التاريخ","date"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"])],
    [f("name","اسم المورد/العميل"),f("phone","الهاتف","tel"),f("address","العنوان"),f("balance","الرصيد","number")],
    [f("returnNo","رقم المرتجع"),f("originalInvoice","فاتورة البيع الأصلية"),f("itemCode","كود القطعة"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("amount","قيمة المرتجع","number"),f("reason","السبب"),f("date","التاريخ","date"),f("status","الحالة","select",["قيد المراجعة","مقبول","مرفوض"])],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  salon: [
    [],
    [f("clientNo","رقم العميل"),f("name","اسم العميل"),f("phone","الهاتف","tel"),f("notes","ملاحظات")],
    [f("bookingNo","رقم الحجز"),f("client","العميل"),f("service","الخدمة"),f("employee","الحلاق"),f("date","التاريخ","date"),f("time","الوقت","time"),f("status","الحالة","select",["محجوز","مؤكد","تم","لم يحضر","ملغي"])],
    [f("name","اسم الحلاق"),f("phone","الهاتف","tel"),f("specialty","التخصص"),f("commissionRate","نسبة العمولة","number"),f("status","الحالة","select",["نشط","غير نشط"])],
    [f("name","اسم الخدمة"),f("duration","المدة بالدقائق","number"),f("price","السعر","number"),f("description","الوصف")],
    [f("ticketNo","رقم الدور"),f("bookingNo","رقم الحجز (اختياري)"),f("client","العميل"),f("service","الخدمة"),f("joinedAt","وقت الانضمام","time"),f("status","الحالة","select",["منتظر","جاري","انتهى","ملغي"])],
    [f("employee","الموظف"),f("period","الفترة"),f("sales","المبيعات","number"),f("rate","النسبة","number"),f("commission","العمولة","number")],
    [f("name","اسم الباقة"),f("visits","عدد الزيارات","number"),f("price","السعر","number"),f("validDays","الصلاحية بالأيام","number")],
    [f("date","التاريخ","date"),f("type","النوع","select",["بيع","مصروف"]),f("description","البيان"),f("amount","المبلغ","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","تحويل","بطاقة"])],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  "flight-booking": [
    [],
    [f("passengerNo","رقم المسافر"),f("name","اسم المسافر"),f("passportNo","رقم جواز السفر"),f("nationality","الجنسية"),f("birthDate","تاريخ الميلاد","date"),f("phone","الهاتف","tel"),f("email","البريد","email")],
    [f("requestNo","رقم الطلب"),f("passenger","المسافر"),f("origin","من"),f("destination","إلى"),f("travelDate","تاريخ السفر","date"),f("returnDate","العودة","date"),f("class","الدرجة"),f("budget","الميزانية","number"),f("status","حالة الطلب","select",["طلب جديد","عرض سعر","مؤكد","مرفوض","ملغي"])],
    [f("bookingNo","رقم الحجز"),f("requestNo","طلب السفر الأصلي"),f("passenger","المسافر"),f("pnr","مرجع الحجز"),f("airline","شركة الطيران"),f("route","مسار الرحلة"),f("departure","موعد المغادرة","date"),f("status","الحالة","select",["طلب","مؤكد","ملغي"])],
    [f("ticketNo","رقم التذكرة"),f("bookingNo","رقم الحجز"),f("passenger","المسافر"),f("issueDate","تاريخ الإصدار","date"),f("amount","قيمة التذكرة","number"),f("currency","العملة"),f("status","الحالة","select",["صادرة","ملغاة","مستردة"])],
    [f("bookingNo","رقم الحجز"),f("changeType","نوع التعديل","select",["تغيير موعد","تغيير مسار","إلغاء","استرداد"]),f("requestDate","تاريخ الطلب","date"),f("fee","رسوم التعديل","number"),f("status","الحالة")],
    [f("bookingNo","رقم الحجز"),f("date","التاريخ","date"),f("type","النوع","select",["تحصيل","استرداد","عمولة"]),f("amount","المبلغ","number"),f("method","طريقة الدفع")],
    [f("name","اسم شركة الطيران/المورد"),f("code","الكود"),f("contact","مسؤول التواصل"),f("phone","الهاتف","tel"),f("email","البريد","email")],
    [f("passenger","المسافر"),f("documentType","نوع المستند"),f("documentNo","رقم المستند"),f("expiry","تاريخ الانتهاء","date"),f("notes","ملاحظات")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  restaurant: [
    [],
    [f("tableNo","رقم الطاولة"),f("area","الصالة/المنطقة"),f("seats","عدد المقاعد","number"),f("status","الحالة","select",["متاحة","مشغولة","محجوزة","صيانة"])],
    [f("itemCode","كود الصنف"),f("name","اسم الوجبة/المشروب"),f("category","التصنيف"),f("unitPrice","سعر البيع","number"),f("cost","تكلفة التحضير","number"),f("recipe","وصفة الوجبة (كود الخامة:الكمية لكل وجبة، كل خامة في سطر)","textarea"),f("available","متاح للبيع","select",["نعم","لا"])],
    [f("orderNo","رقم الطلب"),f("tableNo","رقم الطاولة"),f("waiter","اسم مقدم الطلب"),f("itemCode","كود الصنف"),f("itemName","اسم الصنف"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("discount","الخصم","number"),f("total","الإجمالي","number"),f("paid","المبلغ المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل","محفظة"]),f("date","التاريخ","date"),f("status","الحالة","select",["جديد","قيد التجهيز","جاهز","تم التسليم","ملغي"])],
    [f("orderNo","رقم الطلب"),f("customer","اسم العميل"),f("phone","الهاتف","tel"),f("address","عنوان التوصيل"),f("itemCode","كود الصنف"),f("itemName","اسم الصنف"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("deliveryFee","رسوم التوصيل","number"),f("discount","الخصم","number"),f("total","الإجمالي","number"),f("paid","المبلغ المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل","محفظة"]),f("date","التاريخ","date"),f("status","الحالة","select",["جديد","تم التأكيد","قيد التجهيز","خرج للتوصيل","تم التسليم","ملغي"])],
    [f("ticketNo","رقم تذكرة المطبخ"),f("orderNo","رقم الطلب"),f("itemCode","كود الصنف"),f("itemName","الصنف المطلوب"),f("quantity","الكمية","number"),f("notes","ملاحظات التحضير"),f("priority","الأولوية","select",["عادي","عاجل"]),f("status","حالة التجهيز","select",["انتظار","قيد التحضير","جاهز","تم التسليم"])],
    [f("invoiceNo","رقم فاتورة الشراء"),f("supplier","المورد"),f("date","التاريخ","date"),f("itemCode","كود الخامة/الصنف"),f("itemName","اسم الخامة/الصنف"),f("quantity","الكمية","number"),f("unitCost","تكلفة الوحدة","number"),f("total","الإجمالي","number"),f("paid","المبلغ المدفوع","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل"]),f("status","الحالة","select",["مستلمة","جزئية","ملغاة"])],
    [f("itemCode","كود الخامة/الصنف"),f("name","اسم الخامة/الصنف"),f("unit","الوحدة"),f("quantity","الرصيد الحالي","number"),f("minStock","حد إعادة الطلب","number"),f("cost","تكلفة الوحدة","number"),f("location","مكان التخزين")],
    [f("date","التاريخ","date"),f("transactionType","نوع الحركة","select",["إيراد","مصروف"]),f("description","البيان"),f("amount","المبلغ","number"),f("paymentMethod","طريقة الدفع","select",["نقدي","بطاقة","تحويل","محفظة"])],
    []
  ],
  "driving-school": [
    [],
    [f("traineeNo","رقم المتدرب"),f("name","اسم المتدرب"),f("nationalId","رقم الهوية"),f("phone","الهاتف","tel"),f("licenseType","نوع الرخصة"),f("registrationDate","تاريخ التسجيل","date"),f("status","الحالة","select",["مسجل","قيد التدريب","مكتمل"])],
    [f("name","اسم المدرب"),f("licenseNo","رقم الرخصة"),f("phone","الهاتف","tel"),f("specialty","الفئة"),f("status","الحالة","select",["متاح","مشغول","غير نشط"])],
    [f("plateNo","رقم اللوحة"),f("vehicle","نوع المركبة"),f("model","الموديل"),f("year","سنة الصنع","number"),f("inspectionDate","موعد الفحص","date"),f("status","الحالة","select",["جاهزة","صيانة","موقوفة"])],
    [f("trainee","المتدرب"),f("instructor","المدرب"),f("vehicle","المركبة"),f("lessonNo","رقم الدرس"),f("lessonDate","تاريخ الدرس","date"),f("startTime","من","time"),f("endTime","إلى","time"),f("hours","الساعات","number")],
    [f("lessonNo","رقم الدرس"),f("title","عنوان الدرس"),f("duration","المدة بالدقائق","number"),f("content","المحتوى"),f("status","الحالة")],
    [f("trainee","المتدرب"),f("lessonDate","التاريخ","date"),f("hours","الساعات","number"),f("attendance","الحضور","select",["حضر","غاب","اعتذر"]),f("instructor","المدرب")],
    [f("trainee","المتدرب"),f("examDate","تاريخ الاختبار","date"),f("examType","نوع الاختبار","select",["نظري","عملي"]),f("score","الدرجة","number"),f("result","النتيجة","select",["ناجح","راسب","لم يحضر"])],
    [f("trainee","المتدرب"),f("date","التاريخ","date"),f("description","البيان"),f("amount","المبلغ","number"),f("paid","المدفوع","number"),f("method","طريقة الدفع")],
    [f("certificateNo","رقم الشهادة"),f("trainee","اسم المتدرب"),f("nationalId","رقم الهوية"),f("program","برنامج التدريب"),f("completionDate","تاريخ الإتمام","date"),f("hours","ساعات التدريب","number"),f("instructor","المدرب"),f("result","النتيجة","select",["ناجح","مكتمل"]),f("issuedAt","تاريخ الإصدار","date"),f("issuedBy","جهة الإصدار"),f("notes","ملاحظات")]
  ],
  teachers: [
    [],
    [f("teacherNo","كود المدرس"),f("name","اسم المدرس"),f("phone","الهاتف","tel"),f("qualification","المؤهل"),f("subject","التخصص"),f("hireDate","تاريخ التعيين","date"),f("status","الحالة","select",["نشط","موقوف","إجازة"])],
    [f("subjectCode","كود المادة"),f("name","اسم المادة"),f("grade","المرحلة/الصف"),f("description","وصف المادة")],
    [f("classCode","كود الصف"),f("name","اسم الصف/المجموعة"),f("grade","المرحلة"),f("section","الفصل"),f("teacher","المدرس المسؤول")],
    [f("teacher","المدرس"),f("subject","المادة"),f("className","الصف/المجموعة"),f("day","اليوم"),f("startTime","من","time"),f("endTime","إلى","time")],
    [f("teacher","المدرس"),f("date","التاريخ","date"),f("attendance","الحضور","select",["حاضر","غائب","متأخر","إجازة"]),f("notes","ملاحظات")],
    [f("teacher","المدرس"),f("month","الشهر"),f("baseSalary","الراتب الأساسي","number"),f("bonus","المكافآت","number"),f("deductions","الخصومات","number"),f("net","الصافي","number"),f("paid","المدفوع","number")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  supermarket: [
    [],
    [f("code","كود الصنف"),f("name","اسم الصنف"),f("barcode","الباركود"),f("category","القسم"),f("unit","الوحدة"),f("cost","التكلفة","number"),f("price","سعر البيع","number"),f("minStock","حد التنبيه","number")],
    [f("code","كود القسم"),f("name","اسم القسم"),f("description","الوصف")],
    [f("code","كود المورد"),f("name","اسم المورد"),f("phone","الهاتف","tel"),f("address","العنوان")],
    [f("itemCode","كود الصنف"),f("name","اسم الصنف"),f("quantity","الرصيد","number"),f("location","المخزن/الرف"),f("countDate","تاريخ الجرد","date")],
    [f("invoiceNo","رقم الفاتورة"),f("supplier","المورد"),f("date","التاريخ","date"),f("itemCode","كود الصنف"),f("quantity","الكمية","number"),f("unitCost","تكلفة الوحدة","number"),f("total","الإجمالي","number"),f("paid","المدفوع","number")],
    [f("invoiceNo","رقم الفاتورة"),f("customer","العميل"),f("itemCode","كود الصنف"),f("itemName","اسم الصنف"),f("quantity","الكمية","number"),f("unitPrice","سعر الوحدة","number"),f("discount","الخصم","number"),f("total","الإجمالي","number"),f("paymentMethod","طريقة الدفع"),f("date","التاريخ","date")],
    [f("itemCode","كود الصنف"),f("batchNo","رقم التشغيلة"),f("expiry","تاريخ الصلاحية","date"),f("quantity","الكمية","number"),f("status","الحالة","select",["ساري","قارب على الانتهاء","منتهي"])],
    [f("date","التاريخ","date"),f("description","البيان"),f("amount","المبلغ","number"),f("paymentMethod","طريقة الدفع")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  farms: [
    [],
    [f("fieldCode","كود الأرض"),f("name","اسم الحقل/الأرض"),f("area","المساحة"),f("location","الموقع"),f("soilType","نوع التربة"),f("status","الحالة")],
    [f("cropCode","كود المحصول"),f("name","اسم المحصول"),f("season","الموسم"),f("duration","مدة الدورة بالأيام","number"),f("notes","ملاحظات")],
    [f("operationNo","رقم العملية"),f("field","الحقل"),f("crop","المحصول"),f("plantingDate","تاريخ الزراعة","date"),f("expectedHarvest","الحصاد المتوقع","date"),f("status","الحالة")],
    [f("field","الحقل"),f("date","التاريخ","date"),f("operation","عملية الري/التسميد"),f("material","المادة المستخدمة"),f("quantity","الكمية","number"),f("cost","التكلفة","number")],
    [f("code","كود المستلزم"),f("name","اسم المستلزم"),f("unit","الوحدة"),f("quantity","الرصيد","number"),f("cost","التكلفة","number"),f("supplier","المورد")],
    [f("harvestNo","رقم الحصاد"),f("field","الحقل"),f("crop","المحصول"),f("date","تاريخ الحصاد","date"),f("quantity","الكمية الناتجة","number"),f("unit","الوحدة"),f("quality","الجودة")],
    [f("date","التاريخ","date"),f("type","النوع","select",["بيع","شراء"]),f("item","المحصول/المستلزم"),f("party","العميل/المورد"),f("quantity","الكمية","number"),f("total","الإجمالي","number")],
    [f("employee","العامل"),f("date","التاريخ","date"),f("task","المهمة"),f("hours","الساعات","number"),f("cost","الأجر/المصروف","number")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("reportType","نوع التقرير"),f("notes","ملاحظات")]
  ],
  factories: [
    [],
    [f("productCode","كود المنتج"),f("name","اسم المنتج"),f("unit","الوحدة"),f("cost","تكلفة التصنيع","number"),f("line","خط الإنتاج"),f("status","الحالة")],
    [f("materialCode","كود الخامة"),f("name","اسم الخامة"),f("unit","الوحدة"),f("quantity","الرصيد","number"),f("minStock","حد الطلب","number"),f("cost","تكلفة الوحدة","number")],
    [f("orderNo","رقم أمر التصنيع"),f("product","المنتج"),f("plannedQty","الكمية المخططة","number"),f("startDate","تاريخ البدء","date"),f("dueDate","تاريخ التسليم","date"),f("priority","الأولوية"),f("status","الحالة")],
    [f("orderNo","رقم أمر التصنيع"),f("stage","مرحلة الإنتاج"),f("line","خط الإنتاج"),f("plannedQty","الكمية المخططة","number"),f("producedQty","الكمية المنتجة","number"),f("startDate","تاريخ البدء","date"),f("endDate","تاريخ الانتهاء","date"),f("status","الحالة")],
    [f("product","المنتج"),f("batchNo","رقم التشغيلة"),f("inspectionDate","تاريخ الفحص","date"),f("inspector","المفتش"),f("result","النتيجة","select",["مطابق","مرفوض","يحتاج مراجعة"]),f("notes","ملاحظات")],
    [f("machine","الماكينة"),f("maintenanceType","نوع الصيانة"),f("reportedAt","تاريخ البلاغ","date"),f("technician","الفني"),f("cost","التكلفة","number"),f("status","الحالة")],
    [f("materialCode","كود الخام/المنتج"),f("name","الاسم"),f("warehouse","المخزن"),f("quantity","الرصيد","number"),f("unit","الوحدة"),f("location","الموقع")],
    [f("employee","العامل"),f("shift","الوردية"),f("date","التاريخ","date"),f("hours","الساعات","number"),f("attendance","الحضور"),f("notes","ملاحظات")],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("costType","بند التكلفة"),f("amount","القيمة","number"),f("notes","ملاحظات")]
  ],
  "commerce-operations": [
    [],
    [f("name","اسم المندوب"),f("code","كود المندوب"),f("phone","الهاتف","tel"),f("branchId","الفرع"),f("area","نطاق التغطية"),f("commissionType","نوع المستحق","select",["مبلغ لكل طلب","نسبة من الطلب","راتب/اتفاق ثابت"]),f("commissionRate","قيمة/نسبة المستحق","number"),f("cashCustody","عهدة التحصيل","number"),f("status","الحالة","select",["نشط","موقوف"])],
    [f("name","اسم شركة الشحن"),f("code","كود الشركة"),f("phone","الهاتف","tel"),f("accountNo","رقم الحساب"),f("settlementCycle","دورية التسوية","select",["يومي","أسبوعي","نصف شهري","شهري"]),f("defaultFee","رسوم افتراضية","number"),f("status","الحالة","select",["نشطة","موقوفة"])],
    [f("governorate","المحافظة"),f("city","المدينة/المركز"),f("district","المنطقة/الحي"),f("deliveryEnabled","التوصيل متاح","select",["نعم","لا"]),f("shippingEnabled","الشحن متاح","select",["نعم","لا"]),f("deliveryFee","سعر التوصيل","number"),f("shippingFee","سعر الشحن","number"),f("expectedDays","مدة التوصيل بالأيام","number"),f("status","الحالة","select",["نشطة","موقوفة"])],
    [f("orderNo","رقم الطلب"),f("invoiceNo","رقم الفاتورة"),f("customer","العميل"),f("phone","هاتف العميل","tel"),f("address","العنوان"),f("governorate","المحافظة"),f("city","المدينة"),f("district","المنطقة"),f("serviceType","نوع الخدمة","select",["توصيل","شحن","استلام من الفرع"]),f("courier","مندوب التوصيل"),f("shippingCompany","شركة الشحن"),f("marketer","المسوق"),f("waybill","رقم البوليصة"),f("salesAmount","قيمة الطلب/المبيعات","number"),f("costAmount","تكلفة الأصناف","number"),f("source","مصدر الطلب","select",["المحل","المتجر الإلكتروني","واتساب","تليجرام","فيسبوك","إنستجرام","تيك توك","مسوق","أخرى"]),f("prepStatus","حالة التحضير","select",["جديد","قيد التحضير","تم التحضير","تمت المراجعة"]),f("deliveryStatus","حالة التسليم","select",["جديد","خرج للتسليم","تم التسليم","تعذر التسليم","مرتجع","ملغي"]),f("status","حالة الطلب","select",["جديد","قيد التجهيز","تم التحضير","تمت المراجعة","خرج للتسليم","تم التسليم","مرتجع","ملغي"]),f("deliveryFee","رسوم الخدمة","number"),f("collected","المبلغ المحصل","number"),f("date","تاريخ الطلب","date")],
    [f("settlementNo","رقم التسوية"),f("courier","المندوب"),f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("ordersCount","عدد الطلبات","number"),f("deliveredCount","الطلبات المسلمة","number"),f("returnedCount","الطلبات المرتجعة","number"),f("cashCollected","المتحصلات","number"),f("courierFees","مستحق المندوب","number"),f("shortage","عجز/زيادة","number"),f("status","الحالة","select",["مسودة","مراجعة","معتمدة","مدفوعة"])],
    [f("settlementNo","رقم التسوية"),f("company","شركة الشحن"),f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("waybillsCount","عدد البوالص","number"),f("deliveredCount","المسلم","number"),f("returnedCount","المرتجع","number"),f("cashCollected","المتحصلات","number"),f("shippingFees","رسوم الشحن","number"),f("deductions","الخصومات","number"),f("netDue","صافي المستحق","number"),f("paid","المدفوع","number"),f("status","الحالة","select",["مسودة","مراجعة","معتمدة","مدفوعة"])],
    [f("name","اسم المسوق"),f("code","كود المسوق"),f("phone","الهاتف","tel"),f("email","البريد","email"),f("category","فئة المسوق"),f("commissionType","أساس العمولة","select",["نسبة من البيع","نسبة من هامش الربح","مبلغ ثابت للصنف"]),f("commissionRate","النسبة/القيمة","number"),f("defaultCode","كود الإحالة"),f("status","الحالة","select",["نشط","موقوف"])],
    [f("marketer","المسوق"),f("itemCode","كود الصنف"),f("itemName","اسم الصنف"),f("targetQty","الكمية المستهدفة","number"),f("targetSales","قيمة المبيعات المستهدفة","number"),f("achievedQty","الكمية المحققة","number"),f("achievedSales","المبيعات المحققة","number"),f("from","بداية الفترة","date"),f("to","نهاية الفترة","date"),f("status","الحالة","select",["نشط","مكتمل","منتهي"])],
    [f("settlementNo","رقم التسوية"),f("marketer","المسوق"),f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("sales","قيمة المبيعات","number"),f("cost","تكلفة البضاعة","number"),f("grossProfit","هامش الربح","number"),f("commission","العمولة المستحقة","number"),f("paid","المدفوع","number"),f("account","حساب الصرف","select",["الخزينة","البنك","المحفظة"]),f("status","الحالة","select",["مستحقة","معتمدة","مدفوعة جزئيًا","مدفوعة"])],
    [f("customer","العميل"),f("phone","الهاتف","tel"),f("date","التاريخ","date"),f("source","مصدر النقاط"),f("invoiceNo","رقم الفاتورة"),f("earned","نقاط مكتسبة","number"),f("redeemed","نقاط مستخدمة","number"),f("balance","الرصيد بعد الحركة","number"),f("status","الحالة","select",["مضافة","مستخدمة","ملغاة","منتهية"])],
    [f("name","اسم العرض"),f("kind","نوع العرض","select",["نسبة خصم","قيمة خصم","اشترِ واحصل على","بونص كمية","هدية","سعر خاص"]),f("targetType","نطاق العرض","select",["كل المنتجات","تصنيف","صنف","عميل/مجموعة"]),f("target","الصنف/التصنيف/المجموعة"),f("value","قيمة العرض","number"),f("minQty","أقل كمية","number"),f("startsAt","بداية العرض","date"),f("endsAt","نهاية العرض","date"),f("stackable","يسمح بتجميع العروض","select",["نعم","لا"]),f("status","الحالة","select",["مسودة","نشط","موقوف","منتهي"])],
    [f("code","كود الكوبون"),f("name","اسم الكوبون"),f("kind","نوع الخصم","select",["نسبة","قيمة ثابتة"]),f("value","قيمة الخصم","number"),f("minOrder","الحد الأدنى للطلب","number"),f("maxDiscount","أقصى خصم","number"),f("usageLimit","حد الاستخدام","number"),f("used","مرات الاستخدام","number"),f("startsAt","بداية الصلاحية","date"),f("endsAt","نهاية الصلاحية","date"),f("status","الحالة","select",["نشط","موقوف","منتهي"])],
    [f("name","اسم الشريحة"),f("itemCode","كود الصنف"),f("customerGroup","فئة العميل"),f("minQty","من كمية","number"),f("maxQty","إلى كمية","number"),f("unitPrice","سعر الوحدة","number"),f("startsAt","بداية التطبيق","date"),f("endsAt","نهاية التطبيق","date"),f("status","الحالة","select",["نشطة","موقوفة"])],
    [f("name","اسم الشركة المنتجة"),f("code","كود الشركة"),f("phone","الهاتف","tel"),f("email","البريد","email"),f("contact","مسؤول التواصل"),f("address","العنوان"),f("notes","ملاحظات"),f("status","الحالة","select",["نشطة","موقوفة"])],
    [f("ticketNo","رقم الشكوى"),f("customer","العميل"),f("phone","الهاتف","tel"),f("source","مصدر الشكوى"),f("subject","موضوع الشكوى"),f("description","تفاصيل الشكوى"),f("priority","الأولوية","select",["منخفضة","متوسطة","عالية","عاجلة"]),f("assignee","المسؤول"),f("createdAt","تاريخ الإنشاء","date"),f("resolution","الإجراء/الحل"),f("status","الحالة","select",["جديدة","قيد المتابعة","بانتظار العميل","تم الحل","مغلقة"])],
    [f("customer","العميل"),f("invoiceNo","رقم الفاتورة"),f("orderNo","رقم الطلب"),f("followUpDate","تاريخ المتابعة","date"),f("channel","قناة التواصل","select",["هاتف","زيارة","رسالة","بريد"]),f("result","نتيجة المتابعة"),f("nextDate","المتابعة القادمة","date"),f("assignee","المسؤول"),f("status","الحالة","select",["مطلوبة","تمت","لم يتم الرد","مغلقة"])],
    [f("itemCode","كود الصنف"),f("itemName","اسم الصنف"),f("branch","الفرع/المخزن"),f("quantity","الرصيد","number"),f("min","حد إعادة الطلب","number"),f("lastMovement","آخر حركة","date"),f("idleDays","أيام الركود","number"),f("status","التصنيف","select",["نافد","قارب على النفاد","راكد","طبيعي"])],
    [f("countNo","رقم الجرد"),f("warehouse","المخزن"),f("itemCode","كود الصنف"),f("bookQty","الرصيد الدفتري","number"),f("actualQty","الرصيد الفعلي","number"),f("variance","العجز/الزيادة","number"),f("date","تاريخ الجرد","date"),f("status","الحالة","select",["مسودة","قيد العد","تمت المراجعة","معتمد"])],
    [f("purchaseInvoiceNo","رقم فاتورة الشراء"),f("date","التاريخ","date"),f("freight","نقل وشحن","number"),f("customs","جمارك","number"),f("packaging","تعبئة","number"),f("other","تكاليف أخرى","number"),f("allocationMethod","طريقة التوزيع","select",["حسب قيمة الصنف","حسب الكمية","حسب الوزن","يدوي"]),f("status","الحالة","select",["مسودة","موزعة","مرحلة"])],
    [f("employee","الموظف"),f("invoiceNo","رقم فاتورة الشراء"),f("date","التاريخ","date"),f("subtotal","قيمة المشتريات","number"),f("discountPercent","نسبة خصم الموظف","number"),f("discountAmount","قيمة الخصم","number"),f("paid","المدفوع","number"),f("status","الحالة","select",["مفتوحة","مسددة","آجلة"])],
    [f("supplier","المورد"),f("itemCode","كود الصنف"),f("itemName","اسم الصنف"),f("preferredPrice","السعر المفضل","number"),f("lastPurchasePrice","آخر سعر شراء","number"),f("leadTime","مدة التوريد بالأيام","number"),f("preferred","مورد مفضل","select",["نعم","لا"]),f("notes","ملاحظات")],
    [f("returnNo","رقم الاستبدال"),f("invoiceNo","فاتورة البيع الأصلية"),f("customer","العميل"),f("oldItems","الأصناف المرتجعة"),f("newItems","الأصناف البديلة"),f("oldValue","قيمة المرتجع","number"),f("newValue","قيمة البديل","number"),f("difference","فرق القيمة","number"),f("settlement","طريقة التسوية","select",["تحصيل فرق","رد فرق","بدون فرق"]),f("status","الحالة","select",["مسودة","معتمد","مكتمل","ملغي"])],
    [f("bundleCode","كود التجميعة"),f("name","اسم التجميعة"),f("components","الأصناف والمكونات"),f("quantity","عدد التجميعات","number"),f("cost","تكلفة التجميعة","number"),f("price","سعر البيع","number"),f("status","الحالة","select",["نشطة","موقوفة"])]
  ],
  "custom-bookings": [
    [],
    [f("businessType","نوع النشاط"),f("workStart","بداية العمل","time"),f("workEnd","نهاية العمل","time"),f("workingDays","أيام العمل"),f("servicePolicy","سياسة الخدمة","textarea")],
    [f("branchId","الفرع","select"),f("customerNo","كود العميل"),f("name","اسم العميل"),f("phone","الهاتف","tel"),f("email","البريد الإلكتروني","email"),f("address","العنوان"),f("notes","ملاحظات","textarea"),f("customFields","حقول إضافية حسب النشاط","textarea"),f("status","الحالة","select",["نشط","موقوف"])],
    [f("branchId","الفرع","select"),f("resourceNo","كود مقدم الخدمة"),f("name","اسم مقدم الخدمة"),f("kind","نوع مقدم الخدمة"),f("phone","الهاتف","tel"),f("seller","البائع المسؤول عن العمولة"),f("capacity","السعة المتاحة","number"),f("workingDays","أيام العمل"),f("workStart","بداية الدوام","time"),f("workEnd","نهاية الدوام","time"),f("breaks","فترات الراحة (كل فترة HH:MM-HH:MM)","textarea"),f("status","الحالة","select",["نشط","موقوف"])],
    [f("branchId","الفرع","select"),f("serviceCode","كود الخدمة"),f("name","اسم الخدمة"),f("category","التصنيف"),f("duration","المدة بالدقائق","number"),f("price","السعر","number"),f("capacity","السعة لكل موعد","number"),f("depositRequired","يتطلب عربون","select",["نعم","لا"]),f("depositPercent","نسبة العربون","number"),f("resourceKind","نوع مقدم الخدمة المطلوب"),f("status","الحالة","select",["متاحة","موقوفة"])],
    [f("bookingNo","رقم الحجز"),f("branchId","الفرع","select"),f("customer","العميل"),f("phone","الهاتف","tel"),f("service","الخدمة"),f("resource","مقدم الخدمة"),f("date","تاريخ الحجز","date"),f("time","وقت الحجز","time"),f("duration","المدة بالدقائق","number"),f("price","السعر","number"),f("discount","الخصم","number"),f("depositRequired","العربون المطلوب","number"),f("paid","المدفوع","number"),f("total","الإجمالي","number"),f("remaining","المتبقي","number"),f("repeatPattern","تكرار الحجز","select",["مرة واحدة","أسبوعي","شهري"]),f("repeatCount","عدد المواعيد المتكررة","number"),f("status","الحالة","select",["مبدئي","مؤكد","حضر","منتهي","مؤجل","ملغي","لم يحضر"]),f("notes","ملاحظات","textarea"),f("customFields","بيانات إضافية","textarea")],
    [f("branchId","الفرع","select"),f("packageCode","كود الباقة"),f("name","اسم الباقة"),f("service","الخدمة"),f("sessions","عدد الجلسات","number"),f("price","سعر الباقة","number"),f("validityDays","مدة الصلاحية بالأيام","number"),f("status","الحالة","select",["متاحة","موقوفة"])],
    [f("bookingNo","رقم الحجز"),f("customer","العميل"),f("date","تاريخ التحصيل","date"),f("amount","المبلغ","number"),f("kind","نوع الدفعة","select",["عربون","دفعة","استكمال","اشتراك"]),f("method","طريقة الدفع","select",["نقدي","بطاقة","تحويل","محفظة"]),f("account","الحساب/الخزينة"),f("reference","مرجع سند القبض"),f("notes","ملاحظات")],
    [f("bookingNo","رقم الحجز"),f("customer","العميل"),f("date","تاريخ الطلب","date"),f("reason","سبب الإلغاء/الاسترداد","textarea"),f("refundAmount","مبلغ الاسترداد","number"),f("refundMethod","طريقة الاسترداد","select",["نقدي","بطاقة","تحويل","محفظة"]),f("voucherNo","مرجع مستند الاسترداد"),f("status","الحالة","select",["طلب","معتمد","مسترد","مرفوض"])],
    [f("from","من تاريخ","date"),f("to","إلى تاريخ","date"),f("resource","المورد"),f("service","الخدمة"),f("status","الحالة")],
    [f("subscriptionNo","رقم الاشتراك"),f("customer","العميل"),f("phone","الهاتف","tel"),f("package","الباقة"),f("service","الخدمة"),f("partyId","رقم حساب العميل"),f("invoiceId","الفاتورة المرتبطة"),f("price","قيمة الاشتراك","number"),f("totalSessions","إجمالي الجلسات","number"),f("remainingSessions","الجلسات المتبقية","number"),f("startDate","بداية الاشتراك","date"),f("endDate","نهاية الاشتراك","date"),f("status","الحالة","select",["مسودة","قائمة انتظار","نشط","منتهي","مستهلك","ملغي"])]
  ],
};
moduleFields.playgrounds = moduleFields["custom-bookings"].map((fields, index) => fields.map((field) => {
  if (index === 1 && field.key === "businessType") return { ...field, label: "نوع المنشأة الرياضية" };
  if (index === 2 && field.key === "name") return { ...field, label: "اسم العميل/الفريق" };
  if (index === 3 && field.key === "resourceNo") return { ...field, label: "كود الملعب" };
  if (index === 3 && field.key === "name") return { ...field, label: "اسم الملعب" };
  if (index === 3 && field.key === "kind") return { ...field, label: "نوع الملعب" };
  if (index === 4 && field.key === "serviceCode") return { ...field, label: "كود نوع الحجز" };
  if (index === 4 && field.key === "name") return { ...field, label: "نوع الحجز" };
  if (index === 4 && field.key === "duration") return { ...field, label: "مدة اللعب بالدقائق" };
  if (index === 4 && field.key === "resourceKind") return { ...field, label: "نوع الملعب المطلوب" };
  if (index === 5 && field.key === "customer") return { ...field, label: "العميل/الفريق" };
  if (index === 5 && field.key === "service") return { ...field, label: "نوع الحجز" };
  if (index === 5 && field.key === "resource") return { ...field, label: "الملعب" };
  if (index === 5 && field.key === "duration") return { ...field, label: "مدة اللعب بالدقائق" };
  return field;
}));
moduleFields.shipping = [
  [],
  [f("trackingNo","رقم التتبع / الباركود"),f("createdAt","تاريخ التسجيل","date"),f("merchant","التاجر"),f("senderName","اسم الراسل"),f("senderPhone","هاتف الراسل","tel"),f("senderAddress","عنوان الراسل","textarea"),f("recipient","اسم المستلم"),f("recipientPhone","موبايل المستلم","tel"),f("recipientPhone2","هاتف بديل للمستلم","tel"),f("recipientAddress","عنوان المستلم بالتفصيل","textarea"),f("governorate","المحافظة"),f("city","المدينة / المركز"),f("region","المنطقة / الحي"),f("contents","محتويات الشحنة"),f("weight","الوزن بالكيلو","number"),f("collectionAmount","مبلغ التحصيل عند الاستلام","number"),f("collectedAmount","المبلغ المحصل فعليًا","number"),f("deliveredItems","الكمية المسلمة","number"),f("remainingItems","الكمية المتبقية","number"),f("shippingFee","سعر الشحن المحفوظ وقت التسجيل","number"),f("returnFee","رسوم المرتجع المحفوظة","number"),f("courier","المندوب"),f("attempts","عدد محاولات التوصيل","number"),f("delayReason","سبب التأجيل","textarea"),f("nextAttemptDate","موعد إعادة المحاولة","date"),f("returnReason","سبب المرتجع","textarea"),f("deliveryProof","كود / وصف إثبات التسليم"),f("deliveredAt","تاريخ ووقت التسليم","datetime-local"),f("status","الحالة","select",["جديدة","في المخزن","جاهزة للتوزيع","مع المندوب","تم التسليم","تسليم جزئي","مؤجلة","مرتجع","ملغاة"]),f("notes","ملاحظات","textarea")],
  [f("region","المنطقة"),f("courier","المندوب"),f("trackingNo","رقم التتبع / الباركود"),f("shipmentCount","عدد الشحنات","number"),f("assignedAt","تاريخ التوزيع","date"),f("deliverySheetNo","رقم كشف التسليم"),f("status","الحالة","select",["قيد التجهيز","تم التوزيع","تم التسليم للمندوب","مغلق"])],
  [f("trackingNo","رقم التتبع / الباركود"),f("merchant","التاجر"),f("recipient","المستلم"),f("receivedAt","تاريخ الاستلام","date"),f("nextAttemptDate","موعد إعادة المحاولة","date"),f("warehouseLocation","مكان التخزين"),f("returnedQuantity","الكمية المرتجعة / المتبقية","number"),f("returnReason","سبب المرتجع","textarea"),f("returnFee","رسوم المرتجع المحفوظة","number"),f("status","الحالة","select",["مستلمة بالمخزن","جاهزة للتوزيع","مرتجع قيد الفحص","مرتجع للتاجر","تمت الإعادة"])],
  [f("settlementNo","رقم التسوية"),f("kind","نوع التسوية","select",["تقفيل مندوب","تسوية تاجر"]),f("courier","المندوب"),f("merchant","التاجر"),f("fromDate","من تاريخ","date"),f("toDate","إلى تاريخ","date"),f("deliveredCount","عدد الشحنات المسلمة","number"),f("collectionTotal","إجمالي التحصيل","number"),f("shippingTotal","رسوم الشحن","number"),f("returnFees","رسوم المرتجعات","number"),f("commission","العمولة","number"),f("requiredDeposit","المطلوب توريده","number"),f("deposited","المورد فعليًا","number"),f("shortage","العجز","number"),f("netPayable","صافي مستحق التاجر","number"),f("voucherNo","رقم سند/قيد الصرف"),f("status","الحالة","select",["مسودة","بانتظار الاعتماد","معتمدة","تم التوريد","تم الصرف"])],
  [f("merchantCode","كود التاجر"),f("name","اسم التاجر"),f("phone","الهاتف","tel"),f("address","العنوان","textarea"),f("settlementCycle","دورية التسوية","select",["يومي","أسبوعي","نصف شهري","شهري"]),f("portalUsername","اسم دخول التاجر"),f("balance","الرصيد المستحق","number"),f("status","الحالة","select",["نشط","موقوف"])],
  [f("regionCode","كود المنطقة"),f("name","اسم المنطقة"),f("governorate","المحافظة"),f("city","المدينة"),f("shippingFee","سعر الشحن الأساسي","number"),f("baseWeight","الوزن الأساسي بالكيلو","number"),f("extraWeightFee","رسوم كل كيلو إضافي","number"),f("returnFee","رسوم المرتجع","number"),f("estimatedDays","مدة التوصيل بالأيام","number"),f("status","الحالة","select",["نشطة","موقوفة"])],
  [f("courierCode","كود المندوب"),f("name","اسم المندوب"),f("phone","رقم الهاتف","tel"),f("portalUsername","اسم مستخدم حساب المندوب"),f("nationalId","الرقم القومي"),f("governorate","المحافظة"),f("regions","مناطق التغطية"),f("vehicleType","وسيلة التوصيل","select",["موتوسيكل","سيارة","دراجة","سيرًا على الأقدام","أخرى"]),f("vehicleNo","رقم المركبة"),f("commissionType","طريقة العمولة","select",["مبلغ ثابت للشحنة","نسبة من رسوم الشحن"]),f("commissionRate","قيمة العمولة","number"),f("status","الحالة","select",["نشط","موقوف"])],
  [f("reportName","اسم التقرير"),f("fromDate","من تاريخ","date"),f("toDate","إلى تاريخ","date"),f("region","المنطقة"),f("merchant","التاجر"),f("courier","المندوب"),f("notes","ملاحظات","textarea")],
  [f("merchant","التاجر"),f("region","المنطقة"),f("shippingFee","سعر الشحن الخاص","number"),f("baseWeight","الوزن الأساسي بالكيلو","number"),f("extraWeightFee","رسوم كل كيلو إضافي","number"),f("returnFee","رسوم المرتجع الخاصة","number"),f("status","الحالة","select",["نشطة","موقوفة"])],
  [f("complaintNo","رقم الشكوى"),f("trackingNo","رقم التتبع"),f("merchant","التاجر"),f("customerName","اسم مقدم الشكوى"),f("phone","رقم التواصل","tel"),f("type","نوع الشكوى","select",["تأخير التوصيل","تلف الشحنة","فقد الشحنة","مبلغ التحصيل","سلوك المندوب","رسوم الشحن","أخرى"]),f("description","تفاصيل الشكوى","textarea"),f("priority","الأولوية","select",["عادية","عاجلة","حرجة"]),f("assignedTo","المسؤول عن المتابعة"),f("openedAt","تاريخ الشكوى","date"),f("resolution","الإجراء والحل","textarea"),f("status","الحالة","select",["جديدة","قيد المتابعة","تم الحل","مغلقة"])]
];
const EMPTY_ROWS: RecordRow[] = [];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "biz-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => new Date().toLocaleDateString("en-CA");
type Props = { page: string; businessDomainKey?: string; snapshot: ShopSnapshot; onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>; onNavigate: (page: string) => void; allowedSystemKeys?: string[]; textOverrides?: Record<string, string>; userRole?: string; username?: string };

export default function BusinessSystemsScreen({ page, businessDomainKey = "", snapshot, onCommit, onNavigate, allowedSystemKeys, textOverrides = {}, userRole = "", username = "" }: Props) {
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const currencyLabel = formatMoney(0, currencyCode).replace(/^0\s*/, "");
  const invoiceGeneralSettings = snapshot.systemSettings.preferences?.general && typeof snapshot.systemSettings.preferences.general === "object"
    ? snapshot.systemSettings.preferences.general as Record<string, unknown>
    : {};
  const invoiceLogoDataUrl = String(invoiceGeneralSettings.logoDataUrl || "").startsWith("data:image/")
    ? String(invoiceGeneralSettings.logoDataUrl)
    : "";
  const invoiceCompanyName = String(invoiceGeneralSettings.companyName || snapshot.businessStoreName || snapshot.name || "فاتورة مبيعات");
  const invoiceCompanyAddress = String(invoiceGeneralSettings.address || "").trim();
  const invoiceCompanyPhone = String(invoiceGeneralSettings.phone || "").trim();
  const invoiceCompanyTaxNumber = String(invoiceGeneralSettings.taxNumber || "").trim();
  const invoiceCompanyRegistration = String(invoiceGeneralSettings.businessRegistrationNumber || "").trim();
  const shippingNavigationModules: Record<string, string> = { "المناديب": "module-08" };
  const shippingSystemAliases: Record<string, string> = { "المناديب": "shipping" };
  const bookingNavigationModules: Record<string, string> = {
    "الحجوزات": "module-01",
    "مواعيد الحجوزات": "module-06",
    "عملاء الحجوزات": "module-03",
    "حجوزات الطلاب": "module-03",
    "طلاب الحجوزات": "module-03",
    "مقدمو الخدمة": "module-04",
    "خدمات الحجوزات": "module-05",
    "المواد والحصص": "module-05",
    "باقات الحجوزات": "module-07",
    "اشتراكات الحجوزات": "module-11",
    "مدفوعات الحجوزات": "module-08",
    "تقارير الحجوزات": "module-10",
    "إعدادات الحجز": "module-02"
  };
  const bookingSystemAliases: Record<string, string> = {
    "حجوزات المرضى": "custom-bookings",
    "حجوزات الأعضاء": "custom-bookings",
    "حجوزات العملاء": "custom-bookings",
    "حجوزات الطلاب": "custom-bookings",
    "حجوزات الملاعب": "playgrounds",
    "مواعيد الموكلين": "custom-bookings",
    "حجوزات السفر": "custom-bookings",
    "دروس القيادة": "custom-bookings",
    "معاينات العملاء": "custom-bookings"
  };
  const activeBookingDomain = String(businessDomainKey || snapshot.businessDomainKey || "custom");
  const bookingDomainHint = [
    activeBookingDomain, snapshot.businessDomainKey, snapshot.businessDomainName,
    snapshot.businessStoreName, snapshot.businessSpecialization
  ].filter(Boolean).join(" ").toLocaleLowerCase();
  const isTeacherBookingDomain = activeBookingDomain === "teachers" ||
    /teacher|مدرس|تعليم|دروس/.test(bookingDomainHint) ||
    ["حجوزات الطلاب","نظام إدارة المدرسين","المواد والحصص"].includes(page);
  const bookingNavigationSystemKey = activeBookingDomain === "playgrounds" ? "playgrounds" : "custom-bookings";
  const selected = (page === "الحجوزات" && activeBookingDomain === "playgrounds" ? systems.find((system) => system.key === "playgrounds") : undefined)
    || systems.find((system) => system.name === page)
    || systems.find((system) => system.key === (shippingSystemAliases[page] || bookingSystemAliases[page] || (shippingNavigationModules[page] ? "shipping" : bookingNavigationModules[page] ? bookingNavigationSystemKey : "")));
  const selectedSystemKey = selected?.key || "";
  const isBookingSystem = selectedSystemKey === "custom-bookings" || selectedSystemKey === "playgrounds";
  const isRealEstateViewing = isBookingSystem && activeBookingDomain === "real-estate";
  const bookingDomainProfile: Record<string, { title: string; description: string; customerLabel: string; resourceLabel: string; serviceLabel: string }> = {
    clinic: { title: "حجوزات العيادة", description: "إدارة المرضى والأطباء والخدمات الطبية ومواعيد الكشف والتحصيل.", customerLabel: "المريض", resourceLabel: "الطبيب", serviceLabel: "الكشف / الخدمة" },
    teachers: { title: "حجوزات الطلاب والحصص", description: "تنظيم الطلاب والمدرسين والحصص والمواعيد والاشتراكات.", customerLabel: "الطالب", resourceLabel: "المدرس", serviceLabel: "الحصة / المادة" },
    "law-office": { title: "مواعيد الموكلين والجلسات", description: "تنظيم مواعيد الموكلين والاستشارات والجلسات مع المحامين المسؤولين.", customerLabel: "الموكل", resourceLabel: "المحامي", serviceLabel: "الاستشارة / الجلسة" },
    "flight-booking": { title: "حجوزات السفر", description: "إدارة طلبات المسافرين ومواعيد الرحلات ومتابعة الحجوزات.", customerLabel: "المسافر", resourceLabel: "شركة الطيران", serviceLabel: "الرحلة" },
    "driving-school": { title: "جدولة دروس القيادة", description: "تنظيم المتدربين والمدربين والمركبات والدروس والاختبارات.", customerLabel: "المتدرب", resourceLabel: "المدرب", serviceLabel: "الدرس / الاختبار" },
    playgrounds: { title: "حجوزات الملاعب", description: "إدارة الفرق والعملاء والملاعب والفترات الزمنية والحجوزات.", customerLabel: "العميل / الفريق", resourceLabel: "الملعب", serviceLabel: "نوع الحجز" },
    gym: { title: "حجوزات الأعضاء والحصص", description: "تنظيم مواعيد الأعضاء والمدربين والحصص والخدمات والاشتراكات.", customerLabel: "العضو", resourceLabel: "المدرب", serviceLabel: "الحصة / الخدمة" },
    salon: { title: "حجوزات العملاء والخدمات", description: "تنظيم مواعيد العملاء والحلاقين والخدمات ومدد التنفيذ والأسعار.", customerLabel: "العميل", resourceLabel: "الحلاق / مقدم الخدمة", serviceLabel: "الخدمة" },
    "real-estate": { title: "معاينات العملاء", description: "تنظيم معاينات العقارات والوحدات مع العملاء ومندوبي المبيعات.", customerLabel: "العميل", resourceLabel: "المندوب / المسوق", serviceLabel: "العقار / الوحدة" },
    restaurant: { title: "حجوزات المطعم", description: "تنظيم حجوزات الخدمات ومواعيد تنفيذها داخل المطعم.", customerLabel: "العميل", resourceLabel: "الشيف", serviceLabel: "الخدمة" },
    custom: { title: "الحجوزات", description: "إدارة إعدادات الحجز والعملاء والموارد والخدمات والمواعيد والاشتراكات والتحصيل.", customerLabel: "العميل", resourceLabel: "المورد", serviceLabel: "الخدمة" }
  };
  const bookingProfile = (isTeacherBookingDomain ? bookingDomainProfile.teachers : bookingDomainProfile[activeBookingDomain]) || (activeBookingDomain === "cafe" ? bookingDomainProfile.restaurant : bookingDomainProfile.custom);
  const bookingModuleLabels: Record<string, Record<string, string>> = {
    clinic: { "module-03": "المرضى", "module-04": "الأطباء والتخصصات", "module-05": "الكشوف والخدمات الطبية", "module-06": "مواعيد المرضى", "module-07": "الباقات العلاجية", "module-08": "مدفوعات المرضى", "module-09": "إلغاء واسترداد المواعيد", "module-10": "تقارير العيادة", "module-11": "اشتراكات المرضى" },
    restaurant: { "module-03": "العملاء", "module-04": "الشيفات ومقدمو الخدمة", "module-05": "الخدمات", "module-06": "حجوزات المطعم", "module-07": "باقات الحجوزات", "module-08": "مدفوعات الحجوزات", "module-09": "إلغاء واسترداد الحجوزات", "module-10": "تقارير الحجوزات", "module-11": "اشتراكات العملاء" },
    teachers: { "module-03": "الطلاب", "module-04": "المدرسون", "module-05": "المواد والحصص", "module-07": "الباقات التعليمية", "module-08": "مدفوعات الطلاب", "module-09": "إلغاء واسترداد الحصص", "module-10": "تقارير التعليم", "module-11": "اشتراكات الطلاب" },
    "law-office": { "module-03": "الموكلون", "module-04": "المحامون", "module-05": "الاستشارات والخدمات القانونية", "module-06": "مواعيد الموكلين والجلسات", "module-07": "باقات الاستشارات", "module-08": "الأتعاب والدفعات", "module-09": "إلغاء واسترداد المواعيد", "module-10": "تقارير المكتب", "module-11": "اتفاقيات الأتعاب" },
    "flight-booking": { "module-03": "المسافرون", "module-04": "شركات الطيران والناقلون", "module-05": "الرحلات وخدمات السفر", "module-06": "حجوزات الرحلات", "module-07": "عروض السفر", "module-08": "مدفوعات الحجوزات", "module-09": "إلغاء واسترداد التذاكر", "module-10": "تقارير السفر", "module-11": "برامج العملاء" },
    "driving-school": { "module-03": "المتدربون", "module-04": "المدربون والمركبات", "module-05": "الدروس والاختبارات", "module-06": "جدول دروس القيادة", "module-07": "باقات التدريب", "module-08": "رسوم التدريب", "module-09": "إلغاء واسترداد الدروس", "module-10": "تقارير التدريب", "module-11": "اشتراكات المتدربين" },
    playgrounds: { "module-03": "الفرق والعملاء", "module-04": "الملاعب", "module-05": "أنواع الحجز", "module-06": "جدول حجوزات الملاعب", "module-07": "باقات الملاعب", "module-08": "المدفوعات والعربون", "module-09": "الإلغاء والاسترداد", "module-10": "تقارير الإشغال", "module-11": "اشتراكات العملاء" },
    gym: { "module-03": "الأعضاء", "module-04": "المدربون والقاعات", "module-05": "الحصص والخدمات", "module-06": "جدول حصص الأعضاء", "module-07": "باقات التدريب", "module-08": "مدفوعات الأعضاء", "module-09": "إلغاء واسترداد الحصص", "module-10": "تقارير التدريب", "module-11": "اشتراكات الأعضاء" },
    salon: { "module-03": "العملاء", "module-04": "الحلاقون ومقدمو الخدمة", "module-05": "الخدمات والأسعار", "module-06": "جدول حجوزات العملاء", "module-07": "باقات الخدمات", "module-08": "مدفوعات العملاء", "module-09": "إلغاء واسترداد الحجوزات", "module-10": "تقارير الحجوزات", "module-11": "اشتراكات العملاء" },
    "real-estate": { "module-03": "العملاء", "module-04": "مندوبو المعاينة", "module-05": "العقارات والوحدات", "module-06": "جدول معاينات العملاء" }
  };
  const bookingModuleLabel = (key: string, fallback: string) => (isTeacherBookingDomain ? bookingModuleLabels.teachers?.[key] : bookingModuleLabels[activeBookingDomain]?.[key]) || (activeBookingDomain === "cafe" ? bookingModuleLabels.restaurant?.[key] : undefined) || fallback;
  const packageUsageLabel = isTeacherBookingDomain || ["gym","driving-school"].includes(activeBookingDomain) ? "الحصص" : activeBookingDomain === "salon" ? "الزيارات" : activeBookingDomain === "law-office" ? "الاستشارات" : activeBookingDomain === "restaurant" || activeBookingDomain === "cafe" ? "الخدمات" : "الجلسات";
  const bookingPageTitle = isBookingSystem ? bookingProfile.title : selected?.name || page;
  const bookingPageDescription = isBookingSystem ? bookingProfile.description : selected?.description || "";
  const dataSystemKey = selectedSystemKey;
  const [activeModule, setActiveModule] = useState(selected?.modules[0]?.key || "");
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [recordFormOpen, setRecordFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [shippingFilters, setShippingFilters] = useState({ status: "", merchant: "", courier: "", region: "", from: "", to: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessageState] = useState("");
  const setMessage = (value: string) => {
    setMessageState(value);
    if (typeof window !== "undefined") {
      const tone = /تعذر|لا يمكن|خطأ|غير صحيح|غير متاح|مرفوض|فشل|مطلوب|يلزم|لا يكفي/.test(value) ? "error" : "success";
      window.dispatchEvent(new CustomEvent("ree:feedback", { detail: value ? { text: value, tone } : null }));
    }
  };
  const [certificateToPrint, setCertificateToPrint] = useState<RecordRow | null>(null);
  const [orderToPrint, setOrderToPrint] = useState<RecordRow | null>(null);
  const [kitchenToPrint, setKitchenToPrint] = useState<RecordRow | null>(null);
  const [orderLines, setOrderLines] = useState<Array<{ itemCode: string; itemName: string; quantity: number; unitPrice: number }>>([]);
  const [draftItemCode, setDraftItemCode] = useState("");
  const [draftItemQuantity, setDraftItemQuantity] = useState("1");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [reportSection, setReportSection] = useState("all");
  const [bookingInvoiceTarget, setBookingInvoiceTarget] = useState<RecordRow | null>(null);
  const [bookingInvoicePrice, setBookingInvoicePrice] = useState("");
  const [bookingInvoicePreview, setBookingInvoicePreview] = useState<{ row: RecordRow; invoice: ShopSnapshot["docs"][number] } | null>(null);
  const [bookingExtraItemId, setBookingExtraItemId] = useState("");
  const [bookingExtraQuantity, setBookingExtraQuantity] = useState("1");
  const [bookingExtraLines, setBookingExtraLines] = useState<Array<{ itemId: string; quantity: number }>>([]);
  const [bookingPaymentTarget, setBookingPaymentTarget] = useState<{ row: RecordRow; moduleKey: string } | null>(null);
  const [bookingPaymentAmount, setBookingPaymentAmount] = useState("");
  const [bookingPaymentMethod, setBookingPaymentMethod] = useState("نقدي");
  const [bookingPaymentTreasuryId, setBookingPaymentTreasuryId] = useState("");
  const [studentRecordDetail, setStudentRecordDetail] = useState<{ student: RecordRow; section: "subscriptions" | "payments" } | null>(null);
  const [bookingCalendarDate, setBookingCalendarDate] = useState(today());
  const [bookingCalendarMode, setBookingCalendarMode] = useState<"day" | "week">("week");
  const [subscriptionPackageTarget, setSubscriptionPackageTarget] = useState<RecordRow | null>(null);
  const [packageChooserOpen, setPackageChooserOpen] = useState(false);
  const [subscriptionCustomer, setSubscriptionCustomer] = useState("");
  const [subscriptionPhone, setSubscriptionPhone] = useState("");
  const [subscriptionDiscount, setSubscriptionDiscount] = useState("0");
  const [bookingCustomerCreateOpen, setBookingCustomerCreateOpen] = useState(false);
  const [bookingCustomerCreateName, setBookingCustomerCreateName] = useState("");
  const [bookingCustomerCreatePhone, setBookingCustomerCreatePhone] = useState("");
  const [bookingCustomerCreateTarget, setBookingCustomerCreateTarget] = useState<"booking" | "subscription">("booking");
  const [subscriptionPartyIds, setSubscriptionPartyIds] = useState<string[]>([""]);
  const [subscriptionSaleBatchId, setSubscriptionSaleBatchId] = useState("");
  const [subscriptionStartDate, setSubscriptionStartDate] = useState("");
  const [subscriptionEndDate, setSubscriptionEndDate] = useState("");
  const [capitalKind, setCapitalKind] = useState<"إضافة" | "سحب">("إضافة");
  const [capitalAmount, setCapitalAmount] = useState("");
  const [capitalAccount, setCapitalAccount] = useState("0");
  const [capitalNote, setCapitalNote] = useState("");
  const [cashierDiscountLimit, setCashierDiscountLimit] = useState(String(snapshot.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10));
  const [adminCommerceTab, setAdminCommerceTab] = useState<"shipping" | "offers">("offers");
  useEffect(() => {
    setActiveModule(selectedSystemKey ? (bookingNavigationModules[page] || shippingNavigationModules[page] || "module-01") : "");
    setEditing(null); setForm({}); setRecordFormOpen(false); setQuery(""); setOrderLines([]); setAdminCommerceTab("offers");
  }, [selectedSystemKey, activeBookingDomain, page]);
  const allData = snapshot.businessSystems && typeof snapshot.businessSystems === "object"
    ? snapshot.businessSystems as Record<string, Record<string, RecordRow[]>>
    : {};
  // Every booking-enabled domain owns its own service master (teachers, clinic, salon,
  // gym, law office, travel, driving school, playgrounds, real estate, restaurant/cafe, etc.).
  // Booking records live in the shared booking workspace, so resolve services from both
  // the workspace and the active domain's own module-05; never hard-code one domain.
  const bookingDomainDataKeys = [...new Set([
    activeBookingDomain,
    ...(activeBookingDomain === "cafe" ? ["restaurant"] : []),
    ...(activeBookingDomain === "restaurant" ? ["cafe"] : [])
  ])];
  const bookingServiceRows = [...new Map([
    ...bookingDomainDataKeys.flatMap((domainKey) => allData[domainKey]?.["module-05"] || []),
    ...(allData[dataSystemKey]?.["module-05"] || [])
  ].map((row) => [String(row.id || (String(row.branchId || "shared") + ":" + normalizeBookingServiceName(row.name))), row] as const).filter(([key]) => Boolean(key))).values()];
  const bookingServiceRowsForBranch = (branchId: unknown) => bookingServiceRows.filter((row) =>
    !row.branchId || !branchId || String(row.branchId) === String(branchId)
  );
  const activeModuleDef = selected?.modules.find((item) => item.key === activeModule);
  const isPackageManagementModule = isBookingSystem && activeModuleDef?.key === "module-07" && /باقة|باقات/.test(bookingModuleLabel("module-07", activeModuleDef.label));
  const moduleIndex = selected && activeModuleDef ? selected.modules.findIndex((item) => item.key === activeModuleDef.key) : -1;
  const dynamicFieldRefs: Record<string, Record<string, Record<string, [string, string]>>> = {
    clinic: {
      "module-04": { patient:["module-02","name"], doctor:["module-03","name"] },
      "module-05": { patient:["module-02","name"], doctor:["module-03","name"] },
      "module-06": { patient:["module-02","name"], doctor:["module-03","name"] },
      "module-07": { patient:["module-02","name"] },
      "module-08": { patient:["module-02","name"] },
      "module-09": { patient:["module-02","name"] }
    },
    pharmacy: {
      "module-03": { itemCode:["module-02","code"], batchNo:["module-04","batchNo"] },
      "module-04": { code:["module-02","code"] },
      "module-06": { itemCode:["module-02","code"], batchNo:["module-04","batchNo"] },
      "module-07": { originalInvoice:["module-03","invoiceNo"], itemCode:["module-03","itemCode"] }
    },
    gym: {
      "module-04": { memberNo:["module-02","memberNo"], plan:["module-03","name"] },
      "module-05": { memberNo:["module-02","memberNo"] },
      "module-07": { memberNo:["module-02","memberNo"], trainer:["module-06","name"] },
      "module-08": { memberNo:["module-02","memberNo"] }
    },
    shipping: {
      "module-02": { merchant:["module-06","name"], region:["module-07","name"], courier:["module-08","name"] },
      "module-03": { region:["module-07","name"], courier:["module-08","name"] },
      "module-04": { merchant:["module-06","name"] },
      "module-05": { merchant:["module-06","name"], courier:["module-08","name"] },
      "module-10": { merchant:["module-06","name"], region:["module-07","name"] },
      "module-11": { trackingNo:["module-02","trackingNo"], merchant:["module-06","name"] }
    },
    "custom-bookings": {
      "module-06": { customer:["module-03","name"], service:["module-05","name"], resource:["module-04","name"], subscriptionId:["module-11","subscriptionNo"] },
      "module-07": { service:["module-05","name"] },
      "module-11": { customer:["module-03","name"], package:["module-07","name"], service:["module-05","name"] },
      "module-08": { customer:["module-03","name"], bookingNo:["module-06","bookingNo"] },
      "module-09": { customer:["module-03","name"], bookingNo:["module-06","bookingNo"] }
    },
    salon: {
      "module-03": { client:["module-02","name"], service:["module-05","name"], employee:["module-04","name"] },
      "module-06": { bookingNo:["module-03","bookingNo"], client:["module-02","name"], service:["module-05","name"] },
      "module-07": { employee:["module-04","name"] }
    },
    "driving-school": {
      "module-05": { trainee:["module-02","name"], instructor:["module-03","name"], vehicle:["module-04","vehicle"], lessonNo:["module-06","lessonNo"] },
      "module-07": { trainee:["module-02","name"], instructor:["module-03","name"], lessonNo:["module-06","lessonNo"] },
      "module-08": { trainee:["module-02","name"] },
      "module-09": { trainee:["module-02","name"] },
      "module-10": { trainee:["module-02","name"], instructor:["module-03","name"], program:["module-06","title"] }
    },
    "computer-shop": {
      "module-04": { itemCode:["module-05","itemCode"] },
      "module-07": { serial:["module-04","serial"] },
      "module-08": { serial:["module-04","serial"] },
      "module-06": { itemCode:["module-05","itemCode"], customer:["module-09","name"], supplier:["module-09","name"] },
      "module-11": { originalInvoice:["module-06","invoiceNo"], itemCode:["module-06","itemCode"] }
    },
    "spare-parts": {
      "module-04": { partNo:["module-02","partNo"], vehicle:["module-03","brand"], model:["module-03","model"] },
      "module-07": { itemCode:["module-02","code"], customer:["module-08","name"], supplier:["module-08","name"] },
      "module-09": { originalInvoice:["module-07","invoiceNo"], itemCode:["module-07","itemCode"] }
    },
    "real-estate": {
      "module-04": { property:["module-02","name"], customer:["module-03","name"] },
      "module-05": { contractNo:["module-04","contractNo"], customer:["module-03","name"] },
      "module-06": { broker:["module-03","name"], property:["module-02","name"], dealNo:["module-04","contractNo"] },
      "module-07": { property:["module-02","name"] },
      "module-08": { property:["module-02","name"] },
      "module-09": { property:["module-02","name"] }
    },
    "law-office": {
      "module-03": { client:["module-02","name"], court:["module-04","name"], lawyer:["module-07","name"] },
      "module-05": { caseNo:["module-03","caseNo"], court:["module-04","name"] },
      "module-06": { caseNo:["module-03","caseNo"], assignedTo:["module-07","name"] },
      "module-08": { caseNo:["module-03","caseNo"], client:["module-02","name"] },
      "module-09": { caseNo:["module-03","caseNo"], client:["module-02","name"] }
    },
    "clothing-commerce": {
      "module-03": { code:["module-02","code"], name:["module-02","name"] },
      "module-04": { code:["module-02","code"], name:["module-02","name"], barcode:["module-02","barcode"] },
      "module-05": { code:["module-02","code"], name:["module-02","name"], barcode:["module-02","barcode"] },
      "module-06": { code:["module-02","code"], name:["module-02","name"] }
    },
    "commerce-operations": {
      "module-05": { courier:["module-02","name"], shippingCompany:["module-03","name"], district:["module-04","district"], marketer:["module-08","name"] },
      "module-06": { courier:["module-02","name"] },
      "module-07": { company:["module-03","name"] },
      "module-09": { marketer:["module-08","name"] },
      "module-10": { marketer:["module-08","name"] },
    }
  };
  dynamicFieldRefs.playgrounds = dynamicFieldRefs["custom-bookings"];
  const storedBookingSettings = (allData[dataSystemKey]?.["module-02"] || [])[0] || {};
  const bookingSettings = isBookingSystem ? {
    ...storedBookingSettings,
    customerLabel: bookingProfile.customerLabel,
    resourceLabel: bookingProfile.resourceLabel,
    serviceLabel: bookingProfile.serviceLabel
  } : storedBookingSettings;
  const selectedBookingBranchId = String(form.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "");
  const packageRowsForSale = isPackageManagementModule ? (allData[dataSystemKey]?.["module-07"] || []).filter((row) => !row.branchId || String(row.branchId) === selectedBookingBranchId) : [];
  const bookingSupplierParties = isBookingSystem
    ? snapshot.parties.filter((party) => party.c === 0 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, selectedBookingBranchId))
    : [];
  const isPartyDirectoryBooking = isBookingSystem && (["clinic","teachers"].includes(activeBookingDomain) || isTeacherBookingDomain);
  const clinicPatientParties = isBookingSystem
    ? snapshot.parties.filter((party) => party.c === 1 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, selectedBookingBranchId))
    : [];
  const clinicPatientDirectoryRows: RecordRow[] = isBookingSystem
    ? snapshot.parties.filter((party) => party.c === 1 && isPartyAvailableInBranch(snapshot, party as Party, selectedBookingBranchId)).map((party) => {
        const balance = getPartyBranchBalance(snapshot, party as Party, selectedBookingBranchId);
        return {
          id: party.id, customerNo: party.code || "", name: party.n, phone: party.phone, email: party.email || "",
          status: party.off ? "موقوف" : "نشط", partyId: party.id, branchId: party.branchId || selectedBookingBranchId,
          balance: getPackagePrepaidBalance(balance),
          availableCredit: getPackageAvailableCredit(balance, party.creditLimit),
          amount: Number((party as unknown as Record<string, unknown>).amount || 0),
          studentFeeInvoiceId: String((party as unknown as Record<string, unknown>).studentFeeInvoiceId || ""),
          studentFeeInvoiceCode: String((party as unknown as Record<string, unknown>).studentFeeInvoiceCode || ""),
          studentFeePaid: Number((party as unknown as Record<string, unknown>).studentFeePaid || 0)
        };
      })
    : [];
  // The student directory is backed by the shared customer master. Do not require a
  // second shadow record ID: older students may have a valid customer account without
  // a matching module-03 record, and package sales must still select that existing account.
  const bookingPackageCustomerParties = clinicPatientParties;
  const clinicDoctorDirectoryRows: RecordRow[] = isBookingSystem
    ? snapshot.parties.filter((party) => party.c === 0 && isPartyAvailableInBranch(snapshot, party as Party, selectedBookingBranchId)).map((party) => {
        const configured: Partial<RecordRow> = (allData[dataSystemKey]?.["module-04"] || []).find((row) =>
          String(row.resourcePartyId || row.partyId || "") === party.id || (!row.resourcePartyId && !row.partyId && String(row.name || "") === party.n)
        ) || {};
        return {
          ...configured, id: String(configured.id || party.id), partyId: party.id, resourcePartyId: party.id,
          resourceNo: String(configured.resourceNo || party.code || ""), name: party.n,
          kind: String(configured.kind || bookingProfile.resourceLabel), phone: party.phone,
          seller: String(configured.seller || ""), capacity: Number(configured.capacity || 1),
          status: party.off ? "موقوف" : String(configured.status || "نشط"),
          branchId: String(configured.branchId || party.branchId || selectedBookingBranchId)
        };
      })
    : [];
  const baseActiveFields = selected && moduleIndex >= 0 ? (moduleFields[dataSystemKey]?.[moduleIndex] || selected.fields) : [];
  const bookingCustomerDirectoryModule = isBookingSystem && activeModuleDef?.key === "module-03";
  const teacherStudentModule = bookingCustomerDirectoryModule && isTeacherBookingDomain;
  const activeFields = selected && activeModuleDef ? [
    ...baseActiveFields,
    ...(teacherStudentModule ? [f("amount", "المبلغ المبدئي", "number"), f("balance", "الرصيد", "number")] : [])
  ].map((field) => {
    const reference = dynamicFieldRefs[selected.key]?.[activeModuleDef.key]?.[field.key];
    if (!reference) {
      if (isBookingSystem && activeModuleDef.key === "module-04" && ["resourceNo","name","kind"].includes(field.key)) return { ...field, label: field.key === "resourceNo" ? `كود ${bookingSettings.resourceLabel}` : field.key === "name" ? `اسم ${bookingSettings.resourceLabel}` : `نوع ${bookingSettings.resourceLabel}` };
      if (isBookingSystem && isTeacherBookingDomain && activeModuleDef.key === "module-05" && ["name","category","duration"].includes(field.key)) return { ...field, label: field.key === "name" ? "اسم المادة / الحصة" : field.key === "category" ? "المادة الدراسية" : "مدة الحصة بالدقائق" };
      if (isBookingSystem && activeModuleDef.key === "module-05" && field.key === "resourceKind") return { ...field, label: `نوع ${bookingSettings.resourceLabel} المطلوب` };
      if (isBookingSystem && activeModuleDef.key === "module-10" && field.key === "resource") return { ...field, label: bookingSettings.resourceLabel };
      if (isBookingSystem && activeModuleDef.key === "module-04" && field.key === "seller") return { ...field, options: snapshot.sellers.filter((seller) => !seller.off).map((seller) => seller.n) };

      return field;
    }
    const clinicCustomerReference = isPartyDirectoryBooking && field.key === "customer" && reference[0] === "module-03";
    const clinicDoctorReference = isPartyDirectoryBooking && activeModuleDef.key === "module-06" && field.key === "resource";
    const referencedRows = clinicCustomerReference ? clinicPatientDirectoryRows : clinicDoctorReference ? [] : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "service" ? bookingServiceRows : allData[dataSystemKey]?.[reference[0]] || [];
    const selectedBranch = String(form.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || "");
    const branchRows = isBookingSystem && ["module-06","module-07"].includes(activeModuleDef.key) && !clinicCustomerReference
      ? referencedRows.filter((row) => !row.branchId || String(row.branchId) === selectedBranch)
      : referencedRows;
    const selectedBookingService = findBookingServiceByName(bookingServiceRowsForBranch(form.branchId || selectedBookingBranchId), form.service);
    const eligibleRows = isBookingSystem && activeModuleDef.key === "module-06" && field.key === "subscriptionId"
      ? branchRows.filter((row) =>
          ["نشط","مدفوع جزئيًا"].includes(String(row.status || "")) &&
          Number(row.remainingSessions || 0) > 0 &&
          (!row.startDate || String(row.startDate) <= String(form.date || today())) &&
          (!row.activatedAt || !form.date || !form.time || new Date(String(form.date) + "T" + String(form.time) + ":00").getTime() >= new Date(String(row.activatedAt)).getTime()) &&
          (!row.endDate || String(row.endDate) >= String(form.date || today())) &&
          (!form.customer || String(row.customer || "") === String(form.customer)) &&
          (!row.service || !form.service || normalizeBookingServiceName(row.service) === normalizeBookingServiceName(form.service)))
      : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "customer"
        ? branchRows.filter((row) => String(row.status || "نشط") !== "موقوف")
        : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "service"
          ? branchRows.filter((row) => isBookingServiceAvailable(row.status))
          : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "resource"
            ? branchRows.filter((row) => String(row.status || "نشط") === "نشط" && (!selectedBookingService?.resourceKind || ["أي","أي مورد","الكل","عام"].includes(String(selectedBookingService.resourceKind)) || !row.kind || String(row.kind) === String(selectedBookingService.resourceKind)))
            : branchRows;
    const moduleOptions = eligibleRows.map((row) => String(row[reference[1]] || "").trim()).filter(Boolean);
    const options = isPartyDirectoryBooking && activeModuleDef.key === "module-06" && field.key === "resource"
      ? bookingSupplierParties.map((party) => String(party.n || "").trim()).filter(Boolean)
      : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "resource"
        ? [...moduleOptions, ...bookingSupplierParties.map((party) => String(party.n || "").trim()).filter(Boolean)]
        : moduleOptions;
    const customLabel = isBookingSystem
      ? ((activeModuleDef.key === "module-03" && field.key === "name") || (activeModuleDef.key === "module-06" && field.key === "customer")
        ? String(bookingSettings.customerLabel || "")
         : ["resourceNo","name","kind"].includes(field.key) && activeModuleDef.key === "module-04" || (activeModuleDef.key === "module-05" && field.key === "resourceKind") || (activeModuleDef.key === "module-06" && field.key === "resource")
          ? (activeModuleDef.key === "module-04" && field.key === "resourceNo" ? `كود ${bookingSettings.resourceLabel}` : activeModuleDef.key === "module-04" && field.key === "name" ? `اسم ${bookingSettings.resourceLabel}` : activeModuleDef.key === "module-04" && field.key === "kind" ? `نوع ${bookingSettings.resourceLabel}` : activeModuleDef.key === "module-05" && field.key === "resourceKind" ? `نوع ${bookingSettings.resourceLabel} المطلوب` : String(bookingSettings.resourceLabel || ""))
          : (activeModuleDef.key === "module-05" && field.key === "name") || (activeModuleDef.key === "module-06" && field.key === "service")
            ? String(bookingSettings.serviceLabel || "")
            : "")
      : "";
    const optionalBookingServiceChoice = isBookingSystem && activeModuleDef.key === "module-06" && field.key === "service";
    const predefinedResourceChoice = isBookingSystem && activeModuleDef.key === "module-06" && field.key === "resource";
    return {
      ...field,
      ...(options.length || optionalBookingServiceChoice || predefinedResourceChoice ? { options: [...new Set(options)] } : {}),
      ...(customLabel ? { label: customLabel } : {}),
      ...(isBookingSystem && activeModuleDef.key === "module-06" && field.key === "subscriptionId" ? { label: "اشتراك العميل (اختياري)" } : {})
    };
  }) : baseActiveFields;
  const bookingSubscriptionRows = isBookingSystem && activeModuleDef?.key === "module-06"
    ? (allData[dataSystemKey]?.["module-11"] || []).filter((row) =>
        (!row.branchId || String(row.branchId) === String(form.branchId || selectedBookingBranchId)) &&
        ["نشط","مدفوع جزئيًا"].includes(String(row.status || "")) &&
        Number(row.remainingSessions || 0) > 0 &&
        (!row.endDate || String(row.endDate) >= String(form.date || today())) &&
        Boolean(form.customer) && String(row.customer || "") === String(form.customer) &&
        (!row.service || !form.service || String(row.service) === String(form.service)))
    : [];
  const selectedBookingSubscription = bookingSubscriptionRows.find((row) =>
    String(row.id || "") === String(form.subscriptionId || "") ||
    String(row.subscriptionNo || "") === String(form.subscriptionId || "")
  );
  const scopedActiveFields = isRealEstateViewing && activeModuleDef?.key === "module-06"
    ? activeFields.filter((field) => !["price","discount","depositRequired","paid","total","invoiceTotal","remaining","paymentMethod"].includes(field.key))
    : activeFields;
  const coreWorkflowLinks = selected?.key === "custom-bookings" ? ({
    "module-03": [{ label: `فتح سجل العملاء لإضافة ${bookingProfile.customerLabel}`, page: "العملاء" }],
    "module-04": [{ label: `فتح سجل الموردين لإضافة ${bookingProfile.resourceLabel}`, page: "الموردون" }],
    "module-06": [{ label: "فتح فواتير البيع", page: "المبيعات" }, { label: "فتح حساب العميل والتحصيل", page: "إضافة عملية دفع عميل" }, { label: "متابعة العمولات", page: "العمولات" }],
    "module-08": [{ label: "تسجيل سند قبض في الخزينة", page: "الخزينة" }, { label: "فتح المالية والمحاسبة", page: "المالية والمحاسبة" }],
    "module-09": [{ label: "فتح سندات الصرف والخزينة", page: "الخزينة" }, { label: "فتح المالية والمحاسبة", page: "المالية والمحاسبة" }],
    "module-10": [{ label: "فتح مركز التقارير", page: "مركز التقارير" }]
  } as Record<string, Array<{ label: string; page: string }>>) : selected?.key === "clothing-commerce" ? ({
    "module-02": [{ label: "فتح كتالوج الأصناف المرتبط بالمخزون والفواتير", page: "الأصناف" }],
    "module-04": [{ label: "فتح المخزون والباركود", page: "المخزون" }],
    "module-05": [{ label: "إنشاء فاتورة بيع", page: "المبيعات" }, { label: "تسجيل مرتجع مبيعات", page: "مرتجع مبيعات" }],
    "module-06": [{ label: "إنشاء طلب شراء للمورد", page: "إضافة طلب شراء" }],
    "module-07": [{ label: "إدارة عروض وطلبات الملابس", page: "إدارة نشاط الملابس" }],
    "module-08": [{ label: "فتح تقارير المبيعات والمخزون", page: "مركز التقارير" }]
  } as Record<string, Array<{ label: string; page: string }>>) : selected?.key === "cashier" ? ({
    "module-02": [{ label: "فتح الكاشير لاختيار الأصناف والباركود", page: "نقاط البيع" }],
    "module-03": [{ label: "فتح سلة البيع والخصومات", page: "نقاط البيع" }],
    "module-04": [{ label: "فتح شاشة الدفع والتحصيل", page: "نقاط البيع" }],
    "module-05": [{ label: "عرض فواتير البيع", page: "المبيعات" }, { label: "عرض مرتجعات البيع", page: "مرتجع مبيعات" }]
  } as Record<string, Array<{ label: string; page: string }>>) : null;
  const bookingRows = mergeBookingRecords(allData[dataSystemKey]?.["module-06"] || [], allData[dataSystemKey]?.["module-01"] || []);
  const findBookingResource = (resourceName: unknown, branchId = selectedBookingBranchId): BookingScheduleDefinition | undefined => {
    const name = String(resourceName || "").trim();
    if (!name) return undefined;
    const doctorParty = snapshot.parties.find((party) =>
      party.c === 0 && (party.id === name || party.n === name) && isPartyAvailableInBranch(snapshot, party as Party, branchId)
    );
    if (isPartyDirectoryBooking) {
      if (!doctorParty) return undefined;
      return { id: doctorParty.id, name: doctorParty.n, status: doctorParty.off ? "موقوف" : "نشط", capacity: 1 };
    }
    const configuredResource = (allData[dataSystemKey]?.["module-04"] || []).find((item) =>
      (String(item.resourcePartyId || item.partyId || "") === String(doctorParty?.id || "") || String(item.name || "") === name) &&
      (!item.branchId || !branchId || String(item.branchId) === branchId)
    );
    if (configuredResource) return configuredResource as unknown as BookingScheduleDefinition;
    const supplierParty = snapshot.parties.find((party) =>
      party.c === 0 && party.n === name && isPartyAvailableInBranch(snapshot, party as Party, branchId)
    );
    if (!supplierParty) return undefined;
    return {
      id: supplierParty.id,
      name: supplierParty.n,
      status: supplierParty.off ? "موقوف" : "نشط",
      capacity: 1
    };
  };
  const rows = selected && activeModuleDef
    ? isBookingSystem && activeModuleDef.key === "module-06" ? bookingRows
      : isBookingSystem && activeModuleDef.key === "module-03" ? clinicPatientDirectoryRows
      : isBookingSystem && activeModuleDef.key === "module-04" ? clinicDoctorDirectoryRows
      : Array.isArray(allData[dataSystemKey]?.[activeModuleDef.key]) ? allData[dataSystemKey][activeModuleDef.key] : EMPTY_ROWS
    : EMPTY_ROWS;
  const getStudentRelatedRecords = (moduleKey: "module-08" | "module-11") => {
    if (!studentRecordDetail) return [];
    const student = studentRecordDetail.student;
    const studentPartyId = String(student.partyId || student.id || "");
    const studentName = String(student.name || "").trim();
    const studentPhone = String(student.phone || "").replace(/\D/g, "");
    return (allData[dataSystemKey]?.[moduleKey] || []).filter((record) => {
      const recordPartyId = String(record.partyId || "");
      if (recordPartyId && studentPartyId) return recordPartyId === studentPartyId;
      const sameBranch = !record.branchId || !student.branchId || String(record.branchId) === String(student.branchId);
      const sameName = String(record.customer || "").trim() === studentName;
      const recordPhone = String(record.phone || "").replace(/\D/g, "");
      return sameBranch && sameName && (!studentPhone || !recordPhone || recordPhone === studentPhone);
    });
  };
  const studentDetailSubscriptions = studentRecordDetail?.section === "subscriptions" ? getStudentRelatedRecords("module-11") : [];
  const studentDetailPayments = studentRecordDetail?.section === "payments" ? getStudentRelatedRecords("module-08") : [];
  const studentDetailFeeInvoice = studentRecordDetail?.section === "payments"
    ? snapshot.docs.find((doc) => doc.id === String(studentRecordDetail.student.studentFeeInvoiceId || "") && doc.name === "المبيعات" && doc.status !== "cancelled")
    : undefined;
  const isRestaurantOrder = selected?.key === "restaurant" && ["module-04", "module-05"].includes(activeModuleDef?.key || "");
  const restaurantMenu = allData.restaurant?.["module-03"] || [];
  const availableRestaurantMenu = useMemo(() => restaurantMenu.filter((item) => String(item.available || "نعم") !== "لا"), [restaurantMenu]);
  const orderSubtotal = orderLines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const orderTotal = Math.max(0, orderSubtotal - Number(form.discount || 0) + (activeModuleDef?.key === "module-05" ? Number(form.deliveryFee || 0) : 0));
  const dashboardStats = useMemo(() => selected ? selected.modules.slice(1).map((item) => {
    const records = allData[dataSystemKey]?.[item.key] || [];
    const total = records.reduce((sum, row) => sum + Number(row.amount || row.total || row.paid || 0), 0);
    return { label: item.label, count: records.length, total };
  }) : [], [selected, allData]);
  const activityScopeKey = getBusinessDomainSourceKey(snapshot.businessDomainKey || selected?.key, snapshot.businessDomainName);
  const matchesActivityScope = (value: unknown) => String(value || "") === activityScopeKey || (activityScopeKey === "clothing-commerce" && String(value || "") === "clothing");
  const financeEntries = useMemo(() => selected ? snapshot.expenses.filter((entry) => matchesActivityScope((entry as typeof entry & { sourceSystem?: string }).sourceSystem)) : [], [snapshot.expenses, selected, activityScopeKey]);
  const financeSummary = useMemo(() => ({
    income: financeEntries.filter((entry) => entry.kind === "إيراد").reduce((sum, entry) => sum + entry.amount, 0),
    expense: financeEntries.filter((entry) => entry.kind === "مصروف").reduce((sum, entry) => sum + entry.amount, 0),
    journals: selected ? snapshot.journalEntries.filter((entry) => entry.source === "نظام متخصص: " + selected.key && entry.status === "تمت").length : 0
  }), [financeEntries, selected, snapshot.journalEntries]);
  const domainCapitalMovements = selected ? snapshot.capitalMovements.filter((movement) => matchesActivityScope(movement.sourceSystem)) : [];
  const domainSales = selected ? snapshot.docs.filter((doc) => doc.name === "المبيعات" && matchesActivityScope(doc.sourceSystem) && doc.status !== "cancelled") : [];
  const domainReturns = selected ? snapshot.docs.filter((doc) => doc.name === "مرتجع مبيعات" && matchesActivityScope(doc.sourceSystem) && doc.status !== "cancelled") : [];
  const salesRevenue = domainSales.reduce((sum, doc) => sum + Number(doc.total || 0), 0) - domainReturns.reduce((sum, doc) => sum + Number(doc.total || 0), 0);
  const salesCost = domainSales.reduce((sum, doc) => sum + doc.cart.reduce((lineSum, line) => lineSum + Number(line.q || 0) * Number(line.cost || 0), 0), 0) -
    domainReturns.reduce((sum, doc) => sum + doc.cart.reduce((lineSum, line) => lineSum + Number(line.q || 0) * Number(line.cost || 0), 0), 0);
  const domainProfit = domainSales.length ? salesRevenue - salesCost - financeSummary.expense : financeSummary.income - financeSummary.expense;
  const domainProfitLabel = domainSales.length ? "صافي الربح التقديري" : "صافي الحركة المالية";
  const domainPurchases = selected ? snapshot.docs.filter((doc) => doc.name === "المشتريات" && matchesActivityScope(doc.sourceSystem) && doc.status !== "cancelled") : [];
  const domainPurchaseReturns = selected ? snapshot.docs.filter((doc) => doc.name === "مرتجع مشتريات" && matchesActivityScope(doc.sourceSystem) && doc.status !== "cancelled") : [];
  const domainPurchaseNet = domainPurchases.reduce((sum, doc) => sum + Number(doc.total || 0), 0) - domainPurchaseReturns.reduce((sum, doc) => sum + Number(doc.total || 0), 0);
  const documentPaidAmount = (doc: (typeof snapshot.docs)[number]) => {
    if (typeof doc.paidAmount === "number" && Number.isFinite(doc.paidAmount)) return doc.paidAmount;
    if (Array.isArray(doc.paymentParts) && doc.paymentParts.length) return doc.paymentParts.reduce((sum, part) => sum + Number(part.amount || 0), 0);
    return Number(doc.pay) === -1 ? 0 : Number(doc.total || 0);
  };
  const domainSalesOutstanding = domainSales.reduce((sum, doc) => sum + Math.max(0, Number(doc.total || 0) - documentPaidAmount(doc)), 0);
  const domainPurchaseOutstanding = domainPurchases.reduce((sum, doc) => sum + Math.max(0, Number(doc.total || 0) - documentPaidAmount(doc)), 0);
  const domainSalesPaid = domainSales.reduce((sum, doc) => sum + Math.min(Number(doc.total || 0), Math.max(0, documentPaidAmount(doc))), 0);
  const domainSalesTax = domainSales.reduce((sum, doc) => sum + Number(doc.taxAmount || 0), 0);
  const currentMonthKey = new Date().toISOString().slice(0, 7);
  const domainMonthSales = domainSales.filter((doc) => String(doc.date || "").slice(0, 7) === currentMonthKey);
  const domainMonthReturns = domainReturns.filter((doc) => String(doc.date || "").slice(0, 7) === currentMonthKey);
  const domainMonthRevenue = domainMonthSales.reduce((sum, doc) => sum + Number(doc.total || 0), 0) - domainMonthReturns.reduce((sum, doc) => sum + Number(doc.total || 0), 0);
  const domainAverageSale = domainSales.length ? domainSales.reduce((sum, doc) => sum + Number(doc.total || 0), 0) / domainSales.length : 0;
  const topSellingItems = (() => {
    const quantities = new Map<string, number>();
    domainSales.forEach((doc) => doc.cart.forEach((line) => quantities.set(line.itemId, (quantities.get(line.itemId) || 0) + Number(line.q || 0))));
    domainReturns.forEach((doc) => doc.cart.forEach((line) => quantities.set(line.itemId, (quantities.get(line.itemId) || 0) - Number(line.q || 0))));
    return [...quantities.entries()].filter(([, quantity]) => quantity > 0).map(([itemId, quantity]) => ({
      itemId, quantity, name: snapshot.items.find((item) => item.id === itemId)?.n || "صنف محذوف"
    })).sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  })();
  const recentDomainDocuments = [...domainSales, ...domainReturns, ...domainPurchases, ...domainPurchaseReturns]
    .sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime()).slice(0, 7);
  const domainOpenDeliveries = selected ? snapshot.deliveryOrders.filter((order) => matchesActivityScope(order.sourceSystem) && !["تم التسليم", "ملغي"].includes(order.status)) : [];
  const domainDeliveryTotal = domainOpenDeliveries.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const pendingApprovalsCount = snapshot.approvals.filter((request) => request.status === "معلق").length;
  const inventoryManagementKeys = new Set(["cashier","restaurant","clothing-commerce","clinic","supermarket","farms","factories","pharmacy","computer-shop","spare-parts","mobile-spare-parts","mobile-electronics","home-electrical","building-materials","cosmetics-perfumes","car-parts","bookstores","computers-laptops","electrical-lighting","tools-hardware","paints","furniture","detergents-plastics","toys-gifts","medical-supplies","agri-supplies","motorcycle-parts","watches-accessories","other-business"]);
  const procurementManagementKeys = new Set(systems.map((system) => system.key));
  const shippingManagementKeys = new Set(["cashier","clothing-commerce","supermarket","farms","factories","pharmacy","computer-shop","spare-parts","mobile-spare-parts","mobile-electronics","home-electrical","building-materials","cosmetics-perfumes","car-parts","bookstores","computers-laptops","electrical-lighting","tools-hardware","paints","furniture","detergents-plastics","toys-gifts","medical-supplies","agri-supplies","motorcycle-parts","watches-accessories","other-business"]);
  const effectiveAdminCommerceTab = selected && shippingManagementKeys.has(selected.key) ? adminCommerceTab : "offers";
  const managementLinks = selected ? [
    { label: "وجه الكاشير", page: "نقاط البيع", description: "البيع بالأسعار المعتمدة والخصومات والمرتجعات والعروض." },
    { label: "المبيعات والمرتجعات", page: "المبيعات", description: "فواتير البيع وإصدار المرتجعات وربطها بالعميل." },
    { label: "العملاء وحسابات الآجل", page: "العملاء والموردون", description: "أرصدة العملاء وحدود الائتمان والمتبقي على الحسابات." },
    { label: "تحصيل حسابات الآجل", page: "إضافة عملية دفع عميل", description: "تسجيل دفعات العملاء وربطها بالفواتير المستحقة." },
    ...(inventoryManagementKeys.has(selected.key) ? [
      { label: selected.key === "clothing-commerce" ? "المخزن" : "المخزون", page: "المخزون", description: "أرصدة الأصناف وحركات الاستلام والصرف والجرد." },
      { label: selected.key === "clothing-commerce" ? "الأصناف والمقاسات" : "الأصناف والخصائص", page: "المنتجات", description: "تعريف الأصناف والخدمات والأسعار والخصائص والمتغيرات." }
    ] : [{ label: "الأصناف والخدمات", page: "المنتجات", description: "إدارة الخدمات والبنود التي يتم بيعها أو تحصيلها." }]),
    ...(procurementManagementKeys.has(selected.key) ? [
      { label: "الموردون والمشتريات", page: "العملاء والموردون", description: "إدارة الموردين وأرصدتهم ومتابعة المشتريات." },
      { label: "الموردون", page: "الموردون", description: "عرض الموردين وإضافة مورد جديد من نفس الصفحة." },
      { label: "المشتريات", page: "المشتريات", description: "فواتير الشراء والمرتجعات وأوامر الشراء." }
    ] : []),
    { label: "المالية والمصروفات", page: "المالية والمحاسبة", description: "متابعة الحسابات والمصروفات والقيود المالية." },
    { label: "التقارير", page: "مركز التقارير", description: "تقارير النشاط والمبيعات والحركة المالية." }
  ] : [];
  const saveCapitalMovement = async () => {
    if (!selected) return;
    const amount = Math.round(Number(capitalAmount) * 100) / 100;
    const account = Number(capitalAccount);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(account) || account < 0 || account > 2) {
      setMessage("أدخل مبلغ رأس مال صحيحًا واختر الحساب المالي.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      await onCommit("capital.move", { kind: capitalKind, amount, account, note: capitalNote.trim(), sourceSystem: activityScopeKey });
      setCapitalAmount(""); setCapitalNote("");
      setMessage("تم تسجيل حركة رأس المال وربطها بمجال " + selected.name + ".");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر تسجيل حركة رأس المال.")); }
    finally { setBusy(false); }
  };
  const saveCashierDiscountLimit = async () => {
    const percent = Number(cashierDiscountLimit);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      setMessage("حد الخصم يجب أن يكون بين 0 و100٪.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      await onCommit("cashier.discount.limit", { percent });
      setMessage("تم حفظ حد الخصم المسموح للكاشير.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ حد الخصم.")); }
    finally { setBusy(false); }
  };
  const bookingBranchId = (row: RecordRow) => String(row.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "");
  const bookingPaidAmount = (invoice: ShopSnapshot["docs"][number]) => Math.max(Number(invoice.paidAmount || 0), Array.isArray(invoice.paymentParts) ? invoice.paymentParts.reduce((sum, part) => sum + Number(part.amount || 0), 0) : 0, Number(invoice.pay) >= 0 ? Number(invoice.total || 0) : 0);
  const shippingRole = userRole.toLocaleLowerCase();
  const isShippingCourier = selectedSystemKey === "shipping" && /مندوب|courier/.test(shippingRole);
  const isShippingMerchant = selectedSystemKey === "shipping" && /تاجر|merchant/.test(shippingRole);
  const shippingAllowedModules = !selected || selected.key !== "shipping" || /مدير|owner|admin/.test(shippingRole)
    ? selected?.modules || []
    : /خدمة العملاء|customer/.test(shippingRole) ? selected.modules.filter((item) => ["module-01","module-02","module-11"].includes(item.key))
    : /عمليات|operation/.test(shippingRole) ? selected.modules.filter((item) => ["module-01","module-02","module-03","module-11"].includes(item.key))
    : /أمين المخزن|مخزن|warehouse/.test(shippingRole) ? selected.modules.filter((item) => ["module-01","module-02","module-03","module-04"].includes(item.key))
    : /محاسب|accountant|حسابات/.test(shippingRole) ? selected.modules.filter((item) => ["module-01","module-05","module-07","module-08","module-09","module-10"].includes(item.key))
    : isShippingCourier ? selected.modules.filter((item) => item.key === "module-02")
    : isShippingMerchant ? selected.modules.filter((item) => ["module-02","module-11"].includes(item.key))
    : selected.modules;
  const filteredRows = useMemo(() => rows.filter((row) => {
    if (selectedSystemKey === "shipping") {
      if (isShippingCourier && String(row.courierUsername || row.courier || "").toLocaleLowerCase() !== username.toLocaleLowerCase()) return false;
      if (isShippingMerchant && String(row.merchantUsername || "").toLocaleLowerCase() !== username.toLocaleLowerCase()) return false;
      if (shippingFilters.status && String(row.status || "") !== shippingFilters.status) return false;
      if (shippingFilters.merchant && String(row.merchant || "") !== shippingFilters.merchant) return false;
      if (shippingFilters.courier && String(row.courier || "") !== shippingFilters.courier) return false;
      if (shippingFilters.region && String(row.region || "") !== shippingFilters.region) return false;
      const date = String(row.createdAt || row.assignedAt || "").slice(0,10);
      if (shippingFilters.from && date < shippingFilters.from) return false;
      if (shippingFilters.to && date > shippingFilters.to) return false;
    }
    return !query || Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query.toLowerCase()));
  }), [rows, query, selectedSystemKey, isShippingCourier, isShippingMerchant, username, shippingFilters]);
  const shippingMerchantAccount = isShippingMerchant ? (allData.shipping?.["module-06"] || []).find((entry) => String(entry.portalUsername || "").toLocaleLowerCase() === username.toLocaleLowerCase()) : undefined;
  const shippingMerchantShipments = isShippingMerchant ? (allData.shipping?.["module-02"] || []).filter((entry) => String(entry.merchantUsername || "").toLocaleLowerCase() === username.toLocaleLowerCase()) : [];
  const shippingMerchantPaid = isShippingMerchant ? (allData.shipping?.["module-05"] || []).filter((entry) => entry.kind === "تسوية تاجر" && entry.status === "تم الصرف" && String(entry.merchant || "") === String(shippingMerchantAccount?.name || "")).reduce((sum,entry) => sum + Number(entry.netPayable || 0),0) : 0;
  const shippingMerchantBalance = shippingMerchantShipments.filter((entry) => ["تم التسليم","تسليم جزئي"].includes(String(entry.status || ""))).reduce((sum,entry) => sum + Number(entry.collectionAmount || 0) - Number(entry.shippingFee || 0),0) - shippingMerchantShipments.filter((entry) => entry.status === "مرتجع").reduce((sum,entry) => sum + Number(entry.returnFee || 0),0) - shippingMerchantPaid;
  const visibleFields = selected?.key === "shipping" ? activeModuleDef?.key === "module-02" ? activeFields.filter((field) => ["trackingNo","merchant","recipient","recipientPhone","region","collectionAmount","shippingFee","courier","status"].includes(field.key)) : activeModuleDef?.key === "module-03" ? activeFields.filter((field) => ["region","courier","trackingNo","shipmentCount","assignedAt","deliverySheetNo","status"].includes(field.key)) : activeModuleDef?.key === "module-05" ? activeFields.filter((field) => ["settlementNo","kind","courier","merchant","collectionTotal","requiredDeposit","deposited","shortage","netPayable","voucherNo","status"].includes(field.key)) : activeFields.slice(0, 8) : selected?.key === "custom-bookings" ? activeModuleDef?.key === "module-06" ? activeFields.filter((field) => ["bookingNo","customer","service","resource","date","time","status","total","invoiceTotal","paid","remaining"].includes(field.key)) : activeModuleDef?.key === "module-03" ? activeFields.filter((field) => ["customerNo","name","phone","email","status"].includes(field.key)) : activeModuleDef?.key === "module-04" ? activeFields.filter((field) => ["resourceNo","name","kind","seller","capacity","status"].includes(field.key)) : activeModuleDef?.key === "module-05" ? activeFields.filter((field) => ["serviceCode","name","category","duration","price","capacity","status"].includes(field.key)) : activeModuleDef?.key === "module-07" ? activeFields.filter((field) => ["packageCode","name","service","sessions","price","validityDays","status"].includes(field.key)) : activeModuleDef?.key === "module-08" ? activeFields.filter((field) => ["bookingNo","customer","date","amount","kind","method","account","reference"].includes(field.key)) : activeModuleDef?.key === "module-09" ? activeFields.filter((field) => ["bookingNo","customer","date","reason","refundAmount","refundMethod","voucherNo","status"].includes(field.key)) : activeModuleDef?.key === "module-11" ? activeFields.filter((field) => ["subscriptionNo","customer","package","service","startDate","endDate","totalSessions","remainingSessions","status","price"].includes(field.key)) : activeFields.slice(0, 6) : activeFields.slice(0, 6);
  const scopedVisibleFields = isRealEstateViewing && activeModuleDef?.key === "module-06"
    ? visibleFields.filter((field) => !["price","discount","depositRequired","paid","total","invoiceTotal","remaining","paymentMethod"].includes(field.key))
    : bookingCustomerDirectoryModule
      ? [
          ...visibleFields,
          ...activeFields.filter((field) => teacherStudentModule && field.key === "amount"),
          f("balance", "الرصيد", "number"),
          f("availableCredit", "المتاح للشراء", "text")
        ]
      : isBookingSystem && activeModuleDef?.key === "module-11"
        ? visibleFields.map((field) => field.key === "totalSessions" ? { ...field, label: "إجمالي " + packageUsageLabel } : field.key === "remainingSessions" ? { ...field, label: packageUsageLabel + " المتبقية" } : field)
        : visibleFields;
  const bookingInvoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.status !== "cancelled" && doc.sourceSystem === activityScopeKey && String(doc.notes || "").includes("حجز رقم"));
  const bookingReturns = snapshot.docs.filter((doc) => doc.name === "مرتجع مبيعات" && doc.status !== "cancelled" && bookingInvoices.some((invoice) => invoice.id === doc.refId));
  const bookingRefundVouchers = snapshot.vouchers.filter((voucher) => voucher.type === "رد لعميل" && !voucher.off && !voucher.cancelledAt && bookingInvoices.some((invoice) => String(voucher.note || "").includes(invoice.id)));
  const bookingRefundRecords = allData[dataSystemKey]?.["module-09"]?.filter((record) => bookingInvoices.some((invoice) => invoice.id === record.invoiceId)) || [];
  const subscriptionInvoices = snapshot.docs.filter((doc) => doc.name === "المبيعات" && doc.status !== "cancelled" && doc.sourceSystem === activityScopeKey && String(doc.notes || "").includes("اشتراك باقة حجوزات"));
  const subscriptionReturns = snapshot.docs.filter((doc) => doc.name === "مرتجع مبيعات" && doc.status !== "cancelled" && subscriptionInvoices.some((invoice) => invoice.id === doc.refId));
  const subscriptionRefundVouchers = snapshot.vouchers.filter((voucher) => voucher.type === "رد لعميل" && !voucher.off && !voucher.cancelledAt && subscriptionInvoices.some((invoice) => String(voucher.note || "").includes(invoice.id)));
  const subscriptionRefundRecords = allData[dataSystemKey]?.["module-09"]?.filter((record) => subscriptionInvoices.some((invoice) => invoice.id === record.invoiceId)) || [];
  const bookingRevenue = bookingInvoices.reduce((sum, doc) => sum + Number(doc.total || 0), 0) - bookingReturns.reduce((sum, doc) => sum + Number(doc.total || 0), 0);
  const bookingRefunded = Math.max(bookingRefundVouchers.reduce((sum, voucher) => sum + (Array.isArray(voucher.parts) ? voucher.parts.reduce((partSum, part) => partSum + Number(part || 0), 0) : 0), 0), bookingRefundRecords.reduce((sum, record) => sum + Number(record.refundAmount || 0), 0));
  const bookingCollected = bookingInvoices.reduce((sum, doc) => sum + bookingPaidAmount(doc), 0) - bookingRefunded;
  const bookingOutstanding = bookingInvoices.reduce((sum, doc) => {
    const offsets = bookingReturns.filter((entry) => entry.refId === doc.id).reduce((value, entry) => value + Number(entry.returnDueOffset || 0), 0);
    return sum + Math.max(0, Number(doc.total || 0) - bookingPaidAmount(doc) - offsets);
  }, 0);
  const subscriptionRevenue = subscriptionInvoices.reduce((sum, doc) => sum + Number(doc.total || 0), 0) - subscriptionReturns.reduce((sum, doc) => sum + Number(doc.total || 0), 0);
  const subscriptionRefunded = Math.max(subscriptionRefundVouchers.reduce((sum, voucher) => sum + (Array.isArray(voucher.parts) ? voucher.parts.reduce((partSum, part) => partSum + Number(part || 0), 0) : 0), 0), subscriptionRefundRecords.reduce((sum, record) => sum + Number(record.refundAmount || 0), 0));
  const subscriptionCollected = subscriptionInvoices.reduce((sum, doc) => sum + bookingPaidAmount(doc), 0) - subscriptionRefunded;
  const commissionConfig = (snapshot.systemSettings.preferences?.commissions || {}) as Record<string, unknown>;
  const commissionEntries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
  const bookingRelatedInvoiceIds = new Set([...bookingInvoices, ...bookingReturns].map((invoice) => invoice.id));
  const bookingCommissionEntries = commissionEntries.filter((entry) => bookingRelatedInvoiceIds.has(String(entry.invoiceId || "")));
  const bookingCommissionTotal = bookingCommissionEntries.reduce((sum, entry) => sum + Number(entry.accruedAmount ?? entry.amount ?? 0), 0);
  const bookingDates = bookingRows.map((row) => String(row.date || "")).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  const bookingReportFrom = reportFrom || bookingDates[0] || today();
  const bookingReportTo = reportTo || bookingDates[bookingDates.length - 1] || today();
  const bookingReportRows = bookingRows.filter((row) => String(row.date || "") >= bookingReportFrom && String(row.date || "") <= bookingReportTo);
  const bookingReportInvoices = bookingInvoices.filter((invoice) => bookingReportRows.some((row) => String(invoice.notes || "") === "حجز رقم " + String(row.bookingNo || "")));
  const bookingReportReturns = bookingReturns.filter((entry) => bookingReportInvoices.some((invoice) => invoice.id === entry.refId));
  const bookingReportRefundRecords = bookingRefundRecords.filter((entry) => bookingReportInvoices.some((invoice) => invoice.id === entry.invoiceId));
  const bookingReportRefundVouchers = bookingRefundVouchers.filter((entry) => bookingReportInvoices.some((invoice) => String(entry.note || "").includes(invoice.id)));
  const bookingReportRevenue = bookingReportInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0) - bookingReportReturns.reduce((sum, entry) => sum + Number(entry.total || 0), 0);
  const bookingReportRefunded = Math.max(bookingReportRefundRecords.reduce((sum, entry) => sum + Number(entry.refundAmount || 0), 0), bookingReportRefundVouchers.reduce((sum, voucher) => sum + (Array.isArray(voucher.parts) ? voucher.parts.reduce((partSum, part) => partSum + Number(part || 0), 0) : 0), 0));
  const bookingReportCollected = bookingReportInvoices.reduce((sum, invoice) => sum + bookingPaidAmount(invoice), 0) - bookingReportRefunded;
  const bookingReportOutstanding = bookingReportInvoices.reduce((sum, invoice) => {
    const offsets = bookingReportReturns.filter((entry) => entry.refId === invoice.id).reduce((value, entry) => value + Number(entry.returnDueOffset || 0), 0);
    return sum + Math.max(0, Number(invoice.total || 0) - bookingPaidAmount(invoice) - offsets);
  }, 0);
  const bookingReportInvoiceIds = new Set([...bookingReportInvoices, ...bookingReportReturns].map((invoice) => invoice.id));
  const bookingReportCommissionEntries = commissionEntries.filter((entry) => bookingReportInvoiceIds.has(String(entry.invoiceId || "")));
  const bookingCommissionForResource = (resourceName: string) => {
    const resource = (allData[dataSystemKey]?.["module-04"] || []).find((item) => item.name === resourceName);
    const resourceBranchId = resource ? bookingBranchId(resource) : "";
    const seller = resource?.seller ? snapshot.sellers.find((entry) => entry.n === String(resource.seller) && (!entry.branchId || String(entry.branchId) === resourceBranchId)) : undefined;
    return seller ? bookingReportCommissionEntries.filter((entry) => entry.sellerId === seller.id).reduce((sum, entry) => sum + Number(entry.accruedAmount ?? entry.amount ?? 0), 0) : 0;
  };
  const bookingReportCommission = bookingReportCommissionEntries.reduce((sum, entry) => sum + Number(entry.accruedAmount ?? entry.amount ?? 0), 0);
  const subscriptionReportRows = (allData[dataSystemKey]?.["module-11"] || []).filter((row) => String(row.startDate || "") >= bookingReportFrom && String(row.startDate || "") <= bookingReportTo);
  const subscriptionReportInvoices = subscriptionInvoices.filter((invoice) => subscriptionReportRows.some((row) => row.invoiceId === invoice.id));
  const subscriptionReportReturns = subscriptionReturns.filter((entry) => subscriptionReportInvoices.some((invoice) => invoice.id === entry.refId));
  const subscriptionReportRefundRecords = subscriptionRefundRecords.filter((entry) => subscriptionReportInvoices.some((invoice) => invoice.id === entry.invoiceId));
  const subscriptionReportRefundVouchers = subscriptionRefundVouchers.filter((entry) => subscriptionReportInvoices.some((invoice) => String(entry.note || "").includes(invoice.id)));
  const subscriptionReportRevenue = subscriptionReportInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0) - subscriptionReportReturns.reduce((sum, entry) => sum + Number(entry.total || 0), 0);
  const subscriptionReportRefunded = Math.max(subscriptionReportRefundRecords.reduce((sum, entry) => sum + Number(entry.refundAmount || 0), 0), subscriptionReportRefundVouchers.reduce((sum, voucher) => sum + (Array.isArray(voucher.parts) ? voucher.parts.reduce((partSum, part) => partSum + Number(part || 0), 0) : 0), 0));
  const subscriptionReportCollected = subscriptionReportInvoices.reduce((sum, invoice) => sum + bookingPaidAmount(invoice), 0) - subscriptionReportRefunded;
  const subscriptionReportOutstanding = subscriptionReportInvoices.reduce((sum, invoice) => {
    const offsets = subscriptionReportReturns.filter((entry) => entry.refId === invoice.id).reduce((value, entry) => value + Number(entry.returnDueOffset || 0), 0);
    return sum + Math.max(0, Number(invoice.total || 0) - bookingPaidAmount(invoice) - offsets);
  }, 0);

  const configuredBookingResources = (allData[dataSystemKey]?.["module-04"] || []) as unknown as BookingOccupancyResource[];
  const configuredBookingResourceNames = new Set(configuredBookingResources.map((resource) => String(resource.name || "")));
  const bookingOccupancyResources = [
    ...configuredBookingResources,
    ...bookingSupplierParties.filter((party) => !configuredBookingResourceNames.has(party.n)).map((party) => ({ name: party.n, capacity: 1 }))
  ];
  const bookingOccupancy = calculateBookingOccupancy({
    resources: bookingOccupancyResources,
    bookings: bookingReportRows as unknown as BookingScheduleRecord[],
    settings: bookingSettings as unknown as BookingScheduleSettings,
    fromDate: bookingReportFrom, toDate: bookingReportTo
  });
  const bookingOccupancyTotalMinutes = bookingOccupancy.reduce((sum, entry) => sum + entry.availableMinutes, 0);
  const bookingOccupancyRate = bookingOccupancyTotalMinutes > 0 ? bookingOccupancy.reduce((sum, entry) => sum + entry.bookedMinutes, 0) / bookingOccupancyTotalMinutes * 100 : 0;

  const subscriptionOutstanding = subscriptionInvoices.reduce((sum, doc) => {
    const offsets = subscriptionReturns.filter((entry) => entry.refId === doc.id).reduce((value, entry) => value + Number(entry.returnDueOffset || 0), 0);
    return sum + Math.max(0, Number(doc.total || 0) - bookingPaidAmount(doc) - offsets);
  }, 0);
  const bookingWeekDates = bookingCalendarMode === "day" ? [String(bookingCalendarDate || today())] : buildBookingCalendarWeek(String(bookingCalendarDate || today()));
  const bookingWeekRows = bookingRows.filter((row) => bookingWeekDates.includes(String(row.date || "")))
    .sort((a,b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.time || "").localeCompare(String(b.time || "")));
  const bookingReadOnlyModule = (selected?.key === "custom-bookings" && ["module-08","module-09","module-11"].includes(activeModuleDef?.key || "")) ||
    (isPartyDirectoryBooking && ["module-03","module-04"].includes(activeModuleDef?.key || "") &&
      !(isTeacherBookingDomain && activeModuleDef?.key === "module-03"));
  const bookingPaymentBranch = bookingPaymentTarget ? bookingBranchId(bookingPaymentTarget.row) : "";
  const bookingPaymentExpectedType = bookingPaymentMethod === "نقدي" ? "cash" : bookingPaymentMethod === "محفظة" ? "wallet" : "bank";
  const bookingPaymentTreasuries = snapshot.treasuries.filter((entry) => entry.active && entry.receive && entry.type === bookingPaymentExpectedType && (!bookingPaymentBranch || entry.branchId === bookingPaymentBranch));

  const isReportModule = Boolean(activeModuleDef && /تقارير|التقارير/.test(activeModuleDef.label));
  const liveReport = useMemo(() => {
    if (!selected || !isReportModule) return null;
    return buildBusinessSystemReport(
      allData[dataSystemKey] || {},
      selected.modules.filter((module) => module.key !== "module-01" && module.key !== activeModuleDef?.key),
      reportFrom,
      reportTo,
      reportSection
    );
  }, [selected, allData, isReportModule, activeModuleDef, reportFrom, reportTo, reportSection]);
  const setValue = (key: string, value: string) => setForm((current) => {
    const next = { ...current, [key]: value };
    if (selectedSystemKey === "shipping" && activeModuleDef?.key === "module-02" && ["merchant","region","weight"].includes(key)) {
      const region = (allData.shipping?.["module-07"] || []).find((entry) => String(entry.name || "") === String(next.region || ""));
      const special = (allData.shipping?.["module-10"] || []).find((entry) => String(entry.merchant || "") === String(next.merchant || "") && String(entry.region || "") === String(next.region || "") && String(entry.status || "نشطة") === "نشطة");
      const pricing = special || region;
      if (pricing) {
        const baseWeight = Math.max(0, Number(pricing.baseWeight ?? 1));
        next.shippingFee = String(Number(pricing.shippingFee || 0) + Math.max(0, Math.ceil(Number(next.weight || 0) - baseWeight)) * Number(pricing.extraWeightFee || 0));
        next.returnFee = String(Number(pricing.returnFee || 0));
      }
    }
    return next;
  });
  const openNew = () => {
    setEditing(null); setCertificateToPrint(null); setOrderToPrint(null); setKitchenToPrint(null);
    const initial = Object.fromEntries(scopedActiveFields.map((field) => [field.key, field.type === "date" ? today() : ""]));
    initial.branchId = snapshot.branches.find((branch) => !branch.off)?.id || "";
    if (selected?.key === "shipping" && activeModuleDef?.key === "module-02") { initial.trackingNo = "SH-" + String(Date.now()).slice(-10); initial.createdAt = today(); initial.status = "جديدة"; initial.weight = "1"; }
    if (selected?.key === "shipping" && activeModuleDef?.key === "module-03") { initial.assignedAt = today(); initial.status = "قيد التجهيز"; }
    if (selected?.key === "clinic" && activeModuleDef?.key === "module-04") initial.status = "جديد";
    if (selected?.key === "gym" && activeModuleDef?.key === "module-04") initial.status = "نشط";
    if (selected?.key === "salon" && activeModuleDef?.key === "module-03") initial.status = "محجوز";
    if (selected?.key === "custom-bookings" && activeModuleDef?.key === "module-06") { initial.status = "مبدئي"; initial.bookingNo = "BK-" + String(Date.now()).slice(-8); initial.discount = "0"; initial.paid = "0"; initial.depositRequired = "0"; }
    if (selected?.key === "custom-bookings" && activeModuleDef?.key === "module-03") initial.status = "نشط";
    if (isBookingSystem && isTeacherBookingDomain && activeModuleDef?.key === "module-03") { initial.amount = "0"; initial.balance = "0"; }
    if (selected?.key === "custom-bookings" && activeModuleDef?.key === "module-04") { initial.capacity = "1"; initial.status = "نشط"; }
    if (selected?.key === "custom-bookings" && activeModuleDef?.key === "module-05") { initial.duration = "30"; initial.capacity = "1"; initial.status = "متاحة"; }
    if (isPackageManagementModule) { initial.status = "متاحة"; initial.packageCode = "PKG-" + String(Date.now()).slice(-8); }
    if (selected?.key === "custom-bookings" && activeModuleDef?.key === "module-06") { initial.repeatPattern = "مرة واحدة"; initial.repeatCount = "1"; }
    if (selected?.key === "custom-bookings" && activeModuleDef?.key === "module-11") { initial.subscriptionNo = "SUB-" + String(Date.now()).slice(-8); initial.remainingSessions = "0"; initial.totalSessions = "0"; initial.status = "غير مسدد"; }
    if (selected?.key === "clinic" && activeModuleDef?.key === "module-07") initial.status = "مطلوب";
    if (selected?.key === "flight-booking" && activeModuleDef?.key === "module-03") initial.status = "طلب جديد";
    if (selected?.key === "flight-booking" && activeModuleDef?.key === "module-04") initial.status = "طلب";
    if (selected?.key === "flight-booking" && activeModuleDef?.key === "module-05") initial.status = "صادرة";
    if ((selected?.key === "pharmacy" && activeModuleDef?.key === "module-07") || (selected?.key === "spare-parts" && activeModuleDef?.key === "module-09") || (selected?.key === "computer-shop" && activeModuleDef?.key === "module-11")) initial.status = "قيد المراجعة";
    if ((selected?.key === "computer-shop" && activeModuleDef?.key === "module-06") || (selected?.key === "spare-parts" && activeModuleDef?.key === "module-07")) { initial.transactionType = "بيع"; initial.paid = "0"; if (selected?.key === "computer-shop") initial.status = "مكتملة"; }
    if (selected?.key === "restaurant") {
      if (activeModuleDef?.key === "module-03") initial.available = "نعم";
      if (activeModuleDef?.key === "module-04" || activeModuleDef?.key === "module-05") {
        initial.orderNo = "R-" + String(Date.now()).slice(-9);
        initial.quantity = "1"; initial.discount = "0"; initial.paid = "0";
        initial.deliveryFee = "0"; initial.status = activeModuleDef.key === "module-05" ? "جديد" : "جديد";
      }
      if (activeModuleDef?.key === "module-06") initial.status = "انتظار";
    }
    setOrderLines([]); setDraftItemCode(""); setDraftItemQuantity("1");
    setForm(initial); setMessage(""); setRecordFormOpen(true);
  };
  const openEdit = (row: RecordRow) => { setEditing(row); setCertificateToPrint(null); setOrderToPrint(null); setKitchenToPrint(null); if (isRestaurantOrder) { const saved = Array.isArray(row.lines) ? row.lines as Array<{itemCode:string;itemName:string;quantity:number;unitPrice:number}> : []; setOrderLines(saved.length ? saved : [{itemCode:String(row.itemCode || ""),itemName:String(row.itemName || ""),quantity:Number(row.quantity || 1),unitPrice:Number(row.unitPrice || 0)}]); } else setOrderLines([]); setDraftItemCode(""); setDraftItemQuantity("1"); const values = Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value ?? "")])); values.branchId = String(row.branchId || snapshot.branches.find((branch) => !branch.off)?.id || ""); if (isBookingSystem && isTeacherBookingDomain && activeModuleDef?.key === "module-03") { const studentParty = snapshot.parties.find((party) => party.id === String(row.partyId || "") && party.c === 1 && !party.off); values.balance = String(studentParty?.bal || 0); } if (isBookingSystem && ["module-06","module-08","module-09","module-11"].includes(activeModuleDef?.key || "")) { const rowBranchId = String(row.branchId || values.branchId || selectedBookingBranchId); const patient = snapshot.parties.find((party) => party.id === String(row.partyId || "") && party.c === 1 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, rowBranchId)) || snapshot.parties.find((party) => party.c === 1 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, rowBranchId) && party.n === String(row.customer || "") && (!row.phone || party.phone === String(row.phone))); values.partyId = patient?.id || ""; values.customer = patient?.n || String(row.customer || ""); values.phone = patient?.phone || String(row.phone || ""); } if (isPartyDirectoryBooking && activeModuleDef?.key === "module-06") { const rowBranchId = String(row.branchId || values.branchId || selectedBookingBranchId); const doctor = snapshot.parties.find((party) => party.id === String(row.resourcePartyId || "") && party.c === 0 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, rowBranchId)) || snapshot.parties.find((party) => party.c === 0 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, rowBranchId) && party.n === String(row.resource || "")); values.resourcePartyId = doctor?.id || ""; values.resource = doctor?.n || String(row.resource || ""); } setForm(values); setMessage(""); setRecordFormOpen(true); };
  const addRestaurantOrderLine = () => {
    const menuItem = availableRestaurantMenu.find((item) => String(item.itemCode || "") === draftItemCode);
    const quantity = Number(draftItemQuantity);
    if (!menuItem || !Number.isFinite(quantity) || quantity <= 0) { setMessage("اختر وجبة وأدخل كمية أكبر من صفر."); return; }
    setOrderLines((current) => {
      const existing = current.find((line) => line.itemCode === draftItemCode);
      if (existing) return current.map((line) => line.itemCode === draftItemCode ? { ...line, quantity: line.quantity + quantity } : line);
      return [...current, { itemCode: draftItemCode, itemName: String(menuItem.name || draftItemCode), quantity, unitPrice: Number(menuItem.unitPrice || 0) }];
    });
    setDraftItemQuantity("1"); setMessage("");
  };
  
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !activeModuleDef) return;
    if (isRestaurantOrder && !orderLines.length) { setMessage("أضف وجبة واحدة على الأقل إلى الطلب."); return; }
    const branchId = String(form.branchId || editing?.branchId || snapshot.branches.find((branch) => !branch.off)?.id || "");
    if (!branchId || !snapshot.branches.some((branch) => branch.id === branchId && !branch.off)) { setMessage("اختر فرعًا نشطًا لهذا السجل."); return; }
    const firstField = activeFields[0];
    if (firstField && !String(form[firstField.key] || "").trim()) { setMessage("أدخل " + firstField.label + " أولًا."); return; }
    const usesClinicPatient = isPartyDirectoryBooking && ["module-06","module-08","module-09","module-11"].includes(activeModuleDef.key);
    const clinicPatient = usesClinicPatient ? snapshot.parties.find((party) =>
      party.id === String(form.partyId || "") && party.c === 1 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, branchId)
    ) : undefined;
    if (usesClinicPatient && !clinicPatient) { setMessage(`اختر ${bookingProfile.customerLabel} مسجلًا مسبقًا من صفحة العملاء؛ لن يتم إنشاء سجل جديد من شاشة الحجز.`); return; }
    const clinicDoctor = isPartyDirectoryBooking && activeModuleDef.key === "module-06" && String(form.resource || "").trim()
      ? snapshot.parties.find((party) => party.c === 0 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, branchId) &&
          (party.id === String(form.resourcePartyId || "") || party.n === String(form.resource || "")))
      : undefined;
    if (isPartyDirectoryBooking && activeModuleDef.key === "module-06" && String(form.resource || "").trim() && !clinicDoctor) {
      setMessage(`${bookingProfile.resourceLabel} المحدد غير موجود ضمن الموردين النشطين لهذا الفرع. اختره من قائمة الموردين.`);
      return;
    }
    if (isBookingSystem) { const price = Number(form.price || 0); const discount = Number(form.discount || 0); const paid = Number(form.paid || 0); if (![price, discount, paid].every(Number.isFinite) || price < 0 || discount < 0 || discount > price || paid < 0 || paid > price - discount) { setMessage("راجع السعر والخصم والمبلغ المدفوع."); return; } }
    if (isBookingSystem && activeModuleDef.key === "module-03" && !String(form.name || "").trim()) { setMessage("أدخل اسم العميل."); return; }
    if (isBookingSystem && activeModuleDef.key === "module-04" && !String(form.name || "").trim()) { setMessage(`أدخل اسم ${bookingSettings.resourceLabel}.`); return; }
    if (isBookingSystem && activeModuleDef.key === "module-05" && !String(form.name || "").trim()) { setMessage(isTeacherBookingDomain ? "أدخل اسم المادة أو الحصة." : "أدخل اسم الخدمة."); return; }
    if (isBookingSystem && activeModuleDef.key === "module-07" && !String(form.name || "").trim()) { setMessage("أدخل اسم الباقة."); return; }
    if (isBookingSystem && activeModuleDef.key === "module-02") {
      const start = String(form.workStart || "00:00"), end = String(form.workEnd || "23:59");
      const toMinutes = (value: string) => { const match = value.match(/^(\d{2}):(\d{2})$/); return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 ? Number(match[1]) * 60 + Number(match[2]) : -1; };
      if (toMinutes(start) < 0 || toMinutes(end) < 0 || toMinutes(start) >= toMinutes(end)) { setMessage("حدد ساعات عمل صحيحة للنشاط."); return; }
      const allowedDays = ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت","0","1","2","3","4","5","6"];
      const configuredDays = parseBookingWorkingDays(form.workingDays);
      if (configuredDays.some((day) => !allowedDays.includes(day))) { setMessage("أيام العمل يجب أن تكون أسماء أيام الأسبوع أو أرقامًا من صفر إلى ستة."); return; }
    }
    if (isBookingSystem && activeModuleDef.key === "module-04") {
      if (Number(form.capacity || 0) < 1) { setMessage(`سعة ${bookingSettings.resourceLabel} يجب أن تكون واحدًا على الأقل.`); return; }
      const start = String(form.workStart || "00:00"), end = String(form.workEnd || "23:59");
      const toMinutes = (value: string) => { const match = value.match(/^(\d{2}):(\d{2})$/); return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 ? Number(match[1]) * 60 + Number(match[2]) : -1; };
      if (toMinutes(start) < 0 || toMinutes(end) < 0 || toMinutes(start) >= toMinutes(end)) { setMessage(`حدد ساعات عمل صحيحة لـ${bookingSettings.resourceLabel}.`); return; }
      const breaks = String(form.breaks || "").split(/[،,\n]+/).map((value) => value.trim()).filter(Boolean);
      const parseTime = (value: string) => { const match = value.match(/^(\d{2}):(\d{2})$/); return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 ? Number(match[1]) * 60 + Number(match[2]) : -1; };
      if (breaks.some((period) => { const match = period.match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/); return !match || parseTime(match[1]) < 0 || parseTime(match[2]) <= parseTime(match[1]) || parseTime(match[1]) < toMinutes(start) || parseTime(match[2]) > toMinutes(end); })) { setMessage(`اكتب فترات الراحة بصيغة HH:MM-HH:MM داخل ساعات عمل ${bookingSettings.resourceLabel}.`); return; }
      const allowedDays = ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت","0","1","2","3","4","5","6"];
      const configuredDays = parseBookingWorkingDays(form.workingDays);
      if (configuredDays.some((day) => !allowedDays.includes(day))) { setMessage(`أيام عمل ${bookingSettings.resourceLabel} يجب أن تكون أسماء أيام الأسبوع أو أرقامًا من صفر إلى ستة.`); return; }
    }
    if (isBookingSystem && activeModuleDef.key === "module-05") {
      if (Number(form.duration || 0) <= 0 || Number(form.price || 0) <= 0 || Number(form.capacity || 0) < 1) { setMessage("مدة الخدمة وسعرها يجب أن يكونا أكبر من صفر، والسعة واحدًا على الأقل."); return; }
      if (Number(form.depositPercent || 0) < 0 || Number(form.depositPercent || 0) > 100) { setMessage("نسبة عربون الخدمة يجب أن تكون بين صفر و100%."); return; }
    }
    if (isBookingSystem && activeModuleDef.key === "module-07") {
      if (Number(form.sessions || 0) < 1 || Number(form.price || 0) <= 0 || Number(form.validityDays || 0) < 0) { setMessage("أدخل سعرًا صحيحًا للباقة وعدد جلسات أكبر من صفر ومدة صلاحية غير سالبة."); return; }
    }
    if (selected.key === "driving-school" && activeModuleDef.key === "module-10") {
      const requiredFields = ["certificateNo", "trainee", "program", "completionDate", "issuedAt", "issuedBy"];
      if (requiredFields.some((key) => !String(form[key] || "").trim())) { setMessage("أكمل جميع بيانات الشهادة المطلوبة."); return; }
      if (!Number.isFinite(Number(form.hours)) || Number(form.hours) <= 0) { setMessage("أدخل عدد ساعات تدريب أكبر من صفر."); return; }
    }
    if (isBookingSystem && activeModuleDef.key === "module-06") {
      const savedService = findBookingServiceByName(bookingServiceRows, form.service);
      if (String(form.service || "").trim() && !savedService) { setMessage("الخدمة المحددة غير موجودة؛ اختر خدمة مسجلة أو اتركها بدون تحديد."); return; }
      const service = savedService || { name: "", duration: Number(form.duration || 30), price: Number(form.price || 0), status: "متاحة", capacity: 1 };
      const resource = findBookingResource(form.resourcePartyId || form.resource, String(form.branchId || selectedBookingBranchId));
      if (String(form.resource || "").trim() && !resource) { setMessage(`مقدم الخدمة المحدد غير موجود أو غير متاح في هذا الفرع.`); return; }
      if (form.subscriptionId && !editing?.sessionDeducted) {
        const subscription = (allData[dataSystemKey]?.["module-11"] || []).find((item) => item.id === String(form.subscriptionId) || item.subscriptionNo === String(form.subscriptionId));
        if (!subscription || !["نشط","مدفوع جزئيًا"].includes(String(subscription.status || "")) || Number(subscription.remainingSessions || 0) <= 0) { setMessage("الاشتراك المحدد غير نشط أو لا توجد جلسات متبقية."); return; }
        if (subscription.startDate && String(form.date || today()) < String(subscription.startDate)) { setMessage("الاشتراك يبدأ من " + String(subscription.startDate) + " ولا يمكن استخدامه قبل هذا التاريخ."); return; }
        if (subscription.activatedAt && form.date && form.time) {
          const appointmentAt = new Date(String(form.date) + "T" + String(form.time) + ":00").getTime();
          const activationAt = new Date(String(subscription.activatedAt)).getTime();
          if (Number.isFinite(appointmentAt) && Number.isFinite(activationAt) && appointmentAt < activationAt) { setMessage("لا يمكن استخدام الاشتراك قبل وقت تفعيله."); return; }
        }
        if (subscription.endDate && String(subscription.endDate) < String(form.date || "")) { setMessage("تاريخ الحجز يتجاوز صلاحية الاشتراك."); return; }
        if (String(subscription.customer || "") !== String(form.customer || "") || bookingBranchId(subscription) !== String(form.branchId || bookingBranchId(subscription))) { setMessage("الاشتراك لا يخص العميل أو الفرع المحدد."); return; }
        if (subscription.service && normalizeBookingServiceName(subscription.service) !== normalizeBookingServiceName(form.service)) { setMessage("الاشتراك لا يغطي الخدمة المختارة."); return; }
        const repeatCount = editing ? 1 : String(form.repeatPattern || "مرة واحدة") === "مرة واحدة" ? 1 : Math.max(1, Math.trunc(Number(form.repeatCount || 1)));
        if (repeatCount > Number(subscription.remainingSessions || 0)) { setMessage("عدد المواعيد المتكررة أكبر من الجلسات المتبقية في الاشتراك."); return; }
      }
      const settings = (allData[dataSystemKey]?.["module-02"] || [])[0] || {};
      const duration = Number(form.duration || service.duration || 30);
      const slotIssue = findBookingSlotIssue({
        date: String(form.date || ""), time: String(form.time || ""), duration,
        ...(resource ? { resource: resource as unknown as BookingScheduleDefinition } : {}),
        service: service as unknown as BookingScheduleDefinition,
        settings: settings as unknown as BookingScheduleSettings,
        bookings: bookingRows as unknown as BookingScheduleRecord[],
        ignoreBookingId: editing?.id
      });
      if (slotIssue) { setMessage(slotIssue); return; }
      const requestedDeposit = Number(form.depositRequired || 0);
      const bookingNetTotal = Math.max(0, Number(form.price || service.price || 0) - Number(form.discount || 0));
      if (requestedDeposit < 0 || requestedDeposit > bookingNetTotal) { setMessage("قيمة العربون يجب ألا تتجاوز إجمالي الحجز بعد الخصم."); return; }
      if (!isBookingServiceAvailable(service.status) || (resource && String(resource.status || "نشط") !== "نشط")) { setMessage("الخدمة أو مقدم الخدمة المحدد موقوف."); return; }
      if (Number(form.paid || 0) > 0 && (!editing || Number(form.paid || 0) !== Number(editing.paid || 0))) { setMessage("لا تدخل المدفوع يدويًا. أصدر فاتورة الحجز ثم سجّل العربون من قسم المدفوعات حتى يظهر في الخزينة والحسابات."); return; }
      if (editing?.invoiceId && (String(form.service || "") !== String(editing.service || "") || Number(form.price || 0) !== Number(editing.price || 0) || Number(form.discount || 0) !== Number(editing.discount || 0) || Number(form.depositRequired || 0) !== Number(editing.depositRequired || 0))) { setMessage("تم إصدار فاتورة لهذا الحجز؛ لا يمكن تغيير الخدمة أو السعر أو الخصم أو العربون بعد الفوترة. استخدم إجراءات الفاتورة المالية للتصحيح."); return; }
      if (String(form.status || "") === "مؤكد" && Number(form.paid || 0) + 0.009 < Number(form.depositRequired || 0)) { setMessage("لا يمكن تأكيد الحجز قبل تحصيل العربون المطلوب."); return; }
    }
    const conflictRules: Record<string, { fields: string[]; message: string }> = {
      "clinic:module-04": { fields: ["doctor","date","time"], message: "لدى الطبيب موعد آخر في نفس الوقت." },
      "gym:module-05": { fields: ["memberNo","date"], message: "تم تسجيل حضور هذا العضو في هذا اليوم بالفعل." },
      "salon:module-03": { fields: ["employee","date","time"], message: "هذا الموعد محجوز بالفعل للحلاق في نفس الوقت." },
      "driving-school:module-05": { fields: ["instructor","vehicle","lessonDate","startTime"], message: "يوجد درس آخر للمدرب أو المركبة في نفس الموعد." },
      "law-office:module-05": { fields: ["caseNo","sessionDate","sessionTime"], message: "تم تسجيل جلسة لهذه القضية في نفس الموعد." },
      "driving-school:module-10": { fields: ["certificateNo"], message: "رقم الشهادة مسجل بالفعل." },
      "restaurant:module-02": { fields: ["tableNo"], message: "رقم الطاولة مسجل بالفعل." },
      "restaurant:module-03": { fields: ["itemCode"], message: "كود الصنف مسجل بالفعل في قائمة الطعام." },
      "restaurant:module-08": { fields: ["itemCode"], message: "كود الخامة/الصنف موجود بالفعل في المخزون." }
    };
    const conflict = selected && activeModuleDef ? conflictRules[selected.key + ":" + activeModuleDef.key] : undefined;
    if (conflict) {
      const duplicate = rows.find((row) => row.id !== editing?.id && conflict.fields.every((key) => String(row[key] || "").trim() === String(form[key] || "").trim()));
      if (duplicate) { setMessage(conflict.message); return; }
    }
    if (selected.key === "pharmacy" && activeModuleDef.key === "module-04" && form.expiry && form.expiry < today()) { setMessage("لا يمكن تسجيل تشغيلة بتاريخ صلاحية منتهي."); return; }
    setBusy(true); setMessage("");
    try {
      const values: Record<string, unknown> = Object.fromEntries(scopedActiveFields.map((field) => [field.key, field.type === "number" ? Number(form[field.key] || 0) : String(form[field.key] || "")]));
      values.branchId = branchId;
      if (isBookingSystem && activeModuleDef.key === "module-06") {
        const total = Math.max(0, Number(values.price || 0) - Number(values.discount || 0));
        const selectedService = findBookingServiceByName(bookingServiceRowsForBranch(values.branchId || selectedBookingBranchId), values.service);
        if (String(selectedService?.depositRequired || "لا") === "نعم" && Number(values.depositRequired || 0) === 0) {
          const percent = Math.max(0, Math.min(100, Number(selectedService?.depositPercent || 0)));
          values.depositRequired = Math.round(total * percent) / 100;
        }
        values.total = total; values.invoiceTotal = Number(values.invoiceTotal || total); values.remaining = Math.max(0, Number(values.invoiceTotal || total) - Number(values.paid || 0));
      }
      if (isRestaurantOrder) {
        const discount = Number(values.discount || 0);
        const deliveryFee = activeModuleDef.key === "module-05" ? Number(values.deliveryFee || 0) : 0;
        if (!Number.isFinite(discount) || discount < 0 || discount > orderSubtotal || !Number.isFinite(deliveryFee) || deliveryFee < 0) { setMessage("راجع الخصم ورسوم التوصيل."); return; }
        values.lines = orderLines;
        values.itemCode = orderLines[0].itemCode;
        values.itemName = orderLines.map((line) => line.itemName + " × " + line.quantity).join("، ");
        values.quantity = orderLines.reduce((sum, line) => sum + line.quantity, 0);
        values.unitPrice = orderLines[0].unitPrice;
        values.subtotal = orderSubtotal;
        values.total = orderSubtotal - discount + deliveryFee;
      } else if (["pharmacy:module-03","computer-shop:module-06","spare-parts:module-07"].includes(selected.key + ":" + activeModuleDef.key)) {
        const quantity = Number(values.quantity || 0);
        const unitPrice = Number(values.unitPrice || 0);
        const discount = Number(values.discount || 0);
        if (!String(values.itemCode || "").trim() || quantity <= 0 || unitPrice < 0 || discount < 0 || discount > quantity * unitPrice) { setMessage("راجع كود الصنف والكمية والسعر والخصم."); return; }
        values.total = quantity * unitPrice - discount;
        if (["computer-shop:module-06","spare-parts:module-07"].includes(selected.key + ":" + activeModuleDef.key)) {
          const transactionType = String(values.transactionType || "بيع");
          const paid = Number(values.paid || 0);
          if (!["بيع", "شراء"].includes(transactionType) || !Number.isFinite(paid) || paid < 0 || paid > Number(values.total)) { setMessage("راجع نوع الحركة والمبلغ المدفوع؛ لا يمكن أن يتجاوز المدفوع إجمالي الحركة."); return; }
          if (transactionType === "شراء" && !String(values.supplier || "").trim()) { setMessage("اختر أو اكتب اسم المورد في حركة الشراء."); return; }
          if (transactionType === "بيع" && !String(values.customer || "").trim()) { setMessage("اختر أو اكتب اسم العميل في حركة البيع."); return; }
          values.transactionType = transactionType;
        }
      }
      const paidAmount = Number(values.paid || 0);
      const dueAmount = Number(values.total ?? values.amount ?? 0);
      if (["clinic:module-08","pharmacy:module-06","real-estate:module-05","law-office:module-09","driving-school:module-09","restaurant:module-04","restaurant:module-05","restaurant:module-07"].includes(selected.key + ":" + activeModuleDef.key) && (paidAmount < 0 || paidAmount > dueAmount)) {
        setMessage("قيمة المبلغ المدفوع يجب ألا تتجاوز إجمالي الفاتورة أو المستحق."); return;
      }
      if (["pharmacy:module-09","real-estate:module-08","salon:module-09","flight-booking:module-07"].includes(selected.key + ":" + activeModuleDef.key) && Number(values.amount || 0) <= 0) {
        setMessage("أدخل مبلغًا أكبر من صفر لتسجيل الحركة المالية."); return;
      }
      const baseRecord: Record<string, unknown> = { ...(editing || {}), ...values, id: editing?.id || makeId(), createdAt: editing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
      baseRecord.branchId = branchId;
      if (clinicPatient) {
        baseRecord.partyId = clinicPatient.id;
        baseRecord.customer = clinicPatient.n;
        baseRecord.phone = clinicPatient.phone;
      }
      if (clinicDoctor) {
        baseRecord.resourcePartyId = clinicDoctor.id;
        baseRecord.resource = clinicDoctor.n;
      }
      if (selected.key === "shipping" && activeModuleDef.key === "module-05") {
        const shipmentRows = allData.shipping?.["module-02"] || [];
        const kind = String(values.kind || "");
        const unsettled = shipmentRows.filter((row) => !row.settlementId &&
          (kind === "تقفيل مندوب"
            ? String(row.courier || "") === String(values.courier || "") && ["تم التسليم","تسليم جزئي"].includes(String(row.status || ""))
            : String(row.merchant || "") === String(values.merchant || "") && ["تم التسليم","تسليم جزئي","مرتجع"].includes(String(row.status || ""))));
        const collectionTotal = unsettled.filter((row) => ["تم التسليم","تسليم جزئي"].includes(String(row.status || ""))).reduce((sum,row) => sum + Number(row.collectionAmount || 0),0);
        const shippingTotal = unsettled.reduce((sum,row) => sum + Number(row.shippingFee || 0),0);
        const returnFees = unsettled.reduce((sum,row) => sum + (row.status === "مرتجع" ? Number(row.returnFee || 0) : 0),0);
        baseRecord.settlementShipmentIds = unsettled.map(row => row.id);
        baseRecord.deliveredCount = unsettled.filter(row => ["تم التسليم","تسليم جزئي"].includes(String(row.status || ""))).length;
        baseRecord.collectionTotal = collectionTotal;
        baseRecord.shippingTotal = shippingTotal;
        baseRecord.returnFees = returnFees;
        if (kind === "تقفيل مندوب") {
          const commission = Number(values.commission || 0);
          const requiredDeposit = Math.max(0, collectionTotal - commission);
          baseRecord.requiredDeposit = requiredDeposit;
          baseRecord.shortage = Math.max(0, requiredDeposit - Number(values.deposited || 0));
        } else {
          baseRecord.netPayable = Math.max(0, collectionTotal - shippingTotal - returnFees);
        }
      }
      if (selected.key === "shipping" && activeModuleDef.key === "module-02") {
        const zone = (allData.shipping?.["module-07"] || []).find((entry) => String(entry.name || "") === String(values.region || ""));
        if (zone) {
          const weight = Math.max(0, Number(values.weight || 0));
          baseRecord.shippingFee = Number(zone.shippingFee || 0) + Math.max(0, weight - 1) * Number(zone.extraWeightFee || 0);
          baseRecord.returnFee = Number(zone.returnFee || 0);
        }
        baseRecord.status = String(values.status || "جديدة");
      }
      if (selected.key === "shipping" && activeModuleDef.key === "module-05") {
        const collection = Number(values.collectionTotal || 0);
        const commission = Number(values.commission || 0);
        const deposited = Number(values.deposited || 0);
        if (String(values.kind || "") === "تقفيل مندوب") {
          baseRecord.requiredDeposit = Math.max(0, collection - commission);
          baseRecord.shortage = Math.max(0, collection - commission - deposited);
        } else if (String(values.kind || "") === "تسوية تاجر") {
          baseRecord.netPayable = Math.max(0, collection - Number(values.shippingTotal || 0) - Number(values.returnFees || 0));
        }
      }
      if (selected.key === "shipping" && activeModuleDef.key === "module-03") {
        const trackingNo = String(values.trackingNo || "").trim();
        const shipment = (allData.shipping?.["module-02"] || []).find((entry) => String(entry.trackingNo || "").trim() === trackingNo);
        if (!shipment) { setMessage("امسح باركود شحنة مسجلة أو أدخل رقم تتبع صحيح."); return; }
        if (!["جديدة","في المخزن","جاهزة للتوزيع","مؤجلة"].includes(String(shipment.status || ""))) {
          setMessage("الشحنة غير متاحة للتوزيع بحالتها الحالية."); return;
        }
        if (!String(values.courier || "").trim() || !String(values.region || "").trim()) { setMessage("حدد المنطقة والمندوب قبل التوزيع."); return; }
        await onCommit("business.record.save", { systemKey: "shipping", moduleKey: "module-02", record: {
          ...shipment, region: String(values.region), courier: String(values.courier), status: "مع المندوب",
          assignedAt: new Date().toISOString(), distributionId: baseRecord.id,
          courierUsername: String(((snapshot.hrms?.employees || []).find((entry) => String(entry.name || "") === String(values.courier || "")) || {}).username || ""),
          movementHistory: [...(Array.isArray(shipment.movementHistory) ? shipment.movementHistory as Array<Record<string, unknown>> : []), { at: new Date().toISOString(), from: String(shipment.status || ""), to: "مع المندوب", action: "توزيع على المندوب " + String(values.courier) }]
        } });
        baseRecord.status = "تم التوزيع";
        baseRecord.shipmentCount = 1;
      }
      if (selected.key === "shipping" && activeModuleDef.key === "module-02") {
        const merchant = (allData.shipping?.["module-06"] || []).find((entry) => String(entry.name || "") === String(values.merchant || ""));
        if (merchant) baseRecord.merchantUsername = String(merchant.portalUsername || "");
        const employee = (snapshot.hrms?.employees || []).find((entry) => String((entry as unknown as Record<string, unknown>).name || "") === String(values.courier || ""));
        if (employee) baseRecord.courierUsername = String((employee as unknown as Record<string, unknown>).username || "");
      }
      if (selected.key === "shipping" && activeModuleDef.key === "module-06") {
        const merchantName = String(values.name || "").trim();
        const merchantPhone = String(values.phone || "").trim();
        if (!merchantName) { setMessage("اسم التاجر مطلوب."); return; }
        const linkedParty = snapshot.parties.find((party) => party.c === 1 && !party.off &&
          (merchantPhone ? String(party.phone || "").trim() === merchantPhone : String(party.n || "").trim() === merchantName));
        const partyId = linkedParty?.id || makeId();
        await onCommit("party.save", { party: {
          ...(linkedParty || {}), id: partyId, n: merchantName, phone: merchantPhone, c: 1, bal: Number(linkedParty?.bal || 0),
          branchId, type: "تاجر", customerType: "تاجر", createdAt: linkedParty?.createdAt || new Date().toISOString()
        } });
        baseRecord.partyId = partyId;
      }
      if (isBookingSystem && activeModuleDef.key === "module-03") {
        const linkedParty = snapshot.parties.find((party) => party.id === String(values.partyId || form.partyId || editing?.partyId || ""));
        if (isTeacherBookingDomain) {
          const amount = Number(values.amount || 0);
          if (!Number.isFinite(amount) || amount < 0) { setMessage("أدخل مبلغًا صحيحًا للطالب لا يقل عن صفر."); return; }
          const studentPartyId = linkedParty?.id || makeId();
          const studentPartyRecord = {
            ...(linkedParty || {}),
            id: studentPartyId,
            n: String(values.name || linkedParty?.n || "").trim(),
            phone: String(values.phone || ""),
            c: 1,
            bal: values.balance !== undefined && values.balance !== "" ? Number(values.balance) : Number(linkedParty?.bal || 0),
            branchId,
            amount,
            createdAt: linkedParty?.createdAt || new Date().toISOString()
          } as Record<string, unknown>;
          const savedStudentParty = await saveStudentRegistrationFee(
            { id: studentPartyId, name: String(values.name || linkedParty?.n || ""), phone: String(values.phone || ""), branchId },
            studentPartyRecord,
            amount
          );
          baseRecord.partyId = studentPartyId;
          baseRecord.amount = amount;
          baseRecord.studentFeeInvoiceId = String(savedStudentParty.studentFeeInvoiceId || "");
          baseRecord.studentFeeInvoiceCode = String(savedStudentParty.studentFeeInvoiceCode || "");
        } else if (linkedParty) {
          await onCommit("party.save", { party: { ...linkedParty, n: String(values.name || linkedParty.n), phone: String(values.phone || ""), branchId } });
          baseRecord.partyId = linkedParty.id;
        } else {
          baseRecord.partyId = await bookingParty(String(values.name || ""), String(values.phone || ""), branchId);
        }
      }
      if (isBookingSystem && activeModuleDef.key === "module-04") {
        const resourceName = String(values.name || "").trim();
        const resourcePhone = String(values.phone || "").trim();
        const linkedSupplier = snapshot.parties.find((party) => party.c === 0 && !party.off &&
          (String(values.resourcePartyId || values.partyId || editing?.resourcePartyId || editing?.partyId || "") === party.id ||
            (resourcePhone ? String(party.phone || "").trim() === resourcePhone : String(party.n || "").trim() === resourceName)));
        const supplierId = linkedSupplier?.id || makeId();
        await onCommit("party.save", { party: {
          ...(linkedSupplier || {}), id: supplierId, n: resourceName, phone: resourcePhone, c: 0,
          bal: Number(linkedSupplier?.bal || 0), branchId,
          createdAt: linkedSupplier?.createdAt || new Date().toISOString()
        } });
        baseRecord.partyId = supplierId;
        baseRecord.resourcePartyId = supplierId;
      }
      if (isBookingSystem && activeModuleDef.key === "module-06") {
        const selectedCustomer = (allData[dataSystemKey]?.["module-03"] || []).find((entry) => String(entry.name || "") === String(values.customer || ""));
        if (selectedCustomer && String(selectedCustomer.status || "نشط") === "موقوف") { setMessage("العميل موقوف ولا يمكن إنشاء حجز جديد له."); return; }
        if (clinicPatient) baseRecord.partyId = clinicPatient.id;
        else baseRecord.partyId = String(form.partyId || selectedCustomer?.partyId || editing?.partyId || await bookingParty(String(values.customer || ""), String(values.phone || ""), branchId));
      }
      if (isBookingSystem && activeModuleDef.key === "module-06" && !editing) {
        const pattern = String(values.repeatPattern || "مرة واحدة");
        const count = Math.max(1, Math.min(52, Math.trunc(Number(values.repeatCount || 1))));
        const records: Record<string, unknown>[] = [];
        const occurrenceDates = buildRecurringBookingDates(String(values.date || ""), pattern, count);
        for (let index = 0; index < occurrenceDates.length; index++) {
          const dateKey = occurrenceDates[index];
          const bookingDate = { ...baseRecord, id: index === 0 ? String(baseRecord.id) : makeId(), date: dateKey,
            bookingNo: index === 0 ? String(values.bookingNo || "") : String(values.bookingNo || "") + "-" + String(index + 1),
            repeatGroupId: String(baseRecord.id), repeatIndex: index + 1 };
          if (index > 0) {
            const savedRecurringService = findBookingServiceByName(bookingServiceRows, values.service);
            if (String(values.service || "").trim() && !savedRecurringService) throw new Error("الخدمة المحددة للمواعيد المتكررة غير موجودة.");
            const recurringService = savedRecurringService || { name: "", duration: Number(values.duration || 30), status: "متاحة", capacity: 1 };
            const recurringResource = findBookingResource(values.resourcePartyId || values.resource, String(values.branchId || selectedBookingBranchId));
            const recurringSettings = (allData[dataSystemKey]?.["module-02"] || [])[0] || {};
            if (String(values.resource || "").trim() && !recurringResource) throw new Error("مقدم الخدمة المحدد غير موجود أو غير متاح.");
            const recurringIssue = findBookingSlotIssue({
              date: dateKey, time: String(values.time || ""), duration: Number(values.duration || recurringService.duration || 30),
              ...(recurringResource ? { resource: recurringResource } : {}),
              service: recurringService as unknown as BookingScheduleDefinition,
              settings: recurringSettings as unknown as BookingScheduleSettings,
              bookings: [...bookingRows, ...records] as unknown as BookingScheduleRecord[]
            });
            if (recurringIssue) throw new Error("تعذر إنشاء الموعد المتكرر في " + dateKey + ": " + recurringIssue);
          }
          records.push(bookingDate);
        }
        for (const record of records) await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: activeModuleDef.key, record });
      } else {
        await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: activeModuleDef.key, record: baseRecord });
        if (selected.key === "shipping" && activeModuleDef.key === "module-05") {
          const ids = new Set(Array.isArray(baseRecord.settlementShipmentIds) ? baseRecord.settlementShipmentIds.map(String) : []);
          for (const shipment of allData.shipping?.["module-02"] || []) {
            if (!ids.has(shipment.id)) continue;
            const settlementKind = String(baseRecord.kind || "");
            const collection = Number(baseRecord.collectionTotal || 0);
            const share = collection > 0 && ["تم التسليم","تسليم جزئي"].includes(String(shipment.status || "")) ? Number(shipment.collectionAmount || 0) / collection : 0;
            await onCommit("business.record.save", { systemKey: "shipping", moduleKey: "module-02", record: {
              ...shipment, settlementId: baseRecord.id, settledAt: new Date().toISOString(),
              ...(settlementKind === "تقفيل مندوب" ? {
                deposited: Math.round(Number(baseRecord.deposited || 0) * share * 100) / 100,
                commissionDeducted: Math.round(Number(baseRecord.commission || 0) * share * 100) / 100
              } : {})
            } });
          }
        }
      }
      setForm({}); setEditing(null); setOrderLines([]); setDraftItemCode(""); setCertificateToPrint(null); setOrderToPrint(null); setRecordFormOpen(false); setMessage(isBookingSystem && activeModuleDef.key === "module-06" ? "تم حفظ الحجز ومواعيده المتكررة. أصدر الفاتورة وسجّل العربون من الإجراءات لربطهما بالخزينة." : "تم حفظ السجل محليًا، وسيتم إدراجه في المزامنة تلقائيًا.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ السجل.")); }
    finally { setBusy(false); }
  };
  const bookingParty = async (name: string, phone: string, branchId: string) => {
    const cleanName = name.trim(), cleanPhone = phone.trim();
    if (!cleanName) throw new Error("اسم العميل مطلوب.");
    const existing = snapshot.parties.find((party) => party.c === 1 && !party.off &&
      (cleanPhone ? String(party.phone || "").trim() === cleanPhone : String(party.n || "").trim() === cleanName));
    if (existing) {
      await onCommit("party.save", { party: { ...existing, c: 1 } });
      return existing.id;
    }
    const partyId = makeId();
    await onCommit("party.save", { party: { id: partyId, n: cleanName, phone: cleanPhone, c: 1, bal: 0, branchId, createdAt: new Date().toISOString() } });
    return partyId;
  };
  const saveBookingNewCustomer = async () => {
    const name = bookingCustomerCreateName.trim();
    const phone = bookingCustomerCreatePhone.trim();
    if (!name) { setMessage("اكتب اسم العميل أولًا."); return; }
    setBusy(true);
    try {
      const branchId = selectedBookingBranchId || String(snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || "");
      const existing = snapshot.parties.find((party) => party.c === 1 && !party.off &&
        (phone ? String(party.phone || "").trim() === phone : String(party.n || "").trim() === name) &&
        isPartyAvailableInBranch(snapshot, party as Party, branchId));
      const partyId = existing?.id || makeId();
      await onCommit("party.save", { party: { ...(existing || {}), id: partyId, n: name, phone, c: 1, bal: Number(existing?.bal || 0), branchId: existing?.branchId || branchId, createdAt: existing?.createdAt || new Date().toISOString() } });
      if (bookingCustomerCreateTarget === "subscription") { setSubscriptionPartyIds([partyId]); setSubscriptionCustomer(name); setSubscriptionPhone(phone); }
      else setForm((current) => ({ ...current, partyId, customer: name, phone }));
      setBookingCustomerCreateOpen(false);
      setMessage("تم حفظ العميل في قائمة العملاء المشتركة، وأصبح متاحًا للمبيعات والحجوزات.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر حفظ العميل الجديد.")); }
    finally { setBusy(false); }
  };
  const bookingServiceItem = async (row: RecordRow, amount: number, branchId: string, packageMode = false) => {
    const serviceName = packageMode ? "باقة: " + String(row.name || row.packageCode || "باقة") : String(row.service || "خدمة حجز");
    const codePart = String(packageMode ? row.packageCode || row.id : row.bookingNo || row.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    const branchSuffix = String(branchId || "").replace(/[^A-Za-z0-9]/g, "").slice(-8);
    const code = "BKG-" + codePart + (branchSuffix ? "-" + branchSuffix : "");
    const existing = snapshot.items.find((item) => item.code === code);
    if (existing) {
      if (existing.kind !== "service") throw new Error("كود خدمة الحجز مستخدم لصنف مخزني؛ راجع كتالوج الأصناف قبل إصدار الفاتورة.");
      if (Math.abs(Number(existing.price || 0) - amount) > 0.001) {
        await onCommit("item.save", { item: { ...existing, branchId, price: amount, cost: 0, kind: "service" } });
      }
      return existing.id;
    }
    const itemId = makeId();
    await onCommit("item.save", { item: {
      id: itemId, code, branchId, n: serviceName + (packageMode ? "" : " · " + String(row.bookingNo || "")),
      bar: "", cat: "خدمات الحجوزات", unit: "خدمة", cost: 0, price: amount, min: 0,
      stock: { [branchId]: 0 },
      kind: "service", description: "خدمة غير مخزنية مرتبطة بالحجوزات"
    } });
    return itemId;
  };
  const saveStudentRegistrationFee = async (
    student: RecordRow,
    partyRecord: Record<string, unknown>,
    amount: number
  ): Promise<Record<string, unknown>> => {
    const existingParty = snapshot.parties.find((party) => party.id === student.id);
    const existingPartyData = (existingParty || {}) as unknown as Record<string, unknown>;
    const linkedInvoiceId = String(existingPartyData.studentFeeInvoiceId || student.studentFeeInvoiceId || "");
    const linkedInvoice = snapshot.docs.find((doc) => doc.id === linkedInvoiceId) ||
      snapshot.docs.find((doc) => doc.name === "المبيعات" && doc.status !== "cancelled" &&
        String((doc as unknown as Record<string, unknown>).studentId || "") === student.id && doc.sourceSystem === activityScopeKey);
    const previousAmount = Number(existingPartyData.amount ?? student.amount ?? linkedInvoice?.total ?? 0);
    const amountChanged = Math.abs(previousAmount - amount) > 0.009;
    let invoiceId = linkedInvoice?.status === "cancelled" ? "" : linkedInvoice?.id || "";
    let invoiceCode = invoiceId ? String(linkedInvoice?.code || "") : "";

    if (linkedInvoice && linkedInvoice.status !== "cancelled" && amountChanged) {
      if (bookingPaidAmount(linkedInvoice) > 0.009) {
        throw new Error("لا يمكن تعديل مبلغ الطالب بعد تحصيل الفاتورة. سوِّ الفاتورة أو سجّل التعديل المالي من شاشة الفاتورة أولًا.");
      }
      await onCommit("invoice.cancel", {
        invoiceId: linkedInvoice.id,
        reason: "تعديل المبلغ المحدد للطالب من سجل الطلاب",
        cancelledBy: username
      });
      invoiceId = "";
      invoiceCode = "";
    }

    const savedParty = { ...partyRecord, amount, studentFeeInvoiceId: invoiceId, studentFeeInvoiceCode: invoiceCode };
    await onCommit("party.save", { party: savedParty });

    if (amount > 0 && !invoiceId) {
      const matchingInvoice = snapshot.docs.find((doc) =>
        doc.name === "المبيعات" && doc.status !== "cancelled" && doc.id !== linkedInvoice?.id && doc.sourceSystem === activityScopeKey &&
        String((doc as unknown as Record<string, unknown>).studentId || "") === student.id && Math.abs(Number(doc.total || 0) - amount) <= 0.009
      );
      if (matchingInvoice) {
        invoiceId = matchingInvoice.id;
        invoiceCode = String(matchingInvoice.code || "");
      } else {
        const suffix = student.id.replace(/[^A-Za-z0-9]/g, "").slice(-14) || String(Date.now()).slice(-8);
        const invoice = {
          id: makeId(),
          code: "STU-" + suffix + "-" + String(Date.now()).slice(-6),
          name: "المبيعات",
          partyId: student.id,
          branchId: String(student.branchId || partyRecord.branchId || bookingBranchId(student)),
          cart: [],
          subscriptionOnly: true,
          serviceAmount: amount,
          disc: 0,
          invoiceDiscountAmount: 0,
          total: amount,
          refId: null,
          pay: -1,
          paidAmount: 0,
          date: today(),
          hour: new Date().getHours(),
          createdAt: new Date().toISOString(),
          sourceSystem: activityScopeKey,
          notes: "رسوم تسجيل الطالب · " + String(student.name || ""),
          studentId: student.id
        };
        await onCommit("invoice.create", { invoice, autoCode: true });
        invoiceId = invoice.id;
        invoiceCode = invoice.code;
      }
    }

    const finalParty = { ...savedParty, studentFeeInvoiceId: invoiceId, studentFeeInvoiceCode: invoiceCode };
    if (invoiceId !== String(savedParty.studentFeeInvoiceId || "")) {
      await onCommit("party.save", { party: finalParty });
    }
    return finalParty;
  };

  const issueBookingInvoice = async (row: RecordRow, packageMode = false, extraLines: Array<{ itemId: string; quantity: number }> = []) => {
    const selectedBookingService = packageMode ? undefined : findBookingServiceByName(bookingServiceRowsForBranch(bookingBranchId(row)), row.service);
    const configuredPrice = Number(row.price || selectedBookingService?.price || 0);
    const discount = Math.max(0, Number(row.discount || 0));
    const amount = Math.max(0, configuredPrice - discount);
    if (!Number.isFinite(configuredPrice) || configuredPrice <= 0 || !Number.isFinite(discount) || discount > configuredPrice || amount <= 0) throw new Error("أدخل سعرًا وخصمًا صحيحين للفاتورة.");
    const branchId = bookingBranchId(row);
    const bookingInvoiceCustomer = snapshot.parties.find((party) =>
      party.id === String(row.partyId || "") && party.c === 1 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, branchId)
    ) || snapshot.parties.find((party) =>
      party.c === 1 && !party.off && isPartyAvailableInBranch(snapshot, party as Party, branchId) &&
      String(party.n || "").trim() === String(row.customer || "").trim() &&
      (!row.phone || String(party.phone || "").trim() === String(row.phone || "").trim())
    );
    const partyId = bookingInvoiceCustomer?.id || await bookingParty(String(row.customer || ""), String(row.phone || ""), branchId);
    const persistedInvoiceCustomer = snapshot.parties.find((party) => party.id === partyId && party.c === 1 && !party.off);
    if (persistedInvoiceCustomer) await onCommit("party.save", { party: { ...persistedInvoiceCustomer, c: 1 } });
    const itemId = packageMode ? "" : await bookingServiceItem(row, configuredPrice, branchId, packageMode);
    const resource = packageMode ? undefined : (allData[dataSystemKey]?.["module-04"] || []).find((item) =>
      String(item.id || "") === String(row.resourcePartyId || "") || String(item.name || "") === String(row.resource || "")
    );
    const seller = resource?.seller ? snapshot.sellers.find((entry) => !entry.off && entry.n === String(resource.seller) && (!entry.branchId || String(entry.branchId) === branchId)) : undefined;
    const invoiceId = makeId();
    const invoiceCode = (packageMode ? "SUB-" : "BK-") + String(packageMode ? row.subscriptionNo || row.id : row.bookingNo || row.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    const extraCart = extraLines.map((line) => {
      const item = snapshot.items.find((entry) => entry.id === line.itemId && !entry.off);
      if (!item || item.variants?.length || !Number.isFinite(line.quantity) || line.quantity <= 0) throw new Error("أحد الأصناف الإضافية غير متاح أو يحتاج تحديد متغير الصنف.");
      return { itemId: item.id, q: line.quantity, p: Number(item.price || 0), cost: Number(item.cost || 0), branchId, unit: item.unit || "قطعة" };
    });
    const extraTotal = extraCart.reduce((sum, line) => sum + line.q * line.p, 0);
    const invoiceTotal = Math.round((configuredPrice + extraTotal - discount) * 100) / 100;
    const invoice = {
      id: invoiceId, code: invoiceCode, name: "المبيعات", partyId, branchId,
      cart: [...(packageMode ? [] : [{ itemId, q: 1, p: configuredPrice, cost: 0, description: serviceNameForInvoice(row, packageMode), unit: "خدمة", branchId }]), ...extraCart],
      ...(packageMode ? { subscriptionOnly: true, serviceAmount: configuredPrice } : {}),
      disc: discount, invoiceDiscountAmount: discount, total: invoiceTotal, refId: null, sellerId: seller?.id || null, pay: -1,
      paidAmount: 0, date: today(),
      hour: new Date().getHours(), createdAt: new Date().toISOString(),
      sourceSystem: activityScopeKey, notes: packageMode ? "اشتراك باقة حجوزات " + String(row.name || "") + " · " + String(row.subscriptionNo || row.id) : "حجز رقم " + String(row.bookingNo || ""),
      bookingId: String(row.id || "")
    };
    await onCommit("invoice.create", { invoice, autoCode: true });
    return { invoiceId, invoiceCode, partyId, invoiceTotal, invoice: invoice as ShopSnapshot["docs"][number] };
  };
  const serviceNameForInvoice = (row: RecordRow, packageMode: boolean) => {
    if (packageMode) return "باقة " + String(row.name || "");
    return String(row.service || "خدمة حجز") + " · " + String(row.date || "") + " " + String(row.time || "");
  };
  const findBookingInvoice = (row: RecordRow) => {
    const isAvailableSale = (doc: ShopSnapshot["docs"][number]) => doc.name === "المبيعات" &&
      doc.status !== "cancelled" && !doc.deletedAt && !doc.cancelledAt;
    const directlyLinked = snapshot.docs.find((doc) => doc.id === String(row.invoiceId || row.studentFeeInvoiceId || "") && isAvailableSale(doc));
    if (directlyLinked) return directlyLinked;
    return snapshot.docs.find((doc) => isAvailableSale(doc) && doc.sourceSystem === activityScopeKey && (
      String(doc.bookingId || "") === String(row.id || "") ||
      String(doc.notes || "") === "حجز رقم " + String(row.bookingNo || "")
    ));
  };
  const openBookingPayment = (row: RecordRow, moduleKey = "module-06") => {
    const invoice = findBookingInvoice(row);
    if (!invoice) { setMessage(moduleKey === "student-fee" ? "فاتورة رسوم الطالب غير موجودة أو ملغاة." : "لم يتم العثور على فاتورة نشطة مرتبطة بالحجز. أصدر الفاتورة أولًا ثم سجّل التحصيل."); return; }
    if (String(row.invoiceId || row.studentFeeInvoiceId || "") !== invoice.id && moduleKey !== "student-fee") {
      void onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: {
        ...row, invoiceId: invoice.id, invoiceCode: invoice.code, partyId: invoice.partyId,
        invoiceTotal: invoice.total, paid: bookingPaidAmount(invoice), remaining: Math.max(0, Number(invoice.total || 0) - bookingPaidAmount(invoice))
      } }).catch((error) => setMessage(getUserFacingError(error, "تعذر استعادة ربط فاتورة الحجز.")));
    }
    const due = Math.max(0, Number(invoice.total || 0) - bookingPaidAmount(invoice));
    if (due <= 0.009) { setMessage("الفاتورة مسددة بالكامل."); return; }
    const treasury = snapshot.treasuries.find((entry) => entry.active && entry.receive && entry.branchId === String(invoice.branchId || bookingBranchId(row)));
    setBookingPaymentTarget({ row, moduleKey });
    setBookingPaymentAmount(due.toFixed(2));
    setBookingPaymentTreasuryId(treasury?.id || "");
    setBookingPaymentMethod(treasury?.type === "bank" ? "تحويل" : treasury?.type === "wallet" ? "محفظة" : "نقدي");
  };
  const submitBookingPayment = async () => {
    if (!bookingPaymentTarget || busy) return;
    const { row, moduleKey } = bookingPaymentTarget;
    const invoice = snapshot.docs.find((doc) => doc.id === String(row.invoiceId || ""));
    const amount = Math.round(Number(bookingPaymentAmount) * 100) / 100;
    const treasury = snapshot.treasuries.find((entry) => entry.id === bookingPaymentTreasuryId && entry.active && entry.receive && entry.branchId === String(invoice?.branchId || bookingBranchId(row)));
    if (!invoice || invoice.pay !== -1 || !Number.isFinite(amount) || amount <= 0 || amount > Number(invoice.total || 0) - bookingPaidAmount(invoice) + 0.009) { setMessage("راجع الفاتورة والمبلغ؛ يجب ألا يتجاوز التحصيل المتبقي."); return; }
    if (!treasury) { setMessage("اختر خزينة أو حسابًا نشطًا يسمح بالاستلام في فرع الحجز."); return; }
    const expectedType = bookingPaymentMethod === "نقدي" ? "cash" : bookingPaymentMethod === "محفظة" ? "wallet" : "bank";
    if (treasury.type !== expectedType) { setMessage("طريقة الدفع لا تتوافق مع نوع الخزينة أو الحساب المختار."); return; }
    const account = treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0;
    const voucherId = makeId();
    setBusy(true);
    try {
      await onCommit("voucher.create", { voucher: {
        id: voucherId, type: "قبض من عميل", partyId: invoice.partyId, branchId: invoice.branchId,
        parts: [0,0,0].map((value,index) => index === account ? amount : value),
        paymentLines: [{ account, amount, treasuryId: treasury.id, treasuryName: treasury.name }],
        note: (moduleKey === "module-11" ? "تحصيل اشتراك " : moduleKey === "student-fee" ? "تحصيل رسوم تسجيل الطالب " : "عربون/تحصيل حجز ") + String(row.bookingNo || row.subscriptionNo || row.studentFeeInvoiceCode || row.id),
        date: today(), allocations: [{ invoiceId: invoice.id, amount }]
      } });
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-08", record: {
        id: makeId(), branchId: String(invoice.branchId || bookingBranchId(row)), bookingNo: String(row.bookingNo || row.subscriptionNo || row.studentFeeInvoiceCode || ""), customer: String(row.customer || row.name || ""),
        date: today(), amount, kind: moduleKey === "module-11" ? "اشتراك" : moduleKey === "student-fee" ? "رسوم تسجيل" : bookingPaidAmount(invoice) === 0 ? "عربون" : "دفعة",
        method: bookingPaymentMethod,
        account: treasury.name, reference: voucherId, invoiceId: invoice.id, partyId: invoice.partyId,
        createdAt: new Date().toISOString()
      } });
      if (moduleKey === "module-06") {
        const paid = bookingPaidAmount(invoice) + amount;
        await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey, record: {
          ...row, branchId: String(invoice.branchId || bookingBranchId(row)), paid, remaining: Math.max(0, Number(invoice.total || 0) - paid),
          status: String(row.status || "") === "مبدئي" && paid + 0.009 >= Number(row.depositRequired || 0) ? "مؤكد" : row.status, updatedAt: new Date().toISOString()
        } });
      } else if (moduleKey === "student-fee") {
        const paid = bookingPaidAmount(invoice) + amount;
        const studentParty = snapshot.parties.find((party) => party.id === String(invoice.partyId || row.partyId || row.id));
        if (studentParty) await onCommit("party.save", { party: {
          ...studentParty,
          studentFeePaid: paid,
          studentFeeInvoiceId: invoice.id,
          studentFeeInvoiceCode: invoice.code
        } });
      } else {
        const paid = bookingPaidAmount(invoice) + amount;
        await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey, record: {
          ...row, paid, remaining: Math.max(0, Number(invoice.total || 0) - paid),
          status: paid >= Number(invoice.total || 0) - 0.009 ? "نشط" : "مدفوع جزئيًا",
          updatedAt: new Date().toISOString()
        } });
      }
      setBookingPaymentTarget(null); setBookingPaymentAmount(""); setBookingPaymentTreasuryId("");
      setMessage(moduleKey === "student-fee" ? "تم تسجيل تحصيل رسوم الطالب وربطه بالفاتورة وسند القبض." : "تم تسجيل التحصيل في سند قبض الخزينة وربطه بفاتورة الحجز وتحديث رصيد العميل.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر تسجيل تحصيل الحجز.")); }
    finally { setBusy(false); }
  };
  const createBookingInvoice = async (row: RecordRow) => {
    if (busy) return;
    const existing = findBookingInvoice(row);
    if (existing) {
      const linkedRow = {
        ...row, branchId: bookingBranchId(row), invoiceId: existing.id, invoiceCode: existing.code,
        partyId: existing.partyId, invoiceTotal: existing.total, paid: bookingPaidAmount(existing),
        remaining: Math.max(0, Number(existing.total || 0) - bookingPaidAmount(existing))
      };
      if (String(row.invoiceId || "") !== existing.id) {
        try {
          await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: { ...linkedRow, updatedAt: new Date().toISOString() } });
        } catch (error) {
          setMessage(getUserFacingError(error, "الفاتورة موجودة لكن تعذر إعادة ربطها بالحجز."));
          return;
        }
      }
      setBookingInvoicePreview({ row: linkedRow, invoice: existing });
      setMessage("الفاتورة موجودة بالفعل؛ تم فتح نفس المستند دون إنشاء فاتورة مكررة.");
      return;
    }
    const service = findBookingServiceByName(bookingServiceRows, row.service);
    const savedPrice = Number(row.price || 0);
    const configuredPrice = Number(service?.price || 0);
    setBookingInvoicePrice(String(savedPrice > 0 ? savedPrice : configuredPrice > 0 ? configuredPrice : ""));
    setBookingInvoiceTarget({ ...row, invoiceId: "", invoiceCode: "" });
    setBookingExtraLines([]);
    setBookingExtraItemId("");
    setBookingExtraQuantity("1");
  };
    const addBookingInvoiceExtra = () => {
    const item = snapshot.items.find((entry) => entry.id === bookingExtraItemId && !entry.off);
    const quantity = Number(bookingExtraQuantity);
    if (!item || item.variants?.length || !Number.isFinite(quantity) || quantity <= 0) { setMessage("اختر صنفًا متاحًا وأدخل كمية صحيحة. الأصناف ذات المقاسات/المتغيرات تُضاف من شاشة الفاتورة الرئيسية."); return; }
    setBookingExtraLines((current) => {
      const existing = current.find((line) => line.itemId === item.id);
      return existing ? current.map((line) => line.itemId === item.id ? { ...line, quantity: line.quantity + quantity } : line) : [...current, { itemId: item.id, quantity }];
    });
    setBookingExtraQuantity("1");
  };
  const submitBookingInvoice = async () => {
    const row = bookingInvoiceTarget;
    const price = Math.round(Number(bookingInvoicePrice) * 100) / 100;
    if (!row || busy) return;
    if (!Number.isFinite(price) || price <= 0) { setMessage("أدخل قيمة فاتورة أكبر من صفر."); return; }
    setBusy(true); setMessage("");
    try {
      const invoiceRow = { ...row, price };
      const saved = await issueBookingInvoice(invoiceRow, false, bookingExtraLines);
      const linkedRow = {
        ...invoiceRow, branchId: bookingBranchId(invoiceRow), invoiceId: saved.invoiceId,
        invoiceCode: saved.invoiceCode, partyId: saved.partyId,
        invoiceTotal: saved.invoiceTotal, paid: 0, remaining: saved.invoiceTotal,
        updatedAt: new Date().toISOString()
      };
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: linkedRow });
      setBookingInvoicePreview({ row: linkedRow, invoice: saved.invoice });
      setBookingInvoiceTarget(null); setBookingExtraLines([]);
      setMessage("تم إصدار الفاتورة وربطها بالحجز وحساب العميل. يمكنك الآن تنزيلها أو حفظها PDF أو تصدير CSV أو طباعتها.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر إصدار فاتورة الحجز.")); }
    finally { setBusy(false); }
  };
  const bookingInvoiceFileName = (invoice: ShopSnapshot["docs"][number]) =>
    "فاتورة-" + String(invoice.code || invoice.id).replace(/[\\/:*?"<>|]/g, "-");
  const downloadBookingInvoicePdf = async () => {
    if (!bookingInvoicePreview) return;
    const element = document.getElementById("booking-invoice-paper");
    if (!element) { setMessage("تعذر تجهيز معاينة الفاتورة للتنزيل."); return; }
    try {
      const blob = await createInvoicePdf(element);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = bookingInvoiceFileName(bookingInvoicePreview.invoice) + ".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setMessage("تم تنزيل ملف الفاتورة PDF.");
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر إنشاء ملف PDF للفاتورة."));
    }
  };
  const saveBookingInvoicePdf = async () => {
    if (!bookingInvoicePreview) return;
    try {
      await saveDocumentPdf({ purpose: "a4", fileName: bookingInvoiceFileName(bookingInvoicePreview.invoice) + ".pdf" });
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر حفظ الفاتورة PDF."));
    }
  };
  const printBookingInvoice = async () => {
    if (!bookingInvoicePreview) return;
    try {
      const desktopBridge = (window as Window & { rrrDesktop?: { printCurrentPage?: unknown } }).rrrDesktop;
      if (typeof desktopBridge?.printCurrentPage === "function") {
        await printDocument("a4", { documentId: bookingInvoicePreview.invoice.id });
      } else {
        window.print();
      }
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذرت طباعة الفاتورة."));
    }
  };
  const exportBookingInvoiceCsv = () => {
    if (!bookingInvoicePreview) return;
    const { row, invoice } = bookingInvoicePreview;
    const party = snapshot.parties.find((entry) => entry.id === invoice.partyId);
    const escapeCsv = (value: unknown) => "\"" + String(value ?? "").replace(/"/g, '""') + "\"";
    const headers = ["رقم الفاتورة","رقم الحجز","التاريخ","العميل","الهاتف","الخدمة","مقدم الخدمة","البند","الكمية","سعر الوحدة","الإجمالي","العملة"];
    const lines = invoice.cart.map((line) => {
      const item = snapshot.items.find((entry) => entry.id === line.itemId);
      return [
        invoice.code || invoice.id, row.bookingNo || "", invoice.date, party?.n || row.customer || "",
        row.phone || party?.phone || "", row.service || "", row.resource || "",
        line.description || item?.n || "خدمة", line.q, line.p, Number(line.q || 0) * Number(line.p || 0), currencyCode
      ];
    });
    const csv = "\uFEFF" + [headers, ...lines, ["الإجمالي","","","","","","","", "", "", invoice.total, currencyCode]]
      .map((line) => line.map(escapeCsv).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = bookingInvoiceFileName(invoice) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setMessage("تم تصدير بيانات الفاتورة CSV.");
  };
    const createBookingReturnInvoice = async (source: ShopSnapshot["docs"][number], row: RecordRow, reason: string, refundPercent: number) => {
    const paid = Math.max(0, bookingPaidAmount(source));
    const due = Math.max(0, Number(source.total || 0) - paid);
    const refundAmount = Math.round(paid * Math.max(0, Math.min(100, refundPercent)) / 100 * 100) / 100;
    const returnAmount = Math.round((due + refundAmount) * 100) / 100;
    if (returnAmount <= 0.009) return { refundInvoiceId: "", refundVoucherId: "", refundAmount: 0 };
    const voucherNote = "رد حجز/اشتراك · " + reason + " · " + source.id;
    const existingReturn = snapshot.docs.find((doc) => doc.name === "مرتجع مبيعات" && doc.refId === source.id && doc.status !== "cancelled" && String(doc.notes || "").startsWith(reason.replace(" · إلغاء متأخر", "")));
    const existingVoucher = snapshot.vouchers.find((voucher) => voucher.type === "رد لعميل" && !voucher.off && !voucher.cancelledAt && String(voucher.note || "").startsWith("رد حجز/اشتراك · ") && String(voucher.note || "").includes(source.id));
    const treasuryCandidates = refundAmount > 0.009 && !existingVoucher ? [
      { type: "cash", account: 0 as const },
      { type: "bank", account: 1 as const },
      { type: "wallet", account: 2 as const }
    ].map((choice) => ({ ...choice, treasury: snapshot.treasuries.find((entry) =>
      entry.active && entry.issue && entry.branchId === String(source.branchId || "") && entry.type === choice.type
    ) })).filter((choice) => choice.treasury) : [];
    if (refundAmount > 0.009 && !existingVoucher && !treasuryCandidates.length) throw new Error("لا توجد خزينة أو حساب نشط يسمح بالصرف في فرع الحجز؛ راجع صلاحيات الخزينة وإعداداتها.");
    const ratio = returnAmount / Math.max(0.01, Number(source.total || 0));
    const refundInvoiceId = existingReturn?.id || makeId();
    if (!existingReturn) {
      const returnInvoice = {
        id: refundInvoiceId, code: "RET-" + String(source.code || row.bookingNo || row.subscriptionNo || row.id),
        name: "مرتجع مبيعات", partyId: source.partyId, branchId: source.branchId,
        cart: source.cart.map((line) => ({ ...line, q: Number(line.q || 0) * ratio })),
        disc: Number(source.disc || 0) * ratio, refId: source.id, sellerId: source.sellerId,
        pay: -1, date: today(), hour: new Date().getHours(), createdAt: new Date().toISOString(),
        sourceSystem: source.sourceSystem, taxAmount: Number(source.taxAmount || 0) * ratio,
        taxIncludedAmount: Number(source.taxIncludedAmount || 0) * ratio,
        invoiceDiscountAmount: Number(source.invoiceDiscountAmount || 0) * ratio,
        settlementAmount: Number(source.settlementAmount || 0) * ratio,
        shippingFee: Number(source.shippingFee || 0) * ratio,
        notes: reason
      };
      await onCommit("invoice.create", { invoice: returnInvoice, autoCode: true });
    }
    let refundVoucherId = existingVoucher?.id || "";
    if (refundAmount > 0.009 && !existingVoucher) {
      let lastError: unknown = null;
      for (const candidate of treasuryCandidates) {
        try {
          refundVoucherId = makeId();
          const parts = [0,0,0].map((value,index) => index === candidate.account ? refundAmount : value);
          await onCommit("voucher.create", { voucher: {
            id: refundVoucherId, type: "رد لعميل", partyId: source.partyId, branchId: source.branchId,
            parts, paymentLines: [{ account: candidate.account, amount: refundAmount, treasuryId: candidate.treasury!.id, treasuryName: candidate.treasury!.name }],
            note: voucherNote, date: today()
          } });
          lastError = null;
          break;
        } catch (error) { lastError = error; refundVoucherId = ""; }
      }
      if (!refundVoucherId) throw lastError || new Error("تعذر إنشاء سند الصرف من أي خزينة متاحة.");
    }
    return { refundInvoiceId, refundVoucherId, refundAmount };
  };
  const cancelBooking = async (row: RecordRow) => {
    if (busy || String(row.status || "") === "ملغي") return;
    if (!window.confirm("سيتم إلغاء الحجز وإعادة إتاحة الموعد. يُرد المبلغ المحصل بالكامل عند الإلغاء، ولا يُرد عند عدم الحضور. هل تريد المتابعة؟")) return;
    setBusy(true); setMessage("");
    try {
      const source = snapshot.docs.find((doc) => doc.id === String(row.invoiceId || ""));
      let refundInvoiceId = "", refundVoucherId = "";
      let refundAmount = 0;
      if (source && source.status !== "cancelled") {
        const refundPercent = row.status === "لم يحضر" ? 0 : 100;
        const returned = await createBookingReturnInvoice(
          source,
          row,
          "إلغاء حجز " + String(row.bookingNo || ""),
          refundPercent
        );
        refundInvoiceId = returned.refundInvoiceId;
        refundVoucherId = returned.refundVoucherId;
        refundAmount = returned.refundAmount;
      }
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: {
        ...row, branchId: bookingBranchId(row), status: "ملغي", refundInvoiceId, refundVoucherId, refundAmount, updatedAt: new Date().toISOString()
      } });
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-09", record: {
        id: makeId(), branchId: bookingBranchId(row), bookingNo: String(row.bookingNo || ""), customer: String(row.customer || ""), date: today(),
        reason: "إلغاء الحجز وفق سياسة النشاط", refundAmount, refundMethod: "حساب الخزينة وفق السياسة",
        voucherNo: refundVoucherId || refundInvoiceId, status: refundInvoiceId ? (refundAmount > 0 ? "مسترد" : "معتمد") : "معتمد",
        invoiceId: source?.id || "", refundInvoiceId, createdAt: new Date().toISOString()
      } });
      setMessage(refundAmount > 0 ? "تم إلغاء الحجز وإنشاء فاتورة مرتجع وسند صرف فعلي ورد المبلغ حسب السياسة." : "تم إلغاء الحجز وتسوية الفاتورة حسب سياسة الإلغاء وإعادة إتاحة الموعد.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر إلغاء الحجز أو رد المبلغ.")); }
    finally { setBusy(false); }
  };
  const cancelSubscription = async (row: RecordRow) => {
    if (busy || ["ملغي","مستهلك"].includes(String(row.status || ""))) return;
    if (Number(row.remainingSessions || 0) !== Number(row.totalSessions || 0) || (Array.isArray(row.consumedBookingIds) && row.consumedBookingIds.length > 0)) {
      setMessage("لا يمكن إلغاء واسترداد اشتراك بعد استخدام جلسات؛ يجب تسوية الجلسات المستخدمة أولًا.");
      return;
    }
    if (!window.confirm("سيتم إلغاء الاشتراك وإنشاء مرتجع مرتبط بفاتورته ورد المبلغ حسب سياسة النشاط. هل تريد المتابعة؟")) return;
    setBusy(true); setMessage("");
    try {
      const source = snapshot.docs.find((doc) => doc.id === String(row.invoiceId || ""));
      let refundInvoiceId = "", refundVoucherId = "", refundAmount = 0;
      if (source && source.status !== "cancelled") {
        const returned = await createBookingReturnInvoice(source, row, "إلغاء اشتراك " + String(row.subscriptionNo || ""), 100);
        refundInvoiceId = returned.refundInvoiceId; refundVoucherId = returned.refundVoucherId; refundAmount = returned.refundAmount;
      }
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-11", record: {
        ...row, branchId: bookingBranchId(row), status: "ملغي", refundInvoiceId, refundVoucherId, refundAmount, updatedAt: new Date().toISOString()
      } });
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-09", record: {
        id: makeId(), branchId: bookingBranchId(row), bookingNo: String(row.subscriptionNo || ""), customer: String(row.customer || ""), date: today(),
        reason: "إلغاء اشتراك قبل استخدام الجلسات", refundAmount, refundMethod: "حساب الخزينة وفق السياسة",
        voucherNo: refundVoucherId || refundInvoiceId, status: refundInvoiceId ? (refundAmount > 0 ? "مسترد" : "معتمد") : "معتمد",
        invoiceId: source?.id || "", refundInvoiceId, createdAt: new Date().toISOString()
      } });
      setMessage(refundAmount > 0 ? "تم إلغاء الاشتراك وإنشاء فاتورة مرتجع وسند صرف ورد المبلغ المحصل." : "تم إلغاء الاشتراك وتسوية الفاتورة دون مبلغ نقدي مسترد.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر إلغاء الاشتراك.")); }
    finally { setBusy(false); }
  };
  const completeBooking = async (row: RecordRow) => {
    if (busy || row.sessionDeducted) return;
    setBusy(true); setMessage("");
    try {
      const subscriptionId = String(row.subscriptionId || "");
      if (subscriptionId) {
        const subscription = (allData[dataSystemKey]?.["module-11"] || []).find((entry) => entry.id === subscriptionId || entry.subscriptionNo === subscriptionId);
        if (!subscription) throw new Error("الاشتراك المرتبط بالحجز غير موجود.");
        if (bookingBranchId(subscription) !== bookingBranchId(row) || String(subscription.customer || "") !== String(row.customer || "")) throw new Error("الاشتراك لا يخص نفس العميل أو الفرع المحدد للحجز.");
        if (subscription.service && row.service && String(subscription.service) !== String(row.service)) throw new Error("خدمة الاشتراك لا تطابق خدمة الحجز المحددة.");
        const consumed = Array.isArray(subscription.consumedBookingIds) ? subscription.consumedBookingIds.map(String) : [];
        if (!consumed.includes(row.id)) {
          if (Number(subscription.remainingSessions || 0) <= 0 || !["نشط","مدفوع جزئيًا"].includes(String(subscription.status || ""))) throw new Error("الاشتراك غير نشط أو لا توجد جلسات متبقية.");
          if (subscription.startDate && String(row.date || today()) < String(subscription.startDate)) throw new Error("الاشتراك يبدأ من " + String(subscription.startDate) + " ولا يمكن استخدامه قبل هذا التاريخ.");
          if (subscription.activatedAt && row.date && row.time) {
            const appointmentAt = new Date(String(row.date) + "T" + String(row.time) + ":00").getTime();
            const activationAt = new Date(String(subscription.activatedAt)).getTime();
            if (Number.isFinite(appointmentAt) && Number.isFinite(activationAt) && appointmentAt < activationAt) throw new Error("لا يمكن خصم جلسة من اشتراك قبل وقت تفعيله.");
          }
          if (subscription.endDate && String(row.date || today()) > String(subscription.endDate)) throw new Error("انتهت صلاحية الاشتراك ولا يمكن خصم جلسة منه.");
          const remaining = Number(subscription.remainingSessions || 0) - 1;
          await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-11", record: {
            ...subscription, branchId: bookingBranchId(row), remainingSessions: remaining,
            consumedBookingIds: [...consumed, row.id], status: remaining === 0 ? "مستهلك" : subscription.status,
            updatedAt: new Date().toISOString()
          } });
        }
      }
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: {
        ...row, branchId: bookingBranchId(row), status: "منتهي", sessionDeducted: Boolean(subscriptionId), updatedAt: new Date().toISOString()
      } });
      setMessage("تم إنهاء الحجز وتسجيل الحضور وخصم جلسة واحدة من الاشتراك إن وُجد.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر إنهاء الحجز.")); }
    finally { setBusy(false); }
  };
  const markBookingNoShow = async (row: RecordRow) => {
    if (busy) return;
    setBusy(true);
    try {
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: { ...row, branchId: bookingBranchId(row), status: "لم يحضر", noShowAt: new Date().toISOString(), updatedAt: new Date().toISOString() } });
      setMessage("تم تسجيل عدم حضور العميل وإعادة إتاحة الموعد.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر تسجيل عدم الحضور.")); }
    finally { setBusy(false); }
  };
  const markBookingAttended = async (row: RecordRow) => {
    if (busy) return;
    setBusy(true);
    try {
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-06", record: { ...row, branchId: bookingBranchId(row), status: "حضر", attendedAt: new Date().toISOString(), updatedAt: new Date().toISOString() } });
      setMessage("تم تسجيل حضور العميل.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر تسجيل الحضور.")); }
    finally { setBusy(false); }
  };
  const createSubscriptionInvoice = async (row: RecordRow, manageBusy = true, extraLines: Array<{ itemId: string; quantity: number }> = []) => {
    if (row.invoiceId || (manageBusy && busy)) return;
    if (manageBusy) setBusy(true);
    try {
      const note = "اشتراك باقة حجوزات " + String(row.name || row.package || "") + " · " + String(row.subscriptionNo || row.id);
      const existing = snapshot.docs.find((doc) => doc.name === "المبيعات" && doc.status !== "cancelled" && doc.sourceSystem === activityScopeKey && String(doc.notes || "") === note);
      const saved = existing ? { invoiceId: existing.id, invoiceCode: existing.code, partyId: existing.partyId } : await issueBookingInvoice(row, true, extraLines);
      await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-11", record: {
        ...row, branchId: bookingBranchId(row), invoiceId: saved.invoiceId, invoiceCode: saved.invoiceCode,
        partyId: saved.partyId, updatedAt: new Date().toISOString()
      } });
      setMessage("تم إصدار/استعادة فاتورة بيع الاشتراك وربطها بسجل العميل.");
    } catch (error) {
      if (manageBusy) setMessage(getUserFacingError(error, "تعذر إصدار فاتورة الاشتراك."));
      else throw error;
    } finally { if (manageBusy) setBusy(false); }
  };
  const openBookingPackageSale = (row: RecordRow) => {
    setSubscriptionPackageTarget(row); setSubscriptionCustomer(""); setSubscriptionPhone("");
    setSubscriptionPartyIds([""]); setSubscriptionSaleBatchId(makeId());
    setSubscriptionDiscount("0"); setBookingExtraLines([]); setBookingExtraItemId(""); setBookingExtraQuantity("1");
    setSubscriptionStartDate(""); setSubscriptionEndDate("");
  };
  const sellBookingPackage = async () => {
    if (!subscriptionPackageTarget || busy) return;
    const packageRow = subscriptionPackageTarget;
    const customer = subscriptionCustomer.trim();
    const phone = subscriptionPhone.trim();
    const sessions = getPackageEntitlementCount(packageRow);
    const price = Number(packageRow.price || 0);
    const discount = Math.round(Number(subscriptionDiscount || 0) * 100) / 100;
    const selectedCustomerIds = subscriptionPartyIds.map((id) => id.trim()).filter(Boolean);
    const saleBatchId = subscriptionSaleBatchId || makeId();
    if (!isPackageAvailable(packageRow)) { setMessage("هذه الباقة موقوفة ولا يمكن بيعها."); return; }
    if (!Number.isFinite(price) || price <= 0 || sessions <= 0 || !Number.isFinite(discount) || discount < 0 || discount >= price) { setMessage("تأكد من سعر الباقة وعدد استخداماتها والخصم، وأن عدد الاستخدامات أكبر من صفر."); return; }
    if (isBookingSystem && (!subscriptionPartyIds.length || selectedCustomerIds.length !== subscriptionPartyIds.length)) { setMessage("اختر حسابًا مسجلًا في كل خانة قبل بيع الباقة."); return; }
    if (isBookingSystem && new Set(selectedCustomerIds).size !== selectedCustomerIds.length) { setMessage("لا يمكن اختيار الحساب نفسه أكثر من مرة في بيع الباقة."); return; }
    if (!isBookingSystem && !customer) { setMessage("أدخل اسم العميل."); return; }
    setBusy(true); setMessage("");
    try {
      const branchId = selectedBookingBranchId || String(snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "");
      const selectedParties = isBookingSystem
        ? selectedCustomerIds.map((customerId) => bookingPackageCustomerParties.find((party) => party.id === customerId && isPartyAvailableInBranch(snapshot, party as Party, branchId)))
        : [];
      if (isBookingSystem && selectedParties.some((party) => !party)) throw new Error("اختر حسابات العملاء المسجلة والنشطة في الفرع المحدد فقط.");
      const customers = isBookingSystem
        ? selectedParties.filter((party): party is NonNullable<typeof party> => Boolean(party))
        : [];
      const extraTotal = bookingExtraLines.reduce((sum, line) => {
        const item = snapshot.items.find((entry) => entry.id === line.itemId && !entry.off);
        if (!item || item.variants?.length || !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0) {
          throw new Error("أحد الأصناف الإضافية غير متاح أو يحتاج تحديد متغير الصنف.");
        }
        return sum + Number(line.quantity) * Number(item.price || 0);
      }, 0);
      const chargePerCustomer = Math.round((price - discount + extraTotal) * 100) / 100;
      const existingBatchSubscriptions = (allData[dataSystemKey]?.["module-11"] || []).filter((item) => String(item.saleBatchId || "") === saleBatchId);
      const alreadyInvoicedCustomerIds = new Set(existingBatchSubscriptions.filter((item) => {
        if (item.invoiceId) return snapshot.docs.some((doc) => doc.id === String(item.invoiceId) && doc.name === "المبيعات" && doc.status !== "cancelled");
        const note = "اشتراك باقة حجوزات " + String(item.name || item.package || "") + " · " + String(item.subscriptionNo || item.id);
        return snapshot.docs.some((doc) => doc.name === "المبيعات" && doc.status !== "cancelled" && doc.sourceSystem === activityScopeKey && String(doc.notes || "") === note);
      }).map((item) => String(item.partyId || "")));
      const insufficientCustomers = isBookingSystem
        ? customers.filter((party) => !alreadyInvoicedCustomerIds.has(party.id) && !hasSufficientPackageCredit(
            getPartyBranchBalance(snapshot, party as Party, branchId),
            party.creditLimit,
            chargePerCustomer
          ))
        : [];
      if (insufficientCustomers.length) {
        const details = insufficientCustomers.map((party) => {
          const balance = getPartyBranchBalance(snapshot, party as Party, branchId);
          const available = getPackageAvailableCredit(balance, party.creditLimit) ?? 0;
          return String(party.n || "عميل") + " (المتاح " + formatMoney(available) + "، المطلوب " + formatMoney(chargePerCustomer) + ")";
        });
        throw new Error("غير مسموح بإضافة الباقة للحسابات التالية لعدم كفاية حد الائتمان المتاح: " + details.join("، "));
      }
      let endDate = subscriptionEndDate;
      const savedAt = new Date().toISOString();
      const effectiveStartDate = subscriptionStartDate || today();
      const packageValidityDays = getPackageValidityDays(packageRow);
      if (!endDate && effectiveStartDate && packageValidityDays > 0) {
        const expiry = new Date(effectiveStartDate + "T12:00:00");
        expiry.setDate(expiry.getDate() + packageValidityDays);
        endDate = expiry.toLocaleDateString("en-CA");
      }
      if (endDate && effectiveStartDate && endDate < effectiveStartDate) throw new Error("نهاية الاشتراك يجب أن تكون بعد بداية الاشتراك.");
      const getSubscriptionStatus = (startDate: string, expiryDate: string) => {
        if (!startDate) return "مسودة";
        if (expiryDate && expiryDate < today()) return "منتهي";
        if (startDate > today()) return "قائمة انتظار";
        return "نشط";
      };
      const createdSubscriptions: RecordRow[] = [];
      const targets = isBookingSystem
        ? customers.map((party) => ({ partyId: party.id, customer: party.n, phone: party.phone || "" }))
        : [{ partyId: "", customer, phone }];
      for (let index = 0; index < targets.length; index++) {
        const target = targets[index];
        const existing = isBookingSystem
          ? (allData[dataSystemKey]?.["module-11"] || []).find((item) => String(item.saleBatchId || "") === saleBatchId && String(item.partyId || "") === target.partyId)
          : undefined;
        const subscription: RecordRow = existing ? {
          ...existing,
          status: getSubscriptionStatus(String(existing.startDate || effectiveStartDate || ""), String(existing.endDate || endDate || "")),
          startDate: String(existing.startDate || effectiveStartDate || ""),
          endDate: String(existing.endDate || endDate || ""),
          activatedAt: String(existing.activatedAt || (subscriptionStartDate ? effectiveStartDate + "T00:00:00" : savedAt)),
          updatedAt: savedAt
        } : ({
          id: makeId(),
          branchId,
          subscriptionNo: "SUB-" + String(Date.now()).slice(-8) + "-" + String(index + 1),
          name: String(packageRow.name || ""),
          customer: target.customer,
          phone: target.phone,
          package: String(packageRow.name || ""),
          service: String(packageRow.service || ""),
          partyId: target.partyId || await bookingParty(target.customer, target.phone, branchId),
          price, discount, totalSessions: sessions, remainingSessions: sessions,
          startDate: effectiveStartDate, endDate, status: getSubscriptionStatus(effectiveStartDate, endDate || ""),
          activatedAt: subscriptionStartDate ? effectiveStartDate + "T00:00:00" : savedAt,
          saleBatchId, createdAt: savedAt
        } as RecordRow);
        if (!existing || String(existing.status || "") !== String(subscription.status || "")) {
          await onCommit("business.record.save", { systemKey: dataSystemKey, moduleKey: "module-11", record: subscription });
        }
        if (!subscription.invoiceId) await createSubscriptionInvoice(subscription, false, bookingExtraLines);
        createdSubscriptions.push(subscription);
      }
      setSubscriptionPackageTarget(null); setSubscriptionCustomer(""); setSubscriptionPhone("");
      setSubscriptionPartyIds([""]); setSubscriptionSaleBatchId(""); setSubscriptionStartDate(""); setSubscriptionEndDate("");
      setMessage(isBookingSystem
        ? "تم حفظ الاشتراك وإنشاء فاتورة مستقلة لكل حساب من الحسابات المحددة (" + createdSubscriptions.length + ")."
        : "تم تفعيل الاشتراك وإنشاء فاتورة بيع مرتبطة بحساب العميل.");
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر إكمال بيع الباقة؛ لم يتم تجاوز فحص رصيد العملاء."));
    } finally { setBusy(false); }
  };
    const runWorkflowAction = async (row: RecordRow, action: WorkflowAction) => {
    if (!selected || !activeModuleDef || busy) return;
    setBusy(true); setMessage("");
    try {
      const changedAt = new Date().toISOString();
      const nextStatus = String(action.patch.status || row.status || "");
      const actionPatch: Record<string, unknown> = { ...action.patch };
      if (selected.key === "shipping" && activeModuleDef.key === "module-02") {
        if (nextStatus === "مؤجلة") {
          const reason = window.prompt("اكتب سبب تأجيل تسليم الشحنة:", String(row.delayReason || ""));
          if (!reason?.trim()) throw new Error("سبب التأجيل مطلوب.");
          actionPatch.delayReason = reason.trim();
          const nextDate = window.prompt("حدد موعد إعادة محاولة التوصيل:", String(row.nextAttemptDate || ""));
          if (!nextDate?.trim()) throw new Error("موعد إعادة المحاولة مطلوب.");
          actionPatch.nextAttemptDate = nextDate.trim();
        }
        if (nextStatus === "مرتجع") {
          const reason = window.prompt("اكتب سبب إرجاع الشحنة:", String(row.returnReason || ""));
          if (!reason?.trim()) throw new Error("سبب المرتجع مطلوب.");
          actionPatch.returnReason = reason.trim();
        }
        if (nextStatus === "تسليم جزئي") {
          const deliveredItems = Number(window.prompt("الكمية التي تم تسليمها:", String(row.deliveredItems || "")) || 0);
          const remainingItems = Number(window.prompt("الكمية المتبقية لإعادتها:", String(row.remainingItems || "")) || 0);
          const collectedAmount = Number(window.prompt("المبلغ المحصل فعليًا:", String(row.collectedAmount ?? row.collectionAmount ?? 0)) || 0);
          const proof = window.prompt("أدخل كود تأكيد التسليم أو وصف الإثبات:", String(row.deliveryProof || ""));
          if (deliveredItems <= 0 || remainingItems <= 0 || collectedAmount < 0 || collectedAmount > Number(row.collectionAmount || 0) || !proof?.trim()) throw new Error("أدخل كميات ومبلغ تحصيل صحيحين وكود إثبات للتسليم الجزئي.");
          Object.assign(actionPatch, { deliveredItems, remainingItems, collectedAmount, deliveryProof: proof.trim() });
        } else if (nextStatus === "تم التسليم") {
          const collectedInput = window.prompt("المبلغ المحصل فعليًا من المستلم:", String(row.collectedAmount ?? row.collectionAmount ?? 0));
          if (collectedInput === null) throw new Error("تم إلغاء تأكيد التسليم.");
          const collectedAmount = Number(collectedInput);
          const proof = window.prompt("أدخل كود تأكيد التسليم أو وصف الإثبات:", String(row.deliveryProof || ""));
          if (!Number.isFinite(collectedAmount) || collectedAmount < 0 || collectedAmount > Number(row.collectionAmount || 0) || !proof?.trim()) throw new Error("أدخل مبلغ التحصيل الفعلي وكود إثبات التسليم بشكل صحيح.");
          Object.assign(actionPatch, { collectedAmount, deliveryProof: proof.trim() });
        }
      }
      const history = Array.isArray(row.movementHistory) ? row.movementHistory as Array<Record<string, unknown>> : [];
      let postedSettlementVoucherNo = "";
      if (selected.key === "shipping" && activeModuleDef.key === "module-05" && ["تم التوريد","تم الصرف"].includes(nextStatus)) {
        const kind = String(row.kind || "");
        const collection = Math.max(0, Number(row.collectionTotal || 0));
        if (collection <= 0) throw new Error("لا يمكن ترحيل تسوية بدون تحصيل مسجل.");
        const branchId = String(row.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || "");
        const treasury = snapshot.treasuries.find((entry) => entry.active && (nextStatus === "تم التوريد" ? entry.receive : entry.issue) && (!branchId || entry.branchId === branchId || (entry.type === "bank" && entry.branchIds?.includes(branchId))));
        if (!treasury) throw new Error(nextStatus === "تم التوريد" ? "لا توجد خزينة نشطة تسمح بالاستلام لهذا الفرع." : "لا توجد خزينة نشطة تسمح بالصرف لهذا الفرع.");
        const accountIndex = treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0;
        const cashCode = ["1101","1102","1103"][accountIndex];
        const ensureAccount = async (code: string, name: string, parent: string) => {
          if (!snapshot.financeAccounts.some((entry) => entry.code === code && entry.active)) {
            await onCommit("finance.account.save", { account: { code, name, parent, active: true, branchId } });
          }
        };
        await ensureAccount("2105","أمانات تحصيل الشحنات للتجار","21");
        await ensureAccount("2106","عمولات مناديب الشحن المستحقة","21");
        const lines: Array<{account:string;note:string;debit:number;credit:number}> = [];
        if (kind === "تقفيل مندوب" && nextStatus === "تم التوريد") {
          const commission = Math.max(0, Number(row.commission || 0));
          const requiredDeposit = Math.max(0, collection);
          const deposited = Math.max(0, Number(row.deposited || 0));
          if (deposited > requiredDeposit + 0.01) throw new Error("المبلغ المورد أكبر من إجمالي التحصيل الفعلي.");
          const shortage = Math.max(0, requiredDeposit - deposited);
          if (deposited > 0) lines.push({account:cashCode,note:"توريد كامل تحصيلات مندوب الشحن "+String(row.courier || ""),debit:deposited,credit:0});
          if (commission > 0) {
            lines.push({account:"5101",note:"عمولة مندوب شحن "+String(row.courier || ""),debit:commission,credit:0});
            lines.push({account:"2106",note:"عمولة مستحقة للمندوب "+String(row.courier || ""),debit:0,credit:commission});
          }
          if (shortage > 0) {
            await ensureAccount("1207","عهد وعجوزات مندوبي الشحن","12");
            lines.push({account:"1207",note:"عجز مندوب شحن "+String(row.courier || ""),debit:shortage,credit:0});
          }
          lines.push({account:"2105",note:"مبالغ تحصيل مستحقة للتجار",debit:0,credit:collection});
        } else if (kind === "تسوية تاجر" && nextStatus === "تم الصرف") {
          const fees = Math.max(0, Number(row.shippingTotal || 0) + Number(row.returnFees || 0));
          const net = Math.max(0, collection - fees);
          if (Math.abs(net - Number(row.netPayable || 0)) > 0.02) throw new Error("صافي التسوية تغير؛ أعد احتساب التسوية قبل الصرف.");
          lines.push({account:"2105",note:"تسوية مستحقات التاجر "+String(row.merchant || ""),debit:collection,credit:0});
          if (net > 0) lines.push({account:cashCode,note:"صرف مستحقات التاجر "+String(row.merchant || ""),debit:0,credit:net});
          if (fees > 0) lines.push({account:"4103",note:"إيراد رسوم شحن ومرتجعات",debit:0,credit:fees});
        }
        if (lines.length >= 2) {
          postedSettlementVoucherNo = "SH-"+String(row.settlementNo || row.id).replace(/[^A-Za-z0-9_-]/g,"").slice(-24);
          await onCommit("finance.entry.save", { entry: {
            id:"shipping-journal-"+row.id,
            no:postedSettlementVoucherNo,
            date:today(),branchId,description:kind === "تقفيل مندوب" ? "توريد تحصيل مندوب شحن" : "صرف تسوية تاجر شحن",
            source:"نظام الشحن",lines,total:lines.reduce((sum,line) => sum + line.debit,0),status:"تمت",createdAt:new Date().toISOString()
          }});
        }
      }
      await onCommit("business.record.save", {
        systemKey: dataSystemKey,
        moduleKey: activeModuleDef.key,
        record: {
          ...row, ...actionPatch, updatedAt: changedAt,
          ...(postedSettlementVoucherNo ? { voucherNo: postedSettlementVoucherNo, journalId: "shipping-journal-" + row.id } : {}),
          ...(selected.key === "shipping" ? {
            ...(nextStatus === "تم التسليم" || nextStatus === "تسليم جزئي" ? { deliveredAt: changedAt } : {}),
            movementHistory: [...history, { at: changedAt, from: String(row.status || ""), to: nextStatus, action: action.label }]
          } : {})
        }
      });
      if (selected.key === "shipping" && activeModuleDef.key === "module-02" && nextStatus === "مرتجع") {
        const returnRows = allData.shipping?.["module-04"] || [];
        if (!returnRows.some((entry) => String(entry.trackingNo || "") === String(row.trackingNo || ""))) {
          await onCommit("business.record.save", { systemKey:"shipping", moduleKey:"module-04", record:{
            id:"return-"+row.id,trackingNo:String(row.trackingNo || ""),merchant:String(row.merchant || ""),
            recipient:String(row.recipient || ""),receivedAt:today(),returnFee:Number(row.returnFee || 0),
            status:"مرتجع قيد الفحص",returnReason:String(row.returnReason || "مرتجع من المندوب"),
            branchId:String(row.branchId || "")
          }});
        }
      }
      setMessage(action.success);
    } catch (error) {
      setMessage(getUserFacingError(error, "تعذر تنفيذ الإجراء."));
    } finally {
      setBusy(false);
    }
  };

  const syncClothingProductToCatalog = async (row: RecordRow) => {
    if (selected?.key !== "clothing-commerce" || activeModuleDef?.key !== "module-02" || busy) return;
    const code = String(row.code || "").trim();
    const name = String(row.name || "").trim();
    const related = rows.filter((entry) => String(entry.code || "").trim() === code);
    if (!code || !name || !related.length) { setMessage("أكمل كود الصنف واسمه قبل ربطه بالمخزون."); return; }
    if (snapshot.items.some((item) => String(item.code || "").trim() === code)) { setMessage("هذا الكود موجود بالفعل في كتالوج الأصناف الرئيسي."); return; }
    const activeBranches = snapshot.branches.filter((branch) => !branch.off);
    const defaultBranchId = String(row.branchId || activeBranches.find((branch) => branch.primary)?.id || activeBranches[0]?.id || "");
    if (!defaultBranchId || !activeBranches.some((branch) => branch.id === defaultBranchId)) { setMessage("لا يوجد فرع نشط لإسناد رصيد الصنف إليه."); return; }
    const emptyStock = () => Object.fromEntries(activeBranches.map((branch) => [branch.id, 0])) as Record<string, number>;
    const addQuantity = (stock: Record<string, number>, entry: RecordRow) => {
      const branchId = String(entry.branchId || defaultBranchId);
      const quantity = Number(entry.quantity || 0);
      if (!Object.prototype.hasOwnProperty.call(stock, branchId) || !Number.isFinite(quantity) || quantity < 0) throw new Error("راجع الفرع والكمية في سجلات الصنف قبل الربط.");
      stock[branchId] += quantity;
    };
    const hasVariants = related.some((entry) => String(entry.size || "").trim() || String(entry.color || "").trim());
    const priceOf = (entry: RecordRow) => Number(entry.price || 0);
    const costOf = (entry: RecordRow) => Number(entry.cost || 0);
    if (related.some((entry) => !Number.isFinite(priceOf(entry)) || priceOf(entry) < 0 || !Number.isFinite(costOf(entry)) || costOf(entry) < 0)) { setMessage("راجع سعر البيع والتكلفة؛ يجب أن تكون أرقامًا غير سالبة."); return; }
    if (related.some((entry) => String(entry.name || "").trim() !== name)) { setMessage("نفس كود الصنف مرتبط بأسماء مختلفة؛ راجع السجلات قبل الربط."); return; }
    setBusy(true); setMessage("");
    try {
      const stock = emptyStock();
      let variants: Array<Record<string, unknown>> = [];
      let barcode = "";
      if (hasVariants) {
        const groups = new Map<string, { size: string; color: string; barcode: string; price: number; cost: number; stock: Record<string, number> }>();
        for (const entry of related) {
          const entryBarcode = String(entry.barcode || "").trim();
          if (!/^\d+$/.test(entryBarcode)) throw new Error("كل مقاس/لون يحتاج باركودًا رقميًا قبل ربطه بالمخزون.");
          const size = String(entry.size || "مقاس موحد").trim();
          const color = String(entry.color || "لون موحد").trim();
          const key = JSON.stringify([size, color]);
          let group = groups.get(key);
          if (!group) { group = { size, color, barcode: entryBarcode, price: priceOf(entry), cost: costOf(entry), stock: emptyStock() }; groups.set(key, group); }
          if (group.barcode !== entryBarcode || group.price !== priceOf(entry) || group.cost !== costOf(entry)) throw new Error("توجد بيانات مختلفة لنفس المقاس واللون؛ راجع الباركود والسعر والتكلفة.");
          addQuantity(group.stock, entry);
        }
        const usedBarcodes = new Set<string>();
        variants = Array.from(groups.values()).map((group, index) => {
          if (usedBarcodes.has(group.barcode)) throw new Error("لا يمكن تكرار الباركود بين متغيرات الصنف.");
          usedBarcodes.add(group.barcode);
          for (const branch of activeBranches) stock[branch.id] += group.stock[branch.id] || 0;
          return { id: makeId(), code: code + "-" + String(index + 1).padStart(2, "0"), bar: group.barcode, size: group.size, color: group.color, cost: group.cost, price: group.price, min: 0, stock: group.stock };
        });
      } else {
        barcode = String(row.barcode || "").trim();
        if (!/^\d+$/.test(barcode)) throw new Error("أدخل باركودًا رقميًا للصنف قبل ربطه بالمخزون والفواتير.");
        if (related.some((entry) => String(entry.barcode || "").trim() !== barcode)) throw new Error("توجد باركودات مختلفة لنفس كود الصنف؛ راجع السجلات أولًا.");
        for (const entry of related) {
          if (priceOf(entry) !== priceOf(row) || costOf(entry) !== costOf(row)) throw new Error("توجد أسعار مختلفة لنفس كود الصنف؛ افصل الأكواد أو راجع الأسعار أولًا.");
          addQuantity(stock, entry);
        }
      }
      const item = { id: makeId(), code, n: name, bar: hasVariants ? "" : barcode, cat: String(row.category || ""), unit: "قطعة", cost: costOf(row), price: priceOf(row), min: 0, stock, variants };
      await onCommit("item.save", { item });
      setMessage("تم ربط الصنف بكتالوج المخزون الرئيسي. أصبح متاحًا الآن في شاشة المبيعات والفواتير.");
    } catch (error) { setMessage(getUserFacingError(error, "تعذر ربط الصنف بكتالوج المخزون.")); }
    finally { setBusy(false); }
  };
  const openNextWorkflowStep = (row: RecordRow) => {
    if (!selected || !activeModuleDef) return;
    const next = getSpecializedWorkflowNextStep(selected.key, activeModuleDef.key, row);
    if (!next) return;
    setActiveModule(next.moduleKey);
    setEditing(null);
    setOrderLines([]);
    setDraftItemCode(selected.key === "restaurant" ? String(row.itemCode || "") : "");
    setDraftItemQuantity("1");
    setForm({ branchId: String(row.branchId || snapshot.branches.find((branch) => !branch.off)?.id || ""), ...next.values });
    setRecordFormOpen(true);
    setCertificateToPrint(null);
    setOrderToPrint(null);
    setKitchenToPrint(null);
    setMessage("تم تجهيز الخطوة التالية ببيانات السجل السابق. راجع البيانات ثم احفظ.");
  };
  const remove = async (row: RecordRow) => {
    if (!selected || !activeModuleDef || !window.confirm("هل تريد حذف هذا السجل؟")) return;
    setBusy(true); setMessage("");
    try { await onCommit("business.record.delete", { systemKey: dataSystemKey, moduleKey: activeModuleDef.key, recordId: row.id }); setMessage("تم حذف السجل."); if (editing?.id === row.id) { setEditing(null); setForm({}); } }
    catch (error) { setMessage(getUserFacingError(error, "تعذر حذف السجل.")); }
    finally { setBusy(false); }
  };

  if (selected && allowedSystemKeys && !allowedSystemKeys.includes(selected.key) && selected.key !== "commerce-operations" && !isBookingSystem) return <div className="erp-workspace"><section className="erp-panel"><h2>هذا النظام غير متاح لمجالك الحالي</h2><p className="erp-muted">غيّر مجال النشاط أو راجع مدير النظام لتحديث الصفحات المسموح بها.</p><button type="button" className="erp-action secondary" onClick={() => onNavigate("الرئيسية")}>العودة للرئيسية</button></section></div>;
  if (!selected) return <div className="erp-workspace"><section className="erp-panel"><h2>النظام المطلوب غير متاح</h2><p className="erp-muted">اختر أحد الأنظمة المتاحة من القائمة الجانبية.</p><button type="button" className="erp-action secondary" onClick={() => onNavigate("الرئيسية")}>العودة للرئيسية</button></section></div>;

  return <div className="erp-workspace">
    <section className="erp-panel"><div className="erp-page-title"><div><span>{selected.english}</span><h1>{isBookingSystem && bookingNavigationModules[page] && activeModuleDef ? bookingModuleLabel(activeModuleDef.key, activeModuleDef.label) : bookingPageTitle}</h1></div></div><p className="erp-muted">{bookingPageDescription}</p>{selected.note && <p className="erp-message">{selected.note}</p>}</section>
    {!isBookingSystem && <section className="erp-panel"><h2>أقسام النظام</h2><div className="erp-tabs">{(isRealEstateViewing ? shippingAllowedModules.filter((item) => ["module-01","module-02","module-03","module-04","module-05","module-06"].includes(item.key)) : shippingAllowedModules).map((item) => <button type="button" key={item.key} className={"erp-tab " + (activeModule === item.key ? "active" : "")} onClick={() => { setActiveModule(item.key); setEditing(null); setForm({}); setOrderLines([]); setDraftItemCode(""); setCertificateToPrint(null); setOrderToPrint(null); setKitchenToPrint(null); setQuery(""); setMessage(""); }}>{item.label} <small>({(allData[dataSystemKey]?.[item.key] || []).length})</small></button>)}</div></section>}
    {isBookingSystem && activeModuleDef?.key === "module-01" && <section className="erp-panel">
      <div className="erp-page-title"><div><h2>{bookingProfile.title}</h2><p className="erp-muted">{bookingProfile.description} ابدأ بتسجيل بيانات الأطراف والخدمات، ثم أنشئ الموعد من هنا. تسجيل موعد مستقل وربطه بالعميل والخدمة ومقدم الخدمة.</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        {isTeacherBookingDomain && <button type="button" className="erp-action secondary" onClick={() => {
          setActiveModule("module-05");
          setEditing(null);
          setOrderLines([]);
          setForm({
            branchId: snapshot.branches.find((branch) => !branch.off)?.id || "",
            serviceCode: "", name: "", category: "", duration: "60", price: "", capacity: "1",
            depositRequired: "لا", depositPercent: "0", resourceKind: "", status: "متاحة"
          });
          setRecordFormOpen(true);
          setMessage("");
        }}>إضافة حصة</button>}
        <button type="button" className="erp-action primary" onClick={() => {
          setActiveModule("module-06");
          setEditing(null);
          setOrderLines([]);
          setForm({
            branchId: snapshot.branches.find((branch) => !branch.off)?.id || "",
            bookingNo: "BK-" + String(Date.now()).slice(-8),
            date: today(), time: "", duration: "30", price: "0", discount: "0",
            paid: "0", depositRequired: "0", repeatPattern: "مرة واحدة", repeatCount: "1", status: "مبدئي"
          });
          setRecordFormOpen(true);
          setMessage("");
        }}>حجز جديد</button>
        </div>
      </div>
    </section>}
    {activeModuleDef?.key === "module-01" && <section className="erp-panel">
      <h2>ملخص النشاط</h2>
      {selectedSystemKey === "shipping" && (() => {
        const shipments = allData.shipping?.["module-02"] || [];
        const todayKey = today();
        const delivered = shipments.filter(row => row.status === "تم التسليم");
        const withCouriers = shipments.filter(row => ["مع المندوب","تم التوزيع"].includes(String(row.status || "")));
        const returned = shipments.filter(row => row.status === "مرتجع");
        const courierSettlements = allData.shipping?.["module-05"] || [];
        const collectedTotal = shipments.filter(row => ["تم التسليم","تسليم جزئي"].includes(String(row.status || ""))).reduce((sum,row) => sum + Number(row.collectedAmount ?? row.collectionAmount ?? 0),0);
        const depositedTotal = courierSettlements.filter(row => row.kind === "تقفيل مندوب" && row.status === "تم التوريد").reduce((sum,row) => sum + Number(row.deposited || 0),0);
        const unremitted = Math.max(0, collectedTotal - depositedTotal);
        const delayed = shipments.filter(row => row.status === "مؤجلة");
        const partial = shipments.filter(row => row.status === "تسليم جزئي");
        const late = shipments.filter(row => row.status !== "تم التسليم" && row.status !== "مرتجع" && row.status !== "ملغاة" && String(row.createdAt || "") < todayKey);
        const pendingMerchants = courierSettlements.filter(row => row.kind === "تسوية تاجر" && row.status !== "تم الصرف");
        const deliveredForProfit = shipments.filter(row => ["تم التسليم","تسليم جزئي"].includes(String(row.status || "")));
        const returnedForProfit = shipments.filter(row => String(row.status || "") === "مرتجع" || (String(row.status || "") === "تسليم جزئي" && Number(row.remainingItems || 0) > 0));
        const shippingRevenue = [...deliveredForProfit.filter(row => row.status !== "تسليم جزئي"), ...returnedForProfit].reduce((sum,row) => sum + Number(row.shippingFee || 0) + (row.status === "مرتجع" || row.status === "تسليم جزئي" ? Number(row.returnFee || 0) : 0),0);
        const courierProfiles = allData.shipping?.["module-08"] || [];
        const courierCommission = deliveredForProfit.reduce((sum,row) => {
          const courier = courierProfiles.find(profile => String(profile.name || "") === String(row.courier || ""));
          const rate = Math.max(0, Number(courier?.commissionRate || 0));
          return sum + (String(courier?.commissionType || "") === "نسبة من رسوم الشحن" ? Number(row.shippingFee || 0) * rate / 100 : rate);
        },0);
        const grossShippingProfit = shippingRevenue - courierCommission;
        const pendingMerchantPayable = pendingMerchants.reduce((sum,row) => sum + Number(row.netPayable || 0),0);
        const openComplaints = (allData.shipping?.["module-11"] || []).filter(row => String(row.status || "") !== "مغلقة");
        return <><h3>مؤشرات التشغيل اليومية</h3><div className="erp-summary-grid">
          <article className="erp-summary"><small>شحنات النهارده</small><strong>{shipments.filter(row => String(row.createdAt || "") === todayKey).length}</strong></article>
          <article className="erp-summary"><small>مع المناديب</small><strong>{withCouriers.length}</strong></article>
          <article className="erp-summary"><small>تم التسليم</small><strong>{delivered.length}</strong></article>
          <article className="erp-summary"><small>تسليم جزئي</small><strong>{partial.length}</strong></article>
          <article className="erp-summary"><small>مؤجلة</small><strong>{delayed.length}</strong></article>
          <article className="erp-summary"><small>مرتجع</small><strong>{returned.length}</strong></article>
          <article className="erp-summary"><small>تحصيل لم يورد</small><strong>{unremitted.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>مستحقات التجار غير المصروفة</small><strong>{pendingMerchantPayable.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>هامش الشحن قبل المصروفات العامة</small><strong>{grossShippingProfit.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>شكاوى مفتوحة</small><strong>{openComplaints.length}</strong></article>
        </div><h3>التنبيهات</h3><div className="erp-summary-grid">
          <article className="erp-summary"><small>شحنات متأخرة</small><strong>{late.length}</strong></article>
          <article className="erp-summary"><small>تجار بانتظار التسوية</small><strong>{pendingMerchants.length}</strong></article>
        </div></>;
      })()}
      {isBookingSystem && <section className="erp-panel">
        <h3>{isRealEstateViewing ? "مؤشرات معاينات العملاء" : "مؤشرات الحجوزات والتحصيل"}</h3>
        <div className="erp-summary-grid">
          <article className="erp-summary"><small>إجمالي الحجوزات</small><strong>{bookingRows.length.toLocaleString("ar-EG")}</strong></article>
          <article className="erp-summary"><small>حجوزات مؤكدة / مبدئية</small><strong>{bookingRows.filter((row) => ["مبدئي","مؤكد"].includes(String(row.status || ""))).length.toLocaleString("ar-EG")}</strong></article>
          <article className="erp-summary"><small>حجوزات مكتملة</small><strong>{bookingRows.filter((row) => row.status === "منتهي").length.toLocaleString("ar-EG")}</strong></article>
          <article className="erp-summary"><small>ملغاة / لم يحضر</small><strong>{bookingRows.filter((row) => ["ملغي","لم يحضر"].includes(String(row.status || ""))).length.toLocaleString("ar-EG")}</strong></article>
          {!isRealEstateViewing && <>
          <article className="erp-summary"><small>قيمة فواتير الحجوزات</small><strong>{bookingRevenue.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>المحصل فعليًا</small><strong>{bookingCollected.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>المتبقي على العملاء</small><strong>{bookingOutstanding.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>العمولات المستحقة لمقدمي الخدمة</small><strong>{bookingCommissionTotal.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>إيراد الاشتراكات</small><strong>{subscriptionRevenue.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>تحصيل الاشتراكات</small><strong>{subscriptionReportCollected.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>المتبقي من الاشتراكات</small><strong>{subscriptionReportOutstanding.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>عمولات الحجوزات</small><strong>{bookingCommissionTotal.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>المتبقي من الاشتراكات</small><strong>{subscriptionOutstanding.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          </>}
        </div>
        <h3>أقرب الحجوزات القادمة</h3>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>رقم الحجز</th><th>التاريخ</th><th>الوقت</th><th>العميل</th><th>الخدمة</th><th>{bookingProfile.resourceLabel}</th><th>الحالة</th></tr></thead><tbody>
          {bookingRows.filter((row) => String(row.date || "") >= today() && !["ملغي","لم يحضر","منتهي"].includes(String(row.status || ""))).sort((a,b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.time || "").localeCompare(String(b.time || ""))).slice(0,8).map((row) => <tr key={row.id}><td>{String(row.bookingNo || "—")}</td><td>{String(row.date || "—")}</td><td>{String(row.time || "—")}</td><td>{String(row.customer || "—")}</td><td>{String(row.service || "—")}</td><td>{String(row.resource || "—")}</td><td>{String(row.status || "—")}</td></tr>)}
          {!bookingRows.some((row) => String(row.date || "") >= today() && !["ملغي","لم يحضر","منتهي"].includes(String(row.status || ""))) && <tr><td colSpan={7} className="erp-empty">لا توجد حجوزات قادمة.</td></tr>}
        </tbody></table></div>
      </section>}
      {!isBookingSystem && <>
      <div className="erp-summary-grid">
        <article className="erp-summary"><small>فواتير المبيعات</small><strong>{domainSales.length.toLocaleString("ar-EG")}</strong><span className="erp-muted">صافي المبيعات · {salesRevenue.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</span></article>
        <article className="erp-summary"><small>مبيعات الشهر الحالي</small><strong>{domainMonthRevenue.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong><span className="erp-muted">بعد خصم مرتجعات الشهر</span></article>
        <article className="erp-summary"><small>متوسط فاتورة البيع</small><strong>{domainAverageSale.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong><span className="erp-muted">متوسط قيمة الفاتورة</span></article>
        <article className="erp-summary"><small>المبالغ المحصلة من المبيعات</small><strong>{domainSalesPaid.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong><span className="erp-muted">التحصيل المسجل على الفواتير</span></article>
        <article className="erp-summary"><small>ضريبة المبيعات المسجلة</small><strong>{domainSalesTax.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        <article className="erp-summary"><small>مرتجعات المبيعات</small><strong>{domainReturns.length.toLocaleString("ar-EG")}</strong><span className="erp-muted">قيمة المرتجعات · {domainReturns.reduce((sum, doc) => sum + Number(doc.total || 0), 0).toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</span></article>
        <article className="erp-summary"><small>فواتير المشتريات</small><strong>{domainPurchases.length.toLocaleString("ar-EG")}</strong><span className="erp-muted">صافي المشتريات · {domainPurchaseNet.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</span></article>
        <article className="erp-summary"><small>مرتجعات المشتريات</small><strong>{domainPurchaseReturns.length.toLocaleString("ar-EG")}</strong></article>
        <article className="erp-summary"><small>مستحقات العملاء الآجلة</small><strong>{domainSalesOutstanding.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong><span className="erp-muted">المتبقي من فواتير البيع</span></article>
        <article className="erp-summary"><small>مستحقات الموردين الآجلة</small><strong>{domainPurchaseOutstanding.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong><span className="erp-muted">المتبقي من فواتير الشراء</span></article>
        <article className="erp-summary"><small>طلبات الشحن المفتوحة</small><strong>{domainOpenDeliveries.length.toLocaleString("ar-EG")}</strong><span className="erp-muted">قيمة الطلبات · {domainDeliveryTotal.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</span></article>
        <article className="erp-summary"><small>طلبات الموافقة المعلقة</small><strong>{pendingApprovalsCount.toLocaleString("ar-EG")}</strong><span className="erp-muted">على مستوى النظام بالكامل</span></article>
        <article className="erp-summary"><small>أصناف وصلت حد إعادة الطلب</small><strong>{snapshot.lowStockCount.toLocaleString("ar-EG")}</strong><span className="erp-muted">مؤشر المخزون العام</span></article>
      </div>
      <h3>سجلات أقسام النشاط</h3>
      <div className="erp-summary-grid">{dashboardStats.map((stat) => <article className="erp-summary" key={stat.label}><small>{stat.label}</small><strong>{stat.count}</strong><span className="erp-muted">إجمالي السجلات · {stat.total.toLocaleString("en-US")}</span></article>)}</div>
      <h3>الأصناف الأكثر مبيعاً</h3>
      <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الصنف</th><th>صافي الكمية المباعة</th></tr></thead><tbody>{topSellingItems.map((item) => <tr key={item.itemId}><td>{item.name}</td><td>{item.quantity.toLocaleString("en-US",{maximumFractionDigits:3})}</td></tr>)}{!topSellingItems.length && <tr><td colSpan={2} className="erp-empty">لا توجد مبيعات أصناف مسجلة لهذا المجال.</td></tr>}</tbody></table></div>
      <h3>آخر حركة فواتير</h3>
      <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>رقم المستند</th><th>النوع</th><th>العميل / المورد</th><th>التاريخ</th><th>القيمة</th><th>حالة السداد</th></tr></thead><tbody>{recentDomainDocuments.map((doc) => <tr key={doc.id}><td>{doc.code || doc.id.slice(0,8)}</td><td>{doc.name}</td><td>{snapshot.parties.find((party) => party.id === doc.partyId)?.n || "غير محدد"}</td><td>{doc.date || "—"}</td><td>{Number(doc.total || 0).toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</td><td>{doc.pay === -1 ? "آجل" : Math.max(0, Number(doc.total || 0) - documentPaidAmount(doc)) > 0 ? "مدفوع جزئياً" : "مدفوع"}</td></tr>)}{!recentDomainDocuments.length && <tr><td colSpan={6} className="erp-empty">لا توجد فواتير مسجلة لهذا المجال.</td></tr>}</tbody></table></div>
      <h3>الملخص المالي المرتبط بالخزينة</h3>
      <div className="erp-summary-grid">
        <article className="erp-summary"><small>الإيرادات المحصلة</small><strong>{financeSummary.income.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        <article className="erp-summary"><small>المصروفات المسجلة</small><strong>{financeSummary.expense.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        <article className="erp-summary"><small>{domainProfitLabel}</small><strong>{domainProfit.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        <article className="erp-summary"><small>القيود المرحلة</small><strong>{financeSummary.journals}</strong></article>
      </div>
      <p className="erp-muted">تُسجل الحركات المالية في الخزينة والمصروفات والإيرادات والقيود المحاسبية، وتُعرض النتائج وفق سجلات المجال الحالي.</p>
      <section className="erp-panel">
        <header className="erp-panel-heading"><h3>وجه الإدارة</h3><small>الأقسام المشتركة متاحة لكل مجال، مع إظهار وظائف المخزون والمشتريات للأنشطة التي تتعامل مع الأصناف.</small></header>
        <div className="erp-summary-grid">{managementLinks.map((link) => <article className="erp-summary" key={link.page + link.label}>
          <b>{link.label}</b><small>{link.description}</small>
          <button type="button" className="erp-action secondary" onClick={() => onNavigate(link.page)}>فتح القسم</button>
        </article>)}</div>
      </section>
      <section className="erp-panel">
        <header className="erp-panel-heading"><h3>رأس المال والأرباح</h3><small>حركات رأس المال معزولة حسب المجال، بينما يظل أثر النقدية والقيود متصلًا بالحسابات المشتركة.</small></header>
        <div className="erp-summary-grid">
          <article className="erp-summary"><small>رأس المال المضاف</small><strong>{domainCapitalMovements.filter((movement) => movement.kind === "إضافة").reduce((sum, movement) => sum + movement.amount, 0).toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>المسحوبات</small><strong>{domainCapitalMovements.filter((movement) => movement.kind === "سحب").reduce((sum, movement) => sum + movement.amount, 0).toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        </div>
        <div className="erp-form-grid">
          <label className="erp-field"><span>نوع حركة رأس المال</span><select value={capitalKind} onChange={(event) => setCapitalKind(event.target.value as "إضافة" | "سحب")}><option>إضافة</option><option>سحب</option></select></label>
          <label className="erp-field"><span>المبلغ</span><input type="number" min="0.01" step="0.01" value={capitalAmount} onChange={(event) => setCapitalAmount(event.target.value)} /></label>
          <label className="erp-field"><span>الحساب</span><select value={capitalAccount} onChange={(event) => setCapitalAccount(event.target.value)}><option value="0">الخزينة</option><option value="1">البنك</option><option value="2">المحفظة</option></select></label>
          <label className="erp-field"><span>البيان</span><input value={capitalNote} onChange={(event) => setCapitalNote(event.target.value)} /></label>
        </div>
        <div className="erp-form-actions"><button type="button" className="erp-action primary" disabled={busy} onClick={() => void saveCapitalMovement()}>تسجيل حركة رأس المال</button></div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>الحساب</th><th>البيان</th></tr></thead><tbody>{domainCapitalMovements.map((movement) => <tr key={movement.id}><td>{movement.date}</td><td>{movement.kind}</td><td>{movement.amount.toLocaleString("en-US",{maximumFractionDigits:2})} {currencyLabel}</td><td>{["الخزينة","البنك","المحفظة"][movement.account]}</td><td>{movement.note || "—"}</td></tr>)}{!domainCapitalMovements.length && <tr><td colSpan={5} className="erp-empty">لا توجد حركات رأس مال مسجلة لهذا المجال.</td></tr>}</tbody></table></div>
      </section>
      <section className="erp-panel">
        <header className="erp-panel-heading"><h3>حد الخصم المسموح للكاشير</h3><small>يُطبق على المبيعات في جميع نقاط البيع، وأي تجاوز يتطلب اعتماد مدير.</small></header>
        <div className="erp-form-grid">
          <label className="erp-field"><span>الحد الأقصى للخصم (%)</span><input type="number" min="0" max="100" step="0.5" value={cashierDiscountLimit} onChange={(event) => setCashierDiscountLimit(event.target.value)} /></label>
        </div>
        <div className="erp-form-actions"><button type="button" className="erp-action primary" disabled={busy} onClick={() => void saveCashierDiscountLimit()}>حفظ حد الخصم</button></div>
      </section>
      <section className="erp-panel">
        <header className="erp-panel-heading"><h3>العروض وطلبات الشحن</h3><small>العروض محفوظة لكل مجال بشكل مستقل، وإدارة الشحن متاحة للأنشطة السلعية.</small></header>
        <div className="erp-toolbar">
          {shippingManagementKeys.has(selected.key) && <button type="button" className={"erp-action " + (effectiveAdminCommerceTab === "shipping" ? "primary" : "secondary")} onClick={() => setAdminCommerceTab("shipping")}>إدارة أوردرات الشحن</button>}
          <button type="button" className={"erp-action " + (effectiveAdminCommerceTab === "offers" ? "primary" : "secondary")} onClick={() => setAdminCommerceTab("offers")}>إدارة العروض</button>
        </div>
        <CommerceOperationsScreen key={selected.key + ":" + effectiveAdminCommerceTab} snapshot={snapshot} onCommit={onCommit} onNavigate={onNavigate} viewMode="management" initialTab={effectiveAdminCommerceTab} sourceSystem={activityScopeKey} businessLabel={selected.name} enableShipping={shippingManagementKeys.has(selected.key)} />
      </section>
      </>}

    </section>}
    {activeModuleDef && isReportModule && liveReport && <section className="erp-panel">
      <div className="erp-page-title">
        <div><span>{selected.english}</span><h2>{isBookingSystem ? bookingModuleLabel(activeModuleDef.key, activeModuleDef.label) : activeModuleDef.label}</h2></div>
        <button type="button" className="erp-action secondary no-print" onClick={() => { const runPrint = async () => { document.body.classList.add("booking-report-printing"); try { const bridge = (window as Window & { rrrDesktop?: { printCurrentPage?: unknown } }).rrrDesktop; if (typeof bridge?.printCurrentPage === "function") await printDocument("a4"); else window.print(); } finally { window.setTimeout(() => document.body.classList.remove("booking-report-printing"), 500); } }; void runPrint(); }}>طباعة التقرير</button>
      </div>
      <p className="erp-muted">تقرير مباشر من سجلات {selected.name} المحفوظة. لا تُنشأ سجلات تقارير وهمية؛ يتم احتساب النتائج من بيانات الأقسام الفعلية.</p>
      {selected.key === "shipping" && (() => {
        const shipments = allData.shipping?.["module-02"] || [];
        const settlements = allData.shipping?.["module-05"] || [];
        const delivered = shipments.filter((entry) => ["تم التسليم","تسليم جزئي"].includes(String(entry.status || "")));
        const returned = shipments.filter((entry) => entry.status === "مرتجع");
        const totalCollected = delivered.reduce((sum,entry) => sum + Number(entry.collectionAmount || 0),0);
        const shippingRevenue = delivered.reduce((sum,entry) => sum + Number(entry.shippingFee || 0),0) + returned.reduce((sum,entry) => sum + Number(entry.returnFee || 0),0);
        const unremitted = shipments.reduce((sum,entry) => sum + Math.max(0,Number(entry.collectionAmount || 0)-Number(entry.deposited || 0)-Number(entry.commissionDeducted || 0)),0);
        const merchants = (allData.shipping?.["module-06"] || []).map((merchant) => {
          const own = shipments.filter((entry) => String(entry.merchant || "") === String(merchant.name || ""));
          const collected = own.filter((entry) => ["تم التسليم","تسليم جزئي"].includes(String(entry.status || ""))).reduce((sum,entry) => sum + Number(entry.collectionAmount || 0),0);
          const fees = own.filter((entry) => ["تم التسليم","تسليم جزئي"].includes(String(entry.status || ""))).reduce((sum,entry) => sum + Number(entry.shippingFee || 0),0);
          const returns = own.filter((entry) => entry.status === "مرتجع").reduce((sum,entry) => sum + Number(entry.returnFee || 0),0);
          const paid = settlements.filter((entry) => entry.kind === "تسوية تاجر" && entry.status === "تم الصرف" && String(entry.merchant || "") === String(merchant.name || "")).reduce((sum,entry) => sum + Number(entry.netPayable || 0),0);
          return {id:merchant.id,name:String(merchant.name || "—"),count:own.length,collected,fees,returns,balance:collected-fees-returns-paid};
        });
        const couriers = [...new Set(shipments.map((entry) => String(entry.courier || "")).filter(Boolean))].map((name) => {
          const own = shipments.filter((entry) => String(entry.courier || "") === name);
          return {name,count:own.length,delivered:own.filter((entry) => ["تم التسليم","تسليم جزئي"].includes(String(entry.status || ""))).length,remaining:own.reduce((sum,entry) => sum + Math.max(0,Number(entry.collectionAmount || 0)-Number(entry.deposited || 0)-Number(entry.commissionDeducted || 0)),0)};
        });
        return <section className="erp-panel">
          <h3>التقرير التشغيلي والمالي للشحن</h3>
          <div className="erp-summary-grid">
            <article className="erp-summary"><small>إجمالي الشحنات</small><strong>{shipments.length}</strong></article>
            <article className="erp-summary"><small>تم التسليم</small><strong>{delivered.length}</strong></article>
            <article className="erp-summary"><small>المرتجعات</small><strong>{returned.length}</strong></article>
            <article className="erp-summary"><small>إجمالي التحصيل</small><strong>{totalCollected.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
            <article className="erp-summary"><small>رسوم الشحن والمرتجع</small><strong>{shippingRevenue.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
            <article className="erp-summary"><small>تحصيل لم يورد</small><strong>{unremitted.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
          </div>
          <h4>أرصدة التجار</h4><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>التاجر</th><th>الشحنات</th><th>التحصيل</th><th>رسوم الشحن</th><th>رسوم المرتجع</th><th>الصافي المستحق</th></tr></thead><tbody>
            {merchants.map((merchant) => <tr key={merchant.id}><td>{merchant.name}</td><td>{merchant.count}</td><td>{merchant.collected.toLocaleString("ar-EG")}</td><td>{merchant.fees.toLocaleString("ar-EG")}</td><td>{merchant.returns.toLocaleString("ar-EG")}</td><td>{merchant.balance.toLocaleString("ar-EG")} {currencyLabel}</td></tr>)}
            {!merchants.length && <tr><td colSpan={6} className="erp-empty">لا يوجد تجار مسجلون.</td></tr>}
          </tbody></table></div>
          <h4>أداء المناديب</h4><div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>المندوب</th><th>الشحنات</th><th>تم التسليم</th><th>تحصيل غير مورد</th></tr></thead><tbody>
            {couriers.map((courier) => <tr key={courier.name}><td>{courier.name}</td><td>{courier.count}</td><td>{courier.delivered}</td><td>{courier.remaining.toLocaleString("ar-EG")} {currencyLabel}</td></tr>)}
            {!couriers.length && <tr><td colSpan={4} className="erp-empty">لا توجد شحنات موزعة على مناديب.</td></tr>}
          </tbody></table></div>
        </section>;
      })()}

      {isBookingSystem && <section className="erp-panel booking-report-print-area">
        <h3>التقرير التشغيلي والمالي للحجوزات</h3>
        <div className="erp-form-grid no-print"><label className="erp-field"><span>من تاريخ</span><input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label><label className="erp-field"><span>إلى تاريخ</span><input type="date" min={reportFrom || undefined} value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label><div className="erp-form-actions"><button type="button" className="erp-action secondary" onClick={() => { setReportFrom(""); setReportTo(""); }}>كل الفترات</button></div></div>
        <div className="erp-summary-grid">
          <article className="erp-summary"><small>عدد الحجوزات خلال الفترة</small><strong>{bookingReportRows.length}</strong></article>
          <article className="erp-summary"><small>عدد العملاء</small><strong>{(allData[dataSystemKey]?.["module-03"] || []).length}</strong></article>
          <article className="erp-summary"><small>عدد الموارد</small><strong>{(allData[dataSystemKey]?.["module-04"] || []).filter((row) => row.status !== "موقوف").length}</strong></article>
          <article className="erp-summary"><small>عدد الخدمات</small><strong>{bookingServiceRows.filter((row) => row.status === "متاحة").length}</strong></article>
          <article className="erp-summary"><small>صافي قيمة الفواتير</small><strong>{bookingReportRevenue.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>صافي التحصيل</small><strong>{bookingReportCollected.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>المتبقي</small><strong>{bookingReportOutstanding.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>نسبة إشغال الموارد</small><strong>{bookingOccupancyRate.toLocaleString("ar-EG",{maximumFractionDigits:1})}%</strong></article>
          <article className="erp-summary"><small>عمولات الفترة</small><strong>{bookingReportCommission.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>الاشتراكات النشطة في الفترة</small><strong>{subscriptionReportRows.filter((row) => row.status === "نشط").length}</strong></article>
          <article className="erp-summary"><small>قيمة الاشتراكات</small><strong>{subscriptionReportRevenue.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          <article className="erp-summary"><small>تحصيل الاشتراكات</small><strong>{subscriptionCollected.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        </div>
        <h3>أداء الموارد ومقدمي الخدمة</h3>
        <p className="erp-muted">العمولات محسوبة من قواعد العمولات الحالية في RRR عند ربط المورد ببائع مسجل؛ لا يتم إنشاء قاعدة عمولة جديدة تلقائيًا.</p>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>{bookingProfile.resourceLabel}</th><th>عدد الحجوزات</th><th>ساعات محجوزة</th><th>ساعات متاحة</th><th>نسبة الإشغال</th><th>العمولة</th></tr></thead><tbody>
          {bookingOccupancy.map((resource) => <tr key={resource.resourceName}><td>{resource.resourceName}</td><td>{resource.bookingCount}</td><td>{(resource.bookedMinutes/60).toLocaleString("ar-EG",{maximumFractionDigits:1})}</td><td>{(resource.availableMinutes/60).toLocaleString("ar-EG",{maximumFractionDigits:1})}</td><td>{resource.occupancyPercent.toLocaleString("ar-EG",{maximumFractionDigits:1})}%</td><td>{bookingCommissionForResource(resource.resourceName).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</td></tr>)}
          {!bookingOccupancy.length && <tr><td colSpan={6} className="erp-empty">لا توجد موارد أو لا توجد فترة تقرير صحيحة.</td></tr>}
        </tbody></table></div>
        <h3>أداء الخدمات</h3>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الخدمة</th><th>عدد الحجوزات</th><th>المكتملة</th><th>الملغاة / لم يحضر</th><th>دقائق محجوزة</th></tr></thead><tbody>
          {bookingServiceRows.map((service) => { const related = bookingReportRows.filter((row) => row.service === service.name); return <tr key={service.id}><td>{String(service.name || "—")}</td><td>{related.length}</td><td>{related.filter((row) => row.status === "منتهي").length}</td><td>{related.filter((row) => ["ملغي","لم يحضر"].includes(String(row.status || ""))).length}</td><td>{related.reduce((sum,row) => sum + Number(row.duration || 0),0)}</td></tr>; })}
          {!bookingServiceRows.length && <tr><td colSpan={5} className="erp-empty">لم يتم تعريف خدمات بعد.</td></tr>}
        </tbody></table></div>
      </section>}
      {!isBookingSystem && <div className="erp-form-grid no-print">
        <label className="erp-field"><span>من تاريخ</span><input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label>
        <label className="erp-field"><span>إلى تاريخ</span><input type="date" min={reportFrom || undefined} value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label>
        <label className="erp-field"><span>القسم</span><select value={reportSection} onChange={(event) => setReportSection(event.target.value)}>
          <option value="all">كل الأقسام</option>
          {selected.modules.filter((module) => module.key !== "module-01" && module.key !== activeModuleDef.key).map((module) => <option key={module.key} value={module.key}>{module.label}</option>)}
        </select></label>
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" onClick={() => { setReportFrom(""); setReportTo(""); setReportSection("all"); }}>مسح الفلاتر</button></div>
      </div>}
      <div className="erp-summary-grid">
        <article className="erp-summary"><small>عدد السجلات في التقرير</small><strong>{liveReport.count.toLocaleString("ar-EG")}</strong></article>
        <article className="erp-summary"><small>إجمالي القيم المالية المعروفة</small><strong>{liveReport.total.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
        <article className="erp-summary"><small>الأقسام المشمولة</small><strong>{liveReport.sections.length.toLocaleString("ar-EG")}</strong></article>
      </div>
      <h3>ملخص الأقسام</h3>
      <div className="erp-table-wrap"><table className="erp-table">
        <thead><tr><th>القسم</th><th>عدد السجلات</th><th>إجمالي القيم المسجلة</th><th className="no-print">الإجراء</th></tr></thead>
        <tbody>{liveReport.sections.map((section) => <tr key={section.key}>
          <td>{section.label}</td><td>{section.count.toLocaleString("ar-EG")}</td>
          <td>{section.total.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</td>
          <td className="no-print"><button type="button" className="erp-action secondary" onClick={() => { setActiveModule(section.key); setQuery(""); setForm({}); setEditing(null); }}>عرض السجلات</button></td>
        </tr>)}{!liveReport.sections.length && <tr><td colSpan={4} className="erp-empty">لا توجد أقسام ضمن التقرير المحدد.</td></tr>}</tbody>
      </table></div>
      <h3>تفاصيل السجلات</h3>
      <div className="erp-table-wrap"><table className="erp-table">
        <thead><tr><th>القسم</th><th>السجل / الرقم</th><th>التاريخ</th><th>الحالة</th><th>القيمة المالية</th></tr></thead>
        <tbody>{liveReport.entries.slice(0,500).map((entry) => <tr key={entry.moduleKey + ":" + entry.id}>
          <td>{entry.moduleLabel}</td><td>{entry.label}</td><td>{entry.date || "—"}</td><td>{entry.status}</td>
          <td>{entry.amount.toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</td>
        </tr>)}{!liveReport.entries.length && <tr><td colSpan={5} className="erp-empty">لا توجد بيانات مطابقة للفترة المحددة.</td></tr>}</tbody>
      </table></div>
      {liveReport.entries.length > 500 && <p className="erp-muted">يعرض التقرير أول 500 سجل. إجماليات التقرير محسوبة على جميع السجلات المطابقة.</p>}
      <p className="erp-muted">يُحسب المبلغ من أول حقل مالي متاح في كل سجل، حسب بنية القسم؛ والسجلات بلا تاريخ لا تدخل عند تحديد فترة زمنية.</p>
    </section>}
    {activeModuleDef && activeModuleDef.key !== "module-01" && !isReportModule && <section className="erp-panel">
      <div className="erp-page-title"><div><span>{selected.english}</span><h2>{isBookingSystem ? bookingModuleLabel(activeModuleDef.key, activeModuleDef.label) : activeModuleDef.label}</h2>{selected.key === "restaurant" && activeModuleDef.key === "module-06" && <small>تذاكر المطبخ تُنشأ تلقائيًا من الطلبات وتُدار من هذه الشاشة.</small>}</div>{isPackageManagementModule ? <button type="button" className="erp-action primary" onClick={() => { if (!packageRowsForSale.length) { openNew(); setMessage("لا توجد باقات معرفة لهذا الفرع. أضف الباقة أولًا ثم ابدأ بيعها."); return; } setPackageChooserOpen(true); }}>بيع باقة</button> : !bookingReadOnlyModule && !(selected.key === "restaurant" && activeModuleDef.key === "module-06") ? <button type="button" className="erp-action primary" onClick={openNew}>{isBookingSystem && activeModuleDef.key === "module-06" ? "إضافة حجز جديد" : isTeacherBookingDomain && activeModuleDef.key === "module-05" ? "إضافة حصة" : selected.key === "shipping" && activeModuleDef.key === "module-02" ? "شحنة جديدة" : selected.key === "shipping" && activeModuleDef.key === "module-03" ? "إضافة كشف توزيع" : "إضافة سجل جديد"}</button> : null}</div>
      {message && <div className="erp-message" role="status">{message}</div>}
      {isShippingMerchant && activeModuleDef.key === "module-02" && <section className="erp-summary-grid">
        <article className="erp-summary"><small>إجمالي شحناتك</small><strong>{shippingMerchantShipments.length}</strong></article>
        <article className="erp-summary"><small>رصيدك المستحق</small><strong>{shippingMerchantBalance.toLocaleString("ar-EG")} {currencyLabel}</strong></article>
        <article className="erp-summary"><small>حالة الحساب</small><strong>{shippingMerchantBalance > 0 ? "مستحق لك" : "لا توجد مستحقات"}</strong></article>
      </section>}
      {isShippingCourier && activeModuleDef.key === "module-02" && <section className="erp-summary-grid">
        <article className="erp-summary"><small>شحناتك الحالية</small><strong>{filteredRows.length}</strong></article>
        <article className="erp-summary"><small>تحصيل مطلوب توريده</small><strong>{filteredRows.filter((entry) => ["تم التسليم","تسليم جزئي"].includes(String(entry.status || ""))).reduce((sum,entry) => sum + Math.max(0,Number(entry.collectionAmount || 0)-Number(entry.deposited || 0)-Number(entry.commissionDeducted || 0)),0).toLocaleString("ar-EG")} {currencyLabel}</strong></article>
      </section>}
      <label className="erp-field"><span>{selected.key === "shipping" && activeModuleDef.key === "module-02" ? "بحث برقم التتبع أو موبايل المستلم" : "بحث داخل السجلات"}</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالاسم أو الرقم أو الحالة..." /></label>
      {selected.key === "shipping" && activeModuleDef.key === "module-03" && <div className="erp-form-actions no-print"><button type="button" className="erp-action secondary" onClick={() => window.print()}>طباعة كشف التسليم للمناديب</button></div>}
      {selected.key === "shipping" && activeModuleDef.key === "module-02" && <>
        <div className="erp-form-grid no-print">
          <label className="erp-field"><span>الحالة</span><select value={shippingFilters.status} onChange={(event) => setShippingFilters((v) => ({...v,status:event.target.value}))}><option value="">كل الحالات</option>{["جديدة","في المخزن","جاهزة للتوزيع","مع المندوب","تم التسليم","تسليم جزئي","مؤجلة","مرتجع","ملغاة"].map((v) => <option key={v}>{v}</option>)}</select></label>
          <label className="erp-field"><span>التاجر</span><select value={shippingFilters.merchant} onChange={(event) => setShippingFilters((v) => ({...v,merchant:event.target.value}))}><option value="">كل التجار</option>{(allData.shipping?.["module-06"] || []).map((v) => <option key={v.id} value={String(v.name || "")}>{String(v.name || "")}</option>)}</select></label>
          <label className="erp-field"><span>المندوب</span><select value={shippingFilters.courier} onChange={(event) => setShippingFilters((v) => ({...v,courier:event.target.value}))}><option value="">كل المناديب</option>{(snapshot.hrms?.employees || []).map((v) => <option key={v.id} value={String(v.name || "")}>{String(v.name || "")}</option>)}</select></label>
          <label className="erp-field"><span>المنطقة</span><select value={shippingFilters.region} onChange={(event) => setShippingFilters((v) => ({...v,region:event.target.value}))}><option value="">كل المناطق</option>{(allData.shipping?.["module-07"] || []).map((v) => <option key={v.id} value={String(v.name || "")}>{String(v.name || "")}</option>)}</select></label>
          <label className="erp-field"><span>من تاريخ</span><input type="date" value={shippingFilters.from} onChange={(event) => setShippingFilters((v) => ({...v,from:event.target.value}))}/></label>
          <label className="erp-field"><span>إلى تاريخ</span><input type="date" value={shippingFilters.to} min={shippingFilters.from || undefined} onChange={(event) => setShippingFilters((v) => ({...v,to:event.target.value}))}/></label>
        </div>
        <div className="erp-form-actions no-print">
          <button type="button" className="erp-action secondary" onClick={() => setShippingFilters({status:"",merchant:"",courier:"",region:"",from:"",to:""})}>مسح الفلاتر</button>
          <label className="erp-action secondary" style={{display:"inline-flex",alignItems:"center",gap:8,cursor:"pointer"}}>استيراد Excel (CSV)<input type="file" accept=".csv,text/csv" hidden onChange={async (event) => {
            const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
            try {
              const raw = await file.text(); const lines = raw.replace(/^\uFEFF/,"").split(/\r?\n/).filter((line) => line.trim());
              if (lines.length < 2) throw new Error("الملف لا يحتوي على صفوف بيانات.");
              const parse = (line: string) => { const out: string[] = []; let value = "", quoted = false; for (let i=0;i<line.length;i++) { const ch=line[i]; if (ch === '"' && line[i+1] === '"' && quoted) { value += '"'; i++; } else if (ch === '"') quoted=!quoted; else if (ch === ',' && !quoted) { out.push(value.trim()); value=""; } else value += ch; } out.push(value.trim()); return out; };
              const headers = parse(lines[0]).map((v) => v.replace(/^"|"$/g,"").trim());
              const aliases: Record<string,string> = { "رقم التتبع":"trackingNo","رقم الشحنة":"trackingNo","التاجر":"merchant","اسم التاجر":"merchant","المستلم":"recipient","اسم المستلم":"recipient","الموبايل":"recipientPhone","موبايل المستلم":"recipientPhone","المنطقة":"region","مبلغ التحصيل":"collectionAmount","التحصيل":"collectionAmount","الوزن":"weight","رسوم الشحن":"shippingFee" };
              let imported = 0;
              for (const line of lines.slice(1)) {
                const cells = parse(line); const row: Record<string,string> = {};
                headers.forEach((header,index) => { const key = aliases[header] || header; row[key] = cells[index] || ""; });
                if (!row.recipient || !row.region) continue;
                const trackingNo = row.trackingNo || ("SH-" + Date.now().toString().slice(-8) + "-" + imported);
                await onCommit("business.record.save", { systemKey:"shipping", moduleKey:"module-02", record:{...row,id:makeId(),trackingNo,createdAt:today(),status:"جديدة",collectionAmount:Number(row.collectionAmount || 0),weight:Number(row.weight || 1),shippingFee:Number(row.shippingFee || 0),returnFee:0,movementHistory:[]} });
                imported++;
              }
              setMessage("تم استيراد " + imported + " شحنة. راجع الأسعار والمبالغ قبل التوزيع.");
            } catch (error) { setMessage(getUserFacingError(error,"تعذر استيراد ملف الشحن.")); }
          }}/></label>
          <button type="button" className="erp-action secondary" onClick={() => window.print()}>طباعة بوالص الشحن</button>
        </div>
      </>}

      {isBookingSystem && activeModuleDef.key === "module-06" && <section className="erp-panel">
        <div className="erp-page-title"><div><h3>{bookingCalendarMode === "day" ? "جدول المواعيد اليومي" : "جدول المواعيد الأسبوعي"}</h3><p className="erp-muted">عرض الحجوزات حسب اليوم والوقت و{bookingProfile.resourceLabel}. الأيام والساعات المتاحة تُطبق من الإعدادات.</p></div>
          <div className="erp-form-actions"><button type="button" className={"erp-action " + (bookingCalendarMode === "day" ? "primary" : "secondary")} onClick={() => setBookingCalendarMode("day")}>اليوم</button><button type="button" className={"erp-action " + (bookingCalendarMode === "week" ? "primary" : "secondary")} onClick={() => setBookingCalendarMode("week")}>الأسبوع</button><button type="button" className="erp-action secondary" onClick={() => { const date = new Date(bookingCalendarDate + "T12:00:00"); date.setDate(date.getDate()-(bookingCalendarMode === "day" ? 1 : 7)); setBookingCalendarDate(date.toLocaleDateString("en-CA")); }}>{bookingCalendarMode === "day" ? "اليوم السابق" : "الأسبوع السابق"}</button><input aria-label="تاريخ العرض" type="date" value={bookingCalendarDate} onChange={(event) => setBookingCalendarDate(event.target.value)} /><button type="button" className="erp-action secondary" onClick={() => { const date = new Date(bookingCalendarDate + "T12:00:00"); date.setDate(date.getDate()+(bookingCalendarMode === "day" ? 1 : 7)); setBookingCalendarDate(date.toLocaleDateString("en-CA")); }}>{bookingCalendarMode === "day" ? "اليوم التالي" : "الأسبوع التالي"}</button></div>
        </div>
        <div className="erp-summary-grid">{bookingWeekDates.map((date) => <article className="erp-summary" key={date}><small>{new Date(date + "T12:00:00").toLocaleDateString("ar-EG",{weekday:"long",day:"numeric",month:"short"})}</small><strong>{bookingWeekRows.filter((row) => row.date === date && row.status !== "ملغي").length}</strong><span className="erp-muted">حجز</span></article>)}</div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>التاريخ</th><th>الوقت</th><th>العميل</th><th>الخدمة</th><th>{bookingProfile.resourceLabel}</th><th>الحالة</th><th>المتبقي</th></tr></thead><tbody>
          {bookingWeekRows.map((row) => <tr key={row.id}><td>{String(row.date || "—")}</td><td>{String(row.time || "—")}</td><td>{String(row.customer || "—")}</td><td>{String(row.service || "—")}</td><td>{String(row.resource || "—")}</td><td>{String(row.status || "—")}</td><td>{Number(row.remaining || 0).toLocaleString("ar-EG")} {currencyLabel}</td></tr>)}
          {!bookingWeekRows.length && <tr><td colSpan={7} className="erp-empty">لا توجد حجوزات خلال هذا الأسبوع.</td></tr>}
        </tbody></table></div>
      </section>}
      {coreWorkflowLinks?.[activeModuleDef.key] && <section className="erp-panel">
        {selected.key === "clothing-commerce" && <p className="erp-muted">لإكمال دورة الملابس على المخزون والفواتير والحسابات المشتركة، استخدم الشاشة المرتبطة أدناه. السجل العام هنا لا يتحول تلقائيًا إلى صنف مخزني أو فاتورة بيع.</p>}
        {selected.key === "cashier" && <p className="erp-muted">شاشات الكاشير والفواتير الرئيسية تستخدم سلة بيع ومخزونًا وحسابات مشتركة؛ افتح الشاشة الفعلية لإكمال العملية وحفظ أثرها.</p>}
        {isPartyDirectoryBooking && activeModuleDef.key === "module-03" && <p className="erp-muted">هذه قائمة حسابات العملاء نفسها في المبيعات، وتظهر هنا باسم {bookingProfile.customerLabel}. أضف {bookingProfile.customerLabel} أو عدّل بياناته من صفحة العملاء؛ لن ننشئ سجلًا منفصلًا له داخل الحجوزات.</p>}
        {isPartyDirectoryBooking && activeModuleDef.key === "module-04" && <p className="erp-muted">{bookingProfile.resourceLabel} هنا هم الموردون المسجلون بالفعل. أضف {bookingProfile.resourceLabel} أو عدّل بياناته من صفحة الموردين، ثم اختره عند تسجيل الحجز.</p>}
        <div className="erp-form-actions">{coreWorkflowLinks[activeModuleDef.key].map((link) => <button key={link.page} type="button" className="erp-action primary" onClick={() => onNavigate(link.page)}>{link.label}</button>)}</div>
      </section>}
      {bookingInvoiceTarget && <ErpModal title="إصدار فاتورة الحجز" description="فاتورة بيع فعلية للخدمة، ويمكن إضافة أصناف أو خدمات أخرى من كتالوج RRR قبل الإصدار." onClose={() => { if (!busy) setBookingInvoiceTarget(null); }} wide>
        <div className="erp-summary-grid">
          <article className="erp-summary"><small>رقم الحجز</small><strong>{String(bookingInvoiceTarget.bookingNo || "—")}</strong></article>
          <article className="erp-summary"><small>العميل</small><strong>{String(bookingInvoiceTarget.customer || "—")}</strong></article>
          <article className="erp-summary"><small>الخدمة الأساسية</small><strong>{String(bookingInvoiceTarget.service || "—")}</strong></article>
          <article className="erp-summary"><small>قيمة الخدمة بعد الخصم</small><strong>{Math.max(0,Number(bookingInvoicePrice || 0)-Number(bookingInvoiceTarget.discount || 0)).toLocaleString("ar-EG")} {currencyLabel}</strong></article>
        </div>
        <label className="erp-field"><span>قيمة الخدمة في الفاتورة</span><input type="number" min="0.01" step="0.01" value={bookingInvoicePrice} onChange={(event) => setBookingInvoicePrice(event.target.value)} /></label>
        <h3>إضافة أصناف أو خدمات من الكتالوج</h3>
        <div className="erp-form-grid">
          <label className="erp-field"><span>الصنف / الخدمة</span><select value={bookingExtraItemId} onChange={(event) => setBookingExtraItemId(event.target.value)}><option value="">اختر من الكتالوج</option>{snapshot.items.filter((item) => !item.off && !item.variants?.length).map((item) => <option key={item.id} value={item.id}>{item.n} · {Number(item.price || 0).toLocaleString("ar-EG")} {currencyLabel} · {item.kind === "service" ? "خدمة" : "صنف مخزني"}</option>)}</select></label>
          <label className="erp-field"><span>الكمية</span><input type="number" min="0.01" step="0.01" value={bookingExtraQuantity} onChange={(event) => setBookingExtraQuantity(event.target.value)} /></label>
          <div className="erp-form-actions"><button type="button" className="erp-action secondary" onClick={addBookingInvoiceExtra}>إضافة للفاتورة</button></div>
        </div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الصنف الإضافي</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>إجراء</th></tr></thead><tbody>
          {bookingExtraLines.map((line) => { const item = snapshot.items.find((entry) => entry.id === line.itemId); return <tr key={line.itemId}><td>{item?.n || "صنف غير متاح"}</td><td>{line.quantity}</td><td>{Number(item?.price || 0).toLocaleString("ar-EG")}</td><td>{(line.quantity * Number(item?.price || 0)).toLocaleString("ar-EG")}</td><td><button type="button" className="erp-action danger" onClick={() => setBookingExtraLines((current) => current.filter((entry) => entry.itemId !== line.itemId))}>إزالة</button></td></tr>; })}
          {!bookingExtraLines.length && <tr><td colSpan={5} className="erp-empty">لا توجد إضافات؛ سيتم إصدار فاتورة الخدمة فقط.</td></tr>}
        </tbody></table></div>
        <div className="erp-total-line"><span>إجمالي الفاتورة المتوقع</span><b>{(Math.max(0,Number(bookingInvoicePrice || 0)-Number(bookingInvoiceTarget.discount || 0)) + bookingExtraLines.reduce((sum,line) => sum + line.quantity * Number(snapshot.items.find((item) => item.id === line.itemId)?.price || 0),0)).toLocaleString("ar-EG")} {currencyLabel}</b></div>
        <p className="erp-muted">الأصناف المخزنية تخضع لفحص الرصيد المتاح عند إصدار الفاتورة، وتُسجل على فرع الحجز. الأصناف ذات المقاسات أو المتغيرات تُضاف من شاشة الفاتورة الرئيسية.</p>
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" disabled={busy} onClick={() => setBookingInvoiceTarget(null)}>إلغاء</button><button type="button" className="erp-action primary" disabled={busy} onClick={() => void submitBookingInvoice()}>إصدار الفاتورة</button></div>
      </ErpModal>}
      {bookingInvoicePreview && <ErpModal title={`فاتورة الحجز · ${bookingInvoicePreview.invoice.code || bookingInvoicePreview.invoice.id}`} description="المستند محفوظ في المبيعات ومربوط بسجل الحجز وحساب العميل." onClose={() => setBookingInvoicePreview(null)} wide>
        <style>{`@page{size:A4;margin:12mm}@media print{body *{visibility:hidden!important}#booking-invoice-paper,#booking-invoice-paper *{visibility:visible!important}#booking-invoice-paper{position:absolute!important;inset:0 auto auto 0!important;width:190mm!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important}.booking-invoice-preview-actions{display:none!important}.erp-modal-overlay,.erp-modal-backdrop{background:#fff!important;padding:0!important}}`}</style>
        <article id="booking-invoice-paper" dir="rtl" style={{background:"#fff",color:"#1f2937",padding:"24px",border:"1px solid #e5e7eb",borderRadius:"12px",fontFamily:"Arial,sans-serif"}}>
          <header style={{display:"flex",justifyContent:"space-between",gap:"20px",alignItems:"flex-start",borderBottom:"2px solid #593ba6",paddingBottom:"16px",marginBottom:"18px"}}>
            <div style={{display:"flex",alignItems:"flex-start",gap:"12px"}}>
              {invoiceLogoDataUrl && <img src={invoiceLogoDataUrl} alt="شعار المنشأة" style={{maxWidth:"76px",maxHeight:"76px",objectFit:"contain"}} />}
              <div>
                <h2 style={{margin:"0 0 8px",fontSize:"24px",color:"#49338f"}}>{invoiceCompanyName}</h2>
                <div>فاتورة بيع خدمة حجز</div>
                {(invoiceCompanyAddress || invoiceCompanyPhone) && <div style={{marginTop:"6px",fontSize:"12px",color:"#6b7280"}}>{[invoiceCompanyAddress,invoiceCompanyPhone].filter(Boolean).join(" · ")}</div>}
                {(invoiceCompanyTaxNumber || invoiceCompanyRegistration) && <div style={{marginTop:"4px",fontSize:"12px",color:"#6b7280"}}>{invoiceCompanyTaxNumber ? "الرقم الضريبي: " + invoiceCompanyTaxNumber : ""}{invoiceCompanyTaxNumber && invoiceCompanyRegistration ? " · " : ""}{invoiceCompanyRegistration ? "السجل التجاري: " + invoiceCompanyRegistration : ""}</div>}
                <div style={{marginTop:"6px",fontSize:"13px",color:"#6b7280"}}>{String(bookingInvoicePreview.invoice.date || "")}</div>
              </div>
            </div>
            <div style={{textAlign:"left",fontSize:"13px"}}><b>رقم الفاتورة</b><div style={{fontSize:"18px",marginTop:"6px"}}>{bookingInvoicePreview.invoice.code || bookingInvoicePreview.invoice.id}</div><div style={{marginTop:"8px"}}>رقم الحجز: {String(bookingInvoicePreview.row.bookingNo || bookingInvoicePreview.row.id || "—")}</div></div>
          </header>
          <section style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px",background:"#f8f7fc",padding:"14px",borderRadius:"8px",marginBottom:"18px"}}>
            <div><b>{bookingProfile.customerLabel}</b><div>{String(snapshot.parties.find((party) => party.id === bookingInvoicePreview.invoice.partyId)?.n || bookingInvoicePreview.row.customer || "—")}</div></div>
            <div><b>الهاتف</b><div>{String(bookingInvoicePreview.row.phone || snapshot.parties.find((party) => party.id === bookingInvoicePreview.invoice.partyId)?.phone || "—")}</div></div>
            <div><b>{bookingProfile.serviceLabel}</b><div>{String(bookingInvoicePreview.row.service || "—")}</div></div>
            <div><b>{bookingProfile.resourceLabel}</b><div>{String(bookingInvoicePreview.row.resource || "—")}</div></div>
            <div><b>تاريخ ووقت الموعد</b><div>{String(bookingInvoicePreview.row.date || "—")} · {String(bookingInvoicePreview.row.time || "—")}</div></div>
            <div><b>الفرع</b><div>{snapshot.branches.find((branch) => branch.id === bookingInvoicePreview.invoice.branchId)?.n || "—"}</div></div>
          </section>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:"13px"}}>
            <thead><tr style={{background:"#f0edf8"}}>{["م","البيان","الكمية","سعر الوحدة","الإجمالي"].map((label) => <th key={label} style={{padding:"10px",border:"1px solid #ddd",textAlign:"right"}}>{label}</th>)}</tr></thead>
            <tbody>{bookingInvoicePreview.invoice.cart.map((line,index) => {
              const item = snapshot.items.find((entry) => entry.id === line.itemId);
              return <tr key={line.itemId + "-" + index}>
                <td style={{padding:"10px",border:"1px solid #ddd"}}>{index + 1}</td>
                <td style={{padding:"10px",border:"1px solid #ddd"}}>{line.description || item?.n || "خدمة"}</td>
                <td style={{padding:"10px",border:"1px solid #ddd"}}>{Number(line.q || 0).toLocaleString("ar-EG")} {line.unit || ""}</td>
                <td style={{padding:"10px",border:"1px solid #ddd"}}>{Number(line.p || 0).toLocaleString("ar-EG")}</td>
                <td style={{padding:"10px",border:"1px solid #ddd"}}>{(Number(line.q || 0) * Number(line.p || 0)).toLocaleString("ar-EG")}</td>
              </tr>;
            })}</tbody>
          </table>
          <section style={{marginTop:"18px",marginRight:"auto",maxWidth:"320px",fontSize:"14px"}}>
            <div style={{display:"flex",justifyContent:"space-between",padding:"7px 0"}}><span>الإجمالي</span><b>{Number(bookingInvoicePreview.invoice.total || 0).toLocaleString("ar-EG")} {currencyLabel}</b></div>
            <div style={{display:"flex",justifyContent:"space-between",padding:"7px 0"}}><span>المدفوع</span><b>{bookingPaidAmount(bookingInvoicePreview.invoice).toLocaleString("ar-EG")} {currencyLabel}</b></div>
            <div style={{display:"flex",justifyContent:"space-between",padding:"9px 0",borderTop:"1px solid #593ba6",fontSize:"17px"}}><b>المتبقي</b><b>{Math.max(0,Number(bookingInvoicePreview.invoice.total || 0)-bookingPaidAmount(bookingInvoicePreview.invoice)).toLocaleString("ar-EG")} {currencyLabel}</b></div>
          </section>
          <footer style={{marginTop:"28px",borderTop:"1px solid #e5e7eb",paddingTop:"12px",textAlign:"center",fontSize:"12px",color:"#6b7280"}}>شكرًا لتعاملكم معنا</footer>
        </article>
        <div className="booking-invoice-preview-actions erp-form-actions">
          <button type="button" className="erp-action primary" onClick={() => void downloadBookingInvoicePdf()}>تنزيل PDF</button>
          <button type="button" className="erp-action secondary" onClick={() => void saveBookingInvoicePdf()}>حفظ PDF</button>
          <button type="button" className="erp-action secondary" onClick={exportBookingInvoiceCsv}>تصدير CSV</button>
          <button type="button" className="erp-action secondary" onClick={() => void printBookingInvoice()}>طباعة</button>
          <button type="button" className="erp-action secondary" onClick={() => { setBookingInvoicePreview(null); onNavigate("المبيعات"); }}>فتح المبيعات</button>
          <button type="button" className="erp-action secondary" onClick={() => setBookingInvoicePreview(null)}>إغلاق</button>
        </div>
      </ErpModal>}
      {bookingPaymentTarget && <ErpModal title={bookingPaymentTarget.moduleKey === "student-fee" ? "تحصيل رسوم الطالب" : "تسجيل عربون / دفعة حجز"} description={bookingPaymentTarget.moduleKey === "student-fee" ? "سيتم إنشاء سند قبض لرسوم الطالب وربطه بالفاتورة والخزينة." : "سيتم إنشاء سند قبض فعلي وتوزيعه على فاتورة الحجز وتحديث حساب العميل والخزينة."} onClose={() => { if (!busy) setBookingPaymentTarget(null); }} wide>
        <div className="erp-form-grid">
          <label className="erp-field"><span>المبلغ</span><input type="number" min="0.01" step="0.01" value={bookingPaymentAmount} onChange={(event) => setBookingPaymentAmount(event.target.value)} /></label>
          <label className="erp-field"><span>طريقة الدفع</span><select value={bookingPaymentMethod} onChange={(event) => { setBookingPaymentMethod(event.target.value); setBookingPaymentTreasuryId(""); }}><option value="نقدي">نقدي</option><option value="بطاقة">بطاقة</option><option value="تحويل">تحويل</option><option value="محفظة">محفظة</option></select></label>
          <label className="erp-field"><span>الخزينة / الحساب المستلم</span><small className="erp-muted">اختر المكان الذي استلم الفلوس فعليًا: خزينة للنقدي، حساب بنكي للبطاقة أو التحويل، أو محفظة للمحفظة الإلكترونية. هذا الحساب هو الذي يزيد رصيده ويُسجل عليه سند القبض.</small><select value={bookingPaymentTreasuryId} onChange={(event) => setBookingPaymentTreasuryId(event.target.value)}><option value="">اختر الحساب</option>{bookingPaymentTreasuries.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name} · {treasury.type === "bank" ? "بنك" : treasury.type === "wallet" ? "محفظة" : "خزينة"}</option>)}</select></label>
        </div>
        {!bookingPaymentTreasuries.length && <p className="erp-message">لا توجد خزينة أو حساب نشط يسمح بالاستلام في فرع هذا الحجز. أضف الحساب من إعدادات الخزينة أولًا.</p>}
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" disabled={busy} onClick={() => setBookingPaymentTarget(null)}>إلغاء</button><button type="button" className="erp-action primary" disabled={busy || !bookingPaymentTreasuries.length} onClick={() => void submitBookingPayment()}>تسجيل سند القبض</button></div>
      </ErpModal>}

      {packageChooserOpen && <ErpModal title="اختيار باقة للبيع" description="اختر الباقة المناسبة لهذا الفرع، ثم اربطها بحساب العميل وأصدر فاتورتها." onClose={() => setPackageChooserOpen(false)} wide>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>كود الباقة</th><th>اسم الباقة</th><th>الخدمة</th><th>الاستخدامات</th><th>السعر</th><th>الصلاحية</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>
          {packageRowsForSale.map((row) => <tr key={row.id}><td>{String(row.packageCode || "—")}</td><td>{String(row.name || "—")}</td><td>{String(row.service || "كل الخدمات")}</td><td>{getPackageEntitlementCount(row).toLocaleString("ar-EG")}</td><td>{Number(row.price || 0).toLocaleString("ar-EG")} {currencyLabel}</td><td>{getPackageValidityDays(row) ? getPackageValidityDays(row) + " يوم" : "بدون مدة محددة"}</td><td>{String(row.status || "متاحة")}</td><td><button type="button" className="erp-action primary" disabled={busy || !isPackageAvailable(row)} onClick={() => { setPackageChooserOpen(false); openBookingPackageSale(row); }}>اختيار وبيع</button></td></tr>)}
          {!packageRowsForSale.length && <tr><td colSpan={8} className="erp-empty">لا توجد باقات معرفة لهذا الفرع.</td></tr>}
        </tbody></table></div>
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" onClick={() => { setPackageChooserOpen(false); openNew(); }}>إضافة باقة جديدة</button><button type="button" className="erp-action secondary" onClick={() => setPackageChooserOpen(false)}>إغلاق</button></div>
      </ErpModal>}
      {subscriptionPackageTarget && <ErpModal title="بيع باقة وتفعيل الاشتراك" description="اختر حسابات العملاء المسجلة لهذا النشاط. يظهر الرصيد الحالي والمتاح لكل حساب، وسيُرفض البيع قبل الحفظ إذا لم يكفِ حد الائتمان." onClose={() => { if (!busy) setSubscriptionPackageTarget(null); }} wide>
        <div className="erp-form-grid">
          <label className="erp-field"><span>الباقة</span><input value={String(subscriptionPackageTarget.name || "")} readOnly /></label>
          <label className="erp-field"><span>السعر</span><input value={String(subscriptionPackageTarget.price || 0)} readOnly /></label>
          <label className="erp-field"><span>عدد {packageUsageLabel}</span><input value={String(getPackageEntitlementCount(subscriptionPackageTarget))} readOnly /></label>
          <label className="erp-field"><span>الخصم</span><input type="number" min="0" step="0.01" max={Math.max(0,Number(subscriptionPackageTarget.price || 0)-0.01)} value={subscriptionDiscount} onChange={(event) => setSubscriptionDiscount(event.target.value)} /></label>
          {isBookingSystem ? <div className="erp-field">
            <span>الحسابات المشتركة في الباقة ({bookingProfile.customerLabel})</span>
            <div style={{display:"grid",gap:8}}>
              {subscriptionPartyIds.map((customerId,index) => {
                const selectedParty = bookingPackageCustomerParties.find((party) => party.id === customerId);
                const currentBalance = selectedParty ? getPartyBranchBalance(snapshot, selectedParty as Party, selectedBookingBranchId) : 0;
                const prepaidBalance = getPackagePrepaidBalance(currentBalance);
                const availableCredit = selectedParty ? getPackageAvailableCredit(currentBalance, selectedParty.creditLimit) : 0;
                return <div key={index} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:6,alignItems:"center"}}>
                  <div>
                    <select required style={{width:"100%",minWidth:0}} value={customerId} onChange={(event) => setSubscriptionPartyIds((current) => current.map((value,rowIndex) => rowIndex === index ? event.target.value : value))}>
                      <option value="">اختر {bookingProfile.customerLabel} {index + 1}</option>
                      {bookingPackageCustomerParties.filter((party) => party.id === customerId || !subscriptionPartyIds.includes(party.id)).map((party) => {
                        const balance = getPartyBranchBalance(snapshot, party as Party, selectedBookingBranchId);
                        const prepaid = getPackagePrepaidBalance(balance);
                        const available = getPackageAvailableCredit(balance, party.creditLimit);
                        return <option key={party.id} value={party.id}>{party.n}{party.phone ? " · " + party.phone : ""} · الرصيد {formatMoney(prepaid)} · المتاح {formatMoney(available)}</option>;
                      })}
                    </select>
                    {selectedParty && <small className="erp-muted">الرصيد المدفوع: {formatMoney(prepaidBalance)} · المتاح للشراء: {formatMoney(availableCredit)}</small>}
                  </div>
                  {subscriptionPartyIds.length > 1 && <button type="button" className="erp-action danger" title="إزالة الحساب" onClick={() => setSubscriptionPartyIds((current) => current.filter((_,rowIndex) => rowIndex !== index))}>×</button>}
                </div>;
              })}
              <div><button type="button" className="erp-action secondary" disabled={subscriptionPartyIds.length >= 50} onClick={() => setSubscriptionPartyIds((current) => [...current,""])}>+ إضافة خانة اختيار</button></div>
            </div>
          </div> : <><label className="erp-field"><span>اسم العميل</span><input value={subscriptionCustomer} onChange={(event) => setSubscriptionCustomer(event.target.value)} /></label>
          <label className="erp-field"><span>الهاتف</span><input value={subscriptionPhone} onChange={(event) => setSubscriptionPhone(event.target.value)} /></label></>}
          <label className="erp-field"><span>بداية الاشتراك</span><input type="date" value={subscriptionStartDate} onChange={(event) => setSubscriptionStartDate(event.target.value)} /></label>
          <label className="erp-field"><span>نهاية الاشتراك</span><input type="date" min={subscriptionStartDate || today()} value={subscriptionEndDate} onChange={(event) => setSubscriptionEndDate(event.target.value)} /></label>
        </div>
        <h3>إضافات على فاتورة الباقة</h3>
        <div className="erp-form-grid">
          <label className="erp-field"><span>الصنف / الخدمة الإضافية</span><select value={bookingExtraItemId} onChange={(event) => setBookingExtraItemId(event.target.value)}><option value="">اختر من الكتالوج</option>{snapshot.items.filter((item) => !item.off && !item.variants?.length).map((item) => <option key={item.id} value={item.id}>{item.n} · {Number(item.price || 0).toLocaleString("ar-EG")} {currencyLabel}</option>)}</select></label>
          <label className="erp-field"><span>الكمية</span><input type="number" min="0.01" step="0.01" value={bookingExtraQuantity} onChange={(event) => setBookingExtraQuantity(event.target.value)} /></label>
          <div className="erp-form-actions"><button type="button" className="erp-action secondary" onClick={addBookingInvoiceExtra}>إضافة للفاتورة</button></div>
        </div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الإضافة</th><th>الكمية</th><th>الإجمالي</th><th>إجراء</th></tr></thead><tbody>
          {bookingExtraLines.map((line) => { const item = snapshot.items.find((entry) => entry.id === line.itemId); return <tr key={line.itemId}><td>{item?.n || "صنف غير متاح"}</td><td>{line.quantity}</td><td>{(line.quantity * Number(item?.price || 0)).toLocaleString("ar-EG")} {currencyLabel}</td><td><button type="button" className="erp-action danger" onClick={() => setBookingExtraLines((current) => current.filter((entry) => entry.itemId !== line.itemId))}>إزالة</button></td></tr>; })}
          {!bookingExtraLines.length && <tr><td colSpan={4} className="erp-empty">لا توجد إضافات.</td></tr>}
        </tbody></table></div>
        <div className="erp-total-line"><span>الإجمالي بعد الخصم والإضافات لكل حساب</span><b>{(Number(subscriptionPackageTarget.price || 0)-Math.max(0,Number(subscriptionDiscount || 0))+bookingExtraLines.reduce((sum,line) => sum + line.quantity * Number(snapshot.items.find((item) => item.id === line.itemId)?.price || 0),0)).toLocaleString("ar-EG")} {currencyLabel}</b></div>
        {isBookingSystem && <div className="erp-total-line"><span>إجمالي قيمة الحسابات المحددة</span><b>{((Number(subscriptionPackageTarget.price || 0)-Math.max(0,Number(subscriptionDiscount || 0))+bookingExtraLines.reduce((sum,line) => sum + line.quantity * Number(snapshot.items.find((item) => item.id === line.itemId)?.price || 0),0))*subscriptionPartyIds.filter(Boolean).length).toLocaleString("ar-EG")} {currencyLabel}</b></div>}
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" disabled={busy} onClick={() => setSubscriptionPackageTarget(null)}>إلغاء</button><button type="button" className="erp-action primary" disabled={busy} onClick={() => void sellBookingPackage()}>إنشاء الاشتراك والفاتورة</button></div>
      </ErpModal>}
      {recordFormOpen && <ErpModal title={isBookingSystem && isTeacherBookingDomain && activeModuleDef.key === "module-05" ? (editing ? "تعديل المادة / الحصة" : "إضافة مادة / حصة") : isBookingSystem && activeModuleDef.key === "module-06" ? (editing ? "تعديل الحجز" : "إضافة حجز جديد") : editing ? "تعديل السجل" : "إضافة سجل جديد"} description={isBookingSystem && activeModuleDef.key === "module-06" ? `سجّل الموعد بربطه بـ${bookingProfile.customerLabel} و${bookingProfile.resourceLabel} و${bookingProfile.serviceLabel}. بعد الحفظ يمكنك متابعة الموعد وتسجيل الدفعات أو إصدار فاتورة عند الحاجة.` : activeModuleDef.label + " · يتم حفظ البيانات في سجلات النشاط الفعلية."} onClose={() => { if (!busy) { setRecordFormOpen(false); setEditing(null); setForm({}); } }} wide><form className="erp-form-grid" onSubmit={save}>
        {isRestaurantOrder && <section className="erp-panel restaurant-order-lines">
          <div className="erp-panel-heading"><h3>أصناف الطلب</h3><small>{orderLines.length} أصناف</small></div>
          <div className="erp-form-grid">
            <label className="erp-field"><span>اختيار الوجبة</span><select value={draftItemCode} onChange={(event) => setDraftItemCode(event.target.value)}><option value="">اختر من قائمة الطعام</option>{availableRestaurantMenu.map((item) => <option key={item.id} value={String(item.itemCode || "")}>{String(item.name || item.itemCode)} · {Number(item.unitPrice || 0).toLocaleString("ar-EG")} {currencyLabel}</option>)}</select></label>
            <label className="erp-field"><span>الكمية</span><input type="number" min="0.01" step="0.01" value={draftItemQuantity} onChange={(event) => setDraftItemQuantity(event.target.value)} /></label>
            <div className="erp-form-actions"><button type="button" className="erp-action secondary" onClick={addRestaurantOrderLine}>إضافة الصنف للطلب</button></div>
          </div>
          <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>الوجبة</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>الإجراء</th></tr></thead><tbody>{orderLines.map((line) => <tr key={line.itemCode}><td>{line.itemName}</td><td>{line.quantity}</td><td>{line.unitPrice.toLocaleString("ar-EG")} {currencyLabel}</td><td>{(line.quantity * line.unitPrice).toLocaleString("ar-EG")} {currencyLabel}</td><td><button type="button" className="erp-action danger" onClick={() => setOrderLines((current) => current.filter((item) => item.itemCode !== line.itemCode))}>إزالة</button></td></tr>)}{!orderLines.length && <tr><td colSpan={5} className="erp-empty">لم تتم إضافة أي وجبة بعد.</td></tr>}</tbody></table></div>
          <div className="erp-total-line"><span>إجمالي الأصناف</span><b>{orderSubtotal.toLocaleString("ar-EG")} {currencyLabel}</b></div>
          <div className="erp-total-line"><span>الإجمالي بعد الخصم والتوصيل</span><b>{orderTotal.toLocaleString("ar-EG")} {currencyLabel}</b></div>
        </section>}
        {snapshot.branches.filter((branch) => !branch.off).length > 1 && <label className="erp-field"><span>الفرع</span><select value={form.branchId || snapshot.branches.find((branch) => !branch.off)?.id || ""} onChange={(event) => setForm((current) => ({ ...current, branchId: event.target.value, subscriptionId: "" }))} required><option value="">اختر الفرع</option>{snapshot.branches.filter((branch) => !branch.off).map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></label>}
        {scopedActiveFields.filter((field) => !(isRestaurantOrder && ["itemCode","itemName","quantity","unitPrice","total"].includes(field.key))).map((field) => <label className="erp-field" key={field.key}><span>{textOverrides[String(field.label)] || String(field.label)}</span>{isBookingSystem && activeModuleDef.key === "module-06" && ["paid","remaining","total","invoiceTotal"].includes(field.key) ? <input type="number" readOnly value={field.key === "total" ? Math.max(0,Number(form.price || 0)-Number(form.discount || 0)) : field.key === "invoiceTotal" ? Number(form.invoiceTotal || Math.max(0,Number(form.price || 0)-Number(form.discount || 0))) : field.key === "remaining" ? Math.max(0,Number(form.invoiceTotal || Number(form.price || 0)-Number(form.discount || 0))-Number(form.paid || 0)) : Number(form.paid || 0)} /> : field.type === "textarea" ? <textarea rows={4} value={form[field.key] || ""} onChange={(event) => setValue(field.key, event.target.value)} placeholder={field.key === "recipe" ? "مثال:\\nRICE-01:0.20\\nCHICKEN-01:0.15" : undefined} /> : selected.key === "restaurant" && activeModuleDef.key === "module-04" && field.key === "tableNo" ? <select value={form.tableNo || ""} onChange={(event) => setValue(field.key, event.target.value)}><option value="">اختر الطاولة</option>{(allData.restaurant?.["module-02"] || []).filter((table) => String(table.status || "") !== "صيانة").map((table) => <option key={table.id} value={String(table.tableNo || "")}>طاولة {String(table.tableNo || "")} · {String(table.status || "")}</option>)}</select> : isBookingSystem && field.key === "branchId" ? <select value={form.branchId || ""} onChange={(event) => setForm((current) => ({ ...current, branchId: event.target.value, subscriptionId: "" }))}><option value="">اختر الفرع</option>{snapshot.branches.filter((branch) => !branch.off).map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select> : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "service" && field.options ? <select value={form.service || ""} onChange={(event) => { const name = event.target.value; const service = findBookingServiceByName(bookingServiceRowsForBranch(form.branchId || selectedBookingBranchId), name); const total = Number(service?.price || 0); const percent = Number(service?.depositPercent || 0); setForm((current) => ({ ...current, service: name, resource: "", subscriptionId: "", duration: String(service?.duration || current.duration || 30), price: String(service ? total : current.price || 0), depositRequired: String(service?.depositRequired === "نعم" ? Math.round(total * Math.max(0,Math.min(100,percent))) / 100 : 0) })); }}><option value="">بدون تحديد خدمة (اختياري)</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select> : isPartyDirectoryBooking && activeModuleDef.key === "module-06" && field.key === "resource" ? <select value={form.resourcePartyId || ""} onChange={(event) => { const doctor = bookingSupplierParties.find((party) => party.id === event.target.value); setForm((current) => ({ ...current, resourcePartyId: doctor?.id || "", resource: doctor?.n || "" })); }}><option value="">بدون تحديد {bookingProfile.resourceLabel}</option>{bookingSupplierParties.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.n}{doctor.phone ? " · " + doctor.phone : ""}</option>)}</select> : isBookingSystem && ["module-06","module-08","module-09","module-11"].includes(activeModuleDef.key) && field.key === "customer" ? <div style={{display:"flex",gap:6}}><select required style={{flex:1,minWidth:0}} value={form.partyId || ""} onChange={(event) => { const patient = clinicPatientParties.find((party) => party.id === event.target.value); setForm((current) => ({ ...current, partyId: patient?.id || "", customer: patient?.n || "", phone: patient?.phone || "", subscriptionId: "" })); }}><option value="">اختر {bookingProfile.customerLabel} من العملاء</option>{clinicPatientParties.map((patient) => <option key={patient.id} value={patient.id}>{patient.n}{patient.phone ? " · " + patient.phone : ""}</option>)}</select><button type="button" className="erp-action secondary" title="إضافة عميل جديد" onClick={() => { setBookingCustomerCreateTarget("booking"); setBookingCustomerCreateName(""); setBookingCustomerCreatePhone(""); setBookingCustomerCreateOpen(true); }}>+</button></div> : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "customer" && field.options ? <select value={form.customer || ""} onChange={(event) => { const name = event.target.value; const customer = (allData[dataSystemKey]?.["module-03"] || []).find((entry) => String(entry.name || "") === name); setForm((current) => ({ ...current, customer: name, phone: String(customer?.phone || current.phone || ""), partyId: String(customer?.partyId || ""), subscriptionId: "" })); }}><option value="">اختر العميل</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select> : isBookingSystem && field.key === "workingDays" ? (() => { const weekDays = ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"]; let chosen: string[] = []; try { const parsed = JSON.parse(String(form.workingDays || "[]")); chosen = Array.isArray(parsed) ? parsed.map(String) : []; } catch { chosen = String(form.workingDays || "").split(/[،,]/).map(value => value.trim()).filter(Boolean); } return <div className="booking-weekday-options" role="group" aria-label="أيام العمل الأسبوعية">{weekDays.map((day,index) => <button key={day} type="button" className={chosen.includes(day) ? "booking-weekday-option selected" : "booking-weekday-option"} aria-pressed={chosen.includes(day)} onClick={() => { const next = chosen.includes(day) ? chosen.filter(value => value !== day) : [...chosen,day]; setValue("workingDays",JSON.stringify(weekDays.filter(value => next.includes(value)))); }}><span>{index+1}</span>{day}</button>)}</div> })() : isBookingSystem && activeModuleDef.key === "module-06" && field.key === "subscriptionId" ? <><select value={String(selectedBookingSubscription?.id || "")} disabled={!form.customer || !bookingSubscriptionRows.length} onChange={(event) => setValue(field.key, event.target.value)}><option value="">{!form.customer ? "اختر العميل أولًا" : bookingSubscriptionRows.length ? "حجز بدون استخدام اشتراك" : "لا توجد اشتراكات متاحة لهذا العميل"}</option>{bookingSubscriptionRows.map((subscription) => <option key={subscription.id} value={subscription.id}>{[String(subscription.package || "اشتراك بدون اسم"), String(subscription.subscriptionNo || subscription.id), "المتبقي " + Number(subscription.remainingSessions || 0) + "/" + Number(subscription.totalSessions || 0), "الخدمة: " + String(subscription.service || "كل الخدمات"), "ينتهي: " + (subscription.endDate ? String(subscription.endDate).split("-").reverse().join("/") : "بدون تاريخ انتهاء")].join(" · ")}</option>)}</select>{selectedBookingSubscription ? <div className="booking-subscription-summary"><div className="booking-subscription-summary-head"><strong>{String(selectedBookingSubscription.package || "اشتراك العميل")}</strong><span className="booking-subscription-status">{String(selectedBookingSubscription.status || "نشط")}</span></div><div className="booking-subscription-summary-grid"><span>رقم الاشتراك<strong>{String(selectedBookingSubscription.subscriptionNo || selectedBookingSubscription.id)}</strong></span><span>الجلسات المتبقية<strong>{Number(selectedBookingSubscription.remainingSessions || 0)} من {Number(selectedBookingSubscription.totalSessions || 0)}</strong></span><span>الخدمة<strong>{String(selectedBookingSubscription.service || "كل الخدمات")}</strong></span><span>الصلاحية حتى<strong>{selectedBookingSubscription.endDate ? String(selectedBookingSubscription.endDate).split("-").reverse().join("/") : "بدون تاريخ انتهاء"}</strong></span></div></div> : null}</> : field.options ? <select required={isBookingSystem && activeModuleDef.key === "module-06" && field.key === "resource" ? false : undefined} value={form[field.key] || ""} onChange={(event) => setValue(field.key, event.target.value)}><option value="">{isBookingSystem && activeModuleDef.key === "module-06" && field.key === "resource" ? (field.options.length ? `بدون تحديد ${bookingSettings.resourceLabel}` : `بدون تحديد ${bookingSettings.resourceLabel}`) : "اختر"}</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select> : <input type={field.type || "text"} value={form[field.key] || ""} onChange={(event) => setValue(field.key, event.target.value)} required={field.key === activeFields[0]?.key} />}</label>)}
        {selectedSystemKey === "shipping" && activeModuleDef.key === "module-02" && editing && <section className="erp-panel" style={{ gridColumn: "1 / -1" }}>
          <h3>سجل حركة الشحنة</h3>
          <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>التاريخ والوقت</th><th>من الحالة</th><th>إلى الحالة</th><th>الإجراء</th></tr></thead><tbody>
            {(Array.isArray(editing.movementHistory) ? editing.movementHistory as Array<Record<string, unknown>> : []).slice().reverse().map((entry,index) => <tr key={String(entry.at || index)}><td>{String(entry.at || "—")}</td><td>{String(entry.from || "—")}</td><td>{String(entry.to || "—")}</td><td>{String(entry.action || "—")}</td></tr>)}
            {!(Array.isArray(editing.movementHistory) && editing.movementHistory.length) && <tr><td colSpan={4} className="erp-empty">لا يوجد سجل حركة سابق لهذه الشحنة.</td></tr>}
          </tbody></table></div>
        </section>}
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" disabled={busy} onClick={() => { setRecordFormOpen(false); setEditing(null); setForm({}); }}>إلغاء</button><button className="erp-action primary" disabled={busy}>{editing ? "حفظ التعديلات" : "حفظ السجل"}</button></div>
      </form></ErpModal>}
      <div className="erp-table-wrap"><table className="erp-table"><thead><tr>{scopedVisibleFields.map((field) => <th key={field.key}>{textOverrides[String(field.label)] || String(field.label)}</th>)}<th>الإجراءات</th></tr></thead><tbody>{filteredRows.length ? filteredRows.map((row) => { const relatedBookingInvoice = isBookingSystem && activeModuleDef.key === "module-06" ? findBookingInvoice(row) : undefined; return <tr key={row.id}>{scopedVisibleFields.map((field) => <td key={field.key}>{isBookingSystem && activeModuleDef.key === "module-11" && field.key === "status" ? (!String(row.startDate || "") ? "مسودة" : row.endDate && String(row.endDate) < today() ? "منتهي" : String(row.startDate) > today() ? "قائمة انتظار" : "نشط") : String(row[field.key] ?? "—")}</td>)}<td>{selectedSystemKey === "shipping" && activeModuleDef.key === "module-02" && isShippingCourier && <>
        <a className="erp-action secondary" href={`tel:${String(row.recipientPhone || "").replace(/[^0-9+]/g, "")}`}>اتصال</a>
        <a className="erp-action secondary" href={`https://wa.me/${String(row.recipientPhone || "").replace(/\D/g, "").replace(/^0/, "20")}`} target="_blank" rel="noreferrer">واتساب</a>
        <a className="erp-action secondary" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([row.recipientAddress,row.region,row.city,row.governorate].filter(Boolean).join(", "))}`} target="_blank" rel="noreferrer">الخريطة</a>
      </>}
      {isBookingSystem && activeModuleDef.key === "module-06" && <>
        {!relatedBookingInvoice && <button type="button" className="erp-action primary" disabled={busy} onClick={() => void createBookingInvoice(row)}>{row.invoiceId ? "إعادة ربط / إصدار الفاتورة" : "إصدار فاتورة (اختياري)"}</button>}
        {relatedBookingInvoice && <>
          <button type="button" className="erp-action primary" disabled={busy} onClick={() => setBookingInvoicePreview({ row, invoice: relatedBookingInvoice })}>عرض الفاتورة</button>
          {Number(relatedBookingInvoice.total || 0) - bookingPaidAmount(relatedBookingInvoice) > 0.009 && <button type="button" className="erp-action secondary" disabled={busy} onClick={() => openBookingPayment(row,"module-06")}>تسجيل عربون / تحصيل</button>}
        </>}
        {!["حضر","منتهي","ملغي","لم يحضر"].includes(String(row.status || "")) && <button type="button" className="erp-action secondary" disabled={busy} onClick={() => void markBookingAttended(row)}>تسجيل الحضور</button>}
        {!["منتهي","ملغي","لم يحضر"].includes(String(row.status || "")) && <button type="button" className="erp-action secondary" disabled={busy} onClick={() => void markBookingNoShow(row)}>لم يحضر</button>}
        {!["منتهي","ملغي","لم يحضر"].includes(String(row.status || "")) && <button type="button" className="erp-action primary" disabled={busy} onClick={() => void completeBooking(row)}>إنهاء الحجز</button>}
        {!["ملغي","منتهي"].includes(String(row.status || "")) && <button type="button" className="erp-action secondary" disabled={busy} onClick={() => { openEdit(row); setForm((current) => ({ ...current, status: "مؤجل" })); }}>تأجيل / تغيير الموعد</button>}
        {!["ملغي","منتهي"].includes(String(row.status || "")) && <button type="button" className="erp-action danger" disabled={busy} onClick={() => void cancelBooking(row)}>{isRealEstateViewing ? "إلغاء المعاينة" : "إلغاء واسترداد"}</button>}
      </>}
      {isPackageManagementModule && <button type="button" className="erp-action primary" disabled={busy || !isPackageAvailable(row)} onClick={() => openBookingPackageSale(row)}>بيع الباقة</button>}
      {isBookingSystem && activeModuleDef.key === "module-11" && !row.invoiceId && <button type="button" className="erp-action primary" disabled={busy} onClick={() => void createSubscriptionInvoice(row)}>إصدار فاتورة الاشتراك</button>}
      {isBookingSystem && activeModuleDef.key === "module-11" && Boolean(row.invoiceId) && <button type="button" className="erp-action primary" disabled={busy || ["نشط","مستهلك","ملغي"].includes(String(row.status || ""))} onClick={() => openBookingPayment(row,"module-11")}>تحصيل الاشتراك</button>}
      {isBookingSystem && activeModuleDef.key === "module-11" && !["ملغي","مستهلك"].includes(String(row.status || "")) && <button type="button" className="erp-action danger" disabled={busy} onClick={() => void cancelSubscription(row)}>إلغاء الاشتراك واسترداد</button>}
      {selected.key === "shipping" && activeModuleDef.key === "module-02" && <button type="button" className="erp-action secondary" disabled={busy} onClick={() => openEdit(row)}>تفاصيل وسجل الحركة</button>}{getSpecializedWorkflowActions(selected.key, activeModuleDef.key, row).map((action) => <button key={action.label} type="button" className="erp-action primary" disabled={busy} onClick={() => void runWorkflowAction(row, action)}>{action.label}</button>)}{getSpecializedWorkflowNextStep(selected.key, activeModuleDef.key, row) && <button type="button" className="erp-action primary" disabled={busy} onClick={() => openNextWorkflowStep(row)}>{getSpecializedWorkflowNextStep(selected.key, activeModuleDef.key, row)?.label}</button>}{selected.key === "clothing-commerce" && activeModuleDef.key === "module-02" && <button type="button" className="erp-action primary" disabled={busy || snapshot.items.some((item) => String(item.code || "").trim() === String(row.code || "").trim())} onClick={() => void syncClothingProductToCatalog(row)}>{snapshot.items.some((item) => String(item.code || "").trim() === String(row.code || "").trim()) ? "موجود في المخزون الرئيسي" : "ربط الصنف بالمخزون والفواتير"}</button>}{selected.key === "driving-school" && activeModuleDef.key === "module-10" && <button type="button" className="erp-action primary" disabled={busy} onClick={() => setCertificateToPrint(row)}>عرض الشهادة</button>}{selected.key === "restaurant" && ["module-04","module-05"].includes(activeModuleDef.key) && <button type="button" className="erp-action primary" disabled={busy} onClick={() => setOrderToPrint(row)}>طباعة الإيصال</button>}{selected.key === "restaurant" && activeModuleDef.key === "module-06" && <button type="button" className="erp-action primary" disabled={busy} onClick={() => setKitchenToPrint(row)}>طباعة تذكرة</button>}{isBookingSystem && isTeacherBookingDomain && activeModuleDef.key === "module-03" ? <select className="erp-action secondary" aria-label={"إجراء الطالب " + String(row.name || "")} defaultValue="" onChange={(event) => { const action = event.currentTarget.value; event.currentTarget.value = ""; if (action === "edit") openEdit(row); else if (action === "delete") void remove(row); else if (action === "subscriptions") setStudentRecordDetail({ student: row, section: "subscriptions" }); else if (action === "payments") setStudentRecordDetail({ student: row, section: "payments" }); }}><option value="" disabled>إجراء</option><option value="edit">تعديل</option><option value="delete">حذف</option><option value="subscriptions">اشتراكات الطالب</option><option value="payments">مدفوعات</option></select> : !bookingReadOnlyModule && <><button type="button" className="erp-action secondary" disabled={busy} onClick={() => openEdit(row)}>تعديل</button> <button type="button" className="erp-action danger" disabled={busy} onClick={() => void remove(row)}>حذف</button></>}</td></tr>; }) : <tr><td colSpan={7} className="erp-empty">لا توجد سجلات في هذا القسم حتى الآن.</td></tr>}</tbody></table></div>
      {isPackageManagementModule && <section className="erp-panel">
        <div className="erp-panel-heading"><h3>سجل المشتركين</h3><span className="erp-muted">{(allData[dataSystemKey]?.["module-11"] || []).filter((item) => !item.branchId || String(item.branchId) === selectedBookingBranchId).length} اشتراك</span></div>
        <div className="erp-table-wrap"><table className="erp-table"><thead><tr><th>العميل</th><th>الباقة</th><th>بداية الاشتراك</th><th>نهاية الاشتراك</th><th>المتبقي</th><th>الحالة</th><th>الفاتورة</th></tr></thead><tbody>
          {(allData[dataSystemKey]?.["module-11"] || []).filter((item) => !item.branchId || String(item.branchId) === selectedBookingBranchId).map((item) => <tr key={item.id}><td>{String(item.customer || "—")}</td><td>{String(item.package || item.name || "—")}</td><td>{String(item.startDate || "—")}</td><td>{String(item.endDate || "—")}</td><td>{Number(item.remainingSessions || 0)} / {Number(item.totalSessions || 0)}</td><td>{!String(item.startDate || "") ? "مسودة" : item.endDate && String(item.endDate) < today() ? "منتهي" : String(item.startDate) > today() ? "قائمة انتظار" : "نشط"}</td><td>{String(item.invoiceCode || item.invoiceId || "—")}</td></tr>)}
          {!(allData[dataSystemKey]?.["module-11"] || []).filter((item) => !item.branchId || String(item.branchId) === selectedBookingBranchId).length && <tr><td colSpan={7} className="erp-empty">لا يوجد مشتركون مسجلون بعد.</td></tr>}
        </tbody></table></div>
      </section>}
      {selected.key === "restaurant" && kitchenToPrint && <section className="biz-kitchen-print-panel">
        <style>{`@media print{@page{size:80mm auto;margin:4mm}body *{visibility:hidden!important}.biz-kitchen-ticket,.biz-kitchen-ticket *{visibility:visible!important}.biz-kitchen-ticket{position:absolute!important;inset:0 auto auto 0!important;width:72mm!important;padding:4mm!important;background:#fff!important;color:#111!important;box-shadow:none!important}}`}</style>
        <div className="erp-form-actions no-print"><button type="button" className="erp-action primary" onClick={() => void printDocument()}>طباعة تذكرة المطبخ 80 مم</button><button type="button" className="erp-action secondary" onClick={() => setKitchenToPrint(null)}>إغلاق</button></div>
        <article className="biz-kitchen-ticket" dir="rtl"><h2>تذكرة تجهيز المطبخ</h2><p><b>رقم الطلب:</b> {String(kitchenToPrint.orderNo || "—")}</p><p><b>رقم التذكرة:</b> {String(kitchenToPrint.ticketNo || "—")}</p><hr /><table><thead><tr><th>الصنف</th><th>الكمية</th></tr></thead><tbody>{(Array.isArray(kitchenToPrint.lines) ? kitchenToPrint.lines as Array<{itemName:string;quantity:number}> : [{itemName:String(kitchenToPrint.itemName || "—"),quantity:Number(kitchenToPrint.quantity || 0)}]).map((line,index) => <tr key={index}><td>{line.itemName}</td><td>{line.quantity}</td></tr>)}</tbody></table><p><b>ملاحظات:</b> {String(kitchenToPrint.notes || "—")}</p><h3>{String(kitchenToPrint.priority || "عادي")}</h3></article>
      </section>}
      {selected.key === "restaurant" && orderToPrint && <section className="biz-order-print-panel">
        <style>{`
          @media print {
            @page { size: 80mm auto; margin: 4mm; }
            body * { visibility: hidden !important; }
            .biz-order-receipt, .biz-order-receipt * { visibility: visible !important; }
            .biz-order-receipt { position: absolute !important; inset: 0 auto auto 0 !important; width: 72mm !important; padding: 4mm !important; background: #fff !important; color: #111 !important; box-shadow: none !important; }
            .biz-order-receipt h2 { color: #111 !important; }
          }
        `}</style>
        <div className="erp-form-actions no-print">
          <button type="button" className="erp-action primary" onClick={() => void printDocument()}>طباعة إيصال 80 مم</button>
          <button type="button" className="erp-action secondary" onClick={() => setOrderToPrint(null)}>إغلاق</button>
        </div>
        <article className="biz-order-receipt" dir="rtl">
          <h2>إيصال مطعم</h2>
          <p><b>رقم الطلب:</b> {String(orderToPrint.orderNo || "—")}</p>
          <p><b>النوع:</b> {activeModuleDef.key === "module-05" ? "توصيل" : "داخل المطعم"}</p>
          {activeModuleDef.key === "module-04" ? <p><b>الطاولة:</b> {String(orderToPrint.tableNo || "—")}</p> : <><p><b>العميل:</b> {String(orderToPrint.customer || "—")}</p><p><b>الهاتف:</b> {String(orderToPrint.phone || "—")}</p><p><b>العنوان:</b> {String(orderToPrint.address || "—")}</p></>}
          <hr />
          <table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>{(Array.isArray(orderToPrint.lines) ? orderToPrint.lines as Array<{itemName:string;quantity:number;unitPrice:number}> : [{itemName:String(orderToPrint.itemName || "—"),quantity:Number(orderToPrint.quantity || 0),unitPrice:Number(orderToPrint.unitPrice || 0)}]).map((line,index) => <tr key={index}><td>{line.itemName}</td><td>{line.quantity}</td><td>{line.unitPrice.toLocaleString("ar-EG")}</td><td>{(line.quantity * line.unitPrice).toLocaleString("ar-EG")}</td></tr>)}</tbody></table>
          <p><b>الخصم:</b> {Number(orderToPrint.discount || 0).toLocaleString("ar-EG")} {currencyLabel}</p>
          {activeModuleDef.key === "module-05" && <p><b>التوصيل:</b> {Number(orderToPrint.deliveryFee || 0).toLocaleString("ar-EG")} {currencyLabel}</p>}
          <hr />
          <h3>الإجمالي: {Number(orderToPrint.total || 0).toLocaleString("ar-EG")} {currencyLabel}</h3>
          <p><b>المدفوع:</b> {Number(orderToPrint.paid || 0).toLocaleString("ar-EG")} {currencyLabel}</p>
          <p><b>المتبقي:</b> {Math.max(0,Number(orderToPrint.total || 0)-Number(orderToPrint.paid || 0)).toLocaleString("ar-EG")} {currencyLabel}</p>
          <p><b>الحالة:</b> {String(orderToPrint.status || "جديد")}</p>
          <small>{String(orderToPrint.date || "")}</small>
        </article>
      </section>}
      {selected.key === "driving-school" && activeModuleDef.key === "module-10" && certificateToPrint && <section className="biz-certificate-panel">
        <style>{`
          .biz-certificate-print{box-sizing:border-box;min-height:620px;border:10px double #b08b35;padding:42px 54px;background:#fff;color:#17233b;text-align:center;display:flex;flex-direction:column;justify-content:space-between;gap:20px}
          .biz-certificate-print h1{font-size:34px;margin:12px 0;color:#8a6824}
          .biz-certificate-print h2{font-size:30px;margin:8px 0;border-bottom:1px solid #d8c99f;padding:12px}
          .biz-certificate-print p{font-size:18px;line-height:1.9;margin:8px 0}
          .biz-certificate-meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;text-align:right;border:1px solid #e5dcc5;padding:18px}
          .biz-certificate-meta div{padding:5px}
          .biz-certificate-footer{display:flex;justify-content:space-between;gap:24px;text-align:center;margin-top:30px}
          @media print{@page{size:A4 landscape;margin:12mm}body *{visibility:hidden!important}.biz-certificate-print,.biz-certificate-print *{visibility:visible!important}.biz-certificate-print{position:absolute!important;inset:0!important;width:100%!important;min-height:0!important;box-shadow:none!important}.biz-certificate-actions{display:none!important}}
        `}</style>
        <div className="biz-certificate-actions erp-form-actions">
          <button type="button" className="erp-action primary" onClick={() => void printDocument()}>طباعة الشهادة</button>
          <button type="button" className="erp-action secondary" onClick={() => void saveDocumentPdf()}>حفظ PDF</button>
          <button type="button" className="erp-action secondary" onClick={() => setCertificateToPrint(null)}>إغلاق</button>
        </div>
        <article className="biz-certificate-print" dir="rtl">
          <header><small>RRR · نظام إدارة مدارس تعليم القيادة</small><h1>شهادة إتمام تدريب</h1><p>تشهد إدارة المدرسة بأن المتدرب/ة</p><h2>{String(certificateToPrint.trainee || "—")}</h2></header>
          <section className="biz-certificate-meta">
            <div><b>رقم الشهادة:</b> {String(certificateToPrint.certificateNo || "—")}</div>
            <div><b>رقم الهوية:</b> {String(certificateToPrint.nationalId || "—")}</div>
            <div><b>برنامج التدريب:</b> {String(certificateToPrint.program || "—")}</div>
            <div><b>ساعات التدريب:</b> {String(certificateToPrint.hours || "—")}</div>
            <div><b>المدرب:</b> {String(certificateToPrint.instructor || "—")}</div>
            <div><b>النتيجة:</b> {String(certificateToPrint.result || "—")}</div>
            <div><b>تاريخ الإتمام:</b> {String(certificateToPrint.completionDate || "—")}</div>
            <div><b>تاريخ الإصدار:</b> {String(certificateToPrint.issuedAt || "—")}</div>
          </section>
          <footer className="biz-certificate-footer"><div><b>جهة الإصدار</b><p>{String(certificateToPrint.issuedBy || "—")}</p></div><div><b>التوقيع والختم</b><p>________________________</p></div></footer>
        </article>
      </section>}
      {studentRecordDetail && <ErpModal
        title={studentRecordDetail.section === "subscriptions" ? "اشتراكات الطالب" : "مدفوعات الطالب"}
        description={String(studentRecordDetail.student.name || "الطالب") + (studentRecordDetail.student.phone ? " · " + String(studentRecordDetail.student.phone) : "")}
        onClose={() => setStudentRecordDetail(null)}
        wide
      >
        {studentRecordDetail.section === "subscriptions" ? <>
          <div className="erp-summary-grid">
            <article className="erp-summary"><small>عدد الاشتراكات</small><strong>{studentDetailSubscriptions.length}</strong></article>
            <article className="erp-summary"><small>الاشتراكات النشطة</small><strong>{studentDetailSubscriptions.filter((item) => ["نشط","مدفوع جزئيًا"].includes(String(item.status || ""))).length}</strong></article>
            <article className="erp-summary"><small>إجمالي قيمة الاشتراكات</small><strong>{studentDetailSubscriptions.reduce((sum, item) => sum + Number(item.price || 0), 0).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          </div>
          <div className="erp-table-wrap"><table className="erp-table">
            <thead><tr><th>رقم الاشتراك</th><th>الباقة</th><th>الخدمة</th><th>البداية</th><th>النهاية</th><th>الجلسات</th><th>القيمة</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
            <tbody>
              {studentDetailSubscriptions.map((subscription) => <tr key={subscription.id}>
                <td>{String(subscription.subscriptionNo || subscription.id)}</td>
                <td>{String(subscription.package || subscription.name || "—")}</td>
                <td>{String(subscription.service || "كل الخدمات")}</td>
                <td>{String(subscription.startDate || "—")}</td>
                <td>{String(subscription.endDate || "—")}</td>
                <td>{Number(subscription.remainingSessions || 0)} / {Number(subscription.totalSessions || 0)}</td>
                <td>{Number(subscription.price || 0).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</td>
                <td>{(() => { const start = String(subscription.startDate || ""); const end = String(subscription.endDate || ""); return !start ? "مسودة" : end && end < today() ? "منتهي" : start > today() ? "قائمة انتظار" : "نشط"; })()}</td>
                <td>
                  {!subscription.invoiceId && <button type="button" className="erp-action primary" disabled={busy} onClick={() => void createSubscriptionInvoice(subscription)}>إصدار الفاتورة</button>}
                  {Boolean(subscription.invoiceId) && <button type="button" className="erp-action secondary" disabled={busy || ["نشط","مستهلك","ملغي"].includes(String(subscription.status || ""))} onClick={() => { setStudentRecordDetail(null); openBookingPayment(subscription,"module-11"); }}>تحصيل الاشتراك</button>}
                  {!["ملغي","مستهلك"].includes(String(subscription.status || "")) && <button type="button" className="erp-action danger" disabled={busy} onClick={() => void cancelSubscription(subscription)}>إلغاء الاشتراك</button>}
                </td>
              </tr>)}
              {!studentDetailSubscriptions.length && <tr><td colSpan={9} className="erp-empty">لا توجد اشتراكات مسجلة لهذا الطالب.</td></tr>}
            </tbody>
          </table></div>
          <p className="erp-muted">إضافة الاشتراكات وبيع الباقات متاح من صفحة الباقات التعليمية، وسيظهر الاشتراك هنا تلقائيًا تحت اسم الطالب.</p>
        </> : <>
          {studentDetailFeeInvoice && <section className="erp-panel">
            <h3>رسوم تسجيل الطالب</h3>
            <div className="erp-summary-grid">
              <article className="erp-summary"><small>إجمالي الرسوم</small><strong>{Number(studentDetailFeeInvoice.total || 0).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
              <article className="erp-summary"><small>المدفوع</small><strong>{bookingPaidAmount(studentDetailFeeInvoice).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
              <article className="erp-summary"><small>المتبقي</small><strong>{Math.max(0,Number(studentDetailFeeInvoice.total || 0)-bookingPaidAmount(studentDetailFeeInvoice)).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
            </div>
            {Number(studentDetailFeeInvoice.total || 0)-bookingPaidAmount(studentDetailFeeInvoice) > 0.009 && <button type="button" className="erp-action primary" disabled={busy} onClick={() => {
              const target = { ...studentRecordDetail.student, invoiceId: studentDetailFeeInvoice.id, studentFeeInvoiceId: studentDetailFeeInvoice.id };
              setStudentRecordDetail(null);
              openBookingPayment(target,"student-fee");
            }}>تحصيل رسوم الطالب</button>}
          </section>}
          <div className="erp-summary-grid">
            <article className="erp-summary"><small>عدد عمليات الدفع</small><strong>{studentDetailPayments.length}</strong></article>
            <article className="erp-summary"><small>إجمالي المدفوعات</small><strong>{studentDetailPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</strong></article>
          </div>
          <div className="erp-table-wrap"><table className="erp-table">
            <thead><tr><th>تاريخ الدفع</th><th>رقم الحجز / الاشتراك</th><th>نوع الدفعة</th><th>المبلغ</th><th>طريقة الدفع</th><th>الحساب المستلم</th><th>مرجع السند</th></tr></thead>
            <tbody>
              {studentDetailPayments.map((payment) => <tr key={payment.id}>
                <td>{String(payment.date || String(payment.createdAt || "").slice(0,10) || "—")}</td>
                <td>{String(payment.bookingNo || "—")}</td>
                <td>{String(payment.kind || "—")}</td>
                <td>{Number(payment.amount || 0).toLocaleString("ar-EG",{maximumFractionDigits:2})} {currencyLabel}</td>
                <td>{String(payment.method || "—")}</td>
                <td>{String(payment.account || "—")}</td>
                <td>{String(payment.reference || "—")}</td>
              </tr>)}
              {!studentDetailPayments.length && <tr><td colSpan={7} className="erp-empty">لا توجد مدفوعات مسجلة لهذا الطالب.</td></tr>}
            </tbody>
          </table></div>
        </>}
      </ErpModal>}

      {bookingCustomerCreateOpen && <ErpModal title={"إضافة " + bookingProfile.customerLabel + " جديد"} description="سيُحفظ الحساب في قائمة العملاء المشتركة ويظهر في المبيعات وجميع صفحات الحجوزات." onClose={() => { if (!busy) setBookingCustomerCreateOpen(false); }}>
        <div className="erp-form-grid">
          <label className="erp-field"><span>اسم العميل / الفريق</span><input autoFocus value={bookingCustomerCreateName} onChange={(event) => setBookingCustomerCreateName(event.target.value)} /></label>
          <label className="erp-field"><span>رقم الهاتف</span><input type="tel" value={bookingCustomerCreatePhone} onChange={(event) => setBookingCustomerCreatePhone(event.target.value)} /></label>
        </div>
        <div className="erp-form-actions"><button type="button" className="erp-action secondary" disabled={busy} onClick={() => setBookingCustomerCreateOpen(false)}>إلغاء</button><button type="button" className="erp-action primary" disabled={busy || !bookingCustomerCreateName.trim()} onClick={() => void saveBookingNewCustomer()}>حفظ واختيار العميل</button></div>
      </ErpModal>}
      <p className="erp-muted">عدد السجلات: {filteredRows.length} · الحفظ محلي أولًا ثم المزامنة عند توفر الاتصال.</p>
    </section>}
    {!activeModuleDef && <section className="erp-panel"><h2>ابدأ باختيار قسم</h2><p className="erp-muted">اختر أحد الأقسام بالأعلى لعرض السجلات وإضافة البيانات وتعديلها وحذفها.</p></section>}
  </div>;
}
