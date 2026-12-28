"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { MAX_USER_NOTE_IMAGE_BYTES, MAX_USER_NOTE_IMAGES_BYTES, type ShopSnapshot, type UserNote } from "@/lib/shop-data";
import ErpModal from "@/components/erp-modal";
import PhoneDirectoryScreen from "@/components/phone-directory-screen";

type Props = {
  snapshot: ShopSnapshot;
  ownerId: string;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
};

const FONTS = ["Arial", "Tahoma", "Georgia", "Times New Roman", "Courier New", "Verdana"];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : "note-" + Date.now() + "-" + Math.random().toString(16).slice(2);

function newNote(ownerId: string): UserNote {
  const now = new Date().toISOString();
  return {
    id: makeId(), ownerId, title: "", content: "", fontFamily: "Arial", fontSize: 16,
    color: "#1f2937", backgroundColor: "#fffbea", images: [], createdAt: now, updatedAt: now
  };
}

async function compressImage(file: File): Promise<{ id: string; name: string; dataUrl: string }> {
  if (!file.type.startsWith("image/")) throw new Error("اختر ملف صورة فقط.");
  if (file.size > 12 * 1024 * 1024) throw new Error("حجم الصورة الأصلية كبير جدًا؛ الحد 12 ميجابايت.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("تعذر قراءة الصورة."));
    });
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    let width = Math.max(1, Math.round(image.naturalWidth * scale));
    let height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("المتصفح لا يدعم معالجة الصور.");
    let dataUrl = "";
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = width;
      canvas.height = height;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      const quality = Math.max(0.42, 0.84 - attempt * 0.07);
      dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length * 0.75 <= MAX_USER_NOTE_IMAGE_BYTES) break;
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
    if (!dataUrl || dataUrl.length * 0.75 > MAX_USER_NOTE_IMAGE_BYTES) throw new Error("تعذر ضغط الصورة إلى 400 كيلوبايت. اختر صورة أصغر.");
    return { id: makeId(), name: file.name.slice(0, 120), dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 12px", border: "1px solid #d7deea", borderRadius: 9,
  background: "#fff", color: "#1f2937", font: "inherit", minWidth: 0
};
const actionStyle: React.CSSProperties = {
  padding: "9px 14px", border: 0, borderRadius: 9, background: "#17365d",
  color: "#fff", cursor: "pointer", font: "inherit"
};

export default function NotesScreen({ snapshot, ownerId, onCommit }: Props) {
  const safeOwnerId = ownerId.trim().slice(0, 120) || "owner";
  const notes = useMemo(
    () => (snapshot.notes || []).filter(note => note.ownerId === safeOwnerId)
      .slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [snapshot.notes, safeOwnerId]
  );
  const [activeSection, setActiveSection] = useState<"notes" | "contacts">("notes");
  const [editing, setEditing] = useState<UserNote | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const setField = <K extends keyof UserNote>(key: K, value: UserNote[K]) => {
    setEditing(current => current ? { ...current, [key]: value } : current);
  };

  async function addImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!editing || !files.length) return;
    if (editing.images.length + files.length > 8) {
      setNotice("يمكن إرفاق 8 صور كحد أقصى في الملاحظة الواحدة.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const processed: Array<{ id: string; name: string; dataUrl: string }> = [];
      for (const file of files) processed.push(await compressImage(file));
      const next = [...editing.images, ...processed];
      const total = next.reduce((sum, image) => sum + Math.floor(image.dataUrl.length * 3 / 4), 0);
      const otherNotesBytes = notes.filter(note => note.id !== editing.id)
        .reduce((sum, note) => sum + note.images.reduce((imageSum, image) => imageSum + Math.floor(image.dataUrl.length * 3 / 4), 0), 0);
      if (otherNotesBytes + total > MAX_USER_NOTE_IMAGES_BYTES) {
        throw new Error("إجمالي صور الملاحظات كلها يجب ألا يتجاوز 2 ميجابايت. احذف بعض الصور أو قلّل حجمها.");
      }
      setEditing(current => current ? { ...current, images: [...current.images, ...processed] } : current);
      setNotice("تم تجهيز الصور وإضافتها إلى هذه الملاحظة.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذرت إضافة الصور.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!editing) return;
    if (!editing.title.trim() && !editing.content.trim() && !editing.images.length) {
      setNotice("اكتب عنوانًا أو محتوى أو أضف صورة للملاحظة.");
      return;
    }
    const totalImageBytes = notes.filter(note => note.id !== editing.id)
      .reduce((sum, note) => sum + note.images.reduce((imageSum, image) => imageSum + Math.floor(image.dataUrl.length * 3 / 4), 0), 0) +
      editing.images.reduce((sum, image) => sum + Math.floor(image.dataUrl.length * 3 / 4), 0);
    if (totalImageBytes > MAX_USER_NOTE_IMAGES_BYTES) {
      setNotice("إجمالي صور الملاحظات كلها يجب ألا يتجاوز 2 ميجابايت. احذف بعض الصور قبل الحفظ.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      await onCommit("note.save", {
        note: { ...editing, ownerId: safeOwnerId, updatedAt: new Date().toISOString() }
      });
      setEditing(null);
      setNotice("تم حفظ الملاحظة محليًا وإضافتها إلى قائمة المزامنة.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر حفظ الملاحظة.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(note: UserNote) {
    if (!window.confirm("هل تريد حذف هذه الملاحظة وصورها؟")) return;
    setBusy(true);
    setNotice("");
    try {
      await onCommit("note.delete", { noteId: note.id, ownerId: safeOwnerId });
      if (editing?.id === note.id) setEditing(null);
      setNotice("تم حذف الملاحظة.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "تعذر حذف الملاحظة.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section dir="rtl" style={{ display: "grid", gap: 16, color: "#263449" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span style={{ color: "#8a94a6", fontSize: 11, letterSpacing: 1 }}>RRR · PERSONAL SPACE</span>
          <h2 style={{ margin: "4px 0" }}>ملاحظاتي</h2>
          <p style={{ margin: 0, color: "#758096" }}>اكتب أفكارك وملاحظاتك واحتفظ بصورك داخل كل ملاحظة.</p>
        </div>
        {activeSection === "notes" && <button type="button" style={actionStyle} onClick={() => { setEditing(newNote(safeOwnerId)); setNotice(""); }}>
          + إضافة ملاحظة
        </button>}
      </header>

      <nav aria-label="أقسام ملاحظاتي" style={{ display: "flex", gap: 8, flexWrap: "wrap", borderBottom: "1px solid #e1e6ef", paddingBottom: 10 }}>
        <button type="button" onClick={() => setActiveSection("notes")} aria-pressed={activeSection === "notes"} style={{ ...actionStyle, background: activeSection === "notes" ? "#6544a5" : "#e9e3f5", color: activeSection === "notes" ? "#fff" : "#4b3678" }}>كتابة الملاحظات</button>
        <button type="button" onClick={() => setActiveSection("contacts")} aria-pressed={activeSection === "contacts"} style={{ ...actionStyle, background: activeSection === "contacts" ? "#6544a5" : "#e9e3f5", color: activeSection === "contacts" ? "#fff" : "#4b3678" }}>دليل الهاتف</button>
      </nav>

      {activeSection === "contacts" ? (
        <PhoneDirectoryScreen snapshot={snapshot} ownerId={safeOwnerId} onCommit={onCommit} />
      ) : <>
      {notice && <p role="status" style={{ margin: 0, padding: 11, borderRadius: 9, background: "#eef5ff", color: "#24466d" }}>{notice}</p>}

      {editing && <ErpModal
        title={notes.some(note => note.id === editing.id) ? "تعديل الملاحظة" : "إضافة ملاحظة"}
        description="اكتب محتوى الملاحظة وأرفق الصور التي تريد الاحتفاظ بها."
        onClose={() => { if (!busy) setEditing(null); }}
        wide
      >
        <section style={{ display: "grid", gap: 13 }}>
          <label style={{ display: "grid", gap: 6 }}>
            <span>عنوان الملاحظة</span>
            <input style={inputStyle} maxLength={140} value={editing.title} onChange={e => setField("title", e.target.value)} placeholder="اكتب عنوانًا..." />
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10 }}>
            <label style={{ display: "grid", gap: 6 }}>
              <span>نوع الخط</span>
              <select style={inputStyle} value={editing.fontFamily} onChange={e => setField("fontFamily", e.target.value)}>{FONTS.map(font => <option key={font} value={font}>{font}</option>)}</select>
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              <span>حجم الخط</span>
              <select style={inputStyle} value={editing.fontSize} onChange={e => setField("fontSize", Number(e.target.value))}>{[12,14,16,18,20,22,24,28,32].map(size => <option key={size} value={size}>{size}px</option>)}</select>
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              <span>لون الكتابة</span>
              <input type="color" style={{ ...inputStyle, padding: 4, height: 42 }} value={editing.color} onChange={e => setField("color", e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              <span>لون خلفية النوت</span>
              <input type="color" style={{ ...inputStyle, padding: 4, height: 42 }} value={editing.backgroundColor} onChange={e => setField("backgroundColor", e.target.value)} />
            </label>
          </div>

          <label style={{ display: "grid", gap: 6 }}>
            <span>محتوى الملاحظة</span>
            <textarea
              value={editing.content}
              onChange={e => setField("content", e.target.value)}
              maxLength={12000}
              rows={9}
              placeholder="اكتب كل اللي عايز تحتفظ بيه..."
              style={{ ...inputStyle, resize: "vertical", fontFamily: editing.fontFamily, fontSize: editing.fontSize, color: editing.color, background: editing.backgroundColor, lineHeight: 1.8 }}
            />
          </label>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <b>صور الملاحظة</b>
              <small style={{ display: "block", color: "#7b8496" }}>الصور تُحفظ داخل هذه النوت فقط بعد الضغط (400 كيلوبايت للصورة، وإجمالي 2 ميجابايت للملاحظات).</small>
            </div>
            <button type="button" disabled={busy || editing.images.length >= 8} style={actionStyle} onClick={() => fileRef.current?.click()}>
              + إضافة صور
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={event => void addImages(event)} />
          </div>
          {!!editing.images.length && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: 10 }}>
              {editing.images.map(image => (
                <figure key={image.id} style={{ margin: 0, position: "relative", border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden" }}>
                  <img src={image.dataUrl} alt={image.name} style={{ width: "100%", height: 120, objectFit: "cover", display: "block" }} />
                  <figcaption style={{ padding: 7, fontSize: 11, overflowWrap: "anywhere" }}>{image.name}</figcaption>
                  <button type="button" disabled={busy} aria-label="حذف الصورة من الملاحظة" onClick={() => setField("images", editing.images.filter(item => item.id !== image.id))} style={{ position: "absolute", top: 6, left: 6, border: 0, borderRadius: 20, background: "#b42318", color: "#fff", width: 26, height: 26, cursor: "pointer" }}>×</button>
                </figure>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={busy} style={actionStyle} onClick={() => void save()}>{busy ? "جارٍ الحفظ..." : "حفظ الملاحظة"}</button>
            <button type="button" disabled={busy} style={{ ...actionStyle, background: "#64748b" }} onClick={() => setEditing(null)}>إلغاء</button>
          </div>
        </section>
      </ErpModal>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,280px),1fr))", gap: 14 }}>
        {notes.map(note => (
          <article key={note.id} style={{ minWidth: 0, padding: 15, borderRadius: 13, border: "1px solid #e1e6ef", background: note.backgroundColor, color: note.color }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
              <h3 style={{ margin: 0, fontFamily: note.fontFamily, fontSize: Math.min(note.fontSize + 3, 32), overflowWrap: "anywhere" }}>{note.title || "ملاحظة بدون عنوان"}</h3>
              <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                <button type="button" disabled={busy} onClick={() => { setEditing({ ...note, images: [...note.images] }); setNotice(""); }} style={{ ...actionStyle, padding: "6px 9px" }}>تعديل</button>
                <button type="button" disabled={busy} onClick={() => void remove(note)} style={{ ...actionStyle, padding: "6px 9px", background: "#a72d2d" }}>حذف</button>
              </div>
            </div>
            {note.content && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.8, fontFamily: note.fontFamily, fontSize: note.fontSize, margin: "12px 0" }}>{note.content}</p>}
            {!!note.images.length && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(90px,1fr))", gap: 7, marginTop: 10 }}>
              {note.images.map(image => <img key={image.id} src={image.dataUrl} alt={image.name} style={{ width: "100%", height: 92, objectFit: "cover", borderRadius: 8 }} />)}
            </div>}
            <small style={{ display: "block", marginTop: 12, opacity: 0.65 }}>آخر تعديل: {new Date(note.updatedAt).toLocaleString("ar-EG")}</small>
          </article>
        ))}
        {!notes.length && !editing && <div style={{ gridColumn: "1 / -1", border: "1px dashed #cbd5e1", borderRadius: 13, padding: 30, textAlign: "center", color: "#778197", background: "#fff" }}>لا توجد ملاحظات حتى الآن. اضغط «إضافة ملاحظة» لكتابة أول نوت.</div>}
      </div>
      </>}
    </section>
  );
}
