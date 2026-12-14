"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AuthSession, EMPTY_SNAPSHOT, LocalOperation, ShopSnapshot, localDb, type LocalUserRecord
} from "@/lib/local-db";
import { applyShopOperation, normaliseSnapshot } from "@/lib/shop-data";
import ErpWorkspace from "@/components/erp-workspace";
import SyncManagementScreen, { type SyncModeName, type SyncSide } from "@/components/sync-management-screen";
import LicenseGate, { type LicenseStatus } from "@/components/license-gate";

const ACCOUNT_NAMES = ["الخزينة", "البنك", "المحفظة"];
const MENU: Record<string, string[]> = {
  "العمليات": ["إضافة فاتورة", "إضافة طلب شراء", "عروض الأسعار", "المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات", "السداد", "إضافة عملية دفع عميل", "نقاط البيع"],
  "المخزون والأصناف": ["المخزون", "الأصناف", "تحويلات بين الفروع", "مخزون أول المدة", "الجرد", "تسوية سريعة", "التوالف والهالك", "ملصقات الباركود"],
  "الخزينة والمالية": ["المالية والمحاسبة", "الورديات", "الخزينة", "المصروفات والإيرادات", "الحسابات", "كشف حساب تفصيلي", "العملاء والموردون", "إضافة عميل", "إضافة مورد", "البنوك", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك", "المطابقة البنكية", "المحافظ", "التحويلات المالية"],
  "التقارير": ["مركز التقارير", "تقارير المبيعات", "نظام إدارة الموارد البشرية (HRMS)", "التقارير المالية والموارد البشرية", "مركز الاستعلامات", "تقارير المخزون", "تقارير الحسابات", "الحسابات الختامية"],
  "إدارة النظام": ["المستخدمين", "المستخدمين المحليين", "ربط الجهاز والمزامنة", "مركز المزامنة", "الفروع", "البائعين", "العمولات", "الإعدادات"],
  "الأنظمة المتخصصة": ["دليل الأنظمة", "نظام إدارة العيادات", "نظام إدارة الصيدليات", "نظام إدارة الجيمات", "نظام إدارة العقارات", "نظام إدارة محلات الكمبيوتر", "نظام إدارة مكاتب المحاماة", "نظام إدارة قطع الغيار", "نظام إدارة صالونات الحلاقة", "نظام إدارة حجز الطيران", "نظام إدارة مدارس تعليم القيادة"]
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
  const [manualSyncBusy, setManualSyncBusy] = useState(false);
  const [syncMode, setSyncMode] = useState<SyncModeName>("manual");
  const [syncIntervalSeconds, setSyncIntervalSeconds] = useState<10 | 60>(60);
  const [syncModeLoading, setSyncModeLoading] = useState(false);
  const [deviceLinked, setDeviceLinked] = useState(false);
  const [syncIsOwner, setSyncIsOwner] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>("checking");
  const [licenseMessage, setLicenseMessage] = useState("");
  const [licenseDeviceId, setLicenseDeviceId] = useState("");
  const [licensePlatform, setLicensePlatform] = useState<"web" | "windows">("web");
  const [licenseTrialEndsAt, setLicenseTrialEndsAt] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");

  async function refreshPendingCount() {
    const count = await localDb().pending.count();
    setPendingCount(count);
  }

  async function getLocalClientId() {
    const db = localDb();
    const savedId = await db.kv.get("deviceId");
    const savedSecret = await db.kv.get("deviceSecret");
    const bridge = (window as Window & {
      rrrDesktop?: {
        getDeviceIdentity?: () => Promise<{ deviceId?: string; deviceSecret?: string } | null>;
        saveDeviceIdentity?: (identity: { deviceId: string; deviceSecret: string }) => Promise<{ ok?: boolean }>;
      }
    }).rrrDesktop;

    if (bridge) {
      // The Electron user-data identity is the source of truth on Windows.
      // Clearing browser storage must never create a new Windows license identity.
      const nativeIdentity = await bridge.getDeviceIdentity?.();
      if (nativeIdentity?.deviceId && nativeIdentity.deviceSecret) {
        await db.kv.put({ key: "deviceId", value: nativeIdentity.deviceId });
        await db.kv.put({ key: "deviceSecret", value: nativeIdentity.deviceSecret });
        return nativeIdentity.deviceId;
      }

      // Migrate a pairing identity created by older app versions into userData.
      if (typeof savedId?.value === "string" && savedId.value) {
        const secret = typeof savedSecret?.value === "string" && savedSecret.value.length >= 32
          ? savedSecret.value
          : Array.from(crypto.getRandomValues(new Uint8Array(32))).map(value => value.toString(16).padStart(2, "0")).join("");
        await bridge.saveDeviceIdentity?.({ deviceId: savedId.value, deviceSecret: secret });
        if (secret !== savedSecret?.value) await db.kv.put({ key: "deviceSecret", value: secret });
        return savedId.value;
      }
    }

    if (typeof savedId?.value === "string" && savedId.value) return savedId.value;
    const id = bridge ? "dev_" + makeId().replace(/[^a-f0-9]/gi, "").toLowerCase().padEnd(32, "0").slice(0, 32) : makeId();
    await db.kv.put({ key: "deviceId", value: id });
    if (bridge) {
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(32))).map(value => value.toString(16).padStart(2, "0")).join("");
      await db.kv.put({ key: "deviceSecret", value: secret });
      await bridge.saveDeviceIdentity?.({ deviceId: id, deviceSecret: secret });
    }
    return id;
  }

  async function getLocalDeviceSecret() {
    await getLocalClientId();
    const db = localDb();
    const saved = await db.kv.get("deviceSecret");
    if (typeof saved?.value === "string" && saved.value.length >= 32) return saved.value;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const secret = Array.from(bytes).map(value => value.toString(16).padStart(2, "0")).join("");
    await db.kv.put({ key: "deviceSecret", value: secret });
    return secret;
  }

  async function refreshLicense(session: AuthSession) {
    const platform: "web" | "windows" = session.localUser ? "windows" : "web";
    const db = localDb();
    const deviceId = await getLocalClientId();
    setLicenseDeviceId(deviceId);
    setLicensePlatform(platform);
    setLicenseMessage("");

    const cached = await db.kv.get("licenseState");
    const cachedValue = cached?.value as { status?: LicenseStatus; trialEndsAt?: string; activatedAt?: string | null } | undefined;
    const applyCached = () => {
      if (cachedValue?.status === "blocked") {
        setLicenseStatus("blocked");
        return;
      }
      if (cachedValue?.activatedAt || cachedValue?.status === "active") {
        setLicenseStatus("active");
        setLicenseTrialEndsAt(cachedValue?.trialEndsAt || "");
        return;
      }
      const ends = cachedValue?.trialEndsAt ? new Date(cachedValue.trialEndsAt).getTime() : 0;
      if (ends > Date.now()) {
        setLicenseStatus("trial");
        setLicenseTrialEndsAt(cachedValue?.trialEndsAt || "");
      } else if (ends) {
        setLicenseStatus("activation_required");
        setLicenseTrialEndsAt(cachedValue?.trialEndsAt || "");
      } else {
        setLicenseStatus("offline_unverified");
      }
    };

    if (!navigator.onLine) {
      applyCached();
      return;
    }

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const bearer = session.deviceToken || session.token;
      if (bearer) headers.Authorization = "Bearer " + bearer;
      const payload: Record<string, string> = { deviceId, platform, username: session.user.username };
      if (platform === "windows") payload.deviceSecret = await getLocalDeviceSecret();
      const response = await fetch("/api/license/check", {
        method: "POST", headers, body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (response.status === 403 && data.status === "blocked") {
        setLicenseStatus("blocked");
        setLicenseMessage(data.message || "");
        await db.kv.put({ key: "licenseState", value: { status: "blocked", checkedAt: new Date().toISOString() } });
        return;
      }
      if (!response.ok) throw new Error(data.error || "تعذر التحقق من ترخيص الجهاز.");
      const status = data.status as LicenseStatus;
      setLicenseStatus(status);
      setLicenseTrialEndsAt(data.trialEndsAt || "");
      await db.kv.put({ key: "licenseState", value: {
        status, trialEndsAt: data.trialEndsAt || null, activatedAt: data.activatedAt || null,
        checkedAt: data.checkedAt || new Date().toISOString()
      } });
    } catch (error) {
      applyCached();
      setLicenseMessage(error instanceof Error ? error.message : "تعذر الاتصال بخادم التراخيص.");
    }
  }

  async function refreshSyncMode(session: AuthSession, quiet = false) {
    const bearer = session.deviceToken || session.token;
    const side: SyncSide = session.localUser ? "windows" : "web";
    const db = localDb();
    if (!quiet) setSyncModeLoading(true);
    try {
      const cached = await db.kv.get("syncMode");
      if (cached?.value && typeof cached.value === "object") {
        const value = cached.value as { mode?: SyncModeName; intervalSeconds?: number; linked?: boolean; isOwner?: boolean };
        if (value.mode === "manual" || value.mode === "auto-web" || value.mode === "auto-windows") setSyncMode(value.mode);
        setSyncIntervalSeconds(Number(value.intervalSeconds) === 10 ? 10 : 60);
        if (typeof value.linked === "boolean") setDeviceLinked(value.linked);
        setSyncIsOwner(Boolean(value.isOwner));
      }
      if (!bearer || !navigator.onLine) {
        if (side === "windows" && session.deviceToken) setDeviceLinked(true);
        return;
      }
      const clientId = await getLocalClientId();
      const response = await fetch("/api/sync/mode", {
        headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": clientId }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر قراءة إعدادات المزامنة.");
      const mode = (data.mode === "auto-web" || data.mode === "auto-windows" ? data.mode : "manual") as SyncModeName;
      const intervalSeconds = Number(data.intervalSeconds) === 10 ? 10 : 60;
      setSyncMode(mode);
      setSyncIntervalSeconds(intervalSeconds);
      setDeviceLinked(Boolean(data.linked));
      setSyncIsOwner(Boolean(data.isOwner));
      await db.kv.put({ key: "syncMode", value: { mode, intervalSeconds, linked: Boolean(data.linked), isOwner: Boolean(data.isOwner), updatedAt: data.updatedAt || null } });
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذر قراءة إعدادات المزامنة.");
    } finally {
      if (!quiet) setSyncModeLoading(false);
    }
  }

  async function changeSyncMode(mode: SyncModeName, intervalSeconds: 10 | 60) {
    if (!auth) return;
    const bearer = auth.deviceToken || auth.token;
    if (!navigator.onLine || !bearer) {
      setSyncMessage("تغيير وضع المزامنة يحتاج اتصالًا بالإنترنت وجهازًا مرتبطًا.");
      return;
    }
    setSyncModeLoading(true);
    try {
      const clientId = await getLocalClientId();
      const response = await fetch("/api/sync/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer, "x-rrr-client-id": clientId },
        body: JSON.stringify({ mode, intervalSeconds })
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.mode === "manual" || data.mode === "auto-web" || data.mode === "auto-windows") setSyncMode(data.mode);
        if (typeof data.isOwner === "boolean") setSyncIsOwner(data.isOwner);
        throw new Error(data.error || "تعذر تغيير وضع المزامنة.");
      }
      setSyncMode(data.mode);
      setSyncIntervalSeconds(Number(data.intervalSeconds) === 10 ? 10 : 60);
      setDeviceLinked(Boolean(data.linked));
      setSyncIsOwner(Boolean(data.isOwner));
      await localDb().kv.put({ key: "syncMode", value: { mode: data.mode, intervalSeconds: data.intervalSeconds, linked: Boolean(data.linked), isOwner: Boolean(data.isOwner), updatedAt: data.updatedAt || null } });
      setSyncMessage(mode === "manual"
        ? "تم إيقاف التحديث التلقائي. المزامنة الآن يدوية من الموقع أو Windows."
        : "تم تفعيل التحديث التلقائي من هذا الجهاز فقط. أزرار التحكم في الجهاز الآخر توقفت.");
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذر تغيير وضع المزامنة.");
      await refreshSyncMode(auth);
    } finally {
      setSyncModeLoading(false);
    }
  }

  async function uploadPendingOnly(session: AuthSession, purpose: "manual" | "passive-upload" = "passive-upload"): Promise<boolean> {
    const bearer = session.deviceToken || session.token;
    if (!navigator.onLine || !bearer || syncInProgressRef.current) return false;
    syncInProgressRef.current = true;
    try {
      const db = localDb();
      const savedDevice = await db.kv.get("deviceId");
      const deviceId = typeof savedDevice?.value === "string" ? savedDevice.value : makeId();
      if (!savedDevice?.value) await db.kv.put({ key: "deviceId", value: deviceId });
      const pending = await db.pending.orderBy("createdAt").toArray();
      if (!pending.length) return true;
      const response = await fetch("/api/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + bearer,
          "x-rrr-client-id": deviceId,
          "x-rrr-sync-purpose": purpose
        },
        body: JSON.stringify({ ops: pending, deviceId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إرسال العمليات المحلية.");
      const acceptedIds = (data.appliedIds || []) as string[];
      if (acceptedIds.length) await db.pending.bulkDelete(acceptedIds);
      const rejected = (data.rejected || []) as Array<{ id: string; reason: string }>;
      const remaining = await db.pending.count();
      setPendingCount(remaining);
      if (data.snapshot?.version) {
        const stored = await db.kv.get("snapshot");
        if (stored?.value) {
          const local = normaliseSnapshot(stored.value as Partial<ShopSnapshot>);
          local.version = Number(data.snapshot.version);
          await db.kv.put({ key: "snapshot", value: local });
          setSnapshot(local);
        }
      }
      if (rejected.length || remaining) {
        const why = rejected.slice(0, 2).map(x => x.reason).filter(Boolean).join(" — ");
        setSyncMessage("تعارض يحتاج مراجعة: احتفظنا بالتعديلات المحلية ولم نستبدلها. " + why);
        return false;
      }
      return true;
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذر إرسال العمليات المحلية.");
      return false;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  async function pullRemoteOnly(session: AuthSession): Promise<boolean> {
    const bearer = session.deviceToken || session.token;
    if (!navigator.onLine || !bearer || syncInProgressRef.current) return false;
    syncInProgressRef.current = true;
    try {
      const db = localDb();
      const savedDevice = await db.kv.get("deviceId");
      const deviceId = typeof savedDevice?.value === "string" ? savedDevice.value : makeId();
      if (!savedDevice?.value) await db.kv.put({ key: "deviceId", value: deviceId });

      let cursor = await db.kv.get("syncCursor");
      if (typeof cursor?.value !== "number") {
        const bootstrap = await fetch("/api/sync?bootstrap=1", {
          headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, "x-rrr-sync-purpose": "passive-pull" }
        });
        const initial = await bootstrap.json();
        if (!bootstrap.ok) throw new Error(initial.error || "تعذر تجهيز استقبال التحديثات.");
        const local = await db.kv.get("snapshot");
        if (!local?.value) {
          const cloud = normaliseSnapshot(initial.snapshot as Partial<ShopSnapshot>);
          cloud.version = Number(initial.cursor ?? cloud.version);
          await db.transaction("rw", db.kv, async () => {
            await db.kv.put({ key: "snapshot", value: cloud });
            await db.kv.put({ key: "syncCursor", value: cloud.version });
          });
          setSnapshot(cloud);
          return true;
        }
        const localVersion = Number((local.value as Partial<ShopSnapshot>).version || 1);
        await db.kv.put({ key: "syncCursor", value: localVersion });
        cursor = { key: "syncCursor", value: localVersion };
      }

      if (await db.pending.count()) {
        setPendingCount(await db.pending.count());
        return false;
      }
      const response = await fetch("/api/sync?since=" + encodeURIComponent(String(cursor.value)), {
        headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, "x-rrr-sync-purpose": "passive-pull" }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر استقبال تحديثات الجهاز الآخر.");
      if (data.complete === false) throw new Error("سجل التغييرات غير مكتمل؛ لم نغيّر بيانات هذا الجهاز.");
      const stored = await db.kv.get("snapshot");
      let next = normaliseSnapshot(stored?.value as Partial<ShopSnapshot> | undefined);
      const events = Array.isArray(data.events) ? data.events as Array<{ sequence: number; deviceId?: string; operation?: LocalOperation }> : [];
      for (const event of events) {
        if (event.deviceId !== deviceId && event.operation) next = applyShopOperation(next, event.operation);
        next.version = Number(event.sequence || next.version);
      }
      next.version = Number(data.cursor ?? next.version);
      await db.transaction("rw", db.kv, async () => {
        await db.kv.put({ key: "snapshot", value: next });
        await db.kv.put({ key: "syncCursor", value: next.version });
      });
      setSnapshot(next);
      setPendingCount(await db.pending.count());
      if (events.length) setSyncMessage("استقبل هذا الجهاز " + events.length + " تحديث من الجهاز المسؤول عن المزامنة.");
      return true;
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذر استقبال التحديثات.");
      return false;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  async function passiveAutoCycle(session: AuthSession) {
    const sent = await uploadPendingOnly(session);
    if (sent) {
      const received = await pullRemoteOnly(session);
      if (received) await localDb().kv.delete("manualSyncRequestedAt");
    }
  }

  async function syncNow(session: AuthSession, watchedOperationId?: string, purpose: "manual" | "automatic" = "manual"): Promise<string | null> {
    const bearer = session.deviceToken || session.token;
    if (!navigator.onLine) return "الجهاز غير متصل بالإنترنت؛ تم الاحتفاظ بالبيانات محليًا.";
    if (!bearer) return "لا يوجد رمز مزامنة صالح لهذا الجهاز.";
    if (syncInProgressRef.current) return "توجد مزامنة أخرى قيد التنفيذ بالفعل.";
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
        const response = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, "x-rrr-sync-purpose": purpose },
          body: JSON.stringify({ ops: pending, deviceId })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "فشلت مزامنة العمليات المحلية.");

        const rejected = (data.rejected || []) as Array<{ id: string; reason: string; retryable?: boolean }>;
        if (watchedOperationId) {
          watchedOperationError = rejected.find((item) => item.id === watchedOperationId)?.reason || null;
        }

        const acceptedIds = (data.appliedIds || []) as string[];
        uploadedCount += acceptedIds.length;
        if (acceptedIds.length) await db.pending.bulkDelete(acceptedIds);

        // Keep the locally-applied operations, but advance their shared revision.
        const stored = await db.kv.get("snapshot");
        if (stored?.value && data.snapshot?.version) {
          const local = normaliseSnapshot(stored.value as Partial<ShopSnapshot>);
          local.version = Number(data.snapshot.version);
          await db.kv.put({ key: "snapshot", value: local });
          setSnapshot(local);
        }

        const remaining = await db.pending.count();
        setPendingCount(remaining);
        if (rejected.length || remaining > 0) {
          const reasonText = rejected.slice(0, 2).map((item) => item.reason).filter(Boolean).join(" — ");
          setSyncMessage("يوجد تعارض أو عمليات لم تُقبل؛ احتفظنا بها محليًا ولم نستبدل بياناتك. " + reasonText);
          return watchedOperationError || reasonText || "توجد عمليات لم تتم مزامنتها.";
        }
      }

      // Bootstrap only truly new installations. Existing local snapshots are
      // never replaced: resume from their last known revision and replay the
      // server change log. If the server cannot provide a complete history,
      // the pull endpoint will refuse to advance this device's cursor.
      let cursorRecord = await db.kv.get("syncCursor");
      if (typeof cursorRecord?.value !== "number") {
        const response = await fetch("/api/sync?bootstrap=1", {
          headers: { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId, "x-rrr-sync-purpose": purpose }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل نقطة البداية للمزامنة.");
        const storedLocal = await db.kv.get("snapshot");
        if (!storedLocal?.value) {
          const cloud = normaliseSnapshot(data.snapshot as Partial<ShopSnapshot>);
          cloud.version = Number(data.cursor ?? cloud.version);
          await db.transaction("rw", db.kv, async () => {
            await db.kv.put({ key: "snapshot", value: cloud });
            await db.kv.put({ key: "syncCursor", value: cloud.version });
          });
          setSnapshot(cloud);
          await db.kv.delete("manualSyncRequestedAt");
          setSyncMessage("تم ربط الجهاز الجديد بقاعدة البيانات المشتركة.");
          return watchedOperationError;
        }

        const localVersion = Number((storedLocal.value as Partial<ShopSnapshot>).version || 1);
        const cloudVersion = Number(data.cursor || 1);
        if (localVersion > cloudVersion) {
          setSyncMessage("حافظنا على بيانات هذا الجهاز؛ توجد بيانات محلية أحدث من السحابة وتحتاج مراجعة قبل الربط.");
          return watchedOperationError || "توجد بيانات محلية أحدث من السحابة وتحتاج مراجعة قبل الربط.";
        }
        await db.kv.put({ key: "syncCursor", value: localVersion });
        cursorRecord = { key: "syncCursor", value: localVersion };
      }

      // Pull only events newer than this device's own durable cursor.
      const response = await fetch("/api/sync?since=" + encodeURIComponent(String(cursorRecord.value)), {
        headers: { Authorization: "Bearer " + bearer, "x-rrr-sync-purpose": purpose }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تنزيل تحديثات الأجهزة الأخرى.");
      if (data.complete === false) {
        setSyncMessage("لم نغيّر بياناتك المحلية: سجل التغييرات السحابي لا يحتوي تاريخًا كاملًا لهذا الجهاز القديم. يلزم ترحيل آمن قبل متابعة المزامنة.");
        return watchedOperationError || "سجل التغييرات السحابي غير مكتمل لهذا الجهاز.";
      }

      // Never merge remote changes over edits that were created while the
      // network request was in flight. Leave the cursor unchanged and retry.
      if (await db.pending.count()) {
        setPendingCount(await db.pending.count());
        setSyncMessage("هناك تعديلات محلية جديدة؛ سنرفعها قبل تنزيل تحديثات الأجهزة الأخرى.");
        return watchedOperationError || "هناك تعديلات محلية جديدة؛ أعد المزامنة بعد رفعها.";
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
      nextSnapshot.version = Number(data.cursor ?? nextSnapshot.version);

      await db.transaction("rw", db.kv, async () => {
        await db.kv.put({ key: "snapshot", value: nextSnapshot });
        await db.kv.put({ key: "syncCursor", value: nextSnapshot.version });
      });
      setSnapshot(nextSnapshot);
      setPendingCount(await db.pending.count());
      await db.kv.delete("manualSyncRequestedAt");
      setSyncMessage(uploadedCount || events.length
        ? "اكتملت المزامنة — أُرسل " + uploadedCount + " عملية واستُلم " + events.length + " تحديث من الطرف الآخر."
        : "المزامنة مكتملة — لا توجد تغييرات جديدة.");
      return watchedOperationError;
    } catch (error) {
      const message = error instanceof Error ? error.message : "تعذرت المزامنة؛ بياناتك محفوظة محليًا.";
      setSyncMessage(message);
      return message;
    } finally {
      syncInProgressRef.current = false;
    }
  }

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const verification = new URLSearchParams(window.location.search).get("verification");
    if (verification === "success") setLoginError("تم تأكيد البريد الإلكتروني بنجاح. يمكنك تسجيل الدخول الآن.");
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
    if (!auth) {
      setLicenseStatus("checking");
      return;
    }
    setLicenseStatus("checking");
    void refreshLicense(auth);
    const check = () => { if (navigator.onLine) void refreshLicense(auth); };
    const interval = window.setInterval(check, 60000);
    window.addEventListener("online", check);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", check);
    };
  }, [auth]);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/license/contact");
        const data = await response.json();
        const value = String(data.whatsapp || "");
        setWhatsappNumber(value);
        await localDb().kv.put({ key: "ownerWhatsapp", value });
      } catch {
        const cached = await localDb().kv.get("ownerWhatsapp").catch(() => undefined);
        if (typeof cached?.value === "string") setWhatsappNumber(cached.value);
      }
    })();
  }, []);

  useEffect(() => {
    if (!auth || licenseStatus === "checking" || licenseStatus === "activation_required" || licenseStatus === "blocked" || licenseStatus === "offline_unverified") return;
    void refreshSyncMode(auth);
    const statusPoll = window.setInterval(() => {
      if (navigator.onLine) void refreshSyncMode(auth, true);
    }, 15000);
    return () => window.clearInterval(statusPoll);
  }, [auth, licenseStatus]);

  useEffect(() => {
    if (!auth || (licenseStatus !== "trial" && licenseStatus !== "active") || syncModeLoading) return;
    const isOwner = syncIsOwner;

    const runBackgroundCycle = async () => {
      if (!navigator.onLine) return;
      if (syncMode === "manual") {
        const queued = await localDb().kv.get("manualSyncRequestedAt");
        if (queued) await manualSync();
        return;
      }
      if (isOwner) await syncNow(auth, undefined, "automatic");
      else await passiveAutoCycle(auth);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setSyncMessage(syncMode === "manual"
        ? "عاد الإنترنت. الوضع اليدوي ينتظر ضغط زر التحديث."
        : "عاد الإنترنت — استئناف المزامنة التلقائية.");
      void runBackgroundCycle();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncMessage("وضع أوفلاين — جميع التعديلات محفوظة محليًا وتنتظر الاتصال.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    if (syncMode !== "manual") {
      void runBackgroundCycle();
      const interval = window.setInterval(runBackgroundCycle, syncIntervalSeconds * 1000);
      return () => {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
        window.clearInterval(interval);
      };
    }

    void runBackgroundCycle();
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [auth, syncMode, syncIntervalSeconds, syncModeLoading, syncIsOwner, licenseStatus]);

  useEffect(() => {
    if (!auth || (licenseStatus !== "trial" && licenseStatus !== "active")) return;
    const side: SyncSide = auth.localUser ? "windows" : "web";
    let checking = false;
    const receiveRequestedTransfer = async () => {
      if (!navigator.onLine || checking) return;
      checking = true;
      try {
        const bearer = auth.deviceToken || auth.token;
        if (!bearer) return;
        const deviceId = await getLocalClientId();
        const headers = { Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId };
        const response = await fetch("/api/sync/transfer", { headers });
        const data = await response.json();
        if (!response.ok || !data.linked || !data.request || data.request.sourceSide === side) return;
        setSyncMessage("وصل طلب تحديث من " + (data.request.sourceSide === "web" ? "الموقع" : "برنامج Windows") + " — جارٍ تطبيق التغييرات...");
        const received = await pullRemoteOnly(auth);
        if (!received) return;
        const completed = await fetch("/api/sync/transfer", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete", requestId: data.request.id })
        });
        if (!completed.ok) throw new Error("تم تطبيق التحديث لكن تعذر تأكيد استلام الطلب.");
        setSyncMessage("تم استلام وتطبيق تحديثات " + (data.request.sourceSide === "web" ? "الموقع" : "برنامج Windows") + " بنجاح.");
      } catch (error) {
        setSyncMessage(error instanceof Error ? error.message : "تعذر استقبال التحديثات المعلقة.");
      } finally {
        checking = false;
      }
    };
    void receiveRequestedTransfer();
    const interval = window.setInterval(receiveRequestedTransfer, 15000);
    const onOnline = () => { void receiveRequestedTransfer(); };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
    };
  }, [auth, licenseStatus]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    const username = loginUsername.trim();
    const db = localDb();
    const installationId = await getLocalClientId();
    try {
      if (loginMode === "local") {
        const selected = await db.localUsers.get(selectedLocalUser);
        if (!selected || !selected.active) throw new Error("اختر مستخدمًا محليًا نشطًا.");
        const digest = await passwordDigest(loginPassword, selected.salt);
        if (digest !== selected.passwordHash) throw new Error("كلمة المرور غير صحيحة.");
        const saved = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const session: AuthSession = { token: "", deviceToken: saved?.deviceToken || ((await db.kv.get("deviceToken"))?.value as string | undefined), user: { id: selected.id, username: selected.username, role: selected.role }, offlineCredential: { salt: selected.salt, hash: selected.passwordHash }, localUser: true, offline: !navigator.onLine };
        await db.kv.put({ key: "auth", value: session });
        setLicenseStatus("checking");
        setAuth(session); setLoginPassword("");
        setSyncMessage(session.deviceToken ? "تم الدخول محليًا والجهاز مرتبط بالمزامنة." : "تم الدخول محليًا. اربط الجهاز بحساب الموقع لتفعيل المزامنة.");
      } else if (authMode === "register") {
        if (!navigator.onLine) throw new Error("إنشاء حساب الموقع يتطلب اتصالًا بالإنترنت.");
        const savedLocalAuth = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const accountId = savedLocalAuth?.pendingRegistration ? (savedLocalAuth.user.accountId || makeId()) : makeId();
        const storeId = savedLocalAuth?.pendingRegistration ? (savedLocalAuth.user.storeId || makeId()) : makeId();
        const salt = makeId().replace(/-/g, "");
        const hash = await passwordDigest(loginPassword, salt);
        if (navigator.onLine) {
          const response = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, email: loginEmail, password: loginPassword, accountId, storeId, deviceId: installationId }) });
          const data = await response.json() as LoginResponse;
          if (!response.ok) throw new Error(data.error || "تعذر إنشاء الحساب.");
          if (data.verificationRequired) { setLoginError(data.message || "تحقق من بريدك الإلكتروني لتفعيل الحساب."); return; }
          const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential || { salt: "", hash: "" } };
          await db.kv.put({ key: "auth", value: session });
          setLicenseStatus("checking");
          setAuth(session); setLoginPassword("");
          setSyncMessage("تم إنشاء الحساب وربطه بالمحل. جارٍ تجهيز المزامنة.");
          await refreshSyncMode(session);
        } else {
          const session: AuthSession = { token: "", user: { id: accountId, username, email: loginEmail.trim().toLowerCase(), role: "owner", accountId, storeId }, offlineCredential: { salt, hash }, pendingRegistration: true, offline: true };
          await db.kv.put({ key: "auth", value: session });
          setLicenseStatus("checking");
          setAuth(session); setLoginPassword("");
          setSyncMessage("تم إنشاء الحساب محليًا. عند عودة الإنترنت أدخل بياناتك مرة أخرى لتسجيله وربطه بالسحابة.");
        }
      } else if (navigator.onLine) {
        const cached = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        const endpoint = cached?.pendingRegistration ? "/api/auth/register" : "/api/auth/login";
        const payload = cached?.pendingRegistration
          ? { username, email: loginEmail, password: loginPassword, accountId: cached.user.accountId, storeId: cached.user.storeId, deviceId: installationId }
          : { username, password: loginPassword, deviceId: installationId };
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const data = await response.json() as LoginResponse;
        if (!response.ok) throw new Error(data.error || "تعذر تسجيل الدخول.");
        const session: AuthSession = { token: data.token, user: data.user, offlineCredential: data.offlineCredential };
        await db.kv.put({ key: "auth", value: session }); setLicenseStatus("checking"); setAuth(session); setLoginPassword("");
        setSyncMessage("تم تسجيل الدخول. جارٍ مزامنة بيانات هذا المحل.");
        await refreshSyncMode(session);
      } else {
        const cached = (await db.kv.get("auth"))?.value as AuthSession | undefined;
        if (!cached || cached.user.username !== username || !cached.offlineCredential) throw new Error("لا يوجد حساب محفوظ على هذا الجهاز. أنشئ الحساب أو سجل الدخول أولًا.");
        const digest = await passwordDigest(loginPassword, cached.offlineCredential.salt);
        if (digest !== cached.offlineCredential.hash) throw new Error("كلمة المرور غير صحيحة.");
        const offlineSession = { ...cached, offline: true }; setLicenseStatus("checking"); setAuth(offlineSession); setLoginPassword("");
        setSyncMessage(cached.pendingRegistration ? "الحساب محلي ولم يُربط بالسحابة بعد. اتصل بالإنترنت لتفعيله." : "وضع أوفلاين — التعديلات تُحفظ محليًا وتنتظر المزامنة.");
      }
    } catch (error) { setLoginError(error instanceof Error ? error.message : "حدث خطأ أثناء تسجيل الدخول."); }
    finally { setLoginBusy(false); }
  }
  async function manualSync() {
    if (!auth || manualSyncBusy) return;
    if (syncMode !== "manual") {
      setSyncMessage(syncMode === "auto-web"
        ? "التحديث التلقائي مفعّل من الويب. أوقفه من الموقع أولًا قبل استخدام التحديث اليدوي."
        : "التحديث التلقائي مفعّل من Windows. أوقفه من البرنامج أولًا قبل استخدام التحديث اليدوي.");
      return;
    }
    if (!deviceLinked || (auth.localUser && !auth.deviceToken)) {
      setSyncMessage("Windows غير مربوط حاليًا بالويب. اربط الجهاز أولًا قبل إرسال التحديثات.");
      return;
    }
    if (!navigator.onLine) {
      await localDb().kv.put({ key: "manualSyncRequestedAt", value: new Date().toISOString() });
      setSyncMessage("الجهاز غير متصل بالإنترنت. شغّل الإنترنت لإرسال التحديثات إلى الطرف الآخر.");
      return;
    }

    setManualSyncBusy(true);
    try {
      const sent = await uploadPendingOnly(auth, "manual");
      if (!sent) return;
      const bearer = auth.deviceToken || auth.token;
      const deviceId = await getLocalClientId();
      const response = await fetch("/api/sync/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + bearer, "x-rrr-client-id": deviceId },
        body: JSON.stringify({ action: "request" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إرسال طلب التحديث للطرف الآخر.");
      await localDb().kv.delete("manualSyncRequestedAt");
      const target = auth.localUser ? "الويب" : "Windows";
      setSyncMessage("تم إرسال تعديلات هذا الجهاز إلى السحابة. ستُطبّق على " + target + " تلقائيًا عند اتصاله بالإنترنت.");
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "تعذر إرسال التحديثات.");
    } finally {
      setManualSyncBusy(false);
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

  async function commitOperation(type: string, payload: Record<string, unknown>) {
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
    if (auth && syncMode !== "manual" && navigator.onLine && (auth.token || auth.deviceToken)) {
      if (syncIsOwner) await syncNow(auth, operation.id, "automatic");
      else await uploadPendingOnly(auth);
    } else if (syncMode === "manual") {
      setSyncMessage("تم الحفظ محليًا. اضغط «تحديث البيانات الآن» عندما تريد إرسال واستقبال التغييرات.");
    } else {
      setSyncMessage("تم الحفظ محليًا. ستنتقل العملية عند عودة الاتصال.");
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
    if (auth && syncMode !== "manual" && navigator.onLine && (auth.token || auth.deviceToken)) {
      if (syncIsOwner) await syncNow(auth, op.id, "automatic");
      else await uploadPendingOnly(auth);
    } else if (syncMode === "manual") {
      setSyncMessage("تم حفظ الاسم محليًا. اضغط زر التحديث عند الرغبة في المزامنة.");
    } else {
      setSyncMessage("تم حفظ الاسم محليًا وسيتم إرساله عند عودة الاتصال.");
    }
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
          {whatsappNumber ? (
            <a href={"https://wa.me/" + whatsappNumber.replace(/\D/g, "")} target="_blank" rel="noreferrer" aria-label="تواصل عبر واتساب" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 9, padding: 11, border: "1px solid #a8d8c2", borderRadius: 9, color: "#16845b", textDecoration: "none", fontWeight: 700 }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 3.5A11.8 11.8 0 0 0 12.1 0C5.6 0 .3 5.3.3 11.8c0 2.1.6 4.1 1.6 5.9L0 24l6.5-1.7c1.7.9 3.6 1.4 5.6 1.4h.1c6.5 0 11.8-5.3 11.8-11.8 0-3.2-1.2-6.1-3.5-8.4ZM12.1 21.7h-.1c-1.7 0-3.4-.5-4.8-1.3l-.4-.2-3.9 1 1-3.8-.3-.4a9.7 9.7 0 0 1-1.5-5.2c0-5.4 4.5-9.8 9.9-9.8 2.6 0 5.1 1 6.9 2.9a9.7 9.7 0 0 1 2.9 6.9c0 5.4-4.4 9.9-9.7 9.9Zm5.4-7.4c-.3-.1-1.6-.8-1.9-.9-.3-.1-.4-.1-.6.2-.2.3-.7.9-.8 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.8-.7-1.4-1.6-1.5-1.9-.2-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.5-.5-.4-.6-.4h-.5c-.2 0-.5.1-.7.4-.3.3-1 1-1 2.4s1 2.8 1.1 3c.1.2 2 3.1 4.8 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.6-.1 1.6-.7 1.8-1.3.2-.7.2-1.2.2-1.3-.1-.2-.3-.3-.6-.4Z"/></svg>
              تواصل معنا عبر واتساب
            </a>
          ) : <span style={{ color: "#8c99a8", fontSize: 11, textAlign: "center" }}>رقم واتساب الدعم لم يُضف بعد من لوحة المالك</span>}
        </form>
      </div>
    );
  }

  if (licenseStatus !== "trial" && licenseStatus !== "active") {
    return (
      <LicenseGate
        status={licenseStatus}
        platform={licensePlatform}
        deviceId={licenseDeviceId}
        username={auth.user.username}
        auth={auth}
        whatsapp={whatsappNumber}
        message={licenseMessage}
        onRetry={() => refreshLicense(auth)}
      />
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
              {licenseStatus === "trial" && licenseTrialEndsAt && <span className="pending-chip">تجربة حتى {new Date(licenseTrialEndsAt).toLocaleDateString("ar-EG")}</span>}
              {pendingCount > 0 && <span className="pending-chip">{pendingCount} معلقة</span>}
              <button className="sync-button" onClick={() => syncMode === "manual" ? void manualSync() : setActivePage("مركز المزامنة")} disabled={manualSyncBusy || Boolean(auth.localUser && !auth.deviceToken)}>↻ <span>{syncMode === "manual" ? (!isOnline ? "طلب التحديث اليدوي" : "تحديث يدوي") : "التلقائي مفعل"}</span></button>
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
            ) : activePage === "مركز المزامنة" ? (
              <SyncManagementScreen
                side={auth.localUser ? "windows" : "web"}
                linked={deviceLinked && (!auth.localUser || Boolean(auth.deviceToken))}
                online={isOnline}
                pendingCount={pendingCount}
                message={syncMessage}
                busy={manualSyncBusy}
                loading={syncModeLoading}
                mode={syncMode}
                isOwner={syncIsOwner}
                intervalSeconds={syncIntervalSeconds}
                onManualSync={manualSync}
                onSetMode={changeSyncMode}
              />
            ) : (
              <ErpWorkspace page={activePage} snapshot={snapshot} onCommit={commitOperation} userRole={auth.user.role} username={auth.user.username} authSession={auth} onAuthSessionUpdate={(next) => { setAuth(next); void refreshSyncMode(next); }} onNavigate={(nextPage) => setActivePage(nextPage)} />
            )}
          </main>
        </div>
      </div>


    </>
  );
}