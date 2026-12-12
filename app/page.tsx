"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AuthSession, EMPTY_SNAPSHOT, LocalOperation, LocalTransaction, ShopSnapshot, localDb
} from "@/lib/local-db";

const ACCOUNT_NAMES = ["الخزينة", "البنك", "المحفظة"];
const ACCOUNT_COLORS = ["var(--pri)", "var(--bank)", "var(--wal)"];
const MENU: Record<string, string[]> = {
  "العمليات": ["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات", "السداد"],
  "المخزون والأصناف": ["الأصناف", "تحويلات بين الفروع", "مخزون أول المدة", "الجرد", "تسوية سريعة", "التوالف والهالك", "ملصقات الباركود"],
  "الخزينة والمالية": ["الورديات", "الخزينة", "المصروفات والإيرادات", "الحسابات", "كشف حساب تفصيلي", "العملاء والموردون", "البنوك", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المحافظ", "التحويلات المالية"],
  "التقارير": ["مركز التقارير", "مركز الاستعلامات", "تقارير المخزون", "الحسابات الختامية"],
  "إدارة النظام": ["المستخدمين", "الفروع", "البائعين", "العمولات"]
};

type LoginResponse = {
  token: string;
  user: AuthSession["user"];
  offlineCredential: AuthSession["offlineCredential"];
  error?: string;
};

function money(value: number) {
  return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " ج.م";
}

function makeId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "op-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

async function passwordDigest(password: string, salt: string) {
  const enc = new TextEncoder();
  const key = await window.crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: enc.encode(salt),
    iterations: 310000,
    hash: "SHA-256"
  }, key, 256);
  return Array.from(new Uint8Array(bits)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

export default function HomePage() {
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [snapshot, setSnapshot] = useState<ShopSnapshot>(EMPTY_SNAPSHOT);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncMessage, setSyncMessage] = useState("البيانات التجريبية حتى ربط قاعدة البيانات.");
  const [loginUsername, setLoginUsername] = useState("admin");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [activePage, setActivePage] = useState("الرئيسية");
  const [expandedMenu, setExpandedMenu] = useState("العمليات");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [modalType, setModalType] = useState<"sale" | "purchase" | "expense" | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("0");
  const [renameMode, setRenameMode] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  async function refreshPendingCount() {
    const count = await localDb().pending.count();
    setPendingCount(count);
  }

  async function syncNow(session: AuthSession) {
    if (!navigator.onLine || !session.token) return;
    try {
      const pending = await localDb().pending.orderBy("createdAt").toArray();
      let payload: { snapshot: ShopSnapshot; appliedIds?: string[]; rejected?: Array<{ id: string; reason: string }> };

      if (pending.length) {
        const response = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
          body: JSON.stringify({ ops: pending })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "فشلت المزامنة.");
        payload = data;
        const finished = new Set([...(data.appliedIds || []), ...(data.rejected || []).map((item: { id: string }) => item.id)]);
        await localDb().pending.bulkDelete(Array.from(finished));
        if ((data.rejected || []).length) {
          setSyncMessage("تم اعتماد بيانات الإنترنت وحل " + data.rejected.length + " تعارض لصالح النسخة الأونلاين.");
        } else {
          setSyncMessage("تمت المزامنة بنجاح.");
        }
      } else {
        const response = await fetch("/api/sync", {
          headers: { Authorization: "Bearer " + session.token },
          cache: "no-store"
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحديث البيانات.");
        payload = data;
        setSyncMessage("متصل — البيانات محدثة من الخادم.");
      }

      await localDb().kv.put({ key: "snapshot", value: payload.snapshot });
      setSnapshot(payload.snapshot);
      await refreshPendingCount();
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذرت المزامنة؛ تم الاحتفاظ بالعمليات محليًا.");
    }
  }

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    (async () => {
      try {
        const db = localDb();
        const savedAuth = await db.kv.get("auth");
        const savedSnapshot = await db.kv.get("snapshot");
        if (savedAuth?.value) setAuth(savedAuth.value as AuthSession);
        if (savedSnapshot?.value) setSnapshot(savedSnapshot.value as ShopSnapshot);
        setPendingCount(await db.pending.count());
      } catch {
        setSyncMessage("تعذر فتح قاعدة البيانات المحلية في هذا المتصفح.");
      }
    })();

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!auth) return;
    if (navigator.onLine) void syncNow(auth);
    const handleOnline = () => void syncNow(auth);
    window.addEventListener("online", handleOnline);
    // Keep online screens reasonably fresh when another location records an update.
    const interval = window.setInterval(() => {
      if (navigator.onLine) void syncNow(auth);
    }, 15000);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.clearInterval(interval);
    };
  }, [auth]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    const username = loginUsername.trim();

    try {
      if (navigator.onLine) {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password: loginPassword })
        });
        const data = await response.json() as LoginResponse;
        if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول.");
        const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential };
        await localDb().kv.put({ key: "auth", value: session });
        setAuth(session);
        setLoginPassword("");
        setSyncMessage("تم تسجيل الدخول. يجري تحميل بيانات المتجر.");
        await syncNow(session);
      } else {
        const saved = await localDb().kv.get("auth");
        const cached = saved?.value as AuthSession | undefined;
        if (!cached || cached.user.username !== username || !cached.offlineCredential) {
          throw new Error("يلزم تسجيل الدخول مرة واحدة عبر الإنترنت قبل استخدام الوضع الأوفلاين على هذا الجهاز.");
        }
        const digest = await passwordDigest(loginPassword, cached.offlineCredential.salt);
        if (digest !== cached.offlineCredential.hash) throw new Error("كلمة المرور غير صحيحة.");
        const offlineSession = { ...cached, offline: true };
        setAuth(offlineSession);
        setLoginPassword("");
        setSyncMessage("وضع أوفلاين — التعديلات تُحفظ محليًا وتنتظر المزامنة.");
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "حدث خطأ أثناء تسجيل الدخول.");
    } finally {
      setLoginBusy(false);
    }
  }

  async function logout() {
    await localDb().kv.delete("auth");
    setAuth(null);
    setActivePage("الرئيسية");
  }

  function openOperation(type: "sale" | "purchase" | "expense") {
    setModalType(type);
    setNote("");
    setAmount("");
    setAccount("0");
  }

  async function saveOperation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalType) return;
    const value = Number(amount);
    if (!note.trim() || !Number.isFinite(value) || value <= 0) return;

    const op: LocalTransaction = {
      id: makeId(),
      type: modalType,
      note: note.trim(),
      amount: value,
      account: Number(account),
      createdAt: new Date().toISOString()
    };

    const next: ShopSnapshot = {
      ...snapshot,
      balances: snapshot.balances.map((balance, index) =>
        index === op.account ? balance + (op.type === "sale" ? value : -value) : balance
      ),
      week: snapshot.week.map((v, index) => index === 6 && op.type === "sale" ? v + value : v),
      buy: snapshot.buy + (op.type === "purchase" ? value : 0),
      exp: snapshot.exp + (op.type === "expense" ? value : 0),
      transactions: [op, ...snapshot.transactions].slice(0, 30)
    };

    await localDb().transaction("rw", localDb().kv, localDb().pending, async () => {
      await localDb().pending.put(op);
      await localDb().kv.put({ key: "snapshot", value: next });
    });
    setSnapshot(next);
    setModalType(null);
    await refreshPendingCount();
    if (auth && navigator.onLine) await syncNow(auth);
    else setSyncMessage("تم الحفظ محليًا. ستتم المزامنة عند عودة الإنترنت.");
  }

  async function saveName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = renameValue.trim();
    if (!name) return;
    const op: LocalOperation = {
      id: makeId(),
      type: "rename",
      name,
      baseVersion: snapshot.version,
      createdAt: new Date().toISOString()
    };
    await localDb().pending.put(op);
    setSnapshot({ ...snapshot, name });
    await localDb().kv.put({ key: "snapshot", value: { ...snapshot, name } });
    setRenameMode(false);
    await refreshPendingCount();
    if (auth && navigator.onLine) await syncNow(auth);
    else setSyncMessage("تم حفظ الاسم محليًا وسيُراجع عند الاتصال. تغييرات الإنترنت لها الأولوية عند التعارض.");
  }

  const total = useMemo(() => snapshot.balances.reduce((sum, value) => sum + Number(value || 0), 0), [snapshot.balances]);
  const weekTotal = useMemo(() => snapshot.week.reduce((sum, value) => sum + Number(value || 0), 0), [snapshot.week]);
  const weekMax = Math.max(1, ...snapshot.week);
  const weekday = new Intl.DateTimeFormat("ar-EG", { weekday: "short" });

  if (!auth) {
    return (
      <div className="login-screen">
        <form className="login-card" onSubmit={handleLogin}>
          <div className="login-brand">
            <div className="login-mark">R</div>
            <div><strong>REE</strong><small>نظام إدارة المحل</small></div>
          </div>
          <h1>تسجيل الدخول</h1>
          <p className="login-help">سجّل الدخول للمتابعة. بعد أول دخول ناجح عبر الإنترنت يمكن استخدام هذا الجهاز دون اتصال.</p>
          <label className="field">اسم المستخدم
            <input className="login-input" value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)} autoComplete="username" required />
          </label>
          <label className="field">كلمة المرور
            <input className="login-input" type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {loginError && <div className="login-error" role="alert">{loginError}</div>}
          <button className="primary login-submit" disabled={loginBusy}>{loginBusy ? "جارٍ التحقق..." : "دخول"}</button>
          <div className="login-foot">{isOnline ? "متصل بالإنترنت" : "غير متصل — يتطلب دخولًا سابقًا على هذا الجهاز"} · سجل دخولًا online مرة أولًا لتفعيل الدخول المحلي</div>
        </form>
      </div>
    );
  }

  const pageIsHome = activePage === "الرئيسية";
  const labelForType = (type: string) => type === "sale" ? "بيع" : type === "purchase" ? "شراء" : "مصروف";
  const dateOf = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("ar-EG");
  };

  return (
    <>
      <div className="mobile-head">
        <strong>{snapshot.name || "REE"}</strong>
        <button onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="فتح القائمة">{mobileNavOpen ? "إغلاق" : "القائمة ☰"}</button>
      </div>
      <div className="app-shell">
        <aside className={"sidebar" + (mobileNavOpen ? " open" : "")}>
          <div className="brand"><strong>{snapshot.name || "REE"}</strong><small>نظام إدارة المبيعات والحسابات</small></div>
          <nav className="nav">
            <button className={"nav-home" + (pageIsHome ? " active" : "")} onClick={() => { setActivePage("الرئيسية"); setMobileNavOpen(false); }}>⌂　الرئيسية</button>
            {Object.entries(MENU).map(([group, items]) => (
              <details className="nav-group" key={group} open={expandedMenu === group} onToggle={(e) => {
                if ((e.currentTarget as HTMLDetailsElement).open) setExpandedMenu(group);
              }}>
                <summary>{group}</summary>
                <div className="nav-children">
                  {items.map((item) => (
                    <button key={item} className={"nav-item" + (activePage === item ? " active" : "")} onClick={() => { setActivePage(item); setMobileNavOpen(false); }}>
                      {item}
                    </button>
                  ))}
                </div>
              </details>
            ))}
          </nav>
          <div className="side-foot">REE · إدارة المتجر<br />المستخدم: {auth.user.username}<br /><button onClick={logout} style={{ color: "white", marginTop: 8 }}>تسجيل الخروج ↩</button></div>
        </aside>

        <main className="main">
          <header className="topbar">
            <span className={"status " + (isOnline ? "online" : "offline")}>{isOnline ? "متصل" : "دون اتصال"}</span>
            {pendingCount > 0 && <span className="pending-note">{pendingCount} عملية تنتظر المزامنة</span>}
            <button className="secondary" onClick={() => auth && syncNow(auth)} disabled={!isOnline}>مزامنة الآن ↻</button>
            <h1>{activePage}</h1>
          </header>

          {pageIsHome ? (
            <div style={{ display: "grid", gap: 16 }}>
              <section className="panel">
                <div className="muted">الفلوس المتاحة دلوقتي</div>
                <div className="big">{money(total)}</div>
                <div className="balance-bar">
                  {snapshot.balances.map((value, index) => (
                    <i key={index} style={{ flex: Math.max(0, value), background: ACCOUNT_COLORS[index] }} />
                  ))}
                </div>
                <div className="legend">
                  {snapshot.balances.map((value, index) => (
                    <span className="legend-item" key={index} style={{ "--dot": ACCOUNT_COLORS[index] } as React.CSSProperties & { "--dot": string }}>
                      {ACCOUNT_NAMES[index]}: {money(value)}
                    </span>
                  ))}
                </div>
              </section>

              <div className="action-row">
                <button className="primary" onClick={() => openOperation("sale")}>＋ بيع جديد</button>
                <button className="primary" onClick={() => openOperation("purchase")}>＋ شراء جديد</button>
                <button className="primary" onClick={() => openOperation("expense")}>＋ تسجيل مصروف</button>
              </div>

              <section className="stats">
                {[
                  ["مبيعات النهارده", snapshot.week[6] || 0],
                  ["مبيعات الأسبوع", weekTotal],
                  ["المشتريات", snapshot.buy],
                  ["المصروفات", snapshot.exp]
                ].map(([label, value]) => (
                  <div className="panel" key={String(label)}>
                    <span className="stat-label">{label}</span>
                    <b className="stat-value">{money(Number(value))}</b>
                  </div>
                ))}
              </section>

              <div className="two-col">
                <section className="panel">
                  <h2>مبيعات آخر 7 أيام</h2>
                  <div className="chart">
                    {snapshot.week.map((value, index) => {
                      const day = weekday.format(Date.now() - (6 - index) * 86400000);
                      return (
                        <div className="chart-col" key={index}>
                          <span className="chart-value">{value ? Number(value).toLocaleString("en-US") : ""}</span>
                          <div className="chart-bar-wrap"><i className="chart-bar" style={{ height: Math.max(2, Number(value) / weekMax * 112) }} /></div>
                          <span>{day}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>
                <section className="panel">
                  <h2>محتاج متابعة</h2>
                  <div className="follow-lines">
                    <div className="follow-line"><span>ليك عند العملاء</span><b>{money(snapshot.receivables)}</b></div>
                    <div className="follow-line"><span>عليك للموردين</span><b>{money(snapshot.payables)}</b></div>
                    <div className="follow-line"><span className="warn-text">أصناف تحت حد الطلب</span><b className="warn-text">{snapshot.lowStockCount}</b></div>
                  </div>
                </section>
              </div>

              <section className="panel">
                <h2>آخر العمليات</h2>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>النوع</th><th>البيان</th><th>الحساب</th><th>المبلغ</th><th>التاريخ</th></tr></thead>
                    <tbody>
                      {snapshot.transactions.length ? snapshot.transactions.slice(0, 12).map((item) => (
                        <tr key={item.id}>
                          <td><span className="pill">{labelForType(item.type)}</span></td>
                          <td>{item.note}</td>
                          <td>{ACCOUNT_NAMES[item.account] || "—"}</td>
                          <td>{money(item.amount)}</td>
                          <td>{dateOf(item.createdAt)}</td>
                        </tr>
                      )) : <tr><td colSpan={5} className="empty-state">لا توجد عمليات مسجلة.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="panel">
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <b>اسم المنصة</b>
                  {renameMode ? (
                    <form onSubmit={saveName} style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                      <input className="rename-input" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} autoFocus maxLength={80} />
                      <button className="primary" type="submit">حفظ</button>
                      <button className="secondary" type="button" onClick={() => setRenameMode(false)}>إلغاء</button>
                    </form>
                  ) : (
                    <><span>{snapshot.name}</span><button className="secondary" onClick={() => { setRenameValue(snapshot.name); setRenameMode(true); }}>تغيير الاسم</button></>
                  )}
                </div>
                <p className="sync-message">{syncMessage}</p>
              </div>
            </div>
          ) : (
            <section className="panel page-note">
              <div>
                <h2>{activePage}</h2>
                <p>تم تجهيز القسم ضمن هيكل النظام. سيتم ربط وظائفه وقاعدة بياناته في مراحل البناء التالية.</p>
                <p className="muted">الأقسام والقائمة مأخوذة من هيكل لوحة التحكم المرسل.</p>
              </div>
            </section>
          )}
        </main>
      </div>

      {modalType && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalType(null); }}>
          <form className="modal" onSubmit={saveOperation}>
            <h2>{modalType === "sale" ? "بيع جديد" : modalType === "purchase" ? "شراء جديد" : "تسجيل مصروف"}</h2>
            <label className="field">البيان
              <input value={note} onChange={(e) => setNote(e.target.value)} required autoFocus maxLength={160} placeholder="اكتب وصف العملية" />
            </label>
            <label className="field">المبلغ
              <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </label>
            <label className="field">الحساب
              <select value={account} onChange={(e) => setAccount(e.target.value)}>
                {ACCOUNT_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
            </label>
            <div className="modal-actions">
              <button className="primary" type="submit">حفظ العملية</button>
              <button className="secondary" type="button" onClick={() => setModalType(null)}>إلغاء</button>
            </div>
            <p className="sync-message">سيتم حفظ العملية محليًا أولًا، ثم إرسالها للأونلاين عند توفر الاتصال.</p>
          </form>
        </div>
      )}
    </>
  );
}