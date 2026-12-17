"use client";

import { useEffect, useState } from "react";

const field: React.CSSProperties = { width: "100%", padding: "12px 14px", border: "1px solid #d5deea", borderRadius: 9, background: "#fff", color: "#14263d", direction: "ltr", textAlign: "left" };
const button: React.CSSProperties = { border: 0, borderRadius: 10, padding: "11px 17px", background: "#173653", color: "#fff", fontWeight: 700, cursor: "pointer" };

export default function GmailSettingsPage() {
  const [token, setToken] = useState("");
  const [gmailUser, setGmailUser] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("rrr-owner-admin-token") || "";
    setToken(saved);
    if (!saved) { setError(true); setMessage("سجّل دخولك إلى لوحة المالك أولًا، ثم افتح إعدادات Gmail."); return; }
    void fetch("/api/owner-admin/settings", { headers: { Authorization: "Bearer " + saved } })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "تعذر تحميل الإعدادات."); setGmailUser(data.gmailUser || ""); setConfigured(Boolean(data.gmailConfigured)); })
      .catch(reason => { setError(true); setMessage(reason instanceof Error ? reason.message : "تعذر تحميل الإعدادات."); });
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/owner-admin/settings", { method: "PUT", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ gmailUser, gmailAppPassword: appPassword }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "تعذر حفظ إعدادات Gmail.");
      setConfigured(Boolean(data.gmailConfigured)); setAppPassword(""); setMessage("تم حفظ إعدادات Gmail بشكل مشفر داخل قاعدة بيانات النظام.");
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : "تعذر حفظ إعدادات Gmail."); }
    finally { setBusy(false); }
  }

  async function test() {
    setBusy(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/owner-admin/settings", { method: "POST", headers: { Authorization: "Bearer " + token } });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "فشل اختبار Gmail.");
      setMessage(data.message || "اتصال Gmail ناجح.");
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : "فشل اختبار Gmail."); }
    finally { setBusy(false); }
  }

  return <main dir="rtl" style={{ minHeight: "100vh", padding: 24, background: "#f3f6fa", color: "#182b43", fontFamily: "Tahoma,Arial,sans-serif" }}>
    <section style={{ maxWidth: 720, margin: "35px auto", background: "#fff", border: "1px solid #e4eaf1", borderRadius: 16, padding: 24, display: "grid", gap: 16 }}>
      <div><h1 style={{ margin: "0 0 8px" }}>إعدادات Gmail</h1><p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>أدخل بريد Gmail وكلمة مرور التطبيقات من داخل لوحة المالك. تُحفظ كلمة المرور مشفرة في قاعدة بيانات النظام ولا تظهر بعد الحفظ.</p></div>
      <form onSubmit={save} style={{ display: "grid", gap: 12 }}>
        <label style={{ display: "grid", gap: 6 }}>عنوان Gmail<input style={field} type="email" autoComplete="email" placeholder="name@gmail.com" value={gmailUser} onChange={event => setGmailUser(event.target.value)} required /></label>
        <label style={{ display: "grid", gap: 6 }}>Google App Password<input style={field} type="password" autoComplete="new-password" placeholder={configured ? "اتركها فارغة للاحتفاظ بكلمة المرور الحالية" : "أدخل كلمة مرور التطبيقات المكونة من 16 حرفًا"} value={appPassword} onChange={event => setAppPassword(event.target.value)} required={!configured} /></label>
        <small style={{ color: "#667085" }}>أنشئ App Password من إعدادات أمان حساب Google بعد تفعيل التحقق بخطوتين. لا تستخدم كلمة مرور Gmail العادية.</small>
        <button style={button} disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ إعدادات Gmail"}</button>
      </form>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ color: configured ? "#067647" : "#b54708", fontWeight: 700 }}>{configured ? "إعدادات Gmail محفوظة" : "لم يتم إعداد Gmail بعد"}</span>
        <button type="button" style={{ ...button, background: "#eaf0f6", color: "#173653" }} disabled={busy || !configured} onClick={() => void test()}>اختبار اتصال Gmail</button>
        <a href="/admin" style={{ color: "#175cd3", fontWeight: 700 }}>العودة إلى لوحة المالك</a>
      </div>
      {message && <p role="status" style={{ margin: 0, color: error ? "#b42318" : "#067647", lineHeight: 1.8 }}>{message}</p>}
    </section>
  </main>;
}
