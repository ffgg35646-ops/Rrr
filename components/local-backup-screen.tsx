"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { localDb, type AuthSession, type LocalOperation } from "@/lib/local-db";
import { createDefaultSnapshot, normaliseSnapshot, type ShopSnapshot } from "@/lib/shop-data";
import { clearBusinessIdentity, RESET_PRESERVED_LOCAL_KEYS } from "@/lib/data-reset-policy";

type Props = { session?: AuthSession };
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
  const fileRef = useRef<HTMLInputElement>(null);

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

  return (
    <section dir="rtl" style={{ display: "grid", gap: 16, color: "#263449" }}>
      <header>
        <span style={{ color: "#8a94a6", fontSize: 11, letterSpacing: 1 }}>RRR · DATA PROTECTION</span>
        <h2 style={{ margin: "4px 0" }}>النسخ الاحتياطي والاستعادة</h2>
        <p style={{ margin: 0, color: "#758096", lineHeight: 1.8 }}>أنشئ ملفًا مشفرًا لبيانات المحل والعمليات التي تنتظر المزامنة، واستعده على جهازك عند الحاجة.</p>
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


      <section style={{ background: "#fff5f5", border: "1px solid #f3c7c7", borderRadius: 13, padding: 18, display: "grid", gap: 10 }}>
        <div>
          <h3 style={{ margin: "0 0 6px", color: "#9b1c1c" }}>استعادة البيانات الافتراضية</h3>
          <p style={{ margin: 0, color: "#7f3333", lineHeight: 1.9 }}>
            حذف نهائي لبيانات المنشأة من الموقع والبرنامج، ثم إعادة البيانات إلى وضعها الافتراضي. يشمل ذلك البيانات المالية والمخزنية والموظفين والعملاء والموردين والإعدادات والسجلات والعمليات المعلقة.
          </p>
        </div>
        <p style={{ margin: 0, color: "#475569", lineHeight: 1.8 }}>
          لا يتم حذف الاشتراك أو كود التفعيل أو ربط الأجهزة أو حساب المالك/المدير. يلزم اتصال الإنترنت لاستعادة الطرفين معًا.
        </p>
        <div>
          <button type="button" disabled={busy} style={{ ...button, background: "#b42318", opacity: busy ? 0.6 : 1 }} onClick={() => void resetToDefaultData()}>
            {busy ? "جارٍ تنفيذ الاستعادة..." : "استعادة البيانات الافتراضية"}
          </button>
        </div>
      </section>

      <section style={{ background: "#fff8e8", border: "1px solid #f0dfb5", borderRadius: 12, padding: 16, lineHeight: 1.9 }}>
        <b>مهم قبل الاستعادة</b>
        <ul style={{ margin: "8px 0 0", paddingRight: 20 }}>
          <li>الاستعادة تستبدل لقطة البيانات المحلية وقائمة العمليات المنتظرة على هذا الجهاز.</li>
          <li>لا تتضمن النسخة كلمات المرور أو حسابات مستخدمي Windows أو رموز ربط الأجهزة.</li>
          <li>احتفظ بكلمة المرور؛ لا يمكن فك تشفير الملف بدونها.</li>
          <li>بعد الاستعادة، راجع حالة المزامنة قبل تنفيذ عمليات مالية جديدة، خصوصًا عند الاستعادة على جهاز مختلف.</li>
          <li>هذه نسخة محلية مشفرة وليست بديلًا عن النسخ الاحتياطي الدوري لقاعدة MongoDB على الخادم.</li>
        </ul>
      </section>
      <small style={{ color: "#7b8496" }}>الحساب الحالي: {session?.user?.username || "محلي"} · تستخدم AES-256-GCM مع اشتقاق مفتاح PBKDF2-SHA256.</small>
    </section>
  );
}
