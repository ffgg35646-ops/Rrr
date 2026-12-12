"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AuthSession, EMPTY_SNAPSHOT, LocalOperation, LocalTransaction, ShopSnapshot, localDb
} from "@/lib/local-db";
import { applyShopOperation, normaliseSnapshot } from "@/lib/shop-data";
import ErpWorkspace from "@/components/erp-workspace";

const ACCOUNT_NAMES = ["الخزينة", "البنك", "المحفظة"];
const ACCOUNT_COLORS = ["var(--pri)", "var(--bank)", "var(--wal)"];
const MENU: Record<string, string[]> = {
  "العمليات": ["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات", "السداد"],
  "المخزون والأصناف": ["الأصناف", "تحويلات بين الفروع", "مخزون أول المدة", "الجرد", "تسوية سريعة", "التوالف والهالك", "ملصقات الباركود"],
  "الخزينة والمالية": ["الورديات", "الخزينة", "المصروفات والإيرادات", "الحسابات", "كشف حساب تفصيلي", "العملاء والموردون", "البنوك", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "المحافظ", "التحويلات المالية"],
  "التقارير": ["مركز التقارير", "مركز الاستعلامات", "تقارير المخزون", "تقارير الحسابات", "الحسابات الختامية"],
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
  const [navSearch, setNavSearch] = useState("");
  const syncInProgressRef = useRef(false);

  async function refreshPendingCount() {
    const count = await localDb().pending.count();
    setPendingCount(count);
  }

  async function syncNow(session: AuthSession, watchedOperationId?: string): Promise<string | null> {
    if (!navigator.onLine || !session.token || syncInProgressRef.current) return null;
    syncInProgressRef.current = true;
    let watchedOperationError: string | null = null;
    try {
      const db = localDb();
      const cachedSnapshot = await db.kv.get("snapshot");
      const startingVersion = normaliseSnapshot(cachedSnapshot?.value as Partial<ShopSnapshot> | undefined).version;
      const pending = await db.pending.orderBy("createdAt").toArray();
      let payload: {
        snapshot: ShopSnapshot;
        appliedIds?: string[];
        rejected?: Array<{ id: string; reason: string; retryable?: boolean }>;
      };

      if (pending.length) {
        const response = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
          body: JSON.stringify({ ops: pending })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "فشلت المزامنة.");
        payload = data;
        const rejected = (data.rejected || []) as Array<{ id: string; reason: string; retryable?: boolean }>;
        if (watchedOperationId) {
          watchedOperationError = rejected.find((item) => item.id === watchedOperationId)?.reason || null;
        }
        const finished = new Set([
          ...(data.appliedIds || []),
          ...rejected.filter((item) => !item.retryable).map((item) => item.id)
        ]);
        await db.pending.bulkDelete(Array.from(finished));
        if (rejected.length) {
          const retryable = rejected.some((item) => item.retryable);
          const reasonText = rejected.slice(0, 2).map((item) => item.reason).filter(Boolean).join(" — ");
          setSyncMessage((retryable
            ? "تم اعتماد التحديثات الأونلاين. توجد عمليات محلية ستُعاد محاولتها. "
            : "تم اعتماد بيانات الإنترنت. رُفضت " + rejected.length + " عملية. ") + reasonText);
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

      // Commit the server snapshot and the still-pending local queue in one
      // IndexedDB transaction. A new local save cannot slip between the read
      // and write and be visually overwritten by this sync response.
      let mergedSnapshot = normaliseSnapshot(payload.snapshot);
      let stillPending: LocalOperation[] = [];
      const initialIds = new Set(pending.map((operation) => operation.id));
      const appliedIds = new Set(payload.appliedIds || []);
      const hasRejections = Boolean(payload.rejected?.length);
      const canRebaseNewLocalOps = !hasRejections &&
        pending.every((operation) => appliedIds.has(operation.id)) &&
        payload.snapshot.version === startingVersion + pending.length;
      await db.transaction("rw", db.pending, db.kv, async () => {
        stillPending = await db.pending.orderBy("createdAt").toArray();
        for (const operation of stillPending) {
          // Operations entered while the request was in flight can be rebased
          // only when every in-flight op succeeded and no external online
          // revision appeared during that request.
          if (canRebaseNewLocalOps && !initialIds.has(operation.id) && operation.baseVersion === startingVersion) {
            operation.baseVersion = payload.snapshot.version;
            await db.pending.put(operation);
          }
          try {
            mergedSnapshot = applyShopOperation(mergedSnapshot, operation);
          } catch {
            // Preserve an optimistic local view only when the operation is
            // still valid against the authoritative server snapshot.
          }
        }
        await db.kv.put({ key: "snapshot", value: mergedSnapshot });
      });
      setSnapshot(mergedSnapshot);
      setPendingCount(stillPending.length);
      return watchedOperationError;
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذرت المزامنة؛ تم الاحتفاظ بالعمليات محليًا.");
      return null;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => {
      setIsOnline(true);
      setSyncMessage("عاد الاتصال — جارٍ تحديث بيانات REE من الخادم.");
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncMessage("أوفلاين — العمليات الجديدة تحفظ محليًا وتنتظر عودة الاتصال.");
    };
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
        if (savedSnapshot?.value) setSnapshot(normaliseSnapshot(savedSnapshot.value as Partial<ShopSnapshot>));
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
    // Refresh on the dashboard. Forms keep their draft values stable until
    // the user saves or explicitly requests a manual sync.
    if (navigator.onLine && activePage === "الرئيسية") void syncNow(auth);
    const handleOnline = () => {
      if (activePage === "الرئيسية") void syncNow(auth);
    };
    window.addEventListener("online", handleOnline);
    const interval = window.setInterval(() => {
      if (navigator.onLine && activePage === "الرئيسية") void syncNow(auth);
    }, 15000);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.clearInterval(interval);
    };
  }, [auth, activePage]);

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

  async function commitOperation(type: string, payload: Record<string, any>) {
    const operation: LocalOperation = {
      id: makeId(),
      type,
      payload,
      baseVersion: snapshot.version,
      createdAt: new Date().toISOString()
    };
    const next = applyShopOperation(snapshot, operation);
    await localDb().transaction("rw", localDb().kv, localDb().pending, async () => {
      await localDb().pending.put(operation);
      await localDb().kv.put({ key: "snapshot", value: next });
    });
    setSnapshot(next);
    await refreshPendingCount();
    if (auth && navigator.onLine) {
      const syncError = await syncNow(auth, operation.id);
      if (syncError) throw new Error(syncError);
    } else {
      setSyncMessage("تم الحفظ محليًا. ستتم المزامنة عند عودة الإنترنت، مع أولوية بيانات الأونلاين عند التعارض.");
    }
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
    const nextSnapshot = { ...snapshot, name };
    await localDb().transaction("rw", localDb().kv, localDb().pending, async () => {
      await localDb().pending.put(op);
      await localDb().kv.put({ key: "snapshot", value: nextSnapshot });
    });
    setSnapshot(nextSnapshot);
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
  const labelForType = (type: string) => type === "sale" ? "بيع" : type === "purchase" ? "شراء" : type === "expense" ? "مصروف" : type;
  const navGroups = Object.entries(MENU).map(([group, items]) => ({
    group,
    items: items.filter((item) => item.toLowerCase().includes(navSearch.trim().toLowerCase()))
  })).filter((entry) => !navSearch.trim() || entry.items.length > 0 || entry.group.includes(navSearch.trim()));

  return (
    <>
      <div className="mobile-head">
        <button className="mobile-menu-toggle" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="فتح القائمة">
          {mobileNavOpen ? "✕" : "☰"}
        </button>
        <div className="mobile-brand-mark">R</div>
        <strong>{snapshot.name || "REE"}</strong>
        <span className={"mobile-online-dot " + (isOnline ? "is-online" : "is-offline")} />
      </div>

      <div className="app-shell">
        <aside className={"sidebar" + (mobileNavOpen ? " open" : "")}>
          <div className="brand">
            <div className="brand-logo">R</div>
            <div className="brand-copy">
              <strong>{snapshot.name || "REE"}</strong>
              <small>نظام إدارة المحلات</small>
            </div>
            <span className="brand-version">PRO</span>
          </div>

          <div className="side-search">
            <span>⌕</span>
            <input value={navSearch} onChange={(event) => setNavSearch(event.target.value)} placeholder="ابحث عن شاشة..." aria-label="البحث في القائمة" />
            <kbd>Ctrl K</kbd>
          </div>

          <nav className="nav">
            <button
              className={"nav-home" + (pageIsHome ? " active" : "")}
              onClick={() => { setActivePage("الرئيسية"); setMobileNavOpen(false); }}
            >
              <span className="nav-icon">▦</span><span>الرئيسية</span><i />
            </button>

            {navGroups.map(({ group, items }) => (
              <details
                className="nav-group"
                key={group}
                open={expandedMenu === group || Boolean(navSearch.trim())}
                onToggle={(event) => {
                  if ((event.currentTarget as HTMLDetailsElement).open && !navSearch.trim()) setExpandedMenu(group);
                }}
              >
                <summary>
                  <span className="group-icon">
                    {group === "العمليات" ? "▣" : group === "المخزون والأصناف" ? "⬡" : group === "الخزينة والمالية" ? "▤" : group === "التقارير" ? "▥" : "♙"}
                  </span>
                  <span className="group-copy">
                    <b>{group}</b>
                    <small>
                      {group === "العمليات" ? "المبيعات والشراء والمرتجعات" :
                       group === "المخزون والأصناف" ? "إدارة الأصناف والتحويلات" :
                       group === "الخزينة والمالية" ? "الخزائن والبنوك والمحافظ" :
                       group === "التقارير" ? "المراكز والملخصات التحليلية" : "المستخدمون والفروع"}
                    </small>
                  </span>
                  <span className="chevron">⌄</span>
                </summary>
                <div className="nav-children">
                  {items.map((item) => (
                    <button
                      key={item}
                      className={"nav-item" + (activePage === item ? " active" : "")}
                      onClick={() => { setActivePage(item); setMobileNavOpen(false); }}
                    >
                      {item}
                    </button>
                  ))}
                  {items.length === 0 && navSearch.trim() && <span className="nav-empty">لا توجد نتائج</span>}
                </div>
              </details>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="user-card">
              <div className="user-avatar">{(auth.user.username || "R").slice(0, 1).toUpperCase()}</div>
              <div className="user-meta"><b>{auth.user.username}</b><small>مالك الحساب</small></div>
              <span className="user-help">؟</span>
            </div>
            <button className="logout-button" onClick={logout}><span>⇥</span> تسجيل الخروج</button>
            <div className="sidebar-copyright">REE ERP · إدارة متكاملة للمحل</div>
          </div>
        </aside>

        <div className="main-area">
          <header className="topbar">
            <div className="topbar-right">
              <div className="branch-meta">
                <b>الفرع الرئيسي</b>
                <small>قاعدة بيانات REE الرئيسية</small>
              </div>
              <div className="branch-avatar">R</div>
              <button className="top-menu-button" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="القائمة">☰</button>
            </div>
            <div className="topbar-left">
              <span className="top-icon">♙</span>
              <span className="top-icon">▣</span>
              <span className="top-icon">♧</span>
              <span className="trial-chip">✦ تشغيل REE</span>
              <span className="database-chip">⌄　البيانات الرئيسية</span>
              <span className={"connection-chip " + (isOnline ? "online" : "offline")}>
                <i /> {isOnline ? "متصل" : "أوفلاين"}
              </span>
              {pendingCount > 0 && <span className="pending-chip">{pendingCount} معلقة</span>}
              <button className="sync-button" onClick={() => auth && syncNow(auth)} disabled={!isOnline}>↻ <span>مزامنة</span></button>
            </div>
          </header>

          <main className="main">
            {(pendingCount > 0 || !isOnline || /تعارض|رُفض|تعذر|تثبيت/.test(syncMessage)) && (
              <div className={"sync-notice " + (!isOnline ? "offline" : pendingCount > 0 ? "pending" : "warning")} role="status">
                <span className="sync-notice-dot" />
                <span>{syncMessage}</span>
                {pendingCount > 0 && <b>{pendingCount} عملية تنتظر المزامنة</b>}
              </div>
            )}
            {pageIsHome ? (
              <div className="dashboard-content">
                <div className="demo-banner">
                  <span className="demo-dot" />
                  <b>أنت تشاهد بيانات تجريبية</b>
                  <span>·</span>
                  <button onClick={() => setActivePage("إدارة النظام")}>ابدأ بإدخال بياناتك الحقيقية</button>
                </div>

                <section className="setup-banner">
                  <div className="setup-copy">
                    <small>خطة البداية</small>
                    <b>جاهز لبدء إدارة محلك؟</b>
                    <span>أكمل الخطوات الأساسية لتجهيز نظامك والانطلاق بثقة.</span>
                  </div>
                  <button className="gold-button setup-button" onClick={() => setActivePage("إدارة النظام")}>ابدأ الخطوة <span>←</span></button>
                  <div className="setup-progress"><b>0%</b><span /></div>
                  <div className="setup-count"><b>خلصت 0 من 11</b><small>خطوات البداية تساعدك على تهيئة لوحة التحكم والبدء ببياناتك.</small></div>
                </section>

                <section className="mobile-app-banner">
                  <div className="mobile-app-copy">
                    <b>شغلك موجود كمان على موبايلك</b>
                    <span>استخدم REE من الهاتف أو ثبّته كتطبيق للوصول السريع إلى حسابك.</span>
                    <small>نفس الحساب · نفس البيانات · مزامنة تلقائية عند الاتصال</small>
                    <button className="gold-button install-help" onClick={() => setSyncMessage("لتثبيت REE: افتح قائمة المتصفح على الهاتف واختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.")}>طريقة تثبيت التطبيق</button>
                  </div>
                  <div className="qr-decoration" aria-hidden="true">
                    <svg viewBox="0 0 84 84" role="presentation">
                      <rect width="84" height="84" rx="5" fill="#fff"/>
                      <g fill="#101923">
                        <path d="M5 5h24v24H5zm5 5v14h14V10zM55 5h24v24H55zm5 5v14h14V10zM5 55h24v24H5zm5 5v14h14V60z"/>
                        <path d="M35 5h6v6h-6zm8 0h6v12h-6zm-8 12h6v6h-6zm8 6h6v6h-6zm8-12h6v6h-6zm-16 8h6v6h-6zm8 10h6v6h-6zm8 0h6v6h-6zm8 8h6v6h-6zm8-8h6v6h-6zm8 8h6v6h-6zm-48 8h6v6h-6zm8 0h6v6h-6zm8 0h6v6h-6zm16 0h6v6h-6zm8 8h6v6h-6zm8 8h6v6h-6zm-32 0h6v6h-6zm8 8h6v6h-6zm8 8h6v6h-6zm-24-8h6v6h-6zm40-8h6v6h-6z"/>
                      </g>
                    </svg>
                  </div>
                </section>

                <section className="welcome-row">
                  <div>
                    <h1>صباح الخير، <span>{auth.user.username}</span> <i>✦</i></h1>
                    <small>نتمنى لك يومًا مليئًا بالإنجاز والنجاح.</small>
                  </div>
                  <div className="welcome-tools">
                    <div className="welcome-date">
                      <b>لوحة التحكم الرئيسية</b>
                      <span>{isOnline ? "كل بياناتك متزامنة" : "أنت تعمل دون اتصال"}</span>
                    </div>
                    {renameMode ? (
                      <form className="rename-form" onSubmit={saveName}>
                        <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} aria-label="اسم المنصة" autoFocus maxLength={80} />
                        <button className="rename-save" type="submit">حفظ</button>
                        <button className="rename-cancel" type="button" onClick={() => setRenameMode(false)}>إلغاء</button>
                      </form>
                    ) : (
                      <button className="rename-toggle" onClick={() => { setRenameValue(snapshot.name); setRenameMode(true); }}>تغيير اسم المنصة</button>
                    )}
                  </div>
                </section>

                <section className="quick-actions" aria-label="اختصارات سريعة">
                  <button onClick={() => setActivePage("المبيعات")}><span>▱</span> المبيعات</button>
                  <button onClick={() => setActivePage("المشتريات")}><span>♧</span> المشتريات</button>
                  <button onClick={() => setActivePage("السداد")}><span>▤</span> السدادات</button>
                  <button onClick={() => setActivePage("تحويلات بين الفروع")}><span>↕</span> حركة الأصناف</button>
                  <button onClick={() => setActivePage("الأصناف")}><span>⬡</span> إضافة صنف</button>
                  <button onClick={() => setActivePage("العملاء والموردون")}><span>♙</span> إضافة عميل/مورد</button>
                </section>

                <section className="dashboard-section">
                  <div className="section-heading"><b>البيع والشراء</b><span /></div>
                  <div className="stats metric-grid">
                    {[
                      { label: "مبيعات اليوم", tag: "اليوم", value: snapshot.week[6] || 0, icon: "▱", color: "emerald", note: "إجمالي فواتير اليوم" },
                      { label: "مبيعات آخر 7 أيام", tag: "هذا الأسبوع", value: weekTotal, icon: "⌁", color: "gold", note: "ملخص حركة البيع" },
                      { label: "مشتريات", tag: "المشتريات", value: snapshot.buy, icon: "🛒", color: "amber", note: "إجمالي قيمة المشتريات" },
                      { label: "مصروفات", tag: "المصروفات", value: snapshot.exp, icon: "↶", color: "rose", note: "إجمالي المصروفات" },
                      { label: "إجمالي السيولة", tag: "الرصيد الحالي", value: total, icon: "▣", color: "cyan", note: "كل الأرصدة المتاحة" }
                    ].map((item) => (
                      <article className={"metric-card " + item.color} key={item.label}>
                        <div className="metric-top"><span className="metric-tag">{item.tag}</span><span className="metric-icon">{item.icon}</span></div>
                        <div className="metric-label">{item.label}</div>
                        <b className="metric-value">{money(item.value)}</b>
                        <small>{item.note}</small>
                      </article>
                    ))}
                  </div>
                </section>

                <section className="dashboard-section">
                  <div className="section-heading"><b>الخزينة والمالية</b><span /></div>
                  <div className="stats finance-grid">
                    {snapshot.balances.map((value, index) => (
                      <article className={"finance-card " + ["cash", "bank", "wallet"][index]} key={ACCOUNT_NAMES[index]}>
                        <div className="finance-top"><span>رصيد</span><i>{["▣", "⌂", "▤"][index]}</i></div>
                        <small>أرصدة {ACCOUNT_NAMES[index]}</small>
                        <b>{money(value)}</b>
                        <span className="finance-footer">الرصيد المتاح حاليًا</span>
                      </article>
                    ))}
                  </div>
                </section>

                <div className="two-col dashboard-bottom">
                  <section className="panel chart-panel">
                    <div className="panel-heading"><h2>مبيعات آخر 7 أيام</h2><span>ملخص أسبوعي</span></div>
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
                  <section className="panel follow-panel">
                    <div className="panel-heading"><h2>محتاج متابعة</h2><span>ملخص الحسابات</span></div>
                    <div className="follow-lines">
                      <div className="follow-line"><span>ليك عند العملاء</span><b>{money(snapshot.receivables)}</b></div>
                      <div className="follow-line"><span>عليك للموردين</span><b>{money(snapshot.payables)}</b></div>
                      <div className="follow-line"><span className="warn-text">أصناف تحت حد الطلب</span><b className="warn-text">{snapshot.lowStockCount}</b></div>
                    </div>
                  </section>
                </div>

                <section className="panel recent-panel">
                  <div className="panel-heading"><h2>آخر العمليات</h2><span>أحدث الحركات المسجلة</span></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>النوع</th><th>البيان</th><th>الحساب</th><th>المبلغ</th></tr></thead>
                      <tbody>
                        {snapshot.transactions.length ? snapshot.transactions.slice(0, 12).map((item) => (
                          <tr key={item.id}>
                            <td><span className="pill">{labelForType(item.type)}</span></td>
                            <td>{item.note}</td>
                            <td>{ACCOUNT_NAMES[item.account] || "—"}</td>
                            <td>{money(item.amount)}</td>
                          </tr>
                        )) : <tr><td colSpan={4} className="empty-state">لا توجد عمليات مسجلة.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            ) : (
              <ErpWorkspace page={activePage} snapshot={snapshot} onCommit={commitOperation} />
            )}
          </main>
        </div>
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