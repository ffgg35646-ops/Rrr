"use client";

import Link from "next/link";

export default function SignupPage() {
  return (
    <div className="login-screen" dir="rtl">
      <section className="login-card auth-card" style={{ maxWidth: 520, margin: "8vh auto", padding: 28 }}>
        <div className="login-brand"><div className="login-mark">س</div><div><strong>السيستم</strong><small>إدارة حسابات المستخدمين</small></div></div>
        <h1>إنشاء الحسابات متاح للإدارة فقط</h1>
        <p className="login-help">لا يوجد تسجيل ذاتي للمستخدمين. اطلب من مالك المنشأة أو مدير النظام إنشاء حسابك وتحديد صلاحياتك، ثم سجّل الدخول ببيانات الحساب.</p>
        <Link className="primary login-submit" href="/" style={{ display: "block", textAlign: "center", textDecoration: "none" }}>العودة لتسجيل الدخول</Link>
      </section>
    </div>
  );
}
