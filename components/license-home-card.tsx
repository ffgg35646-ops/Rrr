"use client";

import { useState } from "react";
import { localDb, type AuthSession } from "@/lib/local-db";
import { licenseApiUrl } from "@/lib/license-server";

type Props = {
  status: "trial" | "active";
  platform: "web" | "windows";
  deviceId: string;
  trialEndsAt: string;
  linkStatus?: string;
  username: string;
  auth: AuthSession;
  onRetry: () => Promise<void>;
};

export default function LicenseHomeCard({ status, platform, deviceId, trialEndsAt, linkStatus, username, auth, onRetry }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  async function activate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setFeedback(""); setFailed(false);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const bearer = auth.deviceToken || auth.token;
      if (bearer) headers.Authorization = "Bearer " + bearer;
      const deviceSecret = platform === "windows"
        ? String((await localDb().kv.get("deviceSecret"))?.value || "")
        : "";
      const response = await fetch(licenseApiUrl("/api/license/redeem"), {
        method: "POST", headers,
        body: JSON.stringify({ code, deviceId, deviceSecret, platform, username })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تفعيل الجهاز.");
      setCode("");
      setFeedback(data.linked ? "اكتمل التفعيل والربط بين البرنامج والموقع. المزامنة أصبحت متاحة." : "تم تفعيل هذا الطرف. أدخل نفس الكود في الطرف الآخر لإكمال الربط وتشغيل المزامنة.");
      await onRetry();
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "تعذر تفعيل الجهاز.");
    } finally { setBusy(false); }
  }

  const date = trialEndsAt ? new Date(trialEndsAt).toLocaleString("ar-EG") : "يتم تحديدها بعد الاتصال بخادم التراخيص";
  return (
    <section dir="rtl" style={{ marginBottom: 20, padding: 20, borderRadius: 16, border: "1px solid " + (status === "active" ? "#a7dfc1" : "#e8d39b"), background: status === "active" ? "#f0fbf5" : "#fffaf0", color: "#26364b", display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <strong style={{ fontSize: 17 }}>{status === "active" ? "البرنامج مفعل مدى الحياة" : "فترة سماح مجانية لمدة 7 أيام"}</strong>
        <span style={{ borderRadius: 20, padding: "5px 11px", background: status === "active" ? "#d7f5e4" : "#ffedc2", color: status === "active" ? "#17633d" : "#805500", fontSize: 12, fontWeight: 700 }}>
          {status === "active" ? "ترخيص دائم" : "نسخة تجريبية"}
        </span>
      </div>
      {status === "trial" ? (
        <>
          <span style={{ fontSize: 13, lineHeight: 1.8 }}>استخدم البرنامج مجانًا خلال فترة التجربة. تنتهي الفترة: <b>{date}</b>. يمكنك إدخال كود المالك الآن لتفعيل البرنامج مدى الحياة.</span>
          <form onSubmit={activate} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 9 }}>
            <input value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/\s/g, "").slice(0, 40))} maxLength={40} required placeholder="أدخل كود التفعيل المكوّن من 40 حرفًا" aria-label="كود التفعيل" style={{ minWidth: 0, padding: 12, border: "1px solid #d6dce5", borderRadius: 9, direction: "ltr", letterSpacing: 1, fontFamily: "monospace" }} />
            <button type="submit" disabled={busy || code.length !== 40} style={{ border: 0, borderRadius: 9, padding: "0 18px", background: "#593ba6", color: "#fff", fontWeight: 700, opacity: busy || code.length !== 40 ? .55 : 1 }}>{busy ? "جارٍ التحقق..." : "تفعيل مدى الحياة"}</button>
          </form>
        </>
      ) : <span style={{ fontSize: 13 }}>{linkStatus === "linked" ? "تم تفعيل وربط البرنامج والموقع. الاتصال والمزامنة متاحان حسب إعدادات المزامنة." : linkStatus === "waiting_for_other_side" ? "هذا الطرف مفعل، وينتظر إدخال نفس الكود في الطرف الآخر لإكمال الربط. المزامنة ستبدأ بعد اكتمال الربط." : "تم تفعيل هذا الجهاز نهائيًا."}</span>}
      {feedback && <span role={failed ? "alert" : "status"} style={{ color: failed ? "#b42318" : "#17633d", fontSize: 13 }}>{feedback}</span>}
      <small style={{ color: "#778397" }}>يتم التحقق من كود التفعيل أونلاين وربطه بهوية هذا الجهاز.</small>
    </section>
  );
}
