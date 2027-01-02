"use client";

import { formatMoney, type InvoiceDoc, type ShopSnapshot } from "@/lib/shop-data";
import { resolveCustomFieldTemplate, type CustomFieldDefinition } from "@/lib/custom-fields";

export type InvoicePrintTemplate = {
  id: string;
  name: string;
  base: string;
  branchId?: string;
  paperSize?: string;
  orientation?: string;
  accentColor?: string;
  footerText?: string;
  customContent?: string;
  showCompany?: boolean;
  showTaxNumbers?: boolean;
  showDiscount?: boolean;
  showNotes?: boolean;
  showJournal?: boolean;
};

const builtinTemplates: InvoicePrintTemplate[] = [
  { id: "builtin-tax", name: "قالب فاتورة ضريبية عربي", base: "فاتورة ضريبية مبسطة", paperSize: "A4", orientation: "طولي" },
  { id: "builtin-normal", name: "قالب فاتورة مبيعات عادية", base: "فاتورة مبيعات عادية", paperSize: "A4", orientation: "طولي" },
  { id: "builtin-thermal", name: "قالب فاتورة طابعة حرارية عربي", base: "إيصال حراري", paperSize: "80mm حراري", orientation: "طولي" }
];

const amount = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = (value: unknown, currencyCode = "EGP") => formatMoney(amount(value), currencyCode);
const dateLabel = (value?: string) => {
  if (!value) return "—";
  const parts = value.slice(0, 10).split("-");
  if (parts.length !== 3) return value;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ar-EG");
};

function preferencesOf(snapshot: ShopSnapshot) {
  return snapshot.systemSettings.preferences || {};
}

export function getInvoicePrintTemplates(snapshot: ShopSnapshot): InvoicePrintTemplate[] {
  return [...builtinTemplates, ...((snapshot.systemSettings.invoiceTemplates || []) as InvoicePrintTemplate[])];
}

/** One saved template choice is shared by sales invoices and POS invoices. */
export function getDefaultInvoicePrintTemplateId(snapshot: ShopSnapshot): string {
  const preferences = preferencesOf(snapshot);
  const printer = preferences.printer && typeof preferences.printer === "object"
    ? preferences.printer as Record<string, unknown>
    : {};
  const pos = preferences.pos && typeof preferences.pos === "object"
    ? preferences.pos as Record<string, unknown>
    : {};
  const templates = snapshot.systemSettings.invoiceTemplates || [];
  return String(printer.templateId || pos.templateId || templates[0]?.id || "builtin-tax");
}

type Props = {
  doc: InvoiceDoc;
  snapshot: ShopSnapshot;
  selectedTemplateId?: string;
  counterpartyLabel?: string;
  forceVisible?: boolean;
};

export default function InvoicePrintDocument({
  doc,
  snapshot,
  selectedTemplateId = getDefaultInvoicePrintTemplateId(snapshot),
  counterpartyLabel: providedCounterpartyLabel,
  forceVisible = false
}: Props) {
  const preferences = preferencesOf(snapshot);
  const currencyCode = String(preferences.baseCurrency || "EGP");
  const generalSettings = preferences.general && typeof preferences.general === "object"
    ? preferences.general as Record<string, unknown>
    : {};
  const rawPrinter = preferences.printer && typeof preferences.printer === "object"
    ? preferences.printer as Record<string, unknown>
    : {};
  const customFieldDefinitions = (Array.isArray(preferences.customFields) ? preferences.customFields : []) as CustomFieldDefinition[];
  const isSale = [doc.name, doc.originalName].some((name) => String(name || "").includes("مبيعات"));
  const counterpartyLabel = providedCounterpartyLabel || (isSale ? "العميل" : "المورد");
  const invoiceCustomEntity = isSale ? "فواتير المبيعات" : "فواتير المشتريات";
  const invoiceCustomFields = customFieldDefinitions.filter((field) => field.entity === invoiceCustomEntity);
  const availableTemplates = getInvoicePrintTemplates(snapshot);
  const branchTemplates = availableTemplates.filter((template) => template.branchId === doc.branchId);
  const selectedTemplate = branchTemplates.find((template) => template.id === selectedTemplateId) ||
    branchTemplates[0] ||
    availableTemplates.find((template) => !template.branchId && template.id === selectedTemplateId) ||
    availableTemplates.find((template) => !template.branchId) ||
    availableTemplates[0];
  const isThermal = String(selectedTemplate?.paperSize || rawPrinter.paperSize || "").includes("80") ||
    String(selectedTemplate?.base || "").includes("حراري");
  const party = snapshot.parties.find((entry) => entry.id === doc.partyId);
  const partyName = party?.n || String((doc as InvoiceDoc & { partyName?: string }).partyName || "").trim() || "—";
  const branch = snapshot.branches.find((entry) => entry.id === doc.branchId);
  const totals = {
    gross: doc.cart.reduce((sum, line) => sum + amount(line.q) * amount(line.p), 0),
    discount: amount(doc.disc),
    tax: amount(doc.taxAmount),
    shipping: amount(doc.shippingFee),
    settlement: amount(doc.settlementAmount)
  };
  const paid = doc.paidAmount !== undefined
    ? Math.min(amount(doc.total), Math.max(0, amount(doc.paidAmount)))
    : Array.isArray(doc.paymentParts)
      ? Math.min(amount(doc.total), doc.paymentParts.reduce((sum, part) => sum + amount(part.amount), 0))
      : doc.pay !== null && doc.pay !== undefined && doc.pay >= 0 ? amount(doc.total) : 0;
  const journal = snapshot.journalEntries.find((entry) => entry.sourceDocumentId === doc.id || entry.id === "invoice-journal:" + doc.id);
  const invoiceStatusLabel = doc.status === "cancelled" || String(doc.name).startsWith("ملغي:") ? "ملغاة" :
    String(doc.name).startsWith("مرتجع") ? "مرتجع" :
    paid >= amount(doc.total) - 0.01 ? "مدفوعة" : paid > 0 ? "مدفوعة جزئيًا" : "آجلة";
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(selectedTemplate?.accentColor || "")) ? String(selectedTemplate?.accentColor) : "#3b3396";
  const companyName = String(generalSettings.companyName || "").trim();
  const companyLogo = String(generalSettings.logoDataUrl || "").trim();
  const commercialRegistration = String(generalSettings.businessRegistrationNumber || "").trim();
  const companyTaxNumber = String(generalSettings.taxNumber || "").trim();
  const companyPhoneNumbers = Array.isArray(generalSettings.phoneNumbers)
    ? (generalSettings.phoneNumbers as unknown[]).map((phone) => String(phone || "").trim()).filter(Boolean)
    : [];
  const showBusinessIdentityOnInvoices = generalSettings.showBusinessIdentityOnInvoices === true;
  const businessStoreName = String(snapshot.businessStoreName || "").trim();
  const businessSpecialization = String(snapshot.businessSpecialization || "").trim();
  const showCompany = selectedTemplate?.showCompany !== false;
  const showTaxNumbers = selectedTemplate?.showTaxNumbers !== false;
  const showDiscount = selectedTemplate?.showDiscount !== false;
  const showNotes = selectedTemplate?.showNotes !== false;
  const showJournal = selectedTemplate?.showJournal !== false;
  const paperSizeClass = String(selectedTemplate?.paperSize || "A4").includes("80") ? " thermal" : String(selectedTemplate?.paperSize || "A4").includes("A5") ? " a5" : "";
  const orientationClass = selectedTemplate?.orientation === "عرضي" ? " landscape" : "";
  const templateContent = resolveCustomFieldTemplate(selectedTemplate?.customContent || "", doc.customData, customFieldDefinitions);
  const printedFields = (position: "beforeLines" | "afterLines" | "end") =>
    invoiceCustomFields.filter((field) => (field.position || "end") === position && String(doc.customData?.[field.id] ?? "").trim())
      .map((field) => <div key={field.id} style={{ display: "grid", gridTemplateColumns: "minmax(100px,auto) minmax(0,1fr)", gap: 8, padding: "3px 0" }}>
        <b>{field.name}</b><span style={{ whiteSpace: "pre-wrap" }}>{doc.customData?.[field.id]}</span>
      </div>);
  const printableRows = doc.cart.map((line, index) => {
    const item = snapshot.items.find((entry) => entry.id === line.itemId);
    const displayName = item?.n || "—";
    return <tr key={doc.id + "-print-" + index}>
      <td>{index + 1}</td>
      <td>{displayName}</td>
      <td>{amount(line.q)} {line.unit || item?.unit || ""}</td>
      <td>{money(line.p, currencyCode)}</td>
      <td>{money(amount(line.q) * amount(line.p), currencyCode)}</td>
    </tr>;
  });

  return <article dir="rtl" className={"rrr-invoice-print-document" + (isThermal ? " thermal" : paperSizeClass) + orientationClass}
    style={{ direction: "rtl", borderTop: "4px solid " + accentColor, ...(forceVisible ? { display: "block" } : {}) }}>
    <header className="rrr-invoice-paper-head">
      {showCompany && companyLogo && <div className="rrr-invoice-paper-logo-slot" aria-label="شعار الشركة" style={{ width: isThermal ? 72 : 88, height: isThermal ? 72 : 88, minWidth: isThermal ? 72 : 88, display: "grid", placeItems: "center", boxSizing: "border-box" }}>
        <img src={companyLogo} alt="شعار الشركة أو المؤسسة" style={{ display: "block", width: "auto", maxWidth: isThermal ? 68 : 84, height: "auto", maxHeight: isThermal ? 68 : 84, objectFit: "contain" }} />
      </div>}
      {showCompany && (companyLogo || companyName || commercialRegistration || (showTaxNumbers && companyTaxNumber) || companyPhoneNumbers.length > 0) && <div className="rrr-invoice-paper-company">
        {companyName && <h1>{companyName}</h1>}
        {showTaxNumbers && commercialRegistration && <p>السجل التجاري: {commercialRegistration}</p>}
        {showTaxNumbers && companyTaxNumber && <p>الرقم الضريبي: {companyTaxNumber}</p>}
        {branch?.address && <p>{branch.address}</p>}
        {companyPhoneNumbers.length > 0 && <p style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}><svg aria-hidden="true" viewBox="0 0 48 48" width="16" height="16" fill="none" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", flexShrink: 0 }}><rect x="13" y="4" width="22" height="40" rx="4" /><path d="M20 9h8" /><path d="M21 38h6" /><path d="M18 15h12v17H18z" opacity="0.25" /></svg><span>{companyPhoneNumbers.join(" · ")}</span></p>}
        {(branch?.phone || branch?.email) && <p>{[branch?.phone, branch?.email].filter(Boolean).join(" · ")}</p>}
      </div>}
      {showBusinessIdentityOnInvoices && (businessStoreName || businessSpecialization) && <div className="rrr-invoice-paper-business-identity" style={{ display: "grid", gap: 3, alignContent: "center", textAlign: "center", padding: "5px 12px", borderInline: "1px solid #e5e7eb", minWidth: 120 }}>
        {businessStoreName && <strong style={{ fontSize: 15 }}>{businessStoreName}</strong>}
        {businessSpecialization && <span style={{ fontSize: 12, color: "#667085" }}>{businessSpecialization}</span>}
      </div>}
      <div className="rrr-invoice-paper-title"><b>رقم الفاتورة: {doc.code || doc.id}</b><span>التاريخ: {dateLabel(doc.date)}</span></div>
    </header>
    <div className="rrr-invoice-paper-meta">
      <div><b>{counterpartyLabel}</b><span>{partyName}</span><span>{party?.phone || ""}</span><span>{party?.address1 || ""}</span>{showTaxNumbers && party?.taxNumber && <span>الرقم الضريبي: {party.taxNumber}</span>}</div>
      <div><b>بيانات المستند</b><span>تاريخ الاستحقاق: {dateLabel(doc.dueDate)}</span><span>الفرع: {branch?.n || "—"}</span><span>المستخدم: {doc.createdBy || "غير مسجل"}</span></div>
    </div>
    {printedFields("beforeLines").length > 0 && <div className="rrr-invoice-paper-notes">{printedFields("beforeLines")}</div>}
    <table className="rrr-invoice-paper-table"><thead><tr><th>#</th><th>المنتج / البيان</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>{printableRows}</tbody></table>
    {printedFields("afterLines").length > 0 && <div className="rrr-invoice-paper-notes">{printedFields("afterLines")}</div>}
    <div className="rrr-invoice-paper-totals">
      <div><span>الإجمالي قبل الخصم</span><b>{money(totals.gross, currencyCode)}</b></div>
      {showDiscount && <div><span>الخصم</span><b>{money(totals.discount, currencyCode)}</b></div>}
      {totals.tax > 0 && <div><span>الضريبة</span><b>{money(totals.tax, currencyCode)}</b></div>}
      {totals.shipping > 0 && <div><span>الشحن</span><b>{money(totals.shipping, currencyCode)}</b></div>}
      {totals.settlement > 0 && <div><span>التسوية</span><b>{money(totals.settlement, currencyCode)}</b></div>}
      <div className="grand"><span>الإجمالي النهائي</span><strong>{money(doc.total, currencyCode)}</strong></div>
      <div><span>المدفوع</span><b>{money(paid, currencyCode)}</b></div>
      <div><span>المتبقي</span><b>{money(Math.max(0, amount(doc.total) - paid), currencyCode)}</b></div>
    </div>
    {printedFields("end").length > 0 && <div className="rrr-invoice-paper-notes">{printedFields("end")}</div>}
    {templateContent.trim() && <div className="rrr-invoice-paper-notes" style={{ whiteSpace: "pre-wrap" }}>{templateContent}</div>}
    {showNotes && doc.notes && <div className="rrr-invoice-paper-notes"><b>ملاحظات</b><p>{doc.notes}</p></div>}
    <footer className="rrr-invoice-paper-foot">{showJournal && <span>قيد اليومية: {journal?.no || "غير مرتبط"}</span>}<span>حالة الفاتورة: {invoiceStatusLabel}</span></footer>
    {selectedTemplate?.footerText && <div className="rrr-invoice-paper-custom-foot" style={{ color: accentColor }}>{selectedTemplate.footerText}</div>}
  </article>;
}
