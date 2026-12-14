"use client";

import { useState, type CSSProperties } from "react";

type SyncDirection = "from-other" | "send-to-other";
type Props = {
  desktop: boolean;
  linked: boolean;
  online: boolean;
  pendingCount: number;
  message: string;
  busy: boolean;
  onSync: (direction?: SyncDirection) => Promise<void>;
};

const panel: CSSProperties = {
  background: "#fff",
  border: "1px solid #e1e7ef",
  borderRadius: 14,
  padding: 20,
  display: "grid",
  gap: 16
};

const button: CSSProperties = {
  border: "1px solid #d0d7e2",
  borderRadius: 9,
  padding: "13px 16px",
  background: "#10213f",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
  minHeight: 46
};

export default function SyncManagementScreen({
  desktop, linked, online, pendingCount, message, busy, onSync
}: Props) {
  const [requested, setRequested] = useState<SyncDirection | null>(null);
  const firstLabel = desktop ? "تحديث بيانات Windows من الويب" : "تحديث بيانات الويب من Windows";
  const secondLabel = desktop ? "إرسال بيانات Windows إلى الويب" : "إرسال بيانات الويب إلى Windows";
  const canSync = !desktop || linked;

  async function run(direction: SyncDirection) {
    if (busy || !canSync) return;
    setRequested(direction);
    try {
      await onSync(direction);
    } finally {
      setRequested(null);
    }
  }

  return (
    <section dir="rtl" style={{ display: "grid", gap: 16, color: "#172b46" }}>
      <header style={{ ...panel, background: "#f8fafc" }}>
        <div>
          <h1 style={{ margin: "0 0 8px", fontSize: 24 }}>مركز المزامنة والتحديثات</h1>
          <p style={{ margin: 0, color: "#5b687a", lineHeight: 1.9 }}>
            من هنا تقدر تبادل بيانات الموقع وبرنامج Windows يدويًا. كل ضغطة تشغّل مزامنة ثنائية الاتجاه: إرسال العمليات المحفوظة على هذا الجهاز ثم استقبال تغييرات الطرف الآخر، من غير استبدال قاعدة بيانات كاملة.
          </p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
            <small style={{ color: "#667085" }}>اتصال هذا الجهاز</small>
            <b style={{ display: "block", marginTop: 6, color: online ? "#067647" : "#b42318" }}>{online ? "متصل بالإنترنت" : "أوفلاين"}</b>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
            <small style={{ color: "#667085" }}>الجهاز المقابل</small>
            <b style={{ display: "block", marginTop: 6 }}>{desktop ? (linked ? "مرتبط بحساب الموقع" : "غير مرتبط") : "حالة Windows تظهر بعد الفحص"}</b>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
            <small style={{ color: "#667085" }}>عمليات محلية تنتظر الإرسال</small>
            <b style={{ display: "block", marginTop: 6 }}>{pendingCount}</b>
          </div>
        </div>
      </header>

      <div style={{ ...panel }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>تحديث البيانات يدويًا</h2>
        <p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>
          {desktop
            ? "استخدم الأزرار لاستقبال تغييرات الموقع أو إرسال تغييرات هذا البرنامج. المزامنة الفعلية تجمع الاتجاهين في دورة واحدة."
            : "استخدم الأزرار لإرسال تغييرات الموقع إلى Windows أو استقبال آخر تغييرات Windows التي وصلت إلى السحابة. إذا كان Windows مفتوحًا ومتصلًا، يستقبل تحديثات الموقع تلقائيًا أيضًا."}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
          <button type="button" disabled={busy || !canSync} onClick={() => void run("from-other")} style={{ ...button, opacity: busy || !canSync ? 0.55 : 1 }}>
            {requested === "from-other" ? "جارٍ المزامنة..." : firstLabel}
          </button>
          <button type="button" disabled={busy || !canSync} onClick={() => void run("send-to-other")} style={{ ...button, background: "#fff", color: "#10213f", opacity: busy || !canSync ? 0.55 : 1 }}>
            {requested === "send-to-other" ? "جارٍ المزامنة..." : secondLabel}
          </button>
        </div>
        {!canSync && (
          <p style={{ margin: 0, color: "#b54708", lineHeight: 1.8 }}>
            اربط برنامج Windows بحساب الموقع أولًا من صفحة «ربط الجهاز والمزامنة». بعد الربط ستعمل الأزرار هنا.
          </p>
        )}
        {!online && (
          <p style={{ margin: 0, padding: 12, borderRadius: 9, background: "#fff7ed", color: "#9a3412", lineHeight: 1.8 }}>
            الجهاز أوفلاين: تقدر تضغط الزر لحفظ طلب المزامنة محليًا. لن تنتقل البيانات بين الأجهزة دون إنترنت، وسيبدأ التنفيذ تلقائيًا عند عودة الاتصال.
          </p>
        )}
      </div>

      <div style={panel} role="status" aria-live="polite">
        <h2 style={{ margin: 0, fontSize: 18 }}>حالة آخر عملية</h2>
        <p style={{ margin: 0, lineHeight: 1.9, color: "#475467" }}>{message}</p>
        {pendingCount > 0 && <b style={{ color: "#b54708" }}>{pendingCount} عملية محلية ما زالت تنتظر الإرسال.</b>}
        {busy && <small style={{ color: "#175cd3" }}>جارٍ تنفيذ المزامنة...</small>}
      </div>

      <div style={{ ...panel, background: "#f8fafc" }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>مهم بخصوص وضع أوفلاين</h2>
        <p style={{ margin: 0, color: "#5b687a", lineHeight: 1.9 }}>
          الصفحة والأزرار تظل متاحة بدون إنترنت، وكل جهاز يحتفظ بتعديلاته محليًا. لكن لا يمكن لجهاز أوفلاين قراءة تغييرات الجهاز الآخر لحظيًا؛ عند عودة الاتصال تُرفع العمليات المعلقة ثم تُسحب التغييرات الجديدة مع الحفاظ على بيانات الطرفين.
        </p>
      </div>
    </section>
  );
}
