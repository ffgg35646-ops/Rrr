"use client";

import { useState } from "react";
import { getUserFacingError } from "@/lib/user-facing-error";
import { localDb, type AuthSession } from "@/lib/local-db";
import { licenseApiUrl } from "@/lib/license-server";

export type LicenseStatus = "checking" | "trial" | "active" | "activation_required" | "blocked" | "offline_unverified";
type Props = {
  status: LicenseStatus;
  platform: "web" | "windows";
  deviceId: string;
  username: string;
  auth: AuthSession;
  whatsapp: string;
  message: string;
  onRetry: () => Promise<void>;
};

const card: React.CSSProperties = {
  width: "min(520px, calc(100vw - 32px))",
  padding: 26,
  borderRadius: 16,
  background: "#fff",
  color: "#182b43",
  border: "1px solid #e2e8f0",
  boxShadow: "0 18px 55px rgba(0,0,0,.16)",
  display: "grid",
  gap: 14
};

export default function LicenseGate({ status, platform, deviceId, username, auth, whatsapp, message, onRetry }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function activate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const bearer = auth.deviceToken || auth.token;
      if (bearer) headers.Authorization = "Bearer " + bearer;
      const deviceSecret = platform === "windows"
        ? String((await localDb().kv.get("deviceSecret"))?.value || "")
        : "";
      const response = await fetch(licenseApiUrl("/api/license/redeem"), {
        method: "POST",
        headers,
        body: JSON.stringify({ code, deviceId, deviceSecret, platform, username })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تفعيل الجهاز.");
      setCode("");
      await onRetry();
    } catch (e) {
      setError(getUserFacingError(e, "تعذر تفعيل الجهاز."));
    } finally { setBusy(false); }
  }

  const contact = whatsapp ? "https://wa.me/" + whatsapp.replace(/\D/g, "") : "";

  return (
    <main dir="rtl" style={{ minHeight: "100vh", background: "#edf2f7", display: "grid", placeItems: "center", padding: 16, fontFamily: "Tahoma,Arial,sans-serif" }}>
      <section style={card}>
        <div style={{ width: 50, height: 50, display: "grid", placeItems: "center", borderRadius: 13, background: "#183b61", color: "#fff", fontWeight: 800, fontSize: 22 }}>R</div>
        <h1 style={{ margin: 0, fontSize: 23 }}>
          {status === "blocked" ? "تم إيقاف هذا الجهاز" :
            status === "offline_unverified" ? "يلزم الاتصال بالإنترنت" :
            status === "activation_required" ? "انتهت فترة التجربة" : "جارٍ التحقق من الترخيص"}
        </h1>
        <p style={{ margin: 0, lineHeight: 1.9, color: "#5e6e82" }}>
          {status === "blocked"
            ? "تم حظر هذا الجهاز من لوحة المالك. لن تتمكن من استخدام النظام أو مزامنته حتى يرفع المالك الحظر."
            : status === "offline_unverified"
              ? "يجب الاتصال بالإنترنت لأول تشغيل لتسجيل الجهاز وبدء فترة التجربة. بعد ذلك يمكن استخدام النظام أوفلاين ضمن صلاحية الجهاز المحفوظة."
              : status === "activation_required"
                ? "انتهت الأيام السبعة التجريبية. أدخل كود التفعيل الذي أنشأه مالك النظام للمتابعة."
                : "يتم التحقق من صلاحية الجهاز."}
        </p>
        {status === "activation_required" && (
          <form onSubmit={activate} style={{ display: "grid", gap: 10 }}>
            <label style={{ display: "grid", gap: 7, fontWeight: 700 }}>كود التفعيل
              <input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 40))} maxLength={40} required placeholder="أدخل كود التفعيل" style={{ padding: 13, border: "1px solid #cbd5e1", borderRadius: 9, direction: "ltr", letterSpacing: 1, fontFamily: "monospace" }} />
            </label>
            <button disabled={busy || code.length !== 40} style={{ border: 0, borderRadius: 9, padding: 13, background: "#183b61", color: "#fff", fontWeight: 700, opacity: busy || code.length !== 40 ? .55 : 1 }}>{busy ? "جارٍ التفعيل..." : "تفعيل الجهاز"}</button>
          </form>
        )}
        <button type="button" onClick={() => void onRetry()} style={{ border: "1px solid #cbd5e1", borderRadius: 9, padding: 12, background: "#fff", color: "#183b61", fontWeight: 700 }}>إعادة التحقق من الترخيص عبر الإنترنت</button>
        {message && <p role="status" style={{ margin: 0, color: "#b42318", lineHeight: 1.8 }}>{message}</p>}
        {error && <p role="alert" style={{ margin: 0, color: "#b42318", lineHeight: 1.8 }}>{error}</p>}
        {whatsapp && <a href={contact} target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, border: "1px solid #9bd5bd", borderRadius: 9, padding: 12, color: "#087f5b", textDecoration: "none", fontWeight: 700 }}>تواصل مع الدعم عبر واتساب</a>}
        <small style={{ color: "#8290a2" }}>المستخدم: {username} · {platform === "windows" ? "Windows" : "ويب"}</small>
      </section>
    </main>
  );
}
