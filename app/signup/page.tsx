"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export default function SignupPage() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, fullName, phone, password })
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء الحساب.");
      setCreated(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إنشاء الحساب.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen" dir="rtl">
      <form className="login-card auth-card" onSubmit={handleSubmit} style={{ maxWidth: 520, margin: "6vh auto", padding: 28 }}>
        <div className="login-brand"><div className="login-mark">س</div><div><strong>السيستم</strong><small>إنشاء حساب مدير</small></div></div>
        {created ? (
          <>
            <h1>تم إنشاء حساب المدير</h1>
            <p className="login-help">حسابك أصبح حساب مدير مستقل. يمكنك الآن تسجيل الدخول من تبويب الأدمن، وبعد الدخول تستطيع إنشاء حسابات المستخدمين التابعين لك من لوحة الإدارة.</p>
            <Link className="primary login-submit" href="/" style={{ display: "block", textAlign: "center", textDecoration: "none" }}>الانتقال لتسجيل الدخول</Link>
          </>
        ) : (
          <>
            <h1>إنشاء حساب جديد</h1>
            <p className="login-help">أنشئ حساب نشاطك لتدخل كمدير. بعد تسجيل الدخول، يمكنك إنشاء حسابات المستخدمين والموظفين وإدارة صلاحياتهم من داخل النظام.</p>
            <label className="field">اسم المدير
              <input className="login-input" value={fullName} onChange={event => setFullName(event.target.value)} maxLength={120} autoComplete="name" />
            </label>
            <label className="field">اسم المستخدم
              <input className="login-input" value={username} onChange={event => setUsername(event.target.value)} minLength={3} maxLength={80} autoComplete="username" required />
            </label>
            <label className="field">البريد الإلكتروني (اختياري)
              <input className="login-input" type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} autoComplete="email" />
            </label>
            <label className="field">رقم الهاتف (اختياري)
              <input className="login-input" value={phone} onChange={event => setPhone(event.target.value)} maxLength={40} autoComplete="tel" />
            </label>
            <label className="field">كلمة المرور
              <input className="login-input" type="password" value={password} onChange={event => setPassword(event.target.value)} minLength={10} maxLength={256} autoComplete="new-password" required />
            </label>
            <label className="field">تأكيد كلمة المرور
              <input className="login-input" type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} minLength={10} maxLength={256} autoComplete="new-password" required />
            </label>
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className="primary login-submit" disabled={busy}>{busy ? "جارٍ إنشاء حساب المدير..." : "إنشاء حساب المدير"}</button>
            <div className="login-foot">لديك حساب بالفعل؟ <Link href="/">تسجيل الدخول</Link></div>
          </>
        )}
      </form>
    </div>
  );
}
