"use client";
import { useCallback, useEffect, useState } from "react";
import { localDb, type AuthSession } from "@/lib/local-db";

type Props = { session: AuthSession; onSessionUpdate: (session: AuthSession) => void };
type PairedDevice = { deviceId: string; label: string; online: boolean; lastSeenAt: string | null; createdAt: string | null; canUnlink?: boolean };
const randomText = (bytes = 32) => Array.from(crypto.getRandomValues(new Uint8Array(bytes))).map(v => v.toString(16).padStart(2, "0")).join("");

async function deviceIdentity() {
  const db = localDb();
  let id = (await db.kv.get("deviceId"))?.value as string | undefined;
  let secret = (await db.kv.get("deviceSecret"))?.value as string | undefined;
  if (!id) { id = "dev_" + randomText(16); await db.kv.put({ key: "deviceId", value: id }); }
  if (!secret) { secret = randomText(32); await db.kv.put({ key: "deviceSecret", value: secret }); }
  return { deviceId: id, deviceSecret: secret };
}

export default function DevicePairingScreen({ session, onSessionUpdate }: Props) {
  const [desktop, setDesktop] = useState(false);
  const [online, setOnline] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState<PairedDevice[]>([]);

  const refreshDevices = useCallback(async () => {
    if (!session.token || !navigator.onLine) return;
    const response = await fetch("/api/device/account-status", { headers: { Authorization: "Bearer " + session.token } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر قراءة الأجهزة المرتبطة.");
    setDevices(Array.isArray(data.devices) ? data.devices : []);
  }, [session.token]);

  useEffect(() => {
    setDesktop(Boolean((window as Window & { rrrDesktop?: unknown }).rrrDesktop));
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    if (!desktop && online && session.token) void refreshDevices().catch(error => setMessage(error instanceof Error ? error.message : "تعذر تحديث الأجهزة."));
  }, [desktop, online, session.token, refreshDevices]);

  useEffect(() => {
    if (desktop || !session.deviceToken || !online) return;
    void (async () => {
      const identity = await deviceIdentity();
      const response = await fetch("/api/device/pair/status", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(identity)
      });
      const data = await response.json();
      if (!data.linked) {
        const next = { ...session, deviceToken: undefined };
        await localDb().kv.delete("deviceToken");
        await localDb().kv.put({ key: "auth", value: next });
        onSessionUpdate(next);
        setMessage("تم فك ربط هذا الجهاز من حساب الموقع. يمكنك إنشاء كود ربط جديد.");
      } else {
        const ownerUsername = String(data.ownerUsername || "").trim().toLowerCase();
        if (ownerUsername && ownerUsername !== String(session.remoteUsername || "").toLowerCase()) {
          const next = { ...session, remoteUsername: ownerUsername };
          await localDb().kv.put({ key: "auth", value: next });
          onSessionUpdate(next);
        }
      }
    })().catch(() => undefined);
  }, [desktop, session, online, onSessionUpdate]);

  async function unlink(deviceId?: string) {
    const question = deviceId
      ? "هل تريد فك ربط هذا الجهاز فقط؟ ستظل بياناته المحلية محفوظة."
      : "هل تريد فك ربط جميع أجهزة Windows من الحساب؟ لن تُحذف أي بيانات.";
    if (!window.confirm(question)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/device/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
        body: JSON.stringify(deviceId ? { deviceId } : {})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر فك الربط.");
      setMessage(data.message || "تم تحديث ربط الأجهزة.");
      await refreshDevices();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر فك الربط.");
    } finally {
      setBusy(false);
    }
  }

  const button = { padding: 11, border: 0, borderRadius: 8, background: "#10213f", color: "#fff", cursor: "pointer" } as const;
  return <section dir="rtl" style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20, display: "grid", gap: 14 }}>
    <div>
      <h2 style={{ margin: "0 0 6px" }}>الأجهزة المرتبطة</h2>
      <p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>يمكن ربط أجهزة Windows بالحساب نفسه باستخدام أكواد التفعيل. كل جهاز يحتفظ بنسخة محلية؛ وعند بدء التحديث من أحد الطرفين تُستبدل نسخة الطرف الآخر بالكامل ببيانات المصدر.</p>
    </div>
    {desktop ? <div style={{ padding: 14, background: "#eff6ff", borderRadius: 9, lineHeight: 1.9 }}>
      <b>ربط هذا الكمبيوتر بالموقع</b>
      <p style={{ margin: "6px 0 0" }}>يظل تسجيل الدخول والمستخدمون محليين على هذا الكمبيوتر. لإكمال الربط، أدخل نفس كود التفعيل المستخدم لحساب الموقع في شاشة الترخيص على Windows. لا يوجد كود ربط منفصل. بعد تفعيل الطرفين يمكن مزامنة البيانات بالكامل في الاتجاه الذي يبدأ منه التحديث.</p>
    </div> : <>
      <div style={{ padding: 12, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 9, lineHeight: 1.8 }}>
        يتم ربط Windows بالموقع تلقائيًا عند تفعيل الطرفين بنفس كود الترخيص. لا تنشئ كود ربط منفصلًا؛ احتفظ بكود التفعيل وأدخله على الطرف الآخر.
      </div>
      <div style={{ display: "grid", gap: 9 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <b>أجهزة Windows المرتبطة ({devices.length})</b>
          <button disabled={busy || !devices.some(device => device.canUnlink !== false)} onClick={() => void unlink()} style={{ ...button, background: "#a72d2d", padding: "8px 10px" }}>فك ربط الأجهزة القديمة</button>
        </div>
        {devices.map(device => <div key={device.deviceId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: 12, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 9 }}>
          <div>
            <b>{device.label}</b>
            <small style={{ display: "block", color: device.online ? "#027a48" : "#667085", marginTop: 4 }}>{device.online ? "متصل الآن" : "غير متصل"}{device.lastSeenAt ? " · آخر اتصال " + new Date(device.lastSeenAt).toLocaleString("ar-EG") : ""}</small>
          </div>
          {device.canUnlink !== false
            ? <button disabled={busy} onClick={() => void unlink(device.deviceId)} style={{ ...button, background: "#a72d2d", padding: "8px 11px" }}>فك الربط</button>
            : <small style={{ color: "#027a48" }}>مرتبط بكود التفعيل نفسه</small>}
        </div>)}
        {!devices.length && <small style={{ color: "#667085" }}>لا توجد أجهزة نشطة مرتبطة بالحساب حتى الآن.</small>}
      </div>
      <small style={{ color: "#667085" }}>الأجهزة المرتبطة بكود التفعيل تظهر هنا بحالة الربط. زر فك الربط مخصص لسجلات الاقتران القديمة ولا يحذف البيانات.</small>
    </>}
    {message && <p role="status" style={{ margin: 0, color: "#175cd3", lineHeight: 1.7 }}>{message}</p>}
  </section>;
}
