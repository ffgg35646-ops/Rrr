"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type ButtonHTMLAttributes } from "react";
import { formatMoney, getItemStock, getBranchProductList, getBranchPartnerList, isItemAvailableInBranch, isPartyAvailableInBranch, type InvoiceDoc, type InvoiceDraft, type InvoiceLine, type PaymentPart, type ShopItem, type ShopSnapshot, type CostCenterAllocation } from "@/lib/shop-data";
import { getPrintProfile, printDocument, saveDocumentPdf } from "@/lib/desktop-print";
import { getUserFacingError } from "@/lib/user-facing-error";
import { parseScaleBarcode } from "@/lib/barcode";
import CustomFieldsEditor from "@/components/custom-fields-editor";
import { resolveCustomFieldTemplate, type CustomFieldDefinition } from "@/lib/custom-fields";
import { createInvoicePdf } from "@/lib/invoice-pdf";
import { LICENSE_SERVER_BASE_URL } from "@/lib/license-server";

type TaxOption = { id: string; name: string; rate: number; included: boolean };
type TemplateOption = { id: string; name: string; base: string; branchId?: string; paperSize?: string; orientation?: string; accentColor?: string; footerText?: string; customContent?: string; showCompany?: boolean; showTaxNumbers?: boolean; showDiscount?: boolean; showNotes?: boolean; showJournal?: boolean };
type PaymentMethod = { id: string; name: string; accountType: string; treasuryId: string; feeEnabled?: boolean; feeRate?: number };
type ReceiptPaymentDraft = { id: string; methodId: string; treasuryId: string; amount: string };
type Props = {
  name: "المبيعات" | "المشتريات" | "مرتجع مبيعات" | "مرتجع مشتريات";
  initialEditorOpen?: boolean;
  accessToken?: string;
  snapshot: ShopSnapshot;
  defaultBranchId?: string;
  onCommit: (type: string, payload: Record<string, unknown>) => Promise<void>;
  username: string;
  canEditPrice: boolean;
  canEditInvoiceNo: boolean;
  canEditSalesAccount: boolean;
  enableAccountingDiscount: boolean;
  allowCreateProductInInvoice: boolean;
  canEditItemDiscount: boolean;
  canEditInvoiceDiscount: boolean;
  enableSalesResponsible: boolean;
  showCustomerPurchaseNumbers: boolean;
  allowBelowCostSale: boolean;
  enableMinimumSalePrice: boolean;
  enableSettlement: boolean;
  requireSellerOnSales: boolean;
  defaultPaymentAccount: number;
  paymentMethods: PaymentMethod[];
  getInvoiceCode: (date: string, branchId?: string) => string;
  getReturnCode: (date: string, branchId?: string) => string;
  onNavigate?: (page: string) => void;
  userRole?: string;
  textOverrides?: Record<string, string>;
};

type DraftLine = InvoiceLine & { description: string; unit: string };
type Attachment = { name: string; type: string; size: number; dataUrl: string };

const accountNames = ["الخزينة", "البنك", "المحفظة"];
const builtinTemplates: TemplateOption[] = [
  { id: "builtin-tax", name: "قالب فاتورة ضريبية عربي", base: "فاتورة ضريبية مبسطة", paperSize: "A4", orientation: "طولي" },
  { id: "builtin-normal", name: "قالب فاتورة مبيعات عادية", base: "فاتورة مبيعات عادية", paperSize: "A4", orientation: "طولي" },
  { id: "builtin-thermal", name: "قالب فاتورة طابعة حرارية عربي", base: "إيصال حراري", paperSize: "80mm حراري", orientation: "طولي" }
];
const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "invoice-" + Date.now() + "-" + Math.random().toString(16).slice(2);
const localToday = () => {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
};
const amount = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = (value: unknown, currencyCode = "EGP") => formatMoney(amount(value), currencyCode);
const dateLabel = (value?: string) => {
  if (!value) return "—";
  const parts = value.slice(0, 10).split("-");
  if (parts.length !== 3) return value;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ar-EG");
};
const sameKind = (doc: InvoiceDoc, name: string) => doc.name === name || doc.originalName === name;

function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={"rrr-invoice-field " + className}><span>{label}</span>{children}</label>;
}
function Action({ children, kind = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "danger" }) {
  return <button {...props} className={"rrr-invoice-action " + kind + (props.className ? " " + props.className : "")}>{children}</button>;
}
function Modal({ children, onClose, wide = false }: { children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <div className="rrr-invoice-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={"rrr-invoice-modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true">{children}</section>
  </div>;
}

export default function InvoiceManagementScreen(props: Props) {
  const { name, initialEditorOpen = false, accessToken = "", snapshot, defaultBranchId = "", onCommit, username, canEditPrice, canEditInvoiceNo, canEditSalesAccount, enableAccountingDiscount, allowCreateProductInInvoice, canEditItemDiscount, canEditInvoiceDiscount, enableSalesResponsible, showCustomerPurchaseNumbers, allowBelowCostSale, enableMinimumSalePrice, enableSettlement, requireSellerOnSales, defaultPaymentAccount, paymentMethods, getInvoiceCode, getReturnCode, onNavigate, userRole, textOverrides = {} } = props;
  const currencyCode = String(snapshot.systemSettings.preferences?.baseCurrency || "EGP");
  const formatInvoiceMoney = (value: unknown) => money(value, currencyCode);
  const isSale = name === "المبيعات" || name === "مرتجع مبيعات";
  const isReturn = name === "مرتجع مبيعات" || name === "مرتجع مشتريات";
  const counterpartyLabel = isSale ? (textOverrides["العميل"] || "العميل") : (textOverrides["المورد"] || "المورد");
  const branches = useMemo(() => snapshot.branches.filter((entry) => !entry.off), [snapshot.branches]);
  const items = useMemo(() => snapshot.items.filter((entry) => !entry.off), [snapshot.items]);
  const parties = useMemo(() => snapshot.parties.filter((entry) => !entry.off && entry.c === (isSale ? 1 : 0)), [snapshot.parties, isSale]);
  const sellers = useMemo(() => [
    ...snapshot.sellers.filter((entry) => !entry.off).map(entry => ({ id: entry.id, n: entry.n, branchId: entry.branchId })),
    ...(snapshot.hrms?.employees || []).filter(entry => entry.isSeller === true && entry.status !== "موقوف" && !snapshot.sellers.some(seller => seller.employeeId === entry.id)).map(entry => ({ id: entry.id, n: String(entry.name || entry.code || "موظف"), branchId: entry.branchId || "" }))
  ], [snapshot.sellers, snapshot.hrms?.employees]);
  const normalizedUsername = String(username || "").trim().toLocaleLowerCase();
  const currentUserId = snapshot.users.find(user => String(user.user || "").trim().toLocaleLowerCase() === normalizedUsername)?.id || "";
  const defaultSellerId = sellers.find(person => {
    const seller = snapshot.sellers.find(entry => entry.id === person.id);
    const employee = (snapshot.hrms?.employees || []).find(entry => entry.id === person.id);
    const personBranch = seller?.branchId || employee?.branchId || "";
    if (personBranch && personBranch !== (defaultBranchId || branches[0]?.id || "")) return false;
    if (seller) return String(seller.user || "").trim().toLocaleLowerCase() === normalizedUsername;
    return Boolean(employee?.userId && employee.userId === currentUserId);
  })?.id || "";
  const affiliateMarketers = useMemo(() => {
    const rows = snapshot.businessSystems?.["commerce-operations"]?.["module-08"] || [];
    return rows.filter((entry) => String(entry.status || "نشط") !== "موقوف")
      .map((entry) => ({ id: String(entry.id || ""), name: String(entry.name || "") }))
      .filter((entry) => entry.id && entry.name);
  }, [snapshot.businessSystems]);
  const rawPreferences = snapshot.systemSettings.preferences || {};
  const salesSettings = rawPreferences.sales && typeof rawPreferences.sales === "object" ? rawPreferences.sales as Record<string, unknown> : {};
  const accountingSettings = rawPreferences.accounting && typeof rawPreferences.accounting === "object" ? rawPreferences.accounting as Record<string, unknown> : {};
  const enableCostCenters = accountingSettings.enableCostCenters === true;
  const activeCostCenters = (snapshot.costCenters || []).filter((center) => center.active);
  const generalSettings = rawPreferences.general && typeof rawPreferences.general === "object" ? rawPreferences.general as Record<string, unknown> : {};
  const showBusinessIdentityOnInvoices = generalSettings.showBusinessIdentityOnInvoices === true;
  const businessStoreName = String(snapshot.businessStoreName || "").trim();
  const businessSpecialization = String(snapshot.businessSpecialization || "").trim();
  const taxRates = (Array.isArray(rawPreferences.taxRates) ? rawPreferences.taxRates : []) as TaxOption[];
  const customFieldDefinitions = (Array.isArray(rawPreferences.customFields) ? rawPreferences.customFields : []) as CustomFieldDefinition[];
  const invoiceCustomEntity = isSale ? "فواتير المبيعات" : "فواتير المشتريات";
  const invoiceCustomFields = customFieldDefinitions.filter((field) => field.entity === invoiceCustomEntity);
  const salesAccounts = useMemo(() => snapshot.financeAccounts.filter((account) => account.active && account.code.startsWith("4") && !snapshot.financeAccounts.some((child) => child.parent === account.code)), [snapshot.financeAccounts]);
  const inventorySettings = rawPreferences.inventory && typeof rawPreferences.inventory === "object" ? rawPreferences.inventory as Record<string, unknown> : {};
  const defaultTaxId = String(inventorySettings.defaultTaxId || "");
  const invoices = useMemo(() => snapshot.docs.filter((doc) => {
    if (doc.deletedAt) return false;
    if (sameKind(doc, name)) return true;
    return (name === "المبيعات" && doc.name === "مرتجع مبيعات") ||
      (name === "المشتريات" && doc.name === "مرتجع مشتريات");
  }).slice().sort((a, b) =>
    String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date))
  ), [snapshot.docs, name]);
  const drafts = useMemo(() => (snapshot.invoiceDrafts || []).filter((draft) => draft.name === name).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [snapshot.invoiceDrafts, name]);
  const [listMode, setListMode] = useState<"invoices" | "drafts">("invoices");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState("");
  const [customFieldFilterId, setCustomFieldFilterId] = useState("");
  const [customFieldFilterValue, setCustomFieldFilterValue] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(initialEditorOpen);
  const autoAddedFirstLineRef = useRef(false);
  const [cancelDocId, setCancelDocId] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [editorView, setEditorView] = useState<"create" | "edit">("create");
  const [viewDocId, setViewDocId] = useState("");
  const [viewTab, setViewTab] = useState<"invoice" | "payments" | "stock">("invoice");
  const [bottomTab, setBottomTab] = useState<"payment" | "discount" | "settlement" | "warehouse" | "costCenters">("discount");
  const [warehouseMode, setWarehouseMode] = useState<"single" | "per-item">("single");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [partyId, setPartyId] = useState("");
  const [branchId, setBranchId] = useState(defaultBranchId || branches[0]?.id || "");
  const branchProductList = getBranchProductList(snapshot, branchId);
  const branchPartnerList = getBranchPartnerList(snapshot, branchId);
  const selectableItems = useMemo(() => items.filter((item) => isItemAvailableInBranch(snapshot, item, branchId)), [items, snapshot, branchId]);
  const selectableParties = useMemo(() => parties.filter((party) => isPartyAvailableInBranch(snapshot, party, branchId)), [parties, snapshot, branchId]);
  const [invoiceDate, setInvoiceDate] = useState(localToday());
  const [dueDate, setDueDate] = useState(localToday());
  const [invoiceCode, setInvoiceCode] = useState(initialEditorOpen ? getInvoiceCode(localToday(), defaultBranchId || branches[0]?.id || "") : "");
  const [invoiceCodeTouched, setInvoiceCodeTouched] = useState(false);
  const [salesAccountCode, setSalesAccountCode] = useState("4101");
  const [itemId, setItemId] = useState(items[0]?.id || "");
  const [variantId, setVariantId] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState("base");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [lineDiscount, setLineDiscount] = useState("0");
  const [lineDiscountType, setLineDiscountType] = useState<"p" | "v">("p");
  const [lineTaxId, setLineTaxId] = useState("");
  const [lineDescription, setLineDescription] = useState("");
  const [lineBranchId, setLineBranchId] = useState(defaultBranchId || branches[0]?.id || "");
  const [cart, setCart] = useState<DraftLine[]>([]);
  const [invoiceDiscountInput, setInvoiceDiscountInput] = useState("0");
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<"p" | "v">("v");
  const [settlementInput, setSettlementInput] = useState("0");
  const [shippingInput, setShippingInput] = useState("0");
  const [paymentMode, setPaymentMode] = useState<"full" | "partial" | "credit">("full");
  const [paymentAccount, setPaymentAccount] = useState(String(defaultPaymentAccount));
  const [paymentMethodId, setPaymentMethodId] = useState(paymentMethods[0]?.id || "cash");
  const [paymentTreasuryId, setPaymentTreasuryId] = useState("");
  const [paymentValues, setPaymentValues] = useState<[string, string, string]>(["", "", ""]);
  const [sellerId, setSellerId] = useState(defaultSellerId);
  const [marketerId, setMarketerId] = useState("");
  const [newProductOpen, setNewProductOpen] = useState(false);
  const [newProductName, setNewProductName] = useState("");
  const [newProductCode, setNewProductCode] = useState("");
  const [newProductBarcode, setNewProductBarcode] = useState("");
  const [newProductCost, setNewProductCost] = useState("0");
  const [newProductPrice, setNewProductPrice] = useState("0");
  const [sourceId, setSourceId] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [costCenterAllocations, setCostCenterAllocations] = useState<Array<{ costCenterId: string; percentage: string }>>([]);
  const selectedCostCenterAllocations: CostCenterAllocation[] = costCenterAllocations.filter((row) => row.costCenterId).map((row) => ({ costCenterId: row.costCenterId, percentage: amount(row.percentage) }));
  const costCenterPercentageTotal = selectedCostCenterAllocations.reduce((sum, row) => sum + row.percentage, 0);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [editingInvoiceId, setEditingInvoiceId] = useState("");
  const [editingReason, setEditingReason] = useState("");
  const [draftId, setDraftId] = useState("");
  const [selectedDocForTemplate, setSelectedDocForTemplate] = useState("");
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState("builtin-tax");
  const [printDocId, setPrintDocId] = useState("");
  const [printAction, setPrintAction] = useState<"print" | "pdf" | null>(null);
  const [sharePdfDocId, setSharePdfDocId] = useState("");
  const [receiptDocId, setReceiptDocId] = useState("");
  const [receiptPaymentLines, setReceiptPaymentLines] = useState<ReceiptPaymentDraft[]>([{ id: makeId(), methodId: paymentMethods[0]?.id || "cash", treasuryId: "", amount: "" }]);
  const [receiptNote, setReceiptNote] = useState("");

  const currentItem = items.find((item) => item.id === itemId);
  const currentVariant = currentItem?.variants?.find((variant) => variant.id === variantId && !variant.off);
  const currentUnit = selectedUnitId === "base" ? undefined : currentItem?.units?.find((unit) => unit.id === selectedUnitId);
  const currentUnitFactor = Number(currentUnit?.conversionFactor || 1);
  const currentUnitPrice = name === "المشتريات"
    ? Number(currentUnit?.cost ?? Number(currentVariant?.cost ?? currentItem?.cost ?? 0) * currentUnitFactor)
    : Number(currentUnit?.price ?? Number(currentVariant?.price ?? currentItem?.price ?? 0) * currentUnitFactor);
  const addBranch = branches.find((entry) => entry.id === (warehouseMode === "per-item" ? lineBranchId : branchId));
  const availableStock = currentItem?.kind === "service" ? Number.POSITIVE_INFINITY : currentItem
    ? currentItem.variants?.length
      ? amount(currentVariant?.stock[addBranch?.id || ""])
      : getItemStock(currentItem, addBranch?.id)
    : 0;
  const sourceDoc = snapshot.docs.find((doc) => doc.id === sourceId && doc.name === (name === "مرتجع مبيعات" ? "المبيعات" : "المشتريات"));
  const sourceGross = sourceDoc ? sourceDoc.cart.reduce((sum, line) => sum + amount(line.q) * amount(line.p), 0) : 0;
  const gross = cart.reduce((sum, line) => sum + amount(line.q) * amount(line.p), 0);
  // Permissions hide/disable editing controls; they must not erase discounts
  // already stored on an invoice being viewed or edited.
  const itemDiscountValue = cart.reduce((sum, line) => {
    const lineGross = amount(line.q) * amount(line.p);
    const value = amount(line.discount);
    return sum + (line.discountType === "p" ? lineGross * value / 100 : value);
  }, 0);
  const rawInvoiceDiscount = amount(invoiceDiscountInput);
  const invoiceDiscountValue = invoiceDiscountType === "p" ? Math.max(0, (gross - itemDiscountValue) * rawInvoiceDiscount / 100) : rawInvoiceDiscount;
  const discountValue = isReturn
    ? (sourceDoc && sourceGross > 0 ? amount(sourceDoc.disc) * gross / sourceGross : 0)
    : itemDiscountValue + invoiceDiscountValue;
  const taxValues = cart.map((line) => {
    const lineGross = amount(line.q) * amount(line.p);
    const rawDiscount = amount(line.discount);
    const itemDisc = line.discountType === "p" ? lineGross * rawDiscount / 100 : rawDiscount;
    const base = Math.max(0, lineGross - itemDisc);
    return { line, base };
  });
  const preInvoiceDiscount = taxValues.reduce((sum, entry) => sum + entry.base, 0);
  const exclusiveTaxes = taxValues.reduce((sum, entry) => {
    const selectedTax = taxRates.find((tax) => tax.id === entry.line.taxId);
    if (!selectedTax || selectedTax.included || isReturn) return sum;
    const share = preInvoiceDiscount > 0 ? invoiceDiscountValue * entry.base / preInvoiceDiscount : 0;
    return sum + Math.max(0, entry.base - share) * amount(selectedTax.rate) / 100;
  }, 0);
  const inclusiveTaxes = taxValues.reduce((sum, entry) => {
    const selectedTax = taxRates.find((tax) => tax.id === entry.line.taxId);
    if (!selectedTax || !selectedTax.included || isReturn) return sum;
    const share = preInvoiceDiscount > 0 ? invoiceDiscountValue * entry.base / preInvoiceDiscount : 0;
    const taxable = Math.max(0, entry.base - share);
    return sum + taxable * amount(selectedTax.rate) / (100 + amount(selectedTax.rate));
  }, 0);
  const taxValue = isReturn && sourceDoc && sourceGross > 0 ? amount(sourceDoc.taxAmount) * gross / sourceGross : exclusiveTaxes + inclusiveTaxes;
  const includedTaxValue = isReturn && sourceDoc && sourceGross > 0 ? amount(sourceDoc.taxIncludedAmount) * gross / sourceGross : inclusiveTaxes;
  const returnRatio = isReturn && sourceGross > 0 ? gross / sourceGross : 0;
  const shippingValue = isReturn && sourceDoc ? amount(sourceDoc.shippingFee) * returnRatio : amount(shippingInput);
  const settlementValue = isReturn && sourceDoc ? amount(sourceDoc.settlementAmount) * returnRatio : (enableSettlement ? amount(settlementInput) : 0);
  const finalInvoiceTotal = Math.round(Math.max(0, gross - discountValue + taxValue - includedTaxValue + shippingValue - settlementValue) * 100) / 100;
  const total = finalInvoiceTotal;
  const computedLineTotals = cart.map((line) => {
    const baseBeforeInvoice = Math.max(0, amount(line.q) * amount(line.p) - (line.discountType === "p" ? amount(line.q) * amount(line.p) * amount(line.discount) / 100 : amount(line.discount)));
    const invoiceShare = preInvoiceDiscount > 0 && !isReturn ? invoiceDiscountValue * baseBeforeInvoice / preInvoiceDiscount : 0;
    const taxable = Math.max(0, baseBeforeInvoice - invoiceShare);
    const selectedTax = taxRates.find((tax) => tax.id === line.taxId);
    const taxAdd = selectedTax && !selectedTax.included && !isReturn ? taxable * amount(selectedTax.rate) / 100 : 0;
    return Math.round((taxable + taxAdd) * 100) / 100;
  });
  const paymentAmounts = paymentValues.map((value) => Math.max(0, amount(value)));
  const paymentTotal = paymentAmounts.reduce((sum, value) => sum + value, 0);
  const editingVoucherPaid = editingInvoiceId
    ? snapshot.vouchers.filter((voucher) => !voucher.cancelledAt && !voucher.off).reduce((sum, voucher) => sum + (voucher.allocations || [])
      .filter((allocation) => allocation.invoiceId === editingInvoiceId)
      .reduce((partSum, allocation) => partSum + amount(allocation.amount), 0), 0)
    : 0;
  const initialPaid = !isReturn
    ? paymentMode === "full" ? Math.max(0, finalInvoiceTotal - editingVoucherPaid) : paymentMode === "partial" ? paymentTotal : 0
    : 0;
  const dueAmount = Math.max(0, finalInvoiceTotal - editingVoucherPaid - initialPaid);
  const templates = snapshot.systemSettings.invoiceTemplates || [];
  const availableTemplates: TemplateOption[] = [...builtinTemplates, ...templates];
  const rawPrinter = rawPreferences.printer && typeof rawPreferences.printer === "object" ? rawPreferences.printer as Record<string, unknown> : {};
  const rawPos = rawPreferences.pos && typeof rawPreferences.pos === "object" ? rawPreferences.pos as Record<string, unknown> : {};
  const selectedTemplate = availableTemplates.find((template) => template.id === selectedTemplateId) || availableTemplates[0];
  const viewingDoc = snapshot.docs.find((doc) => doc.id === viewDocId);
  const viewingCustomData = viewingDoc?.customData || {};
  const printDoc = snapshot.docs.find((doc) => doc.id === printDocId);
  const sharePdfDoc = sharePdfDocId ? snapshot.docs.find((doc) => doc.id === sharePdfDocId) : undefined;
  const receiptDoc = snapshot.docs.find((doc) => doc.id === receiptDocId);
  const printPaperSize = String(selectedTemplate?.paperSize || rawPrinter.paperSize || "");
  const isThermal = printPaperSize.includes("80") || String(selectedTemplate?.base || "").includes("حراري");
  const paymentMethodsForUI: PaymentMethod[] = paymentMethods.length ? paymentMethods : [
    { id: "cash", name: "نقدي", accountType: "الخزائن النقدية", treasuryId: "" },
    { id: "bank", name: "تحويل بنكي", accountType: "الحسابات البنكية", treasuryId: "" },
    { id: "wallet", name: "محفظة إلكترونية", accountType: "محافظ إلكترونية", treasuryId: "" }
  ];
  const accountForMethod = (method?: PaymentMethod) => {
    const treasury = snapshot.treasuries.find((entry) => entry.id === method?.treasuryId && entry.active);
    if (treasury?.type === "bank") return 1;
    if (treasury?.type === "cash") return 0;
    const type = String(method?.accountType || "");
    return /(محفظة|wallet)/i.test(type) ? 2 : /(بنك|bank)/i.test(type) ? 1 : 0;
  };
  const treasuryOptionsForMethod = (method: PaymentMethod | undefined, branchId: string | undefined, incoming: boolean) => {
    if (!method) return [];
    const eligible = snapshot.treasuries.filter((treasury) =>
      treasury.active &&
      (!branchId || (treasury.type === "bank"
        ? (Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId]).includes(branchId)
        : treasury.branchId === branchId)) &&
      (incoming ? treasury.receive : treasury.issue) &&
      (method.accountType === "الحسابات البنكية" ? treasury.type === "bank" :
        method.accountType === "الخزائن النقدية" ? treasury.type === "cash" : method.accountType === "محافظ إلكترونية" ? treasury.type === "wallet" : false)
    );
    if (method.treasuryId) return eligible.filter((treasury) => treasury.id === method.treasuryId);
    return eligible;
  };
  const paymentAccountNames = accountNames.map((fallback, index) => {
    const names = paymentMethodsForUI.filter((method) => accountForMethod(method) === index).map((method) => method.name);
    return names.length ? names.join(" / ") : fallback;
  });
  const selectedInvoicePaymentMethod = paymentMethodsForUI.find((method) => method.id === paymentMethodId) || paymentMethodsForUI[0];
  const initialPaymentTreasuries = treasuryOptionsForMethod(selectedInvoicePaymentMethod, branchId, isSale);
  const partyOf = (doc: InvoiceDoc) => snapshot.parties.find((party) => party.id === doc.partyId);
  const branchOf = (id?: string) => snapshot.branches.find((branch) => branch.id === id);
  const itemOf = (line: InvoiceLine) => snapshot.items.find((item) => item.id === line.itemId);
  const receiptsFor = (doc: InvoiceDoc) => snapshot.vouchers.filter((voucher) =>
    (voucher.allocations || []).some((allocation) => allocation.invoiceId === doc.id)
  );
  const stockFor = (doc: InvoiceDoc) => snapshot.stockLog.filter((movement) => movement.sourceDocumentId === doc.id);
  const stockRequestsFor = (doc: InvoiceDoc) => snapshot.stockRequests.filter((request) => !request.manual && request.sourceDocumentId === doc.id);
  const stockStatusFor = (doc: InvoiceDoc) => {
    if (doc.status === "cancelled") return "ملغاة مع الفاتورة المصدر";
    const requests = stockRequestsFor(doc);
    if (!requests.length) return stockFor(doc).length ? "حركة مخزون مسجلة" : "لا توجد حركة مخزنية";
    if (requests.some((request) => request.status === "في انتظار الإذن")) return "بانتظار إذن المستودع";
    if (requests.some((request) => request.status === "تمت الموافقة جزئياً")) return "اعتماد مخزني جزئي";
    if (requests.some((request) => request.status === "مرفوضة")) return "إذن مخزني مرفوض";
    if (requests.some((request) => request.status === "ملغاة")) return "ملغاة مع الفاتورة المصدر";
    if (requests.every((request) => request.status === "تمت")) return doc.name === "المبيعات" ? "تم التسليم" : doc.name === "المشتريات" ? "تم الاستلام" : doc.name === "مرتجع مبيعات" ? "تم رد البضاعة" : "تمت الحركة المخزنية";
    return "حركة مخزون مسجلة";
  };
  const journalFor = (doc: InvoiceDoc) => snapshot.journalEntries.find((entry) => entry.sourceDocumentId === doc.id || entry.id === "invoice-journal:" + doc.id);
  const paidFor = (doc: InvoiceDoc) => {
    if (doc.paidAmount !== undefined) return Math.min(amount(doc.total), Math.max(0, amount(doc.paidAmount)));
    if (Array.isArray(doc.paymentParts)) return Math.min(amount(doc.total), doc.paymentParts.reduce((sum, part) => sum + amount(part.amount), 0));
    return doc.pay !== null && doc.pay !== undefined && doc.pay >= 0 ? amount(doc.total) : 0;
  };
  const activeReturnsFor = (doc: InvoiceDoc) => snapshot.docs.filter((entry) =>
    entry.refId === doc.id &&
    entry.status !== "cancelled" &&
    !String(entry.name).startsWith("ملغي:") &&
    (entry.name === "مرتجع مبيعات" || entry.name === "مرتجع مشتريات")
  );
  const returnedAmountFor = (doc: InvoiceDoc) =>
    activeReturnsFor(doc).reduce((sum, entry) => sum + amount(entry.total), 0);
  const returnDueOffsetFor = (doc: InvoiceDoc) =>
    activeReturnsFor(doc).reduce((sum, entry) =>
      sum + amount(entry.returnDueOffset ?? (Number(entry.pay) < 0 ? entry.total : 0)), 0);
  const netTotalAfterReturns = (doc: InvoiceDoc) =>
    Math.max(0, Math.round((amount(doc.total) - returnedAmountFor(doc)) * 100) / 100);
  const remainingAfterReturns = (doc: InvoiceDoc) =>
    Math.max(0, Math.round((amount(doc.total) - paidFor(doc) - returnDueOffsetFor(doc)) * 100) / 100);
  function getPaymentStatus(doc: InvoiceDoc, _snapshot: ShopSnapshot) {
    if (doc.status === "cancelled" || String(doc.name).startsWith("ملغي:")) return "ملغاة";
    const paid = paidFor(doc);
    if (paid >= amount(doc.total) - 0.01) return "مدفوعة";
    if (paid > 0) return "مدفوعة جزئيًا";
    return "آجلة";
  }
  const availableReturnQuantityInBranch = (sourceDoc: InvoiceDoc, itemId: string, variantId: string | undefined) => {
    const matches = (line: InvoiceLine) =>
      line.itemId === itemId &&
      String(line.variantId || "") === String(variantId || "");
    const sold = sourceDoc.cart.filter(matches).reduce((sum, line) => sum + amount(line.q) * Number(line.unitFactor || 1), 0);
    const returned = snapshot.docs
      .filter((doc) => doc.refId === sourceDoc.id && doc.status !== "cancelled" && !String(doc.name).startsWith("ملغي: "))
      .reduce((sum, doc) => sum + doc.cart.filter(matches).reduce((lineTotal, line) => lineTotal + amount(line.q) * Number(line.unitFactor || 1), 0), 0);
    return Math.max(0, sold - returned);
  };
  const partyById = useMemo(() => new Map(snapshot.parties.map((party) => [party.id, party])), [snapshot.parties]);
  const searchTerm = deferredSearch.trim().toLowerCase();
  const invoiceRows = useMemo<InvoiceDoc[]>(() => invoices.filter((doc) => {
    const party = partyById.get(doc.partyId);
    const text = [doc.code, doc.id, party?.n, party?.phone, doc.date, ...Object.values(doc.customData || {})].join(" ").toLowerCase();
    const status = getPaymentStatus(doc, snapshot);
    const customValue = String(doc.customData?.[customFieldFilterId] ?? "");
    const customQuery = customFieldFilterValue.trim();
    const customDefinition = invoiceCustomFields.find((field) => field.id === customFieldFilterId);
    const customMatches = !customFieldFilterId || !customQuery || (
      customDefinition?.type === "مربع تحديد" || customDefinition?.type === "قائمة اختيار"
        ? customValue === customQuery
        : customValue.toLocaleLowerCase().includes(customQuery.toLocaleLowerCase())
    );
    return (!searchTerm || text.includes(searchTerm)) &&
      (!statusFilter || status === statusFilter) && customMatches;
  }), [invoices, partyById, searchTerm, statusFilter, snapshot, customFieldFilterId, customFieldFilterValue, invoiceCustomFields]);
  const invoiceStatusLabel = (doc: InvoiceDoc) =>
    doc.status === "cancelled" ? "ملغاة" :
    String(doc.name).startsWith("مرتجع") ? "مرتجع" :
    getPaymentStatus(doc, snapshot);
  const invoiceStatusTone = (doc: InvoiceDoc) => {
    const label = invoiceStatusLabel(doc);
    return label === "ملغاة" ? "danger" : label === "مدفوعة" ? "paid" : label === "مدفوعة جزئيًا" ? "partial" : "neutral";
  };
  const totalPages = Math.max(1, Math.ceil(invoiceRows.length / pageSize));
  const pagedInvoices = useMemo(() => invoiceRows.slice((page - 1) * pageSize, page * pageSize), [invoiceRows, page, pageSize]);
  const tell = (message: string, isError = false) => {
    setNotice(message);
    setNoticeError(isError);
    if (typeof window !== "undefined" && message) {
      window.dispatchEvent(new CustomEvent("ree:feedback", { detail: { text: message, tone: isError ? "error" : "success" } }));
    }
  };
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 12000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const commit = async (type: string, payload: Record<string, unknown>) => {
    setBusy(true);
    setNotice("");
    try {
      await onCommit(type, payload);
      tell("تم حفظ العملية في النظام.");
      return true;
    } catch (error) {
      tell(error instanceof Error ? error.message : "تعذر تنفيذ العملية.", true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const clearEditor = () => {
    autoAddedFirstLineRef.current = false;
    setPartyId("");
    setBranchId(branches[0]?.id || "");
    setInvoiceDate(localToday());
    setDueDate(localToday());
    setInvoiceCode("");
    setInvoiceCodeTouched(false);
    setSalesAccountCode(salesAccounts.find((account) => account.code === "4101")?.code || salesAccounts[0]?.code || "4101");
    setItemId(items[0]?.id || "");
    setVariantId("");
    setSelectedUnitId("base");
    setBarcodeInput("");
    setQuantity("1");
    setPrice("");
    setLineDiscount("0");
    setLineDiscountType("p");
    setLineTaxId(defaultTaxId);
    setLineDescription("");
    setLineBranchId(branches[0]?.id || "");
    setCart([]);
    setInvoiceDiscountInput("0");
    setInvoiceDiscountType("v");
    setSettlementInput("0");
    setShippingInput("0");
    setPaymentMode("full");
    setPaymentAccount(String(defaultPaymentAccount));
    setPaymentMethodId(paymentMethodsForUI[0]?.id || "cash");
    setPaymentTreasuryId("");
    setPaymentValues(["", "", ""]);
    setSellerId(defaultSellerId);
    setMarketerId("");
    setSourceId("");
    setReason("");
    setNotes("");
    setCustomValues({});
    setCostCenterAllocations([]);
    setAttachments([]);
    setEditingInvoiceId("");
    setEditingReason("");
    setDraftId("");
    setWarehouseMode("single");
    setBottomTab("discount");
  };
  const resetFilters = () => {
    setSearch("");
    setStatusFilter("");
    setCustomFieldFilterId("");
    setCustomFieldFilterValue("");
    setPage(1);
  };
  const setExistingLine = (index: number, changes: Partial<DraftLine>) => {
    setCart((old) => old.map((line, row) => row === index ? { ...line, ...changes } : line));
  };
  const openCreate = () => {
    clearEditor();
    const date = localToday();
    setInvoiceCode(getInvoiceCode(date, branches[0]?.id || ""));
    setInvoiceCodeTouched(false);
    setSalesAccountCode(salesAccounts.find((account) => account.code === "4101")?.code || salesAccounts[0]?.code || "4101");
    setEditorView("create");
    setViewDocId("");
    setViewTab("invoice");
    setEditorOpen(true);
  };
  const closeEditor = () => {
    setEditorOpen(false);
    if (initialEditorOpen) onNavigate?.("المبيعات");
  };
  const loadDraft = (draft: InvoiceDraft) => {
    clearEditor();
    setDraftId(draft.id);
    setPartyId(draft.partyId);
    setBranchId(draft.branchId);
    setLineBranchId(draft.branchId);
    setInvoiceDate(draft.date);
    setDueDate(draft.dueDate || draft.date);
    setInvoiceCode(draft.code);
    setSalesAccountCode(draft.salesAccountCode || "4101");
    setInvoiceCodeTouched(Boolean(draft.code));
    setCart(draft.cart.map((line) => ({ ...line, description: line.description || itemOf(line)?.n || "", unit: line.unit || itemOf(line)?.unit || "—", discount: amount(line.discount), discountType: line.discountType || "v", taxId: line.taxId || "", taxRate: amount(line.taxRate), taxIncluded: Boolean(line.taxIncluded), branchId: line.branchId || draft.branchId })));
    setInvoiceDiscountInput(String(amount(draft.invoiceDiscountAmount)));
    setInvoiceDiscountType(draft.invoiceDiscountType || "v");
    setWarehouseMode(draft.warehouseMode || (draft.cart.some((line) => Boolean(line.branchId && line.branchId !== draft.branchId)) ? "per-item" : "single"));
    setSettlementInput(String(amount(draft.settlementAmount)));
    setShippingInput(String(amount(draft.shippingFee)));
    setPaymentMode(draft.paymentMode || (draft.paymentParts?.length ? "partial" : draft.pay === -1 ? "credit" : "full"));
    setPaymentAccount(String(isReturn ? draft.pay : (draft.pay >= 0 ? draft.pay : defaultPaymentAccount)));
    setPaymentMethodId(draft.paymentParts?.find((part) => part.paymentMethodId)?.paymentMethodId || paymentMethodsForUI[0]?.id || "cash");
    setPaymentTreasuryId(draft.paymentParts?.find((part) => part.treasuryId)?.treasuryId || "");
    setPaymentValues(draft.paymentParts ? ["0", "1", "2"].map((key) => String(amount(draft.paymentParts?.filter((part) => part.account === Number(key)).reduce((sum, part) => sum + amount(part.amount), 0)))) as [string, string, string] : ["", "", ""]);
    setSellerId(draft.sellerId || "");
    setMarketerId(draft.marketerId || "");
    setSourceId(draft.refId || "");
    setReason(draft.reason || "");
    setNotes(draft.notes || "");
    setCustomValues(draft.customData || {});
    setCostCenterAllocations((draft.costCenterAllocations || []).map((row) => ({ costCenterId: row.costCenterId, percentage: String(row.percentage) })));
    setAttachments(draft.attachments || []);
    setEditorView("create");
    setEditorOpen(true);
  };
  useEffect(() => {
    if (initialEditorOpen || typeof window === "undefined") return;
    const pendingDraftId = window.sessionStorage.getItem("rrr:open-invoice-draft");
    if (!pendingDraftId) return;
    const pendingDraft = drafts.find((draft) => draft.id === pendingDraftId);
    if (!pendingDraft) return;
    window.sessionStorage.removeItem("rrr:open-invoice-draft");
    loadDraft(pendingDraft);
  }, [drafts, initialEditorOpen]);
  const loadInvoiceForEdit = (doc: InvoiceDoc) => {
    if (doc.status === "cancelled") return tell("لا يمكن تصحيح فاتورة ملغاة.", true);
    clearEditor();
    setEditingInvoiceId(doc.id);
    setEditingReason("");
    setPartyId(doc.partyId);
    setBranchId(doc.branchId || branches[0]?.id || "");
    setLineBranchId(doc.branchId || branches[0]?.id || "");
    setInvoiceDate(doc.date);
    setDueDate(doc.dueDate || doc.date);
    setInvoiceCode(getInvoiceCode(doc.date, doc.branchId || branches[0]?.id || ""));
    setSalesAccountCode(doc.salesAccountCode || "4101");
    setInvoiceCodeTouched(false);
    setCart(doc.cart.map((line) => {
      const item = itemOf(line);
      return { ...line, description: line.description || item?.n || "", unit: line.unit || item?.unit || "—", discount: amount(line.discount), discountType: line.discountType || "v", taxId: line.taxId || "", taxRate: amount(line.taxRate), taxIncluded: Boolean(line.taxIncluded), branchId: line.branchId || doc.branchId || "" };
    }));
    const linesDiscount = doc.cart.reduce((sum, line) => {
      const base = amount(line.q) * amount(line.p);
      const value = amount(line.discount);
      return sum + (line.discountType === "p" ? base * value / 100 : value);
    }, 0);
    setInvoiceDiscountInput(String(Math.max(0, amount(doc.invoiceDiscountAmount ?? (doc.disc - linesDiscount)))));
    setInvoiceDiscountType("v");
    setSettlementInput(String(amount(doc.settlementAmount)));
    setShippingInput(String(amount(doc.shippingFee)));
    const originalPaymentParts = Array.isArray(doc.paymentParts) ? doc.paymentParts : [];
    const originalPaid = paidFor(doc);
    const hasRecordedPartialPayment = originalPaymentParts.length > 1 || (originalPaymentParts.length === 1 && originalPaid < amount(doc.total) - 0.01);
    setPaymentMode(hasRecordedPartialPayment ? "partial" : doc.pay === -1 && originalPaymentParts.length === 0 ? "credit" : "full");
    setPaymentAccount(String(originalPaymentParts.find((part) => amount(part.amount) > 0)?.account ?? (doc.pay !== null && doc.pay !== undefined && doc.pay >= 0 ? doc.pay : defaultPaymentAccount)));
    setPaymentMethodId(originalPaymentParts.find((part) => part.paymentMethodId)?.paymentMethodId ||
      paymentMethodsForUI.find((method) => accountForMethod(method) === Number(originalPaymentParts.find((part) => amount(part.amount) > 0)?.account ?? paymentAccount))?.id ||
      paymentMethodsForUI[0]?.id || "cash");
    setPaymentTreasuryId(originalPaymentParts.find((part) => part.treasuryId)?.treasuryId || "");
    setPaymentValues(originalPaymentParts.length
      ? ["0", "1", "2"].map((key) => String(amount(originalPaymentParts.find((part) => part.account === Number(key))?.amount))) as [string, string, string]
      : ["", "", ""]);
    setSellerId(doc.sellerId || "");
    setMarketerId(doc.marketerId || "");
    setSourceId(doc.refId || "");
    setReason(doc.reason || "");
    setNotes(doc.notes || "");
    setCustomValues(doc.customData || {});
    setMarketerId(doc.marketerId || "");
    setCostCenterAllocations((doc.costCenterAllocations || []).map((row) => ({ costCenterId: row.costCenterId, percentage: String(row.percentage) })));
    setAttachments(doc.attachments || []);
    setEditorView("edit");
    setEditorOpen(true);
  };
  const chooseSource = (id: string) => {
    setSourceId(id);
    const doc = snapshot.docs.find((entry) => entry.id === id && entry.name === (name === "مرتجع مبيعات" ? "المبيعات" : "المشتريات"));
    if (!doc) {
      setCart([]);
      setCustomValues({});
      return;
    }
    setCustomValues(doc.customData || {});
    setCostCenterAllocations((doc.costCenterAllocations || []).map((row) => ({ costCenterId: row.costCenterId, percentage: String(row.percentage) })));
    setBranchId(doc.branchId || branches[0]?.id || "");
    setLineBranchId(doc.branchId || branches[0]?.id || "");
    if (!invoiceCodeTouched) setInvoiceCode(getInvoiceCode(invoiceDate, doc.branchId || branches[0]?.id || ""));
    setPartyId(doc.partyId);
    setCart(doc.cart.map((line) => ({
      ...line,
      q: availableReturnQuantityInBranch(doc, line.itemId, line.variantId),
      description: line.description || itemOf(line)?.n || "",
      unit: line.unit || itemOf(line)?.unit || "—",
      discount: 0,
      discountType: "v" as const,
      taxId: "",
      taxRate: 0,
      taxIncluded: false,
      branchId: line.branchId || doc.branchId || ""
    })).filter((line) => line.q > 0));
  };
  const scanProductBarcode = () => {
    const code = barcodeInput.trim();
    if (!code) return;
    const scale = parseScaleBarcode(code, getPrintProfile());
    if (scale) {
      const scaleItem = selectableItems.find((item) => String(item.code || "").trim() === scale.itemCode);
      if (scaleItem) {
        setItemId(scaleItem.id);
        setVariantId("");
        setSelectedUnitId("base");
        setQuantity(scale.mode === "weight" ? String(scale.value) : "1");
        setPrice(scale.mode === "price" ? String(scale.value) : "");
        setBarcodeInput("");
        tell(scale.mode === "weight"
          ? "تم قراءة باركود الميزان: " + scale.value + " كجم · " + scaleItem.n
          : "تم قراءة باركود الميزان: إجمالي " + formatMoney(scale.value) + " · " + scaleItem.n);
        return;
      }
      setBarcodeInput("");
      tell("كود الصنف الموجود داخل باركود الميزان غير مسجل: " + scale.itemCode, true);
      return;
    }
    const unitMatch = selectableItems.flatMap((item) => (item.units || []).map((unit) => ({ item, unit }))).find((entry) => entry.unit.barcode === code);
    const variantMatch = selectableItems.flatMap((item) => (item.variants || []).map((variant) => ({ item, variant }))).find((entry) => entry.variant.bar === code);
    const baseMatch = selectableItems.find((item) => item.bar === code);
    if (unitMatch) {
      setItemId(unitMatch.item.id); setVariantId(""); setSelectedUnitId(unitMatch.unit.id); setPrice("");
      setBarcodeInput(""); tell("تم اختيار " + unitMatch.item.n + " · " + unitMatch.unit.name);
    } else if (variantMatch) {
      setItemId(variantMatch.item.id); setVariantId(variantMatch.variant.id); setSelectedUnitId("base"); setPrice("");
      setBarcodeInput(""); tell("تم اختيار " + variantMatch.item.n + " · " + variantMatch.variant.color + " · " + variantMatch.variant.size);
    } else if (baseMatch) {
      setItemId(baseMatch.id); setVariantId(""); setSelectedUnitId("base"); setPrice("");
      setBarcodeInput(""); tell("تم اختيار " + baseMatch.n);
    } else tell("الباركود غير مسجل ضمن المنتجات أو وحداتها.", true);
  };
  const addLine = () => {
    if (!currentItem) return tell("اختر منتجًا مسجلًا في إدارة المنتجات.", true);
    if (currentItem.variants?.length && !currentVariant) return tell("اختر متغير المنتج (المقاس/اللون) أولًا.", true);
    const q = amount(quantity);
    const baseQuantity = q * currentUnitFactor;
    if (q <= 0 || !Number.isFinite(baseQuantity) || baseQuantity <= 0) return tell("أدخل كمية أكبر من صفر.", true);
    const selectedBranch = warehouseMode === "per-item" ? lineBranchId : branchId;
    if (!selectedBranch || !branches.some((entry) => entry.id === selectedBranch)) return tell("اختر فرعًا أو مستودعًا نشطًا.", true);
    if (isReturn) {
      if (!sourceDoc) return tell("اختر الفاتورة الأصلية قبل إضافة بند مرتجع.", true);
      const sourceLine = sourceDoc.cart.find((line) =>
        line.itemId === currentItem.id &&
        String(line.variantId || "") === String(variantId || "") &&
        String(line.branchId || sourceDoc.branchId || "") === selectedBranch
      );
      if (!sourceLine) return tell("المنتج أو الفرع غير موجود في الفاتورة الأصلية.", true);
      const remaining = availableReturnQuantityInBranch(sourceDoc, currentItem.id, variantId || undefined);
      if (baseQuantity > remaining + 0.000001) return tell("الكمية أكبر من المتبقي من هذا المنتج في الفرع الأصلي بعد التحويل للوحدة الأساسية.", true);
    } else if (name === "المبيعات") {
      const available = currentItem.variants?.length ? amount(currentVariant?.stock[selectedBranch]) : getItemStock(currentItem, selectedBranch);
      const existing = cart.filter((line) => line.itemId === currentItem.id && String(line.variantId || "") === String(variantId || "") && String(line.branchId || branchId) === selectedBranch).reduce((sum, line) => sum + amount(line.q) * Number(line.unitFactor || 1), 0);
      const inventoryPreferences = rawPreferences.inventory && typeof rawPreferences.inventory === "object" ? rawPreferences.inventory as Record<string, unknown> : {};
      if (currentItem.kind !== "service" && !inventoryPreferences.allowNegativeStock && baseQuantity + existing > available) return tell("الكمية المطلوبة أكبر من الرصيد المتاح في الفرع المحدد بعد التحويل للوحدة الأساسية.", true);
    }
    const sourceLine = isReturn ? sourceDoc?.cart.find((line) =>
      line.itemId === currentItem.id && String(line.variantId || "") === String(variantId || "") &&
      String(line.branchId || sourceDoc?.branchId || "") === selectedBranch
    ) : undefined;
    const basePrice = isReturn
      ? amount(sourceLine?.p) / Math.max(0.000001, Number(sourceLine?.unitFactor || 1)) * currentUnitFactor
      : currentUnitPrice;
    const unitCost = isReturn
      ? amount(sourceLine?.cost) / Math.max(0.000001, Number(sourceLine?.unitFactor || 1)) * currentUnitFactor
      : amount(currentVariant?.cost ?? currentItem.cost) * currentUnitFactor;
    const minimumSalePrice = amount(currentVariant?.minimumSalePrice ?? currentItem.minimumSalePrice) * currentUnitFactor;
    const enteredPrice = canEditPrice && price.trim() ? amount(price) : basePrice;
    if (enteredPrice < 0) return tell("سعر المنتج غير صحيح.", true);
    if (enableMinimumSalePrice && name === "المبيعات" && minimumSalePrice > 0 && enteredPrice + 0.0001 < minimumSalePrice) return tell("سعر البيع أقل من الحد الأدنى المحدد لهذا المنتج.", true);
    if (!allowBelowCostSale && name === "المبيعات" && enteredPrice + 0.0001 < unitCost) return tell("لا يمكن البيع بأقل من سعر التكلفة حسب إعدادات المبيعات.", true);
    const selectedTax = taxRates.find((tax) => tax.id === lineTaxId);
    const newLine: DraftLine = {
      itemId: currentItem.id,
      ...(variantId ? { variantId } : {}),
      q,
      p: enteredPrice,
      cost: unitCost,
      description: lineDescription.trim() || currentItem.n,
      unit: currentUnit?.name || currentItem.unit || "—",
      unitId: currentUnit?.id || "base",
      unitFactor: currentUnitFactor,
      unitBarcode: currentUnit?.barcode || currentItem.bar || "",
      discount: isReturn ? 0 : amount(lineDiscount),
      discountType: lineDiscountType,
      taxId: isReturn ? "" : (selectedTax?.id || ""),
      taxRate: isReturn ? 0 : amount(selectedTax?.rate),
      taxIncluded: isReturn ? false : Boolean(selectedTax?.included),
      ...(warehouseMode === "per-item" ? { branchId: selectedBranch } : {})
    };
    setCart((old) => [...old, newLine]);
    setQuantity("1");
    setPrice("");
    setLineDiscount("0");
    setLineTaxId(defaultTaxId);
    setLineDescription("");
    setNotice("");
  };

  // Start a new sale/purchase invoice with the first available product already
  // represented as its first editable line. Returns remain driven by source invoice.
  useEffect(() => {
    if (!editorOpen || editorView !== "create" || editingInvoiceId || draftId || isReturn || cart.length > 0 || autoAddedFirstLineRef.current) return;
    const firstItem = selectableItems.find((entry) =>
      !entry.variants?.length || entry.variants.some((variant) => !variant.off)
    );
    if (!firstItem) return;
    const firstVariant = firstItem.variants?.find((variant) => !variant.off);
    const selectedTax = taxRates.find((tax) => tax.id === (firstItem.taxId || defaultTaxId));
    const firstPrice = name === "المشتريات"
      ? Number(firstVariant?.cost ?? firstItem.cost ?? 0)
      : Number(firstVariant?.price ?? firstItem.price ?? 0);
    const firstCost = Number(firstVariant?.cost ?? firstItem.cost ?? 0);
    const firstLine: DraftLine = {
      itemId: firstItem.id,
      ...(firstVariant ? { variantId: firstVariant.id } : {}),
      q: 1,
      p: firstPrice,
      cost: firstCost,
      description: firstItem.n,
      unit: firstItem.unit || "—",
      unitId: "base",
      unitFactor: 1,
      unitBarcode: firstVariant?.bar || firstItem.bar || "",
      discount: 0,
      discountType: "p",
      taxId: isReturn ? "" : (selectedTax?.id || ""),
      taxRate: isReturn ? 0 : amount(selectedTax?.rate),
      taxIncluded: isReturn ? false : Boolean(selectedTax?.included)
    };
    autoAddedFirstLineRef.current = true;
    setItemId(firstItem.id);
    setVariantId(firstVariant?.id || "");
    setSelectedUnitId("base");
    setQuantity("1");
    setPrice("");
    setLineTaxId(firstLine.taxId || defaultTaxId);
    setCart([firstLine]);
  }, [editorOpen, editorView, editingInvoiceId, draftId, isReturn, cart.length, selectableItems, taxRates, defaultTaxId, name]);

  const createProductFromInvoice = async () => {
    const productName = newProductName.trim();
    const productCode = newProductCode.trim();
    const barcode = newProductBarcode.trim();
    const cost = amount(newProductCost);
    const price = amount(newProductPrice);
    if (!productName || !productCode || !/^\d+$/.test(barcode)) return tell("أدخل اسم المنتج والكود وباركودًا رقميًا.", true);
    if (cost < 0 || price < 0) return tell("سعر الشراء والبيع لا يمكن أن يكونا سالبين.", true);
    const id = makeId();
    const item: ShopItem = { id, code: productCode, n: productName, bar: barcode, cat: "", unit: "قطعة", cost, price, min: 0, minimumSalePrice: 0, kind: "stock", components: [], stock: Object.fromEntries(snapshot.branches.map((branch) => [branch.id, 0])), variants: [] };
    try {
      await onCommit("item.save", { item });
      setItemId(id);
      setVariantId("");
      setPrice("");
      setNewProductOpen(false);
      setNewProductName(""); setNewProductCode(""); setNewProductBarcode(""); setNewProductCost("0"); setNewProductPrice("0");
      tell("تم إنشاء المنتج. اختره من قائمة المنتجات بعد تحديثها لإضافته إلى الفاتورة.");
    } catch (error) {
      tell(error instanceof Error ? error.message : "تعذر إنشاء المنتج.", true);
    }
  };
  const addAttachments = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const currentTotal = attachments.reduce((sum, file) => sum + file.size, 0);
    if (files.some((file) => file.size > 2 * 1024 * 1024) || currentTotal + files.reduce((sum, file) => sum + file.size, 0) > 5 * 1024 * 1024) {
      tell("الحد الأقصى للمرفق الواحد 2 ميجابايت ومجموع المرفقات 5 ميجابايت.", true);
      event.target.value = "";
      return;
    }
    try {
      const loaded = await Promise.all(files.map((file) => new Promise<Attachment>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: String(reader.result || "") });
        reader.onerror = () => reject(new Error("تعذر قراءة أحد المرفقات."));
        reader.readAsDataURL(file);
      })));
      setAttachments((old) => [...old, ...loaded]);
      setNotice("");
    } catch (error) {
      tell(error instanceof Error ? error.message : "تعذر تحميل المرفق.", true);
    } finally {
      event.target.value = "";
    }
  };
  const saveDraft = async () => {
    if (!branchId) return tell("اختر فرعًا نشطًا لحفظ المسودة.", true);
    if (isReturn && !sourceId) return tell("اختر الفاتورة الأصلية أولًا لحفظ مسودة المرتجع.", true);
    const id = draftId || makeId();
    const draft: InvoiceDraft = {
      id,
      name,
      code: invoiceCode || getInvoiceCode(invoiceDate, branchId),
      salesAccountCode: canEditSalesAccount ? salesAccountCode : undefined,
      accountingDiscountEnabled: enableAccountingDiscount,
      partyId,
      branchId,
      cart,
      disc: discountValue,
      invoiceDiscountAmount: isReturn ? 0 : invoiceDiscountValue,
      invoiceDiscountType,
      warehouseMode,
      settlementAmount: settlementValue,
      shippingFee: shippingValue,
      pay: paymentMode === "credit" || paymentMode === "partial" ? -1 : Number(paymentAccount),
      paymentMode: !isReturn ? paymentMode : undefined,
      paymentParts: !isReturn && paymentMode === "partial"
        ? paymentAmounts.map((value, account) => {
            const method = paymentMethodsForUI.find((entry) => accountForMethod(entry) === account);
            return {
              account: account as 0 | 1 | 2, amount: value,
              ...(method ? {
                paymentMethodId: method.id,
                methodName: method.name,
                ...(method.treasuryId ? {
                  treasuryId: method.treasuryId,
                  treasuryName: snapshot.treasuries.find((entry) => entry.id === method.treasuryId)?.name
                } : {})
              } : {})
            };
          }).filter((part) => part.amount > 0)
        : !isReturn && paymentMode === "full"
          ? [{
              account: Number(paymentAccount) as 0 | 1 | 2,
              amount: Math.max(0, finalInvoiceTotal - editingVoucherPaid),
              ...(selectedInvoicePaymentMethod ? {
                paymentMethodId: selectedInvoicePaymentMethod.id,
                methodName: selectedInvoicePaymentMethod.name,
                ...((selectedInvoicePaymentMethod.treasuryId || paymentTreasuryId) ? {
                  treasuryId: selectedInvoicePaymentMethod.treasuryId || paymentTreasuryId,
                  treasuryName: snapshot.treasuries.find((entry) => entry.id === (selectedInvoicePaymentMethod.treasuryId || paymentTreasuryId))?.name
                } : {})
              } : {})
            }]
          : undefined,
      date: invoiceDate,
      dueDate,
      notes,
      customData: customValues,
      costCenterAllocations: selectedCostCenterAllocations,
      attachments,
      refId: sourceId || null,
      sellerId: sellerId || null,
      marketerId: marketerId || undefined,
      reason,
      updatedAt: new Date().toISOString()
    };
    if (await commit("invoice.draft.save", { draft })) {
      setDraftId(id);
      setEditorOpen(false);
      setListMode("drafts");
      if (initialEditorOpen) onNavigate?.("المبيعات");
    }
  };
  const issueInvoice = async (event: FormEvent) => {
    event.preventDefault();
    if (!partyId) return tell("اختر " + counterpartyLabel + ".", true);
    if (!branchId || !branches.some((entry) => entry.id === branchId)) return tell("اختر فرعًا نشطًا.", true);
    if (!cart.length) return tell("أضف منتجًا واحدًا على الأقل.", true);
    if (name === "المبيعات" && requireSellerOnSales && !sellerId) return tell("اختر البائع المسؤول عن الفاتورة حسب إعدادات المبيعات.", true);
    if (selectedCostCenterAllocations.length && (!selectedCostCenterAllocations.every((row) => Number.isFinite(row.percentage) && row.percentage > 0 && row.percentage <= 100) || Math.abs(costCenterPercentageTotal - 100) > 0.01)) return tell("يجب أن يساوي إجمالي نسب تحميل مراكز التكلفة 100%.", true);
    if (enableMinimumSalePrice && name === "المبيعات" && cart.some((line) => { const item = itemOf(line); const variant = item?.variants?.find((entry) => entry.id === line.variantId); const minimum = amount(variant?.minimumSalePrice ?? item?.minimumSalePrice); return minimum > 0 && amount(line.p) + 0.0001 < minimum; })) return tell("تحتوي الفاتورة على منتج أقل من الحد الأدنى لسعر البيع المحدد له.", true);
    if (!allowBelowCostSale && name === "المبيعات" && cart.some((line) => amount(line.p) + 0.0001 < amount(line.cost))) return tell("تحتوي الفاتورة على منتج بسعر أقل من التكلفة، ولا يسمح إعداد المبيعات بإصدارها.", true);
    if (isReturn && !sourceId) return tell("اختر الفاتورة الأصلية للمرتجع.", true);
    const discountLimit = Math.max(0, Math.min(100, amount(rawPreferences.cashierDiscountLimitPercent ?? 10)));
    const role = String(userRole || "").trim().toLowerCase();
    const canApproveDiscount = ["admin", "owner", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(role);
    const requiresDiscountApproval = isSale && !isReturn && gross > 0 && discountValue / gross * 100 > discountLimit;
    if (requiresDiscountApproval && !canApproveDiscount) return tell("الخصم تجاوز الحد المسموح (" + discountLimit + "%). يلزم اعتماد مدير مخوّل.", true);
    if (requiresDiscountApproval && !window.confirm("الخصم تجاوز الحد المسموح (" + discountLimit + "%). هل تعتمد إصدار الفاتورة كمدير؟")) return;
    if (!isReturn && discountValue > gross + 0.01) return tell("إجمالي الخصم أكبر من قيمة البنود.", true);
    if (!isReturn && paymentMode === "partial" && (paymentTotal <= 0 || paymentTotal > total - editingVoucherPaid + 0.01)) return tell("إجمالي الدفعات الجديدة يجب أن يكون أكبر من صفر ولا يتجاوز المتبقي بعد الدفعات السابقة.", true);
    if (!isReturn && paymentMode === "full" && total <= 0) return tell("إجمالي الفاتورة غير صحيح.", true);
    if (total <= 0) return tell("صافي الفاتورة يجب أن يكون أكبر من صفر.", true);
    if (isReturn && sourceDoc) {
      const sourceTotals = sourceDoc.cart.reduce((sum, line) => sum + amount(line.q) * amount(line.p), 0);
      if (sourceTotals <= 0) return tell("تعذر حساب قيمة الفاتورة الأصلية.", true);
    }
    const paidParts: PaymentPart[] | undefined = !isReturn
      ? paymentMode === "credit" ? undefined
        : paymentMode === "partial"
          ? paymentAmounts.map((value, account) => {
              const method = paymentMethodsForUI.find((entry) => accountForMethod(entry) === account);
              return {
                account: account as 0 | 1 | 2, amount: value,
                ...(method ? { paymentMethodId: method.id, methodName: method.name, ...(method.treasuryId ? { treasuryId: method.treasuryId, treasuryName: snapshot.treasuries.find((entry) => entry.id === method.treasuryId)?.name } : {}) } : {})
              };
            }).filter((part) => part.amount > 0)
          : [{
              account: Number(paymentAccount) as 0 | 1 | 2,
              amount: Math.max(0, total - editingVoucherPaid),
              ...(selectedInvoicePaymentMethod ? {
                paymentMethodId: selectedInvoicePaymentMethod.id,
                methodName: selectedInvoicePaymentMethod.name,
                ...((selectedInvoicePaymentMethod.treasuryId || paymentTreasuryId) ? {
                  treasuryId: selectedInvoicePaymentMethod.treasuryId || paymentTreasuryId,
                  treasuryName: snapshot.treasuries.find((entry) => entry.id === (selectedInvoicePaymentMethod.treasuryId || paymentTreasuryId))?.name
                } : {})
              } : {})
            }]
      : undefined;
    const paid = !isReturn
      ? paymentMode === "full" ? Math.max(0, total - editingVoucherPaid) : paymentMode === "partial" ? (paidParts || []).reduce((sum, part) => sum + part.amount, 0) : 0
      : 0;
    const payValue = !isReturn
      ? paymentMode === "credit" || (paymentMode === "partial" && paid + editingVoucherPaid < total - 0.01) ? -1
        : paymentMode === "full" ? Number(paymentAccount)
        : (paidParts?.find((part) => part.amount > 0)?.account ?? -1)
      : editingInvoiceId && editingVoucherPaid > 0 ? -1 : Number(paymentAccount);
    const invoice: InvoiceDoc = {
      id: makeId(),
      code: invoiceCode.trim() || getInvoiceCode(invoiceDate, branchId),
      salesAccountCode: isReturn && isSale ? sourceDoc?.salesAccountCode : canEditSalesAccount ? salesAccountCode : undefined,
      accountingDiscountEnabled: enableAccountingDiscount,
      costCenterAllocations: selectedCostCenterAllocations,
      name,
      partyId,
      branchId,
      cart: cart.map((line) => ({ ...line, branchId: line.branchId || branchId })),
      disc: Math.round(discountValue * 100) / 100,
      invoiceDiscountAmount: Math.round((isReturn ? 0 : invoiceDiscountValue) * 100) / 100,
      taxAmount: Math.round(taxValue * 100) / 100,
      taxIncludedAmount: Math.round(includedTaxValue * 100) / 100,
      settlementAmount: settlementValue,
      shippingFee: shippingValue,
      total,
      refId: isReturn ? sourceId : null,
      sellerId: isSale ? sellerId || null : null,
      marketerId: isReturn ? (sourceDoc?.marketerId || null) : (isSale ? marketerId || null : null),
      marketerName: isReturn ? (sourceDoc?.marketerName || null) : (affiliateMarketers.find((entry) => entry.id === marketerId)?.name || null),
      pay: payValue,
      ...(paidParts ? { paymentParts: paidParts } : {}),
      paidAmount: isSale && !isReturn ? paid : (payValue >= 0 ? total : 0),
      date: invoiceDate,
      dueDate,
      hour: new Date().getHours(),
      createdAt: new Date().toISOString(),
      createdBy: username,
      notes,
      customData: customValues,
      attachments,
      reason: reason.trim(),
      ...(requiresDiscountApproval ? { discountApprovedBy: username || userRole || "مدير" } : {}),
      ...(draftId ? { draftId } : {})
    };
    const saved = editingInvoiceId
      ? await commit("invoice.replace", { invoiceId: editingInvoiceId, replacement: invoice, reason: editingReason.trim(), cancelledBy: username })
      : await commit("invoice.create", { invoice, autoCode: !invoiceCodeTouched });
    if (saved) {
      setViewDocId(invoice.id);
      setViewTab("invoice");
      setEditorOpen(false);
      clearEditor();
      setListMode("invoices");
      tell(editingInvoiceId ? "تم عكس الفاتورة السابقة وإصدار فاتورة تصحيح مرتبطة بها." : "تم إصدار الفاتورة وتسجيل أثرها المحاسبي والمخزني.");
    }
  };
  const openView = (doc: InvoiceDoc) => {
    setViewDocId(doc.id);
    setViewTab("invoice");
    setEditorOpen(false);
  };
  const sendInvoiceToShipping = async (doc: InvoiceDoc) => {
    const existing = (snapshot.businessSystems?.shipping?.["module-02"] || []).find((row) => String(row.sourceInvoiceId || "") === doc.id);
    if (existing) return tell("الفاتورة مرتبطة بالفعل بالشحنة " + String(existing.trackingNo || existing.id) + ".", true);
    const party = partyOf(doc);
    const partyData = (party || {}) as unknown as Record<string, unknown>;
    const shipment = {
      id: "shipment-" + doc.id,
      sourceInvoiceId: doc.id,
      trackingNo: "SH-" + String(doc.code || doc.id.slice(0, 8)),
      createdAt: localToday(),
      merchant: String(snapshot.businessStoreName || snapshot.businessDomainName || "تاجر غير محدد"),
      senderName: String(snapshot.businessStoreName || ""),
      senderPhone: "",
      senderAddress: "",
      recipient: String(partyData.n || partyData.name || ""),
      recipientPhone: String(partyData.phone || partyData.tel || ""),
      recipientAddress: String(partyData.address || partyData.a || ""),
      region: "",
      contents: doc.cart.map((line) => itemOf(line)?.n || line.description || "صنف").join("، "),
      weight: 0,
      collectionAmount: Math.max(0, Number(doc.total || 0) - paidFor(doc)),
      shippingFee: 0,
      returnFee: 0,
      courier: "",
      status: "جديدة",
      notes: "تم إنشاء الشحنة من فاتورة " + String(doc.code || doc.id)
    };
    const saved = await commit("business.record.save", { systemKey: "shipping", moduleKey: "module-02", record: shipment });
    if (saved) tell("تم إرسال الفاتورة إلى الشحن وإنشاء الشحنة " + shipment.trackingNo + ". حدّد المنطقة لحساب سعر الشحن.");
  };
  const openTemplate = (doc: InvoiceDoc) => {
    setSelectedDocForTemplate(doc.id);
    setSelectedTemplateId(String(rawPrinter.templateId || rawPos.templateId || templates[0]?.id || "builtin-tax"));
    setTemplateModalOpen(true);
  };
  const printCurrent = (doc: InvoiceDoc) => {
    setPrintDocId(doc.id);
    setPrintAction("print");
  };
  useEffect(() => {
    if (!printDocId || !printAction) return;
    const frame = window.requestAnimationFrame(() => {
      void (async () => {
        try {
          if (printAction === "pdf") await saveDocumentPdf();
          else await printDocument("a4", { documentId: printDocId });
        } catch (error) {
          window.dispatchEvent(new CustomEvent("ree:feedback", {
            detail: { text: getUserFacingError(error, "تعذرت طباعة الفاتورة أو حفظها PDF."), tone: "error" }
          }));
        } finally {
          setPrintDocId("");
          setPrintAction(null);
        }
      })();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printDocId, printAction]);
  const savePdf = (doc: InvoiceDoc) => {
    setPrintDocId(doc.id);
    setPrintAction("pdf");
  };
  const shareInvoice = (doc: InvoiceDoc) => {
    if (!navigator.onLine) return tell("مشاركة رابط PDF تحتاج اتصالًا بالإنترنت.");
    if (!accessToken) return tell("يجب تسجيل الدخول بحساب مرتبط بالمنشأة لإنشاء رابط PDF.", true);
    if (sharePdfDocId) return;
    setSharePdfDocId(doc.id);
  };
  useEffect(() => {
    if (!sharePdfDocId || !sharePdfDoc || !accessToken) return;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      void (async () => {
        try {
          const capture = Array.from(document.querySelectorAll<HTMLElement>(".rrr-invoice-pdf-capture"))
            .find((node) => node.dataset.invoiceId === sharePdfDoc.id && node.dataset.invoiceName === sharePdfDoc.name);
          const element = capture?.querySelector(".rrr-invoice-print-document") as HTMLElement | null;
          if (!element) throw new Error("تعذر العثور على قالب نفس الفاتورة المحددة لإنشاء PDF.");
          const pdf = await createInvoicePdf(element);
          if (pdf.size > 3 * 1024 * 1024) throw new Error("حجم ملف PDF أكبر من 3 ميجابايت. قلل عدد البنود أو المرفقات ثم حاول مرة أخرى.");
          const bytes = new Uint8Array(await pdf.arrayBuffer());
          let binary = "";
          const chunkSize = 0x8000;
          for (let offset = 0; offset < bytes.length; offset += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
          }
          const pdfBase64 = btoa(binary);
          const apiPath = "/api/invoice/share";
          const apiUrl = window.location.protocol === "http:" || window.location.protocol === "https:"
            ? apiPath
            : LICENSE_SERVER_BASE_URL + apiPath;
          const response = await fetch(apiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
            body: JSON.stringify({ invoiceId: sharePdfDoc.id, pdfBase64, invoice: { id: sharePdfDoc.id, name: sharePdfDoc.name, code: sharePdfDoc.code, date: sharePdfDoc.date, total: sharePdfDoc.total, disc: sharePdfDoc.disc, partyId: sharePdfDoc.partyId, branchId: sharePdfDoc.branchId, deletedAt: sharePdfDoc.deletedAt || null, cart: sharePdfDoc.cart.map((line) => ({ itemId: line.itemId, description: line.description, q: line.q, p: line.p })) } })
          });
          const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
          if (!response.ok || !result.url) throw new Error(result.error || "تعذر إنشاء رابط PDF للفاتورة.");
          if (cancelled) return;

          try {
            if (navigator.share) {
              await navigator.share({ title: "فاتورة " + (sharePdfDoc.code || sharePdfDoc.id), url: result.url });
              tell("تمت مشاركة رابط ملف PDF للفاتورة.");
            } else if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(result.url);
              tell("تم نسخ رابط ملف PDF للفاتورة.");
            } else {
              window.prompt("انسخ رابط ملف PDF للفاتورة:", result.url);
              tell("تم إنشاء رابط PDF للفاتورة.");
            }
          } catch (error) {
            if (error instanceof Error && error.name === "AbortError") return;
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(result.url);
              tell("تم نسخ رابط ملف PDF للفاتورة.");
            } else {
              throw error;
            }
          }
        } catch (error) {
          if (!cancelled) tell(error instanceof Error ? error.message : "تعذرت مشاركة ملف PDF.", true);
        } finally {
          if (!cancelled) setSharePdfDocId("");
        }
      })();
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
    // tell is a per-render helper; the share request is keyed by the selected invoice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharePdfDocId, sharePdfDoc, accessToken]);
    const recordReceipt = async () => {
    if (!receiptDoc) return;
    const isCustomerInvoice = receiptDoc.name === "المبيعات";
    const isSupplierInvoice = receiptDoc.name === "المشتريات";
    if ((!isCustomerInvoice && !isSupplierInvoice) || receiptDoc.pay !== -1) return tell("تسجيل الدفعات متاح لفواتير البيع والشراء الآجلة فقط.", true);
    const paymentLines = receiptPaymentLines.map((draft) => {
      const method = paymentMethodsForUI.find((entry) => entry.id === draft.methodId);
      const treasuryId = method?.treasuryId || draft.treasuryId || "";
      const treasury = treasuryId ? snapshot.treasuries.find((entry) => entry.id === treasuryId && entry.active) : undefined;
      const resolvedMethod = method ? { ...method, treasuryId } : undefined;
      return {
        account: accountForMethod(resolvedMethod) as 0 | 1 | 2,
        amount: Math.round(amount(draft.amount) * 100) / 100,
        ...(method ? { paymentMethodId: method.id, methodName: method.name } : {}),
        ...(treasury ? { treasuryId: treasury.id, treasuryName: treasury.name } : {})
      };
    }).filter((line) => line.amount > 0);
    const parts = [0, 0, 0];
    paymentLines.forEach((line) => { parts[line.account] = Math.round((parts[line.account] + line.amount) * 100) / 100; });
    const paidNow = paymentLines.reduce((sum, line) => sum + line.amount, 0);
    const due = Math.max(0, amount(receiptDoc.total) - paidFor(receiptDoc));
    if (!paymentLines.length || paidNow <= 0 || paidNow > due + 0.01) return tell("إجمالي الدفعات يجب أن يكون أكبر من صفر ولا يتجاوز المبلغ المتبقي.", true);
    for (const line of paymentLines) {
      const method = paymentMethodsForUI.find((entry) => entry.id === line.paymentMethodId);
      if (method?.treasuryId && line.treasuryId !== method.treasuryId) return tell("الحساب لا يطابق الحساب الثابت لطريقة " + method.name + ".", true);
      const availableTreasuries = method ? treasuryOptionsForMethod(method, receiptDoc.branchId, isCustomerInvoice) : [];
      if (method && !method.treasuryId && availableTreasuries.length && !line.treasuryId) return tell("اختر الحساب البنكي أو الخزينة لطريقة " + method.name + ".", true);
      if (line.treasuryId) {
        const treasury = snapshot.treasuries.find((entry) => entry.id === line.treasuryId && entry.active);
        const eligible = treasury && treasury.branchId === receiptDoc.branchId &&
          (isCustomerInvoice ? treasury.receive : treasury.issue) &&
          (line.account === 1 ? treasury.type === "bank" : line.account === 2 ? treasury.type === "wallet" : line.account === 0 && treasury.type === "cash");
        if (!eligible) return tell("الحساب المختار لا يتبع الفرع أو لا يسمح بعملية " + (isCustomerInvoice ? "الاستلام." : "الصرف."), true);
      }
    }
    const voucherType = isCustomerInvoice ? "قبض من عميل" : "صرف لمورد";
    const success = await commit("voucher.create", {
      voucher: {
        id: makeId(),
        type: voucherType,
        partyId: receiptDoc.partyId,
        branchId: receiptDoc.branchId,
        parts,
        paymentLines,
        ...(paymentLines.length === 1 ? { paymentMethodId: paymentLines[0].paymentMethodId, methodName: paymentLines[0].methodName, treasuryId: paymentLines[0].treasuryId, treasuryName: paymentLines[0].treasuryName } : {}),
        note: receiptNote.trim() || (isCustomerInvoice ? "تحصيل على الفاتورة " : "دفعة للمورد على الفاتورة ") + (receiptDoc.code || receiptDoc.id),
        date: localToday(),
        allocations: [{ invoiceId: receiptDoc.id, amount: paidNow }]
      }
    });
    if (success) {
      setReceiptDocId("");
      setReceiptPaymentLines([{ id: makeId(), methodId: paymentMethodsForUI[0]?.id || "cash", treasuryId: "", amount: "" }]);
      setReceiptNote("");
    }
  };
  const deleteInvoice = async (doc: InvoiceDoc) => {
    if (doc.status === "cancelled") return tell("الفاتورة ملغاة بالفعل.", true);
    if (!window.confirm("حذف الفاتورة " + (doc.code || doc.id) + "؟ سيتم عكس أثرها المحاسبي والمخزني وإخفاؤها من الفواتير الصادرة مع الاحتفاظ بسجل التدقيق.")) return;
    await commit("invoice.delete", { invoiceId: doc.id, deletedBy: username });
  };
  const duplicateInvoice = async (doc: InvoiceDoc) => {
    clearEditor();
    setPartyId(doc.partyId);
    setBranchId(doc.branchId || branches[0]?.id || "");
    setLineBranchId(doc.branchId || branches[0]?.id || "");
    setInvoiceDate(localToday());
    setDueDate(localToday());
    setInvoiceCode(getInvoiceCode(localToday(), doc.branchId || branches[0]?.id || ""));
    setCart(doc.cart.map((line) => {
      const item = itemOf(line);
      return { ...line, description: line.description || item?.n || "", unit: line.unit || item?.unit || "—", branchId: line.branchId || doc.branchId || "" };
    }));
    setEditorView("create");
    setEditorOpen(true);
  };
  const deleteDraft = async (draft: InvoiceDraft) => {
    if (!window.confirm("هل تريد حذف المسودة " + (draft.code || draft.id) + "؟")) return;
    await commit("invoice.draft.delete", { draftId: draft.id, name: draft.name, branchId: draft.branchId });
  };
  const createReturnFrom = async (doc: InvoiceDoc) => {
    if (doc.status === "cancelled" || doc.name !== name) return tell("لا يمكن إنشاء مرتجع من فاتورة غير سارية.", true);
    const remainingLines = doc.cart.map((line) => ({
      ...line,
      q: availableReturnQuantityInBranch(doc, line.itemId, line.variantId),
      description: line.description || itemOf(line)?.n || "",
      unit: line.unit || itemOf(line)?.unit || "—",
      branchId: line.branchId || doc.branchId || branches[0]?.id || ""
    })).filter((line) => line.q > 0);
    if (!remainingLines.length) return tell("تم إرجاع كل الكميات المسجلة في هذه الفاتورة بالفعل.", true);
    const returnName = name === "المبيعات" ? "مرتجع مبيعات" : "مرتجع مشتريات";
    const sourceBranchId = doc.branchId || branches[0]?.id || "";
    const draft: InvoiceDraft = {
      id: makeId(),
      name: returnName,
      code: getReturnCode(localToday(), sourceBranchId),
      partyId: doc.partyId,
      branchId: sourceBranchId,
      cart: remainingLines,
      disc: 0,
      pay: doc.pay ?? -1,
      date: localToday(),
      dueDate: localToday(),
      attachments: [],
      refId: doc.id,
      costCenterAllocations: doc.costCenterAllocations || [],
      reason: "",
      warehouseMode: remainingLines.some((line) => line.branchId && line.branchId !== sourceBranchId) ? "per-item" : "single",
      updatedAt: new Date().toISOString()
    };
    if (await commit("invoice.draft.save", { draft })) {
      window.sessionStorage.setItem("rrr:open-invoice-draft", draft.id);
      tell("تم إنشاء مسودة المرتجع وفتحها للتعديل في قسم المرتجعات.");
      onNavigate?.(returnName);
    }
  };
  const toggleInvoiceSelection = (id: string) => {
    setSelectedInvoiceIds((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  };
  const allFilteredInvoicesSelected = invoiceRows.length > 0 && invoiceRows.every((doc) => selectedInvoiceIds.includes(doc.id));
  const toggleSelectAllInvoices = () => {
    const visibleIds = invoiceRows.map((doc) => doc.id);
    setSelectedInvoiceIds((current) => allFilteredInvoicesSelected
      ? current.filter((id) => !visibleIds.includes(id))
      : [...new Set([...current, ...visibleIds])]);
  };
  const deleteSelectedInvoices = async () => {
    const selectedDocs = invoices.filter((doc) => selectedInvoiceIds.includes(doc.id) && doc.status !== "cancelled");
    if (!selectedDocs.length) return tell("حدد فاتورة واحدة صالحة للمسح على الأقل.", true);
    if (!window.confirm("مسح " + selectedDocs.length + " فاتورة محددة فقط؟ سيتم عكس أثرها المحاسبي والمخزني والاحتفاظ بسجل التدقيق.")) return;
    const remainingIds = [...selectedInvoiceIds];
    for (const doc of selectedDocs) {
      const success = await commit("invoice.delete", { invoiceId: doc.id, deletedBy: username });
      if (!success) break;
      const index = remainingIds.indexOf(doc.id);
      if (index >= 0) remainingIds.splice(index, 1);
      setSelectedInvoiceIds([...remainingIds]);
    }
  };
  const openCancelInvoice = (doc: InvoiceDoc) => {
    if (doc.status === "cancelled") return;
    const hasReceipt = snapshot.vouchers.some((voucher) => (voucher.allocations || []).some((row) => row.invoiceId === doc.id));
    if (hasReceipt) return tell("لا يمكن إلغاء الفاتورة بعد ربط سند قبض بها. راجع سند التحصيل أولًا.", true);
    setCancelReason("");
    setCancelDocId(doc.id);
  };
  const confirmCancelInvoice = async () => {
    const doc = snapshot.docs.find((entry) => entry.id === cancelDocId);
    const reasonValue = cancelReason.trim();
    if (!doc) return tell("الفاتورة المطلوب إلغاؤها لم تعد موجودة.", true);
    if (!reasonValue) return tell("اكتب سبب إلغاء الفاتورة أولًا.", true);
    const saved = await commit("invoice.cancel", { invoiceId: doc.id, reason: reasonValue, cancelledBy: username });
    if (saved) {
      setCancelDocId("");
      setCancelReason("");
    }
  };
  const totalsForDocument = (doc: InvoiceDoc) => {
    const lineDiscounts = doc.cart.reduce((sum, line) => {
      const lineGross = amount(line.q) * amount(line.p);
      return sum + (line.discountType === "p" ? lineGross * amount(line.discount) / 100 : amount(line.discount));
    }, 0);
    return { gross: doc.cart.reduce((sum, line) => sum + amount(line.q) * amount(line.p), 0), itemDiscounts: lineDiscounts, discount: amount(doc.disc), tax: amount(doc.taxAmount), includedTax: amount(doc.taxIncludedAmount), shipping: amount(doc.shippingFee), settlement: amount(doc.settlementAmount) };
  };
  const printableRows = (doc: InvoiceDoc) => doc.cart.map((line, index) => {
    const item = itemOf(line);
    const displayName = item?.n || "—";
    return <tr key={doc.id + "-print-" + index}>
      <td>{index + 1}</td>
      <td>{displayName}</td>
      <td>{amount(line.q)} {line.unit || item?.unit || ""}</td>
      <td>{formatInvoiceMoney(line.p)}</td>
      <td>{formatInvoiceMoney(amount(line.q) * amount(line.p))}</td>
    </tr>;
  });
  const renderPrintDocument = (doc: InvoiceDoc, forceVisible = false) => {
    const branchTemplates = availableTemplates.filter((template) => template.branchId === doc.branchId);
    const selectedTemplate = branchTemplates.find((template) => template.id === selectedTemplateId) ||
      branchTemplates[0] ||
      availableTemplates.find((template) => !template.branchId && template.id === selectedTemplateId) ||
      availableTemplates.find((template) => !template.branchId) ||
      availableTemplates[0];
    const isThermal = String(selectedTemplate?.paperSize || rawPrinter.paperSize || "").includes("80") ||
      String(selectedTemplate?.base || "").includes("حراري");
    const party = partyOf(doc);
    const branch = branchOf(doc.branchId);
    const totals = totalsForDocument(doc);
    const paid = paidFor(doc);
    const journal = journalFor(doc);
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(selectedTemplate?.accentColor || "")) ? String(selectedTemplate?.accentColor) : "#3b3396";
    const companyName = String(generalSettings.companyName || "").trim();
    const companyLogo = String(generalSettings.logoDataUrl || "").trim();
    const commercialRegistration = String(generalSettings.businessRegistrationNumber || "").trim();
    const companyTaxNumber = String(generalSettings.taxNumber || "").trim();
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
        .map((field) => <div key={field.id} style={{display:"grid",gridTemplateColumns:"minmax(100px,auto) minmax(0,1fr)",gap:8,padding:"3px 0"}}><b>{field.name}</b><span style={{whiteSpace:"pre-wrap"}}>{doc.customData?.[field.id]}</span></div>);
    return <article className={"rrr-invoice-print-document" + (isThermal ? " thermal" : paperSizeClass) + orientationClass} key={doc.id} style={{borderTop:"4px solid "+accentColor, ...(forceVisible ? {display:"block"} : {})}}>
      <header className="rrr-invoice-paper-head">
        {showCompany && companyLogo && <div className="rrr-invoice-paper-logo-slot" aria-label="شعار الشركة" style={{width:isThermal?72:88,height:isThermal?72:88,minWidth:isThermal?72:88,display:"grid",placeItems:"center",boxSizing:"border-box"}}>
          <img src={companyLogo} alt="شعار الشركة أو المؤسسة" style={{display:"block",width:"auto",maxWidth:isThermal?68:84,height:"auto",maxHeight:isThermal?68:84,objectFit:"contain"}} />
        </div>}
        {showCompany && (companyLogo || companyName || commercialRegistration || (showTaxNumbers && companyTaxNumber)) && <div className="rrr-invoice-paper-company">
          {companyName && <h1>{companyName}</h1>}
          {showTaxNumbers && commercialRegistration && <p>السجل التجاري: {commercialRegistration}</p>}
          {showTaxNumbers && companyTaxNumber && <p>الرقم الضريبي: {companyTaxNumber}</p>}
          {branch?.address && <p>{branch.address}</p>}
          {(branch?.phone || branch?.email) && <p>{[branch?.phone, branch?.email].filter(Boolean).join(" · ")}</p>}
        </div>}
        {showBusinessIdentityOnInvoices && (businessStoreName || businessSpecialization) && <div className="rrr-invoice-paper-business-identity" style={{display:"grid",gap:3,alignContent:"center",textAlign:"center",padding:"5px 12px",borderInline:"1px solid #e5e7eb",minWidth:120}}>
          {businessStoreName && <strong style={{fontSize:15}}>{businessStoreName}</strong>}
          {businessSpecialization && <span style={{fontSize:12,color:"#667085"}}>{businessSpecialization}</span>}
        </div>}
        <div className="rrr-invoice-paper-title"><b>رقم الفاتورة: {doc.code || doc.id}</b><span>التاريخ: {dateLabel(doc.date)}</span></div>
      </header>
      <div className="rrr-invoice-paper-meta">
        <div><b>{counterpartyLabel}</b><span>{party?.n || "—"}</span><span>{party?.phone || ""}</span><span>{party?.address1 || ""}</span>{showTaxNumbers && party?.taxNumber && <span>الرقم الضريبي: {party.taxNumber}</span>}</div>
        <div><b>بيانات المستند</b><span>تاريخ الاستحقاق: {dateLabel(doc.dueDate)}</span><span>الفرع: {branch?.n || "—"}</span><span>المستخدم: {doc.createdBy || "غير مسجل"}</span></div>
      </div>
      {printedFields("beforeLines").length > 0 && <div className="rrr-invoice-paper-notes">{printedFields("beforeLines")}</div>}
      <table className="rrr-invoice-paper-table"><thead><tr><th>#</th><th>المنتج / البيان</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>{printableRows(doc)}</tbody></table>
      {printedFields("afterLines").length > 0 && <div className="rrr-invoice-paper-notes">{printedFields("afterLines")}</div>}
      <div className="rrr-invoice-paper-totals">
        <div><span>الإجمالي قبل الخصم</span><b>{formatInvoiceMoney(totals.gross)}</b></div>
        {showDiscount&&<div><span>الخصم</span><b>{formatInvoiceMoney(totals.discount)}</b></div>}
        {totals.tax > 0 && <div><span>الضريبة</span><b>{formatInvoiceMoney(totals.tax)}</b></div>}
        {totals.shipping > 0 && <div><span>الشحن</span><b>{formatInvoiceMoney(totals.shipping)}</b></div>}
        {totals.settlement > 0 && <div><span>التسوية</span><b>{formatInvoiceMoney(totals.settlement)}</b></div>}
        <div className="grand"><span>الإجمالي النهائي</span><strong>{formatInvoiceMoney(doc.total)}</strong></div>
        <div><span>المدفوع</span><b>{formatInvoiceMoney(paid)}</b></div>
        <div><span>المتبقي</span><b>{formatInvoiceMoney(Math.max(0, amount(doc.total) - paid))}</b></div>
      </div>
      {printedFields("end").length > 0 && <div className="rrr-invoice-paper-notes">{printedFields("end")}</div>}
      {templateContent.trim() && <div className="rrr-invoice-paper-notes" style={{whiteSpace:"pre-wrap"}}>{templateContent}</div>}
      {showNotes&&doc.notes && <div className="rrr-invoice-paper-notes"><b>ملاحظات</b><p>{doc.notes}</p></div>}
      <footer className="rrr-invoice-paper-foot">{showJournal&&<span>قيد اليومية: {journal?.no || "غير مرتبط"}</span>}<span>حالة الفاتورة: {invoiceStatusLabel(doc)}</span></footer>{selectedTemplate?.footerText&&<div className="rrr-invoice-paper-custom-foot" style={{color:accentColor}}>{selectedTemplate.footerText}</div>}
    </article>;
  };

  const itemOptions = selectableItems.map((item) => <option key={item.id} value={item.id}>{item.n} · {item.bar}</option>);

  return <div className="rrr-invoice-ui" dir="rtl">
    {(!initialEditorOpen || !editorOpen) && <section className="rrr-invoice-list">
      <div className="rrr-invoice-toolbar">
        <div className="rrr-invoice-toolbar-actions">
          <Action onClick={openCreate}>＋ إضافة</Action>
          {listMode === "invoices" && <Action kind="secondary" onClick={toggleSelectAllInvoices}>{allFilteredInvoicesSelected ? "إلغاء تحديد الكل" : "تحديد الكل"}</Action>}
          {listMode === "invoices" && selectedInvoiceIds.length > 0 && <Action kind="danger" onClick={() => void deleteSelectedInvoices()} disabled={busy}>مسح المحدد ({selectedInvoiceIds.length})</Action>}
        </div>
        <div className="rrr-invoice-breadcrumb"><span>الرئيسية</span><i>‹</i><span>{isSale ? "المبيعات" : "المشتريات"}</span><i>‹</i><b>{name}</b></div>
      </div>
      <div className="rrr-invoice-heading"><div><h2>{name}</h2><p>الفواتير المحفوظة فعليًا في النظام، والمسودات غير المرحلة.</p></div><div className="rrr-invoice-heading-count"><b>{invoices.length}</b><span>فاتورة مسجلة</span></div></div>
      <div className="rrr-invoice-list-tabs">
        <button type="button" className={listMode === "invoices" ? "active" : ""} onClick={() => { setListMode("invoices"); setPage(1); }}>الفواتير الصادرة <span>{invoices.length}</span></button>
        <button type="button" className={listMode === "drafts" ? "active" : ""} onClick={() => { setListMode("drafts"); setPage(1); }}>المسودات <span>{drafts.length}</span></button>
      </div>
      {listMode === "invoices" && <div className="rrr-invoice-filters">
        <Field label="رقم الفاتورة أو اسم الطرف"><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="ابحث برقم الفاتورة أو الاسم أو الهاتف" /></Field>
        <Field label="حالة الدفع"><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="">كل الحالات</option><option value="مدفوعة">مدفوعة</option><option value="مدفوعة جزئيًا">مدفوعة جزئيًا</option><option value="آجلة">آجلة</option><option value="ملغاة">ملغاة</option></select></Field>
        {invoiceCustomFields.length > 0 && <Field label="التصفية بحقل إضافي"><select value={customFieldFilterId} onChange={(event) => { setCustomFieldFilterId(event.target.value); setCustomFieldFilterValue(""); setPage(1); }}><option value="">كل الحقول الإضافية</option>{invoiceCustomFields.map((field) => <option key={field.id} value={field.id}>{field.group ? field.group + " · " : ""}{field.name}</option>)}</select></Field>}
        {customFieldFilterId && (() => {
          const field = invoiceCustomFields.find((entry) => entry.id === customFieldFilterId);
          if (!field) return null;
          if (field.type === "قائمة اختيار") return <Field label={"قيمة " + field.name}><select value={customFieldFilterValue} onChange={(event) => { setCustomFieldFilterValue(event.target.value); setPage(1); }}><option value="">كل القيم</option>{(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}</select></Field>;
          if (field.type === "مربع تحديد") return <Field label={"قيمة " + field.name}><select value={customFieldFilterValue} onChange={(event) => { setCustomFieldFilterValue(event.target.value); setPage(1); }}><option value="">الكل</option><option value="true">نعم</option><option value="false">لا</option></select></Field>;
          return <Field label={"قيمة " + field.name}><input type={field.type === "رقم" ? "number" : field.type === "تاريخ" ? "date" : "text"} value={customFieldFilterValue} onChange={(event) => { setCustomFieldFilterValue(event.target.value); setPage(1); }} placeholder="اكتب قيمة الحقل أو جزءًا منها" /></Field>;
        })()}
        <Action kind="secondary" onClick={resetFilters}>إعادة ضبط</Action>
      </div>}
      {listMode === "invoices" ? <div className="rrr-invoice-table-wrap">
        <table className="rrr-invoice-table">
          <thead><tr><th>الإجراءات</th><th>الحالة</th><th>تاريخ الإصدار</th><th>الإجمالي</th><th>الفاتورة / {counterpartyLabel}</th></tr></thead>
          <tbody>
            {pagedInvoices.map((doc) => {
              const party = partyOf(doc);
              const stockCount = stockFor(doc).length;
              const stockRequestsCount = stockRequestsFor(doc).length;
              const stockStatus = stockStatusFor(doc);
              return <tr key={doc.id}>
                <td><div className="rrr-invoice-row-actions">
                  <Action kind="secondary" onClick={() => openView(doc)}>عرض</Action>
                  <label className="rrr-invoice-row-select" title="تحديد الفاتورة">
                    <input type="checkbox" checked={selectedInvoiceIds.includes(doc.id)} onChange={() => toggleInvoiceSelection(doc.id)} aria-label={"تحديد الفاتورة " + (doc.code || doc.id)} />
                  </label>
                  <details className="rrr-invoice-action-menu"><summary>⋮</summary><div>
                    <button type="button" onClick={() => loadInvoiceForEdit(doc)} disabled={doc.status === "cancelled"}>تعديل الفاتورة</button>
                    <button type="button" onClick={() => openTemplate(doc)}>قالب المستند</button>
                    {!isReturn && !String(doc.name).startsWith("مرتجع") && <button type="button" onClick={() => void sendInvoiceToShipping(doc)} disabled={busy || doc.status === "cancelled"}>إرسال للشحن</button>}
                    <button type="button" onClick={() => shareInvoice(doc)} disabled={sharePdfDocId === doc.id}>{sharePdfDocId === doc.id ? "تجهيز PDF..." : "مشاركة PDF"}</button>
                    {!String(doc.name).startsWith("مرتجع") && <button type="button" onClick={() => void createReturnFrom(doc)} disabled={doc.status === "cancelled" || !doc.cart.some((line) => availableReturnQuantityInBranch(doc, line.itemId, line.variantId) > 0)}>إنشاء فاتورة مرتجعات</button>}
                    {!isReturn && !String(doc.name).startsWith("مرتجع") && <button type="button" onClick={() => duplicateInvoice(doc)} disabled={doc.status === "cancelled"}>تكرار</button>}
                    {(doc.name === "المبيعات" || doc.name === "المشتريات") && doc.pay === -1 && amount(doc.total) - paidFor(doc) > 0.01 && <button type="button" onClick={() => { setReceiptDocId(doc.id); setReceiptPaymentLines([{ id: makeId(), methodId: paymentMethodsForUI[0]?.id || "cash", treasuryId: "", amount: "" }]); setReceiptNote(""); }}>{doc.name === "المبيعات" ? "تسجيل تحصيل من " + counterpartyLabel : "تسجيل دفعة للمورد"}</button>}
                    <button type="button" className="danger" onClick={() => openCancelInvoice(doc)} disabled={doc.status === "cancelled"}>إلغاء الفاتورة</button>
                    <button type="button" className="danger" onClick={() => void deleteInvoice(doc)} disabled={doc.status === "cancelled"}>حذف الفاتورة</button>
                  </div></details>
                </div></td>
                <td><div className="rrr-invoice-status-stack"><span className={"rrr-invoice-badge " + invoiceStatusTone(doc)}>{invoiceStatusLabel(doc)}</span>{(stockCount > 0 || stockRequestsCount > 0) && <span className="rrr-invoice-stock-mini">{stockStatus}</span>}</div></td>
                <td>{dateLabel(doc.date)}</td>
                <td><strong>{formatInvoiceMoney(netTotalAfterReturns(doc))}</strong>{returnedAmountFor(doc) > 0.009 && <small>الأصل {formatInvoiceMoney(doc.total)} · المرتجعات {formatInvoiceMoney(returnedAmountFor(doc))}</small>}<small>المتبقي {formatInvoiceMoney(remainingAfterReturns(doc))}</small></td>
                <td><b className="rrr-invoice-code">{doc.code || doc.id}</b><small>{party?.n || "طرف غير موجود"}{party?.phone ? " · " + party.phone : ""}</small></td>
              </tr>;
            })}
            {!pagedInvoices.length && <tr><td className="rrr-invoice-empty" colSpan={5}>{invoices.length ? "لا توجد نتائج مطابقة للفلاتر." : "لا توجد فواتير مسجلة لهذا القسم حتى الآن."}</td></tr>}
          </tbody>
        </table>
        <div className="rrr-invoice-pagination"><span>عدد السجلات: {invoiceRows.length}</span><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}>‹</button><b>{page} / {totalPages}</b><button type="button" onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={page >= totalPages}>›</button><label>لكل صفحة <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option></select></label></div>
      </div> : <div className="rrr-invoice-table-wrap"><table className="rrr-invoice-table"><thead><tr><th>الإجراءات</th><th>آخر تحديث</th><th>عدد البنود</th><th>{counterpartyLabel}</th><th>رقم المسودة</th></tr></thead><tbody>
        {drafts.filter((draft) => {
          const party = snapshot.parties.find((entry) => entry.id === draft.partyId);
          return !search || [draft.code, draft.id, party?.n, party?.phone, ...Object.values(draft.customData || {})].join(" ").toLowerCase().includes(search.toLowerCase());
        }).map((draft) => <tr key={draft.id}><td><div className="rrr-invoice-row-actions"><Action onClick={() => loadDraft(draft)}>متابعة التحرير</Action><Action kind="danger" onClick={() => void deleteDraft(draft)}>حذف</Action></div></td><td>{dateLabel(draft.updatedAt.slice(0, 10))}</td><td>{draft.cart.length}</td><td>{snapshot.parties.find((entry) => entry.id === draft.partyId)?.n || "غير محدد"}</td><td><b>{draft.code || draft.id}</b></td></tr>)}
        {!drafts.length && <tr><td className="rrr-invoice-empty" colSpan={5}>لا توجد مسودات محفوظة.</td></tr>}
      </tbody></table></div>}
      {notice && <div className={"rrr-invoice-notice" + (noticeError ? " error" : "")} role="status">{notice}<button type="button" onClick={() => setNotice("")}>×</button></div>}
    </section>}

    {editorOpen && <Modal wide onClose={closeEditor}>
      <header className="rrr-invoice-modal-head"><div><h2>{editingInvoiceId ? "تصحيح وإعادة إصدار الفاتورة" : draftId ? "متابعة مسودة الفاتورة" : "إضافة فاتورة"}</h2><p>{name} · الفاتورة تحفظ ضمن بيانات النظام الفعلية.</p></div><button type="button" className="rrr-invoice-close" onClick={closeEditor}>×</button></header>
      <form onSubmit={issueInvoice} className="rrr-invoice-editor">
        {editingInvoiceId && <div className="rrr-invoice-warning"><Field label="سبب تعديل الفاتورة (اختياري)"><input value={editingReason} onChange={(event) => setEditingReason(event.target.value)} placeholder="يمكنك كتابة سبب التصحيح (اختياري)" /></Field></div>}
        <div className="rrr-invoice-form-grid">
          <Field label="رقم الفاتورة"><input value={invoiceCode} readOnly={!canEditInvoiceNo} dir="ltr" onChange={(event) => { setInvoiceCode(event.target.value); setInvoiceCodeTouched(true); }} /></Field>
          <Field label="تاريخ الإصدار"><input type="date" value={invoiceDate} onChange={(event) => { setInvoiceDate(event.target.value); if (!invoiceCodeTouched) setInvoiceCode(getInvoiceCode(event.target.value, branchId)); }} required /></Field>
          <Field label="تاريخ الاستحقاق"><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
          <Field label={counterpartyLabel + " *"}><select value={partyId} onChange={(event) => { setPartyId(event.target.value); if (isReturn) setSourceId(""); }} required><option value="">اختر {counterpartyLabel}</option>{selectableParties.map((party) => <option key={party.id} value={party.id}>{party.n}{party.phone ? " · " + party.phone : ""}</option>)}</select></Field>
          {name === "المبيعات" && <Field label="البائع (منفذ البيع)"><select value={sellerId} onChange={(event) => setSellerId(event.target.value)}><option value="">بدون بائع محدد</option>{sellers.filter(seller => !seller.branchId || seller.branchId === branchId).map(seller => <option key={seller.id} value={seller.id}>{seller.n}</option>)}</select></Field>}
          {name === "المبيعات" && affiliateMarketers.length > 0 && <Field label="المسوق بالعمولة"><select value={marketerId} onChange={(event) => setMarketerId(event.target.value)}><option value="">بدون مسوق</option>{affiliateMarketers.map((marketer) => <option key={marketer.id} value={marketer.id}>{marketer.name}</option>)}</select></Field>}
          {isReturn && <Field label="الفاتورة الأصلية *"><select value={sourceId} onChange={(event) => chooseSource(event.target.value)} required><option value="">اختر فاتورة أصلية مسجلة</option>{snapshot.docs.filter((doc) => doc.name === (name === "مرتجع مبيعات" ? "المبيعات" : "المشتريات") && doc.status !== "cancelled" && (!partyId || doc.partyId === partyId)).map((doc) => <option key={doc.id} value={doc.id}>{doc.code || doc.id} · {dateLabel(doc.date)} · {formatInvoiceMoney(doc.total)}</option>)}</select></Field>}
        </div>
        <CustomFieldsEditor fields={invoiceCustomFields.map((field) => ({ ...field, required: isReturn ? false : Boolean(field.required) }))} value={customValues} onChange={setCustomValues} position="beforeLines" />
        {isReturn && <div className="rrr-invoice-warning"><Field label="سبب الإرجاع (اختياري)"><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="اكتب سبب الإرجاع إن وجد" /></Field></div>}
        <section className="rrr-invoice-items-section">
          <div className="rrr-invoice-section-head"><b>بنود الفاتورة</b><span>{cart.length} بند</span></div>
          <div className="rrr-invoice-add-line">
            <Field label="المنتج"><select value={itemId} onChange={(event) => { const selected = items.find((item) => item.id === event.target.value); setItemId(event.target.value); setVariantId(""); setSelectedUnitId("base"); setPrice(""); setLineTaxId(selected?.taxId || defaultTaxId); }}><option value="">اختر منتجًا مسجلًا</option>{itemOptions}</select></Field>
            {allowCreateProductInInvoice && <Action type="button" kind="secondary" onClick={() => setNewProductOpen(true)}>＋ إنشاء منتج جديد</Action>}
            {currentItem?.variants?.length ? <Field label="المقاس / اللون"><select value={variantId} onChange={(event) => setVariantId(event.target.value)}><option value="">اختر المتغير</option>{currentItem.variants.filter((variant) => !variant.off).map((variant) => <option key={variant.id} value={variant.id}>{[variant.color, variant.size, variant.model].filter(Boolean).join(" · ")} · المتاح {amount(variant.stock[addBranch?.id || ""])}</option>)}</select></Field> : null}
            {currentItem && <Field label="وحدة البيع / الشراء"><select value={selectedUnitId} onChange={(event) => { setSelectedUnitId(event.target.value); setPrice(""); }}><option value="base">{currentItem.unit || "الوحدة الأساسية"} · أساسي</option>{(currentItem.units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · كل وحدة = {unit.conversionFactor} {currentItem.unit || "وحدة"}</option>)}</select></Field>}
            <Field label="الكمية"><input type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
            {canEditPrice && <Field label="السعر"><input type="number" min="0" step="0.01" value={price} placeholder={String(currentUnitPrice)} onChange={(event) => setPrice(event.target.value)} /></Field>}
            {!isReturn && canEditItemDiscount && <Field label="خصم المنتج"><div className="rrr-invoice-inline-input"><input type="number" min="0" step="0.01" value={lineDiscount} onChange={(event) => setLineDiscount(event.target.value)} /><select value={lineDiscountType} onChange={(event) => setLineDiscountType(event.target.value as "p" | "v")}><option value="p">%</option><option value="v">ج.م</option></select></div></Field>}
            {!isReturn && <Field label="الضريبة"><select value={lineTaxId} onChange={(event) => setLineTaxId(event.target.value)}><option value="">بدون ضريبة</option>{taxRates.map((tax) => <option key={tax.id} value={tax.id}>{tax.name} ({tax.rate}%) {tax.included ? "شاملة" : "غير شاملة"}</option>)}</select></Field>}
            {warehouseMode === "per-item" && <Field label="المستودع"><select value={lineBranchId} onChange={(event) => setLineBranchId(event.target.value)}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></Field>}
            <Action type="button" onClick={addLine} disabled={busy}>＋ إضافة منتج</Action>
          </div>
          {Object.entries(viewingCustomData).some(([, value]) => String(value || "").trim()) && <div className="rrr-invoice-form-grid">{Object.entries(viewingCustomData).filter(([, value]) => String(value || "").trim()).map(([id, value]) => <Field key={id} label={invoiceCustomFields.find((field) => field.id === id)?.name || id}><input readOnly value={String(value)} /></Field>)}</div>}
          <div className="rrr-invoice-items-table-wrap"><table className="rrr-invoice-items-table"><thead><tr><th></th><th>المنتج</th><th className={warehouseMode === "per-item" ? "" : "hidden"}>المستودع</th><th>الوصف</th><th>الكمية</th><th>الوحدة</th><th>السعر</th><th>الخصم</th><th>الضريبة</th><th>إجمالي البند</th></tr></thead><tbody>
            {cart.map((line, index) => {
              const item = itemOf(line);
                        return <tr key={line.itemId + "::" + String(line.variantId || "") + "::" + index}>
                <td><button type="button" className="rrr-invoice-remove-line" onClick={() => setCart((old) => old.filter((_, row) => row !== index))} aria-label="حذف البند">×</button></td>
                <td><b>{item?.n || "منتج غير موجود"}</b></td>
                <td className={warehouseMode === "per-item" ? "" : "hidden"}><select value={line.branchId || branchId} onChange={(event) => setExistingLine(index, { branchId: event.target.value })}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></td>
                <td><input value={line.description || item?.n || ""} onChange={(event) => setExistingLine(index, { description: event.target.value })} /></td>
                <td><input type="number" min="0.01" step="0.01" value={line.q} onChange={(event) => setExistingLine(index, { q: amount(event.target.value) })} /></td>
                <td>{line.unit || item?.unit || "—"}</td>
                <td><input type="number" min="0" step="0.01" value={line.p} disabled={!canEditPrice || isReturn} onChange={(event) => setExistingLine(index, { p: amount(event.target.value) })} /></td>
                <td><input type="number" min="0" step="0.01" value={amount(line.discount)} disabled={!canEditItemDiscount || isReturn} onChange={(event) => setExistingLine(index, { discount: amount(event.target.value) })} /></td>
                <td>{isReturn ? "حسب الأصل" : taxRates.find((tax) => tax.id === line.taxId)?.name || "بدون ضريبة"}</td>
                <td><input aria-label={"إجمالي بند " + (item?.n || index + 1)} type="number" min="0" step="0.01" value={Math.round(amount(line.q) * amount(line.p) * 100) / 100} disabled={!canEditPrice || isReturn || amount(line.q) <= 0} onChange={(event) => { const q = amount(line.q); if (q > 0) setExistingLine(index, { p: Math.round((amount(event.target.value) / q) * 10000) / 10000 }); }} /></td>
              </tr>;
            })}
            {!cart.length && <tr><td colSpan={10} className="rrr-invoice-empty">لم تتم إضافة منتجات للفاتورة.</td></tr>}
          </tbody></table></div>
          <div className="rrr-invoice-warehouse-toggle"><label><input type="radio" checked={warehouseMode === "single"} onChange={() => { setWarehouseMode("single"); setCart((old) => old.map((line) => ({ ...line, branchId: undefined }))); }} /> مستودع واحد لكل البنود</label><label><input type="radio" checked={warehouseMode === "per-item"} onChange={() => { setWarehouseMode("per-item"); setCart((old) => old.map((line) => ({ ...line, branchId: line.branchId || branchId }))); }} /> اختيار مستودع لكل بند</label></div>
        </section>
        <CustomFieldsEditor fields={invoiceCustomFields.map((field) => ({ ...field, required: isReturn ? false : Boolean(field.required) }))} value={customValues} onChange={setCustomValues} position="afterLines" />
        <div className="rrr-invoice-bottom">
          <div className="rrr-invoice-bottom-tabs">
            <nav className="rrr-invoice-tabs">{(["payment", "discount", ...(enableSettlement ? ["settlement" as const] : []), "warehouse", ...(enableCostCenters ? ["costCenters" as const] : [])] as const).map((tab) => <button type="button" key={tab} className={bottomTab === tab ? "active" : ""} onClick={() => setBottomTab(tab)}>{tab === "payment" ? "الدفع" : tab === "discount" ? "الخصم" : tab === "settlement" ? "التسوية" : tab === "warehouse" ? "المستودع" : "مراكز التكلفة"}</button>)}</nav>
            {bottomTab === "payment" && <div className="rrr-invoice-tab-pane">
              {!isReturn ? <>
                <Field label="حالة الدفع"><select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as "full" | "partial" | "credit")}><option value="full">مدفوعة بالكامل</option><option value="partial">مدفوعة جزئيًا / دفع موزع</option><option value="credit">آجل على حساب {counterpartyLabel}</option></select></Field>
                {paymentMode === "full" && <>
                  <Field label="طريقة الدفع"><select value={selectedInvoicePaymentMethod?.id || ""} onChange={(event) => {
                    const method = paymentMethodsForUI.find((entry) => entry.id === event.target.value) || paymentMethodsForUI[0];
                    setPaymentMethodId(method?.id || "cash");
                    setPaymentAccount(String(accountForMethod(method)));
                    setPaymentTreasuryId(method?.treasuryId || "");
                  }}>{paymentMethodsForUI.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></Field>
                  {selectedInvoicePaymentMethod && !selectedInvoicePaymentMethod.treasuryId && initialPaymentTreasuries.length > 0 && <Field label="الحساب / الخزينة"><select value={paymentTreasuryId} onChange={(event) => setPaymentTreasuryId(event.target.value)}><option value="">اختر الحساب</option>{initialPaymentTreasuries.map((treasury) => <option key={treasury.id} value={treasury.id}>{treasury.name}</option>)}</select></Field>}
                  {selectedInvoicePaymentMethod?.treasuryId && <p className="rrr-invoice-muted">سيتم تسجيل الحركة على حساب: {snapshot.treasuries.find((entry) => entry.id === selectedInvoicePaymentMethod.treasuryId)?.name || "الحساب المرتبط بالطريقة"}</p>}
                </>}
                {paymentMode === "partial" && <div className="rrr-invoice-payment-grid">{paymentAccountNames.map((label, index) => <Field key={label} label={label + (isSale ? " · مبلغ التحصيل" : " · مبلغ السداد")}><input type="number" min="0" step="0.01" value={paymentValues[index]} onChange={(event) => setPaymentValues((old) => old.map((value, row) => row === index ? event.target.value : value) as [string, string, string])} /></Field>)}</div>}
              </> : <Field label="الحساب المستخدم"><select value={paymentAccount} onChange={(event) => setPaymentAccount(event.target.value)}><option value="-1">آجل على حساب {counterpartyLabel}</option>{paymentAccountNames.map((label, index) => <option key={label} value={index}>{label}</option>)}</select></Field>}
            </div>}
            {bottomTab === "discount" && <div className="rrr-invoice-tab-pane">
              {isReturn ? <p>يتم احتساب خصم وضريبة المرتجع تلقائيًا بنسبة قيمة البنود المرتجعة إلى الفاتورة الأصلية، ولا يتم إدخال خصم أو ضريبة جديدة.</p> : canEditInvoiceDiscount ? <><Field label="خصم على مستوى الفاتورة"><div className="rrr-invoice-inline-input"><input type="number" min="0" step="0.01" value={invoiceDiscountInput} onChange={(event) => setInvoiceDiscountInput(event.target.value)} /><select value={invoiceDiscountType} onChange={(event) => setInvoiceDiscountType(event.target.value as "p" | "v")}><option value="v">ج.م</option><option value="p">%</option></select></div></Field><p>خصم البنود: {formatInvoiceMoney(itemDiscountValue)} · خصم الفاتورة: {formatInvoiceMoney(invoiceDiscountValue)}.</p></> : <p>خصم الفاتورة معطل من إعدادات النظام.</p>}
            </div>}
            {bottomTab === "settlement" && enableSettlement && <div className="rrr-invoice-tab-pane"><Field label="مبلغ التسوية (يخصم من الإجمالي)"><input type="number" min="0" max={Math.max(0, gross - discountValue + taxValue - includedTaxValue + shippingValue - 0.01)} step="0.01" value={settlementInput} onChange={(event) => setSettlementInput(event.target.value)} /></Field><Field label="مصاريف الشحن"><input type="number" min="0" step="0.01" value={shippingInput} onChange={(event) => setShippingInput(event.target.value)} /></Field></div>}
            {bottomTab === "warehouse" && <div className="rrr-invoice-tab-pane"><Field label="الفرع الافتراضي"><select value={branchId} onChange={(event) => { setBranchId(event.target.value); setLineBranchId(event.target.value); if (isReturn) setCart((old) => old.map((line) => ({ ...line, branchId: event.target.value }))); if (!invoiceCodeTouched) setInvoiceCode(getInvoiceCode(invoiceDate, event.target.value)); }}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.n}</option>)}</select></Field>{isReturn && <p>يمكن تسجيل المرتجع في فرع آخر بشرط مشاركة قائمة الشركاء والمنتجات مع فرع الفاتورة الأصلية؛ ستُضاف الكمية إلى مخزون الفرع المحدد هنا.</p>}<p>يتم تحديث مخزون الفرع المختار عند اعتماد الفاتورة، ويمكن اختيار فرع مختلف لكل بند من خيار المستودع أعلى الجدول.</p></div>}
            {bottomTab === "costCenters" && enableCostCenters && <div className="rrr-invoice-tab-pane"><p>وزّع قيمة الفاتورة على مركز واحد أو أكثر. يجب أن يساوي مجموع نسب التحميل 100% عند اختيار أي مركز.</p>{costCenterAllocations.map((row,index)=><div key={index} className="rrr-invoice-form-grid"><Field label={"مركز التكلفة " + (index+1)}><select value={row.costCenterId} onChange={(event)=>setCostCenterAllocations(old=>old.map((item,at)=>at===index?{...item,costCenterId:event.target.value}:item))}><option value="">اختر مركزًا</option>{activeCostCenters.map((center)=><option key={center.id} value={center.id}>{center.code} · {center.parentId ? "↳ " : ""}{center.name}</option>)}</select></Field><Field label="نسبة التحميل %"><input type="number" min="0.01" max="100" step="0.01" value={row.percentage} onChange={(event)=>setCostCenterAllocations(old=>old.map((item,at)=>at===index?{...item,percentage:event.target.value}:item))}/></Field><Action kind="danger" type="button" onClick={()=>setCostCenterAllocations(old=>old.filter((_,at)=>at!==index))}>حذف</Action></div>)}<div className="rrr-invoice-form-grid"><Action kind="secondary" type="button" onClick={()=>setCostCenterAllocations(old=>[...old,{costCenterId:"",percentage:"0"}])}>+ إضافة مركز تكلفة</Action><strong>إجمالي النسب: {costCenterPercentageTotal.toFixed(2)}%</strong></div>{!activeCostCenters.length&&<p>لا توجد مراكز نشطة؛ أضفها من المحاسبة ← مراكز التكلفة.</p>}</div>}
          </div>
          <aside className="rrr-invoice-totals">
            <div><span>الإجمالي قبل الخصم</span><b>{formatInvoiceMoney(gross)}</b></div>
            {itemDiscountValue > 0 && <div><span>خصم البنود</span><b>{formatInvoiceMoney(isReturn ? 0 : itemDiscountValue)}</b></div>}
            {discountValue > 0 && <div><span>إجمالي الخصم</span><b>{formatInvoiceMoney(discountValue)}</b></div>}
            {taxValue > 0 && <div><span>الضريبة</span><b>{formatInvoiceMoney(taxValue)}</b></div>}
            {includedTaxValue > 0 && <div><span>منها ضريبة شاملة</span><b>{formatInvoiceMoney(includedTaxValue)}</b></div>}
            {shippingValue > 0 && <div><span>الشحن</span><b>{formatInvoiceMoney(shippingValue)}</b></div>}
            {settlementValue > 0 && <div><span>التسوية</span><b>{formatInvoiceMoney(settlementValue)}</b></div>}
            <div className="grand"><span>الإجمالي النهائي</span><strong>{formatInvoiceMoney(total)}</strong></div>
            {isSale && !isReturn && <div><span>إجمالي المدفوع</span><b>{formatInvoiceMoney(editingVoucherPaid + initialPaid)}</b></div>}
            {isSale && !isReturn && <div><span>المتبقي</span><b>{formatInvoiceMoney(dueAmount)}</b></div>}
          </aside>
        </div>
        <div className="rrr-invoice-notes-files">
          <Field label="المرفقات"><div className="rrr-invoice-dropzone"><span>إرفاق ملفات من الجهاز</span><input type="file" multiple onChange={(event) => void addAttachments(event)} /><small>2 ميجابايت للملف · 5 ميجابايت إجمالي المرفقات</small></div><div className="rrr-invoice-attachment-list">{attachments.map((file, index) => <span key={file.name + index}>{file.name}<button type="button" onClick={() => setAttachments((old) => old.filter((_, row) => row !== index))}>×</button></span>)}</div></Field>
          <Field label="ملاحظات الفاتورة"><textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} /></Field>
        </div>
        <CustomFieldsEditor fields={invoiceCustomFields.map((field) => ({ ...field, required: isReturn ? false : Boolean(field.required) }))} value={customValues} onChange={setCustomValues} position="end" />
        <footer className="rrr-invoice-modal-footer">
          <Action kind="secondary" type="button" onClick={closeEditor}>إلغاء</Action>
          {!editingInvoiceId && <Action kind="secondary" type="button" onClick={() => void saveDraft()} disabled={busy}>حفظ كمسودة</Action>}
          <Action type="submit" disabled={busy}>{busy ? "جارٍ الحفظ..." : editingInvoiceId ? "حفظ التصحيح وإصدار رقم جديد" : isReturn ? "إصدار فاتورة المرتجع" : "إصدار الفاتورة"}</Action>
        </footer>
      </form>
    </Modal>}

    {newProductOpen && <Modal onClose={() => setNewProductOpen(false)}>
      <header className="rrr-invoice-modal-head"><div><h2>إنشاء منتج من الفاتورة</h2><p>سيتم حفظ المنتج في قائمة المنتجات الفعلية.</p></div><button type="button" className="rrr-invoice-close" onClick={() => setNewProductOpen(false)}>×</button></header>
      <div className="rrr-invoice-receipt-form">
        <Field label="اسم المنتج *"><input value={newProductName} onChange={(event) => setNewProductName(event.target.value)} required autoFocus /></Field>
        <Field label="كود المنتج *"><input value={newProductCode} onChange={(event) => setNewProductCode(event.target.value)} required /></Field>
        <Field label="باركود المنتج *"><input inputMode="numeric" value={newProductBarcode} onChange={(event) => setNewProductBarcode(event.target.value.replace(/\\D/g, ""))} required /></Field>
        <div className="rrr-invoice-form-grid">
          <Field label="سعر الشراء"><input type="number" min="0" step="0.01" value={newProductCost} onChange={(event) => setNewProductCost(event.target.value)} /></Field>
          <Field label="سعر البيع"><input type="number" min="0" step="0.01" value={newProductPrice} onChange={(event) => setNewProductPrice(event.target.value)} /></Field>
        </div>
      </div>
      <footer className="rrr-invoice-modal-footer"><Action kind="secondary" type="button" onClick={() => setNewProductOpen(false)}>إلغاء</Action><Action type="button" onClick={() => void createProductFromInvoice()}>حفظ المنتج</Action></footer>
    </Modal>}

    {cancelDocId && (() => {
      const doc = snapshot.docs.find((entry) => entry.id === cancelDocId);
      if (!doc) return null;
      return <Modal onClose={() => { setCancelDocId(""); setCancelReason(""); }}>
        <header className="rrr-invoice-modal-head"><div><h2>تأكيد إلغاء الفاتورة</h2><p>{doc.code || doc.id} · {doc.name} · {formatInvoiceMoney(doc.total)}</p></div><button type="button" className="rrr-invoice-close" onClick={() => { setCancelDocId(""); setCancelReason(""); }}>×</button></header>
        <div className="rrr-invoice-receipt-form">
          <div className="rrr-invoice-warning">سيتم عكس أثر الفاتورة على المخزون والأرصدة والقيود المحاسبية مع الاحتفاظ بها في سجل العمليات كفاتورة ملغاة. لن يتم حذف سجل الفاتورة.</div>
          <Field label="سبب الإلغاء *"><textarea rows={4} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="اكتب سببًا واضحًا لإلغاء الفاتورة" /></Field>
        </div>
        <footer className="rrr-invoice-modal-footer"><Action kind="secondary" type="button" onClick={() => { setCancelDocId(""); setCancelReason(""); }}>رجوع</Action><Action kind="danger" type="button" onClick={() => void confirmCancelInvoice()} disabled={busy || !cancelReason.trim()}>تأكيد إلغاء الفاتورة</Action></footer>
      </Modal>;
    })()}

    {viewingDoc && <Modal wide onClose={() => { setViewDocId(""); if (initialEditorOpen) onNavigate?.("المبيعات"); }}>
      <header className="rrr-invoice-modal-head"><div><h2>عرض الفاتورة · {viewingDoc.code || viewingDoc.id}</h2><p>{partyOf(viewingDoc)?.n || "طرف غير موجود"} · {dateLabel(viewingDoc.date)}</p></div><button type="button" className="rrr-invoice-close" onClick={() => { setViewDocId(""); if (initialEditorOpen) onNavigate?.("المبيعات"); }}>×</button></header>
      <div className="rrr-invoice-view-body">
        <div className="rrr-invoice-stat-grid">
          <article><small>{counterpartyLabel}</small><b>{partyOf(viewingDoc)?.n || "—"}</b></article>
          <article><small>حالة الفاتورة</small><b>{invoiceStatusLabel(viewingDoc)}</b></article>
          <article><small>المستند</small><div className="rrr-invoice-doc-actions no-print"><button type="button" onClick={() => printCurrent(viewingDoc)}>طباعة</button><button type="button" onClick={() => savePdf(viewingDoc)}>PDF</button><button type="button" onClick={() => shareInvoice(viewingDoc)} disabled={sharePdfDocId === viewingDoc.id}>{sharePdfDocId === viewingDoc.id ? "تجهيز PDF..." : "مشاركة PDF"}</button></div></article>
          <article><small>حالة المخزون</small><b>{stockStatusFor(viewingDoc)}</b></article>
          <article><small>حالة الدفع</small><b>{getPaymentStatus(viewingDoc, snapshot)}</b></article>
          <article><small>قيد اليومية</small><b>{journalFor(viewingDoc)?.no || "غير مرتبط"}</b></article>
          <article><small>المستخدم</small><b>{viewingDoc.createdBy || "غير مسجل"}</b></article>
        </div>
        <nav className="rrr-invoice-tabs rrr-invoice-view-tabs"><button type="button" className={viewTab === "invoice" ? "active" : ""} onClick={() => setViewTab("invoice")}>الفاتورة</button><button type="button" className={viewTab === "payments" ? "active" : ""} onClick={() => setViewTab("payments")}>المدفوعات</button><button type="button" className={viewTab === "stock" ? "active" : ""} onClick={() => setViewTab("stock")}>حركات المخزون</button></nav>
        {viewTab === "invoice" && <div className="rrr-invoice-detail">
          <div className="rrr-invoice-form-grid">
            <Field label="رقم الفاتورة"><input readOnly value={viewingDoc.code || viewingDoc.id} dir="ltr" /></Field>
            <Field label="تاريخ الإصدار"><input readOnly value={dateLabel(viewingDoc.date)} /></Field>
            <Field label="تاريخ الاستحقاق"><input readOnly value={dateLabel(viewingDoc.dueDate)} /></Field>
            <Field label={counterpartyLabel}><input readOnly value={partyOf(viewingDoc)?.n || "طرف غير موجود"} /></Field>
          </div>
          <div className="rrr-invoice-items-table-wrap"><table className="rrr-invoice-items-table"><thead><tr><th>المنتج</th><th>الفرع</th><th>الوصف</th><th>الكمية</th><th>الوحدة</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>{viewingDoc.cart.map((line, index) => <tr key={index}><td>{itemOf(line)?.n || "منتج غير موجود"}</td><td>{branchOf(line.branchId || viewingDoc.branchId)?.n || "—"}</td><td>{line.description || "—"}</td><td>{line.q}</td><td>{line.unit || itemOf(line)?.unit || "—"}</td><td>{formatInvoiceMoney(line.p)}</td><td>{formatInvoiceMoney(amount(line.q) * amount(line.p))}</td></tr>)}</tbody></table></div>
          <div className="rrr-invoice-totals view-totals">
            <div><span>الإجمالي قبل الخصم</span><b>{formatInvoiceMoney(totalsForDocument(viewingDoc).gross)}</b></div>
            <div><span>الخصم</span><b>{formatInvoiceMoney(viewingDoc.disc)}</b></div>
            <div><span>الضريبة</span><b>{formatInvoiceMoney(viewingDoc.taxAmount)}</b></div>
            <div className="grand"><span>الإجمالي الأصلي</span><strong>{formatInvoiceMoney(viewingDoc.total)}</strong></div>
            {returnedAmountFor(viewingDoc) > 0.009 && <><div><span>إجمالي المرتجعات</span><b>{formatInvoiceMoney(returnedAmountFor(viewingDoc))}</b></div><div className="grand"><span>صافي الفاتورة بعد المرتجعات</span><strong>{formatInvoiceMoney(netTotalAfterReturns(viewingDoc))}</strong></div></>}
            <div><span>المدفوع المسجل</span><b>{formatInvoiceMoney(paidFor(viewingDoc))}</b></div>
            <div><span>المتبقي بعد تسوية المرتجعات</span><b>{formatInvoiceMoney(remainingAfterReturns(viewingDoc))}</b></div>
          </div>
          {viewingDoc.notes && <div className="rrr-invoice-paper-notes"><b>ملاحظات</b><p>{viewingDoc.notes}</p></div>}
          {viewingDoc.attachments?.length ? <div className="rrr-invoice-attachment-list">{viewingDoc.attachments.map((file, index) => <a key={index} href={file.dataUrl} download={file.name}>{file.name} · تنزيل</a>)}</div> : <p className="rrr-invoice-muted">لا توجد مرفقات مسجلة.</p>}
          {viewingDoc.status === "cancelled" && <div className="rrr-invoice-warning">سبب الإلغاء: {viewingDoc.cancellationReason || "غير مسجل"}</div>}
        </div>}
        {viewTab === "payments" && <div className="rrr-invoice-related-list">
          {Array.isArray(viewingDoc.paymentParts) && viewingDoc.paymentParts.map((part, index) => <div key={index}><b>دفعة عند الإصدار · {paymentAccountNames[part.account] || "حساب غير محدد"}</b><span>{formatInvoiceMoney(part.amount)}</span></div>)}
          {receiptsFor(viewingDoc).map((voucher) => <div key={voucher.id}><b>{voucher.type} · {dateLabel(voucher.date)} · {voucher.id}</b><span>{formatInvoiceMoney((voucher.allocations || []).filter((row) => row.invoiceId === viewingDoc.id).reduce((sum, row) => sum + amount(row.amount), 0))}</span><small>{voucher.paymentLines?.length ? voucher.paymentLines.map((line) => [line.methodName || paymentMethodsForUI.find((method) => method.id === line.paymentMethodId)?.name || paymentAccountNames[line.account], line.treasuryName].filter(Boolean).join(" · ") + ": " + formatInvoiceMoney(line.amount)).join(" / ") : voucher.parts.map((part, index) => part > 0 ? paymentAccountNames[index] + ": " + formatInvoiceMoney(part) : "").filter(Boolean).join(" · ")}</small></div>)}
          {!viewingDoc.paymentParts?.length && !receiptsFor(viewingDoc).length && <p className="rrr-invoice-muted">لا توجد دفعات تفصيلية مرتبطة بهذه الفاتورة. طريقة السداد المسجلة: {viewingDoc.pay === -1 ? "آجل" : viewingDoc.pay === null ? "غير محدد" : paymentAccountNames[viewingDoc.pay] || "غير محدد"}.</p>}
          <div className="rrr-invoice-payment-status-line"><span>إجمالي المدفوع المسجل</span><b>{formatInvoiceMoney(paidFor(viewingDoc))}</b><span>قيمة المرتجعات</span><b>{formatInvoiceMoney(returnedAmountFor(viewingDoc))}</b><span>المتبقي بعد تسوية المرتجعات</span><b>{formatInvoiceMoney(remainingAfterReturns(viewingDoc))}</b></div>
        </div>}
        {viewTab === "stock" && <div className="rrr-invoice-related-list">
          {stockRequestsFor(viewingDoc).map((request) => <div key={request.id}>
            <b>{request.type === "صرف" ? "سند تسليم / صرف" : "سند استلام"} · {request.code || request.id}</b>
            <span>{request.status === "تمت" ? (request.type === "صرف" ? "تم التسليم" : "تم الاستلام") : request.status}</span>
            <small>{branchOf(request.branchId)?.n || "فرع غير موجود"} · المصدر {viewingDoc.code || viewingDoc.id} · قيد اليومية {request.journalEntryId ? journalFor(viewingDoc)?.no || "مرتبط" : "غير مرتبط"} · {request.lines.map((line) => itemOf({ itemId: line.itemId } as InvoiceLine)?.n || "صنف").join("، ")}</small>
          </div>)}
          {stockFor(viewingDoc).map((movement) => <div key={movement.id}><b>{itemOf({ itemId: movement.itemId } as InvoiceLine)?.n || "منتج غير موجود"}</b><span>{movement.type} · {dateLabel(movement.date)}</span><small>{branchOf(movement.branchId)?.n || "فرع غير موجود"} · الكمية {movement.quantity} · {movement.note}</small></div>)}
          {!stockFor(viewingDoc).length && !stockRequestsFor(viewingDoc).length && <p className="rrr-invoice-muted">لا توجد حركات مخزون مرتبطة صراحة بهذه الفاتورة. لن يتم عرض حركات عامة على أنها تخصها.</p>}
        </div>}
      </div>
      <footer className="rrr-invoice-modal-footer"><Action kind="secondary" onClick={() => { setViewDocId(""); if (initialEditorOpen) onNavigate?.("المبيعات"); }}>إغلاق</Action><Action onClick={() => printCurrent(viewingDoc)}>طباعة الفاتورة</Action></footer>
    </Modal>}

    {templateModalOpen && (() => {
      const doc = snapshot.docs.find((entry) => entry.id === selectedDocForTemplate);
      return <Modal onClose={() => setTemplateModalOpen(false)}>
        <header className="rrr-invoice-modal-head"><div><h2>اختر قالب المستند</h2><p>القوالب المعرفة في إعدادات النظام.</p></div><button type="button" className="rrr-invoice-close" onClick={() => setTemplateModalOpen(false)}>×</button></header>
        <div className="rrr-invoice-template-body">
          <div className="rrr-invoice-preview-frame">{doc ? renderPrintDocument(doc) : <p>اختر فاتورة محفوظة لمعاينة القالب.</p>}</div>
          <div className="rrr-invoice-template-options">
            {availableTemplates.map((template) => <label key={template.id} className={selectedTemplateId === template.id ? "selected" : ""}><span><b>{template.name}</b><small>{template.paperSize || template.base || "قالب محفوظ في الإعدادات"}</small></span><input type="radio" name="invoice-template" checked={selectedTemplateId === template.id} onChange={() => setSelectedTemplateId(template.id)} /></label>)}
          </div>
        </div>
        <footer className="rrr-invoice-modal-footer"><Action kind="secondary" onClick={() => setTemplateModalOpen(false)}>إغلاق</Action><Action onClick={() => { if (doc) { setTemplateModalOpen(false); setPrintDocId(doc.id); setPrintAction("print"); } }} disabled={!doc}>طباعة</Action></footer>
      </Modal>;
    })()}

    {receiptDoc && <Modal onClose={() => setReceiptDocId("")}>
      <header className="rrr-invoice-modal-head"><div><h2>{receiptDoc.name === "المبيعات" ? "تسجيل تحصيل على الفاتورة" : "تسجيل دفعة للمورد"}</h2><p>{receiptDoc.code || receiptDoc.id} · المتبقي {formatInvoiceMoney(Math.max(0, amount(receiptDoc.total) - paidFor(receiptDoc)))}</p></div><button type="button" className="rrr-invoice-close" onClick={() => setReceiptDocId("")}>×</button></header>
      <div className="rrr-invoice-receipt-form">
        {receiptPaymentLines.map((line,index)=>{
          const method=paymentMethodsForUI.find((entry)=>entry.id===line.methodId)||paymentMethodsForUI[0];
          const incoming=receiptDoc.name==="المبيعات";
          const treasuryOptions=treasuryOptionsForMethod(method,receiptDoc.branchId,incoming);
          const fixedTreasury=method?.treasuryId?treasuryOptions[0]:undefined;
          return <div key={line.id} className="rrr-invoice-payment-grid" style={{marginBottom:10}}>
            <Field label="طريقة الدفع"><select value={method?.id||""} onChange={(event)=>{
              const next=paymentMethodsForUI.find((entry)=>entry.id===event.target.value)||paymentMethodsForUI[0];
              setReceiptPaymentLines(old=>old.map((entry,row)=>row===index?{...entry,methodId:next?.id||"cash",treasuryId:next?.treasuryId||""}:entry));
            }}>{paymentMethodsForUI.map((entry)=><option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field>
            {method&&!method.treasuryId&&treasuryOptions.length>0&&<Field label="الحساب البنكي / الخزينة"><select value={line.treasuryId||""} onChange={event=>setReceiptPaymentLines(old=>old.map((entry,row)=>row===index?{...entry,treasuryId:event.target.value}:entry))}><option value="">اختر الحساب</option>{treasuryOptions.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
            {fixedTreasury&&<Field label="الحساب المرتبط"><input readOnly value={fixedTreasury.name}/></Field>}
            <Field label="المبلغ"><input type="number" min="0" step="0.01" value={line.amount} onChange={event=>setReceiptPaymentLines(old=>old.map((entry,row)=>row===index?{...entry,amount:event.target.value}:entry))}/></Field>
            <Action kind="danger" type="button" onClick={()=>setReceiptPaymentLines(old=>old.filter((entry,row)=>row!==index))} disabled={receiptPaymentLines.length<=1}>حذف الوسيلة</Action>
          </div>;
        })}
        <Action kind="secondary" type="button" onClick={()=>setReceiptPaymentLines(old=>[...old,{id:makeId(),methodId:paymentMethodsForUI[0]?.id||"cash",treasuryId:"",amount:""}])}>+ إضافة وسيلة دفع أخرى</Action>
        <Field label={receiptDoc.name === "المبيعات" ? "بيان سند القبض" : "بيان سند الصرف"}><input value={receiptNote} onChange={(event) => setReceiptNote(event.target.value)} placeholder="وصف الدفعة (اختياري)" /></Field>
        <div className="rrr-invoice-receipt-total"><span>إجمالي الدفعة</span><b>{formatInvoiceMoney(receiptPaymentLines.reduce((sum,line)=>sum+amount(line.amount),0))}</b></div>
      </div>
      <footer className="rrr-invoice-modal-footer"><Action kind="secondary" onClick={() => setReceiptDocId("")}>إلغاء</Action><Action onClick={() => void recordReceipt()} disabled={busy}>{receiptDoc.name === "المبيعات" ? "حفظ سند القبض" : "حفظ سند الصرف"}</Action></footer>
    </Modal>}

    {printDoc && <div className="rrr-invoice-print-host">{renderPrintDocument(printDoc)}</div>}
    {sharePdfDoc && <div className="rrr-invoice-pdf-capture" data-invoice-id={sharePdfDoc.id} data-invoice-name={sharePdfDoc.name} style={{display:"block",position:"fixed",left:"-20000px",top:0,width:"210mm",background:"#fff",pointerEvents:"none",zIndex:-1}}>{renderPrintDocument(sharePdfDoc, true)}</div>}
  </div>;
}
