"use client";

import type { ReactNode } from "react";

type Props = { page: string; onNavigate: (page: string) => void };

const systems: Array<{ name: string; english: string; description: string; modules: string[]; note?: string }> = [
  { name: "نظام إدارة العيادات", english: "Clinic Management", description: "إدارة المرضى والزيارات والخدمات الطبية ومواعيد الأطباء.", modules: ["لوحة تحكم العيادة", "المرضى والملفات الطبية", "الأطباء والتخصصات", "حجز المواعيد والاستقبال", "الكشف والتشخيص", "الروشتات الطبية", "التحاليل والأشعة", "الفواتير والتحصيل", "التأمين الطبي", "التقارير الطبية والمالية"] },
  { name: "نظام إدارة الصيدليات", english: "Pharmacy Management", description: "إدارة الأدوية والمخزون والمبيعات والمشتريات والصلاحية.", modules: ["لوحة تحكم الصيدلية", "الأدوية والتصنيفات", "الباركود والبيع السريع", "المخزون والتشغيلات", "تواريخ الصلاحية والتنبيهات", "المشتريات والموردون", "المرتجعات", "الوصفات الطبية", "الخزينة والحسابات", "تقارير المبيعات والأرباح"] },
  { name: "نظام إدارة الجيمات", english: "Gym Management", description: "إدارة الأعضاء والاشتراكات والمدربين والحضور والخدمات.", modules: ["لوحة تحكم الجيم", "الأعضاء والاشتراكات", "الباقات والأسعار", "تجديد وتجميد الاشتراكات", "الحضور والانصراف", "المدربون والجداول", "برامج التدريب", "القياسات والمتابعة", "المبيعات والخدمات", "الخزينة والتقارير"] },
  { name: "نظام إدارة العقارات", english: "Real Estate Management", description: "إدارة العقارات والوحدات والملاك والعملاء والإيجارات والبيع.", modules: ["لوحة العقارات", "العقارات والوحدات", "الملاك والعملاء", "عقود الإيجار والبيع", "الأقساط والتحصيل", "العمولات والوسطاء", "الصيانة والبلاغات", "المصروفات والإيرادات", "المستندات والمرفقات", "تقارير الإشغال والتحصيل"] },
  { name: "نظام إدارة محلات الكمبيوتر", english: "Computer Shop Management", description: "إدارة أجهزة الكمبيوتر وقطع الغيار والتجميعات والمبيعات والضمان.", modules: ["لوحة المحل", "الأجهزة وقطع الكمبيوتر", "التجميعات والمكونات", "الأرقام التسلسلية", "المخزون والباركود", "المبيعات والمشتريات", "الضمان والصيانة", "طلبات الصيانة", "الموردون والعملاء", "الأرباح والتقارير"] },
  { name: "نظام إدارة مكاتب المحاماة", english: "Law Office Management", description: "إدارة الموكلين والقضايا والجلسات والمستندات والأتعاب.", modules: ["لوحة المكتب", "الموكلون والعملاء", "القضايا والملفات", "المحاكم والدوائر", "الجلسات والمواعيد", "المهام والتكليفات", "المحامون وفريق العمل", "المستندات والمذكرات", "الأتعاب والمصروفات", "التنبيهات والتقارير"] },
  { name: "نظام إدارة قطع الغيار", english: "Spare Parts Management", description: "إدارة قطع الغيار وأرقامها وتوافقها مع الموديلات والمخازن.", modules: ["لوحة قطع الغيار", "الأصناف وأرقام القطع", "الماركات والموديلات", "توافق القطع مع المركبات", "المخازن والرفوف", "الباركود والجرد", "المبيعات والمشتريات", "الموردون والعملاء", "المرتجعات والضمان", "تقارير الحركة والأرباح"] },
  { name: "نظام إدارة صالونات الحلاقة", english: "Salon & Barbershop Management", description: "إدارة الحجوزات والعملاء والحلاقين والخدمات والعمولات.", modules: ["لوحة الصالون", "العملاء وسجل الزيارات", "الحجوزات والمواعيد", "الحلاقون والموظفون", "الخدمات والأسعار", "الطوابير وتنظيم الدور", "العمولات والمكافآت", "الباقات والاشتراكات", "المبيعات والمصروفات", "تقارير الأداء والإيرادات"] },
  { name: "نظام إدارة حجز الطيران", english: "Flight Booking Management", description: "إدارة طلبات السفر والمسافرين والحجوزات والتذاكر ومتابعتها.", note: "إدارة ملفات العملاء والحجوزات تعمل محليًا؛ البحث الحي عن الرحلات وتأكيد المقاعد وإصدار التذاكر يتطلب اتصالًا بمزود حجز أو شركة طيران.", modules: ["لوحة الحجوزات", "العملاء والمسافرون", "طلبات وعروض السفر", "الحجوزات ومسارات الرحلات", "بيانات التذاكر", "التعديلات والإلغاءات", "المدفوعات والعمولات", "الموردون وشركات الطيران", "ملفات السفر والمستندات", "تقارير الحجوزات والمبيعات"] },
  { name: "نظام إدارة مدارس تعليم القيادة", english: "Driving School Management", description: "إدارة المتدربين والمدربين والمركبات والدروس والاختبارات.", modules: ["لوحة المدرسة", "المتدربون والتسجيل", "المدربون", "المركبات والفحص", "جدولة الدروس العملية", "الدروس النظرية", "الحضور وساعات التدريب", "الاختبارات والتقييم", "الرسوم والمدفوعات", "التقارير وشهادات الإتمام"] }
];

function SystemCard({ system, onOpen }: { system: typeof systems[number]; onOpen: () => void }) {
  return <article className="erp-panel">
    <div className="erp-page-title">
      <div><span>{system.english}</span><h2>{system.name}</h2></div>
      <span className="erp-muted">{system.modules.length} أقسام</span>
    </div>
    <p className="erp-muted">{system.description}</p>
    <button type="button" className="erp-action primary" onClick={onOpen}>فتح النظام</button>
  </article>;
}

export default function BusinessSystemsScreen({ page, onNavigate }: Props) {
  const selected = systems.find((system) => system.name === page);
  if (!selected) {
    return <div className="erp-workspace">
      <section className="erp-panel">
        <div className="erp-page-title"><div><span>RRR BUSINESS SUITE</span><h2>الأنظمة المتخصصة</h2></div><small>منصة واحدة لإدارة أنشطة متعددة</small></div>
        <p className="erp-muted">اختر النشاط لعرض أقسامه. تظل بيانات كل نشاط منفصلة منطقيًا عن أنشطة المؤسسات الأخرى، مع الاستفادة من خدمات RRR المشتركة.</p>
      </section>
      <div className="erp-summary-grid">
        {systems.map((system) => <SystemCard key={system.name} system={system} onOpen={() => onNavigate(system.name)} />)}
      </div>
    </div>;
  }
  return <div className="erp-workspace">
    <section className="erp-panel">
      <div className="erp-page-title"><div><span>{selected.english}</span><h2>{selected.name}</h2></div><button type="button" className="erp-action secondary" onClick={() => onNavigate("دليل الأنظمة")}>العودة لدليل الأنظمة</button></div>
      <p className="erp-muted">{selected.description}</p>
      {selected.note && <p className="erp-muted">{selected.note}</p>}
    </section>
    <section className="erp-panel">
      <h2>أقسام النظام</h2>
      <div className="erp-summary-grid">
        {selected.modules.map((module, index) => <article className="erp-summary" key={module}><small>القسم {index + 1}</small><b>{module}</b></article>)}
      </div>
    </section>
    <section className="erp-panel">
      <h2>حالة التجهيز</h2>
      <p className="erp-muted">تم تسجيل هذا النشاط داخل منصة RRR وإضافة هيكل أقسامه. شاشات الإدخال والتشغيل وقواعد البيانات الخاصة بهذا النشاط تُنفذ وتُختبر على مراحل؛ لا تعتبر الأقسام المعروضة هنا وظائف تشغيلية مكتملة بعد.</p>
    </section>
  </div>;
}
