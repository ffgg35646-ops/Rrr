"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function VerifyEmailPage() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [showResend, setShowResend] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("token") || "";
    setToken(value);
    setShowResend(!value);
    if (params.get("invalid") === "1") setError("رابط التأكيد غير صالح. افتح أحدث رسالة من Gmail أو اطلب رابطًا جديدًا.");
    else if (!value) setError("أدخل بريد الحساب لإرسال رابط تأكيد جديد، أو افتح رابط التأكيد الموجود في رسالة Gmail.");
  }, []);

  async function confirm() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "رابط التأكيد غير صالح أو منتهي الصلاحية.");
      setVerified(true); setMessage(data.message || "تم تأكيد البريد الإلكتروني بنجاح.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تأكيد البريد الآن.");
      setShowResend(true);
    } finally { setBusy(false); }
  }

  async function resend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إعادة إرسال رابط التأكيد.");
      setMessage(data.message || "تم تنفيذ الطلب. راجع بريدك الإلكتروني.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إعادة الإرسال الآن.");
    } finally { setBusy(false); }
  }

  return <div className="login-screen">
    <main className="login-card auth-card">
      <div className="login-brand"><div className="login-mark">س</div><div><strong>السيستم</strong><small>تفعيل حساب الموقع</small></div></div>
      <div className="auth-step">تأكيد البريد الإلكتروني · 01</div>
      <h1>{verified ? "تم تفعيل حسابك" : "تأكيد ملكية البريد الإلكتروني"}</h1>
      <p className="login-help">{verified ? "أصبح حسابك جاهزًا. يمكنك الآن تسجيل الدخول واستخدام النظام." : token ? "افتح رابط التأكيد من رسالة Gmail، ثم اضغط تأكيد الحساب. لن يتم تفعيل الحساب بمجرد معاينة الرسالة." : "لا يوجد رمز تأكيد في هذه الصفحة. اكتب بريد الحساب لإعادة إرسال رابط جديد من Gmail."}</p>
      {verified ? <div className="auth-complete"><span>✓</span><b>الحساب مؤكد</b><p>{message}</p><Link className="primary login-submit auth-button-link" href="/">الانتقال لتسجيل الدخول</Link></div> : <>
        {token && <button className="primary login-submit" disabled={busy} onClick={() => void confirm()}>{busy ? "جارٍ التأكيد..." : "تأكيد الحساب الآن"}</button>}
        {showResend && <form onSubmit={resend} className="auth-resend">
          <label className="field">البريد الإلكتروني للحساب
            <input className="login-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required />
          </label>
          <button className="secondary login-submit" disabled={busy}>{busy ? "جارٍ الإرسال..." : "إعادة إرسال رابط التأكيد"}</button>
        </form>}
        {error && <div className="login-error" role="alert">{error}</div>}
        {message && <div className="login-success auth-notice" role="status">{message}</div>}
      </>}
      <div className="auth-links"><Link href="/">تسجيل الدخول</Link><Link href="/signup">إنشاء حساب</Link></div>
      <div className="login-foot">رابط التأكيد صالح لمدة 30 دقيقة ويستخدم مرة واحدة.</div>
    </main>
  </div>;
}
