"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { getItemStock, type ShopSnapshot } from "@/lib/shop-data";

type Props = {
  snapshot: ShopSnapshot;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
};
type ImportKind = "items" | "customers" | "suppliers";
type ImportEntry = { type: "item.save" | "party.save"; payload: Record<string, unknown>; label: string; duplicate?: boolean; decision?: "skip" | "update" };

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
const csvValue = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';

export default function DataImportScreen({ snapshot, onCommit }: Props) {
  const [tab, setTab] = useState<"import" | "export">("import");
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
    if (file.size > 20 * 1024 * 1024) { setErrors(["حجم الملف يجب ألا يتجاوز 20 ميجابايت."]); return; }
    const extension = file.name.toLowerCase().split(".").pop();
    if (!["csv", "xls", "xlsx", "xlsm"].includes(extension || "")) {
      setErrors(["صيغة الملف غير مدعومة. اختر CSV أو Excel بصيغة XLS أو XLSX."]);
      return;
    }
    try {
      let rows: string[][];
      if (extension === "csv") {
        const csvText = typeof file.text === "function"
          ? await file.text()
          : await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(new Error("تعذر قراءة ملف CSV من الجهاز."));reader.readAsText(file,"UTF-8");});
        rows = parseCsv(csvText);
      } else {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) throw new Error("ملف Excel لا يحتوي على أوراق عمل.");
        rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheet], {
          header: 1, raw: false, defval: "", blankrows: false
        }).map((cells) => cells.map((cell) => String(cell ?? "").trim()));
      }
      if (rows.length < 2) throw new Error("الملف فارغ أو لا يحتوي على صفوف بيانات.");
      if (rows.length - 1 > 5000) throw new Error("الاستيراد يدعم حتى 5000 سجل في الدفعة الواحدة.");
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
            const suppliedCode = readCell(record, ["code", "كود", "كود الصنف", "sku"]);
            const name = readCell(record, ["name", "اسم", "اسم الصنف", "الصنف", "المنتج", "اسم المنتج"]);
            const barcode = readCell(record, ["barcode", "bar", "باركود", "الباركود", "باركود الصنف"]);
            if (!name) throw new Error("اسم المنتج مطلوب.");
            const code = suppliedCode || ("IMP-" + id().replace(/-/g, "").slice(0, 10).toUpperCase());
            const costText = readCell(record, ["cost", "التكلفة", "سعر التكلفة", "سعر الشراء"]);
            const priceText = readCell(record, ["price", "السعر", "سعر البيع"]);
            const minText = readCell(record, ["min", "الحد الأدنى", "حد الطلب"]);
            const stockText = readCell(record, ["stock", "quantity", "الكمية", "الرصيد", "الكمية المتاحة", "كمية أول المدة"]);
            const cost = costText ? numeric(costText, "التكلفة", line) : 0;
            const price = priceText ? numeric(priceText, "السعر", line) : 0;
            const min = minText ? numeric(minText, "الحد الأدنى", line) : 0;
            const stock = stockText ? numeric(stockText, "الرصيد", line) : 0;
            const category = readCell(record, ["category", "التصنيف", "الفئة", "اسم التصنيف"]);
            const unit = readCell(record, ["unit", "الوحدة", "اسم الوحدة"]);
            const description = readCell(record, ["description", "الوصف", "البيان", "التفاصيل", "ملاحظات الصنف"]);
            const typeText = readCell(record, ["type", "kind", "النوع", "نوع المنتج"]).toLowerCase();
            const importedKind = ["service", "خدمة"].includes(typeText) ? "service" : ["composite", "منتج مجمع", "مركب"].includes(typeText) ? "composite" : "stock";
            const norm = (value: string) => value.toLowerCase().replace(/[أإآ]/g, "ا").replace(/[ى]/g, "ي").replace(/[\sـ_-]+/g, "").trim();
            const duplicate = snapshot.items.find((item) =>
              (suppliedCode && norm(item.code) === norm(suppliedCode)) ||
              (barcode && norm(item.bar || "") === norm(barcode)) ||
              (!suppliedCode && !barcode && norm(item.n) === norm(name))
            );
            const key = "item:" + norm(duplicate?.id || code);
            if (seen.has(key)) throw new Error("المنتج مكرر داخل الملف نفسه.");
            seen.add(key);
            const base = duplicate ? { ...duplicate } : {
              id: id(), code, n: name, bar: "", cat: "", unit: "قطعة",
              cost: 0, price: 0, min: 0, stock: {}, variants: [], kind: "stock" as const
            };
            const merged = {
              ...base,
              ...(suppliedCode ? { code: suppliedCode } : {}),
              n: name,
              ...(barcode ? { bar: barcode } : {}),
              ...(category ? { cat: category } : {}),
              ...(unit ? { unit } : {}),
              ...(costText ? { cost } : {}),
              ...(priceText ? { price } : {}),
              ...(minText ? { min } : {}),
              ...(readCell(record, ["minimumSalePrice", "أقل سعر للبيع"]) ? { minimumSalePrice: numeric(readCell(record, ["minimumSalePrice", "أقل سعر للبيع"]), "أقل سعر للبيع", line) } : {}),
              ...(stockText ? { stock: { ...(base.stock || {}), [branchId]: stock } } : {}),
              ...(description ? { description } : {}),
              ...(typeText ? { kind: importedKind } : {}),
              ...(!duplicate ? { code, variants: [] } : {})
            };
            prepared.push({
              type: "item.save",
              label: name,
              duplicate: Boolean(duplicate),
              decision: duplicate ? "skip" : undefined,
              payload: { item: merged }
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
      const accepted = entries.filter((entry) => !entry.duplicate || entry.decision === "update");
      if (!accepted.length) { setMessage("لم يتم استيراد أي منتج؛ تم تجاهل المنتجات المتشابهة حسب اختيارك."); setBusy(false); return; }
      await onCommit("data.import", { entries: accepted.map(({ type, payload }) => ({ type, payload })) });
      setMessage("تم استيراد أو تحديث " + accepted.length + " سجل بنجاح وحفظها ضمن عمليات المزامنة.");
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
  const exportHeaders = kind === "items"
    ? ["code", "name", "barcode", "category", "unit", "cost", "price", "min", "stock"]
    : ["name", "phone", "email", "code", "balance"];
  const exportRows = kind === "items"
    ? snapshot.items.filter(item => !item.off).map(item => [item.code, item.n, item.bar, item.cat, item.unit, item.cost, item.price, item.min, getItemStock(item, branchId)])
    : snapshot.parties.filter(party => !party.off && party.c === (kind === "customers" ? 1 : 0)).map(party => [party.n, party.phone, party.email || "", party.code || "", party.bal]);
  const exportData = () => {
    if (!exportRows.length) { setMessage("لا توجد بيانات محفوظة من النوع المحدد لتصديرها."); return; }
    const csv = "\uFEFF" + [exportHeaders, ...exportRows].map(row => row.map(csvValue).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "RRR-" + (kind === "items" ? "items" : kind === "customers" ? "customers" : "suppliers") + "-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link); link.click(); link.remove();
    // Chromium/Electron dispatches the download asynchronously; revoking immediately
    // can cancel it before the Windows save/download handler receives the blob.
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    setMessage("تم تصدير " + exportRows.length + " سجل من البيانات المحفوظة.");
  };

  return <div style={{ display: "grid", gap: 16, color: "#2b203a" }}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",padding:17,border:"1px solid #e8e1f1",borderRadius:13,background:"linear-gradient(110deg,#f7f3fc,#fff)"}}>
      <div><span style={{fontSize:11,fontWeight:800,color:"#7958a6"}}>إدارة البيانات</span><h2 style={{margin:"3px 0",fontSize:22}}>استيراد وتصدير البيانات</h2><p style={{margin:0,color:"#786e86",fontSize:13}}>انقل الأصناف والعملاء والموردين بملفات CSV وExcel، مع مراجعة السجلات قبل الاستيراد.</p></div>
      <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
        <button type="button" onClick={()=>{setTab("import");setMessage("");}} style={{padding:"9px 15px",borderRadius:9,border:tab==="import"?"1px solid #5b3698":"1px solid #e5dfed",background:tab==="import"?"#5b3698":"#fff",color:tab==="import"?"#fff":"#5d526e",fontWeight:700,cursor:"pointer"}}>استيراد البيانات</button>
        <button type="button" onClick={()=>{setTab("export");setMessage("");}} style={{padding:"9px 15px",borderRadius:9,border:tab==="export"?"1px solid #5b3698":"1px solid #e5dfed",background:tab==="export"?"#5b3698":"#fff",color:tab==="export"?"#fff":"#5d526e",fontWeight:700,cursor:"pointer"}}>تصدير البيانات</button>
      </div>
    </header>
    <section style={{display:"grid",gap:13,padding:17,border:"1px solid #e9e3f0",borderRadius:13,background:"#fff"}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>
        <label style={{display:"grid",gap:6,fontSize:12,fontWeight:700,color:"#544762"}}>نوع البيانات
          <select value={kind} onChange={(event)=>{setKind(event.target.value as ImportKind);setEntries([]);setErrors([]);setMessage("");}} style={{padding:10,border:"1px solid #ddd5e8",borderRadius:9,background:"#fff",color:"#2b203a"}}>
            <option value="items">الأصناف والمخزون</option><option value="customers">العملاء</option><option value="suppliers">الموردون</option>
          </select>
        </label>
        {kind==="items"&&<label style={{display:"grid",gap:6,fontSize:12,fontWeight:700,color:"#544762"}}>{tab==="import"?"فرع الرصيد الافتتاحي":"فرع حساب رصيد المخزون"}
          <select value={branchId} onChange={(event)=>{setBranchId(event.target.value);setEntries([]);setErrors([]);setMessage("");}} style={{padding:10,border:"1px solid #ddd5e8",borderRadius:9,background:"#fff",color:"#2b203a"}}>
            {branchOptions.map(branch=><option key={branch.id} value={branch.id}>{branch.n}</option>)}
          </select>
        </label>}
      </div>
      {tab==="import"?<>
        <label style={{display:"grid",gap:6,fontSize:12,fontWeight:700,color:"#544762"}}>ملف CSV
          <input type="file" accept=".csv,.xls,.xlsx,.xlsm" onChange={(event)=>void chooseFile(event.target.files?.[0])} style={{padding:9,border:"1px solid #ddd5e8",borderRadius:9,background:"#fff"}}/>
        </label>
        <div style={{background:"#f5f1fa",border:"1px solid #e9e1f2",borderRadius:9,padding:12,lineHeight:1.8,fontSize:12}}>
          <b>الأعمدة المدعومة:</b><div dir="ltr" style={{textAlign:"left",color:"#684d8a",marginTop:4}}>{kind==="items"?"code, name, barcode, category, unit, cost, price, min, stock":"name, phone, email, code, balance"}</div>
          
        </div>
        {fileName&&<div style={{fontSize:13}}>الملف المحدد: <b>{fileName}</b></div>}
        {message&&<div role="status" style={{background:"#f1f8f5",border:"1px solid #d8eee1",padding:11,borderRadius:8,color:"#176b48",fontSize:13}}>{message}</div>}
        {!!errors.length&&<div role="alert" style={{background:"#fff4ed",border:"1px solid #fecdca",padding:11,borderRadius:8,color:"#b42318"}}><b>أخطاء تحتاج تصحيحًا:</b><ul>{errors.slice(0,30).map((error,index)=><li key={index}>{error}</li>)}</ul>{errors.length>30&&<small>يوجد {errors.length-30} خطأ إضافي.</small>}</div>}
        {!!entries.length&&<div style={{display:"grid",gap:9}}>
          <b>معاينة: {entries.length} سجل جاهز</b>
          {entries.some((entry) => entry.duplicate) && <div style={{display:"grid",gap:8,padding:12,border:"1px solid #ead8b0",borderRadius:9,background:"#fffaf0",fontSize:12}}>
            <b>تم العثور على منتجات مشابهة. اختر الإجراء لكل منتج:</b>
            {entries.filter((entry) => entry.duplicate).map((entry) => <div key={String((entry.payload.item as {id?:string})?.id || entry.label)} style={{display:"flex",gap:10,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",borderTop:"1px solid #f0e5d0",paddingTop:8}}>
              <span>{entry.label} — موجود بالفعل</span>
              <select value={entry.decision || "skip"} onChange={(event)=>setEntries((current)=>current.map((candidate)=>candidate===entry?{...candidate,decision:event.target.value as "skip"|"update"}:candidate))} style={{padding:7,border:"1px solid #ddc99f",borderRadius:7,background:"#fff"}}>
                <option value="skip">تجاهل المنتج وعدم إضافته</option>
                <option value="update">تعديل المنتج الموجود بالبيانات الجديدة</option>
              </select>
            </div>)}
            <small>عند التعديل، تتغير الحقول الموجودة في الملف فقط، وتظل الحقول غير الموجودة كما هي.</small>
          </div>}
          <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}><thead><tr><th style={{textAlign:"right",padding:8}}>#</th><th style={{textAlign:"right",padding:8}}>الاسم</th><th style={{textAlign:"right",padding:8}}>النوع</th></tr></thead><tbody>
            {entries.slice(0,10).map((entry,index)=><tr key={index}><td style={{padding:8,borderTop:"1px solid #eee8f4"}}>{index+1}</td><td style={{padding:8,borderTop:"1px solid #eee8f4"}}>{entry.label}</td><td style={{padding:8,borderTop:"1px solid #eee8f4"}}>{entry.type==="item.save"?"صنف":kind==="customers"?"عميل":"مورد"}</td></tr>)}
          </tbody></table></div>
          {entries.length>10&&<small>يتم عرض أول 10 سجلات فقط في المعاينة.</small>}
          <button type="button" disabled={busy||!!errors.length||!entries.some((entry)=>!entry.duplicate||entry.decision==="update")} onClick={()=>void importRows()} style={{justifySelf:"start",padding:"10px 16px",border:0,borderRadius:9,background:"#5b3698",color:"#fff",fontWeight:700,cursor:"pointer",opacity:busy||errors.length?0.6:1}}>{busy?"جارٍ استيراد الدفعة...":"تنفيذ الاستيراد ("+entries.filter((entry)=>!entry.duplicate||entry.decision==="update").length+" سجل)"}</button>
        </div>}
      </>:<>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",padding:13,borderRadius:10,background:"#f8f5fb",border:"1px solid #eee7f5"}}>
          <div><b style={{fontSize:15}}>بيانات {kind==="items"?"الأصناف والمخزون":kind==="customers"?"العملاء":"الموردين"}</b><small style={{display:"block",color:"#7c7189",marginTop:4}}>سيتم التصدير من السجلات المحفوظة حاليًا، وليس من بيانات تجريبية.</small></div>
          <div style={{textAlign:"left"}}><small style={{display:"block",color:"#81758e"}}>عدد السجلات</small><b style={{fontSize:22,color:"#5b3698"}}>{exportRows.length}</b></div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <button type="button" disabled={!exportRows.length} onClick={exportData} style={{padding:"11px 17px",border:0,borderRadius:9,background:"#5b3698",color:"#fff",fontWeight:700,cursor:"pointer",opacity:exportRows.length?1:0.55}}>تصدير CSV</button>
          <span style={{fontSize:12,color:"#796f86"}}>الملف الناتج متوافق مع نموذج الاستيراد لنوع البيانات نفسه.</span>
        </div>
        {message&&<div role="status" style={{background:"#f1f8f5",border:"1px solid #d8eee1",padding:11,borderRadius:8,color:"#176b48",fontSize:13}}>{message}</div>}
        {!!exportRows.length&&<div style={{overflowX:"auto",border:"1px solid #eee8f4",borderRadius:9}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
            <thead style={{background:"#f8f5fb"}}><tr>{(kind==="items"?["الكود","الصنف","الباركود","التصنيف","الوحدة","التكلفة","السعر","الحد الأدنى","الرصيد"]:["الاسم","الهاتف","البريد","الكود","الرصيد"]).map(label=><th key={label} style={{textAlign:"right",padding:9,whiteSpace:"nowrap"}}>{label}</th>)}</tr></thead>
            <tbody>{exportRows.slice(0,5).map((row,index)=><tr key={index}>{row.map((cell,cellIndex)=><td key={cellIndex} style={{padding:9,borderTop:"1px solid #eee8f4",whiteSpace:"nowrap"}}>{String(cell??"")}</td>)}</tr>)}</tbody>
          </table>
          {exportRows.length>5&&<small style={{display:"block",padding:9,color:"#81758e"}}>معاينة أول 5 سجلات فقط من إجمالي {exportRows.length} سجل.</small>}
        </div>}
        {!exportRows.length&&<div style={{padding:20,textAlign:"center",border:"1px dashed #ddd4e8",borderRadius:10,color:"#80758c"}}>لا توجد بيانات محفوظة من النوع المحدد للتصدير.</div>}
      </>}
    </section>
  </div>;
}
