"use client";

import { useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setMessage(""); setBusy(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إرسال الطلب.");
      setMessage(data.message || "راجع بريدك الإلكتروني لمعرفة الخطوة التالية.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تنفيذ الطلب الآن، يمكنك المحاولة لاحقًا.");
    } finally { setBusy(false); }
  }

  return <div className="login-screen">
    <main className="login-card auth-card">
      <div className="login-brand"><div className="login-mark">س</div><div><strong>السيستم</strong><small>استعادة الوصول إلى حسابك</small></div></div>
      <div className="auth-step">استعادة الحساب · 01</div>
      <h1>نسيت كلمة المرور؟</h1>
      <p className="login-help">أدخل البريد الإلكتروني المرتبط بحسابك. سنرسل رابطًا آمنًا لإعادة تعيين كلمة المرور إلى Gmail.</p>
      <form onSubmit={submit}>
        <label className="field">البريد الإلكتروني
          <input className="login-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required />
        </label>
        {error && <div className="login-error" role="alert">{error}</div>}
        {message && <div className="login-success auth-notice" role="status">{message}</div>}
        <button className="primary login-submit" disabled={busy}>{busy ? "جارٍ إرسال الطلب..." : "إرسال رابط الاستعادة"}</button>
      </form>
      <div className="auth-links"><Link href="/">العودة لتسجيل الدخول</Link><Link href="/signup">إنشاء حساب جديد</Link></div>
      <div className="login-foot">الرابط صالح لمدة 30 دقيقة ويستخدم مرة واحدة.</div>
    </main>
  </div>;
}
