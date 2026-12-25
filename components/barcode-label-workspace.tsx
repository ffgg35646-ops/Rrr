"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { getPrintProfile, printDocument, saveDocumentPdf, type PrintProfile } from "@/lib/desktop-print";
import { formatMoney as formatMoneyBase, type ItemUnit, type ItemVariant, type ShopItem, type ShopSnapshot } from "@/lib/shop-data";

type BarcodeTarget = {
  key: string;
  itemId: string;
  target: string;
  itemName: string;
  labelName: string;
  itemCode: string;
  barcode: string;
  category: string;
  unitName: string;
  price: number;
  kind: "item" | "variant" | "unit";
};

type BarcodeCartEntry = {
  key: string;
  quantity: number;
  expiryDate: string;
  includeExpiry: boolean;
};

type FieldKey = "company" | "name" | "unit" | "price" | "barcode" | "barcodeText" | "itemCode" | "expiry";
type FieldConfig = { visible: boolean; fontSize: number; align: "right" | "center" | "left"; bold: boolean };
type LabelDesign = { fields: Record<FieldKey, FieldConfig>; barcodeHeight: number };

type Props = {
  snapshot: ShopSnapshot;
  items: ShopItem[];
  onCreateBarcode: (item: ShopItem) => Promise<boolean>;
};

const DEFAULT_DESIGN: LabelDesign = {
  fields: {
    company: { visible: false, fontSize: 9, align: "center", bold: true },
    name: { visible: true, fontSize: 13, align: "center", bold: true },
    unit: { visible: true, fontSize: 10, align: "center", bold: false },
    price: { visible: true, fontSize: 13, align: "center", bold: true },
    barcode: { visible: true, fontSize: 10, align: "center", bold: false },
    barcodeText: { visible: true, fontSize: 9, align: "center", bold: false },
    itemCode: { visible: false, fontSize: 8, align: "center", bold: false },
    expiry: { visible: false, fontSize: 8, align: "center", bold: true }
  },
  barcodeHeight: 38
};

const FIELD_ROWS: Array<{ key: FieldKey; label: string }> = [
  { key: "company", label: "اسم المنشأة" },
  { key: "name", label: "اسم الصنف" },
  { key: "unit", label: "الوحدة / المتغير" },
  { key: "price", label: "السعر" },
  { key: "barcode", label: "صورة الباركود" },
  { key: "barcodeText", label: "أرقام الباركود" },
  { key: "itemCode", label: "كود الصنف" },
  { key: "expiry", label: "تاريخ الصلاحية" }
];

function normalizeDesign(value: unknown): LabelDesign {
  const source = value && typeof value === "object" ? value as Partial<LabelDesign> : {};
  const sourceFields = (source.fields && typeof source.fields === "object" ? source.fields : {}) as Partial<Record<FieldKey, Partial<FieldConfig>>>;
  const fields = { ...DEFAULT_DESIGN.fields };
  for (const key of Object.keys(fields) as FieldKey[]) {
    const candidate = sourceFields[key];
    if (!candidate || typeof candidate !== "object") continue;
    fields[key] = {
      visible: candidate.visible !== false,
      fontSize: Math.min(32, Math.max(6, Number(candidate.fontSize) || DEFAULT_DESIGN.fields[key].fontSize)),
      align: candidate.align === "right" || candidate.align === "left" ? candidate.align : "center",
      bold: candidate.bold === true
    };
  }
  return {
    fields,
    barcodeHeight: Math.min(90, Math.max(16, Number(source.barcodeHeight) || DEFAULT_DESIGN.barcodeHeight))
  };
}

function readDesign(profile: PrintProfile): LabelDesign {
  return normalizeDesign((profile as PrintProfile & { labelDesign?: unknown }).labelDesign);
}

function makeBarcodeTargets(item: ShopItem): BarcodeTarget[] {
  if (item.kind === "service" || item.off) return [];
  const result: BarcodeTarget[] = [];
  result.push({
    key: item.id + "::item",
    itemId: item.id,
    target: "item",
    itemName: item.n,
    labelName: item.n,
    itemCode: item.code,
    barcode: String(item.bar || "").trim(),
    category: String(item.cat || ""),
    unitName: String(item.unit || ""),
    price: Number(item.price || 0),
    kind: "item"
  });
  (item.variants || []).filter((variant) => !variant.off).forEach((variant: ItemVariant) => {
    const detail = [variant.color, variant.size, variant.model, variant.season].filter(Boolean).join(" · ");
    result.push({
      key: item.id + "::variant:" + variant.id,
      itemId: item.id,
      target: "variant:" + variant.id,
      itemName: item.n,
      labelName: item.n + (detail ? " · " + detail : ""),
      itemCode: variant.code || item.code,
      barcode: String(variant.bar || "").trim(),
      category: String(item.cat || ""),
      unitName: String(item.unit || ""),
      price: Number(variant.price ?? item.price ?? 0),
      kind: "variant"
    });
  });
  (item.units || []).forEach((unit: ItemUnit) => {
    result.push({
      key: item.id + "::unit:" + unit.id,
      itemId: item.id,
      target: "unit:" + unit.id,
      itemName: item.n,
      labelName: item.n + " · " + unit.name,
      itemCode: item.code,
      barcode: String(unit.barcode || "").trim(),
      category: String(item.cat || ""),
      unitName: String(unit.name || item.unit || ""),
      price: Number(unit.price ?? item.price ?? 0),
      kind: "unit"
    });
  });
  return result;
}

function BarcodePattern({ value, height = 38 }: { value: string; height?: number }) {
  const code39: Record<string, string> = {
    "0": "000110100", "1": "100100001", "2": "001100001", "3": "101100000",
    "4": "000110001", "5": "100110000", "6": "001110000", "7": "000100101",
    "8": "100100100", "9": "001100100", "*": "010010100"
  };
  const eanL = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
  const eanG = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
  const parity = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
  const digits = value.replace(/[^0-9]/g, "");
  let pattern = "";
  if (/^\d{13}$/.test(digits)) {
    pattern = "101";
    for (let index = 0; index < 6; index++) {
      const digit = Number(digits[index + 1]);
      pattern += parity[Number(digits[0])][index] === "L" ? eanL[digit] : eanG[digit];
    }
    pattern += "01010";
    for (let index = 7; index < 13; index++) {
      pattern += [...eanL[Number(digits[index])]].map((bit) => bit === "1" ? "0" : "1").join("");
    }
    pattern += "101";
  } else {
    pattern = [...("*" + digits + "*")].map((character) => code39[character] || code39["0"]).join("0");
  }
  const bars: Array<{ x: number; width: number }> = [];
  [...pattern].forEach((bit, index) => { if (bit === "1") bars.push({ x: index, width: 1 }); });
  return <div className="barcode-preview-bars" style={{ height }}>
    <svg width="100%" height="100%" viewBox={"0 0 " + pattern.length + " 40"} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={"باركود " + value}>
      <rect x="0" y="0" width={pattern.length} height="40" fill="#fff" />
      {bars.map((bar, index) => <rect key={index} x={bar.x} y="0" width={bar.width} height="40" fill="#111" />)}
    </svg>
  </div>;
}

export default function BarcodeLabelWorkspace({ snapshot, items, onCreateBarcode }: Props) {
  const [profile, setProfile] = useState<PrintProfile>(() => getPrintProfile());
  const [design, setDesign] = useState<LabelDesign>(() => readDesign(getPrintProfile()));
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [selectedItemId, setSelectedItemId] = useState(items[0]?.id || "");
  const [selectedTarget, setSelectedTarget] = useState("item");
  const [copies, setCopies] = useState("1");
  const [expiryDate, setExpiryDate] = useState(String(getPrintProfile().labelExpiryDate || ""));
  const [includeExpiry, setIncludeExpiry] = useState(Boolean(getPrintProfile().labelExpiry));
  const [cart, setCart] = useState<BarcodeCartEntry[]>([]);
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ key: string; action: "print" | "pdf" } | null>(null);
  const [printAllCart, setPrintAllCart] = useState(false);
  const [batchPrintRequested, setBatchPrintRequested] = useState(false);

  const targetIndex = useMemo(() => items.flatMap(makeBarcodeTargets), [items]);
  const selectedItem = items.find((item) => item.id === selectedItemId);
  const currentTarget = targetIndex.find((entry) => entry.itemId === selectedItemId && entry.target === selectedTarget);
  const categories = useMemo(() => Array.from(new Set([...(snapshot.categories || []), ...items.map((item) => String(item.cat || "").trim())].filter(Boolean))).sort((left, right) => left.localeCompare(right, "ar")), [items]);
  const filteredItems = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return items.filter((item) => {
      if (category && String(item.cat || "").trim() !== category && snapshot.categoryParents?.[String(item.cat || "").trim()] !== category) return false;
      if (!term) return true;
      const itemTargets = targetIndex.filter((entry) => entry.itemId === item.id);
      const searchable = [item.n, item.code, item.bar, item.cat, ...itemTargets.flatMap((entry) => [entry.labelName, entry.itemCode, entry.barcode])].join(" ").toLocaleLowerCase();
      return searchable.includes(term);
    });
  }, [items, category, search, targetIndex, snapshot.categoryParents]);
  const cartRows = cart.map((entry) => ({ cart: entry, target: targetIndex.find((target) => target.key === entry.key) })).filter((entry): entry is { cart: BarcodeCartEntry; target: BarcodeTarget } => Boolean(entry.target));
  const totalLabels = cartRows.reduce((sum, entry) => sum + entry.cart.quantity, 0);
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const formatAmount = (amount: number) => formatMoneyBase(amount, currencyCode);
  const labelWidth = profile.labelSize === "custom" ? Math.min(200, Math.max(10, Number(profile.labelWidth || 40)))
    : profile.labelSize === "38x25" ? 38 : profile.labelSize === "50x25" ? 50 : 40;
  const labelHeight = profile.labelSize === "custom" ? Math.min(200, Math.max(10, Number(profile.labelHeight || 25))) : 25;
  const previewWidth = Math.min(420, Math.max(170, labelWidth * 4.4));
  const previewHeight = previewWidth * labelHeight / labelWidth;

  function saveProfile(next: PrintProfile) {
    setProfile(next);
    try { window.localStorage.setItem("rrr.print-profile.v1", JSON.stringify(next)); }
    catch { setMessage("تعذر حفظ إعدادات الملصق محليًا."); }
  }

  function updateDesign(next: LabelDesign) {
    setDesign(next);
    saveProfile({ ...getPrintProfile(), labelDesign: next } as PrintProfile);
  }

  function updateField(key: FieldKey, patch: Partial<FieldConfig>) {
    updateDesign({ ...design, fields: { ...design.fields, [key]: { ...design.fields[key], ...patch } } });
  }

  function updateLabelProfile<K extends keyof PrintProfile>(key: K, value: PrintProfile[K]) {
    saveProfile({ ...getPrintProfile(), [key]: value });
  }

  function selectTarget(target: BarcodeTarget) {
    setSelectedItemId(target.itemId);
    setSelectedTarget(target.target);
    setCopies("1");
  }

  function addToCart(target: BarcodeTarget, quantity = Number(copies) || 1, date = expiryDate, expiry = includeExpiry) {
    if (!target.barcode) {
      selectTarget(target);
      setMessage("هذا الاختيار لا يحتوي باركودًا. اختر «إنشاء باركود» أولًا.");
      return;
    }
    const safeQuantity = Math.max(1, Math.min(100, Math.floor(quantity)));
    selectTarget(target);
    setCart((current) => {
      const existing = current.find((entry) => entry.key === target.key);
      if (existing) return current.map((entry) => entry.key === target.key ? {
        ...entry,
        quantity: Math.min(100, entry.quantity + safeQuantity),
        expiryDate: date,
        includeExpiry: expiry
      } : entry);
      return [...current, { key: target.key, quantity: safeQuantity, expiryDate: date, includeExpiry: expiry }];
    });
    setMessage("تمت إضافة " + target.labelName + " إلى سلة الطباعة.");
  }

  function handleScannerEnter() {
    const value = search.trim();
    if (!value) return;
    const match = targetIndex.find((entry) => entry.barcode === value);
    if (match) {
      addToCart(match, 1);
      setSearch("");
      return;
    }
    const codeMatch = targetIndex.find((entry) => entry.target === "item" && entry.itemCode.toLocaleLowerCase() === value.toLocaleLowerCase());
    if (codeMatch?.barcode) {
      addToCart(codeMatch, 1);
      setSearch("");
      return;
    }
    setMessage("لم يتم العثور على باركود مطابق. يمكنك البحث باسم الصنف أو كوده من القائمة.");
  }

  const dispatchPrint = useCallback(async () => {
    const bridge = (window as Window & { rrrDesktop?: { printCurrentPage?: unknown } }).rrrDesktop;
    if (typeof bridge?.printCurrentPage === "function") {
      await printDocument("label");
      return;
    }
    const { printWebDocument } = await import("@/lib/qz-web-print");
    const result = await printWebDocument("label", getPrintProfile());
    if (result === "not-configured") await printDocument("label");
  }, []);

  useEffect(() => {
    if (!pendingAction) return;
    const timer = window.setTimeout(() => {
      const target = targetIndex.find((entry) => entry.key === pendingAction.key);
      if (!target?.barcode) {
        setMessage("الباركود المحدد غير متاح للطباعة.");
        setPendingAction(null);
        return;
      }
      const run = async () => {
        try {
          if (pendingAction.action === "print") {
            await dispatchPrint();
            setMessage("تم إرسال ملصق " + target.labelName + " للطباعة.");
          } else {
            await saveDocumentPdf({ purpose: "label", fileName: "Barcode-" + target.barcode + ".pdf" });
            setMessage("تم تجهيز ملف PDF مستقل للباركود " + target.barcode + ".");
          }
        } finally {
          setPendingAction(null);
        }
      };
      void run();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [pendingAction, targetIndex, dispatchPrint]);

  useEffect(() => {
    if (!batchPrintRequested) return;
    const timer = window.setTimeout(() => {
      const run = async () => {
        try {
          await dispatchPrint();
          setMessage("تم إرسال سلة الباركود للطباعة (" + totalLabels + " ملصق).");
        } finally {
          setPrintAllCart(false);
          setBatchPrintRequested(false);
        }
      };
      void run();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [batchPrintRequested, dispatchPrint, totalLabels]);

  function startCartAction(entry: BarcodeCartEntry, action: "print" | "pdf") {
    const target = targetIndex.find((candidate) => candidate.key === entry.key);
    if (!target) return;
    setPrintAllCart(false);
    setSelectedItemId(target.itemId);
    setSelectedTarget(target.target);
    setCopies(String(entry.quantity));
    setExpiryDate(entry.expiryDate);
    setIncludeExpiry(entry.includeExpiry);
    setPendingAction({ key: entry.key, action });
  }

  function labelFieldStyle(key: FieldKey): CSSProperties {
    const field = design.fields[key];
    return { fontSize: field.fontSize + "px", textAlign: field.align, fontWeight: field.bold ? 800 : 500, lineHeight: 1.25, width: "100%", color: "#111" };
  }

  function renderLabel(target: BarcodeTarget, index: number, expiry = false, date = "") {
    return <div className="erp-barcode-label barcode-print-label" key={target.key + "-" + index}>
      {design.fields.company.visible && <div data-label-field="company" style={labelFieldStyle("company")}>{String(profile.shopName || snapshot.name || "")}</div>}
      {design.fields.name.visible && <div data-label-field="name" style={labelFieldStyle("name")}>{target.labelName}</div>}
      {design.fields.unit.visible && <div data-label-field="unit" style={labelFieldStyle("unit")}>{target.unitName}</div>}
      {design.fields.price.visible && <div data-label-field="price" style={labelFieldStyle("price")}>{formatAmount(Number(target.price || 0))}</div>}
      {design.fields.barcode.visible && <BarcodePattern value={target.barcode} height={design.barcodeHeight} />}
      {design.fields.barcodeText.visible && <small data-label-field="barcodeText" style={labelFieldStyle("barcodeText")} dir="ltr">{target.barcode}</small>}
      {design.fields.itemCode.visible && <small data-label-field="itemCode" style={labelFieldStyle("itemCode")} dir="ltr">{target.itemCode}</small>}
      {design.fields.expiry.visible && expiry && <small data-label-field="expiry" style={labelFieldStyle("expiry")}>الصلاحية: {date || "—"}</small>}
    </div>;
  }

  const printableLabels = printAllCart
    ? cartRows.flatMap(({ cart: entry, target }) => Array.from({ length: entry.quantity }, (_, index) => renderLabel(target, index, entry.includeExpiry, entry.expiryDate)))
    : currentTarget?.barcode
      ? Array.from({ length: Math.max(1, Math.min(100, Number(copies) || 1)) }, (_, index) => renderLabel(currentTarget, index, includeExpiry, expiryDate))
      : [];

  const onPrintCurrent = async () => {
    if (!currentTarget?.barcode) return;
    setPrintAllCart(false);
    await dispatchPrint();
    setMessage("تم إرسال ملصق " + currentTarget.labelName + " للطباعة.");
  };

  const onSaveCurrentPdf = async () => {
    if (!currentTarget?.barcode) return;
    setPrintAllCart(false);
    await saveDocumentPdf({ purpose: "label", fileName: "Barcode-" + currentTarget.barcode + ".pdf" });
    setMessage("تم تجهيز ملف PDF مستقل للباركود " + currentTarget.barcode + ".");
  };

  const createCurrentBarcode = async () => {
    if (!selectedItem || selectedItem.kind === "service" || currentTarget?.barcode) return;
    setCreating(true);
    try {
      const saved = await onCreateBarcode(selectedItem);
      if (saved) setMessage("تم إنشاء الباركود وحفظه في بيانات الصنف. اختره الآن من المعاينة أو أضفه للسلة.");
    } finally {
      setCreating(false);
    }
  };

  const browserPrintCss = "@media print{@page{size:" + labelWidth + "mm " + labelHeight + "mm;margin:0}body *{visibility:hidden!important}.erp-labels,.erp-labels *{visibility:visible!important}.erp-labels{display:grid!important;grid-template-columns:1fr!important;gap:0!important;position:absolute!important;left:0!important;top:0!important;width:" + labelWidth + "mm!important;margin:0!important;padding:0!important}.barcode-print-label{box-sizing:border-box!important;width:" + labelWidth + "mm!important;height:" + labelHeight + "mm!important;min-height:" + labelHeight + "mm!important;max-height:" + labelHeight + "mm!important;margin:0!important;padding:1mm!important;overflow:hidden!important;break-after:page!important;page-break-after:always!important}.barcode-print-label:last-child{break-after:auto!important;page-break-after:auto!important}}";

  return <section className="barcode-label-workspace" dir="rtl">
    <style>{browserPrintCss}</style>
    <header className="barcode-page-header">
      <div className="barcode-page-title">
        <span className="barcode-eyebrow">إدارة وتجهيز الطباعة</span>
        <h2>ملصقات الباركود</h2>
        <p>اختَر الأصناف، اضبط شكل الملصق، وراجع النتيجة قبل الطباعة.</p>
      </div>
      <div className="barcode-page-stats">
        <div><span>الأصناف المتاحة</span><b>{filteredItems.length}</b></div>
        <div><span>أنواع الملصقات</span><b>{cartRows.length}</b></div>
        <div><span>إجمالي النسخ</span><b>{totalLabels}</b></div>
      </div>
    </header>

    <div className="barcode-workspace-grid">
      <section className="barcode-card barcode-products-panel">
        <header className="barcode-card-heading">
          <div><span className="barcode-step">01</span><div><h3>اختيار الأصناف</h3><small>ابحث بالاسم أو الكود أو استخدم قارئ الباركود</small></div></div>
          <span className="barcode-count-pill">{filteredItems.length} صنف</span>
        </header>
        <div className="barcode-search-fields">
          <label className="barcode-search-input">بحث أو مسح باركود
            <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); handleScannerEnter(); } }} placeholder="امسح الباركود أو اكتب اسم الصنف..." />
          </label>
          <label>التصنيف
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">كل التصنيفات</option>
              {categories.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        </div>
        <div className="barcode-scan-hint"><span className="barcode-hint-dot" /> المسح بالقارئ يضيف الملصق المطابق للسلة مباشرة.</div>
        <div className="barcode-products-list">
          {filteredItems.map((item) => {
            const targets = targetIndex.filter((entry) => entry.itemId === item.id);
            return <article className={item.id === selectedItemId ? "barcode-product-card selected" : "barcode-product-card"} key={item.id}>
              <button type="button" className="barcode-product-select" onClick={() => {
                setSelectedItemId(item.id);
                const first = targets.find((target) => target.target === selectedTarget) || targets[0];
                if (first) selectTarget(first);
              }}>
                <span className="barcode-product-mark">▦</span>
                <span className="barcode-product-main"><b>{item.n}</b><small>{item.code} <i>•</i> {item.cat || "بدون تصنيف"}</small></span>
                <strong>{formatAmount(Number(item.price || 0))}</strong>
              </button>
              <div className="barcode-target-list">
                {targets.map((target) => <div className={target.itemId === selectedItemId && target.target === selectedTarget ? "barcode-target-row active" : "barcode-target-row"} key={target.key}>
                  <button type="button" className="barcode-target-details" onClick={() => selectTarget(target)}>
                    <b>{target.kind === "item" ? "الباركود الأساسي" : target.kind === "variant" ? target.labelName.replace(item.n, "متغير") : "وحدة: " + target.unitName}</b>
                    <small dir="ltr">{target.barcode || "لا يوجد باركود محفوظ"}</small>
                  </button>
                  <button type="button" className="barcode-small-action" onClick={() => target.barcode ? addToCart(target, 1) : (selectTarget(target), setMessage("اختر إنشاء باركود لهذا الاختيار من منطقة المعاينة."))}>{target.barcode ? "＋ أضف" : "اختيار"}</button>
                </div>)}
              </div>
            </article>;
          })}
          {!filteredItems.length && <div className="barcode-empty"><b>لا توجد نتائج</b><span>جرّب تغيير عبارة البحث أو التصنيف.</span></div>}
        </div>
      </section>

      <section className="barcode-card barcode-preview-card">
        <header className="barcode-card-heading">
          <div><span className="barcode-step">02</span><div><h3>معاينة الملصق</h3><small>شكل الملصق الفعلي قبل إرساله للطابعة</small></div></div>
          <span className={currentTarget?.barcode ? "barcode-preview-status ready" : "barcode-preview-status"}>{currentTarget?.barcode ? "جاهز للطباعة" : "بانتظار اختيار"}</span>
        </header>
        <div className="barcode-preview-stage">
          {currentTarget?.barcode ? <div className="barcode-preview-label" style={{ width: previewWidth, minHeight: previewHeight }}>
            {design.fields.company.visible && <div style={labelFieldStyle("company")}>{String(profile.shopName || snapshot.name || "")}</div>}
            {design.fields.name.visible && <div style={labelFieldStyle("name")}>{currentTarget.labelName}</div>}
            {design.fields.unit.visible && <div style={labelFieldStyle("unit")}>{currentTarget.unitName}</div>}
            {design.fields.price.visible && <div style={labelFieldStyle("price")}>{formatAmount(Number(currentTarget.price || 0))}</div>}
            {design.fields.barcode.visible && <BarcodePattern value={currentTarget.barcode} height={Math.max(28, design.barcodeHeight * previewWidth / labelWidth)} />}
            {design.fields.barcodeText.visible && <small style={labelFieldStyle("barcodeText")} dir="ltr">{currentTarget.barcode}</small>}
            {design.fields.itemCode.visible && <small style={labelFieldStyle("itemCode")} dir="ltr">{currentTarget.itemCode}</small>}
            {design.fields.expiry.visible && includeExpiry && <small style={labelFieldStyle("expiry")}>الصلاحية: {expiryDate || "—"}</small>}
          </div> : <div className="barcode-preview-placeholder">
            <span className="barcode-placeholder-icon">▦</span><b>معاينة ملصق الباركود</b>
            <span>اختَر صنفًا أو متغيرًا أو وحدة بيع من القائمة.</span>
            {selectedItem && <button type="button" className="barcode-secondary-button" disabled={creating || Boolean(currentTarget?.barcode)} onClick={() => void createCurrentBarcode()}>{creating ? "جارٍ إنشاء الباركود..." : "إنشاء باركود لهذا الاختيار"}</button>}
          </div>}
        </div>
        <div className="barcode-preview-meta">
          <span><small>المقاس</small><b>{labelWidth} × {labelHeight} مم</b></span>
          <span><small>رقم الباركود</small><b dir="ltr">{currentTarget?.barcode || "—"}</b></span>
          <span><small>العملة</small><b>{currencyCode}</b></span>
        </div>
        <div className="barcode-toolbar">
          <label>عدد النسخ<input type="number" min="1" max="100" value={copies} onChange={(event) => setCopies(String(Math.max(1, Math.min(100, Math.floor(Number(event.target.value) || 1)))))} /></label>
          <label className="barcode-expiry-input">تاريخ الصلاحية<input type="date" value={expiryDate} onChange={(event) => { setExpiryDate(event.target.value); updateLabelProfile("labelExpiryDate", event.target.value); }} /></label>
          <label className="barcode-inline-check"><input type="checkbox" checked={includeExpiry} onChange={(event) => { setIncludeExpiry(event.target.checked); updateLabelProfile("labelExpiry", event.target.checked); }} /> تضمين الصلاحية</label>
        </div>
        {currentTarget && !currentTarget.barcode && <div className="barcode-warning">لا يوجد باركود لهذا الاختيار. أنشئه أولًا ليظهر في المعاينة والطباعة.</div>}
        <div className="barcode-preview-actions">
          {selectedItem && currentTarget && !currentTarget.barcode && <button type="button" className="barcode-secondary-button" disabled={creating} onClick={() => void createCurrentBarcode()}>{creating ? "جارٍ إنشاء الباركود..." : "إنشاء باركود لهذا الاختيار"}</button>}
          <button type="button" className="barcode-primary-button" disabled={!currentTarget?.barcode} onClick={() => void onPrintCurrent()}>طباعة الملصق</button>
          <button type="button" className="barcode-secondary-button" disabled={!currentTarget?.barcode} onClick={() => void onSaveCurrentPdf()}>حفظ PDF</button>
          <button type="button" className="barcode-light-button" disabled={!currentTarget?.barcode} onClick={() => currentTarget && addToCart(currentTarget)}>إضافة للسلة</button>
        </div>
      </section>

      <aside className="barcode-card barcode-designer-card">
        <header className="barcode-card-heading">
          <div><span className="barcode-step">03</span><div><h3>إعدادات التصميم</h3><small>تحكم في المقاس والعناصر الظاهرة</small></div></div>
        </header>
        <div className="barcode-designer-section">
          <b className="barcode-section-title">مقاس الملصق</b>
          <label>المقاس الجاهز
            <select value={String(profile.labelSize || "40x25")} onChange={(event) => {
              const value = event.target.value as PrintProfile["labelSize"];
              const next = { ...getPrintProfile(), labelSize: value };
              if (value === "38x25") { next.labelWidth = "38"; next.labelHeight = "25"; }
              if (value === "40x25") { next.labelWidth = "40"; next.labelHeight = "25"; }
              if (value === "50x25") { next.labelWidth = "50"; next.labelHeight = "25"; }
              saveProfile(next);
            }}>
              <option value="38x25">38 × 25 مم</option><option value="40x25">40 × 25 مم</option><option value="50x25">50 × 25 مم</option><option value="custom">مقاس مخصص</option>
            </select>
          </label>
          {profile.labelSize === "custom" && <div className="barcode-size-grid">
            <label>العرض (مم)<input type="number" min="10" max="200" value={String(profile.labelWidth || "40")} onChange={(event) => updateLabelProfile("labelWidth", event.target.value)} /></label>
            <label>الارتفاع (مم)<input type="number" min="10" max="200" value={String(profile.labelHeight || "25")} onChange={(event) => updateLabelProfile("labelHeight", event.target.value)} /></label>
          </div>}
          <label>ارتفاع الباركود<input type="number" min="16" max="90" value={design.barcodeHeight} onChange={(event) => updateDesign({ ...design, barcodeHeight: Math.max(16, Math.min(90, Number(event.target.value) || 16)) })} /></label>
        </div>
        <div className="barcode-designer-section">
          <b className="barcode-section-title">محتويات الملصق</b>
          <p className="barcode-designer-hint">فعّل البيانات التي تريد ظهورها، ثم اضبط حجم الخط والمحاذاة.</p>
          {FIELD_ROWS.map(({ key, label }) => <div className="barcode-field-row" key={key}>
            <label className="barcode-field-toggle"><input type="checkbox" checked={design.fields[key].visible} onChange={(event) => updateField(key, { visible: event.target.checked })} />{label}</label>
            <input aria-label={"حجم خط " + label} type="number" min="6" max="32" value={design.fields[key].fontSize} onChange={(event) => updateField(key, { fontSize: Math.max(6, Math.min(32, Number(event.target.value) || 6)) })} />
            <select aria-label={"محاذاة " + label} value={design.fields[key].align} onChange={(event) => updateField(key, { align: event.target.value as FieldConfig["align"] })}>
              <option value="right">يمين</option><option value="center">وسط</option><option value="left">يسار</option>
            </select>
            <button type="button" className={design.fields[key].bold ? "barcode-bold-toggle active" : "barcode-bold-toggle"} aria-pressed={design.fields[key].bold} onClick={() => updateField(key, { bold: !design.fields[key].bold })}>B</button>
          </div>)}
        </div>
        <div className="barcode-designer-actions">
          <button type="button" className="barcode-light-button" onClick={() => {
            const next = { ...getPrintProfile(), labelDesign: DEFAULT_DESIGN } as PrintProfile;
            setDesign(DEFAULT_DESIGN);
            saveProfile(next);
            setMessage("تمت استعادة تصميم الملصق الافتراضي.");
          }}>استعادة الافتراضي</button>
          <span>يُحفظ التصميم تلقائيًا على هذا الجهاز.</span>
        </div>
      </aside>

      <section className="barcode-card barcode-cart-panel">
        <header className="barcode-card-heading">
          <div><span className="barcode-step">04</span><div><h3>سلة الطباعة</h3><small>راجع الكميات قبل طباعة الدفعة</small></div></div>
          <div className="barcode-cart-heading-actions">
            <span className="barcode-count-pill">{totalLabels} ملصق</span>
            <button type="button" className="barcode-light-button" onClick={() => setCart([])} disabled={!cart.length}>إفراغ السلة</button>
          </div>
        </header>
        {cartRows.length ? <div className="barcode-cart-table-wrap">
          <div className="barcode-cart-table-head"><span>الصنف / المتغير</span><span>الباركود</span><span>السعر</span><span>عدد النسخ</span><span>الإجراءات</span></div>
          <div className="barcode-cart-list">
            {cartRows.map(({ cart: entry, target }) => <article className="barcode-cart-row" key={entry.key}>
              <div className="barcode-cart-info"><b>{target.labelName}</b><small>{target.unitName || "الصنف الأساسي"}</small></div>
              <span className="barcode-cart-code" dir="ltr">{target.barcode}</span>
              <strong className="barcode-cart-price">{formatAmount(Number(target.price || 0))}</strong>
              <label className="barcode-cart-quantity"><span>النسخ</span><input type="number" min="1" max="100" value={entry.quantity} onChange={(event) => {
                const quantity = Math.max(1, Math.min(100, Math.floor(Number(event.target.value) || 1)));
                setCart((current) => current.map((row) => row.key === entry.key ? { ...row, quantity } : row));
              }} /></label>
              <div className="barcode-cart-controls">
                <button type="button" title="طباعة هذا الباركود" onClick={() => startCartAction(entry, "print")}>طباعة</button>
                <button type="button" title="حفظ PDF مستقل لهذا الباركود" onClick={() => startCartAction(entry, "pdf")}>PDF</button>
                <button type="button" className="barcode-remove-button" title="حذف من السلة" onClick={() => setCart((current) => current.filter((row) => row.key !== entry.key))}>×</button>
              </div>
            </article>)}
          </div>
        </div> : <div className="barcode-empty barcode-cart-empty"><b>السلة فارغة</b><span>أضف ملصقات من قائمة الأصناف، وستظهر هنا قبل الطباعة.</span></div>}
        <footer className="barcode-cart-footer">
          <div><span>عدد أنواع الملصقات</span><b>{cartRows.length}</b></div>
          <div><span>إجمالي النسخ</span><b>{totalLabels}</b></div>
          <button type="button" className="barcode-primary-button" disabled={!cartRows.length || batchPrintRequested} onClick={() => { setPrintAllCart(true); setBatchPrintRequested(true); }}>طباعة كل الملصقات <span>←</span></button>
        </footer>
      </section>
    </div>
    {message && <p className="barcode-workspace-message" role="status" aria-live="polite">{message}</p>}
    <div className="erp-labels barcode-print-output" data-print-purpose="label" aria-hidden="true">{printableLabels}</div>
  </section>;
}
