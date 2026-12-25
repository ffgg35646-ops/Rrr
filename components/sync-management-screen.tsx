"use client";

import { useState, type CSSProperties } from "react";

export type SyncModeName = "manual" | "auto-web" | "auto-windows";
export type SyncSide = "web" | "windows";

type Props = {
  side: SyncSide;
  linked: boolean;
  online: boolean;
  pendingCount: number;
  message: string;
  busy: boolean;
  loading: boolean;
  mode: SyncModeName;
  isOwner: boolean;
  intervalSeconds: 10 | 60;
  onManualSync: () => Promise<void>;
  onSetMode: (mode: SyncModeName, intervalSeconds: 10 | 60) => Promise<void>;
};

const panel: CSSProperties = {
  background: "#fff",
  border: "1px solid #e1e7ef",
  borderRadius: 14,
  padding: 20,
  display: "grid",
  gap: 14
};

const button: CSSProperties = {
  border: "1px solid #d0d7e2",
  borderRadius: 9,
  padding: "12px 16px",
  background: "#10213f",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
  minHeight: 44
};

export default function SyncManagementScreen({
  side, linked, online, pendingCount, message, busy, loading,
  mode, isOwner, intervalSeconds, onManualSync, onSetMode
}: Props) {
  const [changing, setChanging] = useState(false);
  const ownMode: SyncModeName = side === "web" ? "auto-web" : "auto-windows";
  const ownedElsewhere = mode !== "manual" && !isOwner;
  const manualEnabled = mode === "manual" && !busy && !loading && linked && online;
  const autoEnabled = (mode === "manual" || isOwner) && !changing && !loading && linked && online;
  const ownerLabel = mode === "auto-web" ? "الموقع" : mode === "auto-windows" ? "برنامج Windows" : "لا يوجد";

  async function toggleAutomatic() {
    if (!autoEnabled) return;
    setChanging(true);
    try {
      await onSetMode(isOwner ? "manual" : ownMode, intervalSeconds);
    } finally {
      setChanging(false);
    }
  }

  async function changeInterval(value: 10 | 60) {
    if (!isOwner || changing) return;
    setChanging(true);
    try {
      await onSetMode(ownMode, value);
    } finally {
      setChanging(false);
    }
  }

  return (
    <section dir="rtl" style={{ display: "grid", gap: 16, color: "#172b46" }}>
      <header style={{ ...panel, background: "#f8fafc" }}>
        <div>
          <h2 style={{ margin: "0 0 8px", fontSize: 19 }}>حالة المزامنة</h2>
          <p style={{ margin: 0, color: "#5b687a", lineHeight: 1.9 }}>
            اختر طريقة واحدة للمزامنة بين الموقع وبرنامج Windows. الوضع اليدوي يحتاج ضغطة في كل مرة. الوضع التلقائي يجعل هذا الجهاز هو المسؤول عن دورة المزامنة الكاملة، بينما يستقبل الجهاز الآخر التغييرات ويرسل عملياته المحفوظة دون تشغيل دورة مزامنة كاملة ثانية.
          </p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10 }}>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
            <small style={{ color: "#667085" }}>اتصال هذا الجهاز</small>
            <b style={{ display: "block", marginTop: 6, color: online ? "#067647" : "#b42318" }}>{online ? "متصل بالإنترنت" : "أوفلاين"}</b>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
            <small style={{ color: "#667085" }}>مسؤول التحديث التلقائي</small>
            <b style={{ display: "block", marginTop: 6 }}>{ownerLabel}</b>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 13 }}>
            <small style={{ color: "#667085" }}>عمليات محلية معلقة</small>
            <b style={{ display: "block", marginTop: 6 }}>{pendingCount}</b>
          </div>
        </div>
      </header>

      <section style={panel}>
        <h2 style={{ margin: 0, fontSize: 18 }}>طريقة المزامنة</h2>
        {mode === "manual" ? (
          <div style={{ border: "1px solid #e2e8f0", borderRadius: 11, padding: 15, display: "grid", gap: 12 }}>
            <b>الوضع اليدوي مفعّل</b>
            <p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>
              لا تتم مزامنة البيانات بمجرد الحفظ. عند الضغط تصبح بيانات هذا الجهاز هي النسخة المعتمدة، وتُستبدل بها بيانات الطرف الآخر بالكامل، بما فيها مستخدمو الموظفين والمنتجات والفواتير والأرصدة. يظل حساب مالك الموقع/مدير النظام محفوظًا للدخول، كما يظل مدير Windows المحلي مستقلًا. لا تضغط إلا إذا كان هذا هو الجهاز الذي يحتوي على البيانات الصحيحة.
            </p>
            <button type="button" disabled={!manualEnabled} onClick={() => void onManualSync()} style={{ ...button, opacity: manualEnabled ? 1 : 0.5 }}>
              {busy ? "جارٍ الإرسال..." : !linked ? "اربط Windows بحساب الموقع أولًا" : !online ? "يلزم تشغيل الإنترنت" : side === "web" ? "تحديث بيانات Windows" : "تحديث بيانات الويب"}
            </button>
            <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 12, display: "grid", gap: 9 }}>
              <b>أو فعّل المزامنة التلقائية على هذا الجهاز</b>
              <p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>
                يعمل في الخلفية على هذا الجهاز فقط. الجهاز الآخر يصبح مستقبِلًا ويرسل عملياته المحفوظة دون بدء دورة مزامنة ثانية.
              </p>
              <label style={{ display: "flex", alignItems: "center", gap: 8, color: "#475467" }}>
                <span>الفحص كل</span>
                <select value={intervalSeconds} disabled={!autoEnabled || changing} onChange={event => void changeInterval(Number(event.target.value) === 10 ? 10 : 60)} style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: 8, background: "#fff" }}>
                  <option value={10}>10 ثوانٍ</option>
                  <option value={60}>دقيقة واحدة</option>
                </select>
              </label>
              <button type="button" disabled={!autoEnabled} onClick={() => void toggleAutomatic()} style={{ ...button, opacity: autoEnabled ? 1 : 0.5 }}>
                {changing ? "جارٍ التفعيل..." : "تفعيل التلقائي على هذا الجهاز"}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ border: "1px solid #067647", borderRadius: 11, padding: 15, display: "grid", gap: 10 }}>
            <b>{isOwner ? "التلقائي مفعّل على هذا الجهاز" : "التلقائي مفعّل على الجهاز الآخر"}</b>
            <p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>
              يعمل في الخلفية على {ownerLabel} فقط. هذا الجهاز {isOwner ? "يرسل النسخة المعتمدة" : "يستقبل التغييرات ويرسل عملياته المحفوظة"}، والطرف الآخر لا يبدأ دورة مزامنة كاملة ثانية.
            </p>
            {isOwner && (
              <>
                <label style={{ display: "flex", alignItems: "center", gap: 8, color: "#475467" }}>
                  <span>الفحص كل</span>
                  <select value={intervalSeconds} disabled={changing || loading} onChange={event => void changeInterval(Number(event.target.value) === 10 ? 10 : 60)} style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: 8, background: "#fff" }}>
                    <option value={10}>10 ثوانٍ</option>
                    <option value={60}>دقيقة واحدة</option>
                  </select>
                </label>
                <button type="button" disabled={!autoEnabled} onClick={() => void toggleAutomatic()} style={{ ...button, background: "#067647", opacity: autoEnabled ? 1 : 0.5 }}>
                  {changing ? "جارٍ الإيقاف..." : "إيقاف التلقائي والعودة للوضع اليدوي"}
                </button>
              </>
            )}
          </div>
        )}

        {loading && <p style={{ margin: 0, color: "#175cd3" }}>جارٍ قراءة إعدادات المزامنة المشتركة...</p>}
        {!linked && <p style={{ margin: 0, color: "#b54708", lineHeight: 1.8 }}>{side === "web" ? "برنامج Windows غير مربوط حاليًا بالموقع. أعد التحقق من كود التفعيل على Windows بعد تفعيله على الموقع." : "برنامج Windows غير مربوط حاليًا بحساب الموقع. أعد التحقق من الترخيص بعد تفعيل نفس الكود على الموقع."}</p>}
        {!online && <p style={{ margin: 0, color: "#b54708", lineHeight: 1.8 }}>هذا الجهاز أوفلاين. التعديلات محفوظة محليًا وتنتظر عودة الاتصال.</p>}
        {ownedElsewhere && <p style={{ margin: 0, color: "#475467", lineHeight: 1.8 }}>لا يمكن بدء دورة مزامنة ثانية أو تغيير الإعداد من هذا الجهاز؛ التحكم متاح فقط على {ownerLabel}.</p>}
        {isOwner && <p style={{ margin: 0, color: "#067647", lineHeight: 1.8 }}>اترك هذا الجهاز مفتوحًا ومتصلًا بالإنترنت ليواصل المزامنة في الخلفية. الجهاز الآخر يستقبل التحديثات ويرسل عملياته المحفوظة فقط.</p>}
      </section>

      <section style={panel} role="status" aria-live="polite">
        <h2 style={{ margin: 0, fontSize: 18 }}>حالة المزامنة</h2>
        <p style={{ margin: 0, lineHeight: 1.9, color: "#475467" }}>{message}</p>
        {pendingCount > 0 && <b style={{ color: "#b54708" }}>{pendingCount} عملية محلية ما زالت تنتظر الإرسال أو المراجعة.</b>}
        {busy && <small style={{ color: "#175cd3" }}>جارٍ تنفيذ المزامنة...</small>}
      </section>
    </section>
  );
}
