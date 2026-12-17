"use client";

import { useEffect, useState } from "react";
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

export default function LicenseHomeCard({ status, platform, deviceId, trialEndsAt, username, auth, onRetry }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);
  const [activationSucceeded, setActivationSucceeded] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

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
      setActivationSucceeded(true);
      await onRetry().catch(() => undefined);
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "تعذر تفعيل الجهاز.");
    } finally { setBusy(false); }
  }

  if (activationSucceeded) {
    return <p dir="rtl" role="status" style={{ margin: "0 0 16px", color: "#17633d", fontSize: 14, fontWeight: 700 }}>تم تفعيل البرنامج مدى الحياة.</p>;
  }
  if (status === "active") return null;

  const remainingDays = trialEndsAt
    ? Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - now) / (24 * 60 * 60 * 1000)))
    : null;

  return (
    <section dir="rtl" style={{ marginBottom: 20, padding: "14px 18px", borderRadius: 12, border: "1px solid #e2d9f5", background: "#fff", color: "#26364b", display: "grid", gap: 12 }}>
      <strong style={{ fontSize: 15, color: "#593ba6" }}>
        {remainingDays === null ? "فترة السماح" : remainingDays > 0 ? `تنتهي فترة السماح بعد ${remainingDays} أيام فقط` : "انتهت فترة السماح"}
      </strong>
      <form onSubmit={activate} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 9 }}>
        <input value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/\s/g, "").slice(0, 40))} maxLength={40} required placeholder="أدخل كود التفعيل المكوّن من 40 حرفًا" aria-label="كود التفعيل" style={{ minWidth: 0, padding: 12, border: "1px solid #d6dce5", borderRadius: 9, direction: "ltr", letterSpacing: 1, fontFamily: "monospace" }} />
        <button type="submit" disabled={busy || code.length !== 40} style={{ border: 0, borderRadius: 9, padding: "0 18px", background: "#593ba6", color: "#fff", fontWeight: 700, opacity: busy || code.length !== 40 ? .55 : 1 }}>{busy ? "جارٍ التفعيل..." : "تفعيل مدى الحياة"}</button>
      </form>
      {failed && feedback && <span role="alert" style={{ color: "#b42318", fontSize: 13 }}>{feedback}</span>}
    </section>
  );
}
