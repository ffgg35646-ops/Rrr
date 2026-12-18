"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LICENSE_SERVER_BASE_URL } from "@/lib/license-server";
import { localDb, type AuthSession } from "@/lib/local-db";

type RegisterResponse = {
  token?: string;
  user?: AuthSession["user"];
  offlineCredential?: AuthSession["offlineCredential"];
  verificationRequired?: boolean;
  message?: string;
  error?: string;
};

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [resendBusy, setResendBusy] = useState(false);
  const [desktopBlocked, setDesktopBlocked] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "rrrDesktop" in window) {
      setDesktopBlocked(true);
    }
  }, [router]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password !== confirmPassword) {
      setError("تأكيد كلمة المرور غير مطابق.");
      return;
    }
    if (!navigator.onLine) {
      setError("إنشاء حساب جديد يتطلب اتصالًا بالإنترنت.");
      return;
    }
    setBusy(true);
    try {
      const deviceId = (await localDb().kv.get("deviceId"))?.value;
      let response: Response;
      try {
        response = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fullName, username, phone, email, password, confirmPassword, deviceId })
        });
      } catch {
        throw new Error("تعذر الاتصال بموقع السيستم. تأكد من الإنترنت ورابط الموقع؛ لم يتم إرسال طلب إنشاء الحساب إلى الخادم.");
      }
      const data = await response.json().catch(() => ({})) as RegisterResponse;
      if (!response.ok) {
        if (response.status === 409) throw new Error(data.error || "اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل.");
        if (response.status === 429) throw new Error(data.error || "محاولات إنشاء الحساب كثيرة. انتظر قليلًا ثم حاول.");
        if (response.status >= 500) throw new Error(data.error || "وصلنا إلى موقع السيستم، لكن خدمة إنشاء الحساب بها عطل داخلي. راجع إعدادات قاعدة البيانات وسجلات السيرفر.");
        throw new Error(data.error || "تعذر إنشاء الحساب بسبب بيانات غير صحيحة.");
      }
      if (data.verificationRequired) {
        setVerificationEmail(email.trim().toLowerCase());
        setMessage(data.message || "تم إنشاء الحساب. راجع بريدك الإلكتروني لتأكيده.");
        setPassword("");
        setConfirmPassword("");
        return;
      }
      if (!data.token || !data.user || !data.offlineCredential) {
        throw new Error("استجابة إنشاء الحساب غير مكتملة. حاول مرة أخرى.");
      }
      const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential };
      await localDb().kv.put({ key: "auth", value: session });
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إنشاء الحساب الآن، يمكنك المحاولة لاحقًا.");
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!verificationEmail) return;
    setError(""); setMessage(""); setResendBusy(true);
    try {
      const response = await fetch("/api/auth/resend-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: verificationEmail }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إعادة إرسال الرسالة.");
      setMessage(data.message || "تم تنفيذ الطلب. راجع بريدك الإلكتروني.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(/failed to fetch|networkerror|fetch failed|econn|enotfound/i.test(message)
        ? "تعذر الاتصال بموقع السيستم لإعادة إرسال الرسالة. تحقق من الإنترنت ورابط الموقع."
        : message || "تعذر إعادة الإرسال الآن.");
    }
    finally { setResendBusy(false); }
  }

  if (desktopBlocked) return (
    <div className="login-screen" dir="rtl">
      <section className="login-card auth-card" style={{ maxWidth: 520, margin: "8vh auto", padding: 28 }}>
        <div className="login-brand"><div className="login-mark">س</div><div><strong>السيستم</strong><small>تفعيل تجربة 7 أيام</small></div></div>
        <h1>إنشاء حساب الموقع</h1>
        <p className="login-help">إنشاء الحساب يحتاج اتصالًا مباشرًا بموقع السيستم. افتح صفحة التسجيل في المتصفح لإكمال بياناتك وتأكيد بريدك الإلكتروني، ثم ارجع إلى برنامج Windows وسجّل الدخول بنفس الحساب.</p>
        <a className="primary login-submit" href={LICENSE_SERVER_BASE_URL + "/signup"} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center", textDecoration: "none" }}>فتح التسجيل في المتصفح</a>
        <Link className="auth-button-link" href="/">العودة لتسجيل الدخول</Link>
      </section>
    </div>
  );

  return (
    <div className="login-screen">
      <form className="login-card signup-card auth-card" onSubmit={submit}>
        <div className="login-brand">
          <div className="login-mark">س</div>
          <div><strong>السيستم</strong><small>نظام إدارة الأعمال</small></div>
        </div>
        <h1>إنشاء حساب جديد</h1>
        <p className="login-help">أدخل بياناتك لإنشاء حساب الموقع. ستحتاج إلى تأكيد بريدك الإلكتروني قبل تسجيل الدخول.</p>
        {!verificationEmail ? <>
        <label className="field">الاسم بالكامل
          <input className="login-input" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" maxLength={120} required />
        </label>
        <label className="field">اسم المستخدم
          <input className="login-input" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" minLength={3} maxLength={40} pattern="[A-Za-z0-9._-]+" required />
        </label>
        <label className="field">رقم الهاتف
          <input className="login-input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" inputMode="tel" maxLength={24} required />
        </label>
        <label className="field">البريد الإلكتروني
          <input className="login-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required />
        </label>
        <label className="field">كلمة المرور
          <input className="login-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
        </label>
        <label className="field">تأكيد كلمة المرور
          <input className="login-input" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} required />
        </label>

        </> : <section className="auth-complete">
          <span className="auth-mail-icon">✉</span>
          <b>تم حفظ بيانات الحساب</b>
          <p>أرسلنا رابط التفعيل إلى:</p>
          <strong className="auth-email-value">{verificationEmail}</strong>
          {message && <p className="auth-notice" role="status">{message}</p>}
          {error && <div className="login-error" role="alert">{error}</div>}
          <button className="primary login-submit" type="button" disabled={resendBusy} onClick={() => void resendVerification()}>
            {resendBusy ? "جارٍ إعادة الإرسال..." : "إعادة إرسال رابط التأكيد"}
          </button>
          <button className="secondary login-submit" type="button" onClick={() => { setVerificationEmail(""); setMessage(""); setError(""); }}>
            تعديل بيانات التسجيل
          </button>
          <Link className="auth-button-link" href="/verify-email">فتح صفحة تأكيد الحساب</Link>
        </section>}
        {!verificationEmail && error && <div className="login-error" role="alert" aria-live="assertive">{error}</div>}
        {!verificationEmail && message && <p className="auth-notice" role="status" aria-live="polite">{message}</p>}
        {!verificationEmail && <button className="primary login-submit" type="submit" disabled={busy}>
          {busy ? "جارٍ إنشاء الحساب..." : "إنشاء الحساب"}
        </button>}
        
        <div className="auth-links"><Link href="/">لدي حساب بالفعل</Link><Link href="/forgot-password">نسيت كلمة المرور؟</Link></div><div className="login-foot">يتطلب إنشاء الحساب اتصالًا بالإنترنت.</div>
      </form>
    </div>
  );
}
