"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import appPackage from "@/package.json";
import desktopPackage from "@/desktop/package.json";
import { localDb, type AuthSession, type LocalOperation } from "@/lib/local-db";
import { createDefaultSnapshot, normaliseSnapshot, type ShopSnapshot } from "@/lib/shop-data";
import { clearBusinessIdentity, RESET_PRESERVED_LOCAL_KEYS } from "@/lib/data-reset-policy";

type Props = { session?: AuthSession };
type DesktopUpdateProgress = { phase?: string; downloadedBytes?: number; totalBytes?: number; percent?: number | null; releaseTag?: string; message?: string };
type DesktopUpdateBridge = {
  getAppVersion?: () => Promise<string>;
  checkForUpdate?: () => Promise<{ supported?: boolean; updateAvailable?: boolean; downloaded?: boolean; restarting?: boolean; pendingRestart?: boolean; deferred?: boolean; checkInProgress?: boolean; reason?: string; releaseTag?: string }>;
  getUpdateStatus?: () => Promise<{ pendingRestart?: boolean; releaseTag?: string }>;
  applyUpdateAndRestart?: () => Promise<{ applied?: boolean }>;
  onUpdateProgress?: (callback: (progress: DesktopUpdateProgress) => void) => () => void;
};
type BackupPayload = {
  format: "RRR-ENCRYPTED-BACKUP";
  version: 1;
  exportedAt: string;
  snapshot: ShopSnapshot;
  pending: LocalOperation[];
};
type EncryptedEnvelope = {
  format: "RRR-ENCRYPTED-BACKUP";
  version: 1;
  kdf: "PBKDF2-SHA256";
  cipher: "AES-256-GCM";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
};

const ITERATIONS = 310000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
};
const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;
const base64ToBytes = (value: string) => {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
};

async function deriveKey(passphrase: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey("raw", toArrayBuffer(encoder.encode(passphrase)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: toArrayBuffer(salt), iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

const style: React.CSSProperties = {
  width: "100%", padding: 11, border: "1px solid #d5dce7", borderRadius: 9,
  color: "#1f2937", background: "#fff", font: "inherit"
};
const button: React.CSSProperties = {
  padding: "10px 15px", border: 0, borderRadius: 9, background: "#17365d",
  color: "#fff", font: "inherit", cursor: "pointer"
};

export default function LocalBackupScreen({ session }: Props) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [currentVersion, setCurrentVersion] = useState(String(appPackage.version));
  const [updating, setUpdating] = useState(false);
  const [updateNotice, setUpdateNotice] = useState("");
  const [updateProgress, setUpdateProgress] = useState<DesktopUpdateProgress | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const canReset = session?.deviceOwner === true || ["owner", "admin"].includes(String(session?.user?.role || "").trim().toLowerCase());

  useEffect(() => {
    let active = true;
    const desktop = (window as Window & { rrrDesktop?: DesktopUpdateBridge }).rrrDesktop;
    if (desktop?.getAppVersion) {
      desktop.getAppVersion().then(version => {
        if (active && version) setCurrentVersion(version);
      }).catch(() => {});
    } else {
      setCurrentVersion(String(appPackage.version || desktopPackage.version));
    }
    const unsubscribe = desktop?.onUpdateProgress?.(progress => {
      if (!active) return;
      setUpdateProgress(progress);
      if (progress.phase === "complete") {
        setUpdateReady(true);
        setUpdating(false);
        setUpdateNotice("تم اكتمال التحديث. يرجى إعادة تشغيل البرنامج لتطبيق التحديث.");
      } else if (progress.phase === "downloading") {
        setUpdateNotice("يتم التحديث حاليًا...");
      } else if (progress.phase === "up-to-date") {
        setUpdateProgress(null);
        setUpdating(false);
        setUpdateNotice("البرنامج محدث، لا توجد تحديثات جديدة.");
      } else if (progress.phase === "error") {
        setUpdateProgress({ phase: "error" });
        setUpdating(false);
        setUpdateNotice(progress.message || "تعذر الاتصال بخادم التحديث. تحقق من اتصال الإنترنت وحاول مرة أخرى.");
      }
    });
    desktop?.getUpdateStatus?.().then(status => {
      if (active && status.pendingRestart) {
        setUpdateReady(true);
        setUpdateProgress({ phase: "complete", percent: 100, releaseTag: status.releaseTag });
        setUpdateNotice("تم اكتمال التحديث. يرجى إعادة تشغيل البرنامج لتطبيق التحديث.");
      }
    }).catch(() => {});
    return () => { active = false; unsubscribe?.(); };
  }, []);

  async function updateApplication() {
    if (updating || busy) return;
    setUpdating(true);
    setUpdateNotice("");
    setUpdateProgress({ phase: "checking" });
    setUpdateReady(false);
    try {
      const desktop = (window as Window & { rrrDesktop?: DesktopUpdateBridge }).rrrDesktop;
      if (desktop?.checkForUpdate) {
        const result = await desktop.checkForUpdate();
        if (result.checkInProgress) {
          setUpdateNotice("جارٍ فحص التحديثات تلقائيًا بالفعل. انتظر لحظات ثم حاول مرة أخرى.");
        } else if (!result.supported) {
          setUpdateNotice("التحديث اليدوي غير مدعوم في بيئة التشغيل الحالية.");
        } else if (result.restarting) {
          setUpdateNotice("جارٍ إعادة تشغيل البرنامج لتثبيت التحديث.");
        } else if (result.updateAvailable && result.downloaded) {
          setUpdateReady(true);
          setUpdateProgress({ phase: "complete", percent: 100, releaseTag: result.releaseTag });
          setUpdateNotice("تم اكتمال التحديث. يرجى إعادة تشغيل البرنامج لتطبيق التحديث.");
        } else {
          setUpdateProgress(null);
          setUpdateNotice("أنت تستخدم أحدث إصدار من البرنامج.");
        }
      } else {
        setUpdateProgress(null);
        setUpdateNotice("جارٍ تحديث صفحة الويب إلى أحدث إصدار منشور...");
        window.location.reload();
      }
    } catch (error) {
      setUpdateNotice(error instanceof Error ? error.message : "تعذر فحص التحديثات الآن.");
      setUpdateProgress({ phase: "error" });
    } finally {
      setUpdating(false);
    }
  }

  async function restartToApplyUpdate() {
    const desktop = (window as Window & { rrrDesktop?: DesktopUpdateBridge }).rrrDesktop;
    if (!desktop?.applyUpdateAndRestart) return;
    try {
      setUpdateNotice("جارٍ إعادة تشغيل البرنامج لتطبيق التحديث...");
      await desktop.applyUpdateAndRestart();
    } catch (error) {
      setUpdateNotice(error instanceof Error ? error.message : "تعذر إعادة تشغيل البرنامج لتطبيق التحديث.");
    }
  }

  async function exportBackup() {
    if (passphrase.length < 10) {
      setNotice("اكتب كلمة مرور للنسخة الاحتياطية لا تقل عن 10 أحرف.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const db = localDb();
      const stored = await db.kv.get("snapshot");
      if (!stored?.value) throw new Error("لا توجد بيانات محفوظة على هذا الجهاز.");
      const payload: BackupPayload = {
        format: "RRR-ENCRYPTED-BACKUP",
        version: 1,
        exportedAt: new Date().toISOString(),
        snapshot: normaliseSnapshot(stored.value as Partial<ShopSnapshot>),
        pending: await db.pending.toArray()
      };
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(passphrase, salt);
      const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, key, toArrayBuffer(encoder.encode(JSON.stringify(payload))));
      const envelope: EncryptedEnvelope = {
        format: "RRR-ENCRYPTED-BACKUP", version: 1, kdf: "PBKDF2-SHA256", cipher: "AES-256-GCM",
        iterations: ITERATIONS, salt: bytesToBase64(salt), iv: bytesToBase64(iv),
        ciphertext: bytesToBase64(new Uint8Array(ciphertext))
      };
      const blob = new Blob([JSON.stringify(envelope)], { type: "application/vnd.rrr.backup+json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "RRR-backup-" + new Date().toISOString().slice(0, 10) + ".rrrbak";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice("تم إنشاء نسخة احتياطية مشفرة. احتفظ بالملف وكلمة المرور في مكانين آمنين.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر إنشاء النسخة الاحتياطية.");
    } finally {
      setBusy(false);
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (passphrase.length < 10) {
      setNotice("اكتب كلمة مرور النسخة الاحتياطية أولًا.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setNotice("حجم ملف النسخة الاحتياطية أكبر من الحد المسموح (100 ميجابايت).");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const envelope = JSON.parse(await file.text()) as EncryptedEnvelope;
      if (envelope.format !== "RRR-ENCRYPTED-BACKUP" || envelope.version !== 1 ||
          envelope.kdf !== "PBKDF2-SHA256" || envelope.cipher !== "AES-256-GCM" ||
          envelope.iterations !== ITERATIONS) {
        throw new Error("صيغة ملف النسخة الاحتياطية غير مدعومة.");
      }
      const salt = base64ToBytes(envelope.salt);
      const iv = base64ToBytes(envelope.iv);
      const ciphertext = base64ToBytes(envelope.ciphertext);
      if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 32) throw new Error("ملف النسخة الاحتياطية غير مكتمل.");
      const key = await deriveKey(passphrase, salt);
      let plaintext: ArrayBuffer;
      try {
        plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, key, toArrayBuffer(ciphertext));
      } catch {
        throw new Error("كلمة المرور غير صحيحة أو ملف النسخة الاحتياطية تالف.");
      }
      const payload = JSON.parse(decoder.decode(plaintext)) as BackupPayload;
      if (payload.format !== "RRR-ENCRYPTED-BACKUP" || payload.version !== 1 ||
          !payload.snapshot || !Array.isArray(payload.pending) ||
          !payload.pending.every(item => item && typeof item.id === "string" && typeof item.type === "string" && typeof item.createdAt === "string")) {
        throw new Error("محتويات النسخة الاحتياطية غير صالحة.");
      }
      const snapshot = normaliseSnapshot(payload.snapshot);
      const db = localDb();
      await db.transaction("rw", db.kv, db.pending, async () => {
        await db.kv.put({ key: "snapshot", value: snapshot });
        await db.kv.put({ key: "syncCursor", value: snapshot.version });
        await db.pending.clear();
        if (payload.pending.length) await db.pending.bulkPut(payload.pending);
      });
      setNotice("تمت استعادة البيانات والعمليات التي لم تتم مزامنتها. حدّث الصفحة لإظهار النسخة المستعادة. لم يتم استبدال حسابات الدخول أو مفاتيح ربط الجهاز.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذرت استعادة النسخة الاحتياطية.");
    } finally {
      setBusy(false);
    }
  }


  async function resetToDefaultData() {
    if (!canReset) { setNotice("استعادة البيانات الافتراضية متاحة لمالك النظام أو المدير فقط."); return; }
    if (!window.confirm("تحذير نهائي: سيتم حذف بيانات المنشأة بالكامل من الموقع وWindows، بما فيها الفواتير والمخزون والعملاء والموردون والموظفون والقيود والحركات والإعدادات المخصصة والعمليات غير المتزامنة. سيظل الاشتراك والتفعيل وربط الأجهزة وحساب المالك/المدير محفوظًا. هل تريد المتابعة؟")) return;
    const confirmation = window.prompt('لتأكيد الحذف النهائي، اكتب كلمة "استعادة" كما هي:');
    if (confirmation !== "استعادة") {
      if (confirmation !== null) setNotice("لم يتم تنفيذ الاستعادة؛ كلمة التأكيد غير مطابقة.");
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      const db = localDb();
      const desktop = (window as Window & { rrrDesktop?: { offlineOnly?: boolean } }).rrrDesktop;
      const offlineOnly = Boolean(desktop?.offlineOnly);
      let resetSnapshot: ShopSnapshot;
      let resetCursor: number;

      if (offlineOnly) {
        const previous = (await db.kv.get("snapshot"))?.value as Partial<ShopSnapshot> | undefined;
        resetSnapshot = createDefaultSnapshot();
        resetCursor = Math.max(1, Number(previous?.version || 1) + 1);
        resetSnapshot.version = resetCursor;
      } else {
        if (!navigator.onLine) throw new Error("يلزم الاتصال بالإنترنت حتى تُحذف بيانات الموقع والبرنامج معًا.");
        const storedDeviceToken = (await db.kv.get("deviceToken"))?.value;
        const bearer = session?.localUser && session.deviceOwner
          ? session.deviceToken || (typeof storedDeviceToken === "string" ? storedDeviceToken : undefined)
          : session?.token || session?.deviceToken;
        if (!bearer) throw new Error("انتهت جلسة الدخول أو لا توجد صلاحية إدارية لتنفيذ الاستعادة.");
        const savedDevice = await db.kv.get("deviceId");
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Authorization: "Bearer " + bearer
        };
        if (typeof savedDevice?.value === "string" && savedDevice.value) headers["x-rrr-client-id"] = savedDevice.value;
        const response = await fetch("/api/data/reset", {
          method: "POST",
          headers,
          body: JSON.stringify({ confirm: "RESTORE_DEFAULT_DATA" })
        });
        const data = await response.json().catch(() => ({})) as {
          error?: string; reset?: boolean; snapshot?: Partial<ShopSnapshot>; cursor?: number;
        };
        if (!response.ok || data.reset !== true || !data.snapshot) {
          throw new Error(data.error || "تعذر استعادة البيانات الافتراضية على الموقع.");
        }
        resetSnapshot = normaliseSnapshot(data.snapshot);
        resetCursor = Number(data.cursor || resetSnapshot.version || 1);
        resetSnapshot.version = resetCursor;
      }

      const currentAuth = session || ((await db.kv.get("auth"))?.value as AuthSession | undefined);
      const nextAuth = currentAuth
        ? { ...currentAuth, user: clearBusinessIdentity({ ...currentAuth.user }) as AuthSession["user"] }
        : undefined;
      const valuesToPreserve = await db.kv.toArray();
      const preserved = valuesToPreserve.filter(entry => (RESET_PRESERVED_LOCAL_KEYS as readonly string[]).includes(entry.key));
      const adminId = String((await db.kv.get("localDeviceAdminId"))?.value || "");
      const adminRecord = adminId ? await db.localUsers.get(adminId) : undefined;
      const keepLocalAdmin = Boolean(adminRecord && String(adminRecord.role || "").toLowerCase() === "admin");

      await db.transaction("rw", db.kv, db.pending, db.localUsers, async () => {
        await db.kv.clear();
        if (preserved.length) await db.kv.bulkPut(preserved);
        if (nextAuth) await db.kv.put({ key: "auth", value: nextAuth });
        if (keepLocalAdmin && adminRecord) {
          await db.kv.put({ key: "localDeviceAdminId", value: adminRecord.id });
          const cleanAdmin = { ...adminRecord };
          delete cleanAdmin.businessDomainKey;
          delete cleanAdmin.businessDomainName;
          delete cleanAdmin.businessStoreName;
          delete cleanAdmin.businessSpecialization;
          cleanAdmin.updatedAt = new Date().toISOString();
          await db.localUsers.clear();
          await db.localUsers.put(cleanAdmin);
        } else {
          await db.kv.delete("localDeviceAdminId");
          await db.localUsers.clear();
        }
        await db.kv.put({ key: "syncMode", value: { mode: "manual", intervalSeconds: 60, linked: Boolean(session?.deviceToken), isOwner: false, updatedAt: new Date().toISOString() } });
        await db.kv.put({ key: "snapshot", value: resetSnapshot });
        await db.kv.put({ key: "syncCursor", value: resetCursor });
        if (!offlineOnly) await db.kv.put({ key: "dataResetVersion", value: resetCursor });
        await db.pending.clear();
      });

      setNotice(offlineOnly
        ? "تمت استعادة البيانات المحلية الافتراضية. هذه النسخة مستقلة ولا تحتوي على قاعدة سحابية."
        : "تمت استعادة البيانات الافتراضية على الموقع وWindows. الاشتراك والتفعيل وربط الجهاز وحساب المالك/المدير ما زالت محفوظة. سيتم تحديث الشاشة الآن.");
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذرت استعادة البيانات الافتراضية.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section dir="rtl" style={{ display: "grid", gap: 16, color: "#263449" }}>
      <header>
        <span style={{ color: "#8a94a6", fontSize: 11, letterSpacing: 1 }}>RRR · DATA PROTECTION</span>
        <h2 style={{ margin: "4px 0" }}>النسخ الاحتياطي والاستعادة</h2>
      </header>

      <section style={{ background: "#fff", border: "1px solid #e1e6ef", borderRadius: 13, padding: 18, display: "grid", gap: 13 }}>
        <label style={{ display: "grid", gap: 6 }}>
          <span>كلمة مرور تشفير النسخة الاحتياطية</span>
          <input type="password" autoComplete="new-password" minLength={10} value={passphrase} onChange={e => setPassphrase(e.target.value)} style={style} placeholder="10 أحرف على الأقل" />
        </label>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <button type="button" disabled={busy} style={button} onClick={() => void exportBackup()}>{busy ? "جارٍ العمل..." : "تصدير نسخة احتياطية مشفرة"}</button>
          <button type="button" disabled={busy} style={{ ...button, background: "#475569" }} onClick={() => fileRef.current?.click()}>استعادة من ملف</button>
          <input ref={fileRef} type="file" accept=".rrrbak,application/json" hidden onChange={event => void importBackup(event)} />
        </div>
        {notice && <p role="status" style={{ margin: 0, padding: 11, borderRadius: 8, background: "#eef5ff", color: "#24466d", lineHeight: 1.8 }}>{notice}</p>}
      </section>


      <section style={{ background: "#fff", border: "1px solid #e1e6ef", borderRadius: 13, padding: 18, display: "grid", gap: 10 }}>
        {canReset && <h3 style={{ margin: 0, color: "#9b1c1c" }}>استعادة البيانات الافتراضية</h3>}
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", alignItems: "center" }}>
          {canReset && (
            <button type="button" disabled={busy} style={{ ...button, background: "#b42318", opacity: busy ? 0.6 : 1 }} onClick={() => void resetToDefaultData()}>
              {busy ? "جارٍ تنفيذ الاستعادة..." : "استعادة البيانات الافتراضية"}
            </button>
          )}
          <span style={{ color: "#475569", fontWeight: 600, padding: "8px 4px" }}>الإصدار {currentVersion}</span>
          <button type="button" disabled={busy || updating} style={{ ...button, background: "#6d28d9", opacity: busy || updating ? 0.6 : 1 }} onClick={() => void updateApplication()}>
            {updating ? "جارٍ الفحص..." : "Update"}
          </button>
        </div>
        <p style={{ margin: 0, color: "#64748b", fontSize: 12, lineHeight: 1.8 }}>
          التحديث التلقائي مفعّل افتراضيًا. زر Update يفحص التحديث فورًا؛ في Windows ينزّل التحديث ويتحقق منه قبل طلب إعادة التشغيل، وعلى الويب يعيد تحميل الصفحة بالإصدار المنشور.
        </p>
        {updateProgress && updateProgress.phase === "checking" && (
          <div role="status" aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 10, color: "#475569", fontSize: 13 }}>
            <style>{"@keyframes rrrUpdateSpin { to { transform: rotate(360deg); } }"}</style>
            <span aria-hidden="true" style={{ width: 17, height: 17, border: "2px solid #ddd6fe", borderTopColor: "#6d28d9", borderRadius: "50%", animation: "rrrUpdateSpin .8s linear infinite", flex: "0 0 auto" }} />
            <span>جارٍ فحص التحديثات...</span>
          </div>
        )}
        {updateProgress && (updateProgress.phase === "downloading" || updateProgress.phase === "complete") && (
          <div role="status" aria-live="polite" style={{ display: "grid", gap: 7 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, color: "#475569" }}>
              <span>{updateProgress.phase === "downloading" ? "يتم التحديث حاليًا" : "تم اكتمال التحديث"}</span>
              <span>{typeof updateProgress.percent === "number" ? updateProgress.percent + "%" : "جارٍ التنزيل"}</span>
            </div>
            <div style={{ height: 7, width: "100%", overflow: "hidden", borderRadius: 99, background: "#e5e7eb" }}>
              <div style={{ height: "100%", width: (typeof updateProgress.percent === "number" ? updateProgress.percent : 35) + "%", borderRadius: 99, background: "#6d28d9", transition: "width 180ms ease" }} />
            </div>
          </div>
        )}
        {updateNotice && <p role="status" style={{ margin: 0, padding: 10, borderRadius: 8, background: "#eef5ff", color: "#24466d", lineHeight: 1.8 }}>{updateNotice}</p>}
        {updateReady && <button type="button" onClick={() => void restartToApplyUpdate()} style={{ ...button, background: "#6d28d9", justifySelf: "start" }}>إعادة تشغيل البرنامج الآن</button>}
      </section>


      <small style={{ color: "#7b8496" }}>الحساب الحالي: {session?.user?.username || "محلي"} · تستخدم AES-256-GCM مع اشتقاق مفتاح PBKDF2-SHA256.</small>
    </section>
  );
}
