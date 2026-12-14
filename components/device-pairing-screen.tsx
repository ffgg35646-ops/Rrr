"use client";
import { useCallback, useEffect, useState } from "react";
import { localDb, type AuthSession } from "@/lib/local-db";

type Props = { session: AuthSession; onSessionUpdate: (session: AuthSession) => void };
type PairedDevice = { deviceId: string; label: string; online: boolean; lastSeenAt: string | null; createdAt: string | null };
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
  const [code, setCode] = useState("");
  const [expires, setExpires] = useState("");
  const [entry, setEntry] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState(Boolean(session.deviceToken));
  const [devices, setDevices] = useState<PairedDevice[]>([]);

  const refreshDevices = useCallback(async () => {
    if (!session.token || !navigator.onLine) return;
    const response = await fetch("/api/device/account-status", { headers: { Authorization: "Bearer " + session.token } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر قراءة الأجهزة المرتبطة.");
    setDevices(Array.isArray(data.devices) ? data.devices : []);
    setLinked(Boolean(data.linked));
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
    if (!desktop || !session.deviceToken || !online) return;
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
        setLinked(false);
        setMessage("تم فك ربط هذا الجهاز من حساب الموقع. يمكنك إنشاء كود ربط جديد.");
      } else {
        setLinked(true);
        const ownerUsername = String(data.ownerUsername || "").trim().toLowerCase();
        if (ownerUsername && ownerUsername !== String(session.remoteUsername || "").toLowerCase()) {
          const next = { ...session, remoteUsername: ownerUsername };
          await localDb().kv.put({ key: "auth", value: next });
          onSessionUpdate(next);
        }
      }
    })().catch(() => undefined);
  }, [desktop, session.deviceToken, online]);

  async function createCode() {
    setBusy(true); setMessage("");
    try {
      if (!navigator.onLine) throw new Error("يجب توصيل البرنامج بالإنترنت لإنشاء كود الربط.");
      const identity = await deviceIdentity();
      const response = await fetch("/api/device/pair/request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(identity)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء الكود.");
      setCode(data.code); setExpires(data.expiresAt);
      setMessage("انسخ الكود وأدخله في الحساب الأونلاين خلال 15 دقيقة.");
      const stopAt = Date.now() + 15 * 60 * 1000;
      let paired = false;
      while (Date.now() < stopAt) {
        await new Promise(resolve => setTimeout(resolve, 4000));
        if (!navigator.onLine) continue;
        const poll = await fetch("/api/device/pair/poll", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(identity)
        });
        const result = await poll.json();
        if (result.linked && result.deviceToken) {
          const next = { ...session, deviceToken: result.deviceToken, remoteUsername: String(result.ownerUsername || session.remoteUsername || "").trim().toLowerCase(), offline: false };
          paired = true;
          await localDb().kv.put({ key: "deviceToken", value: result.deviceToken });
          await localDb().kv.put({ key: "auth", value: next });
          onSessionUpdate(next); setLinked(true); setCode("");
          setMessage("تم ربط هذا الجهاز بالحساب الأونلاين. بدأت المزامنة.");
          break;
        }
      }
      if (!paired) setMessage("انتهت مهلة انتظار الربط. أنشئ كودًا جديدًا.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "حدث خطأ أثناء الربط.");
    } finally {
      setBusy(false);
    }
  }

  async function redeem() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/device/pair/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
        body: JSON.stringify({ code: entry })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر قبول كود الربط.");
      setEntry("");
      setMessage(data.message || "تم قبول الكود. انتظر تأكيد البرنامج.");
      await refreshDevices();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر ربط الحساب.");
    } finally {
      setBusy(false);
    }
  }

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
      <h2 style={{ margin: "0 0 6px" }}>ربط الأجهزة والمزامنة</h2>
      <p style={{ margin: 0, color: "#667085", lineHeight: 1.8 }}>يمكن ربط أكثر من جهاز Windows بالحساب نفسه. كل جهاز يحتفظ بقاعدة بياناته المحلية ويرسل عملياته إلى قاعدة المتجر المشتركة.</p>
    </div>
    {desktop ? <>
      <div style={{ padding: 12, background: linked ? "#ecfdf3" : "#eff6ff", borderRadius: 9 }}>
        <b>{linked ? "هذا الجهاز مرتبط بالحساب" : "البرنامج غير مرتبط"}</b>
        <p style={{ margin: "5px 0 0" }}>{linked
          ? "رمز المزامنة خاص بهذا الجهاز. يمكن ربط أجهزة Windows أخرى بالحساب نفسه."
          : "أنشئ كودًا من هذا البرنامج وهو متصل بالإنترنت، ثم أدخله في حساب الموقع من جهاز آخر."}</p>
      </div>
      {!linked && <button disabled={busy || !online} onClick={() => void createCode()} style={button}>{busy ? "في انتظار تأكيد الربط..." : "إنشاء كود ربط جديد"}</button>}
      {code && <div style={{ display: "grid", gap: 8 }}>
        <label>كود الربط (صالح لمدة 15 دقيقة)</label>
        <div style={{ fontFamily: "monospace", fontSize: 19, letterSpacing: 1, wordBreak: "break-all", padding: 14, background: "#f3f5f8", borderRadius: 8 }}>{code}</div>
        <button onClick={() => void navigator.clipboard.writeText(code)} style={{ ...button, background: "#475569" }}>نسخ الكود</button>
        <small>ينتهي: {new Date(expires).toLocaleTimeString("ar-EG")}</small>
      </div>}
    </> : <>
      <label style={{ display: "grid", gap: 7 }}>أدخل كود الربط الذي ظهر داخل برنامج Windows
        <input value={entry} onChange={event => setEntry(event.target.value.toUpperCase().replace(/\s/g, "").slice(0, 40))} maxLength={40} placeholder="40 حرفًا" style={{ padding: 12, border: "1px solid #cbd5e1", borderRadius: 8, direction: "ltr", fontFamily: "monospace" }} />
      </label>
      <button disabled={busy || entry.length !== 40 || !session.token} onClick={() => void redeem()} style={button}>{busy ? "جارٍ التحقق..." : "تأكيد ربط الجهاز بهذا الحساب"}</button>
      <div style={{ display: "grid", gap: 9 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <b>أجهزة Windows المرتبطة ({devices.length})</b>
          <button disabled={busy || !devices.length} onClick={() => void unlink()} style={{ ...button, background: "#a72d2d", padding: "8px 10px" }}>فك ربط الكل</button>
        </div>
        {devices.map(device => <div key={device.deviceId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: 12, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 9 }}>
          <div>
            <b>{device.label}</b>
            <small style={{ display: "block", color: device.online ? "#027a48" : "#667085", marginTop: 4 }}>{device.online ? "متصل الآن" : "غير متصل"}{device.lastSeenAt ? " · آخر اتصال " + new Date(device.lastSeenAt).toLocaleString("ar-EG") : ""}</small>
          </div>
          <button disabled={busy} onClick={() => void unlink(device.deviceId)} style={{ ...button, background: "#a72d2d", padding: "8px 11px" }}>فك الربط</button>
        </div>)}
        {!devices.length && <small style={{ color: "#667085" }}>لا توجد أجهزة نشطة مرتبطة بالحساب حتى الآن.</small>}
      </div>
      <small style={{ color: "#667085" }}>فك ربط جهاز يوقف مزامنته فقط ولا يحذف البيانات المحفوظة عليه أو على السحابة.</small>
    </>}
    {message && <p role="status" style={{ margin: 0, color: "#175cd3", lineHeight: 1.7 }}>{message}</p>}
  </section>;
}
