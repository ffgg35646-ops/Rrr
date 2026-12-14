"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage(""); setBusy(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تغيير كلمة المرور.");
      setDone(true); setMessage(data.message || "تم تغيير كلمة المرور بنجاح.");
      setPassword(""); setConfirmPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تغيير كلمة المرور الآن، يمكنك المحاولة لاحقًا.");
    } finally { setBusy(false); }
  }

  return <div className="login-screen">
    <main className="login-card auth-card">
      <div className="login-brand"><div className="login-mark">س</div><div><strong>السيستم</strong><small>حماية حسابك</small></div></div>
      <div className="auth-step">تأمين الحساب · 02</div>
      <h1>تعيين كلمة مرور جديدة</h1>
      <p className="login-help">اختر كلمة مرور قوية لا تقل عن 8 أحرف. رابط الاستعادة يستخدم مرة واحدة وينتهي بعد 30 دقيقة.</p>
      {done ? <div className="auth-complete"><span>✓</span><b>تم تحديث كلمة المرور</b><p>{message}</p><Link className="primary login-submit auth-button-link" href="/">الانتقال لتسجيل الدخول</Link></div> : <form onSubmit={submit}>
        <label className="field">كلمة المرور الجديدة
          <input className="login-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
        </label>
        <label className="field">تأكيد كلمة المرور
          <input className="login-input" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
        </label>
        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="primary login-submit" disabled={busy || !token}>{busy ? "جارٍ التحديث..." : "حفظ كلمة المرور الجديدة"}</button>
        {!token && <p className="login-error">رابط الاستعادة ناقص. اطلب رسالة جديدة.</p>}
      </form>}
      <div className="auth-links"><Link href="/forgot-password">طلب رابط جديد</Link><Link href="/">تسجيل الدخول</Link></div>
    </main>
  </div>;
}
