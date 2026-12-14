"use client";

import { useState } from "react";
import type { ShopSnapshot } from "@/lib/shop-data";

type Props = {
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
};
type ImportKind = "items" | "customers" | "suppliers";
type ImportEntry = { type: "item.save" | "party.save"; payload: Record<string, unknown>; label: string };

function parseCsv(source: string) {
  const text = source.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(field.trim()); field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim()); field = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new Error("يوجد نص محاط بعلامة اقتباس لم يتم إغلاقها.");
  row.push(field.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

function headerKey(value: string) {
  return value.toLowerCase().replace(/[\s_،-]+/g, "").trim();
}
function readCell(record: Record<string, string>, aliases: string[]) {
  for (const alias of aliases) {
    const value = record[headerKey(alias)];
    if (value !== undefined && value !== "") return value.trim();
  }
  return "";
}
function numeric(value: string, label: string, line: number, allowNegative = false) {
  if (!value) return 0;
  const parsed = Number(value.replace(/,/g, ""));
  if (!Number.isFinite(parsed) || (!allowNegative && parsed < 0)) {
    throw new Error("قيمة " + label + " غير صحيحة في السطر " + line + ".");
  }
  return parsed;
}
const id = () => crypto.randomUUID();

export default function DataImportScreen({ snapshot, onCommit }: Props) {
  const [kind, setKind] = useState<ImportKind>("items");
  const [branchId, setBranchId] = useState(snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "");
  const [fileName, setFileName] = useState("");
  const [entries, setEntries] = useState<ImportEntry[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function chooseFile(file?: File) {
    setFileName(file?.name || "");
    setEntries([]);
    setErrors([]);
    setMessage("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setErrors(["حجم ملف CSV يجب ألا يتجاوز 5 ميجابايت."]); return; }
    if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
      setErrors(["الاستيراد يدعم ملفات CSV فقط حاليًا. احفظ ملف Excel بصيغة CSV ثم اختره."]);
      return;
    }
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error("الملف فارغ أو لا يحتوي على صفوف بيانات.");
      if (rows.length - 1 > 500) throw new Error("الاستيراد يدعم 500 سجل كحد أقصى في الدفعة الواحدة.");
      const headers = rows[0].map(headerKey);
      if (headers.some((header) => !header)) throw new Error("يوجد عمود بدون اسم في صف العناوين.");
      if (new Set(headers).size !== headers.length) throw new Error("يوجد اسم عمود مكرر بعد توحيد أسماء العناوين.");
      if (rows.slice(1).some((cells) => cells.length > headers.length)) throw new Error("يوجد صف يحتوي على أعمدة إضافية لا يقابلها عنوان.");
      const records = rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] || ""])));
      const prepared: ImportEntry[] = [];
      const problems: string[] = [];
      const seen = new Set<string>();
      const activeBranch = snapshot.branches.find((branch) => branch.id === branchId && !branch.off);
      if (kind === "items" && !activeBranch) throw new Error("اختر فرعًا نشطًا قبل استيراد الأصناف.");

      records.forEach((record, index) => {
        const line = index + 2;
        try {
          if (kind === "items") {
            const code = readCell(record, ["code", "كود", "كود الصنف", "sku"]);
            const name = readCell(record, ["name", "اسم", "اسم الصنف", "الصنف"]);
            const barcode = readCell(record, ["barcode", "bar", "باركود", "الباركود"]);
            if (!code || !name) throw new Error("كود الصنف واسمه مطلوبان.");
            if (!/^\d+$/.test(barcode)) throw new Error("الباركود مطلوب ويجب أن يكون رقميًا.");
            const key = "item:" + code.toLowerCase();
            if (seen.has(key) || snapshot.items.some((item) => item.code.toLowerCase() === code.toLowerCase())) throw new Error("كود الصنف مسجل بالفعل.");
            seen.add(key);
            const cost = numeric(readCell(record, ["cost", "التكلفة", "سعر التكلفة"]), "التكلفة", line);
            const price = numeric(readCell(record, ["price", "السعر", "سعر البيع"]), "السعر", line);
            const min = numeric(readCell(record, ["min", "الحد الأدنى", "حد الطلب"]), "الحد الأدنى", line);
            const stock = numeric(readCell(record, ["stock", "quantity", "الكمية", "الرصيد"]), "الرصيد", line);
            prepared.push({
              type: "item.save",
              label: name,
              payload: { item: {
                id: id(), code, n: name, bar: barcode,
                cat: readCell(record, ["category", "التصنيف", "الفئة"]),
                unit: readCell(record, ["unit", "الوحدة"]) || "قطعة",
                cost, price, min, stock: { [branchId]: stock }, variants: []
              } }
            });
          } else {
            const name = readCell(record, ["name", "اسم", "اسم العميل", "اسم المورد", "الاسم"]);
            if (!name) throw new Error("الاسم مطلوب.");
            const phone = readCell(record, ["phone", "الهاتف", "رقم الهاتف", "موبايل"]);
            const c = kind === "customers" ? 1 : 0;
            const key = "party:" + c + ":" + name.toLowerCase() + ":" + phone.replace(/\s/g, "");
            if (seen.has(key) || snapshot.parties.some((party) => party.c === c && party.n.toLowerCase() === name.toLowerCase() && party.phone.replace(/\s/g, "") === phone.replace(/\s/g, ""))) {
              throw new Error("الاسم ورقم الهاتف مسجلان بالفعل.");
            }
            seen.add(key);
            const balance = numeric(readCell(record, ["balance", "الرصيد", "الرصيد الافتتاحي"]), "الرصيد", line, true);
            prepared.push({
              type: "party.save",
              label: name,
              payload: { party: {
                id: id(), n: name, phone, c, bal: balance,
                code: readCell(record, ["code", "الكود"]),
                email: readCell(record, ["email", "البريد الإلكتروني", "البريد"])
              } }
            });
          }
        } catch (error) {
          problems.push("السطر " + line + ": " + (error instanceof Error ? error.message : "بيانات غير صحيحة."));
        }
      });
      if (!prepared.length && !problems.length) throw new Error("لا توجد سجلات قابلة للاستيراد.");
      setEntries(prepared);
      setErrors(problems);
      if (problems.length) setMessage("تمت قراءة الملف مع وجود سجلات تحتاج تصحيحًا. لن يتم استيراد أي سجل قبل تصحيح الأخطاء.");
      else setMessage("المعاينة جاهزة. راجع عدد السجلات ثم نفّذ الاستيراد.");
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "تعذر قراءة ملف CSV."]);
    }
  }

  async function importRows() {
    if (!entries.length || errors.length || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await onCommit("data.import", { entries: entries.map(({ type, payload }) => ({ type, payload })) });
      setMessage("تم استيراد " + entries.length + " سجل بنجاح وحفظها ضمن عمليات المزامنة.");
      setEntries([]);
      setErrors([]);
      setFileName("");
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "تعذر استيراد الملف. لم يتم اعتماد الدفعة."]);
    } finally {
      setBusy(false);
    }
  }

  const branchOptions = snapshot.branches.filter((branch) => !branch.off);
  return <div style={{ display: "grid", gap: 14 }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10 }}>
      <label style={{ display: "grid", gap: 6 }}>نوع البيانات
        <select value={kind} onChange={(event) => { setKind(event.target.value as ImportKind); setEntries([]); setErrors([]); setMessage(""); }} style={{ padding: 10, border: "1px solid #d7deea", borderRadius: 8 }}>
          <option value="items">الأصناف والمخزون</option><option value="customers">العملاء</option><option value="suppliers">الموردون</option>
        </select>
      </label>
      {kind === "items" && <label style={{ display: "grid", gap: 6 }}>فرع الرصيد الافتتاحي
        <select value={branchId} onChange={(event) => { setBranchId(event.target.value); setEntries([]); setErrors([]); }} style={{ padding: 10, border: "1px solid #d7deea", borderRadius: 8 }}>
          {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}
        </select>
      </label>}
      <label style={{ display: "grid", gap: 6 }}>ملف CSV
        <input type="file" accept=".csv,text/csv" onChange={(event) => void chooseFile(event.target.files?.[0])} style={{ padding: 8, border: "1px solid #d7deea", borderRadius: 8 }} />
      </label>
    </div>
    <div style={{ background: "#eff6ff", borderRadius: 8, padding: 12, lineHeight: 1.8 }}>
      <b>الأعمدة المدعومة:</b>
      {kind === "items" ? " code, name, barcode, category, unit, cost, price, min, stock" : " name, phone, email, code, balance"}
      <div style={{ color: "#1e40af" }}>يمكن استخدام أسماء الأعمدة العربية أو الإنجليزية. ملف CSV فقط؛ تُراجع البيانات كلها قبل حفظ الدفعة.</div>
    </div>
    {fileName && <div>الملف: <b>{fileName}</b></div>}
    {message && <div role="status" style={{ background: "#eff6ff", border: "1px solid #bfdbfe", padding: 11, borderRadius: 8, color: "#1d4ed8" }}>{message}</div>}
    {!!errors.length && <div role="alert" style={{ background: "#fff4ed", border: "1px solid #fecdca", padding: 11, borderRadius: 8, color: "#b42318" }}><b>أخطاء تحتاج تصحيحًا:</b><ul>{errors.slice(0, 30).map((error, index) => <li key={index}>{error}</li>)}</ul>{errors.length > 30 && <small>يوجد {errors.length - 30} خطأ إضافي.</small>}</div>}
    {!!entries.length && <div style={{ display: "grid", gap: 8 }}>
      <b>معاينة: {entries.length} سجل جاهز</b>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th style={{ textAlign: "right", padding: 8 }}>#</th><th style={{ textAlign: "right", padding: 8 }}>الاسم</th><th style={{ textAlign: "right", padding: 8 }}>النوع</th></tr></thead><tbody>
        {entries.slice(0, 10).map((entry, index) => <tr key={index}><td style={{ padding: 8, borderTop: "1px solid #dbeafe" }}>{index + 1}</td><td style={{ padding: 8, borderTop: "1px solid #dbeafe" }}>{entry.label}</td><td style={{ padding: 8, borderTop: "1px solid #dbeafe" }}>{entry.type === "item.save" ? "صنف" : kind === "customers" ? "عميل" : "مورد"}</td></tr>)}
      </tbody></table></div>
      {entries.length > 10 && <small>يتم عرض أول 10 سجلات فقط في المعاينة.</small>}
      <button type="button" disabled={busy || !!errors.length} onClick={() => void importRows()} style={{ justifySelf: "start", padding: "10px 16px", border: 0, borderRadius: 8, background: "#2f80ed", color: "#fff", cursor: "pointer", opacity: busy || errors.length ? 0.6 : 1 }}>{busy ? "جارٍ استيراد الدفعة..." : "استيراد وحفظ " + entries.length + " سجل"}</button>
    </div>}
  </div>;
}
