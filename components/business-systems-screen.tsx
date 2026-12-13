"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { ShopSnapshot } from "@/lib/shop-data";

type Field = { key: string; label: string; type?: string; options?: string[] };
type Module = { key: string; label: string };
type System = { key: string; name: string; english: string; description: string; modules: Module[]; fields: Field[]; note?: string };
type RecordRow = Record<string, unknown> & { id: string };

const moduleNames = (labels: string[]): Module[] => labels.map((label, index) => ({
  key: "module-" + String(index + 1).padStart(2, "0"),
  label
}));

const systems: System[] = [
  { key: "clinic", name: "نظام إدارة العيادات", english: "Clinic Management", description: "إدارة المرضى والزيارات والخدمات الطبية ومواعيد الأطباء.", modules: moduleNames(["لوحة تحكم العيادة","المرضى والملفات الطبية","الأطباء والتخصصات","حجز المواعيد والاستقبال","الكشف والتشخيص","الروشتات الطبية","التحاليل والأشعة","الفواتير والتحصيل","التأمين الطبي","التقارير الطبية والمالية"]), fields: [{key:"code",label:"كود الملف"},{key:"name",label:"اسم المريض"},{key:"phone",label:"الهاتف",type:"tel"},{key:"date",label:"التاريخ",type:"date"},{key:"doctor",label:"الطبيب"},{key:"specialty",label:"التخصص"},{key:"service",label:"الخدمة"},{key:"amount",label:"القيمة",type:"number"},{key:"status",label:"الحالة",options:["جديد","مؤكد","تم","ملغي","مدفوع","غير مدفوع"]},{key:"notes",label:"ملاحظات"}] },
  { key: "pharmacy", name: "نظام إدارة الصيدليات", english: "Pharmacy Management", description: "إدارة الأدوية والمخزون والمبيعات والمشتريات والصلاحية.", modules: moduleNames(["لوحة تحكم الصيدلية","الأدوية والتصنيفات","الباركود والبيع السريع","المخزون والتشغيلات","تواريخ الصلاحية والتنبيهات","المشتريات والموردون","المرتجعات","الوصفات الطبية","الخزينة والحسابات","تقارير المبيعات والأرباح"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الدواء/الصنف"},{key:"barcode",label:"الباركود"},{key:"category",label:"التصنيف"},{key:"quantity",label:"الكمية",type:"number"},{key:"expiry",label:"تاريخ الصلاحية",type:"date"},{key:"cost",label:"سعر التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"supplier",label:"المورد"},{key:"status",label:"الحالة",options:["متاح","قارب على الانتهاء","منتهي","موقوف"]}] },
  { key: "gym", name: "نظام إدارة الجيمات", english: "Gym Management", description: "إدارة الأعضاء والاشتراكات والمدربين والحضور والخدمات.", modules: moduleNames(["لوحة تحكم الجيم","الأعضاء والاشتراكات","الباقات والأسعار","تجديد وتجميد الاشتراكات","الحضور والانصراف","المدربون والجداول","برامج التدريب","القياسات والمتابعة","المبيعات والخدمات","الخزينة والتقارير"]), fields: [{key:"code",label:"كود العضوية"},{key:"name",label:"اسم العضو"},{key:"phone",label:"الهاتف",type:"tel"},{key:"plan",label:"الباقة"},{key:"trainer",label:"المدرب"},{key:"startDate",label:"بداية الاشتراك",type:"date"},{key:"endDate",label:"نهاية الاشتراك",type:"date"},{key:"amount",label:"قيمة الاشتراك",type:"number"},{key:"status",label:"الحالة",options:["نشط","موقوف","مجمد","منتهي"]}] },
  { key: "real-estate", name: "نظام إدارة العقارات", english: "Real Estate Management", description: "إدارة العقارات والوحدات والملاك والعملاء والإيجارات والبيع.", modules: moduleNames(["لوحة العقارات","العقارات والوحدات","الملاك والعملاء","عقود الإيجار والبيع","الأقساط والتحصيل","العمولات والوسطاء","الصيانة والبلاغات","المصروفات والإيرادات","المستندات والمرفقات","تقارير الإشغال والتحصيل"]), fields: [{key:"code",label:"كود العقار/العقد"},{key:"name",label:"اسم العميل/المالك"},{key:"phone",label:"الهاتف",type:"tel"},{key:"property",label:"العقار"},{key:"unit",label:"رقم الوحدة"},{key:"contractDate",label:"تاريخ العقد",type:"date"},{key:"dueDate",label:"موعد الاستحقاق",type:"date"},{key:"amount",label:"القيمة",type:"number"},{key:"status",label:"الحالة",options:["متاح","مؤجر","مباع","نشط","منتهي","متأخر"]}] },
  { key: "computer-shop", name: "نظام إدارة محلات الكمبيوتر", english: "Computer Shop Management", description: "إدارة أجهزة الكمبيوتر وقطع الغيار والتجميعات والمبيعات والضمان.", modules: moduleNames(["لوحة المحل","الأجهزة وقطع الكمبيوتر","التجميعات والمكونات","الأرقام التسلسلية","المخزون والباركود","المبيعات والمشتريات","الضمان والصيانة","طلبات الصيانة","الموردون والعملاء","الأرباح والتقارير"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم الجهاز/القطعة"},{key:"serial",label:"الرقم التسلسلي"},{key:"category",label:"التصنيف"},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"warrantyEnd",label:"نهاية الضمان",type:"date"},{key:"customer",label:"العميل"},{key:"status",label:"الحالة",options:["متاح","مباع","تحت الصيانة","داخل الضمان","خارج الضمان"]}] },
  { key: "law-office", name: "نظام إدارة مكاتب المحاماة", english: "Law Office Management", description: "إدارة الموكلين والقضايا والجلسات والمستندات والأتعاب.", modules: moduleNames(["لوحة المكتب","الموكلون والعملاء","القضايا والملفات","المحاكم والدوائر","الجلسات والمواعيد","المهام والتكليفات","المحامون وفريق العمل","المستندات والمذكرات","الأتعاب والمصروفات","التنبيهات والتقارير"]), fields: [{key:"caseNo",label:"رقم القضية"},{key:"name",label:"اسم الموكل"},{key:"phone",label:"الهاتف",type:"tel"},{key:"court",label:"المحكمة"},{key:"caseType",label:"نوع القضية"},{key:"lawyer",label:"المحامي المسؤول"},{key:"nextSession",label:"الجلسة القادمة",type:"date"},{key:"amount",label:"الأتعاب/المصروفات",type:"number"},{key:"status",label:"الحالة",options:["جديدة","منظورة","مؤجلة","تم الحكم","مغلقة"]}] },
  { key: "spare-parts", name: "نظام إدارة قطع الغيار", english: "Spare Parts Management", description: "إدارة قطع الغيار وأرقامها وتوافقها مع الموديلات والمخازن.", modules: moduleNames(["لوحة قطع الغيار","الأصناف وأرقام القطع","الماركات والموديلات","توافق القطع مع المركبات","المخازن والرفوف","الباركود والجرد","المبيعات والمشتريات","الموردون والعملاء","المرتجعات والضمان","تقارير الحركة والأرباح"]), fields: [{key:"code",label:"كود الصنف"},{key:"name",label:"اسم قطعة الغيار"},{key:"partNo",label:"رقم القطعة"},{key:"brand",label:"الماركة"},{key:"vehicle",label:"السيارة/الموديل"},{key:"shelf",label:"المخزن/الرف"},{key:"quantity",label:"الكمية",type:"number"},{key:"cost",label:"التكلفة",type:"number"},{key:"price",label:"سعر البيع",type:"number"},{key:"status",label:"الحالة",options:["متاح","غير متاح","محجوز","مرتجع"]}] },
  { key: "salon", name: "نظام إدارة صالونات الحلاقة", english: "Salon & Barbershop Management", description: "إدارة الحجوزات والعملاء والحلاقين والخدمات والعمولات.", modules: moduleNames(["لوحة الصالون","العملاء وسجل الزيارات","الحجوزات والمواعيد","الحلاقون والموظفون","الخدمات والأسعار","الطوابير وتنظيم الدور","العمولات والمكافآت","الباقات والاشتراكات","المبيعات والمصروفات","تقارير الأداء والإيرادات"]), fields: [{key:"name",label:"اسم العميل"},{key:"phone",label:"الهاتف",type:"tel"},{key:"service",label:"الخدمة"},{key:"employee",label:"الحلاق/الموظف"},{key:"date",label:"التاريخ",type:"date"},{key:"time",label:"الوقت",type:"time"},{key:"duration",label:"المدة بالدقائق",type:"number"},{key:"amount",label:"السعر",type:"number"},{key:"status",label:"الحالة",options:["محجوز","مؤكد","تم","لم يحضر","ملغي"]}] },
  { key: "flight-booking", name: "نظام إدارة حجز الطيران", english: "Flight Booking Management", description: "إدارة طلبات السفر والمسافرين والحجوزات والتذاكر ومتابعتها.", note: "إدارة ملفات العملاء والحجوزات تعمل دون إنترنت. البحث الحي عن الرحلات وتأكيد المقاعد وإصدار التذاكر يتطلب اتصالًا بمزود حجز أو شركة طيران.", modules: moduleNames(["لوحة الحجوزات","العملاء والمسافرون","طلبات وعروض السفر","الحجوزات ومسارات الرحلات","بيانات التذاكر","التعديلات والإلغاءات","المدفوعات والعمولات","الموردون وشركات الطيران","ملفات السفر والمستندات","تقارير الحجوزات والمبيعات"]), fields: [{key:"bookingNo",label:"رقم الحجز"},{key:"passenger",label:"اسم المسافر"},{key:"phone",label:"الهاتف",type:"tel"},{key:"route",label:"مسار الرحلة"},{key:"travelDate",label:"تاريخ السفر",type:"date"},{key:"airline",label:"شركة الطيران"},{key:"ticketNo",label:"رقم التذكرة"},{key:"amount",label:"القيمة",type:"number"},{key:"status",label:"الحالة",options:["طلب جديد","عرض سعر","مؤكد","صدر","ملغي","مسترد"]}] },
  { key: "driving-school", name: "نظام إدارة مدارس تعليم القيادة", english: "Driving School Management", description: "إدارة المتدربين والمدربين والمركبات والدروس والاختبارات.", modules: moduleNames(["لوحة المدرسة","المتدربون والتسجيل","المدربون","المركبات والفحص","جدولة الدروس العملية","الدروس النظرية","الحضور وساعات التدريب","الاختبارات والتقييم","الرسوم والمدفوعات","التقارير وشهادات الإتمام"]), fields: [{key:"code",label:"كود المتدرب"},{key:"name",label:"اسم المتدرب"},{key:"phone",label:"الهاتف",type:"tel"},{key:"instructor",label:"المدرب"},{key:"vehicle",label:"المركبة"},{key:"lessonDate",label:"تاريخ الدرس",type:"date"},{key:"hours",label:"ساعات التدريب",type:"number"},{key:"amount",label:"الرسوم",type:"number"},{key:"status",label:"الحالة",options:["مسجل","قيد التدريب","جاهز للاختبار","ناجح","راسب","مكتمل"]}] }
];

const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "biz-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const today = () => new Date().toLocaleDateString("en-CA");
type Props = { page: string; snapshot: ShopSnapshot; onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>; onNavigate: (page: string) => void };

export default function BusinessSystemsScreen({ page, snapshot, onCommit, onNavigate }: Props) {
  const selected = systems.find((system) => system.name === page);
  const [activeModule, setActiveModule] = useState("");
  const [editing, setEditing] = useState<RecordRow | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const preferences = snapshot.systemSettings?.preferences || {};
  const allData = preferences.businessSystems && typeof preferences.businessSystems === "object"
    ? preferences.businessSystems as Record<string, Record<string, RecordRow[]>>
    : {};
  const module = selected?.modules.find((item) => item.key === activeModule);
  const rows = selected && module && Array.isArray(allData[selected.key]?.[module.key]) ? allData[selected.key][module.key] : [];
  const filteredRows = useMemo(() => rows.filter((row) => !query || Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query.toLowerCase()))), [rows, query]);
  const setValue = (key: string, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const openNew = () => { setEditing(null); setForm({ date: today(), travelDate: today(), lessonDate: today(), startDate: today(), contractDate: today() }); setMessage(""); };
  const openEdit = (row: RecordRow) => { setEditing(row); setForm(Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value ?? "")]))); setMessage(""); };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !module) return;
    const firstField = selected.fields[0];
    if (firstField && !String(form[firstField.key] || "").trim()) { setMessage("أدخل " + firstField.label + " أولًا."); return; }
    setBusy(true); setMessage("");
    try {
      const values = Object.fromEntries(selected.fields.map((field) => [field.key, field.type === "number" ? Number(form[field.key] || 0) : String(form[field.key] || "")]));
      await onCommit("business.record.save", { systemKey: selected.key, moduleKey: module.key, record: { ...values, id: editing?.id || makeId(), createdAt: editing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() } });
      setForm({}); setEditing(null); setMessage("تم حفظ السجل محليًا، وسيتم إدراجه في المزامنة تلقائيًا.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حفظ السجل."); }
    finally { setBusy(false); }
  };
  const remove = async (row: RecordRow) => {
    if (!selected || !module || !window.confirm("هل تريد حذف هذا السجل؟")) return;
    setBusy(true); setMessage("");
    try { await onCommit("business.record.delete", { systemKey: selected.key, moduleKey: module.key, recordId: row.id }); setMessage("تم حذف السجل."); if (editing?.id === row.id) { setEditing(null); setForm({}); } }
    catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حذف السجل."); }
    finally { setBusy(false); }
  };

  if (!selected) return <div className="erp-workspace">
    <section className="erp-panel"><div className="erp-page-title"><div><span>RRR BUSINESS SUITE</span><h2>الأنظمة المتخصصة</h2></div><small>منصة واحدة لإدارة أنشطة متعددة</small></div><p className="erp-muted">اختر النشاط لبدء تسجيل بياناته. كل نشاط وقسم يحتفظ بسجلاته بصورة مستقلة داخل قاعدة بيانات RRR المحلية.</p></section>
    <div className="erp-summary-grid">{systems.map((system) => <article className="erp-panel" key={system.key}><div className="erp-page-title"><div><span>{system.english}</span><h2>{system.name}</h2></div><b>{system.modules.length} أقسام</b></div><p className="erp-muted">{system.description}</p><button type="button" className="erp-action primary" onClick={() => { setActiveModule(""); onNavigate(system.name); }}>فتح النظام</button></article>)}</div>
  </div>;

  return <div className="erp-workspace">
    <section className="erp-panel"><div className="erp-page-title"><div><span>{selected.english}</span><h1>{selected.name}</h1></div><button type="button" className="erp-action secondary" onClick={() => onNavigate("دليل الأنظمة")}>دليل الأنظمة</button></div><p className="erp-muted">{selected.description}</p>{selected.note && <p className="erp-message">{selected.note}</p>}</section>
    <section className="erp-panel"><h2>أقسام النظام</h2><div className="erp-tabs">{selected.modules.map((item) => <button type="button" key={item.key} className={"erp-tab " + (activeModule === item.key ? "active" : "")} onClick={() => { setActiveModule(item.key); setEditing(null); setForm({}); setQuery(""); setMessage(""); }}>{item.label} <small>({(allData[selected.key]?.[item.key] || []).length})</small></button>)}</div></section>
    {module && <section className="erp-panel">
      <div className="erp-page-title"><div><span>{selected.english}</span><h2>{module.label}</h2></div><button type="button" className="erp-action primary" onClick={openNew}>إضافة سجل جديد</button></div>
      {message && <div className="erp-message" role="status">{message}</div>}
      <label className="erp-field"><span>بحث داخل السجلات</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالاسم أو الرقم أو الحالة..." /></label>
      {(editing || Object.keys(form).length > 0) && <form className="erp-form-grid" onSubmit={save}>
        {selected.fields.map((field) => <label className="erp-field" key={field.key}><span>{field.label}</span>{field.options ? <select value={form[field.key] || ""} onChange={(event) => setValue(field.key, event.target.value)}><option value="">اختر</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select> : <input type={field.type || "text"} value={form[field.key] || ""} onChange={(event) => setValue(field.key, event.target.value)} required={field.key === selected.fields[0]?.key} />}</label>)}
        <div className="erp-form-actions"><button className="erp-action primary" disabled={busy}>{editing ? "حفظ التعديلات" : "حفظ السجل"}</button><button type="button" className="erp-action secondary" disabled={busy} onClick={() => { setEditing(null); setForm({}); }}>إلغاء</button></div>
      </form>}
      <div className="erp-table-wrap"><table className="erp-table"><thead><tr>{selected.fields.slice(0, 6).map((field) => <th key={field.key}>{field.label}</th>)}<th>الإجراءات</th></tr></thead><tbody>{filteredRows.length ? filteredRows.map((row) => <tr key={row.id}>{selected.fields.slice(0, 6).map((field) => <td key={field.key}>{String(row[field.key] ?? "—")}</td>)}<td><button type="button" className="erp-action secondary" disabled={busy} onClick={() => openEdit(row)}>تعديل</button> <button type="button" className="erp-action danger" disabled={busy} onClick={() => void remove(row)}>حذف</button></td></tr>) : <tr><td colSpan={7} className="erp-empty">لا توجد سجلات في هذا القسم حتى الآن.</td></tr>}</tbody></table></div>
      <p className="erp-muted">عدد السجلات: {filteredRows.length} · الحفظ محلي أولًا ثم المزامنة عند توفر الاتصال.</p>
    </section>}
    {!module && <section className="erp-panel"><h2>ابدأ باختيار قسم</h2><p className="erp-muted">اختر أحد الأقسام بالأعلى لعرض السجلات وإضافة البيانات وتعديلها وحذفها.</p></section>}
  </div>;
}
