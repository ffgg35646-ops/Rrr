"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";

type Device = {
  deviceId: string;
  platform: "web" | "windows";
  username: string;
  accountId: string | null;
  storeId: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  trialEndsAt: string;
  activatedAt: string | null;
  status: "trial" | "active" | "activation_required" | "blocked";
  blockedAt: string | null;
  blockedReason: string;
  userAgent: string;
};
type CodeRecord = {
  id: string;
  lastFour: string;
  createdAt: string;
  status: string;
  web: { username: string; deviceId: string; usedAt: string } | null;
  windows: { username: string; deviceId: string; usedAt: string } | null;
};

const panel: CSSProperties = {
  background: "#fff",
  border: "1px solid #e4eaf1",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 8px 30px rgba(15,35,60,.04)"
};
const input: CSSProperties = {
  width: "100%", minWidth: 0, padding: "12px 14px", border: "1px solid #d5deea",
  borderRadius: 9, background: "#fff", color: "#14263d", outlineColor: "#315d91"
};
const primary: CSSProperties = {
  border: 0, borderRadius: 9, padding: "11px 16px", background: "#183b61",
  color: "#fff", fontWeight: 700, cursor: "pointer"
};
const secondary: CSSProperties = {
  border: "1px solid #cbd6e2", borderRadius: 9, padding: "10px 14px",
  background: "#fff", color: "#183b61", fontWeight: 700, cursor: "pointer"
};

function dateText(value?: string | null) {
  return value ? new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "—";
}
function statusLabel(status: Device["status"]) {
  if (status === "blocked") return "محظور";
  if (status === "active") return "مفعل";
  if (status === "activation_required") return "بانتظار التفعيل";
  return "تجربة 7 أيام";
}

export default function OwnerAdminPage() {
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [adminName, setAdminName] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [codes, setCodes] = useState<CodeRecord[]>([]);
  const [whatsapp, setWhatsapp] = useState("");
  const [newCode, setNewCode] = useState("");
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", "Bearer " + token);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(path, { ...init, headers });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "حدث خطأ أثناء تنفيذ الطلب.");
    return data;
  }, [token]);

  const refresh = useCallback(async () => {
    const [deviceData, codeData, settingsData] = await Promise.all([
      api("/api/owner-admin/devices"),
      api("/api/owner-admin/codes"),
      api("/api/owner-admin/settings")
    ]);
    setDevices(deviceData.devices || []);
    setCodes(codeData.codes || []);
    setWhatsapp(settingsData.whatsapp || "");
  }, [api]);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("rrr-owner-admin-token") || "";
    if (saved) {
      setToken(saved);
      setLoggedIn(true);
      setAdminName(window.sessionStorage.getItem("rrr-owner-admin-name") || "المالك");
    }
  }, []);

  useEffect(() => {
    if (!loggedIn || !token) return;
    void refresh().catch((error) => {
      setMessage(error instanceof Error ? error.message : "تعذر تحميل لوحة الإدارة.");
      if (/غير مصرح|انتهت/.test(error instanceof Error ? error.message : "")) {
        window.sessionStorage.removeItem("rrr-owner-admin-token");
        setToken(""); setLoggedIn(false);
      }
    });
  }, [loggedIn, token, refresh]);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/owner-admin/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول.");
      window.sessionStorage.setItem("rrr-owner-admin-token", data.token);
      window.sessionStorage.setItem("rrr-owner-admin-name", data.username);
      setToken(data.token); setAdminName(data.username); setLoggedIn(true); setPassword("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول.");
    } finally { setBusy(false); }
  }

  async function toggleBlock(device: Device) {
    const block = device.status !== "blocked";
    const prompt = block ? "سبب الحظر (اختياري):" : "";
    const reason = block ? (window.prompt(prompt, "تم الحظر بواسطة مالك النظام.") || "تم الحظر بواسطة مالك النظام.") : "";
    if (block && !window.confirm("تأكيد حظر هذا الجهاز؟ سيتوقف عن استخدام النظام عند اتصاله بالإنترنت.")) return;
    setBusy(true); setMessage("");
    try {
      await api("/api/owner-admin/devices", {
        method: "PATCH",
        body: JSON.stringify({ deviceId: device.deviceId, platform: device.platform, action: block ? "block" : "unblock", reason })
      });
      await refresh();
      setMessage(block ? "تم حظر الجهاز." : "تم رفع الحظر.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تحديث حالة الجهاز.");
    } finally { setBusy(false); }
  }

  async function generateCode() {
    setBusy(true); setMessage(""); setNewCode("");
    try {
      const data = await api("/api/owner-admin/codes", { method: "POST", body: JSON.stringify({}) });
      setNewCode(data.code || "");
      await refresh();
      setMessage("تم إنشاء كود جديد. انسخه الآن، فلن يظهر كاملًا مرة أخرى داخل سجل الأكواد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر إنشاء الكود.");
    } finally { setBusy(false); }
  }

  async function saveWhatsapp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const data = await api("/api/owner-admin/settings", { method: "PUT", body: JSON.stringify({ whatsapp }) });
      setWhatsapp(data.whatsapp || "");
      setMessage("تم حفظ رقم واتساب. سيظهر زر التواصل في شاشات تسجيل الدخول.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ الرقم.");
    } finally { setBusy(false); }
  }

  function logout() {
    window.sessionStorage.removeItem("rrr-owner-admin-token");
    window.sessionStorage.removeItem("rrr-owner-admin-name");
    setToken(""); setLoggedIn(false); setAdminName(""); setDevices([]); setCodes([]);
  }

  const filtered = devices.filter((device) => {
    const search = query.trim().toLowerCase();
    const matchesQuery = !search || [device.username, device.deviceId, device.accountId || "", device.storeId || ""].some(value => value.toLowerCase().includes(search));
    const matchesPlatform = platformFilter === "all" || device.platform === platformFilter;
    const matchesStatus = statusFilter === "all" || device.status === statusFilter;
    return matchesQuery && matchesPlatform && matchesStatus;
  });
  const stats = {
    total: devices.length,
    web: devices.filter(x => x.platform === "web").length,
    windows: devices.filter(x => x.platform === "windows").length,
    blocked: devices.filter(x => x.status === "blocked").length
  };

  return (
    <main dir="rtl" style={{ minHeight: "100vh", background: "#f3f6fa", color: "#182b43", padding: "26px 18px", fontFamily: "Tahoma,Arial,sans-serif" }}>
      <div style={{ maxWidth: 1320, margin: "0 auto", display: "grid", gap: 18 }}>
        {!loggedIn ? (
          <section style={{ ...panel, maxWidth: 460, width: "100%", margin: "8vh auto 0", padding: 28 }}>
            <div style={{ width: 54, height: 54, display: "grid", placeItems: "center", borderRadius: 14, background: "#183b61", color: "#fff", fontSize: 22, fontWeight: 800 }}>R</div>
            <h1 style={{ margin: "18px 0 6px", fontSize: 25 }}>لوحة المالك المستقلة</h1>
            <p style={{ color: "#68798e", lineHeight: 1.8, margin: "0 0 22px" }}>إدارة الأجهزة والتراخيص وأكواد التفعيل ووسيلة التواصل. هذه اللوحة منفصلة عن حسابات مستخدمي برنامج RRR.</p>
            <form onSubmit={login} style={{ display: "grid", gap: 13 }}>
              <label style={{ display: "grid", gap: 6 }}>اسم دخول المالك<input style={input} autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required /></label>
              <label style={{ display: "grid", gap: 6 }}>كلمة المرور<input style={input} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
              <button style={{ ...primary, minHeight: 46 }} disabled={busy}>{busy ? "جارٍ التحقق..." : "دخول لوحة المالك"}</button>
            </form>
            {message && <p role="alert" style={{ color: "#b42318", lineHeight: 1.8 }}>{message}</p>}
          </section>
        ) : (
          <>
            <header style={{ ...panel, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <div><h1 style={{ margin: "0 0 4px", fontSize: 25 }}>إدارة RRR — لوحة المالك</h1><span style={{ color: "#718096" }}>مسجل الدخول: {adminName} · لوحة مستقلة عن البرنامج</span></div>
              <button style={secondary} onClick={logout}>تسجيل خروج المالك</button>
            </header>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
              {[
                ["كل الأجهزة", stats.total], ["أجهزة الويب", stats.web],
                ["أجهزة Windows", stats.windows], ["الأجهزة المحظورة", stats.blocked]
              ].map(([label, value]) => <div key={label} style={{ ...panel, padding: 17 }}><small style={{ color: "#718096" }}>{label}</small><strong style={{ display: "block", fontSize: 27, marginTop: 6 }}>{value}</strong></div>)}
            </div>

            <section style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{ margin: "0 0 5px" }}>رقم واتساب الدعم</h2><p style={{ margin: 0, color: "#718096" }}>أدخل الرقم بمفتاح الدولة من غير علامة +. سيظهر زر واتساب في شاشة الدخول على الويب وWindows.</p></div>
              <form onSubmit={saveWhatsapp} style={{ display: "grid", gridTemplateColumns: "minmax(220px,1fr) auto", gap: 10 }}>
                <input style={{ ...input, direction: "ltr", textAlign: "left" }} inputMode="numeric" placeholder="مثال: 201xxxxxxxxx" value={whatsapp} onChange={e => setWhatsapp(e.target.value)} />
                <button style={primary} disabled={busy}>حفظ الرقم</button>
              </form>
              {whatsapp && <a href={"https://wa.me/" + whatsapp.replace(/\D/g, "")} target="_blank" rel="noreferrer" style={{ color: "#087f5b", fontWeight: 700, width: "fit-content" }}>اختبار رابط واتساب</a>}
            </section>

            <section style={{ ...panel, display: "grid", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div><h2 style={{ margin: "0 0 5px" }}>أكواد التفعيل</h2><p style={{ margin: 0, color: "#718096" }}>كل كود يقبل تفعيل جهاز ويب واحد وجهاز Windows واحد فقط. لا يمكن تكرار الاستخدام على نفس النوع.</p></div>
                <button style={primary} disabled={busy} onClick={() => void generateCode()}>＋ إنشاء كود تفعيل</button>
              </div>
              {newCode && <div style={{ border: "1px dashed #8aa8c5", borderRadius: 12, padding: 15, background: "#f4f8fc", display: "grid", gap: 9 }}>
                <b>الكود الجديد — انسخه واحفظه الآن</b>
                <code style={{ direction: "ltr", textAlign: "center", fontSize: 21, letterSpacing: 2, color: "#14263d", overflowWrap: "anywhere" }}>{newCode}</code>
                <button style={secondary} onClick={() => void navigator.clipboard.writeText(newCode)}>نسخ الكود</button>
              </div>}
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 650 }}>
                  <thead><tr>{["الكود", "تاريخ الإنشاء", "استخدام الويب", "استخدام Windows", "الحالة"].map(x => <th key={x} style={{ textAlign: "right", padding: 11, color: "#63748a", borderBottom: "1px solid #e5eaf0" }}>{x}</th>)}</tr></thead>
                  <tbody>{codes.map(code => <tr key={code.id}>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", fontFamily: "monospace" }}>•••• {code.lastFour}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{dateText(code.createdAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{code.web ? "استُخدم · " + code.web.username + " · " + dateText(code.web.usedAt) : "متاح"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{code.windows ? "استُخدم · " + code.windows.username + " · " + dateText(code.windows.usedAt) : "متاح"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{code.status === "active" ? "فعال" : "ملغي"}</td>
                  </tr>)}</tbody>
                </table>
                {!codes.length && <p style={{ color: "#718096" }}>لا توجد أكواد حتى الآن.</p>}
              </div>
            </section>

            <section style={{ ...panel, display: "grid", gap: 14 }}>
              <div><h2 style={{ margin: "0 0 5px" }}>الأجهزة التي استخدمت النظام</h2><p style={{ margin: 0, color: "#718096" }}>تظهر الأجهزة بعد تسجيل الدخول أو أول اتصال ناجح بالترخيص. الحظر يمنع الجهاز من المزامنة ويقفل واجهة النظام عند وصول التحديث إليه.</p></div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(180px,1fr) repeat(2,minmax(150px,190px))", gap: 9 }}>
                <input style={input} placeholder="بحث باسم المستخدم أو رقم الجهاز..." value={query} onChange={e => setQuery(e.target.value)} />
                <select style={input} value={platformFilter} onChange={e => setPlatformFilter(e.target.value)}><option value="all">كل الأنواع</option><option value="web">ويب</option><option value="windows">Windows</option></select>
                <select style={input} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">كل الحالات</option><option value="trial">تجربة</option><option value="active">مفعل</option><option value="activation_required">بانتظار التفعيل</option><option value="blocked">محظور</option></select>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}>
                  <thead><tr>{["النوع", "اسم المستخدم", "معرّف الجهاز", "أول تشغيل", "آخر ظهور", "نهاية التجربة", "الحالة", "الإجراء"].map(x => <th key={x} style={{ textAlign: "right", padding: 11, color: "#63748a", borderBottom: "1px solid #e5eaf0", whiteSpace: "nowrap" }}>{x}</th>)}</tr></thead>
                  <tbody>{filtered.map(device => <tr key={device.platform + ":" + device.deviceId}>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{device.platform === "windows" ? "Windows" : "ويب"}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", fontWeight: 700 }}>{device.username}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", fontFamily: "monospace", fontSize: 11, direction: "ltr" }}>{device.deviceId}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", whiteSpace: "nowrap" }}>{dateText(device.firstSeenAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", whiteSpace: "nowrap" }}>{dateText(device.lastSeenAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5", whiteSpace: "nowrap" }}>{device.activatedAt ? "مفعل" : dateText(device.trialEndsAt)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>{statusLabel(device.status)}</td>
                    <td style={{ padding: 11, borderBottom: "1px solid #edf1f5" }}>
                      <button style={{ ...secondary, color: device.status === "blocked" ? "#087f5b" : "#b42318", borderColor: device.status === "blocked" ? "#9bd5bd" : "#efc0c0", whiteSpace: "nowrap" }} disabled={busy} onClick={() => void toggleBlock(device)}>{device.status === "blocked" ? "رفع الحظر" : "حظر الجهاز"}</button>
                    </td>
                  </tr>)}</tbody>
                </table>
                {!filtered.length && <p style={{ color: "#718096" }}>لا توجد أجهزة مطابقة للبحث.</p>}
              </div>
            </section>
            {message && <p role="status" style={{ ...panel, margin: 0, color: "#175cd3" }}>{message}</p>}
            <button style={secondary} disabled={busy} onClick={() => void refresh().catch(e => setMessage(e.message))}>تحديث البيانات</button>
          </>
        )}
      </div>
    </main>
  );
}
