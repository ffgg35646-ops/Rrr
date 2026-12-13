"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AuthSession, EMPTY_SNAPSHOT, LocalOperation, ShopSnapshot, localDb, type LocalUserRecord
} from "@/lib/local-db";
import { applyShopOperation, normaliseSnapshot } from "@/lib/shop-data";
import { canAccessPage, canPerformSyncOperation, isPrivilegedRole, projectSnapshotForRole } from "@/lib/permissions";
import { syncBearerForSession } from "@/lib/sync-policy";
import ErpWorkspace from "@/components/erp-workspace";

const ACCOUNT_NAMES = ["الخزينة", "البنك", "المحفظة"];
const MENU: Record<string, string[]> = {
  "العمليات": ["إضافة فاتورة", "إضافة طلب شراء", "عروض الأسعار", "المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات", "السداد", "إضافة عملية دفع عميل", "نقاط البيع"],
  "المخزون والأصناف": ["المخزون", "الأصناف", "تحويلات بين الفروع", "مخزون أول المدة", "الجرد", "تسوية سريعة", "التوالف والهالك", "ملصقات الباركود"],
  "الخزينة والمالية": ["المالية والمحاسبة", "الورديات", "الخزينة", "المصروفات والإيرادات", "الحسابات", "كشف حساب تفصيلي", "العملاء والموردون", "إضافة عميل", "إضافة مورد", "البنوك", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "المحافظ", "التحويلات المالية"],
  "التقارير": ["مركز التقارير", "تقارير المبيعات", "نظام إدارة الموارد البشرية (HRMS)", "التقارير المالية والموارد البشرية", "مركز الاستعلامات", "تقارير المخزون", "تقارير الحسابات", "الحسابات الختامية"],
  "إدارة النظام": ["المستخدمين", "المستخدمين المحليين", "ربط الجهاز والمزامنة", "الفروع", "البائعين", "العمولات", "الإعدادات"],
  "الأنظمة المتخصصة": ["دليل الأنظمة", "نظام إدارة العيادات", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة"],
  "مساحتي": ["ملاحظاتي", "النسخ الاحتياطي"]
};

type LoginResponse = {
  token: string;
  user: AuthSession["user"];
  offlineCredential: AuthSession["offlineCredential"];
  error?: string;
  message?: string;
  verificationRequired?: boolean;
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
  const [loginUsername, setLoginUsername] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [loginMode, setLoginMode] = useState<"online" | "local">("online");
  const [localUsers, setLocalUsers] = useState<LocalUserRecord[]>([]);
  const [selectedLocalUser, setSelectedLocalUser] = useState("admin");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [activePage, setActivePage] = useState("الرئيسية");
  const [expandedMenu, setExpandedMenu] = useState("العمليات");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [renameMode, setRenameMode] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [navSearch, setNavSearch] = useState("");
  const syncInProgressRef = useRef(false);
  const viewSnapshot = useMemo(() => auth
    ? projectSnapshotForRole(snapshot, auth.user.role, auth.user.username, auth.user.branchId || "")
    : snapshot, [snapshot, auth]);

  async function refreshPendingCount() {
    const count = await localDb().pending.count();
    setPendingCount(count);
  }

  async function syncNow(session: AuthSession, watchedOperationId?: string): Promise<string | null> {
    const bearer = syncBearerForSession(session);
    if (!navigator.onLine || !bearer || syncInProgressRef.current) {
      if (navigator.onLine && session.localUser && !bearer && session.user.id !== "local-admin") {
        setSyncMessage("هذا المستخدم محلي فقط. لتمكين المزامنة اربطه بحساب موظف أونلاين من شاشة المستخدمين المحليين.");
      }
      return null;
    }
    syncInProgressRef.current = true;
    let watchedOperationError: string | null = null;
    let uploadedCount = 0;
    try {
      const db = localDb();
      const savedDevice = await db.kv.get("deviceId");
      const deviceId = typeof savedDevice?.value === "string" ? savedDevice.value : makeId();
      if (!savedDevice?.value) await db.kv.put({ key: "deviceId", value: deviceId });

      const pending = await db.pending.orderBy("createdAt").toArray();
      if (pending.length) {
        // Keep every sync request below Vercel's default 4.5 MB request limit.
        // Notes contain base64-encoded images, so count the serialized JSON bytes,
        // not the original image sizes.
        const maxSyncBodyBytes = 3.5 * 1024 * 1024;
        const batches: LocalOperation[][] = [];
        let currentBatch: LocalOperation[] = [];
        const requestSize = (operations: LocalOperation[]) =>
          new TextEncoder().encode(JSON.stringify({ ops: operations, deviceId })).byteLength;
        for (const operation of pending) {
          const candidate = [...currentBatch, operation];
          if (requestSize(candidate) <= maxSyncBodyBytes) {
            currentBatch = candidate;
            continue;
          }
          if (currentBatch.length) {
            batches.push(currentBatch);
            currentBatch = [];
          }
          if (requestSize([operation]) > maxSyncBodyBytes) {
            throw new Error("إحدى العمليات أكبر من حد المزامنة الآمن. قلّل حجم المرفقات أو الصور ثم أعد المحاولة.");
          }
          currentBatch = [operation];
        }
        if (currentBatch.length) batches.push(currentBatch);

        const rejected: Array<{ id: string; reason: string; retryable?: boolean }> = [];
        let data: any = null;
        for (const batch of batches) {
          const response = await fetch("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer },
            body: JSON.stringify({ ops: batch, deviceId })
          });
          const batchData = await response.json();
          if (!response.ok) throw new Error(batchData.error || "فشلت مزامنة إحدى دفعات العمليات المحلية.");
          data = batchData;
          if (Array.isArray(batchData.rejected)) rejected.push(...batchData.rejected);
          const acceptedIds = (batchData.appliedIds || []) as string[];
          uploadedCount += acceptedIds.length;
          if (acceptedIds.length) await db.pending.bulkDelete(acceptedIds);
        }
        if (watchedOperationId) {
          watchedOperationError = rejected.find((item) => item.id === watchedOperationId)?.reason || null;
        }

        const remaining = await db.pending.count();
        setPendingCount(remaining);
        if (rejected.length || remaining > 0) {
          // Do not let a rejected local edit block remote downloads forever.
          // Fetch the authoritative cloud snapshot, then re-apply every still-
          // queued local operation as a local overlay. The queue is preserved
          // so the user can revise a conflicting record and retry it.
          const bootstrap = await fetch("/api/sync?bootstrap=1", {
            headers: { Authorization: "Bearer " + bearer }
          });
          const cloudData = await bootstrap.json();
          if (!bootstrap.ok) throw new Error(cloudData.error || "تعذر تحديث بيانات الأجهزة الأخرى بعد التعارض.");
          const cloud = normaliseSnapshot(cloudData.snapshot as Partial<ShopSnapshot>);
          cloud.version = Number(cloudData.cursor ?? cloud.version);
          let reconciled = cloud;
          const overlayErrors: string[] = [];
          await db.transaction("rw", db.kv, db.pending, async () => {
            const queued = await db.pending.orderBy("createdAt").toArray();
            for (const operation of queued) {
              try {
                reconciled = applyShopOperation(reconciled, operation);
              } catch (error) {
                overlayErrors.push(error instanceof Error ? error.message : "تعذر عرض إحدى العمليات المحلية.");
              }
            }
            reconciled.version = cloud.version;
            await db.kv.put({ key: "snapshot", value: reconciled });
            await db.kv.put({ key: "syncCursor", value: cloud.version });
          });
          setSnapshot(reconciled);
          const queuedCount = await db.pending.count();
          setPendingCount(queuedCount);
          const reasonText = rejected.slice(0, 2).map((item) => item.reason).filter(Boolean).join(" — ");
          const overlayText = overlayErrors.length ? " تعذر إظهار بعض التعديلات المتعارضة محليًا: " + overlayErrors.slice(0, 2).join(" — ") : "";
          setSyncMessage(
            "تم تنزيل أحدث بيانات السحابة. بقيت " + queuedCount +
            " عملية محلية للمراجعة ولم نحذفها." + (reasonText ? " " + reasonText : "") + overlayText
          );
          return watchedOperationError;
        }

        // All uploaded operations were accepted; keep the local result and
        // advance the revision before incrementally pulling remote events.
        const stored = await db.kv.get("snapshot");
        if (stored?.value && data.snapshot?.version) {
          const local = normaliseSnapshot(stored.value as Partial<ShopSnapshot>);
          local.version = Number(data.snapshot.version);
          await db.kv.put({ key: "snapshot", value: local });
          setSnapshot(local);
        }
      }

      // Bootstrap only truly new installations. Existing local snapshots are
      // never replaced: resume from their last known revision and replay the
      // server change log. If the server cannot provide a complete history,
      // the pull endpoint will refuse to advance this device's cursor.
      let cursorRecord = await db.kv.get("syncCursor");
      if (typeof cursorRecord?.value !== "number") {
        const response = await fetch("/api/sync?bootstrap=1", {
          headers: { Authorization: "Bearer " + bearer }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل نقطة البداية للمزامنة.");
        const storedLocal = await db.kv.get("snapshot");
        if (!storedLocal?.value) {
          const cloud = normaliseSnapshot(data.snapshot as Partial<ShopSnapshot>);
          cloud.version = Number(data.cursor ?? cloud.version);
          const principal = data.principal as { username?: string; role?: string; branchId?: string } | undefined;
          const nextSession = principal && (!session.localUser || session.remoteStaff)
            ? {
                ...session,
                user: { ...session.user, username: String(principal.username || session.user.username), role: String(principal.role || session.user.role), branchId: String(principal.branchId || "") },
                ...(session.remoteStaff ? { remoteUsername: String(principal.username || session.user.username) } : {})
              }
            : session;
          await db.transaction("rw", db.kv, db.localUsers, async () => {
            await db.kv.put({ key: "snapshot", value: cloud });
            await db.kv.put({ key: "syncCursor", value: cloud.version });
            if (nextSession !== session) {
              await db.kv.put({ key: "auth", value: nextSession });
              if (session.remoteStaff) await db.kv.put({ key: "localAuth:" + session.user.id, value: nextSession });
            }
            if (session.remoteStaff && principal) {
              await db.localUsers.update(session.user.id, {
                remoteUsername: String(principal.username || session.user.username),
                role: String(principal.role || session.user.role),
                branchId: String(principal.branchId || ""),
                updatedAt: new Date().toISOString()
              });
            }
          });
          if (nextSession !== session) setAuth(nextSession);
          setSnapshot(cloud);
          setSyncMessage("تم ربط الجهاز الجديد بقاعدة البيانات المشتركة وتحديث صلاحيات المستخدم.");
          return watchedOperationError;
        }

        const localVersion = Number((storedLocal.value as Partial<ShopSnapshot>).version || 1);
        const cloudVersion = Number(data.cursor || 1);
        if (localVersion > cloudVersion) {
          setSyncMessage("حافظنا على بيانات هذا الجهاز؛ توجد بيانات محلية أحدث من السحابة وتحتاج مراجعة قبل الربط.");
          return watchedOperationError;
        }
        await db.kv.put({ key: "syncCursor", value: localVersion });
        cursorRecord = { key: "syncCursor", value: localVersion };
      }

      // Pull only events newer than this device's own durable cursor.
      const response = await fetch("/api/sync?since=" + encodeURIComponent(String(cursorRecord.value)), {
        headers: { Authorization: "Bearer " + bearer }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تنزيل تحديثات الأجهزة الأخرى.");
      if (data.complete === false) {
        setSyncMessage("لم نغيّر بياناتك المحلية: سجل التغييرات السحابي لا يحتوي تاريخًا كاملًا لهذا الجهاز القديم. يلزم ترحيل آمن قبل متابعة المزامنة.");
        return watchedOperationError;
      }

      // Role or branch changes alter which records this client is allowed to
      // cache. Re-bootstrap the projected snapshot instead of advancing over
      // events that were hidden under the previous permissions.
      const currentStored = await db.kv.get("snapshot");
      const currentLocal = normaliseSnapshot(currentStored?.value as Partial<ShopSnapshot> | undefined);
      const roleDefinitions = Array.isArray(data.roleDefinitions) ? data.roleDefinitions : currentLocal.systemSettings.roles;
      const roleDefinitionsChanged = JSON.stringify(currentLocal.systemSettings.roles) !== JSON.stringify(roleDefinitions);
      const principal = data.principal as { username?: string; role?: string; branchId?: string } | undefined;
      const shouldRefreshPrincipal = Boolean(principal && (!session.localUser || session.remoteStaff) && (
        String(principal.username || "") !== session.user.username ||
        String(principal.role || "") !== session.user.role ||
        String(principal.branchId || "") !== String(session.user.branchId || "")
      ));
      if (roleDefinitionsChanged || shouldRefreshPrincipal) {
        const bootstrap = await fetch("/api/sync?bootstrap=1", {
          headers: { Authorization: "Bearer " + bearer }
        });
        const bootstrapData = await bootstrap.json();
        if (!bootstrap.ok) throw new Error(bootstrapData.error || "تعذر تحديث بيانات الصلاحيات.");
        const refreshed = normaliseSnapshot(bootstrapData.snapshot as Partial<ShopSnapshot>);
        refreshed.version = Number(bootstrapData.cursor ?? refreshed.version);
        const refreshedPrincipal = bootstrapData.principal as { username?: string; role?: string; branchId?: string } | undefined;
        const nextSession = refreshedPrincipal && (!session.localUser || session.remoteStaff)
          ? {
              ...session,
              user: { ...session.user, username: String(refreshedPrincipal.username || session.user.username), role: String(refreshedPrincipal.role || session.user.role), branchId: String(refreshedPrincipal.branchId || "") },
              ...(session.remoteStaff ? { remoteUsername: String(refreshedPrincipal.username || session.user.username) } : {})
            }
          : session;
        const overlayErrors: string[] = [];
        await db.transaction("rw", db.kv, db.pending, db.localUsers, async () => {
          const queued = await db.pending.orderBy("createdAt").toArray();
          for (const operation of queued) {
            try { Object.assign(refreshed, applyShopOperation(refreshed, operation)); }
            catch (error) { overlayErrors.push(error instanceof Error ? error.message : "تعذر عرض عملية محلية بعد تحديث الصلاحيات."); }
          }
          refreshed.version = Number(bootstrapData.cursor ?? refreshed.version);
          await db.kv.put({ key: "snapshot", value: refreshed });
          await db.kv.put({ key: "syncCursor", value: refreshed.version });
          if (nextSession !== session) {
            await db.kv.put({ key: "auth", value: nextSession });
            if (session.remoteStaff) await db.kv.put({ key: "localAuth:" + session.user.id, value: nextSession });
          }
          if (session.remoteStaff && refreshedPrincipal) {
            await db.localUsers.update(session.user.id, {
              remoteUsername: String(refreshedPrincipal.username || session.user.username),
              role: String(refreshedPrincipal.role || session.user.role),
              branchId: String(refreshedPrincipal.branchId || ""),
              updatedAt: new Date().toISOString()
            });
          }
        });
        if (nextSession !== session) setAuth(nextSession);
        setSnapshot(refreshed);
        setPendingCount(await db.pending.count());
        setSyncMessage("تم تحديث بياناتك حسب الصلاحيات والفرع الحاليين." + (overlayErrors.length ? " بعض العمليات المحلية تحتاج مراجعة." : ""));
        return watchedOperationError;
      }

      // Never merge remote changes over edits that were created while the
      // network request was in flight. Leave the cursor unchanged and retry.
      if (await db.pending.count()) {
        setPendingCount(await db.pending.count());
        setSyncMessage("هناك تعديلات محلية جديدة؛ سنرفعها قبل تنزيل تحديثات الأجهزة الأخرى.");
        return watchedOperationError;
      }

      const stored = await db.kv.get("snapshot");
      let nextSnapshot = normaliseSnapshot(stored?.value as Partial<ShopSnapshot> | undefined);
      const events = Array.isArray(data.events) ? data.events as Array<{
        id: string; sequence: number; deviceId?: string; operation?: LocalOperation
      }> : [];

      for (const event of events) {
        // This device already applied its own operation locally before upload.
        if (event.deviceId !== deviceId && event.operation) {
          nextSnapshot = applyShopOperation(nextSnapshot, event.operation);
        }
        nextSnapshot.version = Number(event.sequence || nextSnapshot.version);
      }
      if (Array.isArray(data.roleDefinitions)) {
        nextSnapshot.systemSettings = {
          ...nextSnapshot.systemSettings,
          roles: data.roleDefinitions
        };
      }
      nextSnapshot.version = Number(data.cursor ?? nextSnapshot.version);

      await db.transaction("rw", db.kv, async () => {
        await db.kv.put({ key: "snapshot", value: nextSnapshot });
        await db.kv.put({ key: "syncCursor", value: nextSnapshot.version });
      });
      setSnapshot(nextSnapshot);
      setPendingCount(await db.pending.count());
      setSyncMessage(uploadedCount || events.length
        ? "اكتملت المزامنة — أُرسل " + uploadedCount + " عملية واستُلم " + events.length + " تحديث من الطرف الآخر."
        : "المزامنة مكتملة — لا توجد تغييرات جديدة.");
      return watchedOperationError;
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذرت المزامنة؛ بياناتك محفوظة محليًا.");
      return null;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const verification = new URLSearchParams(window.location.search).get("verification");
    if (verification === "success") setLoginError("تم تأكيد البريد الإلكتروني بنجاح. يمكنك تسجيل الدخول الآن.");
    else if (verification === "error") setLoginError("تعذر التحقق من البريد بسبب محاولات متكررة. حاول لاحقًا.");
    else if (verification === "expired" || verification === "invalid") setLoginError("رابط التأكيد غير صالح أو انتهت صلاحيته. أعد طلب رسالة تأكيد.");
    const onOnline = () => {
      setIsOnline(true);
      setSyncMessage("عاد الاتصال — يلزم تفعيل الحساب المحلي على السحابة.");
      void (async () => {
        const saved = (await localDb().kv.get("auth"))?.value as AuthSession | undefined;
        if (saved?.pendingRegistration) {
          setLoginUsername(saved.user.username);
          setLoginEmail(saved.user.email || "");
          setAuthMode("register");
          setAuth(null);
        }
      })();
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
        const desktop = Boolean((window as Window & { rrrDesktop?: unknown }).rrrDesktop);
        if (desktop) {
          setLoginMode("local");
          let users = await db.localUsers.toArray();
          if (!users.length) {
            const salt = makeId().replace(/-/g, "");
            const localAdmin: LocalUserRecord = { id: "local-admin", username: "admin", role: "admin", salt, passwordHash: await passwordDigest("1234", salt), active: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
            try { await db.localUsers.add(localAdmin); } catch { /* Another startup pass may have created the first administrator. */ }
            users = await db.localUsers.toArray();
          }
          setLocalUsers(users.filter((user) => user.active).sort((x, y) => x.username.localeCompare(y.username)));
          const firstActive = users.find((user) => user.active);
          if (firstActive) setSelectedLocalUser(firstActive.id);
        }
        const savedAuth = await db.kv.get("auth");
        const savedSnapshot = await db.kv.get("snapshot");
        if (savedAuth?.value && !(savedAuth.value as AuthSession).localUser) setAuth(savedAuth.value as AuthSession);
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
    // Keep synchronization active on every screen, not only the dashboard.
    if (navigator.onLine) void syncNow(auth);
    const handleOnline = () => {
      setIsOnline(true);
      setSyncMessage("عاد الإنترنت — جارٍ رفع العمليات المحفوظة محليًا.");
      void syncNow(auth);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncMessage("وضع أوفلاين — جميع التعديلات تُحفظ محليًا.");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const interval = window.setInterval(() => {
      if (navigator.onLine) void syncNow(auth);
    }, 15000);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.clearInterval(interval);
    };
  }, [auth]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    const username = loginUsername.trim();
    const db = localDb();
    try {
      if (loginMode === "local") {
        const selected = await db.localUsers.get(selectedLocalUser);
        if (!selected || !selected.active) throw new Error("اختر مستخدمًا محليًا نشطًا.");
        const digest = await passwordDigest(loginPassword, selected.salt);
        if (digest !== selected.passwordHash) throw new Error("كلمة المرور غير صحيحة.");

        const saved = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const deviceToken = (await db.kv.get("deviceToken"))?.value as string | undefined;
        const offlineCredential = { salt: selected.salt, hash: selected.passwordHash };
        let session: AuthSession;

        if (selected.remoteUsername?.trim()) {
          if (navigator.onLine) {
            const response = await fetch("/api/auth/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ username: selected.remoteUsername.trim(), password: loginPassword })
            });
            const data = await response.json() as LoginResponse;
            if (!response.ok) throw new Error(data.error || "تعذر التحقق من حساب الموظف الأونلاين.");
            session = {
              token: data.token,
              deviceToken,
              user: { ...data.user, id: selected.id },
              offlineCredential,
              localUser: true,
              remoteStaff: true,
              remoteUsername: selected.remoteUsername.trim(),
              offline: false
            };
            await db.kv.put({ key: "localAuth:" + selected.id, value: session });
          } else {
            const cached = (await db.kv.get("localAuth:" + selected.id))?.value as AuthSession | undefined;
            if (!cached?.remoteStaff || !cached.token || cached.remoteUsername !== selected.remoteUsername.trim()) {
              throw new Error("هذا المستخدم مرتبط بحساب أونلاين، ويجب تسجيل دخوله مرة واحدة بالإنترنت قبل استخدامه أوفلاين.");
            }
            session = { ...cached, offlineCredential, deviceToken, offline: true };
          }
        } else {
          session = {
            token: "",
            deviceToken: selected.id === "local-admin" ? deviceToken : undefined,
            user: { id: selected.id, username: selected.username, role: selected.role === "user" ? "موظف" : selected.role, branchId: selected.branchId },
            offlineCredential,
            localUser: true,
            offline: !navigator.onLine
          };
        }

        await db.kv.put({ key: "auth", value: session });
        setAuth(session);
        setLoginPassword("");
        if (session.remoteStaff) {
          setSyncMessage(session.offline
            ? "تم الدخول أوفلاين بحساب الموظف المحفوظ. ستُرسل العمليات عند عودة الاتصال ما دامت جلسة الحساب صالحة."
            : "تم التحقق من حساب الموظف على الخادم. ستُطبق صلاحياته وفرعه عند المزامنة.");
        } else if (selected.id === "local-admin" && session.deviceToken) {
          setSyncMessage("تم الدخول كمدير الجهاز. الجهاز مرتبط ويمكنه مزامنة بيانات المؤسسة.");
        } else {
          setSyncMessage("تم الدخول محليًا. هذا الحساب لا يزامن بيانات المؤسسة حتى يتم ربطه بحساب موظف أونلاين.");
        }
      } else if (authMode === "register") {
        const savedLocalAuth = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const accountId = savedLocalAuth?.pendingRegistration ? (savedLocalAuth.user.accountId || makeId()) : makeId();
        const storeId = savedLocalAuth?.pendingRegistration ? (savedLocalAuth.user.storeId || makeId()) : makeId();
        const salt = makeId().replace(/-/g, "");
        const hash = await passwordDigest(loginPassword, salt);
        if (navigator.onLine) {
          const response = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, email: loginEmail, password: loginPassword, accountId, storeId }) });
          const data = await response.json() as LoginResponse;
          if (!response.ok) throw new Error(data.error || "تعذر إنشاء الحساب.");
          if (data.verificationRequired) { setLoginError(data.message || "تحقق من بريدك الإلكتروني لتفعيل الحساب."); return; }
          const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential || { salt: "", hash: "" } };
          await db.kv.put({ key: "auth", value: session });
          setAuth(session); setLoginPassword("");
          setSyncMessage("تم إنشاء الحساب وربطه بالمحل. جارٍ تجهيز المزامنة.");
          await syncNow(session);
        } else {
          const session: AuthSession = { token: "", user: { id: accountId, username, email: loginEmail.trim().toLowerCase(), role: "owner", accountId, storeId }, offlineCredential: { salt, hash }, pendingRegistration: true, offline: true };
          await db.kv.put({ key: "auth", value: session });
          setAuth(session); setLoginPassword("");
          setSyncMessage("تم إنشاء الحساب محليًا. عند عودة الإنترنت أدخل بياناتك مرة أخرى لتسجيله وربطه بالسحابة.");
        }
      } else if (navigator.onLine) {
        const cached = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const endpoint = cached?.pendingRegistration ? "/api/auth/register" : "/api/auth/login";
        const payload = cached?.pendingRegistration ? { username, email: loginEmail, password: loginPassword, accountId: cached.user.accountId, storeId: cached.user.storeId } : { username, password: loginPassword };
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const data = await response.json() as LoginResponse;
        if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول.");
        const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential };
        await db.kv.put({ key: "auth", value: session }); setAuth(session); setLoginPassword("");
        setSyncMessage("تم تسجيل الدخول. جارٍ مزامنة بيانات هذا المحل.");
        await syncNow(session);
      } else {
        const cached = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        if (!cached || cached.user.username !== username || !cached.offlineCredential) throw new Error("لا يوجد حساب محفوظ على هذا الجهاز. أنشئ الحساب أو سجل الدخول أولًا.");
        const digest = await passwordDigest(loginPassword, cached.offlineCredential.salt);
        if (digest !== cached.offlineCredential.hash) throw new Error("كلمة المرور غير صحيحة.");
        const offlineSession = { ...cached, offline: true }; setAuth(offlineSession); setLoginPassword("");
        setSyncMessage(cached.pendingRegistration ? "الحساب محلي ولم يُربط بالسحابة بعد. اتصل بالإنترنت لتفعيله." : "وضع أوفلاين — التعديلات تُحفظ محليًا وتنتظر المزامنة.");
      }
    } catch (error) { setLoginError(error instanceof Error ? error.message : "حدث خطأ أثناء تسجيل الدخول."); }
    finally { setLoginBusy(false); }
  }
  async function manualSync() {
    if (!auth) return;
    if (!navigator.onLine) { setSyncMessage("لا يوجد اتصال بالإنترنت. لم يتم تنفيذ التحديث."); return; }
    if (!isPrivilegedRole(auth.user.role) && !auth.localUser) {
      await syncNow(auth);
      return;
    }
    if (auth.localUser) {
      const canSyncAsStaff = Boolean(auth.remoteStaff && auth.token);
      const canSyncAsDeviceOwner = auth.user.id === "local-admin" && Boolean(auth.deviceToken);
      if (!canSyncAsStaff && !canSyncAsDeviceOwner) {
        setSyncMessage("هذا المستخدم محلي فقط ولا يملك حساب موظف أونلاين مرتبطًا. لن تُرفع عملياته بصلاحيات المدير.");
        return;
      }
      await syncNow(auth);
      return;
    }
    try {
      const response = await fetch("/api/device/account-status", { headers: { Authorization: "Bearer " + auth.token } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر التحقق من اتصال البرنامج.");
      if (!data.linked) { setSyncMessage("لا يوجد برنامج Windows مرتبط بهذا الحساب."); return; }
      if (!data.online) { setSyncMessage("البرنامج غير متصل بالإنترنت. لم يتم اعتبار التحديث ناجحًا."); return; }
      setSyncMessage("البرنامج متصل — جارٍ تبادل التحديثات.");
      await syncNow(auth);
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذر تحديث البيانات من البرنامج.");
    }
  }

  async function logout() {
    if (!auth?.pendingRegistration) await localDb().kv.delete("auth");
    const activeLocalUsers = await localDb().localUsers.filter((user) => user.active).toArray();
    setLocalUsers(activeLocalUsers);
    if (activeLocalUsers[0]) setSelectedLocalUser(activeLocalUsers[0].id);
    setAuth(null);
    setActivePage("الرئيسية");
  }

  function pendingEntityKey(operation: LocalOperation): string {
    const payload = operation.payload || {};
    if (operation.type === "note.save") {
      const note = payload.note as { id?: string } | undefined;
      return note?.id ? "note:" + note.id : "";
    }
    if (operation.type === "note.delete") return payload.noteId ? "note:" + String(payload.noteId) : "";
    if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
      const record = payload.record as { id?: string } | undefined;
      const id = operation.type === "business.record.save" ? record?.id : payload.recordId;
      return id ? "business:" + String(payload.systemKey || "") + ":" + String(payload.moduleKey || "") + ":" + String(id) : "";
    }
    if (operation.type === "hrms.save") {
      const record = payload.record as { id?: string } | undefined;
      return record?.id ? "hrms:" + String(payload.kind || "") + ":" + record.id : "";
    }
    return "";
  }

  async function commitOperation(type: string, payload: Record<string, unknown>) {
    const actor = auth?.user.username || "offline";
    const stampedPayload: Record<string, unknown> = { ...payload };
    const nestedKey = type === "note.save" ? "note"
      : type === "business.record.save" || type === "hrms.save" ? "record"
      : type === "invoice.create" ? "invoice"
      : type === "voucher.create" ? "voucher"
      : type === "party.save" ? "party"
      : type === "item.save" ? "item"
      : type === "quote.save" ? "quote"
      : type === "purchaseOrder.save" ? "purchaseOrder"
      : type === "user.save" ? "user"
      : type === "branch.save" ? "branch"
      : type === "seller.save" ? "seller"
      : "";
    if (nestedKey) {
      const record = stampedPayload[nestedKey] as Record<string, unknown> | undefined;
      if (record) {
        stampedPayload[nestedKey] = type === "note.save"
          ? { ...record, ownerId: actor }
          : { ...record, createdBy: String(record.createdBy || actor) };
      }
    }
    if (["expense.create", "stock.request"].includes(type)) stampedPayload.createdBy = actor;

    const operation: LocalOperation = {
      id: makeId(),
      type,
      payload: stampedPayload,
      baseVersion: snapshot.version,
      createdAt: new Date().toISOString()
    };
    if (auth && !canPerformSyncOperation(snapshot, auth.user.role, operation, auth.user.username, auth.user.branchId || "")) {
      throw new Error("ليس لديك صلاحية لتنفيذ هذه العملية. راجع مدير المؤسسة لتحديث دورك.");
    }
    const next = applyShopOperation(snapshot, operation);
    await localDb().transaction("rw", localDb().kv, localDb().pending, async () => {
      const entityKey = pendingEntityKey(operation);
      if (entityKey) {
        const queued = await localDb().pending.toArray();
        const superseded = queued.filter(item => pendingEntityKey(item) === entityKey).map(item => item.id);
        if (superseded.length) await localDb().pending.bulkDelete(superseded);
      }
      await localDb().pending.put(operation);
      await localDb().kv.put({ key: "snapshot", value: next });
    });
    setSnapshot(next);
    await refreshPendingCount();
    if (auth && navigator.onLine && (auth.token || auth.deviceToken)) {
      // Saving locally is the successful operation. Cloud sync is secondary
      // and must never turn a completed local save into a reported failure.
      await syncNow(auth, operation.id);
    } else {
      setSyncMessage("تم الحفظ محليًا أولًا. ستتم مزامنة العملية تلقائيًا عند توفر الإنترنت.");
    }
  }

  async function saveName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = renameValue.trim();
    if (!name) return;
    const renameOperation: LocalOperation = {
      id: "permission-check", type: "rename", payload: { name },
      baseVersion: snapshot.version, createdAt: new Date().toISOString()
    };
    if (!auth || !canPerformSyncOperation(snapshot, auth.user.role, renameOperation, auth.user.username, auth.user.branchId || "")) {
      setSyncMessage("ليس لديك صلاحية لتغيير اسم المنصة.");
      return;
    }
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
    if (auth && navigator.onLine && (auth.token || auth.deviceToken)) await syncNow(auth);
    else setSyncMessage("تم حفظ الاسم محليًا أولًا. اربط الجهاز بحساب الموقع لتفعيل المزامنة.");
  }

  const total = useMemo(() => viewSnapshot.balances.reduce((sum, value) => sum + Number(value || 0), 0), [viewSnapshot.balances]);
  const weekTotal = useMemo(() => viewSnapshot.week.reduce((sum, value) => sum + Number(value || 0), 0), [viewSnapshot.week]);
  const weekMax = Math.max(1, ...viewSnapshot.week);
  const weekday = new Intl.DateTimeFormat("ar-EG", { weekday: "short" });

  if (!auth) {
    return (
      <div className="login-screen">
        <form className="login-card" onSubmit={handleLogin}>
          <div className="login-brand">
            <div className="login-mark">R</div>
            <div><strong>REE</strong><small>نظام إدارة المحل</small></div>
          </div>
          <h1>{loginMode === "local" ? "دخول البرنامج المحلي" : authMode === "register" ? "إنشاء حساب جديد" : "تسجيل الدخول"}</h1>
          <p className="login-help">{loginMode === "local" ? "اختر المستخدم المحلي. الحسابات وكلمات المرور محفوظة على هذا الكمبيوتر فقط. أول تشغيل: admin / 1234 — غيّر كلمة المرور بعد الدخول." : authMode === "register" ? "أنشئ حساب الموقع بالبريد الإلكتروني، ثم أكد بريدك لتفعيله." : "سجّل الدخول بحساب الموقع. بعد ذلك يمكنك استخدامه دون اتصال على هذا الجهاز."}</p>
          {loginMode === "local" ? <label className="field">المستخدم المحلي
            <select className="login-input" value={selectedLocalUser} onChange={(e) => setSelectedLocalUser(e.target.value)}>{localUsers.map((user) => <option key={user.id} value={user.id}>{user.username}{user.role === "admin" ? " · مدير" : " · مستخدم"}</option>)}</select>
          </label> : <label className="field">اسم المستخدم
            <input className="login-input" value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)} autoComplete="username" required />
          </label>}
          {loginMode === "online" && authMode === "register" && <label className="field">البريد الإلكتروني
            <input className="login-input" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} autoComplete="email" required />
          </label>}
          <label className="field">كلمة المرور
            <input className="login-input" type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} autoComplete={authMode === "register" ? "new-password" : "current-password"} minLength={authMode === "register" ? 8 : undefined} required />
          </label>
          {loginError && <div className="login-error" role="alert">{loginError}</div>}
          <button className="primary login-submit" disabled={loginBusy}>{loginBusy ? "جارٍ المعالجة..." : authMode === "register" ? "إنشاء الحساب" : "دخول"}</button>
          {loginMode === "online" && <button type="button" className="login-submit" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setLoginError(""); }}>{authMode === "login" ? "إنشاء حساب جديد" : "لدي حساب بالفعل"}</button>}
          <div className="login-foot">{isOnline ? "متصل بالإنترنت" : "غير متصل — الدخول المحلي متاح على هذا الجهاز فقط"}</div>
        </form>
      </div>
    );
  }

  const pageIsHome = activePage === "الرئيسية";
  const labelForType = (type: string) => type === "sale" ? "بيع" : type === "purchase" ? "شراء" : type === "expense" ? "مصروف" : type;
  const navGroups = Object.entries(MENU).map(([group, items]) => ({
    group,
    items: items.filter((item) =>
      canAccessPage(viewSnapshot, auth.user.role, item) &&
      item.toLowerCase().includes(navSearch.trim().toLowerCase())
    )
  })).filter((entry) => entry.items.length > 0 || Boolean(navSearch.trim() && entry.group.includes(navSearch.trim())));

  return (
    <>
      <div className="mobile-head">
        <button className="mobile-menu-toggle" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="فتح القائمة">
          {mobileNavOpen ? "✕" : "☰"}
        </button>
        <div className="mobile-brand-mark">R</div>
        <strong>{viewSnapshot.name || "REE"}</strong>
        <span className={"mobile-online-dot " + (isOnline ? "is-online" : "is-offline")} />
      </div>

      <div className="app-shell">
        <aside className={"sidebar" + (mobileNavOpen ? " open" : "")}>
          <div className="brand">
            <div className="brand-logo">R</div>
            <div className="brand-copy">
              <strong>{viewSnapshot.name || "REE"}</strong>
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
                    {group === "العمليات" ? "▣" : group === "المخزون والأصناف" ? "⬡" : group === "الخزينة والمالية" ? "▤" : group === "التقارير" ? "▥" : group === "الأنظمة المتخصصة" ? "▦" : "♙"}
                  </span>
                  <span className="group-copy">
                    <b>{group}</b>
                    <small>
                      {group === "العمليات" ? "المبيعات والشراء والمرتجعات" :
                       group === "المخزون والأصناف" ? "إدارة الأصناف والتحويلات" :
                       group === "الخزينة والمالية" ? "الخزائن والبنوك والمحافظ" :
                       group === "التقارير" ? "المراكز والملخصات التحليلية" : group === "الأنظمة المتخصصة" ? "إدارة أنشطة ومجالات العمل المختلفة" : "المستخدمون والفروع"}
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
              <button className="sync-button" onClick={() => void manualSync()} disabled={!isOnline || Boolean(auth.localUser && !auth.deviceToken)}>↻ <span>{auth.localUser ? "تحديث البيانات من الموقع" : "تحديث البيانات من البرنامج"}</span></button>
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
                      canAccessPage(viewSnapshot, auth.user.role, "الإعدادات", "edit")
                        ? <button className="rename-toggle" onClick={() => { setRenameValue(viewSnapshot.name); setRenameMode(true); }}>تغيير اسم المنصة</button>
                        : null
                    )}
                  </div>
                </section>

                <section className="quick-actions" aria-label="اختصارات سريعة">
                  {canAccessPage(viewSnapshot, auth.user.role, "المبيعات") && <button onClick={() => setActivePage("المبيعات")}><span>▱</span> المبيعات</button>}
                  {canAccessPage(viewSnapshot, auth.user.role, "المشتريات") && <button onClick={() => setActivePage("المشتريات")}><span>♧</span> المشتريات</button>}
                  {canAccessPage(viewSnapshot, auth.user.role, "السداد") && <button onClick={() => setActivePage("السداد")}><span>▤</span> السدادات</button>}
                  {canAccessPage(viewSnapshot, auth.user.role, "تحويلات بين الفروع") && <button onClick={() => setActivePage("تحويلات بين الفروع")}><span>↕</span> حركة الأصناف</button>}
                  {canAccessPage(viewSnapshot, auth.user.role, "الأصناف") && <button onClick={() => setActivePage("الأصناف")}><span>⬡</span> إضافة صنف</button>}
                  {canAccessPage(viewSnapshot, auth.user.role, "العملاء والموردون") && <button onClick={() => setActivePage("العملاء والموردون")}><span>♙</span> إضافة عميل/مورد</button>}
                </section>

                <section className="dashboard-section">
                  <div className="section-heading"><b>البيع والشراء</b><span /></div>
                  <div className="stats metric-grid">
                    {[
                      { label: "مبيعات اليوم", tag: "اليوم", value: viewSnapshot.week[6] || 0, icon: "▱", color: "emerald", note: "إجمالي فواتير اليوم" },
                      { label: "مبيعات آخر 7 أيام", tag: "هذا الأسبوع", value: weekTotal, icon: "⌁", color: "gold", note: "ملخص حركة البيع" },
                      { label: "مشتريات", tag: "المشتريات", value: viewSnapshot.buy, icon: "🛒", color: "amber", note: "إجمالي قيمة المشتريات" },
                      { label: "مصروفات", tag: "المصروفات", value: viewSnapshot.exp, icon: "↶", color: "rose", note: "إجمالي المصروفات" },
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
                    {viewSnapshot.balances.map((value, index) => (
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
                      {viewSnapshot.week.map((value, index) => {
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
                      <div className="follow-line"><span>ليك عند العملاء</span><b>{money(viewSnapshot.receivables)}</b></div>
                      <div className="follow-line"><span>عليك للموردين</span><b>{money(viewSnapshot.payables)}</b></div>
                      <div className="follow-line"><span className="warn-text">أصناف تحت حد الطلب</span><b className="warn-text">{viewSnapshot.lowStockCount}</b></div>
                    </div>
                  </section>
                </div>

                <section className="panel recent-panel">
                  <div className="panel-heading"><h2>آخر العمليات</h2><span>أحدث الحركات المسجلة</span></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>النوع</th><th>البيان</th><th>الحساب</th><th>المبلغ</th></tr></thead>
                      <tbody>
                        {viewSnapshot.transactions.length ? viewSnapshot.transactions.slice(0, 12).map((item) => (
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
              <ErpWorkspace page={activePage} snapshot={viewSnapshot} onCommit={commitOperation} userRole={auth.user.role} username={auth.user.username} branchId={auth.user.branchId} authSession={auth} onAuthSessionUpdate={(next) => { setAuth(next); void syncNow(next); }} onNavigate={(nextPage) => setActivePage(nextPage)} />
            )}
          </main>
        </div>
      </div>


    </>
  );
}