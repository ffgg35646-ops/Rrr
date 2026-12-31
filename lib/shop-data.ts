import { normalizeCustomFieldValues, type CustomFieldDefinition } from "./custom-fields.ts";
import { calculateHRMSShiftMonthlyDays, normalizeHRMSShiftDays } from "./hrms-shifts.ts";

export type AccountIndex = 0 | 1 | 2;
export type PaymentPart = { account: AccountIndex; amount: number; paymentMethodId?: string; methodName?: string; treasuryId?: string; treasuryName?: string };
export type ConfiguredPaymentMethod = { id?: string; treasuryId?: string; accountType?: string };
export type Branch = {
  id: string; key: string; n: string; phone?: string; activity?: string; receiveApproval?: boolean; issueApproval?: boolean; storekeeperIds?: string[];
  address?: string; register?: string; tax?: string; email?: string; city?: string; country?: string; partnerList?: string; productList?: string; off?: boolean; primary?: boolean;
};
export type ItemVariant = {
  id: string; code: string; bar: string; color: string; size: string; model: string; season: string;
  cost: number; price: number; min: number; minimumSalePrice?: number; stock: Record<string, number>; off?: boolean;
};
function nextInternalEan13(used: Set<string>): string {
  for (let value = 200000000000; value <= 299999999999; value++) {
    const body = value.toString().padStart(12, "0");
    const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
    const code = body + String((10 - (sum % 10)) % 10);
    if (!used.has(code)) { used.add(code); return code; }
  }
  throw new Error("نفدت نطاقات الباركود الداخلي المتاحة.");
}

export type ItemUnit = {
  id: string;
  name: string;
  conversionFactor: number;
  barcode: string;
  price?: number;
  cost?: number;
};
export type ShopItem = {
  id: string; code: string; n: string; bar: string; cat: string; unit: string; units?: ItemUnit[];
  cost: number; price: number; min: number; minimumSalePrice?: number; stock: Record<string, number>; variants?: ItemVariant[]; off?: boolean;
  kind?: "stock" | "service" | "composite"; productList?: string;
  description?: string; imageDataUrl?: string; taxId?: string; customData?: Record<string, string>;
  components?: Array<{ itemId: string; variantId?: string; quantity: number }>;
};
export type PartyContact = { name: string; phone: string; email: string };
export type PartyAttachment = { name: string; type: string; size: number; dataUrl: string };
export type Party = {
  id: string; n: string; phone: string; c: 0 | 1; bal: number; balancesByBranch?: Record<string, number>; off?: boolean; branchId?: string;
  phones?: string[];
  code?: string; partnerList?: string; kind?: "فردي" | "تجاري"; nationalId?: string; taxNumber?: string; commercialRegister?: string;
  creditLimit?: number;
  contactName?: string; email?: string; address1?: string; address2?: string; district?: string; responsibleUserId?: string;
  city?: string; postalCode?: string; province?: string; country?: string; notes?: string;
  createdAt?: string;
  contacts?: PartyContact[]; attachments?: PartyAttachment[]; customData?: Record<string, string>;
};
export type CostCenterAllocation = { costCenterId: string; percentage: number };
export type InvoiceLine = { itemId: string; variantId?: string; q: number; p: number; cost: number; description?: string; unit?: string; unitId?: string; unitFactor?: number; unitBarcode?: string; discount?: number; discountType?: "p" | "v"; taxId?: string; taxRate?: number; taxIncluded?: boolean; branchId?: string };
export type InvoiceDoc = {
  id: string; code?: string; name: string; partyId: string; branchId?: string; cart: InvoiceLine[]; disc: number; total: number;
  refId: string | null; sellerId: string | null; pay: number | null; paidAmount?: number; reason?: string; quoteId?: string;
  salesAccountCode?: string; accountingDiscountEnabled?: boolean; costCenterAllocations?: CostCenterAllocation[];
  shiftId?: string; cashier?: string; discountApprovedBy?: string; shippingFee?: number;
  date: string; hour: number; createdAt: string;
  paymentParts?: PaymentPart[];
  sourceSystem?: string;
  bookingId?: string;
  /** Subscription/service invoice total that does not require an inventory item line. */
  subscriptionOnly?: boolean;
  serviceAmount?: number;
  marketerId?: string | null;
  marketerName?: string | null;
  deliveryOrderId?: string;
  taxAmount?: number;
  taxIncludedAmount?: number;
  invoiceDiscountAmount?: number;
  settlementAmount?: number;
  dueDate?: string;
  notes?: string;
  attachments?: Array<{ name: string; type: string; size: number; dataUrl: string }>;
  createdBy?: string;
  createdByUserId?: string;
  draftId?: string;
  purchaseOrderId?: string;
  returnDueOffset?: number;
  status?: "active" | "cancelled";
  deletedAt?: string;
  deletedBy?: string;
  originalName?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  replacedByInvoiceId?: string;
  supersedesInvoiceId?: string;
  correctionReason?: string;
  customData?: Record<string, string>;
};
export type InvoiceDraft = { id: string; name: "المبيعات" | "المشتريات" | "مرتجع مبيعات" | "مرتجع مشتريات"; code: string; partyId: string; branchId: string; cart: InvoiceLine[]; disc: number; salesAccountCode?: string; accountingDiscountEnabled?: boolean; invoiceDiscountAmount?: number; invoiceDiscountType?: "p" | "v"; settlementAmount?: number; shippingFee?: number; pay: number; paymentMode?: "full" | "partial" | "credit"; paymentParts?: PaymentPart[]; date: string; dueDate?: string; notes?: string; attachments: Array<{ name: string; type: string; size: number; dataUrl: string }>; refId?: string | null; sellerId?: string | null; marketerId?: string; reason?: string; warehouseMode?: "single" | "per-item"; updatedAt: string; customData?: Record<string, string>; costCenterAllocations?: CostCenterAllocation[] };
export type PurchaseOrderLine = { itemId: string; variantId?: string; description: string; quantity: number; price: number; discount: number; discountType: "p" | "v"; tax: number; taxId?: string; taxIncluded?: boolean; total: number };
export type PurchaseOrder = { id: string; code: string; partyId: string; branchId: string; date: string; lines: PurchaseOrderLine[]; subtotal: number; invoiceDiscount: number; invoiceDiscountType: "p" | "v"; total: number; notes: string; attachments: Array<{ name: string; type: string; size: number; dataUrl: string }>; customData?: Record<string, string>; status: "طلب شراء" | "أمر شراء" | "مرفوض" | "مستلم"; approvalStatus?: "معلق" | "معتمد" | "مرفوض"; approvalBy?: string; approvalAt?: string; approvalNote?: string; convertedInvoiceId?: string; createdAt: string };
export type SalesQuote = {
  id: string; code: string; partyId: string; branchId: string; cart: InvoiceLine[]; disc: number; total: number;
  date: string; validUntil?: string; notes?: string;
  status: "مفتوح" | "أمر بيع" | "محول إلى فاتورة" | "ملغي";
  invoiceRef?: string; discountApprovedBy?: string; createdAt: string; updatedAt?: string; createdBy?: string;
  invoiceDiscountAmount?: number; taxAmount?: number; taxIncludedAmount?: number;
  warehouseMode?: "single" | "per-item";
  attachments?: Array<{ name: string; type: string; size: number; dataUrl: string }>;
  customData?: Record<string, string>;
};
export type CRMActivity = { id: string; type: "اتصال" | "اجتماع" | "بريد" | "ملاحظة"; date: string; text: string; user: string };
export type CRMLead = {
  id: string; name: string; company: string; phone: string; email: string; source: string;
  stage: "جديدة" | "تم التواصل" | "مؤهلة" | "عرض سعر" | "تفاوض" | "تم كسبها" | "مفقودة";
  owner: string; expectedValue: number; nextFollowUp: string; notes: string; activities: CRMActivity[];
  partyId?: string; createdAt: string; updatedAt: string;
};
export type ERPProject = {
  id: string; code: string; name: string; clientId?: string; manager: string; description: string;
  startDate: string; dueDate: string; budget: number; status: "مخطط" | "نشط" | "متوقف" | "مكتمل" | "ملغي";
  createdAt: string; updatedAt: string;
};
export type ERPTaskComment = { id: string; text: string; user: string; createdAt: string };
export type ERPTask = {
  id: string; projectId: string; title: string; description: string; assignee: string;
  priority: "منخفضة" | "متوسطة" | "عالية" | "عاجلة";
  status: "جديدة" | "قيد التنفيذ" | "بانتظار" | "مكتملة" | "ملغاة";
  startDate: string; dueDate: string; estimateHours: number; actualHours: number;
  comments: ERPTaskComment[]; createdAt: string; updatedAt: string;
};
export type DeliveryOrder = { id: string; code: string; partyId: string; phone: string; address: string; branchId: string; lines: InvoiceLine[]; shippingFee: number; discountTotal?: number; total: number; sourceSystem?: string; status: "جديد" | "قيد التجهيز" | "خرج للشحن" | "تم التسليم" | "ملغي"; invoiceId?: string; company: string; trackingNo: string; notes: string; createdAt: string; };
export type ClothingPromotion = { id: string; name: string; kind: "p" | "v"; value: number; target: "all" | "category" | "item"; targetId: string; startsAt: string; endsAt: string; active: boolean; sourceSystem?: string; };
export type CapitalMovement = { id: string; date: string; kind: "إضافة" | "سحب"; amount: number; account: AccountIndex; note: string; branchId?: string; sourceSystem?: string; };
export type CashierShift = {
  id: string; code?: string; cashier: string; branchId: string; openingCash: number; openedAt: string;
  status: "مفتوحة" | "مغلقة"; closedAt?: string; closingCash?: number;
  cashierEmployeeId?: string; cashierSellerId?: string;
  expectedCash?: number; variance?: number; notes?: string;
  deviceId?: string; deviceName?: string; deviceMode?: "custody" | "drawer"; posTreasuryId?: string; posTreasuryName?: string;
  openingTreasuryId?: string; openingTreasuryName?: string;
  settlements?: Array<{ treasuryId: string; treasuryName: string; amount: number }>;
  cashMovements?: Array<{ id: string; kind: "استلام نقدي" | "تسليم نقدي"; amount: number; note: string; treasuryId?: string; treasuryName?: string; createdAt: string }>;
  drawerCarryForward?: number;
  settledAt?: string;
};
export type ApprovalRequest = {
  id: string; kind: "مصروف"; category: string; amount: number; account: AccountIndex; note: string;
  requestedBy: string; requestedAt: string; status: "معلق" | "معتمد" | "مرفوض";
  branchId?: string;
  expense?: Partial<ExpenseEntry> & { generalAccountSelection?: boolean };
  decidedBy?: string; decidedAt?: string; decisionNote?: string; expenseId?: string;
};
export type Voucher = { id: string; code?: string; type: string; partyId: string; branchId?: string; shiftId?: string; parts: number[]; paymentLines?: PaymentPart[]; note: string; date: string; allocations?: Array<{ invoiceId: string; amount: number }>; attachments?: PartyAttachment[]; paymentMethodId?: string; methodName?: string; treasuryId?: string; treasuryName?: string; createdBy?: string; createdAt?: string; cancelledAt?: string; cancelledBy?: string; off?: boolean };
export type LedgerEntry = { id: string; a: AccountIndex; amount: number; date: string; text: string; branchId?: string; treasuryId?: string };
export type CheckRecord = {
  id: string; no: string; partyId: string; branchId?: string; amount: number; due: string;
  status: "منتظر" | "قيد التجهيز" | "تم الإيداع" | "تم التسليم" | "تم التحصيل" | "تم الصرف" | "مرتد" | "ملغي";
  direction: "in" | "out"; treasuryId?: string; treasuryName?: string; issueDate?: string;
  settledAt?: string; settledAccount?: number; statusHistory?: Array<{ status: string; date: string; note?: string }>;
};
export type BankMatch = { id: string; date: string; statement: number; book: number; treasuryId?: string; treasuryName?: string };
export type StockMovement = { id: string; date: string; type: string; itemId: string; variantId?: string; branchId: string; quantity: number; unitCost: number; note: string; sourceDocumentId?: string };
export type PartyMovement = { id: string; date: string; partyId: string; branchId?: string; type: string; amount: number; after: number };
export type BusinessPartner = { id: string; name: string; phone?: string; branchId: string; notes?: string; createdAt: string; updatedAt?: string; off?: boolean };
export type BusinessPartnerMovementLine = { itemId: string; itemName: string; variantId?: string; variantLabel?: string; quantity: number; unitCost: number; quantityAfter?: number };
export type BusinessPartnerMovement = {
  id: string; partnerId: string; date: string; branchId: string;
  kind: "بضاعة واردة" | "بضاعة صادرة" | "رصيد افتتاحي لدى الشريك" | "رصيد افتتاحي نقدي" | "أموال واردة" | "أموال صادرة" | "سداد مورد بواسطة الشريك";
  amount?: number; account?: AccountIndex; supplierPartyId?: string; supplierName?: string; supplierInvoiceRef?: string; lines?: BusinessPartnerMovementLine[];
  note: string; attachments?: PartyAttachment[]; moneyBalanceAfter?: number; createdBy?: string; createdAt: string;
};
export type ExpenseEntry = { id: string; code?: string; branchId?: string; shiftId?: string; date: string; kind: "مصروف" | "إيراد"; category: string; amount: number; account: AccountIndex; note: string; payer?: string; paymentMethod?: string; createdBy?: string; accountCode?: string; taxRate?: number; taxAmount?: number; total?: number; treasuryId?: string; treasuryName?: string; costCenterId?: string; costCenterAllocations?: CostCenterAllocation[]; attachments?: PartyAttachment[]; cancelledAt?: string; cancelledBy?: string };
export type StockMove = { id: string; name: string; text: string; date: string; code?: string; note?: string; fromBranchId?: string; toBranchId?: string; status?: "بانتظار الموافقة" | "تمت" | "مرفوضة"; approvedBy?: string[]; approvalNote?: string; lines?: Array<{ itemId: string; itemName: string; variantId?: string; variantLabel?: string; quantity: number }>; attachments?: Array<{ name: string; type: string; size: number; dataUrl: string }> };
export type ShopUser = {
  id: string; n: string; user: string; branchId: string; phone: string; email: string;
  role: string; employeeId?: string; employeeStatusDisabled?: boolean; branchIds?: string[]; type?: "مستخدم" | "موظف"; pages?: Record<string, boolean>; off?: boolean;
};
export type Seller = { id: string; n: string; code: string; branchId: string; user: string; employeeId?: string; payrollToEmployee?: boolean; rate: number; off?: boolean };
export type StockCount = { branchId: string; start: Record<string, number>; baseline?: Record<string, number>; counted: Record<string, number>; openedAt: string; date?: string; time?: string; description?: string; counterpartAccountCode?: string };
export type StockRequest = { id: string; code?: string; branchId: string; type: "استلام" | "صرف"; source: string; note: string; date: string; requestedBy?: string; decidedBy?: string; decidedAt?: string; decisionNote?: string; approvedBy?: string; approvedAt?: string; sourceDocumentId?: string; transferId?: string; transferLeg?: "issue" | "receive"; counterpartAccountCode?: string; journalEntryId?: string; totalCost?: number; manual?: boolean; cancelledAt?: string; cancelledBy?: string; lines: Array<{ itemId: string; variantId?: string; unitId?: string; unit?: string; quantity: number; approvedQuantity?: number; unitCost?: number; baseQuantity?: number }>; storekeeperIds?: string[]; status: "في انتظار الإذن" | "تمت الموافقة جزئياً" | "تمت" | "مرفوضة" | "ملغاة" };

export type FinanceAccount = { code: string; name: string; parent: string; branchId?: string; active: boolean };
export type JournalLine = { account: string; note: string; debit: number; credit: number; costCenterId?: string; costCenterAllocations?: CostCenterAllocation[] };
export type JournalEntry = { id: string; no: string; date: string; branchId?: string; description: string; source: string; lines: JournalLine[]; total: number; status: "معلق" | "تمت" | "مرفوض"; createdAt: string; requestedBy?: string; decidedBy?: string; decidedAt?: string; decisionNote?: string; sourceDocumentId?: string; sourceDocumentType?: "invoice"; autoGenerated?: boolean; reversalOf?: string };
export type FinanceTreasury = { id: string; name: string; code: string; type: "cash" | "bank" | "wallet"; category?: "cash" | "bank" | "wallet" | "employee" | "pos"; branchId: string; branchIds?: string[]; receive: boolean; issue: boolean; active: boolean };
export type CostCenter = { id: string; code: string; name: string; parentId?: string; active: boolean };
export type AccountingPeriod = { id: string; name: string; date: string; closedAt: string; closingEntryId?: string; status?: "closed" | "reopened"; reopenedAt?: string; reopenedBy?: string };

export type HRMSRecord = {
  id: string; employeeId?: string; status?: string; net?: number; month?: string; amount?: number;
  code?: string; username?: string; name?: string; nationalId?: string; phone?: string; email?: string;
  department?: string; jobTitle?: string; branchId?: string; hireDate?: string; contractType?: string; contractEnd?: string; basicSalary?: number;
  isSeller?: boolean; commissionRate?: number; commissionToPayroll?: boolean; userId?: string; payrollId?: string;
  date?: string; checkIn?: string; checkOut?: string; lateMinutes?: number; type?: string; from?: string; to?: string; days?: number | string[]; reason?: string;
  basic?: number; allowances?: number; deductions?: number; installments?: number; monthly?: number; paid?: number; remaining?: number;
  start?: string; end?: string; graceMinutes?: number; shiftSalary?: number; weeklyDaysCount?: number; monthlyDaysCount?: number; kind?: string; interviewDate?: string; stage?: string; score?: number; evaluator?: string; notes?: string;
  paymentAccount?: number; paymentMethod?: string; autoPayrollDeduct?: string; installmentAmount?: number;
  repayments?: Array<{ id: string; date: string; amount: number; account: number; method: string; note?: string; source?: string; payrollId?: string }>;
  loanDeductions?: Array<{ loanId: string; amount: number }>; gross?: number; paidAmount?: number; payments?: Array<{ id: string; amount: number; account: number; method?: string; date?: string; journalId?: string }>;
  salaryItems?: Array<{ id?: string; name: string; kind: "earning" | "deduction"; calculationType?: "fixed" | "percentage"; amount: number; accountCode?: string; source?: string }>;
  contractNo?: string; runCriteria?: string; runBranch?: string; runDepartment?: string; halfDay?: boolean;
  durationMonths?: number; startDate?: string; endDate?: string; firstInstallmentDate?: string; autoRenew?: string; annualLeaveDays?: number; deductAnnualBalance?: string;
  runId?: string; runName?: string; dueDate?: string; attachments?: PartyAttachment[]; leavePolicy?: string; description?: string;
  [key: string]: unknown;
};

export const MAX_USER_NOTE_IMAGE_BYTES = 400 * 1024;
export const MAX_USER_NOTE_IMAGES_BYTES = 2 * 1024 * 1024;

export type UserNote = {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  backgroundColor: string;
  images: Array<{ id: string; name: string; dataUrl: string }>;
  createdAt: string;
  updatedAt: string;
};

export type PhoneContact={id:string;ownerId:string;name:string;phone:string;additionalPhones:string[];company:string;email:string;address:string;notes:string;category:string;createdAt:string;updatedAt:string};
export type BusinessSystems = Record<string, Record<string, Array<Record<string, unknown>>>>;

export type ShopSnapshot = {
  version: number;
  // The active business domain travels with a complete snapshot replacement.
  businessDomainKey?: string;
  businessDomainName?: string;
  businessStoreName?: string;
  businessSpecialization?: string;
  name: string;
  balances: number[];
  week: number[];
  buy: number;
  exp: number;
  branches: Branch[];
  categories: string[];
  categoryParents?: Record<string, string>;
  stockRequests: StockRequest[];
  items: ShopItem[];
  parties: Party[];
  docs: InvoiceDoc[];
  invoiceDrafts: InvoiceDraft[];
  quotes: SalesQuote[];
  crmLeads: CRMLead[];
  projects: ERPProject[];
  projectTasks: ERPTask[];
  cashierShifts: CashierShift[];
  deliveryOrders: DeliveryOrder[];
  clothingPromotions: ClothingPromotion[];
  capitalMovements: CapitalMovement[];
  approvals: ApprovalRequest[];
  purchaseOrders: PurchaseOrder[];
  financeAccounts: FinanceAccount[];
  journalEntries: JournalEntry[];
  treasuries: FinanceTreasury[];
  costCenters: CostCenter[];
  accountingPeriods: AccountingPeriod[];
  vouchers: Voucher[];
  ledger: LedgerEntry[];
  checks: CheckRecord[];
  matches: BankMatch[];
  stockLog: StockMovement[];
  partyLog: PartyMovement[];
  businessPartners: BusinessPartner[];
  partnerMovements: BusinessPartnerMovement[];
  expenses: ExpenseEntry[];
  moves: StockMove[];
  users: ShopUser[];
  notes: UserNote[];
  contacts: PhoneContact[];
  sellers: Seller[];
  businessSystems: BusinessSystems;
  hrms: {
    employees: HRMSRecord[];
    attendance: HRMSRecord[];
    leaves: HRMSRecord[];
    payroll: HRMSRecord[];
    loans: HRMSRecord[];
    shifts: HRMSRecord[];
    rewards: HRMSRecord[];
    applicants: HRMSRecord[];
    evaluations: HRMSRecord[];
    contracts: HRMSRecord[];
  };
  systemSettings: {
    roles: Array<{ id: string; name: string; permissions: Record<string, { add: boolean; view: boolean; edit: boolean; delete: boolean; scope?: "الكل" | "الخاص به فقط"; viewPurchaseCost?: boolean }>; pages?: Record<string, boolean> }>;
    partnerLists: string[];
    productLists: string[];
    generalTemplates: Array<{ id: string; name: string; base: string; language?: string; paperSize?: string; orientation?: string; footerText?: string; signatureLeft?: string; signatureRight?: string; stampDataUrl?: string }>;
    invoiceTemplates: Array<{ id: string; name: string; base: string; branchId?: string; language?: string; paperSize?: string; orientation?: string; accentColor?: string; footerText?: string; customContent?: string; showCompany?: boolean; showTaxNumbers?: boolean; showDiscount?: boolean; showNotes?: boolean; showJournal?: boolean }>;
    preferences?: Record<string, unknown>;
  };
  openedBranches: string[];
  counts: StockCount[];
  transactions: Array<{
    id: string; type: string; note: string; account: number; amount: number; createdAt: string;
    branchId?: string; treasuryId?: string; treasuryName?: string; financial?: boolean; sourceDocumentId?: string; status?: string;
  }>;
  receivables: number;
  payables: number;
  lowStockCount: number;
};

export type ShopOperation = {
  id: string;
  type: string;
  payload?: Record<string, unknown>;
  createdAt: string;
  baseVersion?: number;
  // Legacy quick-entry fields remain accepted during migration.
  note?: string;
  amount?: number;
  account?: number;
  name?: string;
};

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
};
const nowIso = () => new Date().toISOString();

export function createDefaultSnapshot(): ShopSnapshot {
  return {
    version: 1,
    name: "السيستم",
    balances: [0, 0, 0],
    week: [0, 0, 0, 0, 0, 0, 0],
    buy: 0,
    exp: 0,
    branches: [
      { id: "branch-main", key: "main", n: "الفرع الرئيسي", primary: true }
    ],
    categories: [],
    categoryParents: {},
    stockRequests: [],
    items: [],
    parties: [
      { id: "party-cash", n: "عميل نقدي", phone: "", c: 1, bal: 0 },
      { id: "party-supplier-cash", n: "مورد نقدي", phone: "", c: 0, bal: 0 }
    ],
    docs: [],
    invoiceDrafts: [],
    quotes: [],
    crmLeads: [],
    projects: [],
    projectTasks: [],
    cashierShifts: [],
    deliveryOrders: [],
    clothingPromotions: [],
    capitalMovements: [],
    approvals: [],
    purchaseOrders: [],
    financeAccounts: [
      { code: "1", name: "الأصول", parent: "", active: true },
      { code: "11", name: "النقدية وما في حكمها", parent: "1", active: true },
      { code: "1101", name: "الخزنة الرئيسية", parent: "11", active: true },
      { code: "1102", name: "البنوك", parent: "11", active: true },
      { code: "1103", name: "المحافظ الإلكترونية", parent: "11", active: true },
      { code: "12", name: "المخزون والمدينون والأوراق التجارية", parent: "1", active: true },
      { code: "1201", name: "المخزون", parent: "12", active: true },
      { code: "1202", name: "العملاء", parent: "12", active: true },
      { code: "1203", name: "سلف الموظفين", parent: "12", active: true },
      { code: "1204", name: "ضريبة القيمة المضافة المدفوعة", parent: "12", active: true },
      { code: "1205", name: "أوراق القبض", parent: "12", active: true },
      { code: "1206", name: "شيكات تحت التحصيل", parent: "12", active: true },
      { code: "2", name: "الخصوم", parent: "", active: true },
      { code: "21", name: "الموردون والأوراق التجارية", parent: "2", active: true },
      { code: "2101", name: "الموردون", parent: "21", active: true },
      { code: "2102", name: "رواتب وأجور مستحقة", parent: "21", active: true },
      { code: "2103", name: "أوراق الدفع", parent: "21", active: true },
      { code: "2104", name: "استقطاعات رواتب مستحقة", parent: "21", active: true },
      { code: "22", name: "الضرائب والالتزامات الحكومية", parent: "2", active: true },
      { code: "2201", name: "ضريبة القيمة المضافة المستحقة", parent: "22", active: true },
      { code: "3", name: "حقوق الملكية", parent: "", active: true },
      { code: "31", name: "رأس المال", parent: "3", active: true },
      { code: "3101", name: "رأس المال المدفوع", parent: "31", active: true },
      { code: "32", name: "الأرباح المحتجزة والمرحلة", parent: "3", active: true },
      { code: "3201", name: "الأرباح المرحلة", parent: "32", active: true },
      { code: "4", name: "الإيرادات", parent: "", active: true },
      { code: "41", name: "إيرادات النشاط", parent: "4", active: true },
      { code: "4101", name: "مبيعات البضائع", parent: "41", active: true },
      { code: "4102", name: "مرتجعات المبيعات", parent: "41", active: true },
      { code: "4103", name: "إيرادات أخرى", parent: "41", active: true },
      { code: "5", name: "المصروفات", parent: "", active: true },
      { code: "51", name: "مصروفات التشغيل", parent: "5", active: true },
      { code: "5101", name: "مصروفات عامة", parent: "51", active: true },
      { code: "52", name: "تكلفة المبيعات", parent: "5", active: true },
      { code: "5201", name: "تكلفة البضاعة المباعة", parent: "52", active: true },
      { code: "53", name: "مصروفات إدارية وعمومية", parent: "5", active: true },
      { code: "5300", name: "الإيجار", parent: "53", active: true },
      { code: "5301", name: "الكهرباء", parent: "53", active: true },
      { code: "5302", name: "الهاتف والإنترنت", parent: "53", active: true },
      { code: "5303", name: "الصيانة", parent: "53", active: true },
      { code: "5304", name: "المياه", parent: "53", active: true },
      { code: "5305", name: "المصاريف الحكومية", parent: "53", active: true },
      { code: "5306", name: "غداء الموظفين", parent: "53", active: true },
      { code: "5307", name: "عشاء الموظفين", parent: "53", active: true },
      { code: "5308", name: "انتقالات إدارية", parent: "53", active: true },
      { code: "5309", name: "مصروف الرواتب والأجور", parent: "53", active: true },
      { code: "54", name: "مصروفات أخرى", parent: "5", active: true },
      { code: "5401", name: "مصروفات متنوعة", parent: "54", active: true }
    ],
    journalEntries: [],
    treasuries: [{ id: "treasury-main", name: "الخزنة الرئيسية", code: "1101", type: "cash", branchId: "branch-main", receive: true, issue: true, active: true }],
    costCenters: [],
    accountingPeriods: [],
    vouchers: [],
    ledger: [],
    checks: [],
    matches: [],
    stockLog: [],
    partyLog: [],
    businessPartners: [],
    partnerMovements: [],
    expenses: [],
    moves: [],
    users: [],
    notes: [],
    contacts: [],
    sellers: [],
    businessSystems: {},
    hrms: { employees: [], attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [], contracts: [] },
    systemSettings: {
      roles: [{ id: "role-default", name: "الدور الوظيفي", permissions: {} }, { id: "role-manager", name: "المدير", permissions: {} }, { id: "role-hr-manager", name: "مدير الموارد البشرية", permissions: {} }, { id: "role-accounting", name: "المحاسبة", permissions: {} }, { id: "role-employee", name: "موظف", permissions: {} }],
      partnerLists: ["قائمة العملاء والموردين", "قائمة العملاء والموردين الافتراضية"],
      productLists: ["قائمة المنتجات", "قائمة المنتجات الافتراضية"],
      generalTemplates: [{ id: "general-ar", name: "قالب عام عربي", base: "قالب عام عربي", language: "العربية" }],
      invoiceTemplates: [{ id: "inv-ar-1", name: "قالب فاتورة 1 عربي", base: "قالب فاتورة 1 عربي" }, { id: "inv-ar-2", name: "قالب فاتورة 2 عربي", base: "قالب فاتورة 2 عربي" }, { id: "inv-thermal", name: "قالب 4 - قائمة حرارية", base: "قالب 4 - قائمة حرارية" }],
      preferences: {}
    },
    openedBranches: [],
    counts: [],
    transactions: [],
    receivables: 0,
    payables: 0,
    lowStockCount: 0
  };
}

function normaliseBusinessSystems(value: unknown): BusinessSystems {
  const result: BusinessSystems = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  for (const [systemKey, rawSystem] of Object.entries(value as Record<string, unknown>)) {
    if (!rawSystem || typeof rawSystem !== "object" || Array.isArray(rawSystem)) continue;
    const modules: Record<string, Array<Record<string, unknown>>> = {};
    for (const [moduleKey, rawRows] of Object.entries(rawSystem as Record<string, unknown>)) {
      if (!Array.isArray(rawRows)) continue;
      modules[moduleKey] = rawRows
        .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && !Array.isArray(row))
        .map((row) => ({ ...row }));
    }
    if (Object.keys(modules).length) result[systemKey] = modules;
  }
  return result;
}

function migrateBusinessSystems(topLevel: unknown, legacyPreferencesValue: unknown): BusinessSystems {
  const current = normaliseBusinessSystems(topLevel);
  const legacy = normaliseBusinessSystems(legacyPreferencesValue);
  // Preserve the new top-level copy when both formats exist. Older clients
  // can still contribute modules that have not yet been migrated.
  for (const [systemKey, modules] of Object.entries(legacy)) {
    current[systemKey] ||= {};
    for (const [moduleKey, rows] of Object.entries(modules)) {
      if (!Object.prototype.hasOwnProperty.call(current[systemKey], moduleKey)) {
        current[systemKey][moduleKey] = rows;
      }
    }
  }
  return current;
}

export function getBranchProductList(snapshot: ShopSnapshot, branchId?: string): string {
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const primary = activeBranches.find((branch) => branch.primary) || activeBranches[0];
  const selected = activeBranches.find((branch) => branch.id === branchId) || primary;
  return String(selected?.productList || primary?.productList || snapshot.systemSettings.productLists?.[0] || "");
}

export function getBranchPartnerList(snapshot: ShopSnapshot, branchId?: string): string {
  const activeBranches = snapshot.branches.filter((branch) => !branch.off);
  const primary = activeBranches.find((branch) => branch.primary) || activeBranches[0];
  const selected = activeBranches.find((branch) => branch.id === branchId) || primary;
  return String(selected?.partnerList || primary?.partnerList || snapshot.systemSettings.partnerLists?.[0] || "");
}

export function isItemAvailableInBranch(snapshot: ShopSnapshot, item: ShopItem, branchId?: string): boolean {
  const targetList = getBranchProductList(snapshot, branchId);
  if (!targetList) return true;
  const defaultList = String(snapshot.branches.find((branch) => branch.primary && !branch.off)?.productList || snapshot.systemSettings.productLists?.[0] || "");
  const itemList = String(item.productList || defaultList);
  return itemList === targetList;
}

export function isPartyAvailableInBranch(snapshot: ShopSnapshot, party: Party, branchId?: string): boolean {
  const targetList = getBranchPartnerList(snapshot, branchId);
  if (!targetList) return true;
  const defaultList = String(snapshot.branches.find((branch) => branch.primary && !branch.off)?.partnerList || snapshot.systemSettings.partnerLists?.[0] || "");
  const partyList = String(party.partnerList || defaultList);
  return partyList === targetList;
}

export function getPartyBranchBalance(snapshot: ShopSnapshot, party: Party, branchId?: string): number {
  const selectedBranch = String(branchId || party.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id || "");
  if (party.balancesByBranch && Object.prototype.hasOwnProperty.call(party.balancesByBranch, selectedBranch)) return Number(party.balancesByBranch[selectedBranch] || 0);
  const legacyBranch = String(party.branchId || snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || "");
  return selectedBranch === legacyBranch ? Number(party.bal || 0) : 0;
}

export function normaliseSnapshot(value: Partial<ShopSnapshot> | null | undefined): ShopSnapshot {
  const base = createDefaultSnapshot();
  if (!value) return base;
  const merged = { ...base, ...value } as ShopSnapshot;
  merged.balances = Array.isArray(value.balances) ? value.balances : [0, 0, 0];
  merged.week = Array.isArray(value.week) ? value.week : [0, 0, 0, 0, 0, 0, 0];
  merged.branches = Array.isArray(value.branches) ? value.branches : base.branches.slice(0, 1);
  merged.items = Array.isArray(value.items) ? value.items : [];
  const storedCategories = Array.isArray(value.categories) ? value.categories : [];
  merged.categories = Array.from(new Set([
    ...storedCategories,
    ...merged.items.map((item) => String(item.cat || "").trim())
  ].map((category) => String(category).trim()).filter(Boolean)));
  const rawCategoryParents = value.categoryParents && typeof value.categoryParents === "object" ? value.categoryParents as Record<string, unknown> : {};
  const categoryParents: Record<string, string> = {};
  Object.entries(rawCategoryParents).forEach(([childValue, parentValue]) => {
    const child = String(childValue).trim();
    const parent = String(parentValue || "").trim();
    if (child && parent && merged.categories.includes(child) && merged.categories.includes(parent) && child !== parent) categoryParents[child] = parent;
  });
  merged.categoryParents = categoryParents;
  merged.stockRequests = Array.isArray(value.stockRequests) ? value.stockRequests : [];
  const legacyPrimaryBranchId = merged.branches.find((branch) => branch.primary && !branch.off)?.id || merged.branches.find((branch) => !branch.off)?.id || "";
  merged.parties = Array.isArray(value.parties) ? value.parties.map((party) => {
    const balancesByBranch = party.balancesByBranch && typeof party.balancesByBranch === "object"
      ? Object.fromEntries(Object.entries(party.balancesByBranch).map(([branchId, balance]) => [branchId, Number(balance) || 0]))
      : undefined;
    const resolvedBalances = balancesByBranch && Object.keys(balancesByBranch).length
      ? balancesByBranch
      : { [String(party.branchId || legacyPrimaryBranchId)]: Number(party.bal || 0) };
    return {
      ...party,
      balancesByBranch: resolvedBalances,
      bal: Math.round(Object.values(resolvedBalances).reduce((sum, balance) => sum + Number(balance || 0), 0) * 100) / 100,
      contacts: Array.isArray(party.contacts) ? party.contacts : [],
      attachments: Array.isArray(party.attachments) ? party.attachments : []
    };
  }) : base.parties;
  merged.docs = Array.isArray(value.docs) ? value.docs : [];
  merged.invoiceDrafts = Array.isArray(value.invoiceDrafts) ? value.invoiceDrafts : [];
  merged.quotes = Array.isArray(value.quotes) ? value.quotes.map((quote) => ({
    ...quote,
    attachments: Array.isArray(quote.attachments) ? quote.attachments : []
  })) : [];
  merged.crmLeads = Array.isArray(value.crmLeads) ? value.crmLeads.map((lead) => ({ ...lead, activities: Array.isArray(lead.activities) ? lead.activities : [] })) : [];
  merged.projects = Array.isArray(value.projects) ? value.projects : [];
  merged.projectTasks = Array.isArray(value.projectTasks) ? value.projectTasks.map((task) => ({ ...task, comments: Array.isArray(task.comments) ? task.comments : [] })) : [];
  merged.cashierShifts = Array.isArray(value.cashierShifts) ? value.cashierShifts : [];
  merged.deliveryOrders = Array.isArray(value.deliveryOrders) ? value.deliveryOrders : [];
  merged.clothingPromotions = Array.isArray(value.clothingPromotions) ? value.clothingPromotions : [];
  merged.capitalMovements = Array.isArray(value.capitalMovements) ? value.capitalMovements : [];
  merged.approvals = Array.isArray(value.approvals) ? value.approvals : [];
  if (Array.isArray(value.financeAccounts)) {
    const savedByCode = new Map<string, FinanceAccount>(value.financeAccounts.map((account) => [String(account.code), account] as const));
    const defaultCodes = new Set(base.financeAccounts.map((account) => account.code));
    merged.financeAccounts = [
      ...base.financeAccounts.map((account) => savedByCode.get(account.code) || account),
      ...value.financeAccounts.filter((account) => !defaultCodes.has(String(account.code)))
    ];
  } else merged.financeAccounts = base.financeAccounts;
  merged.journalEntries = Array.isArray(value.journalEntries) ? value.journalEntries : [];
  merged.treasuries = Array.isArray(value.treasuries) && value.treasuries.length ? value.treasuries : base.treasuries;
  merged.costCenters = Array.isArray(value.costCenters) ? value.costCenters : [];
  merged.accountingPeriods = Array.isArray(value.accountingPeriods) ? value.accountingPeriods : [];
  merged.vouchers = Array.isArray(value.vouchers) ? value.vouchers : [];
  merged.ledger = Array.isArray(value.ledger) ? value.ledger : base.ledger;
  merged.checks = Array.isArray(value.checks) ? value.checks : [];
  merged.matches = Array.isArray(value.matches) ? value.matches : [];
  merged.stockLog = Array.isArray(value.stockLog) ? value.stockLog : [];
  merged.partyLog = Array.isArray(value.partyLog) ? value.partyLog : [];
  merged.businessPartners = Array.isArray(value.businessPartners) ? value.businessPartners : [];
  merged.partnerMovements = Array.isArray(value.partnerMovements) ? value.partnerMovements : [];
  merged.expenses = Array.isArray(value.expenses) ? value.expenses : [];
  merged.moves = Array.isArray(value.moves) ? value.moves : [];
  merged.users = Array.isArray(value.users) ? value.users : [];
  merged.notes = Array.isArray(value.notes) ? value.notes.filter((note) => note && typeof note.id === "string" && typeof note.ownerId === "string" && Array.isArray(note.images)) : [];
  merged.contacts = Array.isArray(value.contacts) ? value.contacts.filter((c)=>c&&typeof c.id==="string"&&typeof c.ownerId==="string"&&typeof c.name==="string"&&typeof c.phone==="string").map((c)=>({...c,ownerId:String(c.ownerId).trim().toLowerCase().slice(0,120),additionalPhones:Array.isArray(c.additionalPhones)?c.additionalPhones.filter((p)=>typeof p==="string").slice(0,10):[],company:String(c.company||""),email:String(c.email||""),address:String(c.address||""),notes:String(c.notes||""),category:String(c.category||"أخرى"),createdAt:String(c.createdAt||""),updatedAt:String(c.updatedAt||"")})):[];
  merged.sellers = Array.isArray(value.sellers) ? value.sellers : [];
  const emptyHrms = { employees: [], attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [], contracts: [] };
  merged.hrms = value.hrms && typeof value.hrms === "object" ? { ...emptyHrms, ...value.hrms } : emptyHrms;
  merged.systemSettings = value.systemSettings && typeof value.systemSettings === "object"
    ? { ...base.systemSettings, ...value.systemSettings,
        roles: Array.isArray(value.systemSettings.roles) ? [...value.systemSettings.roles, ...base.systemSettings.roles.filter((role) => !value.systemSettings!.roles!.some((existing) => existing.name === role.name))] : base.systemSettings.roles,
        partnerLists: Array.isArray(value.systemSettings.partnerLists) ? value.systemSettings.partnerLists : base.systemSettings.partnerLists,
        productLists: Array.isArray(value.systemSettings.productLists) ? value.systemSettings.productLists : base.systemSettings.productLists,
        generalTemplates: Array.isArray(value.systemSettings.generalTemplates) ? value.systemSettings.generalTemplates : base.systemSettings.generalTemplates,
        invoiceTemplates: Array.isArray(value.systemSettings.invoiceTemplates) ? value.systemSettings.invoiceTemplates : base.systemSettings.invoiceTemplates,
        preferences: value.systemSettings.preferences && typeof value.systemSettings.preferences === "object" ? value.systemSettings.preferences : {} }
    : base.systemSettings;
  const legacyBusinessSystems = merged.systemSettings.preferences?.businessSystems;
  merged.businessSystems = migrateBusinessSystems(value.businessSystems, legacyBusinessSystems);
  const cleanPreferences = { ...(merged.systemSettings.preferences || {}) };
  delete cleanPreferences.businessSystems;
  merged.systemSettings = { ...merged.systemSettings, preferences: cleanPreferences };
  merged.openedBranches = Array.isArray(value.openedBranches) ? value.openedBranches : [];
  merged.counts = Array.isArray(value.counts) ? value.counts : [];
  merged.transactions = Array.isArray(value.transactions) ? value.transactions : [];
  recalculate(merged);
  return merged;
}

function totalOf<T>(list: T[], selector: (value: T) => number): number {
  return list.reduce((sum, item) => sum + selector(item), 0);
}

function stockOf(item: ShopItem) {
  if (Array.isArray(item.variants) && item.variants.length) {
    return item.variants.filter((variant) => !variant.off).reduce((sum, variant) => sum + Object.values(variant.stock || {}).reduce((branchSum, value) => branchSum + Number(value || 0), 0), 0);
  }
  return Object.values(item.stock || {}).reduce((sum, value) => sum + Number(value || 0), 0);
}

function recalculate(state: ShopSnapshot) {
  state.receivables = totalOf(state.parties.filter((p) => p.c === 1 && !p.off), (p) => Math.max(Number(p.bal) || 0, 0));
  state.payables = totalOf(state.parties.filter((p) => p.c === 0 && !p.off), (p) => Math.max(Number(p.bal) || 0, 0));
  state.lowStockCount = state.items.reduce((count, item) => {
    if (item.off) return count;
    if (Array.isArray(item.variants) && item.variants.length) {
      return count + item.variants.filter((variant) => !variant.off && Object.values(variant.stock || {}).reduce((sum, value) => sum + Number(value || 0), 0) < Number(variant.min || 0)).length;
    }
    return count + (stockOf(item) < Number(item.min || 0) ? 1 : 0);
  }, 0);
  return state;
}

function addTransaction(state: ShopSnapshot, operation: ShopOperation, type: string, note: string, account: number, amount: number, createdAt = operation.createdAt || nowIso()) {
  const payload = operation.payload && typeof operation.payload === "object" ? operation.payload : {};
  const nested = [payload.invoice, payload.doc, payload.voucher, payload.expense, payload.entry, payload.record, payload.document, payload.treasury]
    .find((value) => value && typeof value === "object") as Record<string, unknown> | undefined;
  const paymentParts = [payload.paymentParts, payload.paymentLines, nested?.paymentParts, nested?.paymentLines]
    .find(Array.isArray) as Array<Record<string, unknown>> | undefined;
  const treasuryId = String(payload.treasuryId || payload.posTreasuryId || nested?.treasuryId || paymentParts?.find((part) => part.treasuryId)?.treasuryId || "");
  const treasury = state.treasuries.find((entry) => entry.id === treasuryId);
  const transactionDate = String(payload.date || nested?.date || createdAt || operation.createdAt || nowIso());
  const normalizedDate = /^\d{4}-\d{2}-\d{2}$/.test(transactionDate) ? transactionDate + "T12:00:00.000Z" : transactionDate;
  const operationalOnly = /(مخزني|مخزون|توالف|جرد|كمية)/.test(type);
  state.transactions.unshift({
    id: operation.id,
    type,
    note,
    account,
    amount,
    createdAt: normalizedDate,
    ...(operationBranchId(operation) ? { branchId: operationBranchId(operation) } : {}),
    ...(treasuryId ? { treasuryId } : {}),
    ...(treasury?.name || payload.treasuryName ? { treasuryName: String(treasury?.name || payload.treasuryName) } : {}),
    financial: !operationalOnly,
    ...(nested?.id || payload.documentId || payload.invoiceId || payload.voucherId ? { sourceDocumentId: String(nested?.id || payload.documentId || payload.invoiceId || payload.voucherId) } : {}),
    status: type.startsWith("إلغاء") ? "معكوسة" : "مسجلة"
  });
}

function operationBranchId(operation: ShopOperation): string | undefined {
  const payload = operation.payload && typeof operation.payload === "object" ? operation.payload as Record<string, unknown> : {};
  const nested = [payload.invoice, payload.doc, payload.document, payload.voucher, payload.expense, payload.entry, payload.record, payload.request, payload.branch, payload.partner, payload.movement]
    .find((value) => value && typeof value === "object") as Record<string, unknown> | undefined;
  const branchId = String(payload.branchId || nested?.branchId || "");
  return branchId || undefined;
}

function addLedger(state: ShopSnapshot, operation: ShopOperation, account: number, amount: number, text: string, date = today(), branchId?: string, treasuryId?: string) {
  if (!amount) return;
  state.ledger.unshift({
    id: operation.id + "-ledger-" + account,
    a: account as AccountIndex,
    amount,
    date,
    text,
    ...((branchId || operationBranchId(operation)) ? { branchId: branchId || operationBranchId(operation) } : {}),
    ...(treasuryId ? { treasuryId } : {})
  });
}

function ensureFinanceAccount(state: ShopSnapshot, code: string, name: string, parent: string) {
  const existing = state.financeAccounts.find((entry) => entry.code === code);
  if (existing) {
    if (!existing.active) throw new Error("الحساب المحاسبي " + code + " موقوف. فعّله قبل تنفيذ العملية.");
    return existing;
  }
  const created = { code, name, parent, active: true };
  state.financeAccounts.push(created);
  return created;
}

function isAccountingDateClosed(state: ShopSnapshot, date: string) {
  return state.accountingPeriods.some((period) => period.status !== "reopened" && date <= period.date);
}

function appendBalancedJournal(state: ShopSnapshot, entry: JournalEntry) {
  if (state.journalEntries.some((existing) => existing.id === entry.id)) return;
  const blockingPeriod = state.accountingPeriods
    .filter((period) => period.status !== "reopened" && entry.date <= period.date)
    .slice()
    .sort((left, right) => left.date.localeCompare(right.date))[0];
  if (blockingPeriod) {
    throw new Error(
      "لا يمكن ترحيل حركة بتاريخ " + entry.date + "؛ الفترة «" + blockingPeriod.name +
      "» مغلقة حتى " + blockingPeriod.date + ". اختر تاريخًا بعد تاريخ الإقفال أو اطلب من مدير النظام إعادة فتح آخر فترة مغلقة."
    );
  }
  const debit = Math.round(totalOf(entry.lines, (line) => Number(line.debit) || 0) * 100) / 100;
  const credit = Math.round(totalOf(entry.lines, (line) => Number(line.credit) || 0) * 100) / 100;
  if (entry.lines.length < 2 || debit <= 0 || Math.abs(debit - credit) > 0.01) {
    throw new Error("تعذر ترحيل الحركة محاسبيًا: القيد غير متزن.");
  }
  state.journalEntries.unshift({ ...entry, total: debit });
}

function cashAccountCode(state: ShopSnapshot, index: number) {
  const code = ["1101", "1102", "1103"][index];
  const names = ["الخزنة الرئيسية", "البنوك", "المحافظ الإلكترونية"];
  if (!code) throw new Error("حساب الخزينة أو البنك غير صحيح.");
  ensureFinanceAccount(state, "11", "النقدية وما في حكمها", "1");
  ensureFinanceAccount(state, code, names[index], "11");
  return code;
}

function paymentLineTreasuryCode(
  state: ShopSnapshot,
  part: PaymentPart,
  incoming: boolean,
  branchId?: string
) {
  const treasuryId = String(part.treasuryId || "").trim();
  if (!treasuryId) return cashAccountCode(state, Number(part.account));
  const treasury = state.treasuries.find((entry) => entry.id === treasuryId && entry.active);
  if (!treasury) throw new Error("الخزينة أو الحساب البنكي المحدد لطريقة الدفع غير موجود أو غير نشط.");
  const treasuryBranches = treasury.type === "bank" && Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : [treasury.branchId];
  if (branchId && !treasuryBranches.includes(branchId)) throw new Error("الحساب المحدد لطريقة الدفع غير متاح لفرع الفاتورة.");
  if (incoming ? !treasury.receive : !treasury.issue) {
    throw new Error(incoming ? "الحساب المحدد لا يسمح بالاستلام." : "الحساب المحدد لا يسمح بالصرف.");
  }
  const expectedAccount: AccountIndex = treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0;
  if (Number(part.account) !== expectedAccount) throw new Error("نوع الحساب المرتبط لا يطابق طريقة الدفع المختارة.");
  const account = state.financeAccounts.find((entry) => entry.code === treasury.code && entry.active);
  if (!account || state.financeAccounts.some((entry) => entry.parent === treasury.code && entry.active)) {
    throw new Error("الحساب المرتبط بالخزينة أو البنك ليس حسابًا تفصيليًا نشطًا.");
  }
  return treasury.code;
}

function postVoucherJournal(state: ShopSnapshot, operation: ShopOperation, voucher: Voucher, partyName: string) {
  const amount = totalOf(voucher.parts, (part) => Number(part) || 0);
  const description = (voucher.code || voucher.id) + " · " + voucher.type + " · " + partyName;
  const note = String(voucher.note || description);
  const isReceipt = voucher.type === "قبض من عميل" || voucher.type === "قبض من مورد";
  const isSupplierPayment = voucher.type === "صرف لمورد" || voucher.type === "قبض من مورد";
  const paymentLines: PaymentPart[] = Array.isArray(voucher.paymentLines) && voucher.paymentLines.length
    ? voucher.paymentLines
    : voucher.parts.map((part, account): PaymentPart => ({ account: account as AccountIndex, amount: Number(part || 0) }));
  const cashLines = paymentLines.flatMap((part) => {
    const value = Math.round(Number(part.amount || 0) * 100) / 100;
    if (value <= 0) return [];
    const code = paymentLineTreasuryCode(state, part, isReceipt, String(voucher.branchId || "") || undefined);
    return [{
      account: code, note: String(part.methodName || note),
      debit: isReceipt ? value : 0,
      credit: isReceipt ? 0 : value
    }];
  });
  const controlCode = isSupplierPayment
    ? (ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2"), ensureFinanceAccount(state, "2101", "الموردون", "21").code)
    : (ensureFinanceAccount(state, "12", "المخزون والمدينون", "1"), ensureFinanceAccount(state, "1202", "العملاء", "12").code);
  const controlLine: JournalLine = {
    account: controlCode, note,
    debit: isReceipt ? 0 : amount,
    credit: isReceipt ? amount : 0
  };
  const lines = isReceipt ? [...cashLines, controlLine] : [controlLine, ...cashLines];
  appendBalancedJournal(state, {
    id: "voucher-journal:" + voucher.id,
    no: "VCH-" + String(voucher.code || voucher.id).replace(/[^A-Za-z0-9_-]/g, "").slice(-32),
    date: voucher.date,
    description,
    source: "سند مالي",
    lines,
    total: amount,
    status: "تمت",
    createdAt: voucher.createdAt || operation.createdAt || nowIso(),
    sourceDocumentId: voucher.id,
    autoGenerated: true
  });
}

function reverseVoucherJournal(state: ShopSnapshot, operation: ShopOperation, voucher: Voucher) {
  const original = state.journalEntries.find((entry) => entry.id === "voucher-journal:" + voucher.id);
  if (!original || state.journalEntries.some((entry) => entry.reversalOf === original.id)) return;
  const date = String(operation.createdAt || nowIso()).slice(0, 10);
  appendBalancedJournal(state, {
    id: "voucher-reversal:" + operation.id,
    no: "VCH-R-" + operation.id.slice(-20),
    date,
    description: "عكس سند " + (voucher.code || voucher.id),
    source: "عكس سند مالي",
    lines: original.lines.map((line) => ({
      ...line,
      debit: Number(line.credit || 0),
      credit: Number(line.debit || 0),
      note: "عكس " + (line.note || original.description)
    })),
    total: original.total,
    status: "تمت",
    createdAt: operation.createdAt || nowIso(),
    sourceDocumentId: voucher.id,
    reversalOf: original.id,
    autoGenerated: true
  });
}


function postHrmsPayrollAccrualJournal(state: ShopSnapshot, operation: ShopOperation, record: HRMSRecord) {
  const id = "payroll-accrual:" + record.id;
  if (state.journalEntries.some((entry) => entry.id === id)) return;
  const gross = Math.round(Number(record.gross ?? (Number(record.basic || 0) + Number(record.allowances || 0))) * 100) / 100;
  const net = Math.round(Number(record.net || 0) * 100) / 100;
  const loanDeductions = Array.isArray(record.loanDeductions) ? record.loanDeductions as Array<{ loanId: string; amount: number }> : [];
  const loanTotal = Math.round(loanDeductions.reduce((sum, row) => sum + Number(row.amount || 0), 0) * 100) / 100;
  const otherDeductions = Math.round(Math.max(0, gross - net - loanTotal) * 100) / 100;
  if (![gross, net, loanTotal, otherDeductions].every(Number.isFinite) || gross <= 0 || net <= 0 || Math.abs(gross - net - loanTotal - otherDeductions) > 0.02) throw new Error("بيانات استحقاق الراتب غير متوازنة.");
  ensureFinanceAccount(state, "53", "مصروفات إدارية وعمومية", "5");
  ensureFinanceAccount(state, "5309", "مصروف الرواتب والأجور", "53");
  ensureFinanceAccount(state, "2102", "رواتب وأجور مستحقة", "21");
  if (loanTotal > 0) ensureFinanceAccount(state, "1203", "سلف الموظفين", "12");
  if (otherDeductions > 0) ensureFinanceAccount(state, "2104", "استقطاعات رواتب مستحقة", "21");
  const configuredItems = Array.isArray(record.salaryItems) ? record.salaryItems : [];
  const configuredEarnings = configuredItems.filter(item => item.kind === "earning");
  const configuredDeductions = configuredItems.filter(item => item.kind === "deduction");
  const mappedGross = Math.round(configuredEarnings.reduce((sum,item)=>sum+Number(item.amount||0),0)*100)/100;
  const mappedDeductions = Math.round(configuredDeductions.reduce((sum,item)=>sum+Number(item.amount||0),0)*100)/100;
  const useMappedAccounts = configuredItems.length > 0 && Math.abs(mappedGross-gross) <= 0.02 && Math.abs(mappedDeductions-otherDeductions) <= 0.02;
  const grouped = (items: typeof configuredItems, fallback: string) => {
    const totals = new Map<string,number>();
    for (const item of items) {
      const selectedCode = String(item.accountCode || fallback);
      const code = item.kind === "earning" && selectedCode === "5102" ? "5309" : selectedCode;
      totals.set(code, Math.round(((totals.get(code)||0)+Number(item.amount||0))*100)/100);
    }
    return Array.from(totals.entries()).filter(([,amount])=>amount>0);
  };
  const description = "استحقاق راتب " + String(record.month || "") + " · " + String(record.employeeId || "");
  const lines: JournalLine[] = [
    ...(useMappedAccounts ? grouped(configuredEarnings,"5309").map(([account,amount])=>{
      if (!state.financeAccounts.some(entry=>entry.code===account&&entry.active)) throw new Error("الحساب المرتبط ببند مستحقات الراتب غير موجود أو موقوف: "+account);
      return {account,note:description+" · مستحق راتب",debit:amount,credit:0};
    }) : [{ account: "5309", note: description, debit: gross, credit: 0 }]),
    { account: "2102", note: description, debit: 0, credit: net },
    ...(loanTotal > 0 ? [{ account: "1203", note: "تسوية خصم سلفة من الراتب", debit: 0, credit: loanTotal }] : []),
    ...(useMappedAccounts ? grouped(configuredDeductions,"2104").map(([account,amount])=>{
      if (!state.financeAccounts.some(entry=>entry.code===account&&entry.active)) throw new Error("الحساب المرتبط ببند استقطاع الراتب غير موجود أو موقوف: "+account);
      return {account,note:description+" · استقطاع راتب",debit:0,credit:amount};
    }) : (otherDeductions > 0 ? [{ account: "2104", note: "استقطاعات أخرى من الراتب", debit: 0, credit: otherDeductions }] : []))
  ];
  appendBalancedJournal(state, { id, no: "HR-AC-" + String(record.id).slice(0, 14), date: String(record.dueDate || today()), branchId: String(record.branchId || primaryBranchId(state)), description, source: "استحقاق رواتب", lines, total: gross, status: "تمت", createdAt: operation.createdAt || nowIso() });
  state.exp += gross;
}

function postHrmsPayrollSettlementJournal(state: ShopSnapshot, operation: ShopOperation, accountIndex: number, amount: number, description: string, branchId?: string) {
  const cashCode = ["1101", "1102", "1103"][accountIndex];
  if (!cashCode || !Number.isFinite(amount) || amount <= 0) throw new Error("حساب صرف الراتب أو المبلغ غير صحيح.");
  ensureFinanceAccount(state, "2102", "رواتب وأجور مستحقة", "21");
  const cashAccount = state.financeAccounts.find((entry) => entry.code === cashCode && entry.active);
  const payableAccount = state.financeAccounts.find((entry) => entry.code === "2102" && entry.active);
  if (!cashAccount || !payableAccount) throw new Error("حساب الرواتب المستحقة أو حساب الصرف غير موجود أو موقوف.");
  appendBalancedJournal(state, { id: operation.id, no: "HR-PAY-" + operation.id.slice(0, 12), date: today(), branchId: String(branchId || primaryBranchId(state)), description, source: "صرف رواتب", lines: [
    { account: "2102", note: description, debit: amount, credit: 0 },
    { account: cashCode, note: description, debit: 0, credit: amount }
  ], total: amount, status: "تمت", createdAt: operation.createdAt || nowIso() });
}

function postHrmsCashJournal(state: ShopSnapshot, operation: ShopOperation, accountIndex: number, amount: number, debitAccountCode: string, description: string, branchId?: string) {
  const cashCode = ["1101", "1102", "1103"][accountIndex];
  if (!cashCode || !Number.isFinite(amount) || amount <= 0) throw new Error("حساب الصرف أو مبلغ القيد غير صحيح.");
  const debitAccount = state.financeAccounts.find((entry) => entry.code === debitAccountCode && entry.active);
  const cashAccount = state.financeAccounts.find((entry) => entry.code === cashCode && entry.active);
  if (!debitAccount || !cashAccount) throw new Error("حساب الصرف أو الحساب المقابل غير موجود أو موقوف في دليل الحسابات.");
  if (state.journalEntries.some((entry) => entry.id === operation.id)) return;
  state.journalEntries.unshift({
    id: operation.id,
    no: "HR-" + operation.id.slice(0, 16),
    date: today(),
    branchId: String(branchId || primaryBranchId(state)),
    description,
    source: "الموارد البشرية",
    lines: [
      { account: debitAccountCode, note: description, debit: amount, credit: 0 },
      { account: cashCode, note: description, debit: 0, credit: amount }
    ],
    total: amount,
    status: "تمت",
    createdAt: operation.createdAt || nowIso()
  });
}

function postHrmsLoanRepaymentJournal(state: ShopSnapshot, operation: ShopOperation, accountIndex: number, amount: number, description: string, branchId?: string) {
  const cashCode = ["1101", "1102", "1103"][accountIndex];
  if (!cashCode || !Number.isFinite(amount) || amount <= 0) throw new Error("حساب التحصيل أو قيمة القسط غير صحيحة.");
  const cashAccount = state.financeAccounts.find((entry) => entry.code === cashCode && entry.active);
  const loanAccount = state.financeAccounts.find((entry) => entry.code === "1203" && entry.active);
  if (!cashAccount || !loanAccount) throw new Error("حساب الخزينة أو حساب سلف الموظفين غير موجود أو موقوف.");
  if (state.journalEntries.some((entry) => entry.id === operation.id)) return;
  state.journalEntries.unshift({
    id: operation.id,
    no: "HR-R-" + operation.id.slice(0, 14),
    date: today(),
    branchId: String(branchId || primaryBranchId(state)),
    description,
    source: "تحصيل سلفة موظف",
    lines: [
      { account: cashCode, note: description, debit: amount, credit: 0 },
      { account: "1203", note: description, debit: 0, credit: amount }
    ],
    total: amount,
    status: "تمت",
    createdAt: operation.createdAt || nowIso()
  });
}

function postHrmsPayrollWithLoanDeductions(state: ShopSnapshot, operation: ShopOperation, accountIndex: number, netAmount: number, loanDeductions: Array<{ loanId: string; amount: number }>, description: string, branchId?: string) {
  const cashCode = ["1101", "1102", "1103"][accountIndex];
  const loanTotal = loanDeductions.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  if (!cashCode || !Number.isFinite(netAmount) || netAmount <= 0 || !Number.isFinite(loanTotal) || loanTotal < 0) throw new Error("بيانات صرف المرتب أو خصم السلفة غير صحيحة.");
  const cashAccount = state.financeAccounts.find((entry) => entry.code === cashCode && entry.active);
  const wageAccount = state.financeAccounts.find((entry) => entry.code === "5309" && entry.active);
  const loanAccount = loanTotal > 0 ? state.financeAccounts.find((entry) => entry.code === "1203" && entry.active) : undefined;
  if (!cashAccount || !wageAccount || (loanTotal > 0 && !loanAccount)) throw new Error("حساب الراتب أو الخزينة أو سلف الموظفين غير موجود أو موقوف.");
  if (state.journalEntries.some((entry) => entry.id === operation.id)) return;
  const grossAmount = Math.round((netAmount + loanTotal) * 100) / 100;
  state.journalEntries.unshift({
    id: operation.id,
    no: "HR-" + operation.id.slice(0, 16),
    date: today(),
    branchId: String(branchId || primaryBranchId(state)),
    description,
    source: "الموارد البشرية",
    lines: [
      { account: "5309", note: description, debit: grossAmount, credit: 0 },
      { account: cashCode, note: description, debit: 0, credit: netAmount },
      ...(loanTotal > 0 ? [{ account: "1203", note: "خصم سلف الموظفين من مسير الراتب", debit: 0, credit: loanTotal }] : [])
    ],
    total: grossAmount,
    status: "تمت",
    createdAt: operation.createdAt || nowIso()
  });
}

type BusinessFinanceEntry = { kind: "مصروف" | "إيراد"; category: string; amount: number; account: AccountIndex; note: string; date: string; branchId?: string; treasuryId?: string };

function businessFinanceEntry(systemKey: string, moduleKey: string, record: Record<string, unknown>): BusinessFinanceEntry | null {
  const amountOf = (...keys: string[]) => {
    for (const key of keys) {
      const value = Number(record[key]);
      if (Number.isFinite(value) && value > 0) return value;
    }
    return 0;
  };
  const textOf = (...keys: string[]) => {
    for (const key of keys) {
      const value = String(record[key] || "").trim();
      if (value) return value;
    }
    return "";
  };
  const payment = textOf("paymentMethod", "method");
  const account = (payment.includes("تحويل") || payment.includes("تأمين") || payment.toLowerCase().includes("bank") ? 1 : payment.includes("بطاقة") || payment.includes("محفظة") ? 2 : 0) as AccountIndex;
  const dateValue = textOf("date", "issueDate", "dueDate");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? dateValue : today();
  const note = textOf("description", "service", "invoiceNo", "bookingNo", "contractNo", "caseNo", "memberNo", "customer", "patient", "passenger", "name");
  let kind: "مصروف" | "إيراد" = "إيراد";
  let category = "";
  let amount = 0;

  if (systemKey === "clinic" && moduleKey === "module-08") { category = "تحصيل عيادة"; amount = amountOf("paid"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-03") { category = "مبيعات صيدلية"; amount = record.paid === undefined ? amountOf("total") : amountOf("paid"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-06") { category = "مشتريات صيدلية"; kind = "مصروف"; amount = amountOf("paid"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-07" && textOf("status") === "مقبول") { category = "مرتجعات الصيدلية"; kind = "مصروف"; amount = amountOf("amount") || amountOf("quantity") * amountOf("unitPrice"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-09") { category = "حركة خزينة الصيدلية"; kind = textOf("transactionType") === "صرف" ? "مصروف" : "إيراد"; amount = amountOf("amount"); }
  else if (systemKey === "gym" && moduleKey === "module-04") { category = "اشتراكات الجيم"; amount = record.paid === undefined ? amountOf("amount") : amountOf("paid"); }
  else if (systemKey === "gym" && moduleKey === "module-09") { category = "مبيعات وخدمات الجيم"; amount = amountOf("amount"); }
  else if (systemKey === "real-estate" && moduleKey === "module-05") { category = "تحصيل أقساط عقارية"; amount = amountOf("paid"); }
  else if (systemKey === "real-estate" && moduleKey === "module-06" && textOf("status") === "مدفوعة") { kind = "مصروف"; category = "عمولات الوسطاء العقاريين"; amount = amountOf("amount"); }
  else if (systemKey === "real-estate" && moduleKey === "module-07" && textOf("status") === "مكتمل") { kind = "مصروف"; category = "صيانة العقارات"; amount = amountOf("paid"); }
  else if (systemKey === "real-estate" && moduleKey === "module-08") { category = textOf("type") === "مصروف" ? "مصروفات عقارية" : "إيرادات عقارية"; kind = textOf("type") === "مصروف" ? "مصروف" : "إيراد"; amount = amountOf("amount"); }
  else if (systemKey === "computer-shop" && moduleKey === "module-06" && textOf("status") !== "معلقة") { const purchase = textOf("transactionType") === "شراء"; kind = purchase ? "مصروف" : "إيراد"; category = purchase ? "مشتريات محل الكمبيوتر" : "مبيعات محل الكمبيوتر"; amount = amountOf("paid"); }
  else if (systemKey === "computer-shop" && moduleKey === "module-11" && textOf("status") === "مقبول") { kind = "مصروف"; category = "مرتجعات محل الكمبيوتر"; amount = amountOf("amount"); }
  else if (systemKey === "law-office" && moduleKey === "module-09") { kind = textOf("type") === "مصروف" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مصروفات مكتب المحاماة" : "أتعاب مكتب المحاماة"; amount = amountOf("paid"); }
  else if (systemKey === "spare-parts" && moduleKey === "module-07") { const purchase = textOf("transactionType") === "شراء"; kind = purchase ? "مصروف" : "إيراد"; category = purchase ? "مشتريات قطع الغيار" : "مبيعات قطع الغيار"; amount = record.paid === undefined ? amountOf("total") : amountOf("paid"); }
  else if (systemKey === "spare-parts" && moduleKey === "module-09" && textOf("status") === "مقبول") { kind = "مصروف"; category = "مرتجعات قطع الغيار"; amount = amountOf("amount"); }
  else if (systemKey === "salon" && moduleKey === "module-09") { kind = textOf("type") === "مصروف" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مصروفات الصالون" : "مبيعات الصالون"; amount = amountOf("amount"); }
  else if (systemKey === "flight-booking" && moduleKey === "module-07") { kind = textOf("type") === "استرداد" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "استردادات حجوزات الطيران" : "تحصيل وعمولات الطيران"; amount = amountOf("amount"); }
  else if (systemKey === "driving-school" && moduleKey === "module-09") { category = "رسوم مدرسة القيادة"; amount = amountOf("paid"); }
  else if (systemKey === "restaurant" && moduleKey === "module-04" && textOf("status") !== "ملغي") { category = "مبيعات المطعم داخل الصالة"; amount = amountOf("paid"); }
  else if (systemKey === "restaurant" && moduleKey === "module-05" && textOf("status") !== "ملغي") { category = "مبيعات توصيل المطعم"; amount = amountOf("paid"); }
  else if (systemKey === "restaurant" && moduleKey === "module-07") { category = "مشتريات المطعم"; kind = "مصروف"; amount = amountOf("paid"); }
  else if (systemKey === "restaurant" && moduleKey === "module-09") { kind = textOf("transactionType") === "مصروف" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مصروفات المطعم" : "إيرادات المطعم"; amount = amountOf("amount"); }

  if (!category || !Number.isFinite(amount) || amount <= 0) return null;
  return { kind, category, amount: Math.round(amount * 100) / 100, account, note, date, ...(textOf("branchId") ? { branchId: textOf("branchId") } : {}), ...(textOf("treasuryId") ? { treasuryId: textOf("treasuryId") } : {}) };
}

function syncBusinessFinance(state: ShopSnapshot, systemKey: string, recordId: string, entry: BusinessFinanceEntry | null) {
  const financeId = "business-finance:" + systemKey + ":" + recordId;
  const previous = state.expenses.find((item) => item.id === financeId);
  if (previous) {
    const restoreDelta = previous.kind === "مصروف" ? previous.amount : -previous.amount;
    const replacementDeltaOnPreviousAccount = entry && entry.account === previous.account
      ? (entry.kind === "مصروف" ? -entry.amount : entry.amount)
      : 0;
    if (state.balances[previous.account] + restoreDelta + replacementDeltaOnPreviousAccount < 0) {
      throw new Error("لا يمكن تعديل أو حذف الحركة لأن الرصيد المتاح لا يكفي لعكس الإيراد السابق.");
    }
    const previousDirection = previous.kind === "مصروف" ? -1 : 1;
    state.balances[previous.account] -= previousDirection * previous.amount;
    if (previous.kind === "مصروف") state.exp = Math.max(0, state.exp - previous.amount);
    state.expenses = state.expenses.filter((item) => item.id !== financeId);
    state.ledger = state.ledger.filter((item) => item.id !== financeId + "-ledger-" + previous.account);
    state.transactions = state.transactions.filter((item) => item.id !== financeId);
    state.journalEntries = state.journalEntries.filter((item) => item.id !== financeId);
  }
  if (!entry) return;
  if (isAccountingDateClosed(state, entry.date)) throw new Error("لا يمكن تسجيل حركة داخل فترة محاسبية مغلقة.");
  const direction = entry.kind === "مصروف" ? -1 : 1;
  if (direction < 0 && entry.amount > state.balances[entry.account]) throw new Error("رصيد الحساب المختار لا يكفي لتسجيل المصروف.");
  const cashCode = ["1101", "1102", "1103"][entry.account];
  const counterpartCode = entry.kind === "مصروف" ? "5101" : "4101";
  if (!state.financeAccounts.some((account) => account.code === cashCode && account.active) || !state.financeAccounts.some((account) => account.code === counterpartCode && account.active)) {
    throw new Error("تعذر إنشاء القيد الآلي: راجع حساب الخزينة وحساب الإيرادات/المصروفات في دليل الحسابات.");
  }
  state.balances[entry.account] += direction * entry.amount;
  if (entry.kind === "مصروف") state.exp += entry.amount;
  state.expenses.unshift({ id: financeId, ...entry, sourceSystem: systemKey, sourceRecordId: recordId } as ExpenseEntry);
  state.ledger.unshift({ id: financeId + "-ledger-" + entry.account, a: entry.account, amount: direction * entry.amount, date: entry.date, text: entry.kind + " · " + entry.category + (entry.note ? " · " + entry.note : "") });
  const treasury = state.treasuries.find((item) => item.id === entry.treasuryId);
  state.transactions.unshift({ id: financeId, type: entry.kind, note: entry.category + (entry.note ? " · " + entry.note : ""), account: entry.account, amount: entry.amount, createdAt: entry.date + "T12:00:00.000Z", ...(entry.branchId ? { branchId: entry.branchId } : {}), ...(entry.treasuryId ? { treasuryId: entry.treasuryId } : {}), ...(treasury?.name ? { treasuryName: treasury.name } : {}), financial: true, status: "مسجلة" });
  const cashLine = entry.kind === "مصروف"
    ? { account: counterpartCode, note: entry.category, debit: entry.amount, credit: 0 }
    : { account: cashCode, note: entry.category, debit: entry.amount, credit: 0 };
  const counterpartLine = entry.kind === "مصروف"
    ? { account: cashCode, note: entry.category, debit: 0, credit: entry.amount }
    : { account: counterpartCode, note: entry.category, debit: 0, credit: entry.amount };
  state.journalEntries.unshift({
    id: financeId,
    no: "BIZ-" + systemKey + "-" + recordId.slice(0, 12),
    date: entry.date,
    description: entry.category + (entry.note ? " · " + entry.note : ""),
    source: "نظام متخصص: " + systemKey,
    lines: [cashLine, counterpartLine],
    total: entry.amount,
    status: "تمت",
    createdAt: nowIso()
  });
}

function addStockMovement(state: ShopSnapshot, operation: ShopOperation, item: ShopItem, branchId: string, quantity: number, type: string, note = "", date = today(), sourceDocumentId?: string) {
  if (!quantity) return;
  state.stockLog.unshift({
    id: operation.id + "-stock-" + state.stockLog.length,
    date,
    type,
    itemId: item.id,
    branchId,
    quantity,
    unitCost: Number(item.cost) || 0,
    note,
    ...(sourceDocumentId ? { sourceDocumentId } : {})
  });
}

function nextStockRequestCode(state: ShopSnapshot, date: string): string {
  const prefix = String(date || today()).slice(2, 4) + "-1-";
  const used = state.stockRequests.map((request) => String(request.code || ""))
    .filter((code) => code.startsWith(prefix))
    .map((code) => Number(code.slice(prefix.length)))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  return prefix + String(Math.max(0, ...used) + 1).padStart(6, "0");
}

function getReservedStock(state: ShopSnapshot, branchId: string, itemId: string, variantId?: string, excludeTransferId?: string): number {
  const pendingStatuses = ["في انتظار الإذن", "تمت الموافقة جزئياً"];
  const requestReserved = state.stockRequests
    .filter((request) => !request.transferId && request.branchId === branchId && request.type === "صرف" && pendingStatuses.includes(request.status))
    .reduce((total, request) => total + request.lines
      .filter((line) => line.itemId === itemId && (!variantId || String(line.variantId || "") === variantId))
      .reduce((lineTotal, line) => lineTotal + Math.max(0, Number(line.quantity) - Number(line.approvedQuantity || 0)), 0), 0);
  const transferReserved = state.moves
    .filter((move) => move.name === "تحويلات بين الفروع" && move.status === "بانتظار الموافقة" && move.fromBranchId === branchId && move.id !== excludeTransferId)
    .reduce((total, move) => total + (move.lines || [])
      .filter((line) => line.itemId === itemId && (!variantId || String(line.variantId || "") === variantId))
      .reduce((lineTotal, line) => lineTotal + Number(line.quantity || 0), 0), 0);
  return requestReserved + transferReserved;
}

function postWarehouseTransfer(state: ShopSnapshot, operation: ShopOperation, document: StockMove) {
  if (!document.fromBranchId || !document.toBranchId || !Array.isArray(document.lines) || !document.lines.length) {
    throw new Error("بيانات مستند التحويل غير مكتملة.");
  }
  const totals = new Map<string, number>();
  document.lines.forEach((line) => {
    const key = line.itemId + "::" + String(line.variantId || "");
    totals.set(key, (totals.get(key) || 0) + Number(line.quantity || 0));
  });
  totals.forEach((quantity, key) => {
    const [itemId, variantId] = key.split("::");
    const item = findItem(state, itemId);
    const variant = variantId ? item.variants?.find((entry) => entry.id === variantId && !entry.off) : undefined;
    if (variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف أثناء اعتماد التحويل: " + item.n);
    const available = Number((variant ? variant.stock : item.stock)[document.fromBranchId!] || 0);
    const reserved = getReservedStock(state, document.fromBranchId!, item.id, variant?.id, document.id);
    if (available - reserved < quantity) throw new Error("الرصيد لم يعد كافياً لاعتماد تحويل الصنف: " + item.n);
  });
  document.lines.forEach((line) => {
    const item = findItem(state, line.itemId);
    const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
    if (item.kind === "service") throw new Error("لا يمكن تحويل خدمة كمخزون: " + item.n);
    const stock = variant ? variant.stock : item.stock;
    stock[document.fromBranchId!] = Number(stock[document.fromBranchId!] || 0) - Number(line.quantity);
    stock[document.toBranchId!] = Number(stock[document.toBranchId!] || 0) + Number(line.quantity);
    if (variant) {
      item.stock[document.fromBranchId!] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[document.fromBranchId!] || 0), 0);
      item.stock[document.toBranchId!] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[document.toBranchId!] || 0), 0);
    }
    const detail = (line.variantLabel ? " · " + line.variantLabel : "") + " · من " + document.fromBranchId + " إلى " + document.toBranchId;
    addStockMovement(state, operation, item, document.fromBranchId!, -Number(line.quantity), "تحويل صادر", (document.note ? document.note + " · " : "") + detail, document.date, document.id);
    addStockMovement(state, operation, item, document.toBranchId!, Number(line.quantity), "تحويل وارد", (document.note ? document.note + " · " : "") + detail, document.date, document.id);
  });
  document.status = "تمت";
}

function primaryBranchId(state: ShopSnapshot): string {
  return state.branches.find((branch) => branch.primary && !branch.off)?.id || state.branches.find((branch) => !branch.off)?.id || "";
}

function partyBalanceForBranch(state: ShopSnapshot, party: Party, branchId?: string): number {
  const target = String(branchId || party.branchId || primaryBranchId(state));
  const balances = party.balancesByBranch;
  if (balances && Object.prototype.hasOwnProperty.call(balances, target)) return Number(balances[target] || 0);
  if (!balances || !Object.keys(balances).length) {
    const legacyBranch = String(party.branchId || primaryBranchId(state));
    return target === legacyBranch ? Number(party.bal || 0) : 0;
  }
  return 0;
}

function changePartyBalance(state: ShopSnapshot, party: Party, branchId: string | undefined, delta: number) {
  const target = String(branchId || party.branchId || primaryBranchId(state));
  const balances: Record<string, number> = { ...(party.balancesByBranch || {}) };
  if (!Object.keys(balances).length) {
    const legacyBranch = String(party.branchId || primaryBranchId(state));
    if (legacyBranch) balances[legacyBranch] = Number(party.bal || 0);
  }
  balances[target] = Math.round((Number(balances[target] || 0) + delta) * 100) / 100;
  party.balancesByBranch = balances;
  party.bal = Math.round(Object.values(balances).reduce((sum, value) => sum + Number(value || 0), 0) * 100) / 100;
}

function addPartyMovement(state: ShopSnapshot, operation: ShopOperation, party: Party, amount: number, type: string, date = today(), branchId?: string) {
  if (!amount) return;
  const movementBranchId = String(branchId || party.branchId || primaryBranchId(state));
  state.partyLog.unshift({
    id: operation.id + "-party",
    date,
    partyId: party.id,
    ...(movementBranchId ? { branchId: movementBranchId } : {}),
    type,
    amount,
    after: partyBalanceForBranch(state, party, movementBranchId)
  });
}

function validDateOnly(value: string) {
  const parsed = Date.parse(value + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function requirePositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(label + " يجب أن يكون أكبر من صفر.");
}

function parseRestaurantRecipe(value: unknown): Array<{ itemCode: string; quantity: number }> {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((part) => ({
      itemCode: String((part as Record<string, unknown>)?.itemCode || "").trim(),
      quantity: Number((part as Record<string, unknown>)?.quantity || 0)
    })).filter((part) => part.itemCode && part.quantity > 0);
  }
  const lines = String(value).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rows: Array<{ itemCode: string; quantity: number }> = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const match = line.match(/^([^:=|]+)\s*[:=|]\s*(\d+(?:\.\d+)?)$/);
    if (!match) throw new Error("صيغة الوصفة غير صحيحة. اكتب كود الخامة ثم النقطتين ثم الكمية، كل خامة في سطر.");
    const itemCode = match[1].trim();
    const quantity = Number(match[2]);
    if (!itemCode || !Number.isFinite(quantity) || quantity <= 0) throw new Error("كمية كل خامة في الوصفة يجب أن تكون أكبر من صفر.");
    const key = itemCode.toLowerCase();
    if (seen.has(key)) throw new Error("لا تكرر كود الخامة مرتين داخل الوصفة نفسها.");
    seen.add(key);
    rows.push({ itemCode, quantity });
  }
  return rows;
}

function restaurantKitchenStatus(orderStatus: string) {
  if (orderStatus === "قيد التجهيز") return "قيد التحضير";
  if (orderStatus === "جاهز" || orderStatus === "خرج للتوصيل") return "جاهز";
  if (orderStatus === "تم التسليم") return "تم التسليم";
  if (orderStatus === "ملغي") return "ملغي";
  return "انتظار";
}

function restaurantOrderStatus(kitchenStatus: string, delivery: boolean) {
  if (kitchenStatus === "قيد التحضير") return "قيد التجهيز";
  if (kitchenStatus === "جاهز") return delivery ? "خرج للتوصيل" : "جاهز";
  if (kitchenStatus === "تم التسليم") return "تم التسليم";
  if (kitchenStatus === "ملغي") return "ملغي";
  return "جديد";
}

function restaurantTableRowsAfterOrder(system: Record<string, unknown>, orders: Array<Record<string, unknown>>) {
  const tables = Array.isArray(system["module-02"]) ? system["module-02"] as Array<Record<string, unknown>> : [];
  if (!tables.length) return tables;
  const activeTables = new Set(orders
    .filter((order) => !["تم التسليم", "ملغي"].includes(String(order.status || "")))
    .map((order) => String(order.tableNo || "").trim())
    .filter(Boolean));
  return tables.map((table) => {
    const tableNo = String(table.tableNo || "").trim();
    if (!tableNo || String(table.status || "") === "صيانة") return table;
    if (activeTables.has(tableNo)) return { ...table, status: "مشغولة" };
    if (String(table.status || "") === "محجوزة") return table;
    return { ...table, status: "متاحة" };
  });
}

function findItem(state: ShopSnapshot, id: string, includeOff = false) {
  const item = state.items.find((entry) => entry.id === id && (includeOff || !entry.off));
  if (!item) throw new Error("الصنف غير موجود أو موقوف.");
  return item;
}

function resolveItemUnit(item: ShopItem, unitId?: string) {
  if (!unitId || unitId === "base") {
    return { id: undefined, name: String(item.unit || "قطعة"), factor: 1, barcode: String(item.bar || "") };
  }
  const unit = (item.units || []).find((entry) => entry.id === unitId);
  if (!unit) throw new Error("وحدة الصنف المحددة غير موجودة؛ حدّث بيانات المنتج واختر وحدة صحيحة.");
  return { id: unit.id, name: unit.name, factor: Number(unit.conversionFactor), barcode: unit.barcode };
}

function normalizeItemUnitLine(item: ShopItem, line: InvoiceLine): InvoiceLine {
  if (line.unitId) {
    const unit = resolveItemUnit(item, line.unitId);
    return { ...line, unitId: unit.id, unit: unit.name, unitFactor: unit.factor, unitBarcode: unit.barcode };
  }
  const matching = (item.units || []).find((entry) => entry.name === line.unit);
  if (matching) {
    const unit = resolveItemUnit(item, matching.id);
    return { ...line, unitId: unit.id, unit: unit.name, unitFactor: unit.factor, unitBarcode: unit.barcode };
  }
  // Older invoices/quotes stored only a free-text unit. Keep their historical
  // display, but treat them as base-unit quantities; new UI paths always send unitId.
  return { ...line, unit: String(line.unit || item.unit || "قطعة"), unitFactor: 1, unitBarcode: String(item.bar || "") };
}

function findParty(state: ShopSnapshot, id: string, kind?: 0 | 1, includeOff = false) {
  const party = state.parties.find((entry) => entry.id === id && (includeOff || !entry.off));
  if (!party || (kind !== undefined && party.c !== kind)) throw new Error("الحساب غير موجود أو نوعه غير صحيح.");
  return party;
}


function normalizeCostCenterAllocations(
  state: ShopSnapshot,
  value: unknown,
  legacyCenterId = ""
): CostCenterAllocation[] | undefined {
  const accounting = state.systemSettings.preferences?.accounting;
  const enabled = Boolean(accounting && typeof accounting === "object" && (accounting as Record<string, unknown>).enableCostCenters === true);
  const input = Array.isArray(value) ? value as Array<Record<string, unknown>> : [];
  const rows = input.length ? input : legacyCenterId ? [{ costCenterId: legacyCenterId, percentage: 100 }] : [];
  if (!rows.length) return undefined;
  if (!enabled) throw new Error("مراكز التكلفة غير مفعّلة في إعدادات المحاسبة.");
  if (rows.length > 20) throw new Error("لا يمكن توزيع المستند على أكثر من 20 مركز تكلفة.");
  const seen = new Set<string>();
  const allocations = rows.map((row) => {
    const costCenterId = String(row.costCenterId || "").trim();
    const percentage = Number(row.percentage);
    if (!costCenterId || seen.has(costCenterId)) throw new Error("اختر مراكز تكلفة مختلفة وصحيحة.");
    if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) throw new Error("نسبة تحميل مركز التكلفة يجب أن تكون أكبر من صفر ولا تتجاوز 100%.");
    if (!state.costCenters.some((center) => center.id === costCenterId && center.active)) throw new Error("مركز التكلفة غير موجود أو موقوف.");
    seen.add(costCenterId);
    return { costCenterId, percentage: Math.round(percentage * 100) / 100 };
  });
  const total = allocations.reduce((sum, row) => sum + row.percentage, 0);
  if (Math.abs(Math.round(total * 100) / 100 - 100) > 0.001) throw new Error("يجب أن يساوي إجمالي نسب تحميل مراكز التكلفة 100%.");
  return allocations;
}

function postInvoiceJournal(
  state: ShopSnapshot,
  operation: ShopOperation,
  doc: InvoiceDoc,
  amount: number,
  isSale: boolean,
  isReturn: boolean,
  account: number,
  paymentParts: PaymentPart[] | null,
  outstanding: number,
  date: string
) {
  const journalId = "invoice-journal:" + doc.id;
  if (state.journalEntries.some((entry) => entry.id === journalId)) return;

  const lines: JournalLine[] = [];
  const add = (code: string, note: string, debit: number, credit: number) => {
    const roundedDebit = Math.round(debit * 100) / 100;
    const roundedCredit = Math.round(credit * 100) / 100;
    if (!Number.isFinite(roundedDebit) || !Number.isFinite(roundedCredit) || roundedDebit < 0 || roundedCredit < 0 ||
        (roundedDebit > 0 && roundedCredit > 0)) throw new Error("تعذر إنشاء قيد الفاتورة: راجع قيم الحسابات.");
    if (roundedDebit || roundedCredit) lines.push({ account: code, note, debit: roundedDebit, credit: roundedCredit, ...(doc.costCenterAllocations?.length ? { costCenterAllocations: doc.costCenterAllocations } : {}) });
  };
  const cashCode = (index: number) => {
    const code = ["1101", "1102", "1103"][index];
    if (!code) throw new Error("حساب الدفع المحدد غير صحيح.");
    ensureFinanceAccount(state, "11", "النقدية وما في حكمها", "1");
    ensureFinanceAccount(state, code, ["الخزنة الرئيسية", "البنوك", "المحافظ الإلكترونية"][index], "11");
    return code;
  };
  const customerCode = () => {
    ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
    return ensureFinanceAccount(state, "1202", "العملاء", "12").code;
  };
  const supplierCode = () => {
    ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2");
    return ensureFinanceAccount(state, "2101", "الموردون", "21").code;
  };
  const inventoryCode = () => {
    ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
    return ensureFinanceAccount(state, "1201", "المخزون", "12").code;
  };
  const revenueCode = () => {
    ensureFinanceAccount(state, "4", "الإيرادات", "");
    ensureFinanceAccount(state, "41", "إيرادات النشاط", "4");
    if (doc.salesAccountCode) {
      const selected = state.financeAccounts.find((entry) => entry.code === doc.salesAccountCode && entry.active && entry.code.startsWith("4") && !state.financeAccounts.some((child) => child.parent === entry.code));
      if (!selected) throw new Error("حساب المبيعات المحدد غير موجود أو غير نشط أو ليس حسابًا فرعيًا للإيرادات.");
      return selected.code;
    }
    return ensureFinanceAccount(state, "4101", "مبيعات البضائع", "41").code;
  };
  const discountCode = () => {
    ensureFinanceAccount(state, "4", "الإيرادات", "");
    ensureFinanceAccount(state, "41", "إيرادات النشاط", "4");
    return ensureFinanceAccount(state, "4103", "خصومات المبيعات", "41").code;
  };
  const salesReturnCode = () => {
    ensureFinanceAccount(state, "4", "الإيرادات", "");
    ensureFinanceAccount(state, "41", "إيرادات النشاط", "4");
    return ensureFinanceAccount(state, "4102", "مرتجعات المبيعات", "41").code;
  };
  const costCode = () => {
    ensureFinanceAccount(state, "5", "المصروفات", "");
    ensureFinanceAccount(state, "51", "مصروفات التشغيل", "5");
    ensureFinanceAccount(state, "52", "تكلفة المبيعات", "5");
    return ensureFinanceAccount(state, "5201", "تكلفة البضاعة المباعة", "52").code;
  };
  const taxCode = () => {
    ensureFinanceAccount(state, "2", "الخصوم", "");
    ensureFinanceAccount(state, "22", "الضرائب المستحقة", "2");
    return ensureFinanceAccount(state, "2201", "ضريبة القيمة المضافة المستحقة", "22").code;
  };
  const inputTaxCode = () => {
    ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
    return ensureFinanceAccount(state, "1204", "ضريبة القيمة المضافة المدفوعة", "12").code;
  };

  const tax = Math.min(amount, Math.max(0, Number(doc.taxAmount || 0)));
  const net = Math.round((amount - tax) * 100) / 100;
  const cost = Math.round(totalOf(doc.cart, (line) => Number(line.q) * Number(line.cost || 0)) * 100) / 100;
  const note = (doc.code || doc.id) + " · " + doc.name;

  if (isSale && !isReturn) {
    if (paymentParts) {
      for (const part of paymentParts) {
        const value = Math.round(Number(part.amount) * 100) / 100;
        if (value > 0) add(paymentLineTreasuryCode(state, part, true, doc.branchId), note + (part.methodName ? " · " + part.methodName : ""), value, 0);
      }
      if (outstanding > 0) add(customerCode(), note + " · آجل", outstanding, 0);
    } else if (account >= 0) {
      add(cashCode(account), note, amount, 0);
    } else {
      add(customerCode(), note + " · آجل", amount, 0);
    }
    const discount = Math.min(Math.max(0, Number(doc.disc || 0)), Math.max(0, net));
    if (net > 0) add(revenueCode(), note, 0, net + (doc.accountingDiscountEnabled ? discount : 0));
    if (doc.accountingDiscountEnabled && discount > 0) add(discountCode(), note + " · خصم محاسبي", discount, 0);
    if (tax > 0) add(taxCode(), note, 0, tax);
    if (cost > 0) {
      add(costCode(), note + " · تكلفة", cost, 0);
      add(inventoryCode(), note + " · مخزون", 0, cost);
    }
  } else if (isSale && isReturn) {
    const discount = Math.min(Math.max(0, Number(doc.disc || 0)), Math.max(0, net));
    if (net > 0) add(salesReturnCode(), note, net + (doc.accountingDiscountEnabled ? discount : 0), 0);
    if (doc.accountingDiscountEnabled && discount > 0) add(discountCode(), note + " · عكس الخصم المحاسبي", 0, discount);
    if (tax > 0) add(taxCode(), note + " · عكس الضريبة", tax, 0);
    const cashRefund = Math.max(0, amount - Number(doc.returnDueOffset || 0));
    if (cashRefund > 0 && paymentParts) {
      for (const part of paymentParts) {
        const value = Math.round(Number(part.amount) * 100) / 100;
        if (value > 0) add(paymentLineTreasuryCode(state, part, false, doc.branchId), note + " · رد نقدي" + (part.methodName ? " · " + part.methodName : ""), 0, value);
      }
    } else if (cashRefund > 0 && account >= 0) add(cashCode(account), note + " · رد نقدي", 0, cashRefund);
    if (Number(doc.returnDueOffset || 0) > 0 || account < 0) {
      add(customerCode(), note + " · تسوية رصيد العميل", 0, account < 0 ? amount : Number(doc.returnDueOffset || 0));
    }
    if (cost > 0) {
      add(inventoryCode(), note + " · رد للمخزون", cost, 0);
      add(costCode(), note + " · عكس التكلفة", 0, cost);
    }
  } else if (!isSale && !isReturn) {
    if (net > 0) add(inventoryCode(), note, net, 0);
    if (tax > 0) add(inputTaxCode(), note + " · ضريبة مدخلات", tax, 0);
    if (paymentParts) {
      for (const part of paymentParts) {
        const value = Math.round(Number(part.amount) * 100) / 100;
        if (value > 0) add(paymentLineTreasuryCode(state, part, false, doc.branchId), note + (part.methodName ? " · " + part.methodName : ""), 0, value);
      }
      if (outstanding > 0) add(supplierCode(), note + " · آجل", 0, outstanding);
    } else if (account >= 0) add(cashCode(account), note, 0, amount);
    else add(supplierCode(), note + " · آجل", 0, amount);
  } else {
    const cashReceipt = Math.max(0, amount - Number(doc.returnDueOffset || 0));
    if (cashReceipt > 0 && account >= 0) add(cashCode(account), note + " · مبلغ مسترد من المورد", cashReceipt, 0);
    if (Number(doc.returnDueOffset || 0) > 0 || account < 0) {
      add(supplierCode(), note + " · تسوية رصيد المورد", account < 0 ? amount : Number(doc.returnDueOffset || 0), 0);
    }
    if (net > 0) add(inventoryCode(), note, 0, net);
    if (tax > 0) add(inputTaxCode(), note + " · عكس ضريبة المدخلات", 0, tax);
  }

  const debitTotal = Math.round(totalOf(lines, (line) => line.debit) * 100) / 100;
  const creditTotal = Math.round(totalOf(lines, (line) => line.credit) * 100) / 100;
  if (lines.length < 2 || debitTotal <= 0 || Math.abs(debitTotal - creditTotal) > 0.01) {
    throw new Error("تعذر ترحيل الفاتورة محاسبيًا: القيد غير متزن. لم يتم حفظ الفاتورة.");
  }
  const no = "INV-" + String(doc.code || doc.id).replace(/[^A-Za-z0-9_-]/g, "").slice(-32);
  if (state.journalEntries.some((entry) => entry.no === no && entry.id !== journalId)) {
    throw new Error("رقم القيد الآلي للفاتورة مستخدم بالفعل.");
  }
  state.journalEntries.unshift({
    id: journalId,
    no,
    date,
    description: note,
    source: "فاتورة",
    branchId: doc.branchId,
    lines,
    total: debitTotal,
    status: "تمت",
    createdAt: doc.createdAt || operation.createdAt || nowIso(),
    sourceDocumentId: doc.id,
    sourceDocumentType: "invoice",
    autoGenerated: true
  });
}

function roundCommission(value: number) { return Math.round((Number(value) || 0) * 100) / 100; }

export function applyShopOperation(source: ShopSnapshot, operation: ShopOperation): ShopSnapshot {
  // Isolate every operation so a rejected operation cannot partially mutate its caller's snapshot.
  const state = normaliseSnapshot(JSON.parse(JSON.stringify(source)) as ShopSnapshot);
  const payload = operation.payload || {};
  const opDate = operation.createdAt || nowIso();

  if (operation.type === "note.save") {
    const input = payload.note as Partial<UserNote> | undefined;
    if (!input || typeof input !== "object") throw new Error("بيانات الملاحظة غير مكتملة.");
    const id = String(input.id || "").trim();
    const ownerId = String(input.ownerId || "").trim().toLowerCase().slice(0, 120);
    if (!id || !ownerId) throw new Error("بيانات الملاحظة غير مكتملة.");
    const title = String(input.title || "").trim().slice(0, 140);
    const content = String(input.content || "").slice(0, 12000);
    const rawImages = Array.isArray(input.images) ? input.images : [];
    if (!title && !content.trim() && !rawImages.length) throw new Error("اكتب عنوانًا أو محتوى أو أضف صورة للملاحظة.");
    const allowedFonts = ["Arial", "Tahoma", "Georgia", "Times New Roman", "Courier New", "Verdana"];
    const fontFamily = allowedFonts.includes(String(input.fontFamily)) ? String(input.fontFamily) : "Arial";
    const fontSize = Number(input.fontSize);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(input.color)) ? String(input.color) : "#1f2937";
    const backgroundColor = /^#[0-9a-fA-F]{6}$/.test(String(input.backgroundColor)) ? String(input.backgroundColor) : "#fffbea";
    if (rawImages.length > 8) throw new Error("يمكن إرفاق 8 صور كحد أقصى في الملاحظة الواحدة.");
    let imageBytes = 0;
    const images = rawImages.map((image) => {
      const dataUrl = String(image?.dataUrl || "");
      if (!/^data:image\/(jpeg|png|webp);base64,/i.test(dataUrl)) throw new Error("صيغة إحدى الصور غير مدعومة.");
      const approximateBytes = Math.floor(dataUrl.length * 3 / 4);
      imageBytes += approximateBytes;
      if (approximateBytes > MAX_USER_NOTE_IMAGE_BYTES) throw new Error("حجم الصورة الواحدة بعد الضغط يجب ألا يتجاوز 400 كيلوبايت.");
      return { id: String(image.id || operation.id), name: String(image.name || "صورة").slice(0, 120), dataUrl };
    });
    if (imageBytes > MAX_USER_NOTE_IMAGES_BYTES) throw new Error("إجمالي صور الملاحظة يجب ألا يتجاوز 2 ميجابايت.");
    const existing = state.notes.find((note) => note.id === id);
    if (existing && existing.ownerId.toLowerCase() !== ownerId) throw new Error("لا يمكنك تعديل ملاحظة تخص مستخدمًا آخر.");
    const otherNotesImageBytes = state.notes
      .filter((note) => note.ownerId.toLowerCase() === ownerId && note.id !== id)
      .reduce((sum, note) => sum + note.images.reduce((total, image) => total + Math.floor(image.dataUrl.length * 3 / 4), 0), 0);
    if (otherNotesImageBytes + imageBytes > MAX_USER_NOTE_IMAGES_BYTES) {
      throw new Error("إجمالي صور ملاحظات هذا المستخدم يجب ألا يتجاوز 2 ميجابايت.");
    }
    const clean: UserNote = {
      id, ownerId, title, content, fontFamily,
      fontSize: Number.isFinite(fontSize) ? Math.max(12, Math.min(32, Math.round(fontSize))) : 16,
      color, backgroundColor, images,
      createdAt: String(existing?.createdAt || input.createdAt || opDate),
      updatedAt: opDate
    };
    if (existing) Object.assign(existing, clean);
    else state.notes.unshift(clean);
    return recalculate(state);
  }

  if (operation.type === "note.delete") {
    const noteId = String(payload.noteId || "");
    const ownerId = String(payload.ownerId || "").trim().toLowerCase();
    const note = state.notes.find((entry) => entry.id === noteId);
    if (!note) return recalculate(state);
    if (!ownerId || note.ownerId.toLowerCase() !== ownerId) throw new Error("لا يمكنك حذف ملاحظة تخص مستخدمًا آخر.");
    state.notes = state.notes.filter((entry) => entry.id !== noteId);
    return recalculate(state);
  }

  if(operation.type==="contact.save"){
    const input=payload.contact as Partial<PhoneContact>|undefined,ownerId=String(payload.ownerId||"").trim().toLowerCase().slice(0,120);
    if(!ownerId||!input)throw new Error("تعذر تحديد صاحب جهة الاتصال.");
    const id=String(input.id||"").trim(),name=String(input.name||"").trim().slice(0,160),phone=String(input.phone||"").trim().slice(0,40);
    if(!id||!name||!phone)throw new Error("اسم جهة الاتصال ورقم الهاتف مطلوبان.");
    const norm=(v:string)=>v.replace(/[\s().-]/g,"").replace(/^00/,"+"),dup=state.contacts.find(c=>c.ownerId===ownerId&&c.id!==id&&[c.phone,...c.additionalPhones].some(v=>norm(v)===norm(phone)));
    if(dup)throw new Error("رقم الهاتف مسجل بالفعل باسم "+dup.name+" في دليل هاتفك.");
    const old=state.contacts.find(c=>c.id===id);if(old&&old.ownerId!==ownerId)throw new Error("لا يمكنك تعديل جهة اتصال تخص مستخدمًا آخر.");
    const clean:PhoneContact={id,ownerId,name,phone,additionalPhones:Array.isArray(input.additionalPhones)?[...new Set(input.additionalPhones.map(String).map(v=>v.trim()).filter(Boolean))].slice(0,10):[],company:String(input.company||"").slice(0,160),email:String(input.email||"").slice(0,160),address:String(input.address||"").slice(0,300),notes:String(input.notes||"").slice(0,2000),category:String(input.category||"أخرى").slice(0,60),createdAt:String(old?.createdAt||input.createdAt||opDate),updatedAt:opDate};
    if(old)Object.assign(old,clean);else state.contacts.unshift(clean);return recalculate(state);
  }
  if(operation.type==="contact.delete"){
    const ownerId=String(payload.ownerId||"").trim().toLowerCase(),id=String(payload.contactId||""),c=state.contacts.find(x=>x.id===id);
    if(c&&(!ownerId||c.ownerId!==ownerId))throw new Error("لا يمكنك حذف جهة اتصال تخص مستخدمًا آخر.");
    state.contacts=state.contacts.filter(x=>x.id!==id||x.ownerId!==ownerId);return recalculate(state);
  }
  if(operation.type==="contacts.import"){
    const ownerId=String(payload.ownerId||"").trim().toLowerCase().slice(0,120),rows=Array.isArray(payload.contacts)?payload.contacts as Array<Partial<PhoneContact>>:[];
    if(!ownerId||!rows.length||rows.length>5000)throw new Error("ملف الاستيراد يجب أن يحتوي على 1 إلى 5000 جهة اتصال.");
    const norm=(v:string)=>v.replace(/[\s().-]/g,"").replace(/^00/,"+");
    for(const row of rows){const name=String(row?.name||"").trim().slice(0,160),phone=String(row?.phone||"").trim().slice(0,40);if(!name||!phone)continue;
      const old=state.contacts.find(c=>c.ownerId===ownerId&&[c.phone,...c.additionalPhones].some(v=>norm(v)===norm(phone)));
      if(old){old.company=old.company||String(row.company||"").slice(0,160);old.email=old.email||String(row.email||"").slice(0,160);old.address=old.address||String(row.address||"").slice(0,300);old.notes=old.notes||String(row.notes||"").slice(0,2000);old.updatedAt=opDate;}
      else state.contacts.unshift({id:"contact-"+Math.random().toString(36).slice(2)+Date.now(),ownerId,name,phone,additionalPhones:Array.isArray(row.additionalPhones)?row.additionalPhones.slice(0,10).map(String):[],company:String(row.company||"").slice(0,160),email:String(row.email||"").slice(0,160),address:String(row.address||"").slice(0,300),notes:String(row.notes||"").slice(0,2000),category:String(row.category||"أخرى"),createdAt:opDate,updatedAt:opDate});
    }return recalculate(state);
  }

  if (operation.type === "rename") {
    const name = String(payload.name ?? operation.name ?? "").trim().slice(0, 80);
    if (!name) throw new Error("اسم المنصة مطلوب.");
    state.name = name;
    return recalculate(state);
  }

  if (operation.type === "data.import") {
    const entries = Array.isArray(payload.entries) ? payload.entries as Array<{ type?: string; payload?: Record<string, unknown> }> : [];
    if (!entries.length || entries.length > 5000) throw new Error("ملف الاستيراد يجب أن يحتوي على 1 إلى 5000 سجل.");
    // Work on an isolated deep copy so a rejected row cannot leave earlier rows partially applied.
    let importedState = normaliseSnapshot(JSON.parse(JSON.stringify(state)) as ShopSnapshot);
    entries.forEach((entry, index) => {
      if (!entry || !["item.save", "party.save"].includes(String(entry.type || "")) || !entry.payload) {
        throw new Error("نوع سجل غير مسموح في الاستيراد عند السطر " + (index + 1) + ".");
      }
      importedState = applyShopOperation(importedState, {
        id: String(operation.id) + "-import-" + index,
        type: String(entry.type),
        payload: entry.payload,
        createdAt: opDate
      });
    });
    Object.assign(state, importedState);
    return recalculate(state);
  }

  // Compatibility for quick entries created by the first version of REE.
  if (operation.type === "sale" || operation.type === "purchase" || operation.type === "expense") {
    const amount = Number(operation.amount);
    const account = Number(operation.account ?? 0);
    requirePositive(amount, "المبلغ");
    if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("الحساب غير صحيح.");
    if (operation.type !== "sale" && state.balances[account] < amount) throw new Error("الرصيد لا يكفي.");
    state.balances[account] += operation.type === "sale" ? amount : -amount;
    if (operation.type === "sale") state.week[6] += amount;
    if (operation.type === "purchase") state.buy += amount;
    if (operation.type === "expense") state.exp += amount;
    const cashCode = cashAccountCode(state, account);
    const branchId = primaryBranchId(state);
    const date = String(opDate).slice(0, 10);
    if (operation.type === "sale") ensureFinanceAccount(state, "41", "إيرادات النشاط", "4");
    if (operation.type === "purchase") ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
    if (operation.type === "expense") ensureFinanceAccount(state, "51", "مصروفات التشغيل", "5");
    const counterpart = operation.type === "sale"
      ? ensureFinanceAccount(state, "4101", "مبيعات البضائع", "41").code
      : operation.type === "purchase"
        ? ensureFinanceAccount(state, "1201", "المخزون", "12").code
        : ensureFinanceAccount(state, "5101", "مصروفات عامة", "51").code;
    const legacyLines: JournalLine[] = operation.type === "sale"
      ? [{ account: cashCode, note: String(operation.note || "بيع قديم"), debit: amount, credit: 0 }, { account: counterpart, note: String(operation.note || "بيع قديم"), debit: 0, credit: amount }]
      : operation.type === "purchase"
        ? [{ account: counterpart, note: String(operation.note || "شراء قديم"), debit: amount, credit: 0 }, { account: cashCode, note: String(operation.note || "شراء قديم"), debit: 0, credit: amount }]
        : [{ account: counterpart, note: String(operation.note || "مصروف قديم"), debit: amount, credit: 0 }, { account: cashCode, note: String(operation.note || "مصروف قديم"), debit: 0, credit: amount }];
    appendBalancedJournal(state, { id: "legacy-entry:" + operation.id, no: "LEG-" + operation.id.slice(-20), date, branchId, description: String(operation.note || operation.type), source: "حركة سريعة قديمة", lines: legacyLines, total: amount, status: "تمت", createdAt: opDate, sourceDocumentId: operation.id, autoGenerated: true });
    addLedger(state, operation, account, operation.type === "sale" ? amount : -amount, String(operation.note || operation.type), date, branchId);
    addTransaction(state, operation, operation.type === "sale" ? "بيع" : operation.type === "purchase" ? "شراء" : "مصروف", String(operation.note || ""), account, amount);
    return recalculate(state);
  }

  switch (operation.type) {
    case "crm.lead.save": {
      const input = payload.lead as CRMLead;
      if (!input || !String(input.name || "").trim() || !String(input.id || "")) throw new Error("اسم العميل المحتمل مطلوب.");
      const stages: CRMLead["stage"][] = ["جديدة", "تم التواصل", "مؤهلة", "عرض سعر", "تفاوض", "تم كسبها", "مفقودة"];
      if (!stages.includes(input.stage)) throw new Error("مرحلة الصفقة غير صحيحة.");
      const value = Number(input.expectedValue || 0);
      if (!Number.isFinite(value) || value < 0) throw new Error("القيمة المتوقعة لا يمكن أن تكون سالبة.");
      const phone = String(input.phone || "").replace(/[\s()-]/g, "");
      if (phone && state.crmLeads.some((lead) => lead.id !== input.id && String(lead.phone || "").replace(/[\s()-]/g, "") === phone)) {
        throw new Error("رقم الهاتف مسجل بالفعل في عميل محتمل آخر.");
      }
      const current = state.crmLeads.find((lead) => lead.id === input.id);
      if (current?.partyId && input.stage !== "تم كسبها") throw new Error("لا يمكن إعادة صفقة محولة إلى عميل إلى مرحلة سابقة.");
      const clean: CRMLead = {
        ...input, name: String(input.name).trim(), company: String(input.company || "").trim(),
        phone, email: String(input.email || "").trim().toLowerCase(), expectedValue: value,
        owner: String(input.owner || "").trim(), nextFollowUp: String(input.nextFollowUp || ""),
        notes: String(input.notes || ""), activities: current?.activities || (Array.isArray(input.activities) ? input.activities : []),
        createdAt: current?.createdAt || input.createdAt || opDate, updatedAt: opDate
      };
      const index = state.crmLeads.findIndex((lead) => lead.id === clean.id);
      if (index >= 0) state.crmLeads[index] = clean; else state.crmLeads.unshift(clean);
      break;
    }
    case "crm.activity.add": {
      const lead = state.crmLeads.find((entry) => entry.id === String(payload.leadId || ""));
      const activity = payload.activity as CRMActivity;
      if (!lead || !activity || !String(activity.text || "").trim()) throw new Error("اكتب تفاصيل المتابعة أولًا.");
      if (!["اتصال", "اجتماع", "بريد", "ملاحظة"].includes(activity.type)) throw new Error("نوع المتابعة غير صحيح.");
      if (lead.partyId) throw new Error("تم تحويل العميل المحتمل إلى حساب عميل؛ أضف المتابعة من سجل العميل.");
      if (lead.activities.some((item) => item.id === activity.id)) break;
      lead.activities.unshift({ ...activity, text: String(activity.text).trim(), date: activity.date || opDate, user: String(activity.user || "") });
      lead.updatedAt = opDate;
      break;
    }
    case "crm.lead.convert": {
      const lead = state.crmLeads.find((entry) => entry.id === String(payload.leadId || ""));
      if (!lead) throw new Error("العميل المحتمل غير موجود.");
      if (lead.partyId) throw new Error("تم تحويل العميل المحتمل إلى حساب عميل بالفعل.");
      if (["مفقودة", "جديدة"].includes(lead.stage)) throw new Error("تواصل مع العميل وتأهلت الصفقة قبل تحويلها إلى عميل.");
      const phone = String(lead.phone || "").replace(/[\s()-]/g, "");
      const email = String(lead.email || "").trim().toLowerCase();
      const existing = state.parties.find((party) => party.c === 1 && (
        (phone && String(party.phone || "").replace(/[\s()-]/g, "") === phone) ||
        (email && String(party.email || "").trim().toLowerCase() === email)
      ));
      const partyId = existing?.id || ("crm-" + lead.id);
      if (!existing) {
        state.parties.unshift({
          id: partyId, n: lead.name, phone: lead.phone, c: 1, bal: 0,
          email: lead.email, contactName: lead.name, notes: lead.notes
        });
      }
      lead.partyId = partyId;
      lead.stage = "تم كسبها";
      lead.updatedAt = opDate;
      break;
    }
    case "crm.lead.delete": {
      const lead = state.crmLeads.find((entry) => entry.id === String(payload.leadId || ""));
      if (!lead) throw new Error("العميل المحتمل غير موجود.");
      if (lead.partyId) throw new Error("لا يمكن حذف صفقة تم تحويلها إلى حساب عميل.");
      state.crmLeads = state.crmLeads.filter((entry) => entry.id !== lead.id);
      break;
    }
    case "project.save": {
      const input = payload.project as ERPProject;
      if (!input || !String(input.id || "") || !String(input.name || "").trim()) throw new Error("اسم المشروع مطلوب.");
      const budget = Number(input.budget || 0);
      if (!Number.isFinite(budget) || budget < 0) throw new Error("ميزانية المشروع غير صحيحة.");
      if (input.startDate && input.dueDate && input.dueDate < input.startDate) throw new Error("تاريخ نهاية المشروع يسبق تاريخ بدايته.");
      const current = state.projects.find((project) => project.id === input.id);
      if (current?.status === "مكتمل" && input.status !== "مكتمل") throw new Error("لا يمكن إعادة فتح مشروع مكتمل من نموذج التعديل.");
      const clean: ERPProject = { ...input, name: String(input.name).trim(), code: String(input.code || "").trim(), budget, createdAt: current?.createdAt || input.createdAt || opDate, updatedAt: opDate };
      const duplicateCode = clean.code && state.projects.some((project) => project.id !== clean.id && project.code === clean.code);
      if (duplicateCode) throw new Error("كود المشروع مستخدم بالفعل.");
      const index = state.projects.findIndex((project) => project.id === clean.id);
      if (index >= 0) state.projects[index] = clean; else state.projects.unshift(clean);
      break;
    }
    case "project.delete": {
      const projectId = String(payload.projectId || "");
      const linkedTasks = state.projectTasks.filter((task) => task.projectId === projectId);
      if (linkedTasks.some((task) => !["مكتملة", "ملغاة"].includes(task.status))) throw new Error("أغلق أو ألغِ المهام المفتوحة قبل حذف المشروع.");
      state.projectTasks = state.projectTasks.filter((task) => task.projectId !== projectId);
      state.projects = state.projects.filter((project) => project.id !== projectId);
      break;
    }
    case "project.task.save": {
      const input = payload.task as ERPTask;
      if (!input || !String(input.id || "") || !String(input.projectId || "") || !String(input.title || "").trim()) throw new Error("عنوان المهمة والمشروع مطلوبان.");
      if (!state.projects.some((project) => project.id === input.projectId && project.status !== "ملغي")) throw new Error("المشروع غير موجود أو ملغي.");
      if (input.startDate && input.dueDate && input.dueDate < input.startDate) throw new Error("تاريخ استحقاق المهمة يسبق تاريخ بدايتها.");
      const estimates = [Number(input.estimateHours || 0), Number(input.actualHours || 0)];
      if (estimates.some((value) => !Number.isFinite(value) || value < 0)) throw new Error("ساعات المهمة غير صحيحة.");
      const current = state.projectTasks.find((task) => task.id === input.id);
      const clean: ERPTask = { ...input, title: String(input.title).trim(), description: String(input.description || ""), comments: current?.comments || (Array.isArray(input.comments) ? input.comments : []), createdAt: current?.createdAt || input.createdAt || opDate, updatedAt: opDate };
      const index = state.projectTasks.findIndex((task) => task.id === clean.id);
      if (index >= 0) state.projectTasks[index] = clean; else state.projectTasks.unshift(clean);
      break;
    }
    case "project.task.status": {
      const task = state.projectTasks.find((entry) => entry.id === String(payload.taskId || ""));
      const status = String(payload.status || "");
      if (!task) throw new Error("المهمة غير موجودة.");
      if (!["جديدة", "قيد التنفيذ", "بانتظار", "مكتملة", "ملغاة"].includes(status)) throw new Error("حالة المهمة غير صحيحة.");
      task.status = status as ERPTask["status"];
      task.updatedAt = opDate;
      break;
    }
    case "project.task.comment": {
      const task = state.projectTasks.find((entry) => entry.id === String(payload.taskId || ""));
      const comment = payload.comment as ERPTaskComment;
      if (!task || !comment || !String(comment.text || "").trim()) throw new Error("اكتب تحديث المهمة أولًا.");
      if (task.comments.some((entry) => entry.id === comment.id)) break;
      task.comments.unshift({ ...comment, text: String(comment.text).trim(), createdAt: comment.createdAt || opDate });
      task.updatedAt = opDate;
      break;
    }
    case "project.task.delete": {
      const taskId = String(payload.taskId || "");
      if (!state.projectTasks.some((task) => task.id === taskId)) throw new Error("المهمة غير موجودة.");
      state.projectTasks = state.projectTasks.filter((task) => task.id !== taskId);
      break;
    }
    case "delivery.create": {
      const input = payload.order as DeliveryOrder;
      if (!input || !Array.isArray(input.lines) || !input.lines.length) throw new Error("أضف أصناف طلب الشحن.");
      const party = findParty(state, input.partyId, 1);
      const phone = String(input.phone || party.phone || "").trim();
      const address = String(input.address || party.address1 || "").trim();
      if (!phone || !address) throw new Error("رقم الهاتف وعنوان التسليم مطلوبان.");
      const branchId = String(input.branchId || "");
      if (!state.branches.some((x) => x.id === branchId && !x.off)) throw new Error("اختر فرعًا نشطًا.");
      let gross = 0;
      let discountTotal = 0;
      const requestedSourceSystem = String(input.sourceSystem || "clothing").trim();
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(requestedSourceSystem)) throw new Error("مجال طلب الشحن غير صحيح.");
      const sourceSystem = requestedSourceSystem;
      const promotionDate = today();
      const lines = input.lines.map((line) => {
        const item = findItem(state, line.itemId);
        const variant = line.variantId ? item.variants?.find((x) => x.id === line.variantId && !x.off) : undefined;
        if (item.variants?.length && !variant) throw new Error("حدد خاصية الصنف المطلوبة قبل إنشاء طلب الشحن.");
        requirePositive(Number(line.q), "الكمية");
        const quantity = Number(line.q);
        const price = Number(variant?.price ?? item.price);
        const cost = Number(variant?.cost ?? item.cost);
        if (!Number.isFinite(price) || price < 0) throw new Error("سعر الصنف غير صحيح.");
        const available = variant ? Number(variant.stock[branchId] || 0) : Number(item.stock[branchId] || 0);
        if (available < quantity) throw new Error("المخزون لا يكفي لطلب الشحن: " + item.n);
        gross += quantity * price;
        {
          const bestDiscount = state.clothingPromotions
            .filter((promotion) => (String(promotion.sourceSystem || "") === sourceSystem || ((sourceSystem === "clothing-commerce" || sourceSystem === "clothing") && (String(promotion.sourceSystem || "") === "clothing" || !String(promotion.sourceSystem || "")))) && promotion.active && promotion.startsAt <= promotionDate && promotion.endsAt >= promotionDate &&
              (promotion.target === "all" || (promotion.target === "category" && promotion.targetId === item.cat) ||
                (promotion.target === "item" && promotion.targetId === item.id)))
            .reduce((best, promotion) => Math.max(best, Math.min(price,
              promotion.kind === "p" ? price * Number(promotion.value) / 100 : Number(promotion.value))), 0);
          discountTotal += quantity * bestDiscount;
        }
        return { ...line, q: quantity, p: price, cost };
      });
      const shippingFee = Number(input.shippingFee || 0);
      if (!Number.isFinite(shippingFee) || shippingFee < 0) throw new Error("مصاريف الشحن غير صحيحة.");
      const id = String(input.id || operation.id);
      if (state.deliveryOrders.some((x) => x.id === id)) break;
      const cleanDiscount = Math.round(discountTotal * 100) / 100;
      state.deliveryOrders.unshift({ ...input, id, code: String(input.code || "SHP-" + String(state.deliveryOrders.length + 1).padStart(6, "0")), partyId: party.id, phone, address, branchId, lines, shippingFee, discountTotal: cleanDiscount, sourceSystem, total: Math.round((gross - cleanDiscount + shippingFee) * 100) / 100, status: "جديد", company: String(input.company || ""), trackingNo: String(input.trackingNo || ""), notes: String(input.notes || ""), createdAt: input.createdAt || opDate });
      break;
    }
    case "delivery.update": {
      const order = state.deliveryOrders.find((x) => x.id === String(payload.orderId || ""));
      if (!order) throw new Error("طلب الشحن غير موجود.");
      const status = String(payload.status || "");
      if (!["جديد", "قيد التجهيز", "خرج للشحن", "تم التسليم", "ملغي"].includes(status)) throw new Error("حالة الشحن غير صحيحة.");
      if (order.status === "تم التسليم" || order.status === "ملغي") throw new Error("لا يمكن تغيير طلب تم تسليمه أو إلغاؤه.");
      const transitions: Record<DeliveryOrder["status"], DeliveryOrder["status"][]> = {
        "جديد": ["قيد التجهيز", "ملغي"],
        "قيد التجهيز": ["خرج للشحن", "ملغي"],
        "خرج للشحن": ["تم التسليم"],
        "تم التسليم": [],
        "ملغي": []
      };
      if (status !== order.status && !transitions[order.status]?.includes(status as DeliveryOrder["status"])) {
        throw new Error("انتقال حالة الشحنة غير مسموح. اتبع التسلسل: جديد، قيد التجهيز، خرج للشحن، تم التسليم.");
      }
      if (status === "تم التسليم") {
        const invoiceId = operation.id + "-delivery-invoice";
        // Mark the server-stored order as the source of this invoice before posting it.
        // The outer operation is atomic, so a failed invoice rolls this transition back.
        order.status = "تم التسليم";
        order.invoiceId = invoiceId;
        const invoice = {
          id: invoiceId, deliveryOrderId: order.id, code: "SHP-INV-" + order.code,
          name: "المبيعات", partyId: order.partyId, branchId: order.branchId, cart: order.lines,
          disc: Number(order.discountTotal || 0), shippingFee: order.shippingFee, total: order.total, sourceSystem: order.sourceSystem, refId: null, sellerId: null,
          pay: -1, paidAmount: 0, paymentParts: [], reason: "فاتورة أوردر شحن " + order.code,
          date: today(), hour: new Date().getHours(), createdAt: opDate
        } as InvoiceDoc;
        const posted = applyShopOperation(state, { id: operation.id + "-post-delivery", type: "invoice.create", createdAt: opDate, payload: { invoice } });
        Object.assign(state, posted);
      }
      const updatedOrder = state.deliveryOrders.find((x) => x.id === String(payload.orderId || ""));
      if (!updatedOrder) throw new Error("تعذر تحديث طلب الشحن.");
      updatedOrder.status = status as DeliveryOrder["status"];
      updatedOrder.company = String(payload.company ?? updatedOrder.company);
      updatedOrder.trackingNo = String(payload.trackingNo ?? updatedOrder.trackingNo);
      break;
    }
    case "promotion.save": {
      const input = payload.promotion as ClothingPromotion;
      if (!input || !String(input.name || "").trim()) throw new Error("اسم العرض مطلوب.");
      const value = Number(input.value);
      if (!Number.isFinite(value) || value <= 0 || (input.kind === "p" && value > 100)) throw new Error("قيمة العرض غير صحيحة.");
      if (input.target === "category" && !state.categories.includes(input.targetId)) throw new Error("التصنيف المحدد غير موجود.");
      if (input.target === "item" && !state.items.some((x) => x.id === input.targetId)) throw new Error("الصنف المحدد غير موجود.");
      if (!input.startsAt || !input.endsAt || input.endsAt < input.startsAt) throw new Error("راجع تاريخ بداية ونهاية العرض.");
      const sourceSystem = String(input.sourceSystem || "clothing").trim();
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(sourceSystem)) throw new Error("مجال العرض غير صحيح.");
      const clean = { ...input, id: String(input.id || operation.id), name: String(input.name).trim(), value, active: input.active !== false, sourceSystem };
      const index = state.clothingPromotions.findIndex((x) => x.id === clean.id);
      if (index >= 0) state.clothingPromotions[index] = clean; else state.clothingPromotions.unshift(clean);
      break;
    }
    case "promotion.delete": {
      state.clothingPromotions = state.clothingPromotions.filter((x) => x.id !== String(payload.promotionId || ""));
      break;
    }
    case "cashier.discount.limit": {
      const limit = Number(payload.percent);
      if (!Number.isFinite(limit) || limit < 0 || limit > 100) throw new Error("حد الخصم يجب أن يكون بين 0 و100٪.");
      state.systemSettings.preferences = { ...(state.systemSettings.preferences || {}), cashierDiscountLimitPercent: limit };
      break;
    }
    case "capital.move": {
      const kind = payload.kind === "سحب" ? "سحب" : "إضافة";
      const amount = Number(payload.amount), account = Number(payload.account);
      requirePositive(amount, "مبلغ رأس المال");
      if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("الحساب المالي غير صحيح.");
      const sign = kind === "إضافة" ? 1 : -1;
      if (sign < 0 && state.balances[account] < amount) throw new Error("رصيد الحساب لا يكفي للسحب.");
      state.balances[account] += sign * amount;
      const sourceSystem = String(payload.sourceSystem || "").trim();
      if (sourceSystem && !/^[a-z0-9][a-z0-9-]{0,63}$/i.test(sourceSystem)) throw new Error("مجال حركة رأس المال غير صحيح.");
      const capitalBranchId = String(payload.branchId || primaryBranchId(state));
      state.capitalMovements.unshift({ id: operation.id, date: today(), kind, amount, account: account as AccountIndex, note: String(payload.note || "").trim(), branchId: capitalBranchId, ...(sourceSystem ? { sourceSystem } : {}) });
      const cashCode = ["1101", "1102", "1103"][account];
      const capitalCode = "3101";
      if (!state.financeAccounts.some((entry) => entry.code === cashCode && entry.active) || !state.financeAccounts.some((entry) => entry.code === capitalCode && entry.active)) throw new Error("حساب النقدية أو رأس المال غير موجود في دليل الحسابات.");
      const lines: JournalLine[] = kind === "إضافة"
        ? [{ account: cashCode, note: "إيداع رأس مال", debit: amount, credit: 0 }, { account: capitalCode, note: "رأس المال المدفوع", debit: 0, credit: amount }]
        : [{ account: capitalCode, note: "مسحوبات المالك", debit: amount, credit: 0 }, { account: cashCode, note: "سحب من الخزينة", debit: 0, credit: amount }];
      state.journalEntries.unshift({ id: operation.id + "-capital-entry", no: "CAP-" + String(state.capitalMovements.length).padStart(6, "0"), date: today(), branchId: capitalBranchId, description: (kind === "إضافة" ? "إضافة رأس مال" : "سحب من رأس المال") + (payload.note ? " · " + String(payload.note) : ""), source: "رأس المال", lines, total: amount, status: "تمت", createdAt: opDate, sourceDocumentId: operation.id, autoGenerated: true });
      addLedger(state, operation, account, sign * amount, (kind === "إضافة" ? "إضافة رأس مال" : "سحب من رأس المال") + (payload.note ? " · " + String(payload.note) : ""), today(), capitalBranchId);
      addTransaction(state, operation, kind === "إضافة" ? "إضافة رأس مال" : "سحب رأس مال", String(payload.note || ""), account, amount);
      break;
    }
    case "shift.open": {
      const cashier = String(payload.cashier || "").trim();
      const branchId = String(payload.branchId || "");
      const openingCash = Math.round(Number(payload.openingCash) * 100) / 100;
      if (!cashier) throw new Error("اسم الكاشير مطلوب.");
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر فرعًا نشطًا.");
      if (!Number.isFinite(openingCash) || openingCash < 0) throw new Error("عهدة بداية الوردية غير صحيحة.");
      const normalizedCashierInput = cashier.trim().toLocaleLowerCase();
      const cashierUser = state.users.find((user) =>
        String(user.user || "").trim().toLocaleLowerCase() === normalizedCashierInput ||
        String(user.n || "").trim().toLocaleLowerCase() === normalizedCashierInput
      );
      const cashierAliases = new Set([cashier, cashierUser?.user || "", cashierUser?.n || ""].filter(Boolean));
      if (state.cashierShifts.some((shift) => cashierAliases.has(shift.cashier) && shift.branchId === branchId && shift.status === "مفتوحة")) throw new Error("لدى هذا الكاشير وردية مفتوحة بالفعل في الفرع.");
      const shiftId = String(payload.shiftId || operation.id);
      const deviceId = String(payload.deviceId || "");
      const posTreasuryId = String(payload.posTreasuryId || "");
      const posConfig = state.systemSettings.preferences?.pos;
      const devices = posConfig && typeof posConfig === "object" && !Array.isArray(posConfig)
        ? (Array.isArray((posConfig as Record<string, unknown>).devices) ? (posConfig as Record<string, unknown>).devices as Array<Record<string, unknown>> : [])
        : [];
      let deviceName = String(payload.deviceName || "");
      let deviceMode: "custody" | "drawer" = "custody";
      let posTreasuryName = "";
      let openingTreasuryName = "";
      if (devices.some((device) => device.active !== false)) {
        const device = devices.find((entry) => entry.id === deviceId && entry.active !== false && entry.branchId === branchId);
        if (!device) throw new Error("اختر جهاز نقاط بيع نشطًا ومخصصًا للفرع.");
        if (state.cashierShifts.some((shift) => shift.deviceId === deviceId && shift.status === "مفتوحة")) throw new Error("يوجد بالفعل جلسة مفتوحة على جهاز نقاط البيع المحدد.");
        if (devices.some((entry) => entry.id !== deviceId && entry.active !== false && String(entry.treasuryId || "") === posTreasuryId)) throw new Error("صندوق نقاط البيع مرتبط بجهاز آخر بالفعل.");
        if (String(device.treasuryId || "") !== posTreasuryId) throw new Error("خزينة جهاز نقاط البيع لا تطابق إعداد الجهاز.");
        deviceName = String(device.name || deviceName);
        deviceMode = device.sessionMode === "drawer" || device.mode === "drawer" ? "drawer" : "custody";
        const previousDeviceShift = deviceMode === "drawer"
          ? state.cashierShifts
              .filter((entry) => entry.deviceId === deviceId && entry.branchId === branchId && entry.status === "مغلقة" && Number.isFinite(Number(entry.closingCash)))
              .sort((a, b) => Date.parse(String(b.closedAt || b.openedAt)) - Date.parse(String(a.closedAt || a.openedAt)))[0]
          : undefined;
        const carriedDrawerCash = previousDeviceShift?.deviceMode === "drawer"
          ? Math.round(Number(previousDeviceShift.drawerCarryForward ?? previousDeviceShift.closingCash ?? 0) * 100) / 100
          : null;
        if (carriedDrawerCash !== null && Math.abs(openingCash - carriedDrawerCash) > 0.01) {
          throw new Error("وضع الدرج النقدي يتطلب ترحيل رصيد الجلسة السابقة كما هو: " + carriedDrawerCash.toFixed(2));
        }
        const till = state.treasuries.find((entry) => entry.id === posTreasuryId && entry.active && entry.branchId === branchId);
        if (!till || till.type !== "cash" || !till.receive || !till.issue) throw new Error("اربط جهاز نقاط البيع بخزينة نقدية نشطة تسمح بالاستلام والصرف.");
        if (till.category !== "pos") throw new Error("الخزينة المرتبطة بالجهاز يجب أن تكون من نوع صناديق نقاط البيع.");
        if (devices.some((entry) => entry.id !== deviceId && entry.active !== false && state.treasuries.some((treasury) => treasury.id === String(entry.treasuryId || "") && treasury.code === till.code))) throw new Error("كل جهاز نقاط بيع يحتاج حسابًا محاسبيًا مستقلًا.");
        posTreasuryName = till.name;
        if (openingCash > 0 && carriedDrawerCash === null) {
          if (openingCash > state.balances[0] + 0.001) throw new Error("رصيد الخزينة النقدية لا يكفي لصرف عهدة بداية الوردية.");
          const openingTreasuryId = String(payload.openingTreasuryId || "");
          const source = state.treasuries.find((entry) => entry.id === openingTreasuryId && entry.active && entry.branchId === branchId);
          if (!source || source.type !== "cash" || !source.issue || source.id === till.id || source.category === "pos") throw new Error("اختر خزينة نقدية مصدرًا لعهدة البداية.");
          const sourceCode = paymentLineTreasuryCode(state, { account: 0, amount: openingCash, treasuryId: source.id }, false, branchId);
          const tillCode = paymentLineTreasuryCode(state, { account: 0, amount: openingCash, treasuryId: till.id }, true, branchId);
          if (sourceCode === tillCode) throw new Error("يجب ربط صندوق نقاط البيع بحساب محاسبي مختلف عن خزينة مصدر العهدة.");
          openingTreasuryName = source.name;
          appendBalancedJournal(state, {
            id: "shift-opening:" + shiftId, no: "POS-OPEN-" + shiftId.slice(-10),
            date: today(), branchId, description: "تحويل عهدة بداية الوردية إلى " + till.name,
            source: "فتح وردية نقاط البيع",
            sourceDocumentId: shiftId,
            lines: [
              { account: tillCode, note: "عهدة بداية جهاز " + deviceName, debit: openingCash, credit: 0 },
              { account: sourceCode, note: "تحويل من " + source.name, debit: 0, credit: openingCash }
            ],
            total: openingCash, status: "تمت", createdAt: opDate, autoGenerated: true
          });
        }
      } else if (deviceId || posTreasuryId) {
        throw new Error("لا يوجد جهاز نقاط بيع نشط مطابق للإعدادات.");
      }
      // A cashier is also available as a seller after their first shift registration.
      // Keep one employee identity and link the seller record to it; never match by
      // username text alone when a stable user ID is available.
      const normalizedCashierName = cashier.trim().toLocaleLowerCase();
      const cashierUsername = String(cashierUser?.user || "").trim();
      const matchingExistingSeller = state.sellers.find((seller) => cashierUsername
        ? String(seller.user || "").trim().toLocaleLowerCase() === cashierUsername.toLocaleLowerCase()
        : String(seller.n || "").trim().toLocaleLowerCase() === normalizedCashierName && seller.branchId === branchId
      );
      let cashierEmployee = cashierUser?.id
        ? state.hrms.employees.find((employee) => employee.userId === cashierUser.id)
        : undefined;
      if (!cashierEmployee && matchingExistingSeller?.employeeId) {
        cashierEmployee = state.hrms.employees.find((employee) => employee.id === matchingExistingSeller.employeeId);
      }
      if (!cashierEmployee) {
        cashierEmployee = state.hrms.employees.find((employee) =>
          String(employee.name || "").trim().toLocaleLowerCase() === normalizedCashierName &&
          String(employee.branchId || "") === branchId &&
          (!cashierUser?.id || !employee.userId || employee.userId === cashierUser.id)
        );
      }
      if (cashierEmployee?.status === "موقوف") {
        throw new Error("الموظف المرتبط بهذا الكاشير موقوف؛ راجع ملف الموظف قبل فتح الوردية.");
      }
      if (!cashierEmployee) {
        const employeeId = "cashier-employee:" + (cashierUser?.id || shiftId);
        const employeeCode = "EMP-CASH-" + shiftId.slice(-8).toUpperCase();
        cashierEmployee = {
          id: employeeId,
          code: employeeCode,
          name: cashierUser?.n || cashier,
          jobTitle: "كاشير",
          branchId,
          status: "نشط",
          basicSalary: 0,
          isSeller: true,
          commissionRate: 0,
          commissionToPayroll: false,
          ...(cashierUser?.id ? { userId: cashierUser.id } : {})
        };
        state.hrms.employees.push(cashierEmployee);
      } else {
        cashierEmployee.isSeller = true;
        if (!cashierEmployee.jobTitle) cashierEmployee.jobTitle = "كاشير";
        if (!cashierEmployee.branchId) cashierEmployee.branchId = branchId;
        if (!cashierEmployee.userId && cashierUser?.id) cashierEmployee.userId = cashierUser.id;
      }
      let cashierSeller = state.sellers.find((seller) => seller.employeeId === cashierEmployee!.id) || matchingExistingSeller;
      if (!cashierSeller) {
        const sellerId = "cashier-seller:" + cashierEmployee.id;
        cashierSeller = {
          id: sellerId,
          n: String(cashierEmployee.name || cashier),
          code: "SELL-CASH-" + shiftId.slice(-8).toUpperCase(),
          branchId: String(cashierEmployee.branchId || branchId),
          user: cashierUsername,
          employeeId: cashierEmployee.id,
          payrollToEmployee: Boolean(cashierEmployee.commissionToPayroll),
          rate: Math.max(0, Math.min(100, Number(cashierEmployee.commissionRate || 0)))
        };
        state.sellers.push(cashierSeller);
      } else {
        cashierSeller.employeeId = cashierEmployee.id;
        cashierSeller.n = String(cashierEmployee.name || cashier);
        if (!cashierSeller.user && cashierUsername) cashierSeller.user = cashierUsername;
      }
      state.cashierShifts.unshift({
        id: shiftId, code: String(payload.code || "POS-" + String(state.cashierShifts.length + 1).padStart(6, "0")),
        cashier, branchId, openingCash, openedAt: opDate, status: "مفتوحة",
        cashierEmployeeId: cashierEmployee.id,
        cashierSellerId: cashierSeller.id,
        ...(deviceId ? { deviceId, deviceName, deviceMode, posTreasuryId, posTreasuryName, openingTreasuryId: String(payload.openingTreasuryId || ""), openingTreasuryName } : {})
      });
      break;
    }
    case "shift.cash.transfer": {
      const shift = state.cashierShifts.find((entry) => entry.id === String(payload.shiftId || "") && entry.status === "مفتوحة");
      if (!shift || !shift.posTreasuryId) throw new Error("لا توجد جلسة مفتوحة مرتبطة بصندوق نقاط البيع.");
      const kind = payload.kind === "استلام نقدي" ? "استلام نقدي" : payload.kind === "تسليم نقدي" ? "تسليم نقدي" : "";
      if (!kind) throw new Error("نوع حركة الصندوق غير صحيح.");
      const amount = Math.round(Number(payload.amount) * 100) / 100;
      requirePositive(amount, "مبلغ حركة الصندوق");
      const branchId = String(payload.branchId || shift.branchId);
      if (branchId !== shift.branchId) throw new Error("لا يمكن تسجيل حركة صندوق على فرع مختلف عن الجلسة.");
      const till = state.treasuries.find((entry) => entry.id === shift.posTreasuryId && entry.active && entry.branchId === shift.branchId && entry.type === "cash" && entry.category === "pos");
      if (!till) throw new Error("صندوق جهاز نقاط البيع غير متاح.");
      const external = state.treasuries.find((entry) => entry.id === String(payload.treasuryId || "") && entry.active &&
        (entry.type === "bank" ? (Array.isArray(entry.branchIds) && entry.branchIds.length ? entry.branchIds : [entry.branchId]).includes(shift.branchId) : entry.branchId === shift.branchId) &&
        entry.id !== till.id && entry.category !== "pos" && ["cash","bank","wallet"].includes(entry.type));
      if (!external) throw new Error("اختر خزينة أو حسابًا بنكيًا نشطًا تابعًا للفرع.");
      if (kind === "استلام نقدي" && !external.issue) throw new Error("الحساب المحدد لا يسمح بصرف المبلغ إلى درج نقاط البيع.");
      if (kind === "تسليم نقدي" && !external.receive) throw new Error("وجهة التسليم لا تسمح باستلام النقدية.");
      const from = kind === "استلام نقدي" ? external : till;
      const to = kind === "استلام نقدي" ? till : external;
      const fromAccount: AccountIndex = from.type === "bank" ? 1 : from.type === "wallet" ? 2 : 0;
      const toAccount: AccountIndex = to.type === "bank" ? 1 : to.type === "wallet" ? 2 : 0;
      if (amount > Number(state.balances[fromAccount] || 0) + 0.001) throw new Error("رصيد الحساب المصدر لا يكفي لتنفيذ حركة النقدية.");
      const fromCode = paymentLineTreasuryCode(state, { account: fromAccount, amount, treasuryId: from.id }, false, shift.branchId);
      const toCode = paymentLineTreasuryCode(state, { account: toAccount, amount, treasuryId: to.id }, true, shift.branchId);
      if (fromCode === toCode) throw new Error("لا يمكن التحويل بين صندوقين مرتبطين بنفس الحساب المحاسبي.");
      const note = String(payload.note || "").trim().slice(0, 250);
      appendBalancedJournal(state, {
        id: "shift-cash-movement:" + operation.id, no: "POS-CASH-" + operation.id.slice(-12),
        date: today(), branchId: shift.branchId,
        description: (kind === "استلام نقدي" ? "استلام نقدية إلى درج " : "تسليم نقدية من درج ") + (shift.deviceName || shift.cashier),
        source: "حركة نقدية أثناء جلسة نقاط البيع", sourceDocumentId: shift.id,
        lines: [
          { account: toCode, note: kind === "استلام نقدي" ? "تغذية درج نقاط البيع من " + external.name : "تسليم النقدية إلى " + external.name, debit: amount, credit: 0 },
          { account: fromCode, note: kind === "استلام نقدي" ? "صرف من " + external.name : "صرف من درج نقاط البيع", debit: 0, credit: amount }
        ],
        total: amount, status: "تمت", createdAt: opDate, autoGenerated: true
      });
      state.balances[fromAccount] = Math.round((Number(state.balances[fromAccount] || 0) - amount) * 100) / 100;
      state.balances[toAccount] = Math.round((Number(state.balances[toAccount] || 0) + amount) * 100) / 100;
      addLedger(state, { ...operation, id: operation.id + "-from" }, fromAccount, -amount, (kind === "استلام نقدي" ? "استلام إلى الدرج من " : "تسليم من الدرج إلى ") + external.name, today(), shift.branchId);
      addLedger(state, { ...operation, id: operation.id + "-to" }, toAccount, amount, (kind === "استلام نقدي" ? "استلام نقدية إلى الدرج من " : "استلام تسليم الدرج في ") + external.name, today(), shift.branchId);
      addTransaction(state, operation, kind, note || external.name, toAccount, amount);
      shift.cashMovements = [...(shift.cashMovements || []), { id: operation.id, kind, amount, note, treasuryId: external.id, treasuryName: external.name, createdAt: opDate }];
      break;
    }
    case "shift.close": {
      const shift = state.cashierShifts.find((entry) => entry.id === String(payload.shiftId || ""));
      const closingCash = Math.round(Number(payload.closingCash) * 100) / 100;
      if (!shift || shift.status !== "مفتوحة") throw new Error("الوردية غير موجودة أو مغلقة بالفعل.");
      if (!Number.isFinite(closingCash) || closingCash < 0) throw new Error("النقدية الفعلية غير صحيحة.");
      const invoiceCashMovements = state.docs.filter((doc) => doc.shiftId === shift.id && doc.status !== "cancelled" && !doc.cancelledAt).reduce((total, doc) => {
        const cashAmount = Array.isArray(doc.paymentParts)
          ? doc.paymentParts.filter((part) => Number(part.account) === 0 && (!shift.posTreasuryId || !part.treasuryId || part.treasuryId === shift.posTreasuryId)).reduce((sum, part) => sum + Number(part.amount || 0), 0)
          : (Number(doc.pay) === 0 ? Math.max(0, Number(doc.paidAmount ?? doc.total ?? 0) - (doc.name === "مرتجع مبيعات" ? Number(doc.returnDueOffset || 0) : 0)) : 0);
        return total + (doc.name === "مرتجع مبيعات" ? -cashAmount : cashAmount);
      }, 0);
      const voucherCashMovements = state.vouchers.filter((voucher) => voucher.shiftId === shift.id && !voucher.off && !voucher.cancelledAt)
        .reduce((total, voucher) => {
          const cashAmount = Array.isArray(voucher.paymentLines) && voucher.paymentLines.length
            ? voucher.paymentLines.filter((part) => Number(part.account) === 0 && (!shift.posTreasuryId || !part.treasuryId || part.treasuryId === shift.posTreasuryId)).reduce((sum, part) => sum + Number(part.amount || 0), 0)
            : Number(voucher.parts?.[0] || 0);
          return total + (voucher.type === "قبض من عميل" ? cashAmount : voucher.type === "رد لعميل" ? -cashAmount : 0);
        }, 0);
      const expenseCashMovements = state.expenses.filter((expense) => expense.shiftId === shift.id && !expense.cancelledAt && Number(expense.account) === 0 &&
        (!shift.posTreasuryId || !expense.treasuryId || expense.treasuryId === shift.posTreasuryId))
        .reduce((total, expense) => total + (expense.kind === "مصروف" ? -Number(expense.total || expense.amount || 0) : Number(expense.total || expense.amount || 0)), 0);
      const manualCashMovements = (shift.cashMovements || []).reduce((total, movement) =>
        total + (movement.kind === "استلام نقدي" ? Number(movement.amount || 0) : -Number(movement.amount || 0)), 0);
      const expectedCash = Math.round((shift.openingCash + invoiceCashMovements + voucherCashMovements + expenseCashMovements + manualCashMovements) * 100) / 100;
      const posSettings = state.systemSettings.preferences?.pos && typeof state.systemSettings.preferences.pos === "object"
        ? state.systemSettings.preferences.pos as Record<string, unknown>
        : {};
      const rawShortageLimit = posSettings.maxShortagePerSession;
      const shortageLimit = rawShortageLimit === "" || rawShortageLimit === undefined || rawShortageLimit === null ? 0 : Number(rawShortageLimit);
      const shortageAmount = Math.max(0, Math.round((expectedCash - closingCash) * 100) / 100);
      if (Number.isFinite(shortageLimit) && shortageLimit > 0 && shortageAmount > shortageLimit + 0.009) {
        throw new Error("عجز الجلسة " + shortageAmount.toFixed(2) + " يتجاوز الحد الأقصى المسموح " + shortageLimit.toFixed(2) + ".");
      }
      const rawSettlements = Array.isArray(payload.settlements) ? payload.settlements as Array<{ treasuryId?: string; amount?: number }> : [];
      if (shift.posTreasuryId) {
        const isDrawer = shift.deviceMode === "drawer";
        const requestedSettlementTotal = Math.round(rawSettlements.reduce((sum, item) => sum + Number(item.amount || 0), 0) * 100) / 100;
        if ((!isDrawer && Math.abs(requestedSettlementTotal - closingCash) > 0.01) || (isDrawer && requestedSettlementTotal > closingCash + 0.01)) {
          throw new Error(isDrawer ? "مجموع التسليم لا يمكن أن يتجاوز النقدية الفعلية الموجودة في الدرج." : "يجب توزيع كامل النقدية الفعلية على الخزائن أو البنوك أو عهد الموظفين.");
        }
        const source = state.treasuries.find((entry) => entry.id === shift.posTreasuryId && entry.active && entry.branchId === shift.branchId);
        if (!source || source.type !== "cash" || !source.issue) throw new Error("خزينة جهاز نقاط البيع غير متاحة للصرف.");
        const sourceCode = paymentLineTreasuryCode(state, { account: 0, amount: closingCash, treasuryId: source.id }, false, shift.branchId);
        const variance = Math.round((closingCash - expectedCash) * 100) / 100;
        if (variance < -0.01) {
          const shortage = Math.abs(variance);
          const expenseCode = ensureFinanceAccount(state, "5104", "عجز عهدة نقاط البيع", "51").code;
          appendBalancedJournal(state, {
            id: "shift-variance:" + shift.id, no: "POS-VAR-" + shift.id.slice(-10),
            date: today(), branchId: shift.branchId, description: "عجز عهدة وردية " + (shift.code || shift.id),
            source: "تسوية فروق نقاط البيع", sourceDocumentId: shift.id,
            lines: [
              { account: expenseCode, note: "عجز نقدية جهاز نقاط البيع", debit: shortage, credit: 0 },
              { account: sourceCode, note: "عجز عهدة جهاز نقاط البيع", debit: 0, credit: shortage }
            ],
            total: shortage, status: "تمت", createdAt: opDate, autoGenerated: true
          });
          state.balances[0] -= shortage;
          addLedger(state, { ...operation, id: operation.id + "-variance" }, 0, -shortage, "عجز عهدة نقاط البيع · " + (shift.code || shift.id), today(), shift.branchId);
        } else if (variance > 0.01) {
          const overage = variance;
          const revenueCode = ensureFinanceAccount(state, "4104", "زيادة عهدة نقاط البيع", "41").code;
          appendBalancedJournal(state, {
            id: "shift-variance:" + shift.id, no: "POS-VAR-" + shift.id.slice(-10),
            date: today(), branchId: shift.branchId, description: "زيادة عهدة وردية " + (shift.code || shift.id),
            source: "تسوية فروق نقاط البيع", sourceDocumentId: shift.id,
            lines: [
              { account: sourceCode, note: "زيادة نقدية جهاز نقاط البيع", debit: overage, credit: 0 },
              { account: revenueCode, note: "زيادة عهدة نقاط البيع", debit: 0, credit: overage }
            ],
            total: overage, status: "تمت", createdAt: opDate, autoGenerated: true
          });
          state.balances[0] += overage;
          addLedger(state, { ...operation, id: operation.id + "-variance" }, 0, overage, "زيادة عهدة نقاط البيع · " + (shift.code || shift.id), today(), shift.branchId);
        }
        const prepared = rawSettlements.map((item) => {
          const amount = Math.round(Number(item.amount) * 100) / 100;
          const target = state.treasuries.find((entry) => entry.id === String(item.treasuryId || "") && entry.active && (entry.type === "bank" ? (Array.isArray(entry.branchIds) && entry.branchIds.length ? entry.branchIds : [entry.branchId]).includes(shift.branchId) : entry.branchId === shift.branchId));
          if (!target || !target.receive || target.id === source.id || target.category === "pos" || !["cash","bank","wallet"].includes(target.type) || !Number.isFinite(amount) || amount < 0) throw new Error("إحدى وجهات تسليم العهدة غير صالحة.");
          const account: AccountIndex = target.type === "bank" ? 1 : target.type === "wallet" ? 2 : 0;
          const code = paymentLineTreasuryCode(state, { account, amount, treasuryId: target.id }, true, shift.branchId);
          if (code === sourceCode) throw new Error("وجهة التسليم مرتبطة بنفس الحساب المحاسبي لصندوق نقاط البيع.");
          return { treasuryId: target.id, treasuryName: target.name, amount, account, code };
        }).filter((item) => item.amount > 0);
        const settledTotal = Math.round(prepared.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
        if ((!isDrawer && Math.abs(settledTotal - closingCash) > 0.01) || (isDrawer && settledTotal > closingCash + 0.01)) {
          throw new Error(isDrawer ? "مجموع التسليم لا يمكن أن يتجاوز النقدية الفعلية الموجودة في الدرج." : "مجموع مبالغ التسليم لا يساوي النقدية الفعلية.");
        }
        if (settledTotal > state.balances[0] + 0.001) throw new Error("رصيد النقدية لا يكفي لترحيل عهدة جهاز نقاط البيع.");
        if (settledTotal > 0) {
          const lines = [
            ...prepared.map((item) => ({ account: item.code, note: "تسليم عهدة إلى " + item.treasuryName, debit: item.amount, credit: 0 })),
            { account: sourceCode, note: "تسوية عهدة جهاز " + (shift.deviceName || shift.cashier), debit: 0, credit: settledTotal }
          ];
          appendBalancedJournal(state, {
            id: "shift-settlement:" + shift.id, no: "POS-CLOSE-" + shift.id.slice(-10),
            date: today(), branchId: shift.branchId, description: "تسوية وإقفال وردية " + (shift.code || shift.id),
            source: "إقفال وردية نقاط البيع", sourceDocumentId: shift.id,
            lines, total: settledTotal, status: "تمت", createdAt: opDate, autoGenerated: true
          });
          state.balances[0] -= settledTotal;
          addLedger(state, operation, 0, -settledTotal, "تسليم عهدة جهاز نقاط البيع · " + (shift.deviceName || shift.cashier), today(), shift.branchId);
          prepared.forEach((item, index) => {
            state.balances[item.account] += item.amount;
            addLedger(state, { ...operation, id: operation.id + "-settlement-" + index }, item.account, item.amount, "استلام عهدة نقاط البيع · " + item.treasuryName, today(), shift.branchId);
          });
          addTransaction(state, operation, "تسوية عهدة نقاط البيع", "وردية " + (shift.code || shift.id), 0, settledTotal);
        }
        shift.settlements = prepared.map(({ treasuryId, treasuryName, amount }) => ({ treasuryId, treasuryName, amount }));
        shift.settledAt = prepared.length ? opDate : undefined;
        shift.drawerCarryForward = isDrawer ? Math.max(0, Math.round((closingCash - settledTotal) * 100) / 100) : undefined;
      } else if (rawSettlements.length) {
        throw new Error("لا يمكن ترحيل عهدة دون ربط جهاز نقاط البيع بخزينة مصدر.");
      }
      shift.closingCash = closingCash;
      shift.expectedCash = expectedCash;
      shift.variance = Math.round((closingCash - expectedCash) * 100) / 100;
      shift.closedAt = opDate;
      shift.notes = String(payload.notes || "").trim();
      shift.status = "مغلقة";
      break;
    }
    case "approval.submit": {
      const input = payload.approval as Omit<ApprovalRequest, "status" | "requestedAt"> & { requestedAt?: string };
      if (!input || input.kind !== "مصروف") throw new Error("نوع طلب الاعتماد غير مدعوم.");
      const category = String(input.category || "").trim();
      const amount = Number(input.amount);
      const account = Number(input.account);
      if (!category) throw new Error("بند المصروف مطلوب.");
      requirePositive(amount, "المبلغ");
      if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("الحساب غير صحيح.");
      const id = String(input.id || operation.id);
      if (state.approvals.some((request) => request.id === id)) break;
      const requestedBy = String(input.requestedBy || "");
      const note = String(input.note || "").trim();
      const expenseInput = input.expense && typeof input.expense === "object" ? input.expense : undefined;
      const branchId = String(input.branchId || expenseInput?.branchId || "").trim();
      let expense: ApprovalRequest["expense"];
      if (expenseInput) {
        if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) {
          throw new Error("طلب اعتماد المصروف يجب أن يرتبط بفرع نشط.");
        }
        if (expenseInput.branchId && String(expenseInput.branchId) !== branchId) {
          throw new Error("فرع طلب الاعتماد لا يطابق فرع تفاصيل المصروف.");
        }
        expense = {
          ...expenseInput,
          kind: "مصروف",
          category,
          amount,
          account: account as AccountIndex,
          note: String(expenseInput.note ?? note).trim(),
          branchId,
          date: String(expenseInput.date || String(opDate).slice(0, 10)),
          payer: String(expenseInput.payer || "").trim(),
          createdBy: String(expenseInput.createdBy || requestedBy)
        };
        // Validate the complete financial request using the normal expense rules without
        // posting it. The actual expense is created only after an authorized approval.
        applyShopOperation(state, {
          id: operation.id + "-approval-validation",
          type: "expense.create",
          createdAt: operation.createdAt,
          payload: expense as unknown as Record<string, unknown>
        });
      }
      state.approvals.unshift({
        id, kind: "مصروف", category, amount, account: account as AccountIndex,
        note, requestedBy, requestedAt: input.requestedAt || opDate,
        ...(branchId ? { branchId } : {}),
        ...(expense ? { expense } : {}),
        status: "معلق"
      });
      break;
    }
    case "approval.decide": {
      const request = state.approvals.find((entry) => entry.id === String(payload.approvalId || ""));
      if (!request || request.status !== "معلق") throw new Error("طلب الاعتماد غير موجود أو تمت معالجته.");
      const status = String(payload.status || "");
      if (status !== "معتمد" && status !== "مرفوض") throw new Error("قرار الاعتماد غير صحيح.");
      const decisionNote = String(payload.note || "").trim();
      if (status === "مرفوض" && !decisionNote) throw new Error("يجب كتابة سبب الرفض قبل رفض طلب المصروف.");
      const requester = String(request.requestedBy || request.expense?.createdBy || "").trim().toLowerCase();
      const decisionMaker = String(payload.decidedBy || "").trim().toLowerCase();
      if (requester && decisionMaker && requester === decisionMaker) throw new Error("لا يمكن لصاحب طلب المصروف اعتماد طلبه أو رفضه؛ يجب أن يراجعه مستخدم آخر.");
      const requestId = request.id;
      if (status === "معتمد") {
        const expensePayload: Record<string, unknown> = request.expense
          ? {
              ...request.expense,
              kind: "مصروف",
              category: request.category,
              amount: request.amount,
              account: request.account,
              note: String(request.expense.note ?? request.note).trim(),
              branchId: request.branchId || request.expense.branchId,
              date: request.expense.date || String(request.requestedAt).slice(0, 10),
              createdBy: request.expense.createdBy || request.requestedBy
            }
          : { kind: "مصروف", category: request.category, amount: request.amount, account: request.account, note: request.note };
        const applied = applyShopOperation(state, {
          id: operation.id + "-approved-expense", type: "expense.create", createdAt: operation.createdAt,
          payload: expensePayload
        });
        Object.assign(state, applied);
      }
      const current = state.approvals.find((entry) => entry.id === requestId);
      if (!current) throw new Error("تعذر تحديث سجل طلب الاعتماد.");
      current.status = status as ApprovalRequest["status"];
      current.decidedBy = String(payload.decidedBy || "");
      current.decidedAt = opDate;
      current.decisionNote = decisionNote;
      current.expenseId = status === "معتمد" ? operation.id + "-approved-expense" : undefined;
      break;
    }
    case "purchaseOrder.approval": {
      const order = state.purchaseOrders.find((entry) => entry.id === String(payload.purchaseOrderId || ""));
      if (!order || (order.approvalStatus ?? (order.status === "طلب شراء" ? "معلق" : "معتمد")) !== "معلق") throw new Error("طلب الشراء غير موجود أو تمت معالجته.");
      const status = String(payload.status || "");
      if (status !== "معتمد" && status !== "مرفوض") throw new Error("قرار اعتماد طلب الشراء غير صحيح.");
      order.approvalStatus = status as PurchaseOrder["approvalStatus"];
      order.status = status === "معتمد" ? "أمر شراء" : "مرفوض";
      order.approvalBy = String(payload.decidedBy || "");
      order.approvalAt = opDate;
      order.approvalNote = String(payload.note || "").trim();
      break;
    }
    case "finance.account.save": {
      const input = payload.account as FinanceAccount;
      if (!input || !String(input.code || "").trim() || !String(input.name || "").trim()) throw new Error("كود واسم الحساب مطلوبان.");
      const code = String(input.code).trim(), parent = String(input.parent || "");
      if (state.financeAccounts.some((a) => a.code === code && a.code !== String(payload.originalCode || ""))) throw new Error("كود الحساب مستخدم بالفعل.");
      if (parent && !state.financeAccounts.some((a) => a.code === parent && a.active)) throw new Error("الحساب الرئيسي غير صحيح.");
      let ancestor = parent;
      const visited = new Set<string>([code]);
      while (ancestor) {
        if (visited.has(ancestor)) throw new Error("لا يمكن إنشاء دورة في شجرة الحسابات.");
        visited.add(ancestor);
        ancestor = state.financeAccounts.find((a) => a.code === ancestor)?.parent || "";
      }
      if (state.journalEntries.some((entry) => entry.status === "تمت" && entry.lines.some((line) => line.account === String(payload.originalCode || code))) && payload.originalCode && (code !== payload.originalCode || parent !== (state.financeAccounts.find((a) => a.code === payload.originalCode)?.parent || ""))) throw new Error("لا يمكن تغيير كود أو تبعية حساب مستخدم في قيود مرحلة.");
      const clean = { ...input, code, name: String(input.name).trim(), parent, active: input.active !== false };
      const index = state.financeAccounts.findIndex((a) => a.code === String(payload.originalCode || code));
      if (index >= 0) state.financeAccounts[index] = clean; else state.financeAccounts.push(clean);
      break;
    }
    case "finance.account.delete": {
      const code = String(payload.code || "");
      if (state.financeAccounts.some((a) => a.parent === code)) throw new Error("لا يمكن حذف حساب له حسابات فرعية.");
      if (state.journalEntries.some((entry) => entry.status === "تمت" && entry.lines.some((line) => line.account === code))) throw new Error("لا يمكن حذف حساب مرتبط بقيود مرحلة.");
      if (state.treasuries.some((t) => t.code === code)) throw new Error("الحساب مرتبط بخزنة.");
      state.financeAccounts = state.financeAccounts.filter((a) => a.code !== code);
      break;
    }
    case "finance.entry.save": {
      const input = payload.entry as JournalEntry;
      if (!input || !Array.isArray(input.lines) || input.lines.length < 2) throw new Error("القيد يحتاج سطرين على الأقل.");
      const date = String(input.date || "");
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) throw new Error("تاريخ القيد غير صحيح.");
      const entryBranchId = String(input.branchId || "");
      if (entryBranchId && !state.branches.some((branch) => branch.id === entryBranchId && !branch.off)) throw new Error("فرع القيد غير موجود أو موقوف.");
      if (isAccountingDateClosed(state, date)) throw new Error("لا يمكن التسجيل داخل فترة محاسبية مغلقة.");
      const lines = input.lines.map((line) => {
        const account = String(line.account || "");
        if (!state.financeAccounts.some((a) => a.code === account && a.active && !state.financeAccounts.some((child) => child.parent === account && child.active))) throw new Error("اختر حسابًا نشطًا تفصيليًا لكل سطر.");
        const debit = Number(line.debit), credit = Number(line.credit);
        if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0 || ((debit > 0) === (credit > 0))) throw new Error("كل سطر يجب أن يحتوي مدينًا أو دائنًا فقط.");
        const costCenterAllocations = normalizeCostCenterAllocations(state, line.costCenterAllocations, String(line.costCenterId || ""));
        return { account, note: String(line.note || ""), debit: Math.round(debit * 100) / 100, credit: Math.round(credit * 100) / 100, ...(costCenterAllocations?.length ? { costCenterAllocations, ...(costCenterAllocations.length === 1 ? { costCenterId: costCenterAllocations[0].costCenterId } : {}) } : {}) };
      });
      const debitTotal = totalOf(lines, (line) => line.debit), creditTotal = totalOf(lines, (line) => line.credit);
      if (debitTotal <= 0 || Math.abs(debitTotal - creditTotal) > 0.001) throw new Error("القيد غير متزن: إجمالي المدين يجب أن يساوي إجمالي الدائن.");
      const no = String(input.no || "").trim() || ("JE-" + String(state.journalEntries.length + 1).padStart(6, "0"));
      if (state.journalEntries.some((entry) => entry.no === no && entry.id !== input.id)) throw new Error("رقم القيد مستخدم بالفعل.");
      const entry: JournalEntry = { id: String(input.id || operation.id), no, date, branchId: entryBranchId || undefined, description: String(input.description || ""), source: String(input.source || "يدوي"), lines, total: debitTotal, status: input.status === "معلق" ? "معلق" : "تمت", createdAt: input.createdAt || opDate, requestedBy: String(input.requestedBy || "") };
      const index = state.journalEntries.findIndex((existing) => existing.id === entry.id);
      if (index >= 0) break; // Idempotent replay: never apply the same journal twice.
      const cashAccounts: Record<string, number> = { "1101": 0, "1102": 1, "1103": 2 };
      const cashDeltas = new Map<number, number>();
      for (const line of lines) {
        const cashIndex = cashAccounts[line.account];
        if (cashIndex !== undefined) cashDeltas.set(cashIndex, (cashDeltas.get(cashIndex) || 0) + line.debit - line.credit);
      }
      // Draft journals must not move cash until an authorized approval posts them.
      if (entry.status === "تمت") {
        for (const [cashIndex, delta] of cashDeltas) {
          if (state.balances[cashIndex] + delta < 0) throw new Error("رصيد " + ["الخزنة", "البنك", "المحفظة"][cashIndex] + " لا يكفي لترحيل القيد.");
        }
      }
      state.journalEntries.unshift(entry);
      if (entry.status === "تمت") {
        for (const [cashIndex, delta] of cashDeltas) {
          state.balances[cashIndex] += delta;
          if (delta) state.ledger.unshift({ id: operation.id + "-finance-" + cashIndex, a: cashIndex as AccountIndex, amount: delta, date, text: "قيد " + no + (entry.description ? " · " + entry.description : "") });
        }
      }
      break;
    }
    case "finance.entry.status": {
      const entry = state.journalEntries.find((x) => x.id === String(payload.entryId));
      if (!entry || entry.status !== "معلق") throw new Error("القيد غير موجود أو تمت معالجته.");
      if (payload.status !== "تمت" && payload.status !== "مرفوض") throw new Error("حالة الاعتماد غير صحيحة.");
      const decisionNote = String(payload.note || "").trim();
      if (payload.status === "مرفوض" && !decisionNote) throw new Error("يجب كتابة سبب الرفض قبل رفض القيد.");
      const requester = String(entry.requestedBy || "").trim().toLowerCase();
      const decisionMaker = String(payload.decidedBy || "").trim().toLowerCase();
      if (requester && decisionMaker && requester === decisionMaker) throw new Error("لا يمكن لمنشئ القيد اعتماد قيده أو رفضه؛ يجب أن يراجعه مستخدم آخر.");
      if (payload.status === "تمت" && isAccountingDateClosed(state, entry.date)) throw new Error("تاريخ القيد داخل فترة مغلقة.");
      if (payload.status === "تمت") {
        const cashAccounts: Record<string, number> = { "1101": 0, "1102": 1, "1103": 2 };
        const cashDeltas = new Map<number, number>();
        for (const line of entry.lines) {
          const cashIndex = cashAccounts[line.account];
          if (cashIndex !== undefined) cashDeltas.set(cashIndex, (cashDeltas.get(cashIndex) || 0) + line.debit - line.credit);
        }
        for (const [cashIndex, delta] of cashDeltas) {
          if (state.balances[cashIndex] + delta < 0) throw new Error("رصيد " + ["الخزنة", "البنك", "المحفظة"][cashIndex] + " لا يكفي لاعتماد القيد.");
        }
        for (const [cashIndex, delta] of cashDeltas) {
          state.balances[cashIndex] += delta;
          if (delta) state.ledger.unshift({ id: operation.id + "-finance-" + cashIndex, a: cashIndex as AccountIndex, amount: delta, date: entry.date, text: "اعتماد قيد " + entry.no + (entry.description ? " · " + entry.description : "") });
        }
      }
      entry.status = payload.status;
      entry.decidedBy = String(payload.decidedBy || "");
      entry.decidedAt = opDate;
      entry.decisionNote = decisionNote;
      break;
    }
    case "finance.treasury.save": {
      const input = payload.treasury as FinanceTreasury;
      if (!input || !String(input.name || "").trim()) throw new Error("اسم الخزنة مطلوب.");
      const requestedCode = String(input.code || "").trim();
      if (!state.branches.some((b) => b.id === input.branchId && !b.off)) throw new Error("اختر فرعًا نشطًا.");
      const type = input.type === "bank" ? "bank" as const : input.type === "wallet" ? "wallet" as const : "cash" as const;
      const category = input.category || (type === "bank" ? "bank" : type === "wallet" ? "wallet" : "cash");
      const currentTreasuryId = String(input.id || operation.id);
      const duplicateTreasuries = state.treasuries.filter((treasury) => treasury.id !== currentTreasuryId && treasury.code === requestedCode);
      const duplicateCode = duplicateTreasuries.length > 0;
      const duplicateIsLegacyCashOnly = duplicateCode && duplicateTreasuries.every((treasury) =>
        treasury.type === "cash" && (treasury.category || "cash") === "cash"
      );
      const isDetailedActiveAccount = (code: string) => state.financeAccounts.some((account) =>
        account.code === code && account.active && !state.financeAccounts.some((child) => child.parent === code && child.active)
      );
      let accountCode = requestedCode;
      // POS tills and employee custody may replace a shared legacy cash default
      // with their own leaf account, but may not reuse another dedicated treasury account.
      if (duplicateCode && category !== "pos" && category !== "employee") {
        throw new Error("لا يمكن مشاركة كود الحساب بين أكثر من خزينة.");
      }
      if (duplicateCode && (category === "pos" || category === "employee") && !duplicateIsLegacyCashOnly) {
        throw new Error("يجب ربط كل صندوق نقطة بيع أو عهدة موظف بحسابًا محاسبيًا تفصيليًا مستقلًا غير مستخدم.");
      }
      if ((category === "pos" || category === "employee") && (duplicateIsLegacyCashOnly || !isDetailedActiveAccount(requestedCode))) {
        const parentAccount = state.financeAccounts.find((account) => account.code === "11" && account.active);
        if (!parentAccount) throw new Error("تعذر إنشاء حساب مستقل؛ فعّل حساب «النقدية وما في حكمها» أولًا.");
        const usedCodes = new Set([
          ...state.financeAccounts.map((account) => String(account.code)),
          ...state.treasuries.map((treasury) => String(treasury.code))
        ]);
        let sequence = 1104;
        while (usedCodes.has(String(sequence))) sequence += 1;
        accountCode = String(sequence);
        state.financeAccounts.push({
          code: accountCode,
          name: (category === "pos" ? "صندوق نقطة البيع - " : "عهدة الموظف - ") + String(input.name).trim(),
          parent: "11",
          active: true
        });
      }
      if (!isDetailedActiveAccount(accountCode)) throw new Error("اختر حسابًا محاسبيًا تفصيليًا نشطًا من دليل الحسابات، وليس حسابًا رئيسيًا.");
      const requestedBranchIds = Array.isArray(input.branchIds) ? Array.from(new Set(input.branchIds.map(String).filter(Boolean))) : [];
      const branchIds = type === "bank" ? (requestedBranchIds.length ? requestedBranchIds : [input.branchId]) : [input.branchId];
      if (!branchIds.length || branchIds.some((branchId) => !state.branches.some((branch) => branch.id === branchId && !branch.off))) throw new Error("حدد فروعًا نشطة وصحيحة للحساب البنكي.");
      if (type !== "bank" && requestedBranchIds.some((branchId) => branchId !== input.branchId)) throw new Error("الخزائن النقدية وصناديق نقاط البيع وعهد الموظفين تتبع فرعًا واحدًا فقط.");
      const clean = { ...input, id: currentTreasuryId, name: String(input.name).trim(), code: accountCode, type, category, branchId: branchIds[0], branchIds, receive: Boolean(input.receive), issue: Boolean(input.issue), active: input.active !== false };
      const index = state.treasuries.findIndex((t) => t.id === clean.id);
      if (index >= 0) state.treasuries[index] = clean; else state.treasuries.unshift(clean);
      break;
    }
    case "finance.center.save": {
      const input = payload.center as CostCenter;
      if (!input || !String(input.name || "").trim()) throw new Error("اسم مركز التكلفة مطلوب.");
      const requestedCode = String(input.code || "").trim();
      const nextCenterNumber = Math.max(0, ...state.costCenters.map((center) => Number(/^CC-(\d+)$/.exec(String(center.code || ""))?.[1] || 0))) + 1;
      const code = requestedCode || "CC-" + String(nextCenterNumber).padStart(4, "0");
      if (state.costCenters.some((center) => String(center.code).trim() === code && center.id !== input.id)) throw new Error("كود مركز التكلفة مستخدم بالفعل.");
      const parentId = String(input.parentId || "").trim() || undefined;
      if (parentId && (!state.costCenters.some((center) => center.id === parentId && center.active) || parentId === input.id)) throw new Error("اختر مركز تكلفة رئيسيًا نشطًا وصحيحًا.");
      let ancestorId = parentId;
      while (ancestorId) {
        if (ancestorId === input.id) throw new Error("لا يمكن وضع مركز التكلفة داخل أحد مراكزه التابعة.");
        ancestorId = state.costCenters.find((center) => center.id === ancestorId)?.parentId || "";
      }
      if (input.active === false) {
        const hasActiveDescendant = (parentId: string, visited = new Set<string>()): boolean => {
          if (visited.has(parentId)) return false;
          visited.add(parentId);
          return state.costCenters.some((center) =>
            center.parentId === parentId && (center.active || hasActiveDescendant(center.id, visited))
          );
        };
        if (hasActiveDescendant(String(input.id || ""))) {
          throw new Error("أوقف جميع مراكز التكلفة الفرعية التابعة أو انقلها قبل إيقاف هذا المركز.");
        }
      }
      const clean = { ...input, id: String(input.id || operation.id), code, name: String(input.name).trim(), ...(parentId ? { parentId } : { parentId: undefined }), active: input.active !== false };
      const index = state.costCenters.findIndex((c) => c.id === clean.id);
      if (index >= 0) state.costCenters[index] = clean; else state.costCenters.unshift(clean);
      break;
    }
    case "finance.center.delete": {
      const centerId = String(payload.centerId || "");
      const center = state.costCenters.find((entry) => entry.id === centerId);
      if (!center) throw new Error("مركز التكلفة غير موجود.");
      if (state.costCenters.some((entry) => entry.parentId === centerId)) throw new Error("لا يمكن حذف مركز تكلفة له مراكز فرعية؛ احذف أو انقل المراكز التابعة أولًا.");
      const usedInInvoices = state.docs.some((doc) => doc.costCenterAllocations?.some((allocation) => allocation.costCenterId === centerId)) || state.invoiceDrafts.some((draft) => draft.costCenterAllocations?.some((allocation) => allocation.costCenterId === centerId));
      const usedInExpenses = state.expenses.some((expense) => expense.costCenterAllocations?.some((allocation) => allocation.costCenterId === centerId) || expense.costCenterId === centerId);
      const usedInJournals = state.journalEntries.some((entry) => entry.lines.some((line) => line.costCenterId === centerId || line.costCenterAllocations?.some((allocation) => allocation.costCenterId === centerId)));
      if (usedInInvoices || usedInExpenses || usedInJournals) throw new Error("لا يمكن حذف مركز تكلفة مستخدم في مستند أو قيد محفوظ؛ أوقفه بدلًا من الحذف.");
      state.costCenters = state.costCenters.filter((entry) => entry.id !== centerId);
      break;
    }
    case "finance.period.close": {
      const name = String(payload.name || "").trim(), date = String(payload.date || "");
      const parsedDate = Date.parse(date + "T00:00:00Z");
      if (!name || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || !Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== date) {
        throw new Error("اسم وتاريخ الفترة مطلوبان، ويجب أن يكون التاريخ صحيحًا.");
      }
      if (state.accountingPeriods.some((p) => p.status !== "reopened" && (p.date === date || p.date > date))) throw new Error("تاريخ الإقفال يجب أن يكون بعد آخر فترة مغلقة نشطة.");
      if (state.journalEntries.some((entry) => entry.status === "معلق" && entry.date <= date)) throw new Error("اعتمد أو ارفض القيود المعلقة قبل إقفال الفترة.");
      const period = { id: operation.id, name, date, closedAt: opDate, status: "closed" as const };
      state.accountingPeriods.unshift(period);
      break;
    }
    case "finance.period.reopen": {
      const periodId = String(payload.periodId || "");
      const reopenedBy = String(payload.reopenedBy || "").trim();
      if (!periodId || !reopenedBy) throw new Error("يلزم تحديد الفترة واسم المدير الذي أعاد فتحها.");
      const latestClosed = state.accountingPeriods
        .filter((period) => period.status !== "reopened")
        .slice()
        .sort((left, right) => right.date.localeCompare(left.date))[0];
      if (!latestClosed || latestClosed.id !== periodId) {
        throw new Error("يمكن إعادة فتح أحدث فترة مغلقة فقط؛ أغلق الفترات الأحدث أولًا.");
      }
      state.accountingPeriods = state.accountingPeriods.map((period) => period.id === periodId
        ? { ...period, status: "reopened" as const, reopenedAt: opDate, reopenedBy }
        : period);
      break;
    }
    case "purchaseOrder.save": {
      const input = payload.purchaseOrder as PurchaseOrder;
      if (!input || !Array.isArray(input.lines) || !input.lines.length) throw new Error("أضف صنفًا واحدًا على الأقل لطلب الشراء.");
      const supplier = findParty(state, input.partyId, 0);
      const branchId = String(input.branchId || "");
      if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر فرعًا نشطًا لطلب الشراء.");
      if (!isPartyAvailableInBranch(state, supplier, branchId)) throw new Error("المورد غير مرتبط بقائمة الشركاء المتاحة لهذا الفرع.");
      const preferences = state.systemSettings.preferences || {};
      const purchaseSettings = preferences.purchases && typeof preferences.purchases === "object" ? preferences.purchases as Record<string, unknown> : {};
      const configuredTaxes = Array.isArray(preferences.taxRates) ? preferences.taxRates as Array<{ id?: string; name?: string; rate?: number; included?: boolean }> : [];
      const taxesById = new Map(configuredTaxes.map((tax) => [String(tax.id || ""), tax]));
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر مستودعًا نشطًا.");
      const purchaseLineKeys = input.lines.map((line) => String(line.itemId) + "::" + String((line as PurchaseOrderLine & { variantId?: string }).variantId || ""));
      if (new Set(purchaseLineKeys).size !== purchaseLineKeys.length) throw new Error("يوجد صنف مكرر في أمر الشراء.");
      let subtotal = 0;
      const lines = input.lines.map((line) => {
        const item = findItem(state, String(line.itemId));
        if (!isItemAvailableInBranch(state, item, branchId)) throw new Error("الصنف غير متاح ضمن قائمة منتجات هذا الفرع: " + item.n);
        const variantId = String((line as PurchaseOrderLine & { variantId?: string }).variantId || "");
        const variant = variantId ? item.variants?.find((entry) => entry.id === variantId) : undefined;
        if ((variantId && !variant) || (item.variants?.length && !variant)) throw new Error("اختر متغيرًا صحيحًا للصنف.");
        const quantity = Number(line.quantity);
        const requestedPrice = Number(line.price);
        const price = purchaseSettings.allowEditPrice === false ? Number(variant?.cost ?? item.cost) : requestedPrice;
        const discount = purchaseSettings.itemDiscount === false ? 0 : Number(line.discount || 0);
        const selectedTax = (line as PurchaseOrderLine & { taxId?: string }).taxId ? taxesById.get(String((line as PurchaseOrderLine & { taxId?: string }).taxId)) : undefined;
        if ((line as PurchaseOrderLine & { taxId?: string }).taxId && !selectedTax) throw new Error("الضريبة المحددة غير موجودة في إعدادات النظام.");
        const tax = selectedTax ? Number(selectedTax.rate) : Number(line.tax || 0);
        const taxIncluded = selectedTax ? Boolean(selectedTax.included) : Boolean((line as PurchaseOrderLine & { taxIncluded?: boolean }).taxIncluded);
        requirePositive(quantity, "الكمية");
        if (!Number.isFinite(price) || price < 0) throw new Error("سعر الصنف غير صحيح.");
        const allowedTaxRates = configuredTaxes.length ? [0, ...configuredTaxes.map((entry) => Number(entry.rate))] : [0, 14];
        if (!Number.isFinite(discount) || discount < 0 || !Number.isFinite(tax) || tax < 0 || tax > 100 || !allowedTaxRates.includes(tax)) throw new Error("الخصم أو الضريبة غير صحيحين.");
        const gross = quantity * price;
        const lineDiscount = line.discountType === "p" ? gross * discount / 100 : discount;
        if (lineDiscount > gross) throw new Error("خصم البند لا يمكن أن يتجاوز قيمته.");
        const taxable = Math.max(0, gross - lineDiscount);
        const total = Math.round((taxIncluded ? taxable : taxable * (1 + tax / 100)) * 100) / 100;
        subtotal += total;
        return { itemId: item.id, ...(variant ? { variantId: variant.id } : {}), description: String(line.description || item.n), quantity, price, discount, discountType: line.discountType === "p" ? "p" as const : "v" as const, tax, ...(selectedTax && line.taxId ? { taxId: String(line.taxId) } : {}), taxIncluded, total };
      });
      const invoiceDiscount = purchaseSettings.invoiceDiscount === false ? 0 : Number(input.invoiceDiscount || 0);
      if (!Number.isFinite(invoiceDiscount) || invoiceDiscount < 0) throw new Error("خصم الفاتورة غير صحيح.");
      const invoiceDiscountValue = input.invoiceDiscountType === "p" ? subtotal * invoiceDiscount / 100 : invoiceDiscount;
      if (invoiceDiscountValue > subtotal) throw new Error("خصم الفاتورة لا يمكن أن يتجاوز الإجمالي.");
      const attachments = Array.isArray(input.attachments) ? input.attachments : [];
      if (attachments.some((file) => !file || !String(file.name || "") || !String(file.dataUrl || "").startsWith("data:") || Number(file.size) < 0 || Number(file.size) > 2 * 1024 * 1024) ||
          attachments.reduce((total, file) => total + Number(file.size || 0), 0) > 5 * 1024 * 1024) {
        throw new Error("المرفقات غير صحيحة أو تجاوزت الحد المسموح.");
      }
      const code = String(input.code || "").trim();
      if (!code) throw new Error("رقم طلب الشراء مطلوب.");
      const orderDate = String(input.date || today());
      const parsedOrderDate = Date.parse(orderDate + "T00:00:00Z");
      if (orderDate.length !== 10 || orderDate[4] !== "-" || orderDate[7] !== "-" ||
        !Number.isFinite(parsedOrderDate) || new Date(parsedOrderDate).toISOString().slice(0, 10) !== orderDate) {
        throw new Error("تاريخ طلب الشراء غير صحيح.");
      }
      const orderTotal = Math.round((subtotal - invoiceDiscountValue) * 100) / 100;
      if (orderTotal <= 0) throw new Error("إجمالي طلب الشراء يجب أن يكون أكبر من صفر.");
      if (state.purchaseOrders.some((entry) => entry.id !== input.id && entry.code === code)) throw new Error("رقم طلب الشراء مستخدم بالفعل.");
      const purchaseCustomFields = Array.isArray(state.systemSettings.preferences?.customFields)
        ? state.systemSettings.preferences.customFields as CustomFieldDefinition[]
        : [];
      const purchaseEntity = purchaseSettings.requireApproval === true || input.status !== "أمر شراء" ? "طلبات الشراء" : "أوامر الشراء";
      const customData = normalizeCustomFieldValues(purchaseCustomFields, [purchaseEntity], input.customData || state.purchaseOrders.find((entry) => entry.id === input.id)?.customData);
      const clean: PurchaseOrder = {
        ...input, id: String(input.id || operation.id), code, customData,
        partyId: supplier.id, branchId, date: orderDate, lines,
        subtotal: Math.round(subtotal * 100) / 100,
        invoiceDiscount, invoiceDiscountType: input.invoiceDiscountType === "p" ? "p" : "v",
        total: orderTotal,
        notes: String(input.notes || ""),
        attachments,
        status: purchaseSettings.requireApproval === true ? "طلب شراء" : input.status === "أمر شراء" ? "أمر شراء" : "طلب شراء",
        approvalStatus: purchaseSettings.requireApproval === true ? "معلق" : input.status === "أمر شراء" ? "معتمد" : "معلق",
        createdAt: input.createdAt || opDate
      };
      const index = state.purchaseOrders.findIndex((entry) => entry.id === clean.id);
      if (index >= 0) {
        if (state.purchaseOrders[index].status === "مستلم" || state.purchaseOrders[index].convertedInvoiceId) {
          throw new Error("لا يمكن تعديل أمر شراء تم استلامه وتحويله إلى فاتورة.");
        }
        state.purchaseOrders[index] = clean;
      } else state.purchaseOrders.unshift(clean);
      break;
    }
    case "purchaseOrder.delete": {
      const index = state.purchaseOrders.findIndex((entry) => entry.id === String(payload.purchaseOrderId || ""));
      if (index < 0) throw new Error("طلب الشراء غير موجود.");
      const order = state.purchaseOrders[index];
      if (order.status === "مستلم" || order.convertedInvoiceId || state.docs.some((doc) => doc.purchaseOrderId === order.id)) {
        throw new Error("لا يمكن حذف أمر شراء تم استلامه أو تحويله إلى فاتورة.");
      }
      state.purchaseOrders.splice(index, 1);
      break;
    }
    case "purchaseOrder.receive": {
      const order = state.purchaseOrders.find((entry) => entry.id === String(payload.purchaseOrderId || ""));
      if (!order) throw new Error("طلب الشراء غير موجود.");
      if (order.status === "مستلم" || order.convertedInvoiceId || state.docs.some((doc) => doc.purchaseOrderId === order.id)) {
        throw new Error("تم استلام أمر الشراء وإنشاء فاتورته بالفعل.");
      }
      if (order.status !== "أمر شراء" || order.approvalStatus === "مرفوض") {
        throw new Error("لا يمكن استلام الطلب قبل اعتماده وتحويله إلى أمر شراء.");
      }
      const invoiceDiscountValue = order.invoiceDiscountType === "p"
        ? order.subtotal * Number(order.invoiceDiscount || 0) / 100
        : Number(order.invoiceDiscount || 0);
      const lineDiscountValue = totalOf(order.lines, (line) => {
        const gross = Number(line.quantity) * Number(line.price);
        return line.discountType === "p" ? gross * Number(line.discount || 0) / 100 : Number(line.discount || 0);
      });
      const taxableBeforeTax = totalOf(order.lines, (line) => {
        const gross = Number(line.quantity) * Number(line.price);
        const lineDiscount = line.discountType === "p" ? gross * Number(line.discount || 0) / 100 : Number(line.discount || 0);
        return Math.max(0, gross - lineDiscount);
      });
      const taxAmount = Math.max(0, Number(order.subtotal) - taxableBeforeTax);
      const invoice: InvoiceDoc = {
        id: "purchase-order-invoice:" + order.id,
        code: "PINV-" + order.code,
        name: "المشتريات",
        partyId: order.partyId,
        branchId: order.branchId,
        cart: order.lines.map((line) => {
          const item = findItem(state, line.itemId, true);
          const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId) : undefined;
          if (item.variants?.length && !variant) throw new Error("متغير الصنف في أمر الشراء لم يعد متاحًا.");
          return { itemId: item.id, ...(variant ? { variantId: variant.id } : {}), q: line.quantity, p: line.price, cost: Number(variant?.cost ?? item.cost) };
        }),
        disc: Math.round((lineDiscountValue + invoiceDiscountValue) * 100) / 100,
        taxAmount: Math.round(taxAmount * 100) / 100,
        total: order.total,
        refId: null,
        sellerId: null,
        pay: -1,
        paidAmount: 0,
        purchaseOrderId: order.id,
        customData: order.customData || {},
        date: order.date,
        hour: 0,
        createdAt: opDate
      };
      order.status = "مستلم";
      order.convertedInvoiceId = invoice.id;
      const nestedState = applyShopOperation(state, {
        id: operation.id + ":invoice",
        type: "invoice.create",
        payload: { invoice },
        createdAt: opDate
      });
      Object.assign(state, nestedState);
      break;
    }
    case "item.save": {
      const item = payload.item as ShopItem;
      if (!item || !String(item.n || "").trim() || !String(item.code || "").trim()) throw new Error("اسم الصنف والكود مطلوبان.");
      const kind = item.kind === "service" || item.kind === "composite" ? item.kind : "stock";
      let variants = Array.isArray(item.variants) ? item.variants.map((entry) => ({ ...entry })) : [];
      let units = Array.isArray(item.units) ? item.units.map((entry) => ({ ...entry })) : [];
      const components = Array.isArray(item.components) ? item.components : [];
      const previousItem = state.items.find((entry) => entry.id === String(item.id || ""));
      if (previousItem && String(item.unit || "قطعة") !== String(previousItem.unit || "قطعة")) throw new Error("لا يمكن تغيير الوحدة الأساسية بعد إنشاء المنتج؛ أنشئ منتجًا جديدًا إذا كنت تحتاج وحدة أساسية مختلفة.");
      const barcodePool = new Set(state.items.filter((entry) => entry.id !== String(item.id || "")).flatMap((entry) => [
        entry.bar, ...(entry.variants || []).map((variant) => variant.bar), ...(entry.units || []).map((unit) => unit.barcode)
      ]).filter(Boolean).map(String));
      const primaryBarcode = String(item.bar || "").trim() || (kind !== "service" ? nextInternalEan13(barcodePool) : "");
      if (kind === "stock") {
        const unitNames = new Set<string>();
        units = units.map((unit) => {
          const name = String(unit.name || "").trim();
          const factor = Number(unit.conversionFactor);
          if (!name || name === String(item.unit || "قطعة") || unitNames.has(name.toLocaleLowerCase())) throw new Error("أسماء الوحدات الإضافية يجب أن تكون مختلفة عن بعضها وعن الوحدة الأساسية.");
          if (!Number.isFinite(factor) || factor <= 0) throw new Error("معامل تحويل كل وحدة يجب أن يكون رقمًا أكبر من صفر.");
          unitNames.add(name.toLocaleLowerCase());
          const price = unit.price === undefined ? undefined : Number(unit.price);
          if (price !== undefined && (!Number.isFinite(price) || price < 0)) throw new Error("سعر الوحدة الإضافية غير صحيح.");
          return { ...unit, name, conversionFactor: factor, ...(price === undefined ? {} : { price }), barcode: String(unit.barcode || "").trim() || nextInternalEan13(barcodePool) };
        });
        variants = variants.map((variant) => ({ ...variant, bar: String(variant.bar || "").trim() || nextInternalEan13(barcodePool) }));
      }
      const primaryProductList = String(state.branches.find((branch) => branch.primary && !branch.off)?.productList || state.systemSettings.productLists?.[0] || "");
      const productList = String(item.productList || previousItem?.productList || primaryProductList);
      if (productList && !state.systemSettings.productLists.includes(productList)) throw new Error("قائمة المنتجات المحددة للصنف غير موجودة.");
      if (previousItem?.units?.length) {
        const referencedUnitIds = new Set<string>();
        for (const document of [...state.docs, ...state.quotes, ...(state.invoiceDrafts || [])]) {
          if (document.cart) document.cart.forEach((line) => {
            if (line.itemId === previousItem.id && line.unitId && line.unitId !== "base") referencedUnitIds.add(line.unitId);
          });
        }
        for (const unitId of referencedUnitIds) {
          const previousUnit = previousItem.units.find((unit) => unit.id === unitId);
          const nextUnit = units.find((unit) => unit.id === unitId);
          if (previousUnit && (!nextUnit || previousUnit.name !== nextUnit.name || Math.abs(Number(previousUnit.conversionFactor) - Number(nextUnit.conversionFactor)) > 0.0000001)) {
            throw new Error("لا يمكن حذف وحدة أو تغيير اسمها أو معامل تحويلها بعد استخدامها في عرض سعر أو فاتورة أو مسودة.");
          }
        }
      }
      if (kind !== "stock" && variants.length) throw new Error("الخدمات والمنتجات المجمعة لا تستخدم متغيرات مقاس/لون؛ أزل المتغيرات قبل تغيير النوع.");
      if (kind !== "service" && !variants.length && !/^\d+$/.test(String(primaryBarcode))) throw new Error("أدخل باركودًا رقميًا للصنف.");
      if (kind === "service" && Object.values(item.stock || {}).some((quantity) => Number(quantity) > 0)) throw new Error("لا يمكن تحويل صنف له رصيد فعلي إلى خدمة قبل تصفية رصيده.");
      const cleanComponents = components.map((component) => ({
        itemId: String(component.itemId || ""),
        ...(component.variantId ? { variantId: String(component.variantId) } : {}),
        quantity: Number(component.quantity)
      }));
      if (kind === "composite") {
        if (!cleanComponents.length) throw new Error("المنتج المجمع يحتاج إلى مكوّن واحد على الأقل.");
        const keys = cleanComponents.map((component) => component.itemId + "::" + String(component.variantId || ""));
        if (new Set(keys).size !== keys.length) throw new Error("لا تكرر المكوّن نفسه في وصفة المنتج المجمع.");
        for (const component of cleanComponents) {
          if (component.itemId === String(item.id || "")) throw new Error("لا يمكن إضافة المنتج المجمع إلى مكوناته.");
          const componentItem = state.items.find((entry) => entry.id === component.itemId && !entry.off);
          if (!componentItem || componentItem.kind === "service" || componentItem.kind === "composite") throw new Error("مكونات المنتج المجمع يجب أن تكون أصنافًا مخزنية نشطة وليست خدمات أو منتجات مجمعة.");
          requirePositive(component.quantity, "كمية المكوّن");
          const componentVariant = component.variantId ? componentItem.variants?.find((entry) => entry.id === component.variantId && !entry.off) : undefined;
          if (componentItem.variants?.length && !componentVariant) throw new Error("اختر المقاس واللون لمكوّن المنتج المجمع: " + componentItem.n);
          if (component.variantId && !componentVariant) throw new Error("متغير أحد مكونات المنتج المجمع غير موجود أو موقوف.");
        }
      } else if (cleanComponents.length) {
        throw new Error("وصفة المكونات متاحة للمنتجات المجمعة فقط.");
      }
      const otherItems = state.items.filter((entry) => entry.id !== item.id);
      const usedCodes = new Set(otherItems.flatMap((entry) => [entry.code, ...(entry.variants || []).map((variant) => variant.code)]).filter(Boolean));
      const usedBarcodes = new Set(otherItems.flatMap((entry) => [
        entry.bar, ...(entry.variants || []).map((variant) => variant.bar), ...(entry.units || []).map((unit) => unit.barcode)
      ]).filter(Boolean));
      const ownUnitIds = new Set<string>();
      const ownUnitNames = new Set<string>();
      const ownUnitBarcodes = new Set<string>();
      for (const unit of units) {
        const unitId = String(unit.id || "").trim();
        const unitName = String(unit.name || "").trim();
        const unitBarcode = String(unit.barcode || "").trim();
        const factor = Number(unit.conversionFactor);
        if (!unitId || !unitName || unitName === String(item.unit || "قطعة").trim() ||
            !Number.isFinite(factor) || factor <= 0 || !/^\d+$/.test(unitBarcode)) {
          throw new Error("كل وحدة إضافية تحتاج اسمًا مختلفًا، ومعامل تحويل أكبر من صفر، وباركودًا رقميًا.");
        }
        if (ownUnitIds.has(unitId) || ownUnitNames.has(unitName.toLowerCase()) ||
            ownUnitBarcodes.has(unitBarcode) || usedBarcodes.has(unitBarcode) ||
            unitBarcode === String(item.bar || "").trim()) {
          throw new Error("أسماء الوحدات ومعرفاتها وباركوداتها يجب أن تكون فريدة.");
        }
        ownUnitIds.add(unitId);
        ownUnitNames.add(unitName.toLowerCase());
        ownUnitBarcodes.add(unitBarcode);
      }
      const ownVariantIds = new Set<string>();
      const ownVariantCodes = new Set<string>();
      const ownVariantBarcodes = new Set<string>();
      for (const variant of variants) {
        if (!String(variant.id || "") || !String(variant.color || "").trim() || !String(variant.size || "").trim() || !String(variant.code || "").trim() || !/^\d+$/.test(String(variant.bar || ""))) {
          throw new Error("كل متغير يحتاج لونًا ومقاسًا وكودًا وباركودًا رقميًا.");
        }
        if (ownVariantIds.has(variant.id) || ownVariantCodes.has(variant.code) || usedCodes.has(variant.code) ||
            ownVariantBarcodes.has(variant.bar) || usedBarcodes.has(variant.bar) || ownUnitBarcodes.has(variant.bar) || variant.bar === String(item.bar || "")) {
          throw new Error("أكواد أو باركودات المتغيرات يجب أن تكون فريدة.");
        }
        ownVariantIds.add(variant.id);
        ownVariantCodes.add(variant.code);
        ownVariantBarcodes.add(variant.bar);
        for (const value of [variant.cost, variant.price, variant.min]) {
          if (!Number.isFinite(Number(value)) || Number(value) < 0) throw new Error("أسعار وتكاليف وحدود المتغير لا يمكن أن تكون سالبة.");
        }
      }
      if (usedCodes.has(String(item.code).trim()) || (item.bar && (usedBarcodes.has(String(item.bar).trim()) || ownVariantBarcodes.has(String(item.bar).trim())))) {
        throw new Error("الكود أو الباركود مسجل من قبل.");
      }
      const cleanVariants = variants.map((variant) => ({
        ...variant, id: String(variant.id), code: String(variant.code).trim(), bar: String(variant.bar).trim(),
        color: String(variant.color).trim(), size: String(variant.size).trim(),
        model: String(variant.model || "").trim(), season: String(variant.season || "").trim(),
        cost: Number(variant.cost) || 0, price: Number(variant.price) || 0, min: Number(variant.min) || 0,
        stock: Object.fromEntries(state.branches.map((branch) => [branch.id, Math.max(0, Number(variant.stock?.[branch.id] || 0))]))
      }));
      const aggregateStock = kind === "service"
        ? Object.fromEntries(state.branches.map((branch) => [branch.id, 0]))
        : cleanVariants.length
          ? Object.fromEntries(state.branches.map((branch) => [branch.id, cleanVariants.reduce((sum, variant) => sum + Number(variant.stock[branch.id] || 0), 0)]))
          : (item.stock || Object.fromEntries(state.branches.map((branch) => [branch.id, 0])));
      const recipeCost = kind === "composite" ? cleanComponents.reduce((total, component) => {
        const componentItem = state.items.find((entry) => entry.id === component.itemId)!;
        const variant = component.variantId ? componentItem.variants?.find((entry) => entry.id === component.variantId) : undefined;
        return total + Number(variant?.cost ?? componentItem.cost) * component.quantity;
      }, 0) : Number(item.cost) || 0;
      const itemCustomFields = Array.isArray(state.systemSettings.preferences?.customFields)
        ? state.systemSettings.preferences.customFields as CustomFieldDefinition[]
        : [];
      const customData = normalizeCustomFieldValues(itemCustomFields, ["المنتجات"], item.customData || previousItem?.customData);
      const clean: ShopItem = {
        ...item,
        customData,
        id: String(item.id || operation.id),
        code: String(item.code || "").trim(),
        n: String(item.n).trim(),
        bar: primaryBarcode,
        cat: String(item.cat || "").trim(),
        unit: String(item.unit || "قطعة").trim(),
        units: units.map((unit) => ({
          id: String(unit.id).trim(),
          name: String(unit.name).trim(),
          conversionFactor: Number(unit.conversionFactor),
          barcode: String(unit.barcode).trim(),
          ...(Number.isFinite(Number(unit.price)) && Number(unit.price) >= 0 ? { price: Number(unit.price) } : {}),
          ...(Number.isFinite(Number(unit.cost)) && Number(unit.cost) >= 0 ? { cost: Number(unit.cost) } : {})
        })),
        kind,
        productList: productList || undefined,
        components: cleanComponents,
        cost: Math.round(recipeCost * 100) / 100,
        price: Number(item.price) || 0,
        min: Number(item.min) || 0,
        stock: aggregateStock,
        variants: cleanVariants
      };
      const index = state.items.findIndex((entry) => entry.id === clean.id);
      if (index >= 0) state.items[index] = clean;
      else state.items.push(clean);
      if (clean.cat && !state.categories.some((category) => String(category).toLowerCase() === clean.cat.toLowerCase())) {
        state.categories.push(clean.cat);
      }
      break;
    }
    case "item.toggle": {
      const item = state.items.find((x) => x.id === String(payload.itemId));
      if (!item) throw new Error("الصنف غير موجود.");
      item.off = Boolean(payload.off);
      break;
    }
    case "item.delete": {
      const itemId = String(payload.itemId || "");
      const item = state.items.find((entry) => entry.id === itemId);
      if (!itemId || !item) throw new Error("الصنف غير موجود.");
      const stockValues = [...Object.values(item.stock || {}), ...(item.variants || []).flatMap((variant) => Object.values(variant.stock || {}))];
      if (stockValues.some((quantity) => Number(quantity) > 0)) throw new Error("لا يمكن حذف الصنف نهائيًا لأن له رصيدًا في مستودع أو فرع. صفّر الرصيد أو أوقف الصنف بدلًا من حذف بياناته.");
      const hasItemIdReference = (value: unknown): boolean => {
        if (Array.isArray(value)) return value.some(hasItemIdReference);
        if (!value || typeof value !== "object") return false;
        const record = value as Record<string, unknown>;
        return String(record.itemId || "") === itemId || Object.values(record).some(hasItemIdReference);
      };
      const identifiers = new Set([item.code, item.bar, ...(item.variants || []).flatMap((variant) => [variant.id, variant.code, variant.bar])].map((value) => String(value || "").trim()).filter(Boolean));
      const hasSpecializedCodeReference = (value: unknown): boolean => {
        if (Array.isArray(value)) return value.some(hasSpecializedCodeReference);
        if (!value || typeof value !== "object") return false;
        return Object.entries(value as Record<string, unknown>).some(([key, nested]) => {
          if (["itemCode", "barcode", "bar", "partNo", "sku", "code"].includes(key) && identifiers.has(String(nested || "").trim())) return true;
          return hasSpecializedCodeReference(nested);
        });
      };
      const systems = state.businessSystems || {};
      const historical = [state.docs, state.quotes, state.purchaseOrders, state.deliveryOrders, state.stockLog, state.stockRequests, state.moves];
      const counted = state.counts.some((count) => Object.prototype.hasOwnProperty.call(count.start || {}, itemId) || Object.prototype.hasOwnProperty.call(count.counted || {}, itemId));
      if (historical.some(hasItemIdReference) || counted || hasSpecializedCodeReference(systems)) {
        throw new Error("لا يمكن حذف الصنف نهائيًا لأنه مرتبط بفواتير أو مشتريات أو حركات مخزون أو سجلات نشاط محفوظة. استخدم إيقاف الصنف للحفاظ على التاريخ.");
      }
      state.items = state.items.filter((entry) => entry.id !== itemId);
      break;
    }
    case "business.record.save": {
      const systemKey = String(payload.systemKey || "");
      const moduleKey = String(payload.moduleKey || "");
      const record = payload.record as Record<string, unknown>;
      if (!/^[a-z0-9-]{2,64}$/.test(systemKey) || !/^[a-z0-9-]{2,64}$/.test(moduleKey) || !record || !String(record.id || "")) {
        throw new Error("بيانات سجل النظام المتخصص غير صحيحة.");
      }
      const current = state.businessSystems || {};
      const system = current[systemKey] || {};
      const rows = Array.isArray(system[moduleKey]) ? [...system[moduleKey]] : [];
      const index = rows.findIndex((row) => String(row.id) === String(record.id));
      const previousRecord = index >= 0 ? rows[index] : null;
      const requiredFields: Record<string, string[]> = {
        "clinic:module-04": ["patient","doctor","date","time"],
        "clinic:module-05": ["patient","doctor","date","diagnosis","treatment"],
        "clinic:module-06": ["patient","doctor","date","medicine","dose","duration"],
        "clinic:module-07": ["patient","testName","requestedAt"],
        "clinic:module-09": ["insurer","policyNo","patient","coverage","expiry"],
        "gym:module-04": ["memberNo","plan","startDate","endDate","amount"],
        "gym:module-05": ["memberNo","date"],
        "real-estate:module-02": ["propertyCode","name","type","address","owner"],
        "real-estate:module-04": ["contractNo","property","customer","contractType","startDate","endDate","amount"],
        "real-estate:module-05": ["contractNo","customer","dueDate","amount","paid"],
        "real-estate:module-06": ["broker","property","dealNo","rate","amount"],
        "real-estate:module-07": ["property","requestDate","description","cost","paid"],
        "real-estate:module-08": ["date","type","property","description","amount"],
        "real-estate:module-09": ["documentNo","property","documentType","issueDate"],
        "law-office:module-03": ["caseNo","client","caseType","court","lawyer","filingDate"],
        "law-office:module-04": ["name","circuit"],
        "law-office:module-05": ["caseNo","sessionDate","sessionTime"],
        "law-office:module-06": ["task","caseNo","assignedTo","dueDate"],
        "law-office:module-08": ["caseNo","documentType","documentNo","date"],
        "law-office:module-09": ["caseNo","client","date","type","amount","paid"],
        "clinic:module-08": ["invoiceNo","patient","date","total","paid"],
        "salon:module-03": ["bookingNo","client","service","employee","date","time"],
        "salon:module-04": ["name","commissionRate","status"],
        "salon:module-05": ["name","duration","price"],
        "salon:module-06": ["ticketNo","client","service","joinedAt","status"],
        "salon:module-07": ["employee","period"],
        "salon:module-08": ["name","visits","price","validDays"],
        "salon:module-09": ["date","type","description","amount"],
        "flight-booking:module-03": ["requestNo","passenger","origin","destination","travelDate"],
        "flight-booking:module-04": ["bookingNo","requestNo","passenger","airline","route","departure","status"],
        "flight-booking:module-05": ["ticketNo","bookingNo","passenger","issueDate","amount","currency","status"],
        "flight-booking:module-07": ["bookingNo","date","type","amount","method"],
        "flight-booking:module-09": ["passenger","documentType","documentNo","expiry"],
        "driving-school:module-05": ["trainee","instructor","vehicle","lessonNo","lessonDate","startTime","endTime","hours"],
        "driving-school:module-06": ["lessonNo","title","duration","content"],
        "driving-school:module-07": ["trainee","lessonNo","lessonDate","hours","attendance","instructor"],
        "driving-school:module-08": ["trainee","examDate","examType","score","result"],
        "driving-school:module-09": ["trainee","date","description","amount","paid"],
        "driving-school:module-10": ["certificateNo","trainee","nationalId","program","completionDate","hours","instructor","result","issuedAt","issuedBy"],

        "pharmacy:module-03": ["invoiceNo","itemCode","quantity","date"],
        "pharmacy:module-04": ["code","name","batchNo","quantity","expiry"],
        "pharmacy:module-07": ["returnNo","originalInvoice","itemCode","quantity","reason"],
        "pharmacy:module-06": ["invoiceNo","itemCode","batchNo","expiry","quantity"],
        "computer-shop:module-04": ["serial","itemCode","purchaseDate"],
        "computer-shop:module-07": ["serial","customer","warrantyStart","warrantyEnd"],
        "computer-shop:module-08": ["requestNo","customer","device","serial","issue","receivedAt"],
        "spare-parts:module-04": ["partNo","vehicle","model","year"],
        "spare-parts:module-09": ["returnNo","originalInvoice","itemCode","quantity","reason","date"],
        "computer-shop:module-11": ["returnNo","originalInvoice","itemCode","quantity","reason","date"],
        "restaurant:module-02": ["tableNo"],
        "restaurant:module-03": ["itemCode","name"],
        "restaurant:module-08": ["itemCode","name"],
        "shipping:module-02": ["trackingNo","createdAt","merchant","senderName","senderPhone","recipient","recipientPhone","recipientAddress","region","contents","collectionAmount","shippingFee","status"],
        "shipping:module-03": ["courier","trackingNo","assignedAt","deliverySheetNo"],
        "shipping:module-04": ["trackingNo","merchant","receivedAt","status"],
        "shipping:module-05": ["settlementNo","kind","fromDate","toDate","status"],
        "shipping:module-06": ["merchantCode","name","phone","settlementCycle","status"],
        "shipping:module-07": ["regionCode","name","governorate","city","shippingFee","status"],
        "shipping:module-08": ["courierCode","name","phone","commissionType","commissionRate","status"],
        "shipping:module-10": ["merchant","region","shippingFee","status"],
        "shipping:module-11": ["complaintNo","trackingNo","merchant","type","description","openedAt","status"],
        "commerce-operations:module-02": ["name","code","phone","status"],
        "commerce-operations:module-03": ["name","code","status"],
        "commerce-operations:module-04": ["governorate","city","district","deliveryEnabled","shippingEnabled"],
        "commerce-operations:module-05": ["orderNo","customer","phone","address","serviceType","source","date","status"],
        "commerce-operations:module-06": ["settlementNo","courier","from","to","status"],
        "commerce-operations:module-07": ["settlementNo","company","from","to","status"],
        "commerce-operations:module-08": ["name","code","commissionType","commissionRate","status"],
        "commerce-operations:module-09": ["marketer","itemCode","targetQty","from","to"],
        "commerce-operations:module-10": ["settlementNo","marketer","from","to","status"],
        "commerce-operations:module-11": ["customer","date"],
        "commerce-operations:module-12": ["name","kind","startsAt","endsAt"],
        "commerce-operations:module-13": ["code","kind","value","startsAt","endsAt"],
        "commerce-operations:module-14": ["name","minQty","unitPrice"],
        "commerce-operations:module-15": ["name"],
        "commerce-operations:module-16": ["ticketNo","customer","subject","description","priority","status"],
        "commerce-operations:module-17": ["customer","followUpDate","channel"],
        "commerce-operations:module-18": ["itemCode","itemName","status"],
        "commerce-operations:module-19": ["countNo","warehouse","itemCode","bookQty","actualQty","date"],
        "commerce-operations:module-20": ["purchaseInvoiceNo","date","allocationMethod"],
        "commerce-operations:module-21": ["employee","invoiceNo","date","subtotal"],
        "commerce-operations:module-22": ["supplier","itemCode"],
        "commerce-operations:module-23": ["returnNo","invoiceNo","customer","oldItems","newItems"],
        "commerce-operations:module-24": ["bundleCode","name","components","price"]
      };
      const conflictRules: Record<string, { fields: string[]; message: string }> = {
        "clinic:module-04": { fields:["doctor","date","time"], message:"لدى الطبيب موعد آخر في نفس الوقت." },
        "gym:module-02": { fields:["memberNo"], message:"رقم العضوية مسجل بالفعل." },
        "gym:module-03": { fields:["name"], message:"اسم الباقة مسجل بالفعل." },
        "gym:module-05": { fields:["memberNo","date"], message:"تم تسجيل حضور هذا العضو في هذا اليوم بالفعل." },
        "real-estate:module-02": { fields:["propertyCode"], message:"كود العقار مسجل بالفعل." },
        "real-estate:module-04": { fields:["contractNo"], message:"رقم العقد مسجل بالفعل." },
        "real-estate:module-05": { fields:["contractNo","dueDate"], message:"تم تسجيل قسط لهذا العقد في نفس تاريخ الاستحقاق." },
        "real-estate:module-09": { fields:["documentNo"], message:"رقم المستند مسجل بالفعل." },
        "law-office:module-03": { fields:["caseNo"], message:"رقم القضية مسجل بالفعل." },
        "law-office:module-04": { fields:["name"], message:"اسم المحكمة مسجل بالفعل." },
        "law-office:module-08": { fields:["documentNo"], message:"رقم المستند مسجل بالفعل لهذه القضية." },
        "clinic:module-08": { fields:["invoiceNo"], message:"رقم فاتورة العيادة مستخدم بالفعل." },
        "driving-school:module-07": { fields:["trainee","lessonNo","lessonDate"], message:"تم تسجيل حضور هذا المتدرب لهذا الدرس في هذا التاريخ بالفعل." },
        "driving-school:module-08": { fields:["trainee","examDate","examType"], message:"تم تسجيل هذا الاختبار للمتدرب في هذا التاريخ بالفعل." },
        "clinic:module-09": { fields:["policyNo"], message:"رقم وثيقة التأمين مسجل بالفعل." },
        "salon:module-03": { fields:["employee","date","time"], message:"هذا الموعد محجوز بالفعل للحلاق في نفس الوقت." },
        "flight-booking:module-03": { fields:["requestNo"], message:"رقم طلب السفر مستخدم بالفعل." },
        "flight-booking:module-04": { fields:["bookingNo"], message:"رقم الحجز مستخدم بالفعل." },
        "flight-booking:module-05": { fields:["ticketNo"], message:"رقم التذكرة مستخدم بالفعل." },
        "driving-school:module-05": { fields:["instructor","vehicle","lessonDate","startTime"], message:"يوجد درس آخر للمدرب أو المركبة في نفس الموعد." },
        "law-office:module-05": { fields:["caseNo","sessionDate","sessionTime"], message:"تم تسجيل جلسة لهذه القضية في نفس الموعد." },
        "pharmacy:module-03": { fields:["invoiceNo"], message:"رقم فاتورة البيع مستخدم بالفعل." },
        "pharmacy:module-04": { fields:["code","batchNo"], message:"رقم التشغيلة مسجل بالفعل لهذا الدواء." },
        "pharmacy:module-06": { fields:["invoiceNo"], message:"رقم فاتورة الشراء مستخدم بالفعل." },
        "pharmacy:module-07": { fields:["returnNo"], message:"رقم المرتجع مستخدم بالفعل." },
        "spare-parts:module-09": { fields:["returnNo"], message:"رقم المرتجع مستخدم بالفعل." },
        "computer-shop:module-11": { fields:["returnNo"], message:"رقم المرتجع مستخدم بالفعل." },
        "computer-shop:module-04": { fields:["serial"], message:"الرقم التسلسلي مسجل بالفعل." },
        "computer-shop:module-08": { fields:["requestNo"], message:"رقم طلب الصيانة مستخدم بالفعل." },
        "spare-parts:module-04": { fields:["partNo","vehicle","model","year"], message:"توافق القطعة مع المركبة والموديل والسنة مسجل بالفعل." },
        "restaurant:module-02": { fields:["tableNo"], message:"رقم الطاولة مسجل بالفعل." },
        "restaurant:module-03": { fields:["itemCode"], message:"كود الصنف مسجل بالفعل في قائمة الطعام." },
        "restaurant:module-08": { fields:["itemCode"], message:"كود الخامة/الصنف موجود بالفعل في المخزون." },
        "shipping:module-02": { fields:["trackingNo"], message:"رقم التتبع مستخدم بالفعل." },
        "shipping:module-03": { fields:["deliverySheetNo"], message:"رقم كشف التوزيع مستخدم بالفعل." },
        "shipping:module-04": { fields:["trackingNo"], message:"يوجد سجل مخزن أو مرتجع بالفعل لرقم التتبع." },
        "shipping:module-05": { fields:["settlementNo"], message:"رقم التسوية مستخدم بالفعل." },
        "shipping:module-06": { fields:["merchantCode"], message:"كود التاجر مستخدم بالفعل." },
        "shipping:module-07": { fields:["regionCode"], message:"كود المنطقة مستخدم بالفعل." },
        "shipping:module-08": { fields:["courierCode"], message:"كود المندوب مستخدم بالفعل." },
        "shipping:module-10": { fields:["merchant","region"], message:"هناك تعريفة خاصة مسجلة بالفعل لهذا التاجر في هذه المنطقة." },
        "shipping:module-11": { fields:["complaintNo"], message:"رقم الشكوى مستخدم بالفعل." },
        "commerce-operations:module-02": { fields:["code"], message:"كود المندوب مستخدم بالفعل." },
        "commerce-operations:module-03": { fields:["code"], message:"كود شركة الشحن مستخدم بالفعل." },
        "commerce-operations:module-08": { fields:["code"], message:"كود المسوق مستخدم بالفعل." },
        "commerce-operations:module-13": { fields:["code"], message:"كود الكوبون مستخدم بالفعل." },
        "commerce-operations:module-15": { fields:["code"], message:"كود الشركة المنتجة مستخدم بالفعل." },
        "commerce-operations:module-16": { fields:["ticketNo"], message:"رقم الشكوى مستخدم بالفعل." },
        "commerce-operations:module-19": { fields:["countNo","itemCode","warehouse"], message:"تم إدراج الصنف في سجل الجرد نفسه بالفعل." },
        "commerce-operations:module-23": { fields:["returnNo"], message:"رقم الاستبدال مستخدم بالفعل." },
        "commerce-operations:module-24": { fields:["bundleCode"], message:"كود التجميعة مستخدم بالفعل." }
      };
      const ruleKey = systemKey + ":" + moduleKey;
      const required = requiredFields[ruleKey] || [];
      if (required.some((key) => !String(record[key] ?? "").trim())) throw new Error("أكمل الحقول المطلوبة قبل حفظ السجل.");
      const conflictRule = conflictRules[ruleKey];
      if (conflictRule) {
        const duplicate = rows.find((row) => String(row.id) !== String(record.id) &&
          !["ملغي","مرفوض"].includes(String(row.status || "")) &&
          conflictRule.fields.every((key) => String(row[key] ?? "").trim() === String(record[key] ?? "").trim()));
        if (duplicate) throw new Error(conflictRule.message);
      }
      const relatedRows = (key: string) => Array.isArray(system[key]) ? system[key] as Array<Record<string, unknown>> : [];
      const validDate = (value: unknown) => {
        const date = String(value || "");
        const parsed = Date.parse(date + "T00:00:00Z");
        return date.length === 10 && date[4] === "-" && date[7] === "-" &&
          Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date;
      };
      if (systemKey === "shipping" && moduleKey === "module-02") {
        const status = String(record.status || "جديدة");
        const previousStatus = String(previousRecord?.status || "");
        const transitions: Record<string, string[]> = {
          "جديدة": ["في المخزن", "ملغاة"],
          "في المخزن": ["جاهزة للتوزيع", "مرتجع"],
          "جاهزة للتوزيع": ["مع المندوب", "في المخزن"],
          "مع المندوب": ["تم التسليم", "تسليم جزئي", "مؤجلة", "مرتجع"],
          "تسليم جزئي": [],
          "مؤجلة": ["في المخزن", "مرتجع"],
          "تم التسليم": [],
          "مرتجع": [],
          "ملغاة": []
        };
        if (!Object.prototype.hasOwnProperty.call(transitions, status)) throw new Error("حالة الشحنة غير صحيحة.");
        if (!previousRecord && status !== "جديدة") throw new Error("الشحنة الجديدة يجب أن تبدأ بحالة «جديدة».");
        if (previousRecord && status !== previousStatus && !(transitions[previousStatus] || []).includes(status)) {
          throw new Error("انتقال حالة الشحنة غير مسموح. اتبع دورة الاستلام والمخزن والتوزيع والتسليم.");
        }
        const attempts = Math.max(0, Number(previousRecord?.attempts ?? record.attempts ?? 0));
        if (previousRecord && status === "مؤجلة" && status !== previousStatus) {
          if (attempts >= 3) throw new Error("وصلت الشحنة إلى الحد الأقصى لمحاولات التوصيل (3 محاولات). يجب إرجاعها للتاجر.");
          if (!String(record.delayReason || "").trim()) throw new Error("سبب التأجيل مطلوب قبل إعادة جدولة الشحنة.");
          if (!validDate(record.nextAttemptDate)) throw new Error("حدد موعد إعادة المحاولة قبل تأجيل الشحنة.");
          record.attempts = attempts + 1;
        }
        if (status === "مرتجع" && !String(record.returnReason || "").trim()) {
          throw new Error("سبب المرتجع مطلوب قبل إغلاق الشحنة كمرتجع.");
        }
        const collectionAmount = Number(record.collectionAmount || 0);
        const collectedAmount = Number(record.collectedAmount || 0);
        if (!Number.isFinite(collectionAmount) || collectionAmount < 0 || !Number.isFinite(collectedAmount) || collectedAmount < 0 || collectedAmount > collectionAmount) {
          throw new Error("راجع مبلغ التحصيل والمبلغ المحصل فعليًا.");
        }
        if (status === "تسليم جزئي") {
          const deliveredItems = Number(record.deliveredItems || 0);
          const remainingItems = Number(record.remainingItems || 0);
          if (!Number.isFinite(deliveredItems) || deliveredItems <= 0 || !Number.isFinite(remainingItems) || remainingItems <= 0) {
            throw new Error("التسليم الجزئي يتطلب تسجيل الكمية المسلمة والكمية المتبقية.");
          }
        }
        if (["تم التسليم","تسليم جزئي"].includes(status)) {
          if (!String(record.deliveryProof || "").trim()) throw new Error("كود أو وصف إثبات التسليم مطلوب.");
          if (!String(record.deliveredAt || "").trim()) record.deliveredAt = nowIso().slice(0, 16);
        }
        const courierName = String(record.courier || "").trim();
        const courier = relatedRows("module-08").find((row) => String(row.name || "").trim() === courierName && String(row.status || "نشط") === "نشط");
        if (courierName && !courier) throw new Error("اختر مندوبًا مسجلًا ونشطًا من دليل المناديب.");
        if (status === "مع المندوب" && !courier) throw new Error("لا يمكن تسليم الشحنة للمندوب قبل اختيار مندوب نشط.");
        if (courier) record.courierUsername = String(courier.portalUsername || courier.username || "");
        const merchantName = String(record.merchant || "").trim();
        const merchant = relatedRows("module-06").find((row) => String(row.name || "").trim() === merchantName && String(row.status || "نشط") === "نشط");
        if (!merchant) throw new Error("اختر تاجرًا مسجلًا ونشطًا من دليل التجار.");
        record.merchantUsername = String(merchant.portalUsername || merchant.username || "");
        const regionName = String(record.region || "").trim();
        const region = relatedRows("module-07").find((row) => String(row.name || "").trim() === regionName && String(row.status || "نشطة") === "نشطة");
        if (!region) throw new Error("اختر منطقة شحن مسجلة ونشطة.");
        const specialPricing = relatedRows("module-10").find((row) => String(row.merchant || "").trim() === merchantName && String(row.region || "").trim() === regionName && String(row.status || "نشطة") === "نشطة");
        const pricing = specialPricing || region;
        if (!previousRecord && Number(record.shippingFee || 0) === 0) {
          const weight = Math.max(0, Number(record.weight || 0));
          const baseWeight = Math.max(0, Number(pricing.baseWeight ?? 1));
          const extraWeight = Math.max(0, Math.ceil(weight - baseWeight));
          record.shippingFee = Math.round((Number(pricing.shippingFee || 0) + extraWeight * Number(pricing.extraWeightFee || 0)) * 100) / 100;
        }
        if (!previousRecord && Number(record.returnFee || 0) === 0) record.returnFee = Math.max(0, Number(pricing.returnFee || 0));
        const oldHistory = Array.isArray(previousRecord?.statusHistory) ? previousRecord.statusHistory : [];
        if (previousRecord && status !== previousStatus) {
          const changedAt = nowIso();
          const reason = status === "مؤجلة" ? String(record.delayReason || "").trim() : status === "مرتجع" ? String(record.returnReason || "").trim() : status === "تسليم جزئي" ? "باقي التسليم الجزئي يرجع للتاجر" : "";
          record.statusHistory = [...oldHistory, {
            from: previousStatus, to: status, at: changedAt,
            by: String(record.updatedBy || record.createdBy || "مستخدم النظام"), reason
          }];
          const movementHistory = Array.isArray(record.movementHistory) ? record.movementHistory : Array.isArray(previousRecord.movementHistory) ? previousRecord.movementHistory : [];
          const lastMovement = movementHistory[movementHistory.length - 1] as Record<string, unknown> | undefined;
          record.movementHistory = lastMovement && String(lastMovement.from || "") === previousStatus && String(lastMovement.to || "") === status
            ? movementHistory
            : [...movementHistory, { at: changedAt, from: previousStatus, to: status, action: "تغيير حالة الشحنة", reason }];
          const warehouseStatus: Record<string, string> = {
            "في المخزن": "مستلمة بالمخزن",
            "مؤجلة": "مستلمة بالمخزن",
            "جاهزة للتوزيع": "جاهزة للتوزيع",
            "مرتجع": "مرتجع قيد الفحص",
            "تسليم جزئي": "مرتجع قيد الفحص"
          };
          if (warehouseStatus[status]) {
            const warehouseRows = relatedRows("module-04");
            const warehouseIndex = warehouseRows.findIndex((row) => String(row.trackingNo || "") === String(record.trackingNo || ""));
            const existingWarehouse = warehouseIndex >= 0 ? warehouseRows[warehouseIndex] : undefined;
            const warehouseNextStatus = warehouseStatus[status];
            const warehouseAction = status === "في المخزن" ? "استلام الشحنة بالمخزن" : status === "مؤجلة" ? "إرجاع الشحنة للمخزن بموعد محاولة جديد" : status === "جاهزة للتوزيع" ? "تجهيز الشحنة للتوزيع" : status === "تسليم جزئي" ? "إرجاع الكمية المتبقية للتاجر" : "استلام مرتجع من المندوب";
            const warehouseRecord = {
              id: String(existingWarehouse?.id || ("return-" + String(record.id || record.trackingNo || "shipment"))),
              trackingNo: String(record.trackingNo || ""),
              merchant: String(record.merchant || ""),
              recipient: String(record.recipient || ""),
              receivedAt: status === "في المخزن" ? changedAt.slice(0, 10) : String(existingWarehouse?.receivedAt || changedAt.slice(0, 10)),
              nextAttemptDate: String(record.nextAttemptDate || existingWarehouse?.nextAttemptDate || ""),
              returnedQuantity: Math.max(0, Number(record.remainingItems || existingWarehouse?.returnedQuantity || 0)),
              returnReason: status === "مرتجع" ? String(record.returnReason || "").trim() : status === "تسليم جزئي" ? "باقي التسليم الجزئي يرجع للتاجر" : String(existingWarehouse?.returnReason || ""),
              returnFee: Math.max(0, Number(record.returnFee || existingWarehouse?.returnFee || 0)),
              status: warehouseNextStatus,
              movementHistory: [...(Array.isArray(existingWarehouse?.movementHistory) ? existingWarehouse.movementHistory : []), {
                at: changedAt, from: String(existingWarehouse?.status || ""), to: warehouseNextStatus, action: warehouseAction
              }]
            };
            system["module-04"] = warehouseIndex >= 0
              ? warehouseRows.map((row, index) => index === warehouseIndex ? warehouseRecord : row)
              : [warehouseRecord, ...warehouseRows];
          }
        } else if (previousRecord) {
          record.statusHistory = oldHistory;
          if (!Array.isArray(record.movementHistory)) record.movementHistory = Array.isArray(previousRecord.movementHistory) ? previousRecord.movementHistory : [];
        } else {
          const createdAt = nowIso();
          record.statusHistory = [{ from: "", to: status, at: createdAt, by: String(record.createdBy || "مستخدم النظام"), reason: "" }];
          if (!Array.isArray(record.movementHistory)) record.movementHistory = [{ at: createdAt, from: "", to: status, action: "تسجيل شحنة جديدة" }];
        }
      }
      if (systemKey === "shipping" && moduleKey === "module-03") {
        const dispatchStatus = String(record.status || "قيد التجهيز");
        const previousDispatchStatus = String(previousRecord?.status || "");
        const dispatchTransitions: Record<string, string[]> = {
          "قيد التجهيز": ["تم التوزيع"],
          "تم التوزيع": ["تم التسليم للمندوب", "مغلق"],
          "تم التسليم للمندوب": ["مغلق"],
          "مغلق": []
        };
        if (!Object.prototype.hasOwnProperty.call(dispatchTransitions, dispatchStatus)) throw new Error("حالة كشف التوزيع غير صحيحة.");
        if (!previousRecord && dispatchStatus !== "قيد التجهيز") throw new Error("كشف التوزيع الجديد يبدأ بحالة قيد التجهيز.");
        if (previousRecord && dispatchStatus !== previousDispatchStatus && !(dispatchTransitions[previousDispatchStatus] || []).includes(dispatchStatus)) {
          throw new Error("لا يمكن تخطي مراحل تجهيز كشف التوزيع وتسليم الشحنات للمندوب.");
        }
        const courier = relatedRows("module-08").find((row) => String(row.name || "").trim() === String(record.courier || "").trim() && String(row.status || "نشط") === "نشط");
        if (!courier) throw new Error("اختر مندوبًا مسجلًا ونشطًا من دليل المناديب.");
        if (!relatedRows("module-07").some((row) => String(row.name || "").trim() === String(record.region || "").trim() && String(row.status || "نشطة") === "نشطة")) {
          throw new Error("اختر منطقة مسجلة ونشطة في بيان التوزيع.");
        }
        const trackingNos = String(record.trackingNo || "").split(/[，,\n]+/).map((value) => value.trim()).filter(Boolean);
        if (!trackingNos.length || new Set(trackingNos).size !== trackingNos.length || trackingNos.some((trackingNo) => !relatedRows("module-02").some((row) => String(row.trackingNo || "").trim() === trackingNo))) {
          throw new Error("بيان التوزيع يجب أن يحتوي على أرقام تتبع صحيحة وغير مكررة لشحنات مسجلة.");
        }
        const selectedShipments = relatedRows("module-02").filter((shipment) => trackingNos.includes(String(shipment.trackingNo || "").trim()));
        if (dispatchStatus === "مغلق" && selectedShipments.some((shipment) => !["تم التسليم","تسليم جزئي","مرتجع","ملغاة"].includes(String(shipment.status || "")))) {
          throw new Error("لا يمكن إغلاق كشف التوزيع قبل إنهاء كل الشحنات أو إرجاعها.");
        }
        if (dispatchStatus === "تم التوزيع") {
          const shipmentRows = relatedRows("module-02").map((shipment) => {
            if (!trackingNos.includes(String(shipment.trackingNo || "").trim())) return shipment;
            const currentStatus = String(shipment.status || "");
            if (currentStatus !== "جاهزة للتوزيع" && !(currentStatus === "مع المندوب" && String(shipment.courier || "") === String(record.courier || ""))) {
              throw new Error("كل الشحنات في كشف التوزيع يجب أن تكون جاهزة للتوزيع أو مسندة بالفعل لنفس المندوب.");
            }
            if (currentStatus === "مع المندوب") return shipment;
            const changedAt = nowIso();
            const oldHistory = Array.isArray(shipment.statusHistory) ? shipment.statusHistory : [];
            return {
              ...shipment,
              courier: String(record.courier || ""),
              courierUsername: String(courier.portalUsername || courier.username || ""),
              status: "مع المندوب",
              assignedAt: String(record.assignedAt || ""),
              statusHistory: [...oldHistory, { from: currentStatus, to: "مع المندوب", at: changedAt, by: String(record.assignedBy || "مستخدم النظام"), reason: "كشف توزيع " + String(record.deliverySheetNo || "") }],
              movementHistory: [...(Array.isArray(shipment.movementHistory) ? shipment.movementHistory : []), { at: changedAt, from: currentStatus, to: "مع المندوب", action: "إسناد بكشف توزيع " + String(record.deliverySheetNo || "") }]
            };
          });
          system["module-02"] = shipmentRows;
        }
        record.shipmentCount = trackingNos.length;
      }
      if (systemKey === "shipping" && moduleKey === "module-04") {
        const shipment = relatedRows("module-02").find((row) => String(row.trackingNo || "").trim() === String(record.trackingNo || "").trim());
        if (!shipment || String(shipment.merchant || "") !== String(record.merchant || "")) {
          throw new Error("سجل المخزن أو المرتجع يجب أن يرتبط بشحنة وتاجر مسجلين.");
        }
        const status = String(record.status || "مستلمة بالمخزن");
        const previousStatus = String(previousRecord?.status || "");
        const transitions: Record<string, string[]> = {
          "مستلمة بالمخزن": ["جاهزة للتوزيع", "مرتجع قيد الفحص"],
          "جاهزة للتوزيع": ["مرتجع قيد الفحص"],
          "مرتجع قيد الفحص": ["مرتجع للتاجر"],
          "مرتجع للتاجر": ["تمت الإعادة"],
          "تمت الإعادة": []
        };
        if (!Object.prototype.hasOwnProperty.call(transitions, status)) throw new Error("حالة المخزن أو المرتجع غير صحيحة.");
        if (!previousRecord && !["مستلمة بالمخزن","مرتجع قيد الفحص"].includes(status)) throw new Error("سجل المخزن يبدأ بالاستلام أو فحص المرتجع.");
        if (previousRecord && status !== previousStatus && !(transitions[previousStatus] || []).includes(status)) {
          throw new Error("انتقال حالة المخزن أو المرتجع غير مسموح.");
        }
        if (status === "مرتجع قيد الفحص" && !String(record.returnReason || "").trim()) {
          throw new Error("سبب المرتجع مطلوب قبل فحص الشحنة المرتجعة.");
        }
        if (previousRecord && status !== previousStatus) {
          const history = Array.isArray(previousRecord.movementHistory) ? previousRecord.movementHistory : [];
          record.movementHistory = [...history, { at: nowIso(), from: previousStatus, to: status, action: "تحديث حالة المخزن / المرتجع" }];
        }
      }
      if (systemKey === "shipping" && moduleKey === "module-11") {
        const shipment = relatedRows("module-02").find((row) => String(row.trackingNo || "").trim() === String(record.trackingNo || "").trim());
        const merchant = relatedRows("module-06").find((row) => String(row.name || "").trim() === String(record.merchant || "").trim() && String(row.status || "نشط") === "نشط");
        if (!shipment || !merchant || String(shipment.merchant || "") !== String(record.merchant || "")) {
          throw new Error("الشكوى يجب أن ترتبط بشحنة موجودة وبالتاجر المسجل لها.");
        }
        record.merchantUsername = String(merchant.portalUsername || merchant.username || "");
        const status = String(record.status || "جديدة");
        const previousStatus = String(previousRecord?.status || "");
        const transitions: Record<string, string[]> = {
          "جديدة": ["قيد المتابعة"],
          "قيد المتابعة": ["تم الحل"],
          "تم الحل": ["مغلقة"],
          "مغلقة": []
        };
        if (!Object.prototype.hasOwnProperty.call(transitions, status)) throw new Error("حالة الشكوى غير صحيحة.");
        if (!previousRecord && status !== "جديدة") throw new Error("الشكوى الجديدة تبدأ بحالة جديدة.");
        if (previousRecord && status !== previousStatus && !(transitions[previousStatus] || []).includes(status)) {
          throw new Error("انتقال حالة الشكوى غير مسموح.");
        }
        if (status === "تم الحل" && !String(record.resolution || "").trim()) {
          throw new Error("سجل الإجراء الذي تم لحل الشكوى قبل اعتمادها.");
        }
      }
      if (systemKey === "shipping" && moduleKey === "module-08") {
        const rate = Number(record.commissionRate || 0);
        if (!Number.isFinite(rate) || rate < 0 || (String(record.commissionType) === "نسبة من رسوم الشحن" && rate > 100)) {
          throw new Error("قيمة عمولة المندوب غير صحيحة.");
        }
      }
      if (systemKey === "shipping" && moduleKey === "module-05") {
        if (!validDate(record.fromDate) || !validDate(record.toDate) || String(record.fromDate) > String(record.toDate)) {
          throw new Error("راجع تاريخ بداية ونهاية التسوية.");
        }
        const from = String(record.fromDate), to = String(record.toDate);
        const inRange = (value: unknown) => validDate(value) && String(value) >= from && String(value) <= to;
        if (String(record.kind) === "تقفيل مندوب") {
          const courier = relatedRows("module-08").find((row) => String(row.name || "") === String(record.courier || ""));
          if (!courier) throw new Error("اختر مندوبًا مسجلًا لعمل التقفيل.");
          const shipments = relatedRows("module-02").filter((row) => String(row.courier || "") === String(record.courier || "") && inRange(row.createdAt) && ["تم التسليم","تسليم جزئي"].includes(String(row.status || "")));
          const collected = shipments.reduce((sum, row) => sum + Number(row.collectedAmount ?? row.collectionAmount ?? 0), 0);
          const fees = shipments.reduce((sum, row) => sum + Number(row.shippingFee || 0), 0);
          const rate = Number(courier.commissionRate || 0);
          const commission = String(courier.commissionType) === "نسبة من رسوم الشحن" ? fees * rate / 100 : rate * shipments.length;
          const requiredDeposit = Math.max(0, collected);
          const deposited = Number(record.deposited || 0);
          if (!Number.isFinite(deposited) || deposited < 0 || deposited > requiredDeposit + 0.01) {
            throw new Error("قيمة توريد المندوب يجب أن تكون بين صفر وإجمالي التحصيل الفعلي.");
          }
          Object.assign(record, {
            deliveredCount: shipments.length,
            collectionTotal: Math.round(collected * 100) / 100,
            shippingTotal: Math.round(fees * 100) / 100,
            commission: Math.round(commission * 100) / 100,
            requiredDeposit: Math.round(requiredDeposit * 100) / 100,
            shortage: Math.round((requiredDeposit - Number(record.deposited || 0)) * 100) / 100
          });
        } else if (String(record.kind) === "تسوية تاجر") {
          const merchant = relatedRows("module-06").find((row) => String(row.name || "") === String(record.merchant || ""));
          if (!merchant) throw new Error("اختر تاجرًا مسجلًا لعمل التسوية.");
          const shipments = relatedRows("module-02").filter((row) => String(row.merchant || "") === String(record.merchant || "") && inRange(row.createdAt) && ["تم التسليم","تسليم جزئي","مرتجع"].includes(String(row.status || "")));
          const deliveredShipments = shipments.filter((row) => ["تم التسليم","تسليم جزئي"].includes(String(row.status || "")));
          const returnedShipments = shipments.filter((row) => String(row.status || "") === "مرتجع" || (String(row.status || "") === "تسليم جزئي" && Number(row.remainingItems || 0) > 0));
          const collected = deliveredShipments.reduce((sum, row) => sum + Number(row.collectedAmount ?? row.collectionAmount ?? 0), 0);
          const fees = shipments.reduce((sum, row) => sum + Number(row.shippingFee || 0), 0);
          const returns = returnedShipments.reduce((sum, row) => sum + Number(row.returnFee || 0), 0);
          Object.assign(record, {
            deliveredCount: shipments.length,
            collectionTotal: Math.round(collected * 100) / 100,
            shippingTotal: Math.round(fees * 100) / 100,
            returnFees: Math.round(returns * 100) / 100,
            netPayable: Math.round(Math.max(0, collected - fees - returns) * 100) / 100
          });
        } else {
          throw new Error("حدد نوع التسوية: تقفيل مندوب أو تسوية تاجر.");
        }
      }
      const timeMinutes = (value: unknown) => {
        const parts = String(value || "").split(":");
        if (parts.length !== 2 || parts[0].length !== 2 || parts[1].length !== 2) return -1;
        const hour = Number(parts[0]), minute = Number(parts[1]);
        return Number.isInteger(hour) && hour >= 0 && hour <= 23 && Number.isInteger(minute) && minute >= 0 && minute <= 59
          ? hour * 60 + minute : -1;
      };
      if (systemKey === "flight-booking" && moduleKey === "module-02") {
        const oldName = String(previousRecord?.name || "").trim();
        const nextName = String(record.name || "").trim();
        if (previousRecord && oldName !== nextName) {
          const references = [
            ["module-03", "passenger"], ["module-04", "passenger"], ["module-05", "passenger"], ["module-09", "passenger"]
          ];
          if (references.some(([key, field]) => relatedRows(key).some((row) => String(row[field] || "").trim() === oldName))) {
            throw new Error("لا يمكن تغيير اسم المسافر بعد استخدامه في طلب أو حجز أو تذكرة أو مستند محفوظ.");
          }
        }
      }
      if (systemKey === "flight-booking" && moduleKey === "module-08") {
        const oldName = String(previousRecord?.name || "").trim();
        const nextName = String(record.name || "").trim();
        if (previousRecord && oldName !== nextName &&
            relatedRows("module-04").some((row) => String(row.airline || "").trim() === oldName)) {
          throw new Error("لا يمكن تغيير اسم شركة الطيران بعد ربطها بحجوزات محفوظة.");
        }
      }
      if (systemKey === "flight-booking" && moduleKey === "module-03") {
        const passenger = String(record.passenger || "").trim();
        const oldRequestNo = String(previousRecord?.requestNo || "").trim();
        if (previousRecord &&
            (oldRequestNo !== String(record.requestNo || "").trim() ||
             String(previousRecord.passenger || "").trim() !== passenger) &&
            relatedRows("module-04").some((row) => String(row.requestNo || "").trim() === oldRequestNo)) {
          throw new Error("لا يمكن تغيير رقم الطلب أو المسافر بعد إنشاء حجز مرتبط به.");
        }
        const origin = String(record.origin || "").trim();
        const destination = String(record.destination || "").trim();
        const travelDate = String(record.travelDate || "");
        const returnDate = String(record.returnDate || "");
        const budget = Number(record.budget || 0);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === passenger)) {
          throw new Error("المسافر غير مسجل في ملفات العملاء والمسافرين.");
        }
        if (!validDate(travelDate) || (returnDate && (!validDate(returnDate) || returnDate < travelDate)) ||
            !origin || !destination || origin.toLowerCase() === destination.toLowerCase() ||
            !Number.isFinite(budget) || budget < 0) {
          throw new Error("راجع مسار الرحلة وتواريخ السفر والعودة والميزانية.");
        }
        const requestStatus = String(record.status || previousRecord?.status || "طلب جديد");
        const requestTransitions: Record<string, string[]> = {
          "طلب جديد": ["عرض سعر", "مرفوض", "ملغي"],
          "عرض سعر": ["مؤكد", "مرفوض", "ملغي"],
          "مؤكد": ["ملغي"],
          "مرفوض": [],
          "ملغي": []
        };
        if (!Object.prototype.hasOwnProperty.call(requestTransitions, requestStatus)) throw new Error("حالة طلب السفر غير صحيحة.");
        const previousRequestStatus = String(previousRecord?.status || "طلب جديد");
        if (previousRecord && requestStatus !== previousRequestStatus &&
            !(requestTransitions[previousRequestStatus] || []).includes(requestStatus)) {
          throw new Error("لا يمكن تخطي مراحل طلب السفر أو إعادة فتح طلب مرفوض أو ملغي.");
        }
        if (previousRecord && requestStatus !== previousRequestStatus &&
            relatedRows("module-04").some((row) => String(row.requestNo || "").trim() === oldRequestNo)) {
          throw new Error("لا يمكن تغيير حالة طلب سفر مرتبط بحجز؛ عالج حالة الحجز أولًا.");
        }
        record.status = requestStatus;
      }
      if (systemKey === "flight-booking" && moduleKey === "module-04") {
        const requestNo = String(record.requestNo || "").trim();
        const passenger = String(record.passenger || "").trim();
        const request = relatedRows("module-03").find((row) => String(row.requestNo || "").trim() === requestNo);
        if (!request || String(request.passenger || "").trim() !== passenger) {
          throw new Error("طلب السفر غير مسجل أو لا يخص المسافر المحدد.");
        }
        if (["مرفوض", "ملغي"].includes(String(request.status || ""))) {
          throw new Error("لا يمكن إنشاء حجز من طلب سفر مرفوض أو ملغي.");
        }
        const bookingNo = String(record.bookingNo || "").trim();
        const previousBookingNo = String(previousRecord?.bookingNo || "").trim();
        const linkedNumbers = new Set([bookingNo, previousBookingNo].filter(Boolean));
        const linkedTickets = relatedRows("module-05").filter((row) => linkedNumbers.has(String(row.bookingNo || "").trim()));
        const linkedPayments = relatedRows("module-07").filter((row) => linkedNumbers.has(String(row.bookingNo || "").trim()));
        if (previousRecord && (linkedTickets.length || linkedPayments.length) &&
            (String(previousRecord.bookingNo || "").trim() !== bookingNo ||
             String(previousRecord.requestNo || "").trim() !== requestNo ||
             String(previousRecord.passenger || "").trim() !== passenger)) {
          throw new Error("لا يمكن تغيير رقم الحجز أو طلب السفر أو المسافر بعد ربط تذاكر أو حركات مالية به.");
        }
        if (!relatedRows("module-08").some((row) => String(row.name || "").trim() === String(record.airline || "").trim())) {
          throw new Error("شركة الطيران غير مسجلة في دليل الموردين.");
        }
        const bookingStatus = String(record.status || "");
        if (!validDate(record.departure) || !String(record.route || "").trim() ||
            !["طلب", "مؤكد", "ملغي"].includes(bookingStatus)) {
          throw new Error("راجع مسار الرحلة وموعد المغادرة وحالة الحجز.");
        }
        const previousBookingStatus = String(previousRecord?.status || "طلب");
        const bookingTransitions: Record<string, string[]> = { "طلب": ["مؤكد", "ملغي"], "مؤكد": ["ملغي"], "ملغي": [] };
        if (previousRecord && bookingStatus !== previousBookingStatus &&
            !(bookingTransitions[previousBookingStatus] || []).includes(bookingStatus)) {
          throw new Error("لا يمكن إرجاع الحجز المؤكد إلى حالة الطلب أو إعادة فتح حجز ملغي.");
        }
        if (bookingStatus === "ملغي") {
          const bookingNo = String(record.bookingNo || "").trim();
          const activeTicketValue = relatedRows("module-05").filter((row) =>
            String(row.bookingNo || "").trim() === bookingNo && String(row.status || "") === "صادرة"
          ).reduce((sum, row) => sum + Math.max(0, Number(row.amount || 0)), 0);
          const payments = relatedRows("module-07").filter((row) => String(row.bookingNo || "").trim() === bookingNo);
          const collected = payments.reduce((sum, row) => sum + (String(row.type || "") === "تحصيل" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
          const refunded = payments.reduce((sum, row) => sum + (String(row.type || "") === "استرداد" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
          if (activeTicketValue > 0.005 || collected - refunded > 0.005) {
            throw new Error("لا يمكن إلغاء الحجز قبل إلغاء أو استرداد التذاكر وتسوية كامل المبالغ المحصلة.");
          }
        }
      }
      if (systemKey === "flight-booking" && moduleKey === "module-05") {
        const bookingNo = String(record.bookingNo || "").trim();
        const passenger = String(record.passenger || "").trim();
        const booking = relatedRows("module-04").find((row) => String(row.bookingNo || "").trim() === bookingNo);
        const amount = Number(record.amount);
        if (previousRecord &&
            (String(previousRecord.bookingNo || "").trim() !== bookingNo ||
             String(previousRecord.passenger || "").trim() !== passenger)) {
          throw new Error("لا يمكن نقل التذكرة إلى حجز أو مسافر آخر بعد إصدارها.");
        }
        if (!booking || String(booking.status || "") !== "مؤكد") {
          throw new Error("لا يمكن إصدار تذكرة دون وجود حجز مؤكد.");
        }
        if (String(booking.passenger || "").trim() !== passenger) {
          throw new Error("المسافر في التذكرة لا يطابق المسافر المسجل في الحجز.");
        }
        if (!validDate(record.issueDate) || !Number.isFinite(amount) || amount <= 0 ||
            !String(record.currency || "").trim() ||
            !["صادرة", "ملغاة", "مستردة"].includes(String(record.status || ""))) {
          throw new Error("راجع تاريخ إصدار التذكرة وقيمتها وعملتها وحالتها.");
        }
        const previousTicketStatus = String(previousRecord?.status || "صادرة");
        const ticketStatus = String(record.status || "");
        const ticketTransitions: Record<string, string[]> = { "صادرة": ["ملغاة", "مستردة"], "ملغاة": [], "مستردة": [] };
        if (previousRecord && ticketStatus !== previousTicketStatus &&
            !(ticketTransitions[previousTicketStatus] || []).includes(ticketStatus)) {
          throw new Error("لا يمكن إعادة إصدار تذكرة ملغاة أو مستردة.");
        }
        const otherIssuedTicketValue = relatedRows("module-05").filter((row) =>
          String(row.id || "") !== String(record.id || "") &&
          String(row.bookingNo || "").trim() === bookingNo && String(row.status || "") === "صادرة"
        ).reduce((sum, row) => sum + Math.max(0, Number(row.amount || 0)), 0);
        const bookingPayments = relatedRows("module-07").filter((row) =>
          String(row.bookingNo || "").trim() === bookingNo
        );
        const collected = bookingPayments.reduce((sum, row) => sum + (String(row.type || "") === "تحصيل" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
        const refunded = bookingPayments.reduce((sum, row) => sum + (String(row.type || "") === "استرداد" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
        const nextIssuedTicketValue = otherIssuedTicketValue + (String(record.status || "") === "صادرة" ? amount : 0);
        if (collected - refunded > nextIssuedTicketValue + 0.005) {
          throw new Error("لا يمكن تخفيض قيمة التذاكر الصادرة أو إلغاؤها قبل رد المبلغ المحصل المرتبط بالحجز.");
        }
        record.amount = Math.round(amount * 100) / 100;
      }
      if (systemKey === "flight-booking" && moduleKey === "module-07") {
        const bookingNo = String(record.bookingNo || "").trim();
        const booking = relatedRows("module-04").find((row) => String(row.bookingNo || "").trim() === bookingNo);
        const type = String(record.type || "");
        const amount = Number(record.amount);
        if (!booking || !["مؤكد", "ملغي"].includes(String(booking.status || ""))) {
          throw new Error("حركة التحصيل أو الاسترداد تتطلب حجزًا مسجلًا.");
        }
        if (!validDate(record.date) || !Number.isFinite(amount) || amount <= 0 ||
            !["تحصيل", "استرداد", "عمولة"].includes(type)) {
          throw new Error("راجع تاريخ ونوع وقيمة حركة حجز الطيران.");
        }
        const relatedTickets = relatedRows("module-05").filter((row) =>
          String(row.bookingNo || "").trim() === bookingNo && String(row.status || "") === "صادرة"
        );
        const ticketValue = relatedTickets.reduce((sum, row) => {
          const value = Number(row.amount || 0);
          return sum + (Number.isFinite(value) && value > 0 ? value : 0);
        }, 0);
        const relatedPayments = relatedRows("module-07").filter((row) =>
          String(row.id || "") !== String(record.id || "") &&
          String(row.bookingNo || "").trim() === bookingNo
        );
        const collected = relatedPayments.reduce((sum, row) =>
          sum + (String(row.type || "") === "تحصيل" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
        const refunded = relatedPayments.reduce((sum, row) =>
          sum + (String(row.type || "") === "استرداد" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
        const commissioned = relatedPayments.reduce((sum, row) =>
          sum + (String(row.type || "") === "عمولة" ? Math.max(0, Number(row.amount || 0)) : 0), 0);
        if (type === "تحصيل") {
          if (String(booking.status || "") !== "مؤكد" || ticketValue <= 0) {
            throw new Error("لا يمكن تحصيل قيمة تذكرة قبل تأكيد الحجز وإصدار التذكرة.");
          }
          if (collected - refunded + amount > ticketValue + 0.005) {
            throw new Error("التحصيل لا يجوز أن يتجاوز صافي قيمة التذاكر المسجلة للحجز.");
          }
        } else if (type === "استرداد") {
          if (amount > collected - refunded + 0.005) {
            throw new Error("قيمة الاسترداد لا يجوز أن تتجاوز المبلغ المحصل فعليًا بعد الاستردادات السابقة.");
          }
        } else {
          if (String(booking.status || "") !== "مؤكد" || ticketValue <= 0) {
            throw new Error("لا يمكن تسجيل عمولة قبل تأكيد الحجز وإصدار التذكرة.");
          }
          if (commissioned + amount > ticketValue + 0.005) {
            throw new Error("إجمالي عمولات الحجز لا يجوز أن يتجاوز قيمة التذاكر الصادرة.");
          }
        }
        record.amount = Math.round(amount * 100) / 100;
      }
      if (systemKey === "flight-booking" && moduleKey === "module-09") {
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === String(record.passenger || "").trim())) {
          throw new Error("المسافر المرتبط بالمستند غير مسجل.");
        }
        if (!validDate(record.expiry)) throw new Error("تاريخ انتهاء مستند السفر غير صحيح.");
      }
      if (systemKey === "clinic" && moduleKey === "module-04") {
        const patient = String(record.patient || "").trim();
        const doctor = String(record.doctor || "").trim();
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === patient)) throw new Error("المريض غير مسجل في ملفات العيادة.");
        const doctorRecord = relatedRows("module-03").find((row) => String(row.name || "").trim() === doctor);
        if (!doctorRecord || String(doctorRecord.status || "نشط") === "غير نشط") throw new Error("الطبيب غير مسجل أو غير نشط.");
        if (!validDate(record.date) || timeMinutes(record.time) < 0) throw new Error("تاريخ أو وقت الموعد غير صحيح.");
        const status = String(record.status || previousRecord?.status || "جديد");
        const transitions: Record<string, string[]> = {
          "جديد": ["مؤكد", "ملغي"],
          "مؤكد": ["حضر", "لم يحضر", "ملغي"],
          "حضر": [],
          "لم يحضر": [],
          "ملغي": []
        };
        if (!Object.prototype.hasOwnProperty.call(transitions, status)) throw new Error("حالة موعد العيادة غير صحيحة.");
        const previousStatus = String(previousRecord?.status || "جديد");
        if (previousRecord && status !== previousStatus && !(transitions[previousStatus] || []).includes(status)) {
          throw new Error("لا يمكن إعادة فتح موعد تم إنهاؤه أو إلغاؤه.");
        }
        record.status = status;
      }
      if (systemKey === "clinic" && ["module-05","module-06"].includes(moduleKey)) {
        const patient = String(record.patient || "").trim();
        const doctor = String(record.doctor || "").trim();
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === patient)) {
          throw new Error("المريض غير مسجل في ملفات العيادة.");
        }
        const doctorRecord = relatedRows("module-03").find((row) => String(row.name || "").trim() === doctor);
        if (!doctorRecord || String(doctorRecord.status || "نشط") === "غير نشط") {
          throw new Error("الطبيب غير مسجل أو غير نشط.");
        }
        if (!validDate(record.date)) throw new Error("تاريخ الكشف أو الروشتة غير صحيح.");
        if (moduleKey === "module-05" && (!String(record.diagnosis || "").trim() || !String(record.treatment || "").trim())) {
          throw new Error("التشخيص وخطة العلاج مطلوبان لحفظ الكشف.");
        }
        if (moduleKey === "module-06" && (!String(record.medicine || "").trim() || !String(record.dose || "").trim() || !String(record.duration || "").trim())) {
          throw new Error("اسم الدواء والجرعة والمدة مطلوبة لحفظ الروشتة.");
        }
      }
      if (systemKey === "clinic" && moduleKey === "module-07") {
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === String(record.patient || "").trim())) {
          throw new Error("المريض غير مسجل في ملفات العيادة.");
        }
        if (!String(record.testName || "").trim() || !validDate(record.requestedAt)) {
          throw new Error("اسم التحليل أو الأشعة وتاريخ الطلب مطلوبان بشكل صحيح.");
        }
        const status = String(record.status || previousRecord?.status || "مطلوب");
        const transitions: Record<string, string[]> = {
          "مطلوب": ["قيد التنفيذ"],
          "قيد التنفيذ": ["جاهز"],
          "جاهز": ["تم التسليم"],
          "تم التسليم": []
        };
        if (!Object.prototype.hasOwnProperty.call(transitions, status)) throw new Error("حالة طلب التحليل أو الأشعة غير صحيحة.");
        const previousStatus = String(previousRecord?.status || "مطلوب");
        if (previousRecord && status !== previousStatus && !(transitions[previousStatus] || []).includes(status)) {
          throw new Error("يجب إكمال خطوات التحليل أو الأشعة بالتسلسل ولا يمكن إعادة فتح نتيجة تم تسليمها.");
        }
        record.status = status;
      }
      if (systemKey === "clinic" && moduleKey === "module-09") {
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === String(record.patient || "").trim())) {
          throw new Error("المريض غير مسجل في ملفات العيادة.");
        }
        const coverage = Number(record.coverage);
        if (!Number.isFinite(coverage) || coverage < 0 || coverage > 100 || !validDate(record.expiry)) {
          throw new Error("نسبة التغطية يجب أن تكون بين صفر و100 وتاريخ انتهاء الوثيقة صحيحًا.");
        }
        record.status = String(record.expiry) < today() ? "منتهية" : String(record.status || "سارية");
        if (!["سارية", "منتهية", "موقوفة"].includes(String(record.status))) throw new Error("حالة وثيقة التأمين غير صحيحة.");
      }
      if (systemKey === "gym" && moduleKey === "module-05") {
        const memberNo = String(record.memberNo || "").trim();
        const date = String(record.date || "");
        if (!relatedRows("module-02").some((row) => String(row.memberNo || "").trim() === memberNo)) throw new Error("رقم العضوية غير مسجل في الجيم.");
        const activeSubscription = relatedRows("module-04").some((row) =>
          String(row.memberNo || "").trim() === memberNo && String(row.status || "") === "نشط" &&
          String(row.startDate || "") <= date && String(row.endDate || "") >= date
        );
        if (!activeSubscription) throw new Error("لا يمكن تسجيل الحضور دون اشتراك نشط يغطي هذا التاريخ.");
        if (!validDate(date)) throw new Error("تاريخ الحضور غير صحيح.");
      }
      if (systemKey === "salon" && moduleKey === "module-03") {
        const client = String(record.client || "").trim();
        const serviceName = String(record.service || "").trim();
        const employeeName = String(record.employee || "").trim();
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === client)) throw new Error("العميل غير مسجل في الصالون.");
        const service = relatedRows("module-05").find((row) => String(row.name || "").trim() === serviceName);
        if (!service) throw new Error("الخدمة غير مسجلة في قائمة خدمات الصالون.");
        const serviceDuration = Number(service.duration), servicePrice = Number(service.price);
        if (!Number.isFinite(serviceDuration) || serviceDuration <= 0 || !Number.isFinite(servicePrice) || servicePrice < 0) {
          throw new Error("مدة الخدمة أو سعرها غير صحيحين في قائمة الخدمات.");
        }
        if (rows.some((row) => String(row.id || "") !== String(record.id || "") &&
            String(row.bookingNo || "").trim().toLowerCase() === String(record.bookingNo || "").trim().toLowerCase())) {
          throw new Error("رقم الحجز مستخدم بالفعل.");
        }
        const employee = relatedRows("module-04").find((row) => String(row.name || "").trim() === employeeName && String(row.status || "نشط") !== "غير نشط");
        if (!employee) throw new Error("الحلاق غير مسجل أو غير نشط.");
        const start = timeMinutes(record.time), duration = Math.max(1, Number(service.duration || 30));
        if (!validDate(record.date) || start < 0 || !Number.isFinite(duration)) throw new Error("تاريخ أو وقت الحجز غير صحيح.");
        const overlap = rows.some((row) => String(row.id) !== String(record.id) && String(row.status || "") !== "ملغي" &&
          String(row.employee || "").trim() === employeeName && String(row.date || "") === String(record.date || "") &&
          (() => {
            const otherService = relatedRows("module-05").find((entry) => String(entry.name || "").trim() === String(row.service || "").trim());
            const otherStart = timeMinutes(row.time);
            const otherDuration = Math.max(1, Number(otherService?.duration || 30));
            return otherStart >= 0 && start < otherStart + otherDuration && otherStart < start + duration;
          })());
        if (overlap) throw new Error("يوجد حجز آخر متداخل مع وقت الحلاق.");
        record.servicePrice = Math.round(servicePrice * 100) / 100;
        record.serviceDuration = serviceDuration;
        const status = String(record.status || previousRecord?.status || "محجوز");
        const transitions: Record<string, string[]> = {
          "محجوز": ["مؤكد", "ملغي"],
          "مؤكد": ["تم", "لم يحضر", "ملغي"],
          "تم": [],
          "لم يحضر": [],
          "ملغي": []
        };
        if (!Object.prototype.hasOwnProperty.call(transitions, status)) throw new Error("حالة حجز الصالون غير صحيحة.");
        const previousStatus = String(previousRecord?.status || "محجوز");
        if (previousRecord && status !== previousStatus && !(transitions[previousStatus] || []).includes(status)) {
          throw new Error("لا يمكن إعادة فتح حجز صالون منتهي أو ملغي.");
        }
        record.status = status;
      }
      if (systemKey === "salon" && moduleKey === "module-06") {
        const ticketNo = String(record.ticketNo || "").trim();
        const bookingNo = String(record.bookingNo || "").trim();
        const client = String(record.client || "").trim();
        const serviceName = String(record.service || "").trim();
        const joinedAt = String(record.joinedAt || "");
        if (rows.some((row) => String(row.id || "") !== String(record.id || "") &&
            String(row.ticketNo || "").trim().toLowerCase() === ticketNo.toLowerCase())) {
          throw new Error("رقم الدور مستخدم بالفعل.");
        }
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === client) ||
            !relatedRows("module-05").some((row) => String(row.name || "").trim() === serviceName)) {
          throw new Error("اختر عميلًا وخدمة مسجلين في الصالون.");
        }
        if (bookingNo) {
          const booking = relatedRows("module-03").find((row) => String(row.bookingNo || "").trim().toLowerCase() === bookingNo.toLowerCase());
          if (!booking) throw new Error("رقم الحجز غير موجود في مواعيد الصالون.");
          if (String(booking.status || "") === "ملغي" || String(booking.status || "") === "لم يحضر" || String(booking.status || "") === "تم") {
            throw new Error("لا يمكن إدخال حجز ملغي أو منتهي إلى طابور الخدمة.");
          }
          if (String(booking.client || "").trim() !== client || String(booking.service || "").trim() !== serviceName) {
            throw new Error("العميل أو الخدمة في الطابور لا يطابق الحجز الأصلي.");
          }
        }
        if (timeMinutes(joinedAt) < 0 || !["منتظر", "جاري", "انتهى", "ملغي"].includes(String(record.status || "منتظر"))) {
          throw new Error("وقت الانضمام أو حالة الدور غير صحيحة.");
        }
        record.status = String(record.status || "منتظر");
      }
      if (systemKey === "salon" && moduleKey === "module-07") {
        const employeeName = String(record.employee || "").trim();
        const period = String(record.period || "");
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error("فترة العمولة يجب أن تكون بالشكل سنة-شهر.");
        const employee = relatedRows("module-04").find((row) => String(row.name || "").trim() === employeeName);
        if (!employee || String(employee.status || "نشط") === "غير نشط") throw new Error("الموظف غير مسجل أو غير نشط في الصالون.");
        if (rows.some((row) => String(row.id || "") !== String(record.id || "") &&
            String(row.employee || "").trim() === employeeName && String(row.period || "") === period)) {
          throw new Error("تم احتساب عمولة هذا الموظف لهذه الفترة بالفعل.");
        }
        const start = period + "-01";
        const [year, month] = period.split("-").map(Number);
        const end = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
        const completedBookings = relatedRows("module-03").filter((row) =>
          String(row.employee || "").trim() === employeeName && String(row.status || "") === "تم" &&
          String(row.date || "") >= start && String(row.date || "") < end
        );
        const sales = completedBookings.reduce((sum, row) => {
          const service = relatedRows("module-05").find((item) => String(item.name || "").trim() === String(row.service || "").trim());
          const unitPrice = Number(row.servicePrice ?? service?.price ?? 0);
          return sum + (Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : 0);
        }, 0);
        const rate = Number(employee.commissionRate || 0);
        record.sales = Math.round(sales * 100) / 100;
        record.rate = rate;
        record.commission = Math.round(sales * rate) / 100;
      }
      if (systemKey === "salon" && moduleKey === "module-08") {
        const visits = Number(record.visits), price = Number(record.price), validDays = Number(record.validDays);
        if (!Number.isInteger(visits) || visits <= 0 || !Number.isFinite(price) || price < 0 ||
            !Number.isInteger(validDays) || validDays <= 0) {
          throw new Error("عدد الزيارات والصلاحية يجب أن يكونا أعدادًا صحيحة موجبة، والسعر غير سالب.");
        }
      }
      if (systemKey === "salon" && moduleKey === "module-09") {
        const amount = Number(record.amount);
        if (!validDate(record.date) || !["بيع", "مصروف"].includes(String(record.type || "")) ||
            !Number.isFinite(amount) || amount <= 0) {
          throw new Error("راجع تاريخ ونوع وقيمة حركة الصالون.");
        }
      }
      if (systemKey === "driving-school" && moduleKey === "module-05") {
        const trainee = String(record.trainee || "").trim();
        const instructor = String(record.instructor || "").trim();
        const vehicle = String(record.vehicle || "").trim();
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === trainee)) throw new Error("المتدرب غير مسجل في المدرسة.");
        const instructorRecord = relatedRows("module-03").find((row) => String(row.name || "").trim() === instructor && String(row.status || "متاح") !== "غير نشط");
        if (!instructorRecord) throw new Error("المدرب غير مسجل أو غير نشط.");
        const vehicleRecord = relatedRows("module-04").find((row) => String(row.vehicle || row.plateNo || "").trim() === vehicle);
        if (!vehicleRecord || !["جاهزة","متاحة"].includes(String(vehicleRecord.status || ""))) throw new Error("المركبة غير مسجلة أو غير جاهزة للتدريب.");
        const start = timeMinutes(record.startTime), end = timeMinutes(record.endTime);
        if (!validDate(record.lessonDate) || start < 0 || end <= start) throw new Error("تاريخ الدرس أو فترة الوقت غير صحيحة.");
        const overlap = rows.some((row) => String(row.id) !== String(record.id) && String(row.status || "") !== "ملغي" &&
          String(row.lessonDate || "") === String(record.lessonDate || "") &&
          (String(row.instructor || "").trim() === instructor || String(row.vehicle || "").trim() === vehicle) &&
          (() => { const otherStart = timeMinutes(row.startTime), otherEnd = timeMinutes(row.endTime); return otherStart >= 0 && otherEnd > otherStart && start < otherEnd && otherStart < end; })());
        if (overlap) throw new Error("يوجد درس آخر متداخل للمدرب أو المركبة في نفس الموعد.");
      }
      if (systemKey === "salon" && moduleKey === "module-04") {
        const rate = Number(record.commissionRate || 0);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100 ||
            !["نشط", "غير نشط"].includes(String(record.status || "نشط"))) {
          throw new Error("راجع نسبة عمولة الموظف وحالته.");
        }
      }
      if (systemKey === "salon" && moduleKey === "module-05") {
        const duration = Number(record.duration), price = Number(record.price);
        if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(price) || price < 0) {
          throw new Error("مدة الخدمة يجب أن تكون أكبر من صفر وسعرها لا يمكن أن يكون سالبًا.");
        }
      }
      if (systemKey === "driving-school" && moduleKey === "module-02") {
        const traineeNo = String(record.traineeNo || "").trim();
        const nationalId = String(record.nationalId || "").trim();
        if (!traineeNo || !nationalId || !validDate(record.registrationDate)) {
          throw new Error("رقم المتدرب والهوية وتاريخ التسجيل مطلوبة.");
        }
        if (!["مسجل", "قيد التدريب", "مكتمل"].includes(String(record.status || "مسجل"))) {
          throw new Error("حالة المتدرب غير صحيحة.");
        }
      }
      if (systemKey === "driving-school" && moduleKey === "module-05") {
        const trainee = String(record.trainee || "").trim();
        const instructor = String(record.instructor || "").trim();
        const vehicle = String(record.vehicle || "").trim();
        const lessonNo = String(record.lessonNo || "").trim();
        const start = timeMinutes(record.startTime), end = timeMinutes(record.endTime);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === trainee)) {
          throw new Error("المتدرب غير مسجل في المدرسة.");
        }
        if (!relatedRows("module-03").some((row) => String(row.name || "").trim() === instructor && String(row.status || "متاح") !== "غير نشط")) {
          throw new Error("المدرب غير مسجل أو غير نشط.");
        }
        const vehicleRecord = relatedRows("module-04").find((row) => String(row.vehicle || row.plateNo || "").trim() === vehicle);
        if (!vehicleRecord || !["جاهزة","متاحة"].includes(String(vehicleRecord.status || ""))) {
          throw new Error("المركبة غير مسجلة أو غير جاهزة للتدريب.");
        }
        if (!relatedRows("module-06").some((row) => String(row.lessonNo || "").trim() === lessonNo)) {
          throw new Error("رقم الدرس غير موجود في المنهج التدريبي.");
        }
        const hours = Number(record.hours);
        if (!validDate(record.lessonDate) || start < 0 || end <= start || !Number.isFinite(hours) || hours <= 0) {
          throw new Error("راجع تاريخ الدرس وفترة الوقت وعدد الساعات.");
        }
        const overlap = rows.some((row) => String(row.id) !== String(record.id) && String(row.status || "") !== "ملغي" &&
          String(row.lessonDate || "") === String(record.lessonDate || "") &&
          (String(row.instructor || "").trim() === instructor || String(row.vehicle || "").trim() === vehicle) &&
          (() => { const otherStart = timeMinutes(row.startTime), otherEnd = timeMinutes(row.endTime); return otherStart >= 0 && otherEnd > otherStart && start < otherEnd && otherStart < end; })());
        if (overlap) throw new Error("يوجد درس آخر متداخل للمدرب أو المركبة في نفس الموعد.");
      }
      if (systemKey === "driving-school" && moduleKey === "module-06") {
        const lessonNo = String(record.lessonNo || "").trim();
        const duration = Number(record.duration);
        if (!Number.isFinite(duration) || duration <= 0 || !String(record.title || "").trim() || !String(record.content || "").trim()) {
          throw new Error("رقم الدرس وعنوانه ومحتواه ومدته مطلوبة.");
        }
        if (rows.some((row) => String(row.id) !== String(record.id) && String(row.lessonNo || "").trim().toLowerCase() === lessonNo.toLowerCase())) {
          throw new Error("رقم الدرس مسجل بالفعل.");
        }
      }
      if (systemKey === "driving-school" && moduleKey === "module-07") {
        const trainee = String(record.trainee || "").trim();
        const instructor = String(record.instructor || "").trim();
        const lessonNo = String(record.lessonNo || "").trim();
        const lessonDate = String(record.lessonDate || "");
        const hours = Number(record.hours);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === trainee)) {
          throw new Error("المتدرب غير مسجل في المدرسة.");
        }
        const lesson = relatedRows("module-05").find((row) =>
          String(row.trainee || "").trim() === trainee &&
          String(row.instructor || "").trim() === instructor &&
          String(row.lessonNo || "").trim() === lessonNo &&
          String(row.lessonDate || "") === lessonDate
        );
        if (!lesson) throw new Error("لا يوجد درس مجدول لهذا المتدرب والمدرب ورقم الدرس في التاريخ المحدد.");
        if (!validDate(lessonDate) || !Number.isFinite(hours) || hours <= 0 || hours > Number(lesson.hours || 0)) {
          throw new Error("ساعات الحضور يجب أن تكون أكبر من صفر وألا تتجاوز ساعات الدرس المجدول.");
        }
        if (!["حضر", "غاب", "اعتذر"].includes(String(record.attendance || ""))) {
          throw new Error("حالة الحضور غير صحيحة.");
        }
      }
      if (systemKey === "driving-school" && moduleKey === "module-08") {
        const trainee = String(record.trainee || "").trim();
        const score = Number(record.score);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === trainee)) {
          throw new Error("المتدرب غير مسجل في المدرسة.");
        }
        if (!validDate(record.examDate) || !["نظري", "عملي"].includes(String(record.examType || "")) ||
            !Number.isFinite(score) || score < 0 || score > 100 ||
            !["ناجح", "راسب", "لم يحضر"].includes(String(record.result || ""))) {
          throw new Error("راجع تاريخ الاختبار ونوعه والدرجة والنتيجة.");
        }
      }
      if (systemKey === "driving-school" && moduleKey === "module-09") {
        const trainee = String(record.trainee || "").trim();
        const amount = Number(record.amount), paid = Number(record.paid);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === trainee)) {
          throw new Error("المتدرب غير مسجل في المدرسة.");
        }
        if (!validDate(record.date) || !Number.isFinite(amount) || amount <= 0 ||
            !Number.isFinite(paid) || paid < 0 || paid > amount) {
          throw new Error("راجع تاريخ الرسوم وقيمتها والمبلغ المدفوع.");
        }
      }
      if (systemKey === "law-office" && moduleKey === "module-03") {
        const client = String(record.client || "").trim();
        const court = String(record.court || "").trim();
        const lawyer = String(record.lawyer || "").trim();
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === client)) {
          throw new Error("الموكل غير مسجل في دليل عملاء المكتب.");
        }
        if (!relatedRows("module-04").some((row) => String(row.name || "").trim() === court)) {
          throw new Error("المحكمة أو الدائرة غير مسجلة في دليل المحاكم.");
        }
        if (!relatedRows("module-07").some((row) => String(row.name || "").trim() === lawyer)) {
          throw new Error("المحامي المسؤول غير مسجل ضمن فريق المكتب.");
        }
        if (!validDate(record.filingDate)) throw new Error("تاريخ قيد القضية غير صحيح.");
        if (!["جديدة", "منظورة", "مؤجلة", "محكوم", "مغلقة"].includes(String(record.status || "جديدة"))) {
          throw new Error("حالة القضية غير صحيحة.");
        }
      }
      if (systemKey === "law-office" && moduleKey === "module-04") {
        if (!String(record.name || "").trim() || !String(record.circuit || "").trim()) {
          throw new Error("اسم المحكمة والدائرة مطلوبان.");
        }
      }
      if (systemKey === "law-office" && moduleKey === "module-05") {
        const caseNo = String(record.caseNo || "").trim();
        const caseRecord = relatedRows("module-03").find((row) => String(row.caseNo || "").trim() === caseNo);
        if (!caseRecord) throw new Error("رقم القضية غير مسجل في ملفات المكتب.");
        if (!relatedRows("module-04").some((row) => String(row.name || "").trim() === String(record.court || "").trim())) {
          throw new Error("المحكمة المحددة غير مسجلة في دليل المحاكم.");
        }
        if (String(caseRecord.court || "").trim() && String(caseRecord.court || "").trim() !== String(record.court || "").trim()) {
          throw new Error("المحكمة في الجلسة لا تطابق المحكمة المسجلة في ملف القضية.");
        }
        if (!validDate(record.sessionDate) || timeMinutes(record.sessionTime) < 0) throw new Error("تاريخ أو وقت الجلسة غير صحيح.");
      }
      if (systemKey === "law-office" && moduleKey === "module-06") {
        const caseNo = String(record.caseNo || "").trim();
        if (!relatedRows("module-03").some((row) => String(row.caseNo || "").trim() === caseNo)) {
          throw new Error("رقم القضية غير مسجل في ملفات المكتب.");
        }
        if (!relatedRows("module-07").some((row) => String(row.name || "").trim() === String(record.assignedTo || "").trim())) {
          throw new Error("المسؤول عن المهمة غير مسجل ضمن فريق المكتب.");
        }
        if (!validDate(record.dueDate) || !["عادية", "عالية", "عاجلة"].includes(String(record.priority || "عادية")) ||
            !["جديدة", "قيد التنفيذ", "مكتملة"].includes(String(record.status || "جديدة"))) {
          throw new Error("راجع موعد المهمة والأولوية والحالة.");
        }
      }
      if (systemKey === "law-office" && moduleKey === "module-08") {
        if (!relatedRows("module-03").some((row) => String(row.caseNo || "").trim() === String(record.caseNo || "").trim())) {
          throw new Error("رقم القضية غير مسجل في ملفات المكتب.");
        }
        if (!validDate(record.date) || !String(record.description || "").trim()) {
          throw new Error("تاريخ المستند ووصفه مطلوبان بشكل صحيح.");
        }
      }
      if (systemKey === "gym" && moduleKey === "module-04") {
        const memberNo = String(record.memberNo || "").trim();
        const planName = String(record.plan || "").trim();
        const startDate = String(record.startDate || "");
        const endDate = String(record.endDate || "");
        const amount = Number(record.amount);
        if (!relatedRows("module-02").some((row) => String(row.memberNo || "").trim() === memberNo)) {
          throw new Error("رقم العضوية غير مسجل في الجيم.");
        }
        if (!relatedRows("module-03").some((row) => String(row.name || "").trim() === planName)) {
          throw new Error("الباقة المحددة غير مسجلة في أسعار الجيم.");
        }
        if (!validDate(startDate) || !validDate(endDate) || endDate < startDate || !Number.isFinite(amount) || amount <= 0) {
          throw new Error("راجع تاريخ بداية ونهاية الاشتراك وقيمته.");
        }
        const activeOverlap = relatedRows("module-04").some((row) =>
          String(row.id || "") !== String(record.id || "") &&
          String(row.memberNo || "").trim() === memberNo &&
          String(row.status || "نشط") === "نشط" &&
          startDate <= String(row.endDate || "") && String(row.startDate || "") <= endDate
        );
        if (String(record.status || "نشط") === "نشط" && activeOverlap) {
          throw new Error("يوجد اشتراك نشط متداخل لهذا العضو في نفس الفترة.");
        }
        const status = String(record.status || previousRecord?.status || "نشط");
        if (!["نشط", "مجمد", "منتهي", "ملغي"].includes(status)) throw new Error("حالة اشتراك الجيم غير صحيحة.");
        const previousStatus = String(previousRecord?.status || "نشط");
        const allowedTransitions: Record<string, string[]> = {
          "نشط": ["مجمد", "منتهي", "ملغي"],
          "مجمد": ["نشط", "منتهي", "ملغي"],
          "منتهي": [],
          "ملغي": []
        };
        if (previousRecord && status !== previousStatus && !(allowedTransitions[previousStatus] || []).includes(status)) {
          throw new Error("لا يمكن إعادة فتح اشتراك منتهي أو ملغي؛ أنشئ اشتراكًا جديدًا.");
        }
        record.status = status;
      }
      if (systemKey === "real-estate" && moduleKey === "module-02") {
        if (!["سكني", "تجاري", "إداري", "أرض", "مصيفي"].includes(String(record.type || ""))) {
          throw new Error("نوع العقار غير صحيح.");
        }
        const area = Number(record.area || 0);
        if (!Number.isFinite(area) || area < 0) throw new Error("مساحة العقار لا يمكن أن تكون سالبة.");
        if (!["متاح", "مؤجر", "مباع", "تحت الإنشاء"].includes(String(record.status || "متاح"))) {
          throw new Error("حالة العقار غير صحيحة.");
        }
      }
      if (systemKey === "real-estate" && moduleKey === "module-04") {
        const property = String(record.property || "").trim();
        const customer = String(record.customer || "").trim();
        const contractType = String(record.contractType || "");
        const startDate = String(record.startDate || "");
        const endDate = String(record.endDate || "");
        const amount = Number(record.amount);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === property)) {
          throw new Error("العقار المحدد غير مسجل في سجل العقارات.");
        }
        if (!relatedRows("module-03").some((row) => String(row.customer || row.owner || row.name || "").trim() === customer)) {
          throw new Error("العميل أو المستأجر غير مسجل في بيانات العملاء والملاك.");
        }
        if (!["إيجار", "بيع"].includes(contractType) || !validDate(startDate) || !validDate(endDate) ||
            endDate < startDate || !Number.isFinite(amount) || amount <= 0) {
          throw new Error("راجع نوع العقد وتواريخ السريان وقيمة العقد.");
        }
        const overlaps = relatedRows("module-04").some((row) =>
          String(row.id || "") !== String(record.id || "") &&
          String(row.property || "").trim() === property &&
          String(row.unit || "").trim() === String(record.unit || "").trim() &&
          startDate <= String(row.endDate || "") && String(row.startDate || "") <= endDate
        );
        if (overlaps) throw new Error("توجد فترة عقد متداخلة للعقار والوحدة نفسيهما.");
      }
      if (systemKey === "real-estate" && moduleKey === "module-06") {
        const broker = String(record.broker || "").trim();
        const property = String(record.property || "").trim();
        const dealNo = String(record.dealNo || "").trim();
        const brokerRecord = relatedRows("module-03").find((row) =>
          String(row.name || row.owner || row.customer || "").trim() === broker &&
          String(row.role || "") === "وسيط"
        );
        if (!brokerRecord) throw new Error("الوسيط غير مسجل ضمن بيانات الوسطاء.");
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === property)) {
          throw new Error("العقار غير مسجل في سجل العقارات.");
        }
        if (!relatedRows("module-04").some((row) => String(row.contractNo || "").trim() === dealNo)) {
          throw new Error("رقم الصفقة لا يرتبط بعقد عقاري مسجل.");
        }
        const rate = Number(record.rate), amount = Number(record.amount);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100 || !Number.isFinite(amount) || amount <= 0) {
          throw new Error("نسبة العمولة يجب أن تكون بين صفر و100 وقيمة العمولة أكبر من صفر.");
        }
        if (!["مستحقة", "مدفوعة"].includes(String(record.status || "مستحقة"))) throw new Error("حالة العمولة غير صحيحة.");
        record.status = String(record.status || "مستحقة");
      }
      if (systemKey === "real-estate" && moduleKey === "module-07") {
        const property = String(record.property || "").trim();
        const cost = Number(record.cost), paid = Number(record.paid || 0);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === property)) {
          throw new Error("العقار المحدد غير مسجل في سجل العقارات.");
        }
        if (!validDate(record.requestDate) || !Number.isFinite(cost) || cost < 0 ||
            !Number.isFinite(paid) || paid < 0 || paid > cost) {
          throw new Error("راجع تاريخ بلاغ الصيانة والتكلفة والمبلغ المدفوع.");
        }
        if (!["جديد", "قيد التنفيذ", "مكتمل"].includes(String(record.status || "جديد"))) {
          throw new Error("حالة طلب الصيانة غير صحيحة.");
        }
        record.status = String(record.status || "جديد");
      }
      if (systemKey === "real-estate" && moduleKey === "module-08") {
        const property = String(record.property || "").trim();
        const amount = Number(record.amount);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === property)) {
          throw new Error("العقار المحدد غير مسجل في سجل العقارات.");
        }
        if (!validDate(record.date) || !["إيراد", "مصروف"].includes(String(record.type || "")) ||
            !Number.isFinite(amount) || amount <= 0) {
          throw new Error("راجع تاريخ ونوع وقيمة الحركة العقارية.");
        }
      }
      if (systemKey === "real-estate" && moduleKey === "module-09") {
        const property = String(record.property || "").trim();
        const issueDate = String(record.issueDate || "");
        const expiryDate = String(record.expiryDate || "");
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === property)) {
          throw new Error("العقار المحدد غير مسجل في سجل العقارات.");
        }
        if (!validDate(issueDate) || expiryDate && (!validDate(expiryDate) || expiryDate < issueDate)) {
          throw new Error("تاريخ إصدار أو انتهاء المستند غير صحيح.");
        }
      }
      if (systemKey === "real-estate" && moduleKey === "module-05") {
        const contractNo = String(record.contractNo || "").trim();
        const contract = relatedRows("module-04").find((row) => String(row.contractNo || "").trim() === contractNo);
        const amount = Number(record.amount), paid = Number(record.paid);
        if (!contract) throw new Error("رقم العقد غير موجود؛ سجل العقد أولًا.");
        if (String(record.customer || "").trim() !== String(contract.customer || "").trim()) {
          throw new Error("اسم العميل في القسط لا يطابق العميل المسجل في العقد.");
        }
        if (!validDate(record.dueDate) || !Number.isFinite(amount) || amount <= 0 ||
            !Number.isFinite(paid) || paid < 0 || paid > amount) {
          throw new Error("راجع تاريخ استحقاق القسط وقيمته والمبلغ المحصل.");
        }
        const installments = relatedRows("module-05").filter((row) =>
          String(row.id || "") !== String(record.id || "") && String(row.contractNo || "").trim() === contractNo
        );
        const scheduledTotal = installments.reduce((sum, row) => sum + Number(row.amount || 0), amount);
        if (scheduledTotal > Number(contract.amount || 0) + 0.000001) {
          throw new Error("إجمالي الأقساط يتجاوز قيمة العقد.");
        }
        record.status = paid >= amount ? "مدفوع" : paid > 0 ? "مدفوع جزئيًا" : String(record.dueDate) < today() ? "متأخر" : "مستحق";
      }
      if (systemKey === "law-office" && moduleKey === "module-03") {
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === String(record.client || "").trim())) {
          throw new Error("الموكل غير مسجل في دليل عملاء المكتب.");
        }
        if (!validDate(record.filingDate)) throw new Error("تاريخ قيد القضية غير صحيح.");
      }
      if (systemKey === "law-office" && moduleKey === "module-09") {
        const caseNo = String(record.caseNo || "").trim();
        const caseRecord = relatedRows("module-03").find((row) => String(row.caseNo || "").trim() === caseNo);
        const amount = Number(record.amount), paid = Number(record.paid);
        if (!caseRecord) throw new Error("رقم القضية غير مسجل في ملفات المكتب.");
        if (String(record.client || "").trim() !== String(caseRecord.client || "").trim()) {
          throw new Error("الموكل في الحركة المالية لا يطابق الموكل المسجل في القضية.");
        }
        if (!validDate(record.date) || !["أتعاب", "مصروف"].includes(String(record.type || "")) ||
            !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(paid) || paid < 0 || paid > amount) {
          throw new Error("راجع نوع الحركة وتاريخها وقيمتها والمبلغ المدفوع.");
        }
      }
      if (systemKey === "clinic" && moduleKey === "module-08") {
        const patient = String(record.patient || "").trim();
        const total = Number(record.total), paid = Number(record.paid);
        if (!relatedRows("module-02").some((row) => String(row.name || "").trim() === patient)) {
          throw new Error("المريض غير مسجل في ملفات العيادة.");
        }
        if (!validDate(record.date) || !Number.isFinite(total) || total <= 0 ||
            !Number.isFinite(paid) || paid < 0 || paid > total) {
          throw new Error("راجع تاريخ الفاتورة وإجماليها والمبلغ المحصل.");
        }
      }
      if (systemKey === "pharmacy" && moduleKey === "module-04") {
        const expiry = String(record.expiry || "");
        const parsed = Date.parse(expiry + "T00:00:00Z");
        const validExpiry = expiry.length === 10 && expiry[4] === "-" && expiry[7] === "-" &&
          Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === expiry;
        if (!validExpiry || expiry < today()) throw new Error("تاريخ صلاحية التشغيلة غير صحيح أو منتهي.");
      }
      if (systemKey === "driving-school" && moduleKey === "module-10") {
        const certificateNo = String(record.certificateNo || "").trim();
        const trainee = String(record.trainee || "").trim();
        const program = String(record.program || "").trim();
        const completionDate = String(record.completionDate || "");
        const issuedAt = String(record.issuedAt || "");
        const issuedBy = String(record.issuedBy || "").trim();
        const hours = Number(record.hours || 0);
        const isValidDate = (value: string) => {
          if (value.length !== 10 || value[4] !== "-" || value[7] !== "-") return false;
          const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7)), day = Number(value.slice(8, 10));
          const parsed = new Date(Date.UTC(year, month - 1, day));
          return Number.isInteger(year) && month >= 1 && month <= 12 && day >= 1 &&
            parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
        };
        if (!certificateNo || !trainee || !program || !issuedBy || !isValidDate(completionDate) || !isValidDate(issuedAt) ||
            issuedAt < completionDate || !Number.isFinite(hours) || hours <= 0) {
          throw new Error("تأكد من بيانات الشهادة وتواريخها وأن عدد ساعات التدريب أكبر من صفر.");
        }
        const traineeRecord = relatedRows("module-02").find((row) => String(row.name || "").trim() === trainee);
        if (!traineeRecord) throw new Error("المتدرب غير مسجل في المدرسة.");
        if (String(traineeRecord.nationalId || "").trim() !== String(record.nationalId || "").trim()) {
          throw new Error("رقم الهوية في الشهادة لا يطابق سجل المتدرب.");
        }
        if (String(traineeRecord.status || "") !== "مكتمل") {
          throw new Error("لا تصدر شهادة قبل إكمال حالة تدريب المتدرب.");
        }
        if (!relatedRows("module-06").some((row) => String(row.title || "").trim() === program)) {
          throw new Error("برنامج الشهادة غير موجود ضمن المناهج التدريبية المسجلة.");
        }
        if (!relatedRows("module-03").some((row) => String(row.name || "").trim() === String(record.instructor || "").trim())) {
          throw new Error("المدرب المذكور في الشهادة غير مسجل بالمدرسة.");
        }
        const passedExamTypes = new Set(relatedRows("module-08").filter((row) =>
          String(row.trainee || "").trim() === trainee && String(row.result || "") === "ناجح"
        ).map((row) => String(row.examType || "")));
        if (!passedExamTypes.has("نظري") || !passedExamTypes.has("عملي")) {
          throw new Error("يشترط اجتياز الاختبار النظري والاختبار العملي قبل إصدار الشهادة.");
        }
        const attendedHours = relatedRows("module-07").filter((row) =>
          String(row.trainee || "").trim() === trainee &&
          String(row.instructor || "").trim() === String(record.instructor || "").trim() &&
          String(row.attendance || "") === "حضر" &&
          String(row.lessonDate || "") <= completionDate
        ).reduce((sum, row) => sum + Number(row.hours || 0), 0);
        if (hours > attendedHours) throw new Error("ساعات الشهادة تتجاوز ساعات الحضور الفعلية المسجلة.");
        if (rows.some((row) => String(row.id) !== String(record.id) && String(row.certificateNo || "").trim().toLowerCase() === certificateNo.toLowerCase())) {
          throw new Error("رقم الشهادة مسجل بالفعل. استخدم رقمًا فريدًا.");
        }
        record.certificateNo = certificateNo;
        record.trainee = trainee;
        record.program = program;
        record.issuedBy = issuedBy;
        record.hours = hours;
      }
      if (systemKey === "computer-shop" && moduleKey === "module-04") {
        const serial = String(record.serial || "").trim();
        const itemCode = String(record.itemCode || "").trim();
        const stockItem = relatedRows("module-05").find((row) =>
          [row.itemCode, row.code, row.barcode].some((value) => String(value || "").trim().toLowerCase() === itemCode.toLowerCase())
        );
        const purchaseDate = String(record.purchaseDate || "");
        const warrantyEnd = String(record.warrantyEnd || "");
        if (!stockItem) throw new Error("لا يمكن ربط الرقم التسلسلي بصنف غير مسجل في مخزون محل الكمبيوتر.");
        if (!serial || !validDate(purchaseDate) || warrantyEnd && (!validDate(warrantyEnd) || warrantyEnd < purchaseDate)) {
          throw new Error("راجع الرقم التسلسلي وتاريخ الشراء ونهاية الضمان.");
        }
        record.serial = serial;
        record.itemCode = String(stockItem.itemCode || stockItem.code || itemCode);
      }
      if (systemKey === "computer-shop" && moduleKey === "module-07") {
        const serial = String(record.serial || "").trim();
        const registeredSerial = relatedRows("module-04").find((row) => String(row.serial || "").trim() === serial);
        const start = String(record.warrantyStart || ""), end = String(record.warrantyEnd || "");
        if (!registeredSerial) throw new Error("الرقم التسلسلي غير مسجل في سجل الأجهزة.");
        if (!validDate(start) || !validDate(end) || end < start) throw new Error("راجع بداية الضمان ونهايته؛ يجب أن تكون النهاية بعد البداية.");
        const status = String(record.status || "ساري");
        if (!["ساري", "منتهي", "موقوف"].includes(status)) throw new Error("حالة الضمان غير صحيحة.");
        record.status = end < today() && status === "ساري" ? "منتهي" : status;
      }
      if (systemKey === "computer-shop" && moduleKey === "module-08") {
        const serial = String(record.serial || "").trim();
        if (!relatedRows("module-04").some((row) => String(row.serial || "").trim() === serial)) {
          throw new Error("الجهاز ذو الرقم التسلسلي غير مسجل في سجل الأجهزة.");
        }
        if (!validDate(record.receivedAt)) throw new Error("تاريخ استلام جهاز الصيانة غير صحيح.");
        const status = String(record.status || (previousRecord ? previousRecord.status : "مستلم"));
        const allowed: Record<string, string[]> = {
          "مستلم": ["قيد الفحص"],
          "قيد الفحص": ["قيد الإصلاح", "جاهز"],
          "قيد الإصلاح": ["جاهز"],
          "جاهز": ["تم التسليم"],
          "تم التسليم": []
        };
        if (!previousRecord && status !== "مستلم") throw new Error("يجب تسجيل طلب الصيانة أولًا بحالة مستلم.");
        if (previousRecord && status !== String(previousRecord.status || "مستلم") &&
            !(allowed[String(previousRecord.status || "مستلم")] || []).includes(status)) {
          throw new Error("انتقال حالة الصيانة غير مسموح؛ أكمل خطوات الفحص والإصلاح بالتسلسل.");
        }
        if (!Object.prototype.hasOwnProperty.call(allowed, status)) throw new Error("حالة طلب الصيانة غير صحيحة.");
        record.status = status;
      }
      if (systemKey === "spare-parts" && moduleKey === "module-04") {
        const partNo = String(record.partNo || "").trim().toLowerCase();
        const vehicle = String(record.vehicle || "").trim().toLowerCase();
        const model = String(record.model || "").trim().toLowerCase();
        const year = Number(record.year);
        const part = relatedRows("module-02").find((row) =>
          [row.partNo, row.code].some((value) => String(value || "").trim().toLowerCase() === partNo)
        );
        if (!part) throw new Error("رقم القطعة غير مسجل في دليل قطع الغيار.");
        if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) {
          throw new Error("سنة المركبة غير صحيحة.");
        }
        const modelRecord = relatedRows("module-03").find((row) =>
          String(row.brand || "").trim().toLowerCase() === vehicle &&
          String(row.model || "").trim().toLowerCase() === model
        );
        if (!modelRecord) throw new Error("الماركة والموديل غير مسجلين في دليل المركبات.");
        const yearFrom = Number(modelRecord.yearFrom || 0), yearTo = Number(modelRecord.yearTo || 9999);
        if (year < yearFrom || year > yearTo) throw new Error("سنة المركبة خارج نطاق سنوات الموديل المسجل.");
        record.partNo = String(part.partNo || part.code || record.partNo);
        record.vehicle = String(modelRecord.brand || record.vehicle);
        record.model = String(modelRecord.model || record.model);
        record.year = year;
      }
      const stockModuleKey = systemKey === "restaurant" ? "module-08" : systemKey === "pharmacy" ? "module-04" : (systemKey === "computer-shop" || systemKey === "spare-parts") ? "module-05" : "";
      const saleModuleKey = systemKey === "restaurant" ? "" : systemKey === "pharmacy" ? "module-03" : systemKey === "computer-shop" ? "module-06" : systemKey === "spare-parts" ? "module-07" : "";
      const purchaseModuleKey = systemKey === "restaurant" ? "module-07" : systemKey === "pharmacy" ? "module-06" : "";
      const returnModuleKey = systemKey === "pharmacy" ? "module-07" : systemKey === "spare-parts" ? "module-09" : systemKey === "computer-shop" ? "module-11" : "";
      if (systemKey === "computer-shop" && moduleKey === "module-06") {
        const transactionType = String(record.transactionType || "");
        if (!["بيع", "شراء"].includes(transactionType)) throw new Error("نوع حركة محل الكمبيوتر غير صحيح.");
        const itemCode = String(record.itemCode || "").trim();
        const invoiceNo = String(record.invoiceNo || "").trim();
        const quantity = Number(record.quantity);
        const unitPrice = Number(record.unitPrice);
        const paid = Number(record.paid ?? 0);
        const stockItem = relatedRows("module-05").find((row) =>
          [row.itemCode, row.code, row.barcode].some((value) => String(value || "").trim().toLowerCase() === itemCode.toLowerCase())
        );
        if (!stockItem) throw new Error("الصنف غير موجود في مخزون محل الكمبيوتر.");
        if (!invoiceNo || !Number.isFinite(quantity) || quantity <= 0 ||
            !Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error("راجع رقم الفاتورة وكود الصنف والكمية وسعر الوحدة.");
        }
        if (transactionType === "شراء" && !String(record.supplier || "").trim()) throw new Error("المورد مطلوب في حركة الشراء.");
        if (transactionType === "بيع" && !String(record.customer || "").trim()) throw new Error("العميل مطلوب في حركة البيع.");
        if (rows.some((row) => String(row.id || "") !== String(record.id || "") &&
            String(row.invoiceNo || "").trim().toLowerCase() === invoiceNo.toLowerCase())) {
          throw new Error("رقم فاتورة محل الكمبيوتر مستخدم بالفعل.");
        }
        const total = Math.round(quantity * unitPrice * 100) / 100;
        if (!Number.isFinite(paid) || paid < 0 || paid > total) throw new Error("المبلغ المدفوع يجب ألا يتجاوز إجمالي الحركة.");
        const status = String(record.status || "مكتملة");
        if (!["مكتملة", "معلقة"].includes(status)) throw new Error("حالة البيع أو الشراء غير صحيحة؛ استخدم شاشة المرتجعات لرد المبيعات.");
        record.status = status;
        record.total = total;
        record.paid = Math.round(paid * 100) / 100;
      }
      if (systemKey === "spare-parts" && moduleKey === "module-07") {
        const transactionType = String(record.transactionType || "");
        if (!["بيع", "شراء"].includes(transactionType)) throw new Error("نوع حركة قطع الغيار غير صحيح.");
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity);
        const unitPrice = Number(record.unitPrice);
        const paid = Number(record.paid ?? 0);
        const invoiceNo = String(record.invoiceNo || "").trim();
        if (!itemCode || !invoiceNo || !Number.isFinite(quantity) || quantity <= 0 ||
            !Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error("راجع رقم الفاتورة وكود القطعة والكمية وسعر الوحدة.");
        }
        if (transactionType === "شراء" && !String(record.supplier || "").trim()) throw new Error("المورد مطلوب في حركة الشراء.");
        if (transactionType === "بيع" && !String(record.customer || "").trim()) throw new Error("العميل مطلوب في حركة البيع.");
        if (rows.some((row) => String(row.id || "") !== String(record.id || "") &&
            String(row.invoiceNo || "").trim().toLowerCase() === invoiceNo.toLowerCase())) {
          throw new Error("رقم فاتورة حركة قطع الغيار مستخدم بالفعل.");
        }
        const total = Math.round(quantity * unitPrice * 100) / 100;
        if (!Number.isFinite(paid) || paid < 0 || paid > total) throw new Error("المبلغ المدفوع يجب أن يكون بين صفر وإجمالي الحركة.");
        record.total = total;
        record.paid = Math.round(paid * 100) / 100;
        if (transactionType === "بيع") {
          const returns = Array.isArray(system["module-09"]) ? system["module-09"] as Array<Record<string, unknown>> : [];
          const reserved = returns.filter((row) =>
            String(row.id || "") !== String(record.id || "") &&
            String(row.originalInvoice || "").trim().toLowerCase() === invoiceNo.toLowerCase() &&
            String(row.status || "") !== "مرفوض"
          ).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
          if (reserved > quantity) throw new Error("لا يمكن تقليل كمية البيع عن الكمية المرتجعة أو قيد المراجعة.");
        }
      }
      if (systemKey === "computer-shop" && moduleKey === "module-11") {
        const sales = relatedRows("module-06");
        const returnRows = relatedRows("module-11");
        const originalInvoiceNo = String(record.originalInvoice || "").trim();
        const original = sales.find((row) =>
          String(row.invoiceNo || "").trim().toLowerCase() === originalInvoiceNo.toLowerCase() &&
          String(row.transactionType || "") === "بيع" && String(row.status || "مكتملة") === "مكتملة"
        );
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity || 0);
        if (!originalInvoiceNo || !original) throw new Error("اختر فاتورة بيع مكتملة مسجلة قبل إنشاء المرتجع.");
        if (!itemCode || itemCode !== String(original.itemCode || "").trim()) throw new Error("الصنف المرتجع لا يطابق الصنف في فاتورة البيع الأصلية.");
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كمية مرتجع أكبر من صفر.");
        const reservedQuantity = returnRows.filter((row) =>
          String(row.id || "") !== String(record.id || "") &&
          String(row.originalInvoice || "").trim().toLowerCase() === originalInvoiceNo.toLowerCase() &&
          String(row.status || "") !== "مرفوض"
        ).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
        if (reservedQuantity + quantity > Number(original.quantity || 0)) throw new Error("كمية المرتجعات تتجاوز الكمية المباعة في الفاتورة الأصلية.");
        const unitPrice = Number(original.unitPrice || 0);
        if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error("سعر المرتجع غير صحيح.");
        const status = previousRecord ? String(record.status || previousRecord.status || "قيد المراجعة") : "قيد المراجعة";
        if (!["قيد المراجعة", "مقبول", "مرفوض"].includes(status)) throw new Error("حالة المرتجع غير صحيحة.");
        if (previousRecord && ["مقبول", "مرفوض"].includes(String(previousRecord.status || "")) && status !== String(previousRecord.status)) {
          throw new Error("لا يمكن إعادة فتح مرتجع تم اعتماد قراره أو رفضه؛ أنشئ حركة عكس مستقلة.");
        }
        record.status = status;
        record.unitPrice = unitPrice;
        record.amount = Math.round(quantity * unitPrice * 100) / 100;
      }
      if (systemKey === "spare-parts" && moduleKey === "module-09") {
        const sales = Array.isArray(system["module-07"]) ? system["module-07"] as Array<Record<string, unknown>> : [];
        const returnRows = Array.isArray(system["module-09"]) ? system["module-09"] as Array<Record<string, unknown>> : [];
        const originalInvoiceNo = String(record.originalInvoice || "").trim();
        const original = sales.find((row) =>
          String(row.invoiceNo || "").trim().toLowerCase() === originalInvoiceNo.toLowerCase() &&
          String(row.transactionType || "بيع") === "بيع"
        );
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity || 0);
        if (!originalInvoiceNo || !original) throw new Error("اختر فاتورة بيع أصلية مسجلة قبل اعتماد المرتجع.");
        if (!itemCode || itemCode !== String(original.itemCode || "").trim()) throw new Error("القطعة المرتجعة لا تطابق القطعة في فاتورة البيع الأصلية.");
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كمية مرتجع أكبر من صفر.");
        const reservedQuantity = returnRows.filter((row) =>
          String(row.id || "") !== String(record.id || "") &&
          String(row.originalInvoice || "").trim().toLowerCase() === originalInvoiceNo.toLowerCase() &&
          String(row.status || "") !== "مرفوض"
        ).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
        if (reservedQuantity + quantity > Number(original.quantity || 0)) throw new Error("كمية المرتجعات تتجاوز الكمية المباعة في الفاتورة الأصلية.");
        const unitPrice = Number(original.unitPrice || 0);
        if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error("سعر المرتجع غير صحيح.");
        const status = previousRecord ? String(record.status || previousRecord.status || "قيد المراجعة") : "قيد المراجعة";
        if (!["قيد المراجعة", "مقبول", "مرفوض"].includes(status)) throw new Error("حالة المرتجع غير صحيحة.");
        if (previousRecord && ["مقبول", "مرفوض"].includes(String(previousRecord.status || "")) && status !== String(previousRecord.status)) {
          throw new Error("لا يمكن إعادة فتح مرتجع تم اعتماد قراره أو رفضه؛ أنشئ حركة عكس مستقلة.");
        }
        record.status = status;
        record.unitPrice = unitPrice;
        record.amount = Math.round(quantity * unitPrice * 100) / 100;
        record.refundedAmount = status === "مقبول" ? record.amount : 0;
      }
      if (systemKey === "pharmacy" && moduleKey === "module-07") {
        const saleRows = Array.isArray(system["module-03"]) ? system["module-03"] as Array<Record<string, unknown>> : [];
        const returnRows = Array.isArray(system["module-07"]) ? system["module-07"] as Array<Record<string, unknown>> : [];
        const originalInvoiceNo = String(record.originalInvoice || "").trim();
        const original = saleRows.find((row) => String(row.invoiceNo || "").trim() === originalInvoiceNo);
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity || 0);
        if (!originalInvoiceNo || !original) throw new Error("اختر فاتورة بيع أصلية مسجلة قبل اعتماد المرتجع.");
        if (!itemCode || itemCode !== String(original.itemCode || "").trim()) throw new Error("الصنف المرتجع لا يطابق الصنف الموجود في فاتورة البيع الأصلية.");
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كمية مرتجع أكبر من صفر.");
        const reservedQuantity = returnRows.filter((row) =>
          row.id !== record.id && String(row.originalInvoice || "").trim() === originalInvoiceNo &&
          String(row.itemCode || "").trim() === itemCode && String(row.status || "") !== "مرفوض"
        ).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
        if (reservedQuantity + quantity > Number(original.quantity || 0)) throw new Error("كمية المرتجعات تتجاوز الكمية المباعة في الفاتورة الأصلية.");
        const unitPrice = Number(original.total !== undefined && Number(original.quantity) > 0 ? Number(original.total) / Number(original.quantity) : original.unitPrice || 0);
        if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error("سعر المرتجع غير صحيح.");
        const status = String(record.status || previousRecord?.status || "قيد المراجعة");
        if (!["قيد المراجعة", "مقبول", "مرفوض"].includes(status)) throw new Error("حالة المرتجع غير صحيحة.");
        if (previousRecord && ["مقبول", "مرفوض"].includes(String(previousRecord.status || "")) && status !== String(previousRecord.status)) {
          throw new Error("لا يمكن إعادة فتح مرتجع تم اعتماد قراره أو رفضه؛ أنشئ حركة عكس مستقلة.");
        }
        record.status = status;
        record.unitPrice = unitPrice;
        record.batchNo = String(original.batchNo || record.batchNo || "");
        record.amount = Math.round(quantity * unitPrice * 100) / 100;
      }
      if (systemKey === "pharmacy" && moduleKey === "module-03") {
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity || 0);
        const saleDate = String(record.date || today());
        const requestedBatch = String(record.batchNo || "").trim();
        const pharmacyBatches = Array.isArray(system["module-04"]) ? system["module-04"] as Array<Record<string, unknown>> : [];
        const candidates = pharmacyBatches.filter((batch) =>
          String(batch.itemCode || batch.code || batch.barcode || "").trim().toLowerCase() === itemCode.toLowerCase() &&
          (!requestedBatch || String(batch.batchNo || "").trim() === requestedBatch) &&
          String(batch.expiry || "") >= saleDate && Number(batch.quantity || 0) >= quantity
        ).sort((a, b) => String(a.expiry || "9999-12-31").localeCompare(String(b.expiry || "9999-12-31")));
        const selectedBatch = candidates[0];
        if (!itemCode || !Number.isFinite(quantity) || quantity <= 0 || !selectedBatch) {
          throw new Error("لا توجد تشغيلة صالحة وبكمية كافية لهذا الدواء. اختر تشغيلة غير منتهية وتحقق من المخزون.");
        }
        record.batchNo = String(selectedBatch.batchNo || "");
        record.itemName = String(selectedBatch.name || record.itemName || itemCode);
        const sellingPrice = Number(selectedBatch.sellingPrice ?? record.unitPrice ?? 0);
        const discount = Number(record.discount || 0);
        const gross = quantity * sellingPrice;
        if (!Number.isFinite(sellingPrice) || sellingPrice < 0 || !Number.isFinite(discount) || discount < 0 || discount > gross) {
          throw new Error("سعر البيع أو الخصم غير صحيح.");
        }
        record.unitPrice = sellingPrice;
        record.total = Math.round((gross - discount) * 100) / 100;
        record.paid = Number(record.total);
        record.balanceDue = 0;
      }
      if (systemKey === "pharmacy" && moduleKey === "module-03") {
        const returnRows = Array.isArray(system["module-07"]) ? system["module-07"] as Array<Record<string, unknown>> : [];
        const invoiceNo = String(record.invoiceNo || "").trim();
        const returnedQuantity = returnRows.filter((row) =>
          String(row.originalInvoice || "").trim() === invoiceNo && String(row.status || "") !== "مرفوض"
        ).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
        if (returnedQuantity > Number(record.quantity || 0)) throw new Error("لا يمكن تقليل كمية الفاتورة عن الكمية المرتجعة أو قيد المراجعة.");
      }
      const restaurantSale = systemKey === "restaurant" && (moduleKey === "module-04" || moduleKey === "module-05");
      const restaurantKitchen = systemKey === "restaurant" && moduleKey === "module-06";
      const stockRows = stockModuleKey && Array.isArray(system[stockModuleKey]) ? [...system[stockModuleKey]] : [];
      const adjustStock = (itemCode: string, delta: number, batchNo?: string) => {
        const stockIndex = stockRows.findIndex((item) =>
          [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim().toLowerCase() === itemCode.trim().toLowerCase()) &&
          (!batchNo || String(item.batchNo || "").trim() === batchNo)
        );
        if (stockIndex < 0) throw new Error("الخامة ذات الكود " + itemCode + " غير موجودة في مخزون المطعم. أضفها أولًا.");
        const currentQuantity = Number(stockRows[stockIndex].quantity || 0);
        const nextQuantity = currentQuantity + delta;
        if (!Number.isFinite(nextQuantity) || nextQuantity < -0.000001) throw new Error("الكمية المتاحة من الخامـة " + itemCode + " لا تكفي لإتمام الطلب.");
        stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Math.max(0, Math.round(nextQuantity * 1000000) / 1000000) };
      };
      if (systemKey === "pharmacy" && moduleKey === "module-06") {
        const itemCode = String(record.itemCode || "").trim();
        const batchNo = String(record.batchNo || "").trim();
        const quantity = Number(record.quantity || 0);
        const expiry = String(record.expiry || "");
        const unitCost = Number(record.unitCost || 0);
        const sellingPrice = Number(record.sellingPrice || 0);
        const drugRows = Array.isArray(system["module-02"]) ? system["module-02"] as Array<Record<string, unknown>> : [];
        const drug = drugRows.find((row) => String(row.code || "").trim().toLowerCase() === itemCode.toLowerCase());
        if (!drug) throw new Error("الدواء غير مسجل في دليل الأدوية.");
        const parsedExpiry = Date.parse(expiry + "T00:00:00Z");
        const validExpiry = expiry.length === 10 && expiry[4] === "-" && expiry[7] === "-" &&
          Number.isFinite(parsedExpiry) && new Date(parsedExpiry).toISOString().slice(0, 10) === expiry && expiry >= today();
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0 ||
          !Number.isFinite(sellingPrice) || sellingPrice < 0 || !validExpiry) {
          throw new Error("راجع كمية الشراء والتكلفة وسعر البيع وتاريخ صلاحية التشغيلة.");
        }
        const batch = stockRows.find((row) => String(row.itemCode || row.code || "").trim().toLowerCase() === itemCode.toLowerCase() &&
          String(row.batchNo || "").trim() === batchNo);
        if (batch && String(batch.expiry || "") !== expiry) throw new Error("تاريخ صلاحية التشغيلة لا يطابق التشغيلة المسجلة.");
        if (!batch) stockRows.unshift({
          id: "pharmacy-batch:" + String(record.id), code: itemCode, itemCode, name: String(drug.name || record.itemName || itemCode),
          batchNo, quantity: 0, expiry, purchasePrice: unitCost, sellingPrice
        });
        record.itemName = String(drug.name || record.itemName || itemCode);
        record.total = Math.round(quantity * unitCost * 100) / 100;
        const paid = Number(record.paid === undefined || String(record.paid).trim() === "" ? record.total : record.paid);
        if (!Number.isFinite(paid) || paid < 0 || paid > Number(record.total)) throw new Error("المبلغ المدفوع للمورد غير صحيح.");
        record.paid = Math.round(paid * 100) / 100;
      }
      if (systemKey === "pharmacy" && moduleKey === "module-04") {
        const quantity = Number(record.quantity || 0);
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error("كمية التشغيلة غير صحيحة.");
      }
      const isSaleModule = (candidate: string) => Boolean(saleModuleKey && candidate === saleModuleKey);
      const isStockIncreaseRecord = (candidate: string, row: Record<string, unknown>) => {
        if (purchaseModuleKey && candidate === purchaseModuleKey) return true;
        if (returnModuleKey && candidate === returnModuleKey) return String(row.status || "") === "مقبول";
        if ((systemKey === "computer-shop" || systemKey === "spare-parts") && candidate === saleModuleKey) {
          return String(row.transactionType || "بيع") === "شراء" && (systemKey !== "computer-shop" || String(row.status || "مكتملة") === "مكتملة");
        }
      };
      const isStockDecreaseRecord = (candidate: string, row: Record<string, unknown>) =>
        Boolean(saleModuleKey && candidate === saleModuleKey && !isStockIncreaseRecord(candidate, row) &&
          (systemKey !== "computer-shop" || String(row.status || "مكتملة") === "مكتملة"));
      if (restaurantSale) {
        const orderNo = String(record.orderNo || "").trim();
        if (!orderNo) throw new Error("رقم الطلب مطلوب.");
        const menuRows = Array.isArray(system["module-03"]) ? system["module-03"] as Array<Record<string, unknown>> : [];
        const submittedLines = Array.isArray(record.lines) ? record.lines as Array<Record<string, unknown>> : [{ itemCode: record.itemCode, quantity: record.quantity, unitPrice: record.unitPrice }];
        if (!submittedLines.length) throw new Error("أضف وجبة واحدة على الأقل إلى الطلب.");
        const normalizedLines = submittedLines.map((line) => {
          const menuCode = String(line.itemCode || "").trim();
          const quantity = Number(line.quantity || 0);
          const menuItem = menuRows.find((item) => String(item.itemCode || "").trim().toLowerCase() === menuCode.toLowerCase());
          if (!menuItem || String(menuItem.available || "نعم") === "لا") throw new Error("إحدى الوجبات غير موجودة في قائمة الطعام أو موقوفة.");
          // The saved menu is the pricing source of truth; ignore client-submitted prices.
          const unitPrice = Number(menuItem.unitPrice ?? 0);
          if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) throw new Error("راجع كود كل وجبة وكميتها وسعرها المسجل في قائمة الطعام.");
          return { itemCode: menuCode, itemName: String(menuItem.name || menuCode), quantity, unitPrice };
        });
        if (moduleKey === "module-04") {
          const tableNo = String(record.tableNo || "").trim();
          const tables = Array.isArray(system["module-02"]) ? system["module-02"] as Array<Record<string, unknown>> : [];
          const table = tables.find((entry) => String(entry.tableNo || "").trim() === tableNo);
          if (!tableNo || !table) throw new Error("اختر طاولة مسجلة في قسم الطاولات والصالات.");
          if (String(table.status || "") === "صيانة") throw new Error("هذه الطاولة تحت الصيانة ولا يمكن فتح طلب عليها.");
        }
        if (moduleKey === "module-05" && (!String(record.customer || "").trim() || !String(record.phone || "").trim() || !String(record.address || "").trim())) {
          throw new Error("اسم العميل والهاتف وعنوان التوصيل مطلوبة لطلب التوصيل.");
        }
        const discount = Number(record.discount || 0);
        const deliveryFee = moduleKey === "module-05" ? Number(record.deliveryFee || 0) : 0;
        const gross = normalizedLines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
        if (!Number.isFinite(discount) || discount < 0 || discount > gross || !Number.isFinite(deliveryFee) || deliveryFee < 0) {
          throw new Error("راجع الخصم ورسوم التوصيل.");
        }
        const total = Math.round((gross - discount + deliveryFee) * 100) / 100;
        const paid = Number(record.paid || 0);
        if (!Number.isFinite(paid) || paid < 0 || paid > total) throw new Error("المبلغ المدفوع يجب ألا يقل عن صفر أو يتجاوز إجمالي الطلب.");
        record.lines = normalizedLines;
        record.itemCode = normalizedLines[0].itemCode;
        record.itemName = normalizedLines.map((line) => line.itemName + " × " + line.quantity).join("، ");
        record.quantity = normalizedLines.reduce((sum, line) => sum + line.quantity, 0);
        record.unitPrice = normalizedLines[0].unitPrice;
        record.subtotal = gross;
        record.discount = discount;
        record.deliveryFee = deliveryFee;
        record.total = total;
        record.paid = paid;
        record.status = String(record.status || "جديد");
        const allowedStatuses = moduleKey === "module-05"
          ? ["جديد", "تم التأكيد", "قيد التجهيز", "خرج للتوصيل", "تم التسليم", "ملغي"]
          : ["جديد", "قيد التجهيز", "جاهز", "تم التسليم", "ملغي"];
        if (!allowedStatuses.includes(String(record.status))) throw new Error("حالة الطلب غير معروفة.");
        const orderConflict = [...(Array.isArray(system["module-04"]) ? system["module-04"] as Array<Record<string, unknown>> : []),
          ...(Array.isArray(system["module-05"]) ? system["module-05"] as Array<Record<string, unknown>> : [])]
          .some((row) => row.id !== record.id && String(row.orderNo || "").trim().toLowerCase() === orderNo.toLowerCase());
        if (orderConflict) throw new Error("رقم الطلب مسجل بالفعل. استخدم رقمًا مختلفًا.");
        const previousUse = previousRecord && Array.isArray(previousRecord._stockConsumption)
          ? previousRecord._stockConsumption as Array<{ itemCode?: string; quantity?: number }>
          : previousRecord ? [{ itemCode: String(previousRecord.itemCode || ""), quantity: Number(previousRecord.quantity || 0) }] : [];
        previousUse.forEach((part) => {
          const oldCode = String(part.itemCode || "").trim();
          const oldQuantity = Number(part.quantity || 0);
          if (oldCode && oldQuantity > 0) adjustStock(oldCode, oldQuantity);
        });
        const consumptionMap = new Map<string, number>();
        if (String(record.status || "جديد") !== "ملغي") {
          normalizedLines.forEach((line) => {
            const menuItem = menuRows.find((item) => String(item.itemCode || "").trim().toLowerCase() === line.itemCode.toLowerCase());
            const recipe = parseRestaurantRecipe(menuItem?.recipe);
            recipe.forEach((part) => {
              const key = part.itemCode.trim();
              consumptionMap.set(key, (consumptionMap.get(key) || 0) + part.quantity * line.quantity);
            });
          });
        }
        const consumption = [...consumptionMap.entries()].map(([itemCode, quantity]) => ({ itemCode, quantity: Math.round(quantity * 1000000) / 1000000 }));
        consumption.forEach((part) => adjustStock(part.itemCode, -part.quantity));
        record._stockConsumption = consumption;
      } else {
        const previousHasStock = Boolean(previousRecord && (isStockIncreaseRecord(moduleKey, previousRecord) || isStockDecreaseRecord(moduleKey, previousRecord)));
        const nextHasStock = isStockIncreaseRecord(moduleKey, record) || isStockDecreaseRecord(moduleKey, record);
        if (stockModuleKey && (previousHasStock || nextHasStock)) {
          if (previousRecord && previousHasStock) {
            const oldCode = String(previousRecord.itemCode || "");
            const oldQuantity = Number(previousRecord.quantity || 0);
            if (oldCode && oldQuantity > 0) adjustStock(oldCode, isStockIncreaseRecord(moduleKey, previousRecord) ? -oldQuantity : oldQuantity, systemKey === "pharmacy" ? String(previousRecord.batchNo || "") || undefined : undefined);
          }
          if (nextHasStock) {
            const itemCode = String(record.itemCode || "");
            const quantity = Number(record.quantity || 0);
            if (!itemCode || !Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كود الصنف وكمية صحيحة لحركة المخزون.");
            adjustStock(itemCode, isStockIncreaseRecord(moduleKey, record) ? quantity : -quantity, systemKey === "pharmacy" ? String(record.batchNo || "") || undefined : undefined);
          }
        }
      }
      let linkedRestaurantOrder: { moduleKey: string; rows: Array<Record<string, unknown>> } | null = null;
      if (restaurantKitchen) {
        const orderNo = String(record.orderNo || "").trim();
        const ticketStatus = String(record.status || "انتظار");
        if (!orderNo) throw new Error("رقم الطلب مطلوب لربط تذكرة المطبخ بالطلب.");
        const linkedOrderModule = ["module-04", "module-05"].find((key) => {
          const orderRows = Array.isArray(system[key]) ? system[key] as Array<Record<string, unknown>> : [];
          return orderRows.some((order) => String(order.id) === String(record.orderId || "") || String(order.orderNo || "").trim().toLowerCase() === orderNo.toLowerCase());
        });
        if (!linkedOrderModule) throw new Error("لا يوجد طلب مطعم مطابق لرقم الطلب المدخل.");
        const matchingOrder = (system[linkedOrderModule] as Array<Record<string, unknown>>).find((order) => String(order.id) === String(record.orderId || "") || String(order.orderNo || "").trim().toLowerCase() === orderNo.toLowerCase());
        const duplicateTicket = rows.find((ticket) => ticket.id !== record.id && String(ticket.orderId || "") === String(matchingOrder?.id || ""));
        if (duplicateTicket) throw new Error("يوجد بالفعل تذكرة مطبخ مرتبطة بهذا الطلب.");
        if (!["انتظار", "قيد التحضير", "جاهز", "تم التسليم"].includes(ticketStatus)) throw new Error("حالة تذكرة المطبخ غير صحيحة. يتم إلغاء الطلب من شاشة الطلبات.");
        const linkedRows = [...(system[linkedOrderModule] as Array<Record<string, unknown>>)];
        const linkedIndex = linkedRows.findIndex((order) => String(order.id) === String(record.orderId || "") || String(order.orderNo || "").trim().toLowerCase() === orderNo.toLowerCase());
        const linkedOrder = linkedRows[linkedIndex];
        record.orderId = linkedOrder.id;
        record.orderNo = linkedOrder.orderNo;
        record.itemCode = linkedOrder.itemCode;
        record.itemName = linkedOrder.itemName;
        record.quantity = linkedOrder.quantity;
        record.lines = linkedOrder.lines;
        const nextStatus = restaurantOrderStatus(ticketStatus, linkedOrderModule === "module-05");
        linkedRows[linkedIndex] = { ...linkedOrder, status: nextStatus, updatedAt: nowIso() };
        linkedRestaurantOrder = { moduleKey: linkedOrderModule, rows: linkedRows };
      }
      if (index >= 0) rows[index] = { ...rows[index], ...record };
      else rows.unshift(record);
      const nextSystem: Record<string, unknown> = {
        ...system,
        [moduleKey]: rows,
        ...((stockModuleKey && (restaurantSale || isSaleModule(moduleKey) || moduleKey === purchaseModuleKey || moduleKey === returnModuleKey)) ? { [stockModuleKey]: stockRows } : {})
      };
      if (restaurantSale) {
        const kitchenRows = Array.isArray(system["module-06"]) ? [...system["module-06"] as Array<Record<string, unknown>>] : [];
        const ticketId = "restaurant-kitchen:" + String(record.id);
        const delivery = moduleKey === "module-05";
        const orderStatus = String(record.status || "جديد");
        const mappedStatus = restaurantKitchenStatus(orderStatus);
        const ticketIndex = kitchenRows.findIndex((ticket) => String(ticket.id) === ticketId);
        if (orderStatus === "ملغي") {
          nextSystem["module-06"] = kitchenRows.filter((ticket) => String(ticket.id) !== ticketId);
        } else {
          const ticket = {
            ...(ticketIndex >= 0 ? kitchenRows[ticketIndex] : {}),
            id: ticketId,
            orderId: record.id,
            orderNo: record.orderNo,
            ticketNo: "K-" + String(record.orderNo),
            itemCode: record.itemCode,
            itemName: record.itemName,
            quantity: record.quantity,
            lines: record.lines,
            notes: record.notes || "",
            priority: record.priority || "عادي",
            status: mappedStatus,
            delivery,
            updatedAt: nowIso(),
            createdAt: ticketIndex >= 0 ? kitchenRows[ticketIndex].createdAt : nowIso()
          };
          if (ticketIndex >= 0) kitchenRows[ticketIndex] = ticket;
          else kitchenRows.unshift(ticket);
          nextSystem["module-06"] = kitchenRows;
        }
        if (moduleKey === "module-04") {
          const allOrders = [...(Array.isArray(nextSystem["module-04"]) ? nextSystem["module-04"] as Array<Record<string, unknown>> : []),
            ...(Array.isArray(nextSystem["module-05"]) ? nextSystem["module-05"] as Array<Record<string, unknown>> : [])];
          nextSystem["module-02"] = restaurantTableRowsAfterOrder(nextSystem, allOrders);
        }
      }
      if (systemKey === "commerce-operations") {
        const inRange = (value: unknown, from: unknown, to: unknown) => {
          const date = String(value || "");
          return validDate(date) && date >= String(from || "") && date <= String(to || "");
        };
        const operationRows = relatedRows("module-05");
        if (moduleKey === "module-05") {
          const previousStatus = String(previousRecord?.status || "جديد");
          const nextStatus = String(record.status || "جديد");
          const transitions: Record<string, string[]> = {
            "جديد": ["قيد التجهيز","ملغي"],
            "قيد التجهيز": ["تم التحضير","ملغي"],
            "تم التحضير": ["تمت المراجعة","ملغي"],
            "تمت المراجعة": ["خرج للتسليم","ملغي"],
            "خرج للتسليم": ["تم التسليم","تعذر التسليم","مرتجع"],
            "تعذر التسليم": ["خرج للتسليم","مرتجع","ملغي"],
            "تم التسليم": ["مرتجع"],
            "مرتجع": [],
            "ملغي": []
          };
          if (!Object.prototype.hasOwnProperty.call(transitions, nextStatus)) throw new Error("حالة طلب التوصيل غير صحيحة.");
          if (previousRecord && nextStatus !== previousStatus && !(transitions[previousStatus] || []).includes(nextStatus)) {
            throw new Error("لا يمكن تخطي مراحل اعتماد وتحضير ومراجعة وتسليم الطلب.");
          }
          const serviceType = String(record.serviceType || "");
          if (!validDate(record.date)) throw new Error("تاريخ طلب التوصيل أو الشحن غير صحيح.");
          if (["توصيل","شحن"].includes(serviceType)) {
            if (!String(record.governorate || "").trim() || !String(record.city || "").trim() || !String(record.district || "").trim()) {
              throw new Error("حدد المحافظة والمدينة والمنطقة لتطبيق سياسة الخدمة والسعر.");
            }
            const region = relatedRows("module-04").find((row) =>
              String(row.governorate || "").trim() === String(record.governorate || "").trim() &&
              String(row.city || "").trim() === String(record.city || "").trim() &&
              String(row.district || "").trim() === String(record.district || "").trim()
            );
            if (!region) throw new Error("المنطقة غير مسجلة في دليل المناطق.");
            if (serviceType === "توصيل") {
              if (String(region.deliveryEnabled || "") !== "نعم") throw new Error("المنطقة غير مفعّل بها التوصيل.");
              if (Number(record.deliveryFee || 0) === 0) record.deliveryFee = Number(region.deliveryFee || 0);
              if (!relatedRows("module-02").some((row) => String(row.name || "") === String(record.courier || ""))) throw new Error("اختر مندوب توصيل مسجلًا ونشطًا.");
            }
            if (serviceType === "شحن") {
              if (String(region.shippingEnabled || "") !== "نعم") throw new Error("المنطقة غير مفعّل بها الشحن.");
              if (Number(record.deliveryFee || 0) === 0) record.deliveryFee = Number(region.shippingFee || 0);
              if (!relatedRows("module-03").some((row) => String(row.name || "") === String(record.shippingCompany || "")) || !String(record.waybill || "").trim()) {
                throw new Error("اختر شركة شحن مسجلة وأدخل رقم البوليصة.");
              }
            }
          }
        }
        if (moduleKey === "module-06") {
          if (!validDate(record.from) || !validDate(record.to) || String(record.from) > String(record.to)) throw new Error("راجع تاريخ بداية ونهاية تسوية المندوب.");
          const courier = relatedRows("module-02").find((row) => String(row.name || "") === String(record.courier || ""));
          if (!courier) throw new Error("المندوب المحدد غير مسجل.");
          const assigned = operationRows.filter((row) => String(row.courier || "") === String(record.courier || "") && inRange(row.date, record.from, record.to) && String(row.status || "") !== "ملغي");
          const delivered = assigned.filter((row) => String(row.status || row.deliveryStatus || "") === "تم التسليم");
          const returned = assigned.filter((row) => ["مرتجع","تعذر التسليم"].includes(String(row.status || row.deliveryStatus || "")));
          const collected = delivered.reduce((sum, row) => sum + Number(row.collected || 0), 0);
          const salesBase = delivered.reduce((sum, row) => sum + Number(row.salesAmount || row.collected || 0), 0);
          const rate = Math.max(0, Number(courier.commissionRate || 0));
          const fee = String(courier.commissionType || "") === "نسبة من الطلب" ? salesBase * rate / 100 : rate * delivered.length;
          Object.assign(record, { ordersCount: assigned.length, deliveredCount: delivered.length, returnedCount: returned.length, cashCollected: Math.round(collected * 100) / 100, courierFees: Math.round(fee * 100) / 100 });
        }
        if (moduleKey === "module-07") {
          if (!validDate(record.from) || !validDate(record.to) || String(record.from) > String(record.to)) throw new Error("راجع تاريخ بداية ونهاية تسوية شركة الشحن.");
          const company = relatedRows("module-03").find((row) => String(row.name || "") === String(record.company || ""));
          if (!company) throw new Error("شركة الشحن المحددة غير مسجلة.");
          const assigned = operationRows.filter((row) => String(row.shippingCompany || "") === String(record.company || "") && inRange(row.date, record.from, record.to) && String(row.status || "") !== "ملغي");
          const delivered = assigned.filter((row) => String(row.status || row.deliveryStatus || "") === "تم التسليم");
          const returned = assigned.filter((row) => ["مرتجع","تعذر التسليم"].includes(String(row.status || row.deliveryStatus || "")));
          const collected = delivered.reduce((sum, row) => sum + Number(row.collected || 0), 0);
          const fees = assigned.reduce((sum, row) => sum + Number(row.deliveryFee || 0), 0);
          const deductions = Math.max(0, Number(record.deductions || 0));
          Object.assign(record, { waybillsCount: assigned.filter((row) => String(row.waybill || "").trim()).length, deliveredCount: delivered.length, returnedCount: returned.length, cashCollected: Math.round(collected * 100) / 100, shippingFees: Math.round(fees * 100) / 100, netDue: Math.round(Math.max(0, collected - fees - deductions) * 100) / 100 });
        }
        if (moduleKey === "module-10") {
          if (!validDate(record.from) || !validDate(record.to) || String(record.from) > String(record.to)) throw new Error("راجع تاريخ بداية ونهاية تسوية المسوق.");
          const marketer = relatedRows("module-08").find((row) => String(row.name || "") === String(record.marketer || ""));
          if (!marketer) throw new Error("المسوق المحدد غير مسجل.");
          const attributed = operationRows.filter((row) => String(row.marketer || "") === String(record.marketer || "") && inRange(row.date, record.from, record.to) && String(row.status || "") !== "ملغي");
          const delivered = attributed.filter((row) => String(row.status || row.deliveryStatus || "") === "تم التسليم");
          const marketerId = String(marketer.id || "");
          const marketerInvoices = state.docs.filter((doc) => doc.marketerId === marketerId && inRange(doc.date, record.from, record.to) && doc.status !== "cancelled" && ["المبيعات","مرتجع مبيعات"].includes(doc.name));
          const invoiceSales = marketerInvoices.filter((doc) => doc.name === "المبيعات").reduce((sum, doc) => sum + Number(doc.total || 0), 0);
          const invoiceReturns = marketerInvoices.filter((doc) => doc.name === "مرتجع مبيعات").reduce((sum, doc) => sum + Number(doc.total || 0), 0);
          const invoiceCost = marketerInvoices.reduce((sum, doc) => {
            const sign = doc.name === "مرتجع مبيعات" ? -1 : 1;
            return sum + sign * doc.cart.reduce((part, line) => part + Number(line.q || 0) * Number(line.cost || 0), 0);
          }, 0);
          const sales = Math.max(0, invoiceSales - invoiceReturns) + delivered.reduce((sum, row) => sum + Number(row.salesAmount || row.collected || 0), 0);
          const cost = Math.max(0, invoiceCost) + delivered.reduce((sum, row) => sum + Number(row.costAmount || 0), 0);
          const grossProfit = sales - cost;
          const rate = Math.max(0, Number(marketer.commissionRate || 0));
          const commissionType = String(marketer.commissionType || "");
          const attributableCount = Math.max(0, delivered.length + marketerInvoices.filter((doc) => doc.name === "المبيعات").length - marketerInvoices.filter((doc) => doc.name === "مرتجع مبيعات").length);
          const commission = commissionType === "نسبة من هامش الربح" ? grossProfit * rate / 100 : commissionType === "نسبة من البيع" ? sales * rate / 100 : rate * attributableCount;
          Object.assign(record, { sales: Math.round(sales * 100) / 100, cost: Math.round(cost * 100) / 100, grossProfit: Math.round(grossProfit * 100) / 100, commission: Math.round(Math.max(0, commission) * 100) / 100 });
        }
        if (moduleKey === "module-11") {
          const customer = String(record.customer || "").trim();
          const balance = rows.filter((row) => String(row.id) !== String(record.id) && String(row.customer || "").trim() === customer)
            .reduce((sum, row) => sum + Number(row.earned || 0) - Number(row.redeemed || 0), 0);
          const earned = Math.max(0, Number(record.earned || 0));
          const redeemed = Math.max(0, Number(record.redeemed || 0));
          if (redeemed > balance + earned) throw new Error("رصيد نقاط الولاء غير كافٍ للاستبدال.");
          record.balance = Math.round((balance + earned - redeemed) * 100) / 100;
        }
        if (moduleKey === "module-13") {
          const startsAt = String(record.startsAt || ""), endsAt = String(record.endsAt || "");
          if (!validDate(startsAt) || !validDate(endsAt) || startsAt > endsAt) throw new Error("صلاحية الكوبون غير صحيحة.");
          const limit = Math.max(0, Number(record.usageLimit || 0)), used = Math.max(0, Number(record.used || 0));
          if (limit && used > limit) throw new Error("عدد مرات استخدام الكوبون تجاوز الحد المسموح.");
        }
        if (moduleKey === "module-14") {
          const minQty = Number(record.minQty || 0), maxQty = Number(record.maxQty || 0), price = Number(record.unitPrice || 0);
          if (!Number.isFinite(minQty) || minQty < 1 || !Number.isFinite(price) || price < 0 || (maxQty > 0 && maxQty < minQty)) {
            throw new Error("راجع نطاق الكمية وسعر الوحدة في شريحة الأسعار.");
          }
        }
        if (moduleKey === "module-19") {
          const book = Number(record.bookQty || 0), actual = Number(record.actualQty || 0);
          if (!Number.isFinite(book) || !Number.isFinite(actual) || book < 0 || actual < 0) throw new Error("كميات الجرد يجب أن تكون أرقامًا صحيحة غير سالبة.");
          record.variance = Math.round((actual - book) * 1000000) / 1000000;
        }
        if (moduleKey === "module-20") {
          const total = ["freight","customs","packaging","other"].reduce((sum, key) => sum + Math.max(0, Number(record[key] || 0)), 0);
          record.totalCost = Math.round(total * 100) / 100;
        }
        if (moduleKey === "module-23") {
          const oldValue = Number(record.oldValue || 0), newValue = Number(record.newValue || 0);
          if (oldValue < 0 || newValue < 0 || !Number.isFinite(oldValue) || !Number.isFinite(newValue)) throw new Error("قيم الاستبدال غير صحيحة.");
          record.difference = Math.round((newValue - oldValue) * 100) / 100;
        }
      }
      if (linkedRestaurantOrder) nextSystem[linkedRestaurantOrder.moduleKey] = linkedRestaurantOrder.rows;
      if (restaurantKitchen) {
        const allOrders = [...(Array.isArray(nextSystem["module-04"]) ? nextSystem["module-04"] as Array<Record<string, unknown>> : []),
          ...(Array.isArray(nextSystem["module-05"]) ? nextSystem["module-05"] as Array<Record<string, unknown>> : [])];
        nextSystem["module-02"] = restaurantTableRowsAfterOrder(nextSystem, allOrders);
      }
      state.businessSystems = {
        ...current,
        [systemKey]: nextSystem as Record<string, Array<Record<string, unknown>>>
      };
      if (!payload.skipFinanceSync) syncBusinessFinance(state, systemKey, String(record.id), businessFinanceEntry(systemKey, moduleKey, record));
      break;
    }
    case "business.record.delete": {
      const systemKey = String(payload.systemKey || "");
      const moduleKey = String(payload.moduleKey || "");
      const recordId = String(payload.recordId || "");
      if (!/^[a-z0-9-]{2,64}$/.test(systemKey) || !/^[a-z0-9-]{2,64}$/.test(moduleKey) || !recordId) {
        throw new Error("بيانات حذف السجل غير صحيحة.");
      }
      const current = state.businessSystems || {};
      const system = current[systemKey] || {};
      const rows = Array.isArray(system[moduleKey]) ? system[moduleKey] : [];
      const deletedRecord = rows.find((row) => String(row.id) === recordId);
      if (systemKey === "flight-booking" && deletedRecord) {
        const flightRows = (key: string) => Array.isArray(system[key]) ? system[key] as Array<Record<string, unknown>> : [];
        const name = String(deletedRecord.name || "").trim();
        const bookingNo = String(deletedRecord.bookingNo || "").trim();
        const requestNo = String(deletedRecord.requestNo || "").trim();
        if (moduleKey === "module-02" && [
          ["module-03", "passenger"], ["module-04", "passenger"], ["module-05", "passenger"], ["module-09", "passenger"]
        ].some(([key, field]) => flightRows(key).some((row) => String(row[field] || "").trim() === name))) {
          throw new Error("لا يمكن حذف المسافر لوجود طلبات أو حجوزات أو تذاكر أو مستندات سفر مرتبطة به.");
        }
        if (moduleKey === "module-03" && flightRows("module-04").some((row) => String(row.requestNo || "").trim() === requestNo)) {
          throw new Error("لا يمكن حذف طلب سفر تم إنشاء حجز مرتبط به.");
        }
        if (moduleKey === "module-04" && (
          flightRows("module-05").some((row) => String(row.bookingNo || "").trim() === bookingNo) ||
          flightRows("module-07").some((row) => String(row.bookingNo || "").trim() === bookingNo)
        )) {
          throw new Error("لا يمكن حذف حجز مرتبط بتذاكر أو حركات تحصيل أو استرداد أو عمولة.");
        }
        if (moduleKey === "module-05" && flightRows("module-07").some((row) => String(row.bookingNo || "").trim() === bookingNo)) {
          throw new Error("لا يمكن حذف تذكرة مرتبطة بحركة مالية؛ احتفظ بسجل التذكرة لتوثيق التحصيل والاسترداد.");
        }
        if (moduleKey === "module-08" && flightRows("module-04").some((row) => String(row.airline || "").trim() === name)) {
          throw new Error("لا يمكن حذف شركة طيران مرتبطة بحجوزات محفوظة.");
        }
      }
      if (systemKey === "computer-shop" && moduleKey === "module-06" && deletedRecord) {
        const invoiceNo = String(deletedRecord.invoiceNo || "").trim().toLowerCase();
        const returns = Array.isArray(system["module-11"]) ? system["module-11"] as Array<Record<string, unknown>> : [];
        if (returns.some((row) => String(row.originalInvoice || "").trim().toLowerCase() === invoiceNo && String(row.status || "") !== "مرفوض")) {
          throw new Error("لا يمكن حذف فاتورة بيع مرتبطة بمرتجع مقبول أو قيد المراجعة.");
        }
      }
      if (systemKey === "spare-parts" && moduleKey === "module-07" && deletedRecord) {
        const invoiceNo = String(deletedRecord.invoiceNo || "").trim().toLowerCase();
        const returns = Array.isArray(system["module-09"]) ? system["module-09"] as Array<Record<string, unknown>> : [];
        if (returns.some((row) => String(row.originalInvoice || "").trim().toLowerCase() === invoiceNo && String(row.status || "") !== "مرفوض")) {
          throw new Error("لا يمكن حذف فاتورة بيع مرتبطة بمرتجع مقبول أو قيد المراجعة.");
        }
      }
      if (systemKey === "pharmacy" && moduleKey === "module-03" && deletedRecord) {
        const invoiceNo = String(deletedRecord.invoiceNo || "").trim();
        const returns = Array.isArray(system["module-07"]) ? system["module-07"] as Array<Record<string, unknown>> : [];
        if (returns.some((row) => String(row.originalInvoice || "").trim() === invoiceNo && String(row.status || "") !== "مرفوض")) {
          throw new Error("لا يمكن حذف فاتورة بيع مرتبطة بمرتجع مقبول أو قيد المراجعة.");
        }
      }
      if (systemKey === "restaurant" && moduleKey === "module-06" && deletedRecord) {
        const linkedOrderExists = ["module-04", "module-05"].some((key) => (Array.isArray(system[key]) ? system[key] as Array<Record<string, unknown>> : []).some((order) => String(order.id) === String(deletedRecord.orderId || "") && !["تم التسليم", "ملغي"].includes(String(order.status || ""))));
        if (linkedOrderExists) throw new Error("لا يمكن حذف تذكرة مطبخ مرتبطة بطلب نشط. أغلق الطلب أو ألغِه من شاشة الطلبات أولًا.");
      }
      if (systemKey === "restaurant" && moduleKey === "module-03" && deletedRecord) {
        const code = String(deletedRecord.itemCode || "").trim().toLowerCase();
        const used = ["module-04", "module-05"].some((key) => (Array.isArray(system[key]) ? system[key] as Array<Record<string, unknown>> : []).some((order) => String(order.itemCode || "").trim().toLowerCase() === code));
        if (used) throw new Error("لا يمكن حذف وجبة مرتبطة بطلبات محفوظة. أوقف بيعها بدلًا من حذفها للحفاظ على سجل الطلبات.");
      }
      if (systemKey === "restaurant" && moduleKey === "module-08" && deletedRecord) {
        const code = String(deletedRecord.itemCode || "").trim().toLowerCase();
        const menus = Array.isArray(system["module-03"]) ? system["module-03"] as Array<Record<string, unknown>> : [];
        const referenced = menus.some((menu) => parseRestaurantRecipe(menu.recipe).some((part) => part.itemCode.trim().toLowerCase() === code));
        if (referenced) throw new Error("لا يمكن حذف خامة مرتبطة بوصفة وجبة. عدّل الوصفة أولًا أو أوقف الخامة.");
      }
      const stockModuleKey = systemKey === "restaurant" ? "module-08" : systemKey === "pharmacy" ? "module-04" : (systemKey === "computer-shop" || systemKey === "spare-parts") ? "module-05" : "";
      const saleModuleKey = systemKey === "restaurant" ? "" : systemKey === "pharmacy" ? "module-03" : systemKey === "computer-shop" ? "module-06" : systemKey === "spare-parts" ? "module-07" : "";
      const purchaseModuleKey = systemKey === "restaurant" ? "module-07" : systemKey === "pharmacy" ? "module-06" : "";
      const returnModuleKey = systemKey === "pharmacy" ? "module-07" : systemKey === "spare-parts" ? "module-09" : systemKey === "computer-shop" ? "module-11" : "";
      const restaurantSale = systemKey === "restaurant" && (moduleKey === "module-04" || moduleKey === "module-05");
      const deletedIsStockIncrease = Boolean(deletedRecord && (
        (purchaseModuleKey && moduleKey === purchaseModuleKey) ||
        (returnModuleKey && moduleKey === returnModuleKey && String(deletedRecord.status || "") === "مقبول") ||
        ((systemKey === "computer-shop" || systemKey === "spare-parts") && moduleKey === saleModuleKey &&
          String(deletedRecord.transactionType || "بيع") === "شراء" &&
          (systemKey !== "computer-shop" || String(deletedRecord.status || "مكتملة") === "مكتملة"))
      ));
      const deletedIsStockDecrease = Boolean(deletedRecord && saleModuleKey && moduleKey === saleModuleKey && !deletedIsStockIncrease &&
        (systemKey !== "computer-shop" || String(deletedRecord.status || "مكتملة") === "مكتملة"));
      const stockRows = stockModuleKey && Array.isArray(system[stockModuleKey]) ? [...system[stockModuleKey]] : [];
      const adjustStock = (itemCode: string, delta: number, batchNo?: string) => {
        const stockIndex = stockRows.findIndex((item) =>
          [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim().toLowerCase() === itemCode.trim().toLowerCase()) &&
          (!batchNo || String(item.batchNo || "").trim() === batchNo)
        );
        if (stockIndex < 0) throw new Error("الخامة ذات الكود " + itemCode + " غير موجودة في مخزون المطعم.");
        const nextQuantity = Number(stockRows[stockIndex].quantity || 0) + delta;
        if (nextQuantity < -0.000001) throw new Error("لا يمكن عكس الحركة لأن كمية الخامة أصبحت مستخدمة في حركات أخرى.");
        stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Math.max(0, Math.round(nextQuantity * 1000000) / 1000000) };
      };
      if (deletedRecord && restaurantSale) {
        const previousUse = Array.isArray(deletedRecord._stockConsumption)
          ? deletedRecord._stockConsumption as Array<{ itemCode?: string; quantity?: number }>
          : [{ itemCode: String(deletedRecord.itemCode || ""), quantity: Number(deletedRecord.quantity || 0) }];
        previousUse.forEach((part) => {
          const code = String(part.itemCode || "").trim();
          const quantity = Number(part.quantity || 0);
          if (code && quantity > 0) adjustStock(code, quantity);
        });
      } else if (deletedRecord && stockModuleKey && (deletedIsStockIncrease || deletedIsStockDecrease)) {
        const itemCode = String(deletedRecord.itemCode || "");
        const quantity = Number(deletedRecord.quantity || 0);
        if (itemCode && quantity > 0) adjustStock(itemCode, deletedIsStockIncrease ? -quantity : quantity, systemKey === "pharmacy" ? String(deletedRecord.batchNo || "") || undefined : undefined);
      }
      const nextSystem: Record<string, unknown> = {
        ...system,
        [moduleKey]: rows.filter((row) => String(row.id) !== recordId),
        ...(deletedRecord && stockModuleKey && (restaurantSale || deletedIsStockIncrease || deletedIsStockDecrease) ? { [stockModuleKey]: stockRows } : {})
      };
      if (restaurantSale && deletedRecord) {
        const orderNo = String(deletedRecord.orderNo || "");
        const kitchenRows = Array.isArray(system["module-06"]) ? system["module-06"] as Array<Record<string, unknown>> : [];
        nextSystem["module-06"] = kitchenRows.filter((ticket) => String(ticket.orderId || "") !== recordId);
        if (moduleKey === "module-04") {
          const allOrders = [...(Array.isArray(nextSystem["module-04"]) ? nextSystem["module-04"] as Array<Record<string, unknown>> : []),
            ...(Array.isArray(nextSystem["module-05"]) ? nextSystem["module-05"] as Array<Record<string, unknown>> : [])];
          nextSystem["module-02"] = restaurantTableRowsAfterOrder(nextSystem, allOrders);
        }
      }
      state.businessSystems = {
        ...current,
        [systemKey]: nextSystem as Record<string, Array<Record<string, unknown>>>
      };
      if (!payload.skipFinanceSync) syncBusinessFinance(state, systemKey, recordId, null);
      break;
    }
    case "hrms.payroll.run": {
      const month = String(payload.month || "");
      const runName = String(payload.runName || "").trim();
      const dueDate = String(payload.dueDate || "");
      const employeeIds = Array.isArray(payload.employeeIds) ? Array.from(new Set(payload.employeeIds.map(String).filter(Boolean))) : [];
      if (!runName || !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month) || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !employeeIds.length) throw new Error("أدخل اسم المسير والشهر وتاريخ الاستحقاق واختر موظفًا واحدًا على الأقل.");
      const employees = employeeIds.map((id) => state.hrms.employees.find((employee) => employee.id === id && employee.status !== "موقوف"));
      if (employees.some((employee) => !employee)) throw new Error("يوجد موظف غير نشط أو غير موجود ضمن المسير.");
      const selected = employees as HRMSRecord[];
      if (selected.some((employee) => state.hrms.payroll.some((row) => row.employeeId === employee.id && row.month === month))) throw new Error("يوجد مسير راتب سابق لموظف محدد في الشهر نفسه؛ راجع المسيرات قبل إعادة الإنشاء.");
      const hrSettings = state.systemSettings.preferences?.hr;
      const requireAttendance = Boolean(hrSettings && typeof hrSettings === "object" && (hrSettings as Record<string, unknown>).requireAttendance);
      if (requireAttendance && selected.some((employee) => !state.hrms.attendance.some((row) => row.employeeId === employee.id && String(row.date || "").startsWith(month)))) throw new Error("لا يمكن إنشاء المسير قبل تسجيل حضور جميع الموظفين المحددين خلال الشهر.");
      const runCriteria = String(payload.criteria || "عام");
      const runBranch = String(payload.branch || "*");
      const runDepartment = String(payload.department || "*");
      const monthEnd = month + "-31";
      const commissionConfig = (state.systemSettings.preferences?.commissions || {}) as Record<string, unknown>;
      const commissionEntries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
      const records: HRMSRecord[] = selected.map((employee) => {
        const contract = state.hrms.contracts
          .filter((entry) => entry.employeeId === employee.id && entry.status === "نشط" &&
            String(entry.startDate || "") <= monthEnd && (!entry.endDate || String(entry.endDate) >= month + "-01"))
          .sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")))[0];
        const salaryItems = Array.isArray(contract?.salaryItems) ? contract.salaryItems : [];
        const configuredEarnings = salaryItems.filter((item) => item.kind === "earning").reduce((sum, item) => sum + Number(item.amount || 0), 0);
        const configuredDeductions = salaryItems.filter((item) => item.kind === "deduction").reduce((sum, item) => sum + Number(item.amount || 0), 0);
        const contractBasic = Number(contract?.basicSalary ?? employee.basicSalary ?? 0);
        // Salary is always a monthly employee/contract amount; shift schedules never override it.
        const rawBasic = contractBasic;
        const rawAllowances = salaryItems.length ? Math.max(0, configuredEarnings - contractBasic) : Number(contract?.allowances || 0);
        const rawDeductions = salaryItems.length ? configuredDeductions : Number(contract?.deductions || 0);
        let prorationDays = 30;
        if (contract?.startDate || contract?.endDate) {
          const monthStart = new Date(month + "-01T00:00:00.000Z");
          const monthEndDate = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
          const start = contract?.startDate ? new Date(String(contract.startDate) + "T00:00:00.000Z") : monthStart;
          const end = contract?.endDate ? new Date(String(contract.endDate) + "T00:00:00.000Z") : monthEndDate;
          const from = Math.max(monthStart.getTime(), start.getTime());
          const to = Math.min(monthEndDate.getTime(), end.getTime());
          prorationDays = to < from ? 0 : Math.floor((to - from) / 86400000) + 1;
        }
        const proration = Math.min(1, prorationDays / 30);
        const basic = Math.round(rawBasic * proration * 100) / 100;
        const allowances = Math.round(rawAllowances * proration * 100) / 100;
        const contractDeductions = Math.round(rawDeductions * proration * 100) / 100;
        if (![basic, allowances, contractDeductions].every(Number.isFinite) || basic < 0 || allowances < 0 || contractDeductions < 0 || contractDeductions > basic + allowances) {
          throw new Error("يوجد راتب أو بدل أو استقطاع غير صحيح بأحد عقود الموظفين.");
        }
        const linkedSellerIds = state.sellers.filter(seller => seller.employeeId === employee.id && seller.payrollToEmployee === true).map(seller => seller.id);
        const employeeCommissionEntries = commissionEntries.filter(entry =>
          ((employee.isSeller === true && employee.commissionToPayroll === true && String(entry.beneficiaryId || "") === employee.id) || linkedSellerIds.includes(String(entry.beneficiaryId || ""))) &&
          (["مستحقة", "معتمدة"].includes(String(entry.status || "")) || (entry.kind === "return" && entry.status === "معلقة")) &&
          !entry.payoutExpenseId && !entry.payrollId
        );
        const commissionAmount = Math.round(employeeCommissionEntries.reduce((sum, entry) => sum + Number(entry.accruedAmount ?? entry.amount ?? 0), 0) * 100) / 100;
        const employeeRewardRows = state.hrms.rewards.filter(row => row.employeeId === employee.id && String(row.date || "").startsWith(month) && !row.payrollId);
        const rewardEarnings = Math.round(employeeRewardRows.filter(row => String(row.kind || "") === "مكافأة").reduce((sum, row) => sum + Number(row.amount || 0), 0) * 100) / 100;
        const rewardDeductions = Math.round(employeeRewardRows.filter(row => String(row.kind || "") === "جزاء").reduce((sum, row) => sum + Number(row.amount || 0), 0) * 100) / 100;
        const loanDeductions = state.hrms.loans
          .filter((loan) => loan.employeeId === employee.id && ["تم الصرف", "مسدد جزئياً"].includes(String(loan.status || "")) &&
            String(loan.autoPayrollDeduct || "لا") === "نعم" &&
            Number(loan.remaining ?? Math.max(0, Number(loan.amount || 0) - Number(loan.paid || 0))) > 0 &&
            String(loan.firstInstallmentDate || loan.date || "") <= dueDate)
          .map((loan) => ({
            loanId: loan.id,
            amount: Math.round(Math.min(Number(loan.installmentAmount ?? loan.monthly ?? (Number(loan.amount || 0) / Math.max(1, Number(loan.installments || 1)))), Number(loan.remaining ?? Math.max(0, Number(loan.amount || 0) - Number(loan.paid || 0)))) * 100) / 100
          }))
          .filter((row) => row.amount > 0);
        const monthStartValue = month + "-01";
        const monthEndValue = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5,7)), 0)).toISOString().slice(0,10);
        const leaveTypeSettings = Array.isArray((hrSettings as Record<string, unknown> | undefined)?.leaveTypes) ? (hrSettings as Record<string, unknown>).leaveTypes as Array<Record<string, unknown>> : [];
        const approvedLeaves = state.hrms.leaves.filter(leave => leave.employeeId === employee.id && leave.status === "معتمد" && String(leave.from || "") <= monthEndValue && String(leave.to || "") >= monthStartValue);
        const roundedLeaveDeduction = Math.round(approvedLeaves.reduce((sum, leave) => {
          const leaveType = leaveTypeSettings.find(item => String(item.name || "") === String(leave.type || ""));
          const pay = String(leaveType?.pay || (String(leave.type || "").includes("بدون أجر") ? "بدون أجر" : "بأجر كامل"));
          const paidPercent = pay === "بدون أجر" ? 0 : pay === "بأجر جزئي" ? Math.max(0, Math.min(100, Number(leaveType?.paidPercent ?? 75))) : 100;
          const from = new Date(String(leave.from || "") + "T00:00:00Z");
          const to = new Date(String(leave.to || "") + "T00:00:00Z");
          const monthStartDate = new Date(monthStartValue + "T00:00:00Z");
          const monthEndDate = new Date(monthEndValue + "T00:00:00Z");
          const overlapStart = Math.max(from.getTime(), monthStartDate.getTime());
          const overlapEnd = Math.min(to.getTime(), monthEndDate.getTime());
          const overlapDays = overlapEnd < overlapStart ? 0 : Math.floor((overlapEnd - overlapStart) / 86400000) + 1;
          const totalDays = Math.max(1, Number(leave.days || 0));
          const days = Math.min(totalDays, overlapDays);
          return sum + ((basic + allowances) / 30) * days * (1 - paidPercent / 100);
        }, 0) * 100) / 100;
        const loanDeductionTotal = loanDeductions.reduce((sum, row) => sum + row.amount, 0);
        const deductions = Math.round((contractDeductions + loanDeductionTotal + roundedLeaveDeduction + rewardDeductions + Math.max(0, -commissionAmount)) * 100) / 100;
        const gross = Math.round((basic + allowances + rewardEarnings + Math.max(0, commissionAmount)) * 100) / 100;
        const net = Math.round((gross - deductions) * 100) / 100;
        const salaryItemsForPayroll = salaryItems.length
          ? salaryItems.map(item=>({...item,amount:Math.round(Number(item.amount||0)*proration*100)/100}))
          : [{id:"basic-"+employee.id,name:"الراتب الأساسي الشهري",kind:"earning" as const,calculationType:"fixed" as const,amount:basic,accountCode:"5309"}, ...(allowances>0?[{id:"allowances-"+employee.id,name:"البدلات",kind:"earning" as const,calculationType:"fixed" as const,amount:allowances,accountCode:"5309"}]:[])];
        if (commissionAmount > 0) { ensureFinanceAccount(state, "53", "مصروفات إدارية وعمومية", "5"); ensureFinanceAccount(state, "5310", "مصروف العمولات", "53"); salaryItemsForPayroll.push({id:"commission-"+employee.id,name:"عمولات مستحقة",kind:"earning",calculationType:"fixed",amount:commissionAmount,accountCode:"5310",source:"commission"}); }
        if (commissionAmount < 0) salaryItemsForPayroll.push({id:"commission-return-"+employee.id,name:"تسوية مرتجع عمولة",kind:"deduction",calculationType:"fixed",amount:Math.abs(commissionAmount),accountCode:"2104",source:"commission"});
        if (rewardEarnings > 0) salaryItemsForPayroll.push({id:"reward-"+employee.id,name:"مكافآت",kind:"earning",calculationType:"fixed",amount:rewardEarnings,accountCode:"5309",source:"reward"});
        if (rewardDeductions > 0) salaryItemsForPayroll.push({id:"penalty-"+employee.id,name:"جزاءات",kind:"deduction",calculationType:"fixed",amount:rewardDeductions,accountCode:"2104",source:"reward"});
        if (roundedLeaveDeduction > 0) salaryItemsForPayroll.push({id:"leave-deduction-"+employee.id,name:"خصم الإجازات",kind:"deduction",calculationType:"fixed",amount:roundedLeaveDeduction,accountCode:"2104"});
        if (net <= 0) throw new Error("إجمالي الخصومات بما فيها الإجازات وأقساط السلف يتجاوز الراتب المستحق لأحد الموظفين.");
        return {
          id: operation.id + "-" + employee.id, employeeId: employee.id, month, runId: operation.id, runName, dueDate,
          branchId: String(employee.branchId || ""), department: String(contract?.department || employee.department || ""),
          basic, allowances, deductions, gross, net, loanDeductions, salaryItems: salaryItemsForPayroll, prorationDays, prorationFactor: proration,
          commissionEntryIds: employeeCommissionEntries.map(entry => String(entry.id)), rewardEntryIds: employeeRewardRows.map(row => row.id),
          runCriteria, runBranch, runDepartment, contractId: contract?.id || "",
          status: "مسودة", createdAt: operation.createdAt
        };
      });
      state.hrms.payroll.unshift(...records);
      if (records.some(record => Array.isArray(record.commissionEntryIds) && record.commissionEntryIds.length)) {
        const currentPreferences = state.systemSettings.preferences || {};
        const currentCommissionConfig = (currentPreferences.commissions || {}) as Record<string, unknown>;
        const currentEntries = Array.isArray(currentCommissionConfig.entries) ? currentCommissionConfig.entries as Array<Record<string, unknown>> : [];
        records.forEach(record => {
          const commissionIds = Array.isArray(record.commissionEntryIds) ? record.commissionEntryIds.map(String) : [];
          currentEntries.filter(entry => commissionIds.includes(String(entry.id))).forEach(entry => { entry.status = "مضافة للراتب"; entry.payrollId = record.id; entry.payrollMonth = record.month; });
          const rewardIds = Array.isArray(record.rewardEntryIds) ? record.rewardEntryIds.map(String) : [];
          state.hrms.rewards.filter(row => rewardIds.includes(row.id)).forEach(row => { row.payrollId = record.id; });
        });
        currentCommissionConfig.entries = currentEntries;
        state.systemSettings.preferences = { ...currentPreferences, commissions: currentCommissionConfig };
      } else {
        records.forEach(record => {
          const rewardIds = Array.isArray(record.rewardEntryIds) ? record.rewardEntryIds.map(String) : [];
          state.hrms.rewards.filter(row => rewardIds.includes(row.id)).forEach(row => { row.payrollId = record.id; });
        });
      }
      break;
    }
    case "hrms.save": {
      const kind = String(payload.kind || "");
      const record = payload.record as HRMSRecord;
      const allowed = ["employees","attendance","leaves","payroll","loans","shifts","rewards","applicants","evaluations","contracts"];
      if (!allowed.includes(kind) || !record || !String(record.id || "")) throw new Error("بيانات الموارد البشرية غير صحيحة.");
      const rows = state.hrms[kind as keyof ShopSnapshot["hrms"]];
      if (!Array.isArray(rows)) throw new Error("قسم الموارد البشرية غير معروف.");
      const existingRecord = rows.find((entry) => entry.id === record.id);
      if ((kind === "payroll" || kind === "loans") && existingRecord?.status === "تم الصرف") {
        throw new Error("لا يمكن تعديل سجل تم صرفه؛ استخدم حركة تسوية مستقلة للحفاظ على تطابق الخزينة.");
      }
      if (kind === "payroll") record.status = String(existingRecord?.status || "مسودة");
      if (kind === "loans" || kind === "leaves") record.status = String(existingRecord?.status || "معلق");
      if (kind === "attendance") {
        const employeeId = String(record.employeeId || "");
        const date = String(record.date || "");
        const employee = state.hrms.employees.find((entry) => entry.id === employeeId && entry.status !== "موقوف");
        if (!employee || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("اختر موظفًا نشطًا وتاريخ حضور صحيحًا.");
        if (rows.some((entry) => entry.id !== record.id && entry.employeeId === employeeId && entry.date === date)) {
          throw new Error("تم تسجيل حضور الموظف في هذا اليوم بالفعل.");
        }
        const lateMinutes = Number(record.lateMinutes || 0);
        const validTime = (value: unknown) => { const parts = String(value || "").split(":"); const hour = Number(parts[0]), minute = Number(parts[1]); return parts.length === 2 && parts[0].length === 2 && parts[1].length === 2 && Number.isInteger(hour) && hour >= 0 && hour <= 23 && Number.isInteger(minute) && minute >= 0 && minute <= 59; };
        if (!Number.isFinite(lateMinutes) || lateMinutes < 0) throw new Error("دقائق التأخير لا يمكن أن تكون سالبة.");
        if (record.checkIn && !validTime(record.checkIn) || record.checkOut && !validTime(record.checkOut)) throw new Error("وقت الحضور أو الانصراف غير صحيح.");
      }
      if (kind === "loans") {
        const amount = Number(record.amount || 0);
        const installments = Number(record.installments || 0);
        const requestedInstallment = Number(record.installmentAmount || 0);
        if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(installments) || installments < 1) {
          throw new Error("قيمة السلفة وعدد الأقساط يجب أن يكونا أكبر من صفر.");
        }
        if (record.installmentAmount !== undefined && record.installmentAmount !== null && String(record.installmentAmount).trim() !== "") {
          if (!Number.isFinite(requestedInstallment) || requestedInstallment <= 0 || requestedInstallment > amount) {
            throw new Error("قيمة القسط يجب أن تكون أكبر من صفر ولا تتجاوز قيمة السلفة.");
          }
          record.monthly = Math.round(requestedInstallment * 100) / 100;
          record.installments = Math.ceil(amount / Number(record.monthly));
        } else {
          // Legacy callers may still provide a monthly field. Ignore it and derive
          // the trusted installment amount from the validated amount/count pair.
          record.monthly = Math.round((amount / installments) * 100) / 100;
        }
        delete record.installmentAmount;
        const paid = Number(existingRecord?.paid || 0);
        if (!Number.isFinite(paid) || paid < 0 || paid > amount) throw new Error("إجمالي المسدد من السلفة غير صحيح.");
        record.paid = Math.round(paid * 100) / 100;
        record.remaining = Math.round((amount - record.paid) * 100) / 100;
        if (existingRecord?.status === "مسدد بالكامل") throw new Error("السلفة مسددة بالكامل ولا يمكن تعديلها.");
      }
      if (kind === "shifts") {
        const assignedEmployeeIds = Array.isArray(record.assignedEmployeeIds) ? Array.from(new Set(record.assignedEmployeeIds.map(String))) : [];
        const activeEmployees = state.hrms.employees.filter(employee => employee.status !== "موقوف");
        if (assignedEmployeeIds.some(id => !activeEmployees.some(employee => employee.id === id))) throw new Error("اختر موظفين نشطين ومسجلين فقط لهذه الوردية.");
        record.assignedEmployeeIds = assignedEmployeeIds;
        const days = normalizeHRMSShiftDays(record.days);
        const validTime = (value: unknown) => { const parts = String(value || "").split(":"); const hour = Number(parts[0]), minute = Number(parts[1]); return parts.length === 2 && parts[0].length === 2 && parts[1].length === 2 && Number.isInteger(hour) && hour >= 0 && hour <= 23 && Number.isInteger(minute) && minute >= 0 && minute <= 59; };
        const graceMinutes = Number(record.graceMinutes ?? 0);
        if (!String(record.name || "").trim() || !validTime(record.start) || !validTime(record.end)) {
          throw new Error("أدخل اسم الوردية ووقت بداية ونهاية صحيحين.");
        }
        if (!days.length) throw new Error("حدد يوم عمل واحدًا على الأقل من أيام الأسبوع.");
        if (!Number.isInteger(graceMinutes) || graceMinutes < 0) throw new Error("سماح التأخير يجب أن يكون عدد دقائق صحيحًا غير سالب.");
        record.name = String(record.name).trim();
        record.days = days;
        record.weeklyDaysCount = days.length;
        record.monthlyDaysCount = calculateHRMSShiftMonthlyDays(days);
        const shiftSalaryText = String(record.shiftSalary ?? "").trim();
        if (shiftSalaryText) {
          const shiftSalary = Number(shiftSalaryText);
          if (!Number.isFinite(shiftSalary) || shiftSalary < 0) throw new Error("مرتب الوردية يجب أن يكون رقمًا صحيحًا غير سالب.");
          record.shiftSalary = Math.round(shiftSalary * 100) / 100;
        } else {
          delete record.shiftSalary;
        }
        record.graceMinutes = graceMinutes;
      }
      if (kind === "rewards") {
        const amount = Number(record.amount || 0);
        if (!Number.isFinite(amount) || amount <= 0 || !["مكافأة","جزاء"].includes(String(record.kind || ""))) throw new Error("حدد نوع الجزاء أو المكافأة ومبلغًا صحيحًا أكبر من صفر.");
        record.amount = amount;
      }
      if (kind === "evaluations") {
        const score = Number(record.score);
        if (!Number.isFinite(score) || score < 0 || score > 100) throw new Error("درجة التقييم يجب أن تكون بين صفر و100.");
        record.score = score;
      }
      if (kind === "employees") {
        const salary = Number(record.basicSalary || 0);
        if (!Number.isFinite(salary) || salary < 0) throw new Error("الراتب الأساسي لا يمكن أن يكون سالبًا.");
        if (rows.some((entry) => entry.id !== record.id && String(entry.code || "").trim().toLowerCase() === String(record.code || "").trim().toLowerCase())) {
          throw new Error("كود الموظف مستخدم بالفعل.");
        }
        record.basicSalary = salary;
        if (record.annualLeaveDays !== undefined && record.annualLeaveDays !== null) {
          const leaveDays = Number(record.annualLeaveDays);
          if (!Number.isFinite(leaveDays) || leaveDays < 0 || leaveDays > 365) throw new Error("استحقاق الإجازة السنوي يجب أن يكون بين صفر و365 يومًا.");
          record.annualLeaveDays = leaveDays;
        } else delete record.annualLeaveDays;
      }
      if (kind === "leaves") {
        const employeeId = String(record.employeeId || "");
        const employee = state.hrms.employees.find((entry) => entry.id === employeeId && entry.status !== "موقوف");
        if (!employee) throw new Error("اختر موظفًا نشطًا لطلب الإجازة.");
      }
      if (kind === "payroll") {
        const employeeId = String(record.employeeId || "");
        const employee = state.hrms.employees.find((entry) => entry.id === employeeId && entry.status !== "موقوف");
        const month = String(record.month || "");
        if (!employee) throw new Error("اختر موظفًا مسجلًا ونشطًا لإنشاء مسير الراتب.");
        if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("حدد شهر مسير راتب صحيحًا.");
        if (state.hrms.payroll.some((entry) => entry.id !== record.id && entry.employeeId === employeeId && entry.month === month)) {
          throw new Error("يوجد مسير راتب مسجل لهذا الموظف في الشهر المحدد بالفعل.");
        }
        const hrSettings = state.systemSettings.preferences?.hr;
        const requireAttendance = Boolean(hrSettings && typeof hrSettings === "object" && (hrSettings as Record<string, unknown>).requireAttendance);
        if (requireAttendance && !state.hrms.attendance.some((entry) => entry.employeeId === employeeId && String(entry.date || "").startsWith(month))) {
          throw new Error("لا يمكن إنشاء مسير الراتب قبل تسجيل حضور الموظف خلال الشهر المحدد.");
        }
        const basic = Number(employee.basicSalary || 0);
        const allowances = Number(record.allowances || 0);
        const deductions = Number(record.deductions || 0);
        if (![basic, allowances, deductions].every(Number.isFinite) || basic < 0 || allowances < 0 || deductions < 0 || deductions > basic + allowances) {
          throw new Error("راجع الأساسي والبدلات والخصومات؛ لا يمكن أن تكون سالبة أو تتجاوز الإجمالي.");
        }
        Object.assign(record, { basic, allowances, deductions, net: Math.round((basic + allowances - deductions) * 100) / 100 });
      }
      if (kind === "leaves") {
        const from = String(record.from || ""), to = String(record.to || ""), days = Number(record.days || 0);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to || !Number.isFinite(days) || days <= 0) {
          throw new Error("راجع تاريخ بداية ونهاية الإجازة وعدد الأيام.");
        }
        const overlap = state.hrms.leaves.some((entry) => entry.id !== record.id && entry.employeeId === record.employeeId &&
          entry.status !== "مرفوض" && String(entry.from || "") <= to && String(entry.to || "") >= from);
        if (overlap) throw new Error("لدى الموظف طلب إجازة آخر متداخل مع هذه الفترة.");
      }
      const existing = rows.findIndex((row) => row.id === record.id);
      if (kind === "loans" && existing < 0 && record.autoDisburseOnCreate === true) {
        const account = Number(record.paymentAccount ?? 0);
        const amount = Number(record.amount || 0);
        if (!Number.isInteger(account) || account < 0 || account > 2 || !Number.isFinite(amount) || amount <= 0 || amount > state.balances[account]) throw new Error("رصيد الحساب المختار لا يكفي لصرف السلفة؛ لم يتم إنشاء السجل.");
        ensureFinanceAccount(state, "1203", "سلف الموظفين", "12");
        state.balances[account] -= amount;
        record.status = "تم الصرف";
        record.paid = 0;
        record.remaining = Math.round(amount * 100) / 100;
        record.disbursementJournalId = operation.id;
        record.disbursementAccount = account;
        record.disbursementMethod = String(record.paymentMethod || "نقدي");
        addLedger(state, operation, account, -amount, "صرف سلفة " + String(record.employeeId || ""));
        addTransaction(state, operation, "صرف سلفة", "سلفة موظف", account, amount);
        postHrmsCashJournal(state, operation, account, amount, "1203", "صرف سلفة موظف " + String(record.employeeId || ""), record.branchId);
      }
      if (existing >= 0) rows[existing] = { ...rows[existing], ...record };
      else rows.unshift(record);
      if (kind === "shifts") {
        const assignedIds = new Set((Array.isArray(record.assignedEmployeeIds) ? record.assignedEmployeeIds : []).map(String));
        const shiftId = String(record.id);
        const shiftName = String(record.name || "");
        state.hrms.employees.forEach(employee => {
          const wasAssignedHere = String(employee.shiftId || "") === shiftId || String(employee.shiftId || "") === shiftName;
          if (assignedIds.has(employee.id)) employee.shiftId = shiftId;
          else if (wasAssignedHere) delete employee.shiftId;
        });
      }
      break;
    }
    case "hrms.payroll.payment": {
      const requested = Array.isArray(payload.payments) ? payload.payments as Array<{recordId:string;amount:number;account:number;method?:string}> : [];
      if (!requested.length) throw new Error("حدد قسيمة راتب واحدة على الأقل للدفع.");
      const unique = new Set<string>();
      const prepared = requested.map((item) => {
        const record = state.hrms.payroll.find((row) => row.id === String(item.recordId || ""));
        const amount = Math.round(Number(item.amount) * 100) / 100;
        const account = Number(item.account);
        if (!record || !["معتمد", "مدفوع جزئيًا"].includes(String(record.status || ""))) throw new Error("الدفع متاح للقسائم المعتمدة أو المدفوعة جزئيًا فقط.");
        if (unique.has(record.id)) throw new Error("لا يمكن تكرار القسيمة نفسها في عملية الدفع.");
        unique.add(record.id);
        const remaining = Math.round((Number(record.net || 0) - Number(record.paidAmount || 0)) * 100) / 100;
        if (!Number.isFinite(amount) || amount <= 0 || amount > remaining + 0.001) throw new Error("قيمة الدفع يجب أن تكون أكبر من صفر ولا تتجاوز المتبقي للقسيمة.");
        if (!Number.isInteger(account) || account < 0 || account > 2 || amount > state.balances[account]) throw new Error("رصيد أحد الحسابات المختارة لا يكفي لإتمام الدفع.");
        return { record, amount, account, method: String(item.method || "تحويل بنكي"), remaining };
      });
      const totalsByAccount = new Map<number, number>();
      for (const item of prepared) totalsByAccount.set(item.account, (totalsByAccount.get(item.account) || 0) + item.amount);
      for (const [account, total] of totalsByAccount) if (total > state.balances[account] + 0.001) throw new Error("إجمالي الدفعات المحددة يتجاوز رصيد الحساب المختار.");
      for (const item of prepared) {
        const {record, amount, account, method} = item;
        if (!state.journalEntries.some((entry) => entry.id === "payroll-accrual:" + record.id)) {
          postHrmsPayrollAccrualJournal(state, operation, record);
        }
        const paymentOperation = {...operation, id: operation.id + "-" + record.id + "-" + String((Array.isArray(record.payments) ? record.payments.length : 0) + 1)};
        state.balances[account] -= amount;
        addLedger(state, paymentOperation, account, -amount, "صرف راتب " + String(record.month || ""));
        addTransaction(state, paymentOperation, "صرف مرتبات", "مسير " + String(record.month || ""), account, amount);
        postHrmsPayrollSettlementJournal(state, paymentOperation, account, amount, "سداد رواتب مستحقة " + String(record.month || "") + " · " + String(record.employeeId || ""), record.branchId);
        const payments = Array.isArray(record.payments) ? record.payments as Array<Record<string, unknown>> : [];
        const payment = {id: paymentOperation.id, amount, account, method, date: String(payload.date || today()), journalId: paymentOperation.id};
        record.payments = [...payments, payment] as HRMSRecord["payments"];
        record.paidAmount = Math.round((Number(record.paidAmount || 0) + amount) * 100) / 100;
        record.status = record.paidAmount + 0.001 >= Number(record.net || 0) ? "تم الصرف" : "مدفوع جزئيًا";

      }
      break;
    }
    case "hrms.payroll.payment.delete": {
      const record = state.hrms.payroll.find((row) => row.id === String(payload.recordId || ""));
      if (!record) throw new Error("قسيمة الراتب غير موجودة.");
      const payments = Array.isArray(record.payments) ? record.payments as Array<Record<string, unknown>> : [];
      const payment = payments.find((entry) => entry.id === String(payload.paymentId || ""));
      if (!payment) throw new Error("دفعة الراتب غير موجودة أو سبق حذفها.");
      const journal = state.journalEntries.find((entry) => entry.id === String(payment.journalId || payment.id));
      if (!journal || state.journalEntries.some((entry) => entry.reversalOf === journal.id)) throw new Error("تعذر عكس قيد الدفعة أو سبق عكسه.");
      const accountIndex = Number(payment.account);
      if (!Number.isInteger(accountIndex) || accountIndex < 0 || accountIndex > 2) throw new Error("حساب الدفعة غير معروف.");
      const amount = Number(payment.amount || 0);
      state.balances[accountIndex] += amount;
      const reversalId = operation.id;
      appendBalancedJournal(state, {id:reversalId,no:"HR-PAY-R-"+reversalId.slice(0,12),date:today(),description:"عكس دفعة راتب "+String(record.month||""),source:"عكس صرف رواتب",lines:journal.lines.map(line=>({...line,debit:line.credit,credit:line.debit,note:"عكس "+line.note})),total:journal.total,status:"تمت",createdAt:operation.createdAt||nowIso(),sourceDocumentId:record.id,reversalOf:journal.id,autoGenerated:true});
      addLedger(state, operation, accountIndex, amount, "عكس دفعة راتب " + String(record.month || ""));
      record.payments = payments.filter(entry => entry.id !== payment.id) as HRMSRecord["payments"];
      record.paidAmount = Math.max(0, Math.round((Number(record.paidAmount || 0) - amount) * 100) / 100);
      record.status = Number(record.paidAmount || 0) > 0 ? "مدفوع جزئيًا" : "معتمد";

      break;
    }
    case "hrms.payroll.unapprove": {
      const record = state.hrms.payroll.find((row) => row.id === String(payload.recordId || ""));
      if (!record || !["معتمد", "مدفوع جزئيًا"].includes(String(record.status || ""))) throw new Error("لا يمكن إلغاء اعتماد هذه القسيمة.");
      if (Number(record.paidAmount || 0) > 0 || (Array.isArray(record.payments) && record.payments.length)) throw new Error("احذف دفعات القسيمة أولًا قبل إلغاء الاعتماد.");
      const journal = state.journalEntries.find((entry) => entry.id === "payroll-accrual:" + record.id);
      if (journal) {
        if (state.journalEntries.some((entry) => entry.reversalOf === journal.id)) throw new Error("سبق عكس قيد استحقاق الراتب.");
        const reversalId = operation.id;
        appendBalancedJournal(state, {id:reversalId,no:"HR-AC-R-"+reversalId.slice(0,12),date:today(),description:"عكس استحقاق راتب "+String(record.month||""),source:"عكس استحقاق رواتب",lines:journal.lines.map(line=>({...line,debit:line.credit,credit:line.debit,note:"عكس "+line.note})),total:journal.total,status:"تمت",createdAt:operation.createdAt||nowIso(),sourceDocumentId:record.id,reversalOf:journal.id,autoGenerated:true});
        state.exp = Math.max(0, Math.round((state.exp - Number(record.gross ?? (Number(record.basic||0)+Number(record.allowances||0)))) * 100) / 100);
      }
      for (const loan of state.hrms.loans) {
        const repayments = Array.isArray(loan.repayments) ? loan.repayments : [];
        const applied = repayments.filter(entry => entry.source === "payroll" && entry.payrollId === record.id);
        if (!applied.length) continue;
        const reversedAmount = applied.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
        loan.paid = Math.max(0, Math.round((Number(loan.paid || 0) - reversedAmount) * 100) / 100);
        loan.remaining = Math.max(0, Math.round((Number(loan.amount || 0) - Number(loan.paid || 0)) * 100) / 100);
        loan.status = loan.remaining <= 0.001 ? "مسدد بالكامل" : Number(loan.paid || 0) > 0 ? "مسدد جزئياً" : "تم الصرف";
        loan.repayments = repayments.filter(entry => !(entry.source === "payroll" && entry.payrollId === record.id));
      }
      record.status = "مسودة";
      record.paidAmount = 0;
      break;
    }
    case "hrms.payroll.run.delete": {
      const runId = String(payload.runId || "");
      const records = state.hrms.payroll.filter((row) => row.runId === runId);
      if (!runId || !records.length) throw new Error("مسير الرواتب غير موجود.");
      if (records.some((record) => record.status !== "مسودة" || Number(record.paidAmount || 0) > 0 || (Array.isArray(record.payments) && record.payments.length))) throw new Error("أعد القسائم إلى مسودة واحذف جميع الدفعات قبل حذف المسير.");
      if (records.some((record) => state.journalEntries.some((entry) => entry.id === "payroll-accrual:" + record.id && !state.journalEntries.some((reverse) => reverse.reversalOf === entry.id)))) throw new Error("يوجد قيد استحقاق غير معكوس؛ ألغ اعتماد القسائم أولًا.");
      const preferences = state.systemSettings.preferences || {};
      const commissionConfig = (preferences.commissions || {}) as Record<string, unknown>;
      const commissionEntries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
      const recordIds = new Set(records.map(record => record.id));
      commissionEntries.filter(entry => recordIds.has(String(entry.payrollId || ""))).forEach(entry => {
        delete entry.payrollId; delete entry.payrollMonth;
        entry.status = entry.kind === "return" ? "معلقة" : "مستحقة";
      });
      commissionConfig.entries = commissionEntries;
      state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      state.hrms.rewards.filter(row => recordIds.has(String(row.payrollId || ""))).forEach(row => { delete row.payrollId; });
      state.hrms.payroll = state.hrms.payroll.filter((row) => row.runId !== runId);
      break;
    }
    case "hrms.status": {
      const kind = String(payload.kind || "");
      const allowed = ["leaves", "payroll", "loans", "applicants"];
      if (!allowed.includes(kind)) throw new Error("نوع طلب الموارد البشرية غير مدعوم.");
      const rows = state.hrms[kind as keyof ShopSnapshot["hrms"]];
      const record = rows.find((row) => row.id === String(payload.recordId || ""));
      if (!record) throw new Error("السجل غير موجود.");
      if (kind === "payroll" && record.status === "تم الصرف") throw new Error("تم الصرف بالفعل لهذا المرتب ولا يمكن إعادة اعتماده أو صرفه مرة أخرى.");
      if (kind === "loans" && ["تم الصرف", "مسدد بالكامل"].includes(String(record.status || ""))) {
        throw new Error("تم الصرف بالفعل للسلفة أو تم سدادها بالكامل ولا يمكن إعادة فتح قرارها.");
      }
      const nextStatus = String(payload.status || "");
      if (kind === "leaves") {
        if (!["معتمد", "مرفوض"].includes(nextStatus)) throw new Error("حالة الإجازة غير صحيحة.");
        if (!["معلق", ""].includes(String(record.status || ""))) throw new Error("تم البت في طلب الإجازة ولا يمكن تغيير القرار مرة أخرى.");
        if (nextStatus === "معتمد" && String(record.deductAnnualBalance || "نعم") !== "لا") {
          const employee = state.hrms.employees.find((entry) => entry.id === record.employeeId);
          const from = String(record.from || ""), to = String(record.to || "");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from.slice(0, 4) !== to.slice(0, 4)) throw new Error("الإجازة التي تخصم من الرصيد السنوي يجب أن تقع داخل سنة ميلادية واحدة.");
          const hr = (state.systemSettings.preferences?.hr || {}) as Record<string, unknown>;
          const policies = Array.isArray(hr.leavePolicies) ? hr.leavePolicies as Array<Record<string, unknown>> : [];
          const contract = state.hrms.contracts.filter(item => item.employeeId === record.employeeId && String(item.startDate || "") <= from && (!item.endDate || String(item.endDate) >= from)).sort((a,b)=>String(b.startDate||"").localeCompare(String(a.startDate||"")))[0];
          const policy = policies.find(item => String(item.name || "") === String(contract?.leavePolicy || ""));
          const maxConsecutive = Number(policy?.maxConsecutiveDays || 365);
          if (Number(record.days || 0) > maxConsecutive) throw new Error("عدد أيام الإجازة يتجاوز الحد الأقصى المتتالي في سياسة الموظف.");
          const annualDays = Number(employee?.annualLeaveDays ?? policy?.annualDays ?? 0);
          const hireDate = String(contract?.startDate || employee?.hireDate || from);
          const requestDate = new Date(from + "T00:00:00Z");
          const monthsEmployed = Math.max(0, Math.min(12, (requestDate.getUTCFullYear()-new Date(hireDate+"T00:00:00Z").getUTCFullYear())*12 + requestDate.getUTCMonth()-new Date(hireDate+"T00:00:00Z").getUTCMonth() + 1));
          const accruedEntitlement = policy?.prorate === false ? annualDays : Math.round(annualDays * monthsEmployed / 12 * 100) / 100;
          const entitlement = annualDays > 0 ? Math.min(annualDays, accruedEntitlement) : 0;
          const used = state.hrms.leaves.filter((entry) => entry.id !== record.id && entry.employeeId === record.employeeId && entry.status === "معتمد" && String(entry.deductAnnualBalance || "نعم") !== "لا" && String(entry.from || "").slice(0, 4) === from.slice(0, 4)).reduce((total, entry) => total + Number(entry.days || 0), 0);
          if (annualDays > 0 && used + Number(record.days || 0) > entitlement + 0.0001) throw new Error("لا يمكن اعتماد الإجازة؛ عدد الأيام المطلوبة يتجاوز الرصيد السنوي المتبقي للموظف (" + Math.max(0, entitlement-used).toFixed(2) + " يوم).");
        }
      }
      if (kind === "payroll") {
        if (!["معتمد", "مرفوض", "تم الصرف"].includes(nextStatus)) throw new Error("حالة المرتب غير صحيحة.");
        if (["معتمد", "مرفوض"].includes(nextStatus) && !["مسودة", "معلق", ""].includes(String(record.status || ""))) {
          throw new Error("تم البت في مسير المرتب ولا يمكن تغيير القرار مرة أخرى.");
        }
        if (nextStatus === "تم الصرف" && record.status !== "معتمد") throw new Error("اعتمد مسير المرتب قبل الصرف.");
      }
      if (kind === "loans") {
        if (!["معتمد", "مرفوض", "تم الصرف"].includes(nextStatus)) throw new Error("حالة السلفة غير صحيحة.");
        if (["معتمد", "مرفوض"].includes(nextStatus) && !["معلق", ""].includes(String(record.status || ""))) {
          throw new Error("تم البت في طلب السلفة ولا يمكن تغيير القرار مرة أخرى.");
        }
        if (nextStatus === "تم الصرف" && record.status !== "معتمد") throw new Error("اعتمد السلفة قبل صرفها.");
      }
      if (kind === "applicants" && !["مقابلة", "مقبول", "مرفوض", "تم التعيين"].includes(nextStatus)) {
        throw new Error("مرحلة التوظيف غير صحيحة.");
      }

      if (kind === "payroll" && nextStatus === "معتمد" && record.status !== "معتمد") {
        const deductions = Array.isArray(record.loanDeductions) ? record.loanDeductions as Array<{loanId:string;amount:number}> : [];
        for (const deduction of deductions) {
          const loan = state.hrms.loans.find(entry => entry.id === deduction.loanId && entry.employeeId === record.employeeId && ["تم الصرف", "مسدد جزئياً"].includes(String(entry.status || "")));
          const remaining = loan ? Number(loan.remaining ?? Math.max(0, Number(loan.amount || 0) - Number(loan.paid || 0))) : 0;
          if (!loan || !Number.isFinite(Number(deduction.amount)) || Number(deduction.amount) <= 0 || Number(deduction.amount) > remaining + 0.001) throw new Error("تعذر اعتماد قسط السلفة في مسير الراتب؛ راجع رصيد السلفة.");
        }
        postHrmsPayrollAccrualJournal(state, operation, record);
        for (const deduction of deductions) {
          const loan = state.hrms.loans.find(entry => entry.id === deduction.loanId)!;
          const paid = Math.round((Number(loan.paid || 0) + Number(deduction.amount)) * 100) / 100;
          loan.paid = paid;
          loan.remaining = Math.max(0, Math.round((Number(loan.amount || 0) - paid) * 100) / 100);
          if (loan.remaining <= 0.001) { loan.remaining = 0; loan.status = "مسدد بالكامل"; }
          else loan.status = "مسدد جزئياً";
          const repayments = Array.isArray(loan.repayments) ? loan.repayments : [];
          loan.repayments = [...repayments, {id:operation.id+"-"+loan.id,date:String(record.dueDate || (String(record.month || "")+"-01")),amount:Number(deduction.amount),account:-1,method:"خصم آلي من مسير الراتب",note:"خصم آلي من "+String(record.runName||record.month||"مسير الرواتب"),source:"payroll",payrollId:record.id}];
        }
      }

      if (kind === "payroll" && nextStatus === "تم الصرف") {
        const account = Number(payload.account ?? 0);
        const amount = Number(record.net || 0);
        const loanDeductions = Array.isArray(record.loanDeductions)
          ? record.loanDeductions as Array<{ loanId: string; amount: number }>
          : [];
        const loanTotal = loanDeductions.reduce((sum, row) => sum + Number(row.amount || 0), 0);
        if (!Number.isInteger(account) || account < 0 || account > 2 || !Number.isFinite(amount) || amount <= 0 || amount > state.balances[account]) {
          throw new Error("رصيد الحساب المختار لا يكفي لصرف المرتب.");
        }
        if (!Number.isFinite(loanTotal) || loanTotal < 0) throw new Error("خصومات السلف المسجلة في المسير غير صحيحة.");
        ensureFinanceAccount(state, "53", "مصروفات إدارية وعمومية", "5");
        ensureFinanceAccount(state, "5309", "مصروف الرواتب والأجور", "53");
        if (loanTotal > 0) ensureFinanceAccount(state, "1203", "سلف الموظفين", "12");
        state.balances[account] -= amount;
        if (!state.journalEntries.some((entry) => entry.id === "payroll-accrual:" + record.id)) state.exp += amount + loanTotal;
        addLedger(state, operation, account, -amount, "صرف مرتبات " + String(record.month || ""));
        addTransaction(state, operation, "صرف مرتبات", "مسير " + String(record.month || ""), account, amount);
        const accrualExists = state.journalEntries.some((entry) => entry.id === "payroll-accrual:" + record.id);
        if (accrualExists) {
          postHrmsPayrollSettlementJournal(state, operation, account, amount, "سداد رواتب مستحقة " + String(record.month || "") + " · " + String(record.employeeId || ""), record.branchId);
        }
        if (!accrualExists) {
          postHrmsCashJournal(state, operation, account, amount, "5309", "صرف مرتبات " + String(record.month || ""), record.branchId);
        }
      }

      if (kind === "loans" && nextStatus === "تم الصرف") {
        if (record.status === "تم الصرف" || record.disbursementJournalId) throw new Error("تم صرف السلفة بالفعل؛ لا يمكن تكرار الصرف.");
        const account = Number(payload.account ?? 0);
        const amount = Number(record.amount || 0);
        if (!Number.isInteger(account) || account < 0 || account > 2 || !Number.isFinite(amount) || amount <= 0 || amount > state.balances[account]) {
          throw new Error("رصيد الحساب المختار لا يكفي لصرف السلفة.");
        }
        ensureFinanceAccount(state, "1203", "سلف الموظفين", "12");
        state.balances[account] -= amount;
        record.paid = 0;
        record.remaining = Math.round(amount * 100) / 100;
        record.disbursementJournalId = operation.id;
        record.disbursementAccount = account;
        record.disbursementMethod = String(record.paymentMethod || "نقدي");
        addLedger(state, operation, account, -amount, "صرف سلفة " + String(record.employeeId || ""));
        addTransaction(state, operation, "صرف سلفة", "سلفة موظف", account, amount);
        postHrmsCashJournal(state, operation, account, amount, "1203", "صرف سلفة موظف " + String(record.employeeId || ""));
      }
      record.decidedBy = String(payload.decidedBy || "");
      record.decidedAt = opDate;
      record.decisionNote = String(payload.note || "").trim();
      record.status = nextStatus;
      break;
    }
    case "hrms.loan.repayment": {
      const loanId = String(payload.loanId || "");
      const loan = state.hrms.loans.find((row) => row.id === loanId);
      if (!loan || !["تم الصرف", "مسدد جزئياً"].includes(String(loan.status || ""))) throw new Error("السلفة غير موجودة أو لم يتم صرفها بعد.");
      const amount = Number(payload.amount);
      const account = Number(payload.account ?? 0);
      const paid = Number(loan.paid || 0);
      const outstanding = Math.max(0, Number(loan.amount || 0) - paid);
      if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding + 0.001) {
        throw new Error("قيمة القسط يجب أن تكون أكبر من صفر ولا تتجاوز المتبقي من السلفة.");
      }
      if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("حساب التحصيل غير صحيح.");
      ensureFinanceAccount(state, "1203", "سلف الموظفين", "12");
      const description = "تحصيل قسط سلفة " + String(loan.employeeId || "") + " · " + loanId;
      loan.paid = Math.round((paid + amount) * 100) / 100;
      state.balances[account] += amount;
      const remaining = Math.max(0, Math.round((Number(loan.amount || 0) - loan.paid) * 100) / 100);
      loan.remaining = remaining;
      if (remaining <= 0.001) {
        loan.remaining = 0;
        loan.status = "مسدد بالكامل";
      } else {
        loan.status = "مسدد جزئياً";
      }
      const repayments = Array.isArray(loan.repayments) ? loan.repayments : [];
      loan.repayments = [...repayments, {
        id: operation.id, date: String(payload.date || opDate || today()), amount,
        account, method: String(payload.method || "نقدي"), note: String(payload.note || "").trim(), source: "manual"
      }];
      addLedger(state, operation, account, amount, description);
      addTransaction(state, operation, "تحصيل قسط سلفة", description, account, amount);
      postHrmsLoanRepaymentJournal(state, operation, account, amount, description, loan.branchId);
      break;
    }
    case "partner.save": {
      const input = payload.partner as Partial<BusinessPartner>;
      const name = String(input?.name || "").trim();
      const id = String(input?.id || operation.id);
      const branchId = String(input?.branchId || primaryBranchId(state));
      if (!name) throw new Error("اسم الشريك مطلوب.");
      if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر فرعًا نشطًا للشريك.");
      const existing = state.businessPartners.find((row) => row.id === id);
      if (existing && existing.branchId !== branchId && state.partnerMovements.some((row) => row.partnerId === id)) {
        throw new Error("لا يمكن نقل الشريك إلى فرع آخر بعد تسجيل حركات له؛ احتفظ بسجل الحركات في فرعه الأصلي.");
      }
      const clean: BusinessPartner = {
        id, name, phone: String(input.phone || "").trim().slice(0, 40), branchId,
        notes: String(input.notes || "").trim().slice(0, 2000),
        createdAt: existing?.createdAt || opDate, updatedAt: opDate, off: existing?.off || false
      };
      if (existing) Object.assign(existing, clean);
      else state.businessPartners.unshift(clean);
      break;
    }
    case "partner.toggle": {
      const partner = state.businessPartners.find((row) => row.id === String(payload.partnerId || ""));
      if (!partner) throw new Error("الشريك غير موجود.");
      partner.off = Boolean(payload.off);
      partner.updatedAt = opDate;
      break;
    }
    case "partner.movement.create": {
      const input = payload.movement as Partial<BusinessPartnerMovement>;
      if (!input || typeof input !== "object") throw new Error("بيانات حركة الشريك غير مكتملة.");
      const partnerId = String(input.partnerId || "");
      const partner = state.businessPartners.find((row) => row.id === partnerId && !row.off);
      if (!partner) throw new Error("الشريك غير موجود أو موقوف.");
      const branchId = String(input.branchId || payload.branchId || partner.branchId || "");
      if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر فرعًا نشطًا للحركة.");
      const date = String(input.date || today());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00"))) throw new Error("تاريخ حركة الشريك غير صحيح.");
      if (isAccountingDateClosed(state, date)) throw new Error("لا يمكن تسجيل حركة داخل فترة محاسبية مغلقة.");
      const kind = input.kind as BusinessPartnerMovement["kind"];
      if (!["بضاعة واردة", "بضاعة صادرة", "رصيد افتتاحي لدى الشريك", "رصيد افتتاحي نقدي", "أموال واردة", "أموال صادرة", "سداد مورد بواسطة الشريك"].includes(String(kind))) {
        throw new Error("نوع حركة الشريك غير صحيح.");
      }
      const movementId = String(input.id || operation.id);
      if (state.partnerMovements.some((row) => row.id === movementId)) throw new Error("رقم حركة الشريك مستخدم بالفعل.");
      const rawAttachments = Array.isArray(input.attachments) ? input.attachments as PartyAttachment[] : [];
      if (rawAttachments.some((file) => !file || typeof file.name !== "string" || typeof file.dataUrl !== "string" ||
          !file.dataUrl.startsWith("data:") || !Number.isFinite(Number(file.size)) || Number(file.size) < 0 || Number(file.size) > 2 * 1024 * 1024)) {
        throw new Error("أحد مرفقات الحركة غير صالح أو يتجاوز 2 ميجابايت.");
      }
      if (rawAttachments.reduce((total, file) => total + Number(file.size || 0), 0) > 5 * 1024 * 1024) {
        throw new Error("إجمالي مرفقات حركة الشريك يتجاوز 5 ميجابايت.");
      }
      const note = String(input.note || "").trim().slice(0, 2000);
      if (kind === "رصيد افتتاحي نقدي") {
        const amount = Math.round(Number(input.amount) * 100) / 100;
        if (!Number.isFinite(amount) || Math.abs(amount) < 0.01) throw new Error("أدخل رصيدًا افتتاحيًا صحيحًا؛ الموجب مستحق للشريك والسالب مستحق للمنشأة.");
        ensureFinanceAccount(state, "2", "الخصوم", "");
        ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2");
        ensureFinanceAccount(state, "2102", "الحساب الجاري للشركاء", "21");
        ensureFinanceAccount(state, "3", "حقوق الملكية", "");
        ensureFinanceAccount(state, "39", "أرصدة افتتاحية وتسويات", "3");
        ensureFinanceAccount(state, "3999", "حساب موازنة الأرصدة الافتتاحية", "39");
        const previousBalance = state.partnerMovements.filter((row) => row.partnerId === partnerId &&
          (row.kind === "رصيد افتتاحي نقدي" || row.kind === "أموال واردة" || row.kind === "أموال صادرة" || row.kind === "سداد مورد بواسطة الشريك"))
          .reduce((sum, row) => sum + (row.kind === "أموال صادرة" ? -Number(row.amount || 0) : Number(row.amount || 0)), 0);
        appendBalancedJournal(state, {
          id: "partner-journal:" + movementId, no: "PART-" + movementId.replace(/[^A-Za-z0-9_-]/g, "").slice(-28),
          date, branchId, description: "رصيد افتتاحي نقدي للشريك " + partner.name + (note ? " · " + note : ""),
          source: "رصيد افتتاحي شريك",
          lines: amount > 0
            ? [{ account: "3999", note: "مقابل الأرصدة الافتتاحية للشريك " + partner.name, debit: amount, credit: 0 },
               { account: "2102", note: "رصيد مستحق للشريك " + partner.name, debit: 0, credit: amount }]
            : [{ account: "2102", note: "رصيد مدين على الشريك " + partner.name, debit: Math.abs(amount), credit: 0 },
               { account: "3999", note: "مقابل الأرصدة الافتتاحية للشريك " + partner.name, debit: 0, credit: Math.abs(amount) }],
          total: Math.abs(amount), status: "تمت", createdAt: opDate
        });
        state.partnerMovements.unshift({
          id: movementId, partnerId, date, branchId, kind, amount, note, attachments: rawAttachments,
          moneyBalanceAfter: Math.round((previousBalance + amount) * 100) / 100,
          createdBy: String(input.createdBy || ""), createdAt: opDate
        });
      } else if (kind === "أموال واردة" || kind === "أموال صادرة") {
        const amount = Math.round(Number(input.amount) * 100) / 100;
        const account = Number(input.account);
        requirePositive(amount, "مبلغ حركة الشريك");
        if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("اختر حسابًا ماليًا صحيحًا.");
        if (kind === "أموال صادرة" && Number(state.balances[account] || 0) + 0.0001 < amount) {
          throw new Error("رصيد " + ["الخزينة", "البنك", "المحفظة"][account] + " لا يكفي لصرف المبلغ للشريك.");
        }
        const cashCode = cashAccountCode(state, account);
        ensureFinanceAccount(state, "2", "الخصوم", "");
        ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2");
        ensureFinanceAccount(state, "2102", "الحساب الجاري للشركاء", "21");
        const cashSign = kind === "أموال واردة" ? 1 : -1;
        state.balances[account] = Math.round((Number(state.balances[account] || 0) + cashSign * amount) * 100) / 100;
        addLedger(state, operation, account, cashSign * amount, kind + " · " + partner.name, date, branchId);
        addTransaction(state, operation, kind, partner.name + (note ? " · " + note : ""), account, amount);
        const journalId = "partner-journal:" + movementId;
        const cashLine = kind === "أموال واردة"
          ? { account: cashCode, note: "مبلغ مستلم من الشريك " + partner.name, debit: amount, credit: 0 }
          : { account: cashCode, note: "مبلغ منصرف للشريك " + partner.name, debit: 0, credit: amount };
        const partnerLine = kind === "أموال واردة"
          ? { account: "2102", note: "الحساب الجاري للشريك " + partner.name, debit: 0, credit: amount }
          : { account: "2102", note: "الحساب الجاري للشريك " + partner.name, debit: amount, credit: 0 };
        appendBalancedJournal(state, {
          id: journalId, no: "PART-" + movementId.replace(/[^A-Za-z0-9_-]/g, "").slice(-28),
          date, branchId, description: kind + " · " + partner.name + (note ? " · " + note : ""),
          source: "حركة شريك", lines: [cashLine, partnerLine], total: amount,
          status: "تمت", createdAt: opDate
        });
        const previousBalance = state.partnerMovements.filter((row) => row.partnerId === partnerId &&
          (row.kind === "رصيد افتتاحي نقدي" || row.kind === "أموال واردة" || row.kind === "أموال صادرة" || row.kind === "سداد مورد بواسطة الشريك"))
          .reduce((sum, row) => sum + (row.kind === "أموال صادرة" ? -Number(row.amount || 0) : Number(row.amount || 0)), 0);
        state.partnerMovements.unshift({
          id: movementId, partnerId, date, branchId, kind, amount, account: account as AccountIndex,
          note, attachments: rawAttachments, moneyBalanceAfter: Math.round((previousBalance + cashSign * amount) * 100) / 100,
          createdBy: String(input.createdBy || ""), createdAt: opDate
        });
      } else if (kind === "سداد مورد بواسطة الشريك") {
        const amount = Math.round(Number(input.amount) * 100) / 100;
        requirePositive(amount, "مبلغ سداد المورد عن طريق الشريك");
        const supplierId = String(input.supplierPartyId || "");
        const supplier = state.parties.find((row) => row.id === supplierId && row.c === 0 && !row.off);
        if (!supplier) throw new Error("اختر موردًا نشطًا صحيحًا لسداد مديونيته.");
        if (supplier.branchId && supplier.branchId !== branchId && !isPartyAvailableInBranch(state, supplier, branchId)) {
          throw new Error("المورد غير متاح في الفرع المحدد.");
        }
        const supplierBalance = partyBalanceForBranch(state, supplier, branchId);
        if (supplierBalance <= 0 || amount > supplierBalance + 0.009) {
          throw new Error("مبلغ السداد أكبر من مديونية المورد الحالية في هذا الفرع. المديونية: " + supplierBalance);
        }
        ensureFinanceAccount(state, "2", "الخصوم", "");
        ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2");
        ensureFinanceAccount(state, "2101", "الموردون", "21");
        ensureFinanceAccount(state, "2102", "الحساب الجاري للشركاء", "21");
        changePartyBalance(state, supplier, branchId, -amount);
        addPartyMovement(state, operation, supplier, -amount, "سداد مديونية المورد بواسطة الشريك " + partner.name, date, branchId);
        const previousBalance = state.partnerMovements.filter((row) => row.partnerId === partnerId &&
          (row.kind === "أموال واردة" || row.kind === "أموال صادرة" || row.kind === "سداد مورد بواسطة الشريك"))
          .reduce((sum, row) => sum + (row.kind === "أموال صادرة" ? -Number(row.amount || 0) : Number(row.amount || 0)), 0);
        const journalId = "partner-journal:" + movementId;
        appendBalancedJournal(state, {
          id: journalId, no: "PART-" + movementId.replace(/[^A-Za-z0-9_-]/g, "").slice(-28),
          date, branchId,
          description: "سداد مورد بواسطة الشريك " + partner.name + " · " + supplier.n +
            (String(input.supplierInvoiceRef || "").trim() ? " · فاتورة " + String(input.supplierInvoiceRef).trim() : ""),
          source: "سداد مورد بواسطة شريك",
          lines: [
            { account: "2101", note: "تخفيض مديونية المورد " + supplier.n, debit: amount, credit: 0 },
            { account: "2102", note: "إثبات المبلغ المستحق للشريك " + partner.name, debit: 0, credit: amount }
          ],
          total: amount, status: "تمت", createdAt: opDate
        });
        state.partnerMovements.unshift({
          id: movementId, partnerId, date, branchId, kind, amount,
          supplierPartyId: supplier.id, supplierName: supplier.n,
          supplierInvoiceRef: String(input.supplierInvoiceRef || "").trim().slice(0, 100),
          note, attachments: rawAttachments,
          moneyBalanceAfter: Math.round((previousBalance + amount) * 100) / 100,
          createdBy: String(input.createdBy || ""), createdAt: opDate
        });
      } else {
        const rawLines = Array.isArray(input.lines) ? input.lines as Array<Record<string, unknown>> : [];
        if (!rawLines.length) throw new Error("أضف صنفًا واحدًا على الأقل إلى حركة البضاعة.");
        const grouped = new Map<string, { itemId: string; variantId?: string; quantity: number }>();
        rawLines.forEach((line) => {
          const itemId = String(line.itemId || "");
          const variantId = String(line.variantId || "") || undefined;
          const quantity = Number(line.quantity);
          requirePositive(quantity, "كمية الصنف");
          const key = itemId + "::" + String(variantId || "");
          const current = grouped.get(key) || { itemId, ...(variantId ? { variantId } : {}), quantity: 0 };
          current.quantity = Math.round((current.quantity + quantity) * 1000000) / 1000000;
          grouped.set(key, current);
        });
        const normalizedLines: BusinessPartnerMovementLine[] = [];
        let stockIndex = 0;
        grouped.forEach((line) => {
          const item = findItem(state, line.itemId);
          if (item.kind === "service") throw new Error("لا يمكن تسجيل خدمة كحركة بضاعة: " + item.n);
          const variant = line.variantId ? item.variants?.find((row) => row.id === line.variantId && !row.off) : undefined;
          if (item.variants?.length && !variant) throw new Error("اختر متغيرًا صحيحًا للصنف: " + item.n);
          if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف: " + item.n);
          const currentHeld = state.partnerMovements.filter((row) => row.partnerId === partnerId &&
            (row.kind === "بضاعة صادرة" || row.kind === "بضاعة واردة" || row.kind === "رصيد افتتاحي لدى الشريك"))
            .reduce((total, row) => total + (row.lines || [])
              .filter((entry) => entry.itemId === item.id && String(entry.variantId || "") === String(variant?.id || ""))
              .reduce((sum, entry) => sum + (row.kind === "بضاعة واردة" ? -Number(entry.quantity || 0) : Number(entry.quantity || 0)), 0), 0);
          if (kind === "بضاعة واردة" && currentHeld + 0.000001 < line.quantity) {
            throw new Error("الكمية الواردة من الشريك أكبر من الرصيد المسجل لديه من الصنف " + item.n + ". سجّل رصيدًا افتتاحيًا لديه أولًا عند الحاجة.");
          }
          const stockBucket = variant ? variant.stock : item.stock;
          const currentStock = Number(stockBucket[branchId] || 0);
          const stockDelta = kind === "بضاعة صادرة" ? -line.quantity : kind === "بضاعة واردة" ? line.quantity : 0;
          if (stockDelta < 0) {
            const reserved = getReservedStock(state, branchId, item.id, variant?.id);
            if (currentStock - reserved + 0.000001 < line.quantity) {
              throw new Error("الرصيد المتاح في مخزن الفرع لا يكفي لصرف " + item.n + " للشريك. المتاح: " + Math.max(0, currentStock - reserved));
            }
          }
          if (stockDelta) {
            stockBucket[branchId] = Math.round((currentStock + stockDelta) * 1000000) / 1000000;
            if (variant) {
              item.stock[branchId] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[branchId] || 0), 0);
            }
            state.stockLog.unshift({
              id: operation.id + "-partner-stock-" + stockIndex++, date,
              type: kind === "بضاعة صادرة" ? "صرف للشريك" : "استلام من الشريك",
              itemId: item.id, ...(variant ? { variantId: variant.id } : {}), branchId,
              quantity: stockDelta, unitCost: Number(variant?.cost ?? item.cost ?? 0),
              note: partner.name + (note ? " · " + note : ""), sourceDocumentId: movementId
            });
          }
          normalizedLines.push({
            itemId: item.id, itemName: item.n, ...(variant ? { variantId: variant.id, variantLabel: variant.color + " · " + variant.size } : {}),
            quantity: line.quantity, unitCost: Number(variant?.cost ?? item.cost ?? 0),
            quantityAfter: Math.round((currentHeld + (kind === "بضاعة واردة" ? -line.quantity : line.quantity)) * 1000000) / 1000000
          });
        });
        state.partnerMovements.unshift({
          id: movementId, partnerId, date, branchId, kind, lines: normalizedLines,
          note, attachments: rawAttachments, createdBy: String(input.createdBy || ""), createdAt: opDate
        });
      }
      break;
    }
    case "party.save": {
      const input = payload.party as Party;
      if (!input || !String(input.n || "").trim()) throw new Error("اسم العميل أو المورد مطلوب.");
      const existing = input.id ? state.parties.find((x) => x.id === input.id) : undefined;
      const partyBranchId = String(existing?.branchId || input.branchId || primaryBranchId(state));
      const balanceBranchId = String(payload.balanceBranchId || input.branchId || partyBranchId);
      if (partyBranchId && !state.branches.some((branch) => branch.id === partyBranchId && !branch.off)) throw new Error("الفرع المحدد للعميل أو المورد غير موجود أو غير نشط.");
      if (balanceBranchId && !state.branches.some((branch) => branch.id === balanceBranchId && !branch.off)) throw new Error("فرع الرصيد المحدد للعميل أو المورد غير موجود أو غير نشط.");
      const clientSettings = state.systemSettings.preferences?.clients;
      const responsibleEmployeeEnabled = Boolean(clientSettings && typeof clientSettings === "object" && (clientSettings as Record<string, unknown>).enableResponsibleEmployee);
      const allowEditAccount = Boolean(clientSettings && typeof clientSettings === "object" && (clientSettings as Record<string, unknown>).allowEditAccount);
      if (input.responsibleUserId) {
        if (!responsibleEmployeeEnabled) throw new Error("تعيين الموظف المسؤول غير مفعّل في إعدادات العملاء.");
        if (!state.users.some((user) => user.id === input.responsibleUserId && !user.off)) throw new Error("الموظف المسؤول غير موجود أو موقوف.");
      }
      const entityName = Number(input.c) === 1 ? "العملاء" : "الموردون";
      const branchPartnerList = String(state.branches.find((branch) => branch.id === balanceBranchId)?.partnerList || state.branches.find((branch) => branch.primary && !branch.off)?.partnerList || state.systemSettings.partnerLists?.[0] || "");
      const requestedPartnerList = String(input.partnerList || existing?.partnerList || branchPartnerList);
      if (requestedPartnerList && !state.systemSettings.partnerLists.includes(requestedPartnerList)) throw new Error("قائمة العملاء والموردين المحددة غير موجودة.");
      if (branchPartnerList && requestedPartnerList !== branchPartnerList) throw new Error("اربط العميل أو المورد بقائمة الشركاء المخصصة للفرع حتى تتم مشاركته بين الفروع المرتبطة بالقائمة نفسها.");
      const customFields = Array.isArray(state.systemSettings.preferences?.customFields)
        ? state.systemSettings.preferences.customFields as CustomFieldDefinition[]
        : [];
      const customData = normalizeCustomFieldValues(customFields, [entityName], input.customData || existing?.customData);
      if (input.creditLimit !== undefined && input.creditLimit !== null) {
        const creditLimit = Number(input.creditLimit);
        if (Number(input.c) !== 1 || !Number.isFinite(creditLimit) || creditLimit < 0) throw new Error("حد ائتمان العميل غير صحيح.");
      }
      if (existing) {
        const balancesByBranch: Record<string, number> = { ...(existing.balancesByBranch || {}) };
        if (!Object.keys(balancesByBranch).length) {
          const legacyBranchId = String(existing.branchId || primaryBranchId(state));
          if (legacyBranchId) balancesByBranch[legacyBranchId] = Number(existing.bal || 0);
        }
        let balanceDelta = 0;
        if (allowEditAccount && input.bal !== undefined) {
          const requestedBalance = Number(input.bal);
          if (!Number.isFinite(requestedBalance)) throw new Error("رصيد الحساب غير صحيح.");
          const currentBranchBalance = Number(balancesByBranch[balanceBranchId] || 0);
          if (requestedBalance !== currentBranchBalance) {
            balanceDelta = requestedBalance - currentBranchBalance;
            balancesByBranch[balanceBranchId] = requestedBalance;
          }
        }
        Object.assign(existing, input, {
          n: String(input.n).trim(),
          phone: String(input.phone || ""),
          c: Number(input.c) === 1 ? 1 : 0,
          ...(partyBranchId ? { branchId: partyBranchId } : {}),
          partnerList: requestedPartnerList || undefined,
          balancesByBranch,
          bal: Math.round(Object.values(balancesByBranch).reduce((sum, value) => sum + Number(value || 0), 0) * 100) / 100,
          createdAt: existing?.createdAt || input.createdAt || opDate,
          customData,
          ...(responsibleEmployeeEnabled ? {} : { responsibleUserId: undefined })
        });
        if (balanceDelta) addPartyMovement(state, operation, existing, balanceDelta, "تسوية يدوية للرصيد", today(), balanceBranchId);
      } else {
        const openingBalance = Number(input.bal || 0);
        if (!Number.isFinite(openingBalance)) throw new Error("الرصيد الافتتاحي غير صحيح.");
        const balancesByBranch = balanceBranchId ? { [balanceBranchId]: openingBalance } : {};
        const created: Party = {
          ...input,
          id: String(input.id || operation.id),
          n: String(input.n).trim(),
          phone: String(input.phone || ""),
          c: Number(input.c) === 1 ? 1 : 0,
          ...(partyBranchId ? { branchId: partyBranchId } : {}),
          partnerList: requestedPartnerList || undefined,
          balancesByBranch,
          bal: openingBalance,
          createdAt: String(input.createdAt || opDate),
          customData,
          responsibleUserId: responsibleEmployeeEnabled ? input.responsibleUserId : undefined,
          contacts: Array.isArray(input.contacts) ? input.contacts : [],
          attachments: Array.isArray(input.attachments) ? input.attachments : []
        };
        state.parties.push(created);
        if (created.bal !== 0) addPartyMovement(state, operation, created, created.bal, "رصيد افتتاحي", today(), balanceBranchId);
      }
      break;
    }
    case "party.toggle": {
      const party = state.parties.find((x) => x.id === String(payload.partyId));
      if (!party) throw new Error("الحساب غير موجود.");
      party.off = Boolean(payload.off);
      break;
    }
    case "party.delete": {
      const partyId = String(payload.partyId || "");
      const party = state.parties.find((entry) => entry.id === partyId);
      if (!party || party.c !== 1) throw new Error("العميل غير موجود.");
      const hasPartyReference = (value: unknown): boolean => {
        if (Array.isArray(value)) return value.some(hasPartyReference);
        if (!value || typeof value !== "object") return false;
        return Object.entries(value as Record<string, unknown>).some(([key, nested]) => {
          if (["partyId", "customerId", "clientId", "supplierId"].includes(key) && String(nested || "") === partyId) return true;
          return hasPartyReference(nested);
        });
      };
      const historical = [state.docs, state.vouchers, state.partyLog, state.quotes, state.purchaseOrders, state.deliveryOrders, state.checks, state.businessSystems];
      if (historical.some(hasPartyReference) || Number(party.bal || 0) !== 0) {
        throw new Error("لا يمكن حذف العميل نهائيًا لأنه مرتبط بفواتير أو تحصيلات أو حركات مالية أو مستندات محفوظة. استخدم إيقاف العميل بدلًا من الحذف.");
      }
      state.parties = state.parties.filter((entry) => entry.id !== partyId);
      break;
    }
    case "system.settings.save": {
      const input = payload.settings as ShopSnapshot["systemSettings"];
      if (!input || !Array.isArray(input.roles) || !Array.isArray(input.partnerLists) || !Array.isArray(input.productLists) || !Array.isArray(input.generalTemplates) || !Array.isArray(input.invoiceTemplates)) throw new Error("بيانات إعدادات النظام غير صحيحة.");
      const names = input.roles.map((role) => String(role.name || "").trim());
      if (names.some((name) => !name) || new Set(names).size !== names.length) throw new Error("أسماء الأدوار مطلوبة ويجب ألا تتكرر.");
      const existingReserved = new Set(state.systemSettings.roles
        .map((role) => String(role.name || "").trim().toLowerCase())
        .filter((name) => name === "owner" || name === "admin"));
      const addedReserved = names.find((name) => {
        const normalized = name.toLowerCase();
        return (normalized === "owner" || normalized === "admin") && !existingReserved.has(normalized);
      });
      if (addedReserved) throw new Error("أدوار owner وadmin محجوزة لحسابات الإدارة ولا يمكن إنشاؤها كأدوار موظفين.");
      const nextPreferences = input.preferences && typeof input.preferences === "object"
        ? { ...input.preferences }
        : { ...(state.systemSettings.preferences || {}) };
      delete nextPreferences.businessSystems;
      state.systemSettings = {
        roles: input.roles,
        partnerLists: input.partnerLists.map(String),
        productLists: input.productLists.map(String),
        generalTemplates: input.generalTemplates,
        invoiceTemplates: input.invoiceTemplates,
        preferences: nextPreferences
      };
      break;
    }
    case "branch.save": {
      const input = payload.branch as Branch;
      if (!input || !String(input.n || "").trim()) throw new Error("اسم الفرع مطلوب.");
      const assignedStorekeepers = Array.isArray(input.storekeeperIds) ? input.storekeeperIds.map(String) : [];
      if ((input.receiveApproval || input.issueApproval) && !assignedStorekeepers.length) throw new Error("حدد أمين مستودع واحدًا على الأقل قبل تفعيل أذونات الاستلام أو الصرف.");
      if (assignedStorekeepers.some(id => !state.users.some(user => user.id === id && !user.off && user.type !== "موظف"))) throw new Error("قائمة أمناء المستودع تحتوي على مستخدم غير نشط أو غير صالح.");
      const primaryBranch = state.branches.find((branch) => branch.primary && !branch.off) || state.branches.find((branch) => !branch.off);
      const preferencesGeneral = state.systemSettings.preferences?.general;
      const configuredTaxNumber = String(preferencesGeneral && typeof preferencesGeneral === "object" ? (preferencesGeneral as Record<string, unknown>).taxNumber || "" : "").replace(/\D/g, "");
      const primaryTaxNumber = String(primaryBranch?.tax || configuredTaxNumber).replace(/\D/g, "");
      const requestedTaxNumber = String(input.tax || "").replace(/\D/g, "");
      if (primaryTaxNumber && requestedTaxNumber && primaryTaxNumber !== requestedTaxNumber) throw new Error("لا يمكن إضافة فرع برقم ضريبي مختلف؛ أنشئ حسابًا منفصلًا للمنشأة ذات الرقم الضريبي الآخر.");
      if (primaryTaxNumber && !requestedTaxNumber) input.tax = primaryTaxNumber;
      const branchPartnerLists = state.systemSettings.partnerLists || [];
      const branchProductLists = state.systemSettings.productLists || [];
      if (input.partnerList && !branchPartnerLists.includes(input.partnerList)) throw new Error("قائمة الشركاء المحددة للفرع غير موجودة.");
      if (input.productList && !branchProductLists.includes(input.productList)) throw new Error("قائمة المنتجات المحددة للفرع غير موجودة.");
      const existing = input.id ? state.branches.find((x) => x.id === input.id) : undefined;
      if (existing) Object.assign(existing, input, { n: String(input.n).trim() });
      else {
        const branchId = String(input.id || operation.id);
        state.branches.push({ ...input, id: branchId, key: String(input.key || operation.id), n: String(input.n).trim(), primary: false });
        state.items.forEach((item) => { item.stock ||= {}; if (item.stock[branchId] === undefined) item.stock[branchId] = 0; });
      }
      break;
    }
    case "branch.toggle": {
      const branch = state.branches.find((x) => x.id === String(payload.branchId));
      if (!branch) throw new Error("الفرع غير موجود.");
      if (branch.primary && payload.off) throw new Error("لا يمكن إيقاف الفرع الرئيسي.");
      const occupied = state.items.some((item) => Number(item.stock[branch.id] || 0) > 0);
      if (payload.off && occupied) throw new Error("انقل مخزون الفرع قبل إيقافه.");
      branch.off = Boolean(payload.off);
      break;
    }
    case "commission.rule.save": {
      const input = payload.rule as Record<string, unknown>;
      if (!input || !String(input.name || "").trim() || !String(input.beneficiaryId || "").trim()) throw new Error("اسم القاعدة والمستفيد مطلوبان.");
      const calcType = String(input.calcType || "sale_percent");
      const value = Number(input.value);
      if (!["sale_percent", "profit_percent", "fixed_item", "fixed_invoice"].includes(calcType) || !Number.isFinite(value) || value < 0 || (calcType.includes("percent") && value > 100)) throw new Error("نوع العمولة أو قيمتها غير صحيحة.");
      const tiers = Array.isArray(input.tiers) ? input.tiers as Array<Record<string, unknown>> : [];
      if (tiers.length && (!calcType.includes("percent") || tiers.length > 10 || tiers[tiers.length - 1].upTo !== null ||
        tiers.some((tier, index) => !Number.isFinite(Number(tier.rate)) || Number(tier.rate) < 0 || Number(tier.rate) > 100 ||
          (index < tiers.length - 1 && (!Number.isFinite(Number(tier.upTo)) || Number(tier.upTo) <= 0 ||
            (index > 0 && Number(tier.upTo) <= Number(tiers[index - 1].upTo))))))) {
        throw new Error("شرائح العمولة غير صحيحة؛ يجب أن تكون الحدود تصاعدية وتنتهي بشريحة مفتوحة.");
      }
      const scope = String(input.scope || "all");
      if (!["all", "category", "item"].includes(scope) || (scope === "category" && !state.categories.includes(String(input.targetId || ""))) || (scope === "item" && !state.items.some(item => item.id === String(input.targetId || "")))) throw new Error("نطاق قاعدة العمولة غير صحيح.");
      const branchId = String(input.branchId || "");
      if (branchId && !state.branches.some(branch => branch.id === branchId && !branch.off)) throw new Error("فرع قاعدة العمولة غير نشط.");
      const beneficiaryType = String(input.beneficiaryType || "seller");
      if (!["seller", "employee", "representative", "broker"].includes(beneficiaryType)) throw new Error("نوع مستفيد العمولة غير صحيح.");
      const beneficiaryId = String(input.beneficiaryId || "");
      let beneficiaryName = String(input.beneficiaryName || "").trim();
      if (beneficiaryType === "seller") {
        const sellerBeneficiary = state.sellers.find(person => person.id === beneficiaryId && !person.off);
        if (!sellerBeneficiary) throw new Error("مستفيد عمولة البائع يجب أن يكون بائعًا مسجلًا ونشطًا، وليس عميلًا.");
        beneficiaryName = String(sellerBeneficiary.n || "بائع");
      } else if (beneficiaryType === "employee") {
        const employeeBeneficiary = state.hrms.employees.find(person => person.id === beneficiaryId && person.isSeller === true && person.status !== "موقوف");
        if (!employeeBeneficiary) throw new Error("مستفيد عمولة الموظف يجب أن يكون موظفًا نشطًا ومحددًا كبائع.");
        beneficiaryName = String(employeeBeneficiary.name || employeeBeneficiary.code || "موظف بائع");
      }
      const clean = { ...input, beneficiaryType, beneficiaryId, beneficiaryName, id: String(input.id || operation.id), name: String(input.name).trim().slice(0, 120), value, scope, branchId, priority: Math.max(1, Math.trunc(Number(input.priority) || 10)), active: input.active !== false, createdAt: String(input.createdAt || opDate) };
      const preferences = state.systemSettings.preferences || {};
      const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
      const rules = Array.isArray(commissionConfig.rules) ? commissionConfig.rules as Array<Record<string, unknown>> : [];
      commissionConfig.rules = [clean, ...rules.filter(rule => String(rule.id) !== clean.id)];
      state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      break;
    }
    case "commission.rule.toggle": {
      const preferences = state.systemSettings.preferences || {};
      const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
      const rules = Array.isArray(commissionConfig.rules) ? commissionConfig.rules as Array<Record<string, unknown>> : [];
      const rule = rules.find(entry => String(entry.id) === String(payload.ruleId || ""));
      if (!rule) throw new Error("قاعدة العمولة غير موجودة.");
      rule.active = Boolean(payload.active);
      commissionConfig.rules = rules;
      state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      break;
    }
    case "commission.approve": {
      const ids = Array.isArray(payload.entryIds) ? payload.entryIds.map(String) : [];
      if (!ids.length) throw new Error("حدد عمولة واحدة على الأقل للاعتماد.");
      const preferences = state.systemSettings.preferences || {};
      const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
      const entries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
      const selected = entries.filter(entry => ids.includes(String(entry.id)));
      if (selected.length !== ids.length) throw new Error("إحدى العمولات المحددة غير موجودة.");
      if (selected.some(entry => entry.status !== "مستحقة" || Number(entry.accruedAmount ?? entry.amount) <= 0)) throw new Error("يمكن اعتماد العمولات المستحقة فقط، وبعد تحقق شرط الاستحقاق.");
      selected.forEach(entry => { entry.status = "معتمدة"; entry.approvedBy = String(payload.approvedBy || ""); entry.approvedAt = opDate; });
      commissionConfig.entries = entries;
      state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      break;
    }
    case "commission.payout": {
      const ids = Array.isArray(payload.entryIds) ? payload.entryIds.map(String) : [];
      const account = Number(payload.account);
      const branchId = String(payload.branchId || primaryBranchId(state));
      if (!ids.length || !Number.isInteger(account) || account < 0 || account > 1) throw new Error("حدد عمولات وحسابًا نقديًا أو بنكيًا صحيحًا.");
      if (!state.branches.some(branch => branch.id === branchId && !branch.off)) throw new Error("اختر فرعًا نشطًا للصرف.");
      const preferences = state.systemSettings.preferences || {};
      const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
      const entries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
      const selected = entries.filter(entry => ids.includes(String(entry.id)));
      if (selected.length !== ids.length || selected.some(entry => entry.status !== "معتمدة" || Number(entry.accruedAmount ?? entry.amount) <= 0 || entry.payoutExpenseId || entry.payrollId)) throw new Error("العمولات يجب أن تكون معتمدة وغير مصروفة أو مرحّلة مسبقًا.");
      const treasuryId = String(payload.treasuryId || "");
      const treasury = state.treasuries.find(entry => entry.id === treasuryId && entry.active && entry.issue && entry.type === (account === 1 ? "bank" : account === 2 ? "wallet" : "cash"));
      if (!treasury) throw new Error("اختر خزينة أو حسابًا بنكيًا نشطًا يسمح بالصرف ويتوافق مع نوع الحساب.");
      const grouped = new Map<string, { name: string; amount: number; ids: string[] }>();
      selected.forEach(entry => {
        const type = String(entry.beneficiaryType || (entry.ruleSnapshot as Record<string, unknown> | undefined)?.beneficiaryType || "seller");
        let beneficiaryId = String(entry.beneficiaryId || "");
        let beneficiaryName = String(entry.beneficiaryName || "مستفيد");
        if (type === "seller") {
          const configuredSeller = state.sellers.find(person => person.id === beneficiaryId && !person.off);
          const invoiceSeller = state.sellers.find(person => person.id === String(entry.sellerId || "") && !person.off);
          const employeeSeller = state.hrms.employees.find(person => person.id === String(entry.sellerId || "") && person.isSeller === true && person.status !== "موقوف");
          const seller = configuredSeller || invoiceSeller;
          if (seller) { beneficiaryId = seller.id; beneficiaryName = String(seller.n || "بائع"); }
          else if (employeeSeller) { beneficiaryId = employeeSeller.id; beneficiaryName = String(employeeSeller.name || employeeSeller.code || "موظف بائع"); }
          else throw new Error("لا يمكن صرف العمولة باسم العميل؛ لم يتم العثور على البائع المسجل في الفاتورة.");
        } else if (type === "employee") {
          const configuredEmployee = state.hrms.employees.find(person => person.id === beneficiaryId && person.isSeller === true && person.status !== "موقوف");
          const invoiceSeller = state.sellers.find(person => person.id === String(entry.sellerId || ""));
          const linkedEmployee = invoiceSeller?.employeeId ? state.hrms.employees.find(person => person.id === invoiceSeller.employeeId && person.isSeller === true && person.status !== "موقوف") : undefined;
          const employee = configuredEmployee || linkedEmployee;
          if (!employee) throw new Error("لا يمكن صرف عمولة الموظف قبل ربطها بموظف بائع نشط.");
          beneficiaryId = employee.id; beneficiaryName = String(employee.name || employee.code || "موظف بائع");
        }
        entry.beneficiaryId = beneficiaryId;
        entry.beneficiaryName = beneficiaryName;
        const key = beneficiaryId || beneficiaryName || "beneficiary";
        const group = grouped.get(key) || { name: beneficiaryName, amount: 0, ids: [] };
        group.amount = Math.round((group.amount + Number(entry.accruedAmount ?? entry.amount)) * 100) / 100;
        group.ids.push(String(entry.id));
        grouped.set(key, group);
      });
      ensureFinanceAccount(state, "53", "مصروفات إدارية وعمومية", "5");
      ensureFinanceAccount(state, "5310", "مصروف العمولات", "53");
      for (const [key, group] of grouped) {
        const payoutId = String(operation.id) + "-" + key.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16);
        const paidState = applyShopOperation(state, { id: payoutId, type: "expense.create", createdAt: opDate, payload: {
          kind: "مصروف", category: "عمولات", amount: group.amount, account, accountCode: "5310",
          treasuryId, branchId, date: String(payload.date || today()), payer: group.name,
          createdBy: String(payload.paidBy || ""), note: "صرف عمولات " + group.name + " · " + group.ids.length + " استحقاق"
        } });
        Object.assign(state, paidState);
        const currentPreferences = state.systemSettings.preferences || {};
        const currentConfig = currentPreferences.commissions && typeof currentPreferences.commissions === "object" ? currentPreferences.commissions as Record<string, unknown> : {};
        const currentEntries = Array.isArray(currentConfig.entries) ? currentConfig.entries as Array<Record<string, unknown>> : [];
        group.ids.forEach(entryId => {
          const row = currentEntries.find(entry => String(entry.id) === entryId)!;
          row.status = "مدفوعة"; row.payoutExpenseId = payoutId; row.paidAt = opDate;
        });
        currentConfig.entries = currentEntries;
        state.systemSettings.preferences = { ...currentPreferences, commissions: currentConfig };
      }
      break;
    }
    case "commission.payroll": {
      const ids = Array.isArray(payload.entryIds) ? payload.entryIds.map(String) : [];
      const month = String(payload.month || "");
      if (!ids.length || !/^\\d{4}-\\d{2}$/.test(month)) throw new Error("حدد عمولات وشهر مسير صحيحًا.");
      const preferences = state.systemSettings.preferences || {};
      const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
      const entries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
      const selected = entries.filter(entry => ids.includes(String(entry.id)));
      if (selected.length !== ids.length || selected.some(entry => entry.status !== "معتمدة" || Number(entry.accruedAmount ?? entry.amount) <= 0 || entry.payoutExpenseId || entry.payrollId)) throw new Error("العمولات يجب أن تكون معتمدة وغير مسوّاة مسبقًا.");
      const groups = new Map<string, { employee: Record<string, unknown>; amount: number; entries: string[] }>();
      selected.forEach(entry => {
        const type = String(entry.beneficiaryType || (entry.ruleSnapshot as Record<string, unknown> | undefined)?.beneficiaryType || "seller");
        const configuredId = String(entry.beneficiaryId || "");
        const seller = state.sellers.find(person => person.id === configuredId) || state.sellers.find(person => person.id === String(entry.sellerId || ""));
        const directEmployee = state.hrms.employees.find(person => person.id === configuredId && person.isSeller === true && person.status !== "موقوف");
        const linkedEmployee = seller?.employeeId ? state.hrms.employees.find(person => person.id === seller.employeeId && person.isSeller === true && person.status !== "موقوف") : undefined;
        const employee = type === "employee" ? directEmployee || linkedEmployee : state.hrms.employees.find(person => person.id === String(entry.sellerId || "") && person.isSeller === true && person.status !== "موقوف") || linkedEmployee;
        if (!employee) throw new Error("إضافة العمولة للراتب متاحة لمستفيد مسجل كموظف بائع فقط.");
        const group = groups.get(employee.id) || { employee: employee as Record<string, unknown>, amount: 0, entries: [] };
        group.amount = Math.round((group.amount + Number(entry.accruedAmount ?? entry.amount)) * 100) / 100;
        group.entries.push(String(entry.id));
        groups.set(employee.id, group);
      });
      for (const [employeeId, group] of groups) {
        ensureFinanceAccount(state, "53", "مصروفات إدارية وعمومية", "5");
        ensureFinanceAccount(state, "5310", "مصروف العمولات", "53");
        let payroll = state.hrms.payroll.find(row => row.employeeId === employeeId && row.month === month);
        if (!payroll) {
          const basic = Number(group.employee.basicSalary || 0);
          payroll = { id: "commission-payroll:" + employeeId + ":" + month, employeeId, month, basic, allowances: 0, deductions: 0, gross: basic, net: basic, paidAmount: 0, status: "مسودة", salaryItems: [{ id: "basic-" + employeeId, name: "الراتب الأساسي", kind: "earning", amount: basic }] };
          state.hrms.payroll.unshift(payroll);
        }
        if (["معتمد", "مدفوع", "مدفوع جزئيًا"].includes(String(payroll.status || ""))) throw new Error("مسير الراتب معتمد أو مدفوع؛ لا يمكن إضافة عمولة إليه.");
        const salaryItems = Array.isArray(payroll.salaryItems) ? payroll.salaryItems : [];
        const amount = group.amount;
        salaryItems.push({ id: String(operation.id) + "-" + employeeId, name: "عمولات مبيعات", kind: "earning", amount, accountCode: "5310", source: "commission" });
        payroll.salaryItems = salaryItems;
        payroll.gross = Math.round((Number(payroll.gross || payroll.basic || 0) + amount) * 100) / 100;
        payroll.net = Math.round((Number(payroll.net || payroll.basic || 0) + amount) * 100) / 100;
        group.entries.forEach(entryId => {
          const row = entries.find(entry => String(entry.id) === entryId)!;
          row.status = "مضافة للراتب"; row.payrollId = payroll!.id; row.payrollMonth = month;
        });
      }
      commissionConfig.entries = entries;
      state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      break;
    }
    case "seller.save": {
      const input = payload.seller as Seller;
      if (!input || !String(input.n || "").trim()) throw new Error("اسم البائع مطلوب.");
      const rate = Number(input.rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error("نسبة العمولة يجب أن تكون من 0 إلى 100.");
      const existing = input.id ? state.sellers.find((x) => x.id === input.id) : undefined;
      if (existing) Object.assign(existing, input, { rate, n: String(input.n).trim() });
      else state.sellers.push({ ...input, id: String(input.id || operation.id), rate, n: String(input.n).trim() });
      break;
    }
    case "seller.toggle": {
      const seller = state.sellers.find((x) => x.id === String(payload.sellerId));
      if (!seller) throw new Error("البائع غير موجود.");
      seller.off = Boolean(payload.off);
      break;
    }
    case "user.save": {
      const input = payload.user as ShopUser;
      if (!input || !String(input.n || "").trim() || !/^[A-Za-z0-9@._-]{3,}$/.test(String(input.user || ""))) {
        throw new Error("أدخل الاسم واسم مستخدم من 3 أحرف أو أرقام على الأقل.");
      }
      if (state.users.some((x) => x.id !== input.id && x.user === input.user)) throw new Error("اسم المستخدم مستخدم بالفعل.");
      const existing = input.id ? state.users.find((x) => x.id === input.id) : undefined;
      if (existing) Object.assign(existing, input, { n: String(input.n).trim() });
      else state.users.push({ ...input, id: String(input.id || operation.id), n: String(input.n).trim() });
      break;
    }
    case "user.toggle": {
      const user = state.users.find((x) => x.id === String(payload.userId));
      if (!user) throw new Error("المستخدم غير موجود.");
      user.off = Boolean(payload.off);
      user.employeeStatusDisabled = false;
      break;
    }
    case "quote.save": {
      const input = payload.quote as SalesQuote;
      if (!input || !Array.isArray(input.cart) || !input.cart.length) throw new Error("أضف صنفًا واحدًا على الأقل لعرض السعر.");
      const party = findParty(state, input.partyId, 1);
      const branchId = String(input.branchId || state.branches.find((entry) => entry.primary && !entry.off)?.id || "");
      if (!branchId || !state.branches.some((entry) => entry.id === branchId && !entry.off)) throw new Error("اختر فرعًا نشطًا.");
      if (!isPartyAvailableInBranch(state, party, branchId)) throw new Error("العميل غير مرتبط بقائمة الشركاء المتاحة لهذا الفرع.");
      const quoteDate = String(input.date || today());
      const validDate = (value: string) => {
        const parsed = Date.parse(value + "T00:00:00Z");
        return value.length === 10 && value[4] === "-" && value[7] === "-" &&
          Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
      };
      if (!validDate(quoteDate) || (input.validUntil && (!validDate(String(input.validUntil)) || String(input.validUntil) < quoteDate))) {
        throw new Error("تاريخ عرض السعر أو تاريخ صلاحيته غير صحيح.");
      }
      const existing = state.quotes.find((entry) => entry.id === String(input.id || ""));
      if (existing?.invoiceRef || existing?.status === "محول إلى فاتورة") throw new Error("لا يمكن تعديل عرض سعر تم تحويله إلى فاتورة.");
      if (existing?.status === "ملغي") throw new Error("لا يمكن تعديل مستند ملغي.");
      const isExpired = Boolean(input.validUntil && String(input.validUntil) < today());
      if (isExpired && input.status === "أمر بيع" && existing?.status !== "أمر بيع") {
        throw new Error("انتهت صلاحية عرض السعر؛ لا يمكن تحويله إلى أمر بيع جديد.");
      }
      if (isExpired && input.status === "مفتوح" && existing?.status === "أمر بيع") {
        throw new Error("انتهت صلاحية أمر البيع؛ لا يمكن إعادته إلى عرض سعر مفتوح.");
      }
      const code = String(input.code || "").trim();
      if (!code || state.quotes.some((entry) => entry.id !== input.id && entry.code === code)) {
        throw new Error("رقم عرض السعر فارغ أو مستخدم بالفعل.");
      }
      const preferences = state.systemSettings.preferences || {};
      const salesSettings = preferences.sales && typeof preferences.sales === "object"
        ? preferences.sales as Record<string, unknown>
        : {};
      const configuredTaxes = Array.isArray(preferences.taxRates)
        ? preferences.taxRates as Array<{ id?: string; name?: string; rate?: number; included?: boolean }>
        : [];
      const cart = input.cart.map((line) => {
        requirePositive(Number(line.q), "الكمية");
        if (!Number.isFinite(Number(line.p)) || Number(line.p) < 0) throw new Error("سعر الصنف غير صحيح.");
        const item = findItem(state, line.itemId);
        if (!isItemAvailableInBranch(state, item, String(line.branchId || branchId))) throw new Error("الصنف غير متاح ضمن قائمة منتجات هذا الفرع: " + item.n);
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
        if ((line.variantId && !variant) || (item.variants?.length && !variant)) throw new Error("اختر متغيرًا صحيحًا للصنف في عرض السعر.");
        const lineBranchId = String(line.branchId || branchId);
        if (!state.branches.some((entry) => entry.id === lineBranchId && !entry.off)) {
          throw new Error("اختر فرعًا نشطًا لكل بند في عرض السعر.");
        }
        const lineGross = Number(line.q) * Number(line.p);
        const rawDiscount = Number(line.discount || 0);
        const discountType: "p" | "v" = line.discountType === "p" ? "p" : "v";
        const lineDiscount = discountType === "p" ? lineGross * rawDiscount / 100 : rawDiscount;
        if (!Number.isFinite(rawDiscount) || rawDiscount < 0 || !Number.isFinite(lineDiscount) || lineDiscount > lineGross + 0.01) {
          throw new Error("خصم أحد بنود عرض السعر غير صحيح.");
        }
        const selectedTax = line.taxId
          ? configuredTaxes.find((entry) => String(entry.id || "") === String(line.taxId))
          : undefined;
        const lineTaxRate = Number(line.taxRate || 0);
        if (line.taxId && !selectedTax) throw new Error("الضريبة المحددة غير موجودة في إعدادات النظام.");
        if (lineTaxRate > 0 && !selectedTax) throw new Error("اختر ضريبة معرفة من إعدادات النظام بدل إدخال نسبة غير معتمدة.");
        if (selectedTax && Math.abs(lineTaxRate - Number(selectedTax.rate || 0)) > 0.0001) {
          throw new Error("نسبة الضريبة لا تطابق إعدادات النظام.");
        }
        if (selectedTax && Boolean(line.taxIncluded) !== Boolean(selectedTax.included)) {
          throw new Error("طريقة احتساب الضريبة لا تطابق إعدادات النظام.");
        }
        if (salesSettings.allowEditPrice === false) {
          const selectedUnit = resolveItemUnit(item, line.unitId === "base" ? undefined : line.unitId);
          const basePrice = selectedUnit.id
            ? Number((item.units || []).find((unit) => unit.id === selectedUnit.id)?.price ?? Number(variant?.price ?? item.price) * selectedUnit.factor)
            : Number(variant?.price ?? item.price);
          const promotion = state.clothingPromotions.filter((offer) =>
            offer.active && offer.startsAt <= quoteDate && offer.endsAt >= quoteDate &&
            (offer.target === "all" || (offer.target === "category" && offer.targetId === item.cat) || (offer.target === "item" && offer.targetId === item.id))
          ).sort((left, right) =>
            (right.kind === "p" ? basePrice * right.value / 100 : right.value * Number(line.unitFactor || 1)) -
            (left.kind === "p" ? basePrice * left.value / 100 : left.value * Number(line.unitFactor || 1))
          )[0];
          const promotedPrice = promotion
            ? Math.max(0, basePrice - (promotion.kind === "p" ? basePrice * promotion.value / 100 : promotion.value * Number(line.unitFactor || 1)))
            : basePrice;
          if (Math.abs(Number(line.p) - basePrice) > 0.0001 && Math.abs(Number(line.p) - promotedPrice) > 0.0001) {
            throw new Error("تعديل أسعار عروض الأسعار معطل؛ استخدم السعر المعتمد أو سعر العرض الساري.");
          }
        }
        const normalizedUnit = normalizeItemUnitLine(item, line);
        const unitFactor = Number(normalizedUnit.unitFactor || 1);
        return {
          ...normalizedUnit,
          q: Number(line.q),
          p: Number(line.p),
          cost: Math.max(0, Number(variant?.cost ?? item.cost) || 0) * unitFactor,
          description: String(line.description || item.n || "").slice(0, 500),
          unit: String(normalizedUnit.unit || item.unit || "—").slice(0, 40),
          discount: rawDiscount,
          discountType,
          taxId: selectedTax ? String(selectedTax.id || "") : "",
          taxRate: selectedTax ? Number(selectedTax.rate || 0) : 0,
          taxIncluded: selectedTax ? Boolean(selectedTax.included) : false,
          branchId: lineBranchId
        };
      });
      const gross = totalOf(cart, (line) => Number(line.q) * Number(line.p));
      const lineDiscountTotal = totalOf(cart, (line) => {
        const value = Number(line.q) * Number(line.p);
        const raw = Number(line.discount || 0);
        return line.discountType === "p" ? value * raw / 100 : raw;
      });
      const invoiceDiscount = Number(input.invoiceDiscountAmount ?? Math.max(0, Number(input.disc || 0) - lineDiscountTotal));
      if (!Number.isFinite(invoiceDiscount) || invoiceDiscount < 0 || invoiceDiscount > gross - lineDiscountTotal + 0.01) {
        throw new Error("خصم عرض السعر على مستوى الفاتورة غير صحيح.");
      }
      if (salesSettings.invoiceDiscount === false && invoiceDiscount > 0) {
        throw new Error("خصم عروض الأسعار على مستوى الفاتورة معطل حسب إعدادات النظام.");
      }
      if (salesSettings.itemDiscount !== true && lineDiscountTotal > 0) {
        throw new Error("خصم بنود عروض الأسعار معطل حسب إعدادات النظام.");
      }
      const discount = Math.round((lineDiscountTotal + invoiceDiscount) * 100) / 100;
      const baseAfterLineDiscount = Math.max(0, gross - lineDiscountTotal);
      let calculatedTax = 0;
      let calculatedIncludedTax = 0;
      cart.forEach((line) => {
        const lineGross = Number(line.q) * Number(line.p);
        const rawDiscount = Number(line.discount || 0);
        const lineDiscount = line.discountType === "p" ? lineGross * rawDiscount / 100 : rawDiscount;
        const lineBase = Math.max(0, lineGross - lineDiscount);
        const globalDiscountShare = baseAfterLineDiscount > 0 ? invoiceDiscount * lineBase / baseAfterLineDiscount : 0;
        const taxable = Math.max(0, lineBase - globalDiscountShare);
        const rate = Number(line.taxRate || 0);
        const tax = rate > 0
          ? (line.taxIncluded ? taxable * rate / (100 + rate) : taxable * rate / 100)
          : 0;
        calculatedTax += tax;
        if (line.taxIncluded) calculatedIncludedTax += tax;
      });
      calculatedTax = Math.round(calculatedTax * 100) / 100;
      calculatedIncludedTax = Math.round(calculatedIncludedTax * 100) / 100;
      const hasTaxMetadata = cart.some((line) => Boolean(line.taxId) || Number(line.taxRate || 0) > 0);
      if (!hasTaxMetadata && (Number(input.taxAmount || 0) > 0 || Number(input.taxIncludedAmount || 0) > 0)) {
        throw new Error("لا يمكن إضافة ضريبة يدوية إلى عرض السعر دون اختيار ضريبة معتمدة من إعدادات النظام.");
      }
      if (hasTaxMetadata &&
          (Math.abs(Number(input.taxAmount || 0) - calculatedTax) > 0.02 ||
           Math.abs(Number(input.taxIncludedAmount || 0) - calculatedIncludedTax) > 0.02)) {
        throw new Error("قيمة الضريبة لا تطابق الضرائب المحددة في إعدادات النظام.");
      }
      const total = Math.round(Math.max(0, gross - discount + calculatedTax - calculatedIncludedTax) * 100) / 100;
      if (total <= 0) throw new Error("إجمالي عرض السعر يجب أن يكون أكبر من صفر.");
      const attachments = Array.isArray(input.attachments) ? input.attachments.map((file) => ({
        name: String(file.name || ""),
        type: String(file.type || ""),
        size: Number(file.size || 0),
        dataUrl: String(file.dataUrl || "")
      })) : [];
      if (attachments.some((file) =>
        !file.name || !file.dataUrl.startsWith("data:") || !Number.isFinite(file.size) ||
        file.size < 0 || file.size > 2 * 1024 * 1024
      ) || attachments.reduce((sum, file) => sum + file.size, 0) > 5 * 1024 * 1024) {
        throw new Error("المرفقات غير صحيحة أو تجاوزت الحد المسموح.");
      }
      const nextStatus = input.status === "أمر بيع" ? "أمر بيع" : "مفتوح";
      const quoteCustomFields = Array.isArray(state.systemSettings.preferences?.customFields)
        ? state.systemSettings.preferences.customFields as CustomFieldDefinition[]
        : [];
      const quoteEntity = nextStatus === "أمر بيع" ? "أوامر البيع" : "عروض الأسعار";
      const customData = normalizeCustomFieldValues(quoteCustomFields, [quoteEntity], input.customData || existing?.customData);
      const clean: SalesQuote = {
        ...input,
        customData,
        id: String(input.id || operation.id),
        code,
        partyId: party.id,
        branchId,
        cart,
        disc: discount,
        invoiceDiscountAmount: Math.round(invoiceDiscount * 100) / 100,
        taxAmount: calculatedTax,
        taxIncludedAmount: calculatedIncludedTax,
        total,
        attachments,
        status: nextStatus,
        invoiceRef: existing?.invoiceRef,
        date: quoteDate,
        createdAt: existing?.createdAt || input.createdAt || opDate,
        updatedAt: opDate
      };
      const index = state.quotes.findIndex((entry) => entry.id === clean.id);
      if (index >= 0) state.quotes[index] = clean;
      else state.quotes.unshift(clean);
      break;
    }
    case "quote.delete": {
      const quote = state.quotes.find((x) => x.id === String(payload.quoteId));
      if (!quote) throw new Error("عرض السعر غير موجود.");
      if (quote.invoiceRef || quote.status === "محول إلى فاتورة") throw new Error("لا يمكن حذف عرض سعر تم تحويله إلى فاتورة.");
      state.quotes = state.quotes.filter((x) => x.id !== quote.id);
      break;
    }
    case "quote.convert": {
      const quote = state.quotes.find((entry) => entry.id === String(payload.quoteId || ""));
      if (!quote) throw new Error("عرض السعر غير موجود.");
      if (quote.invoiceRef || quote.status === "محول إلى فاتورة") throw new Error("تم تحويل عرض السعر إلى فاتورة بالفعل.");
      if (!["مفتوح", "أمر بيع"].includes(quote.status)) throw new Error("لا يمكن تحويل عرض سعر ملغي أو غير مفتوح.");
      if (quote.status === "مفتوح" && quote.validUntil && String(quote.validUntil) < today()) {
        throw new Error("انتهت صلاحية عرض السعر ولا يمكن تحويله إلى فاتورة.");
      }
      const existingInvoice = state.docs.find((entry) => entry.quoteId === quote.id);
      if (existingInvoice) {
        // A linked invoice may legitimately differ from the original quote after
        // an authorized price, quantity, or line-item change. The relationship is
        // established by its stable document identity and customer/branch scope;
        // never reject it merely because its editable commercial lines changed.
        const isLinkedInvoice = existingInvoice.id === "quote-invoice:" + quote.id &&
          existingInvoice.code === "QINV-" + quote.code &&
          existingInvoice.name === "المبيعات" &&
          existingInvoice.partyId === quote.partyId &&
          existingInvoice.branchId === quote.branchId;
        if (!isLinkedInvoice) throw new Error("الفاتورة المرتبطة لا تخص عرض السعر أو العميل أو الفرع المحدد.");
        state.quotes = state.quotes.map((entry) => entry.id === quote.id
          ? { ...entry, status: "محول إلى فاتورة", invoiceRef: existingInvoice.code || existingInvoice.id, updatedAt: opDate }
          : entry);
        break;
      }
      const invoiceDate = String(payload.invoiceDate || today());
      const parsedInvoiceDate = Date.parse(invoiceDate + "T00:00:00Z");
      if (invoiceDate.length !== 10 || invoiceDate[4] !== "-" || invoiceDate[7] !== "-" ||
        !Number.isFinite(parsedInvoiceDate) || new Date(parsedInvoiceDate).toISOString().slice(0, 10) !== invoiceDate ||
        invoiceDate < quote.date) throw new Error("تاريخ الفاتورة غير صحيح أو يسبق عرض السعر.");
      const invoiceId = "quote-invoice:" + quote.id;
      const invoiceCode = "QINV-" + quote.code;
      if (state.docs.some((entry) => entry.id !== invoiceId && entry.code === invoiceCode)) throw new Error("رقم فاتورة عرض السعر مستخدم بالفعل.");
      // Stage the quote transition and invoice against an isolated snapshot.
      // A rejected invoice must not leave the caller's quote partially converted.
      const stagedState = normaliseSnapshot(JSON.parse(JSON.stringify(state)) as ShopSnapshot);
      let stagedQuote = stagedState.quotes.find((entry) => entry.id === quote.id);
      if (!stagedQuote) throw new Error("عرض السعر غير موجود.");
      if (payload.quoteUpdates && typeof payload.quoteUpdates === "object") {
        const updates = payload.quoteUpdates as Partial<SalesQuote>;
        const updatedState = applyShopOperation(stagedState, {
          id: operation.id + ":quote-update",
          type: "quote.save",
          payload: { quote: { ...stagedQuote, ...updates, status: stagedQuote.status } },
          createdAt: opDate
        });
        Object.assign(stagedState, updatedState);
        stagedQuote = stagedState.quotes.find((entry) => entry.id === quote.id);
        if (!stagedQuote) throw new Error("تعذر تحديث بنود عرض السعر قبل التحويل.");
      }
      const invoice: InvoiceDoc = {
        id: invoiceId, code: invoiceCode, quoteId: stagedQuote.id, name: "المبيعات",
        partyId: stagedQuote.partyId, branchId: stagedQuote.branchId,
        cart: stagedQuote.cart.map((line) => ({ ...line })),
        disc: stagedQuote.disc,
        invoiceDiscountAmount: Number(stagedQuote.invoiceDiscountAmount || 0),
        taxAmount: Number(stagedQuote.taxAmount || 0),
        taxIncludedAmount: Number(stagedQuote.taxIncludedAmount || 0),
        attachments: stagedQuote.attachments || [],
        customData: stagedQuote.customData || {},
        notes: stagedQuote.notes || "",
        total: stagedQuote.total,
        refId: null, sellerId: null, pay: Number(payload.pay ?? -1),
        discountApprovedBy: stagedQuote.discountApprovedBy,
        date: invoiceDate, hour: 0, createdAt: opDate
      };
      stagedQuote.status = "محول إلى فاتورة";
      stagedQuote.invoiceRef = invoiceCode;
      stagedQuote.updatedAt = opDate;
      const nestedState = applyShopOperation(stagedState, {
        id: operation.id + ":invoice",
        type: "invoice.create",
        payload: { invoice },
        createdAt: opDate
      });
      Object.assign(state, nestedState);
      break;
    }
    case "quote.converted": {
      const quote = state.quotes.find((x) => x.id === String(payload.quoteId));
      const invoice = state.docs.find((x) => x.id === String(payload.invoiceId));
      if (!quote || !invoice || invoice.quoteId !== quote.id) throw new Error("تعذر ربط الفاتورة بعرض السعر.");
      if (quote.invoiceRef) throw new Error("تم تحويل عرض السعر إلى فاتورة بالفعل.");
      quote.status = "محول إلى فاتورة";
      quote.invoiceRef = invoice.code || invoice.id;
      quote.updatedAt = opDate;
      break;
    }
    case "invoice.draft.save": {
      const draft = payload.draft as InvoiceDraft;
      if (!draft || !String(draft.id || "").trim()) throw new Error("بيانات مسودة الفاتورة غير مكتملة.");
      if (!["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"].includes(draft.name)) throw new Error("نوع مسودة الفاتورة غير صحيح.");
      if (!state.branches.some((entry) => entry.id === String(draft.branchId || "") && !entry.off)) throw new Error("اختر فرعًا نشطًا للمسودة.");
      if (!Array.isArray(draft.cart) || !Array.isArray(draft.attachments)) throw new Error("بنود أو مرفقات المسودة غير صحيحة.");
      const draftDate = String(draft.date || today());
      if (!validDateOnly(draftDate)) throw new Error("تاريخ المسودة غير صحيح.");
      const attachments = draft.attachments.map((file) => ({
        name: String(file.name || ""),
        type: String(file.type || ""),
        size: Number(file.size || 0),
        dataUrl: String(file.dataUrl || "")
      }));
      if (attachments.some((file) =>
        !file.name || !file.dataUrl.startsWith("data:") || !Number.isFinite(file.size) ||
        file.size < 0 || file.size > 2 * 1024 * 1024
      ) || attachments.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        throw new Error("المرفقات غير صحيحة أو تجاوزت الحد المسموح.");
      }
      if (draft.cart.some((line) =>
        line.branchId && !state.branches.some((entry) => entry.id === String(line.branchId) && !entry.off)
      )) throw new Error("أحد فروع بنود المسودة غير متاح.");
      const cleanDraft: InvoiceDraft = {
        ...draft,
        id: String(draft.id),
        code: String(draft.code || "").trim(),
        partyId: String(draft.partyId || ""),
        branchId: String(draft.branchId),
        date: draftDate,
        cart: draft.cart.map((line) => ({
          ...line,
          q: Number(line.q) || 0,
          p: Number(line.p) || 0,
          cost: Number(line.cost) || 0
        })),
        attachments,
        updatedAt: opDate
      };
      state.invoiceDrafts = [cleanDraft, ...state.invoiceDrafts.filter((entry) => entry.id !== cleanDraft.id)];
      break;
    }
    case "invoice.draft.delete": {
      const draftId = String(payload.draftId || "");
      if (!draftId) throw new Error("حدد المسودة المطلوب حذفها.");
      state.invoiceDrafts = state.invoiceDrafts.filter((entry) => entry.id !== draftId);
      break;
    }
    case "invoice.create": {
      const doc = payload.invoice as InvoiceDoc;
      if (!doc || !Array.isArray(doc.cart) || (!doc.cart.length && !(doc.subscriptionOnly === true && Number(doc.serviceAmount) > 0))) throw new Error("أضف صنفًا واحدًا على الأقل أو أصدر فاتورة اشتراك خدمة.");
      const docDate = String(doc.date || today());
      if (!validDateOnly(docDate)) throw new Error("تاريخ الفاتورة غير صحيح.");
      if (isAccountingDateClosed(state, docDate)) throw new Error("لا يمكن إصدار فاتورة بتاريخ داخل فترة محاسبية مقفولة.");
      if (state.docs.some((entry) => entry.id === String(doc.id || operation.id))) throw new Error("الفاتورة مسجلة بالفعل.");
      const isSale = doc.name === "المبيعات" || doc.name === "مرتجع مبيعات";
      const isReturn = doc.name === "مرتجع مبيعات" || doc.name === "مرتجع مشتريات";
      const party = findParty(state, doc.partyId, isSale ? 1 : 0, isReturn);
      if (isSale && doc.marketerId) {
        const marketers = state.businessSystems?.["commerce-operations"]?.["module-08"] || [];
        const marketer = marketers.find((entry) => String(entry.id || "") === String(doc.marketerId));
        if (!marketer || String(marketer.status || "نشط") === "موقوف") throw new Error("المسوق المرتبط بالفاتورة غير مسجل أو موقوف.");
        doc.marketerName = String(marketer.name || doc.marketerName || "");
      }
      const branchId = String(doc.branchId || state.branches.find((x) => x.primary && !x.off)?.id || state.branches.find((x) => !x.off)?.id || "");
      if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) {
        throw new Error("اختر فرعًا نشطًا للفاتورة.");
      }
      if (!isPartyAvailableInBranch(state, party, branchId)) throw new Error("العميل أو المورد غير مرتبط بقائمة الشركاء المتاحة لهذا الفرع.");
      const sourceCenterAllocations = isReturn && doc.refId ? state.docs.find((entry) => entry.id === doc.refId)?.costCenterAllocations : undefined;
      doc.costCenterAllocations = normalizeCostCenterAllocations(state, doc.costCenterAllocations || sourceCenterAllocations);
      doc.cart = doc.cart.map((line) => {
        const item = findItem(state, line.itemId, isReturn);
        const itemBranchId = String(line.branchId || branchId);
        if (!isItemAvailableInBranch(state, item, itemBranchId)) throw new Error("الصنف غير متاح ضمن قائمة منتجات هذا الفرع: " + item.n);
        return normalizeItemUnitLine(item, line);
      });
      if (doc.name === "المبيعات" && String(doc.cashier || "").trim()) {
        const cashier = String(doc.cashier).trim();
        const shift = state.cashierShifts.find((entry) =>
          entry.id === String(doc.shiftId || "") &&
          entry.cashier === cashier &&
          entry.branchId === branchId &&
          entry.status === "مفتوحة"
        );
        if (!shift) throw new Error("افتح وردية للكاشير في الفرع المحدد قبل تسجيل البيع.");
      }
      const stockDirection = doc.name === "المبيعات" || doc.name === "مرتجع مشتريات" ? -1 : 1;
      const inventorySettings = state.systemSettings.preferences?.inventory;
      const allowNegativeStock = Boolean(
        inventorySettings && typeof inventorySettings === "object" && !Array.isArray(inventorySettings) &&
        (inventorySettings as Record<string, unknown>).allowNegativeStock
      );
      if (!["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"].includes(doc.name)) throw new Error("نوع الفاتورة غير صحيح.");
      const account = doc.pay === null ? -1 : Number(doc.pay);
      if (!Number.isInteger(account) || account < -1 || account > 2) throw new Error("طريقة الدفع غير صحيحة.");
      const grossAmount = totalOf(doc.cart, (line) => Number(line.q) * Number(line.p)) + (doc.subscriptionOnly === true ? Number(doc.serviceAmount || 0) : 0);
      const discount = Number(doc.disc || 0);
      let taxAmount = Number(doc.taxAmount || 0);
      let taxIncludedAmount = Number(doc.taxIncludedAmount || 0);
      const invoiceDiscountAmount = Number(doc.invoiceDiscountAmount ?? 0);
      const settlementAmount = Number(doc.settlementAmount || 0);
      if (!Number.isFinite(discount) || discount < 0 || discount > grossAmount + taxAmount ||
        !Number.isFinite(taxAmount) || taxAmount < 0 ||
        !Number.isFinite(taxIncludedAmount) || taxIncludedAmount < 0 ||
        !Number.isFinite(settlementAmount) || settlementAmount < 0 ||
        !Number.isFinite(invoiceDiscountAmount) || invoiceDiscountAmount < 0) {
        throw new Error("قيمة الخصم أو الضريبة أو التسوية غير صحيحة.");
      }
      const preferencesForInvoice = state.systemSettings.preferences || {};
      const configuredInvoiceTaxes = Array.isArray(preferencesForInvoice.taxRates)
        ? preferencesForInvoice.taxRates as Array<{ id?: string; name?: string; rate?: number; included?: boolean }>
        : [];
      const hasLineTaxMetadata = doc.cart.some((line) => Boolean(line.taxId) || Number(line.taxRate || 0) > 0);
      if (!isReturn) {
        const itemDiscountTotal = totalOf(doc.cart, (line) => {
          const lineGross = Number(line.q) * Number(line.p);
          const rawDiscount = Number(line.discount || 0);
          return line.discountType === "p" ? lineGross * rawDiscount / 100 : rawDiscount;
        });
        const resolvedInvoiceDiscount = Number(doc.invoiceDiscountAmount ?? Math.max(0, discount - itemDiscountTotal));
        if (Math.abs(discount - itemDiscountTotal - resolvedInvoiceDiscount) > 0.01) {
          throw new Error("تفاصيل خصومات بنود الفاتورة غير متطابقة.");
        }
        for (const line of doc.cart) {
          const lineGross = Number(line.q) * Number(line.p);
          const rawDiscount = Number(line.discount || 0);
          const lineDiscount = line.discountType === "p" ? lineGross * rawDiscount / 100 : rawDiscount;
          if (!Number.isFinite(lineDiscount) || lineDiscount < 0 || lineDiscount > lineGross + 0.01) {
            throw new Error("خصم بند الفاتورة غير صحيح.");
          }
        }
        if (!doc.quoteId && !doc.purchaseOrderId && hasLineTaxMetadata) {
          const bases = doc.cart.map((line) => {
            const lineGross = Number(line.q) * Number(line.p);
            const rawDiscount = Number(line.discount || 0);
            const lineDiscount = line.discountType === "p" ? lineGross * rawDiscount / 100 : rawDiscount;
            return Math.max(0, lineGross - lineDiscount);
          });
          const baseTotal = totalOf(bases, (value) => value);
          if (resolvedInvoiceDiscount > baseTotal + 0.01) {
            throw new Error("خصم الفاتورة لا يمكن أن يتجاوز إجمالي البنود بعد خصم البنود.");
          }
          let calculatedTax = 0;
          let calculatedIncludedTax = 0;
          doc.cart.forEach((line, index) => {
            const selectedTax = line.taxId
              ? configuredInvoiceTaxes.find((entry) => String(entry.id || "") === String(line.taxId))
              : undefined;
            if (line.taxId && !selectedTax) throw new Error("الضريبة المحددة غير موجودة في إعدادات النظام.");
            const requestedRate = Number(line.taxRate || 0);
            const configuredRate = selectedTax ? Number(selectedTax.rate) : 0;
            if (requestedRate > 0 && !selectedTax) throw new Error("اختر ضريبة معرفة من إعدادات النظام بدل إدخال نسبة غير معتمدة.");
            if (selectedTax && Math.abs(requestedRate - configuredRate) > 0.0001) {
              throw new Error("نسبة الضريبة لا تطابق إعدادات النظام.");
            }
            const included = selectedTax ? Boolean(selectedTax.included) : false;
            if (selectedTax && Boolean(line.taxIncluded) !== included) {
              throw new Error("نوع احتساب الضريبة لا يطابق إعدادات النظام.");
            }
            const share = baseTotal > 0 ? resolvedInvoiceDiscount * bases[index] / baseTotal : 0;
            const taxable = Math.max(0, bases[index] - share);
            const tax = configuredRate > 0
              ? (included ? taxable * configuredRate / (100 + configuredRate) : taxable * configuredRate / 100)
              : 0;
            calculatedTax += tax;
            if (included) calculatedIncludedTax += tax;
          });
          calculatedTax = Math.round(calculatedTax * 100) / 100;
          calculatedIncludedTax = Math.round(calculatedIncludedTax * 100) / 100;
          if (Math.abs(taxAmount - calculatedTax) > 0.02 || Math.abs(taxIncludedAmount - calculatedIncludedTax) > 0.02) {
            throw new Error("قيمة الضريبة في الفاتورة لا تطابق الضرائب المعرفة في إعدادات النظام.");
          }
          taxAmount = calculatedTax;
          taxIncludedAmount = calculatedIncludedTax;
        } else if (!doc.quoteId && !doc.purchaseOrderId && taxAmount > 0 && !hasLineTaxMetadata) {
          throw new Error("لا يمكن إضافة ضريبة يدوية إلى الفاتورة دون اختيار ضريبة معتمدة من إعدادات النظام.");
        }
      }
      if (doc.quoteId && !isReturn) {
        const quote = state.quotes.find((entry) => entry.id === doc.quoteId);
        if (!quote || quote.status !== "محول إلى فاتورة" || quote.invoiceRef !== doc.code ||
          doc.id !== "quote-invoice:" + quote.id || doc.name !== "المبيعات" ||
          quote.partyId !== doc.partyId || quote.branchId !== branchId ||
          Math.abs(Number(doc.disc || 0) - Number(quote.disc || 0)) > 0.01 ||
          Math.abs(Number(doc.invoiceDiscountAmount || 0) - Number(quote.invoiceDiscountAmount || 0)) > 0.01 ||
          Math.abs(Number(doc.taxAmount || 0) - Number(quote.taxAmount || 0)) > 0.02 ||
          Math.abs(Number(doc.taxIncludedAmount || 0) - Number(quote.taxIncludedAmount || 0)) > 0.02 ||
          doc.cart.length !== quote.cart.length || quote.cart.some((line, index) => {
            const invoiceLine = doc.cart[index];
            return !invoiceLine || invoiceLine.itemId !== line.itemId ||
              String(invoiceLine.variantId || "") !== String(line.variantId || "") ||
              String(invoiceLine.unitId || "base") !== String(line.unitId || "base") ||
              Math.abs(Number(invoiceLine.unitFactor || 1) - Number(line.unitFactor || 1)) > 0.0000001 ||
              String(invoiceLine.unitBarcode || "") !== String(line.unitBarcode || "") ||
              String(invoiceLine.branchId || branchId) !== String(line.branchId || branchId) ||
              Number(invoiceLine.q) !== Number(line.q) || Math.abs(Number(invoiceLine.p) - Number(line.p)) > 0.0001 ||
              Math.abs(Number(invoiceLine.discount || 0) - Number(line.discount || 0)) > 0.0001 ||
              String(invoiceLine.discountType || "v") !== String(line.discountType || "v") ||
              String(invoiceLine.taxId || "") !== String(line.taxId || "") ||
              Math.abs(Number(invoiceLine.taxRate || 0) - Number(line.taxRate || 0)) > 0.0001 ||
              Boolean(invoiceLine.taxIncluded) !== Boolean(line.taxIncluded);
          })) throw new Error("الفاتورة لا تطابق عرض السعر المعتمد للتحويل.");
      }
      if (doc.purchaseOrderId && !isReturn) {
        if (doc.name !== "المشتريات") throw new Error("أمر الشراء لا يمكن تحويله إلا إلى فاتورة مشتريات.");
        const order = state.purchaseOrders.find((entry) => entry.id === doc.purchaseOrderId);
        if (!order || order.status !== "مستلم" || order.convertedInvoiceId !== doc.id) throw new Error("فاتورة أمر الشراء غير مرتبطة باستلام معتمد.");
        if (doc.cart.length !== order.lines.length || order.lines.some((line, index) => {
          const invoiceLine = doc.cart[index];
          return !invoiceLine || invoiceLine.itemId !== line.itemId || String(invoiceLine.variantId || "") !== String(line.variantId || "") ||
            Number(invoiceLine.q) !== Number(line.quantity) || Math.abs(Number(invoiceLine.p) - Number(line.price)) > 0.0001;
        })) throw new Error("بنود فاتورة المشتريات لا تطابق أمر الشراء المعتمد.");
        const lineDiscount = totalOf(order.lines, (line) => {
          const gross = Number(line.quantity) * Number(line.price);
          return line.discountType === "p" ? gross * Number(line.discount || 0) / 100 : Number(line.discount || 0);
        });
        const taxable = totalOf(order.lines, (line) => {
          const gross = Number(line.quantity) * Number(line.price);
          const value = line.discountType === "p" ? gross * Number(line.discount || 0) / 100 : Number(line.discount || 0);
          return Math.max(0, gross - value);
        });
        const orderTax = Math.max(0, Number(order.subtotal) - taxable);
        const orderDiscount = lineDiscount + (order.invoiceDiscountType === "p"
          ? Number(order.subtotal) * Number(order.invoiceDiscount || 0) / 100
          : Number(order.invoiceDiscount || 0));
        if (Math.abs(taxAmount - orderTax) > 0.01 || Math.abs(discount - orderDiscount) > 0.01) {
          throw new Error("الخصم أو الضريبة لا يطابقان أمر الشراء المعتمد.");
        }
      }
      const preferences = state.systemSettings.preferences || {};
      const salesSettings = preferences.sales && typeof preferences.sales === "object" ? preferences.sales as Record<string, unknown> : {};
      const purchasesSettings = preferences.purchases && typeof preferences.purchases === "object" ? preferences.purchases as Record<string, unknown> : {};
      if (!isReturn && ((isSale && salesSettings.invoiceDiscount === false &&
        (doc.quoteId ? Number(doc.invoiceDiscountAmount || 0) > 0 : discount > 0)) ||
        (!isSale && purchasesSettings.invoiceDiscount === false && discount > 0))) {
        throw new Error("خصم الفاتورة معطل حسب إعدادات النظام.");
      }
      if (!isReturn && isSale && salesSettings.itemDiscount !== true &&
        doc.cart.some((line) => Number(line.discount || 0) > 0)) {
        throw new Error("خصم بنود الفاتورة معطل حسب إعدادات النظام.");
      }
      if (!isReturn && isSale) {
        for (const line of doc.cart) {
          const item = findItem(state, line.itemId);
          const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
          const unitFactor = Number(line.unitFactor || 1);
          const unitCost = Number(variant?.cost ?? item.cost ?? 0) * unitFactor;
          const submittedPrice = Number(line.p);
          const minimumSalePrice = Number(variant?.minimumSalePrice ?? item.minimumSalePrice ?? 0) * unitFactor;
          if (salesSettings.allowBelowCostSale !== true && submittedPrice + 0.0001 < unitCost) {
            throw new Error("لا يمكن إصدار فاتورة بيع بسعر أقل من التكلفة حسب إعدادات المبيعات.");
          }
          if (salesSettings.enableMinimumSalePrice === true && minimumSalePrice > 0 && submittedPrice + 0.0001 < minimumSalePrice) {
            throw new Error("سعر البيع أقل من الحد الأدنى المحدد لهذا المنتج.");
          }
        }
      }
      if (!isReturn && ((isSale && salesSettings.allowEditPrice === false) || (!isSale && purchasesSettings.allowEditPrice === false))) {
        for (const line of doc.cart) {
          const item = findItem(state, line.itemId);
          const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
          const unitFactor = Number(line.unitFactor || 1);
          const selectedUnit = resolveItemUnit(item, line.unitId === "base" ? undefined : line.unitId);
          const basePrice = isSale
            ? Number(selectedUnit.id ? (item.units || []).find((unit) => unit.id === selectedUnit.id)?.price ?? Number(variant?.price ?? item.price) * unitFactor : Number(variant?.price ?? item.price))
            : Number(variant?.cost ?? item.cost) * unitFactor;
          const saleSourceSystem = String(doc.sourceSystem || "clothing");
          const promotion = isSale ? state.clothingPromotions.filter((offer) =>
            (String(offer.sourceSystem || "") === saleSourceSystem || ((saleSourceSystem === "clothing-commerce" || saleSourceSystem === "clothing") && (String(offer.sourceSystem || "") === "clothing" || !String(offer.sourceSystem || "")))) &&
            offer.active && offer.startsAt <= String(doc.date || today()) && offer.endsAt >= String(doc.date || today()) &&
            (offer.target === "all" || (offer.target === "category" && offer.targetId === item.cat) || (offer.target === "item" && offer.targetId === item.id))
          ).sort((a, b) =>
            (b.kind === "p" ? basePrice * b.value / 100 : b.value * unitFactor) -
            (a.kind === "p" ? basePrice * a.value / 100 : a.value * unitFactor)
          )[0] : undefined;
          const promotedPrice = promotion ? Math.max(0, basePrice - (promotion.kind === "p" ? basePrice * promotion.value / 100 : promotion.value * unitFactor)) : basePrice;
          const submittedPrice = Number(line.p);
          const acceptedPrice = Math.abs(submittedPrice - basePrice) <= 0.0001 || Math.abs(submittedPrice - promotedPrice) <= 0.0001;
          if (!acceptedPrice) {
            throw new Error(isSale ? "تعديل أسعار البيع معطل؛ أعد تحميل السعر المعتمد للصنف." : "تعديل أسعار الشراء معطل؛ أعد تحميل تكلفة الصنف المعتمدة.");
          }
        }
      }
      if (doc.code && state.docs.some((entry) => entry.id !== doc.id && entry.code === doc.code)) {
        if (payload.autoCode === true) {
          const originalCode = String(doc.code).trim();
          const match = originalCode.match(/^(.*?)(\d+)$/);
          const stem = match ? match[1] : originalCode + "-";
          const width = match ? match[2].length : 2;
          let sequence = match ? Number(match[2]) : 1;
          let candidate = originalCode;
          const used = new Set(state.docs.filter((entry) => entry.id !== doc.id).map((entry) => String(entry.code || "")));
          do {
            sequence += 1;
            candidate = stem + String(sequence).padStart(width, "0");
          } while (used.has(candidate));
          doc.code = candidate;
        } else {
          throw new Error("رقم الفاتورة مستخدم بالفعل. أدخل رقمًا مختلفًا أو اترك الرقم التلقائي.");
        }
      }
      const linkedDeliveryOrder = doc.deliveryOrderId
        ? state.deliveryOrders.find((entry) => entry.id === String(doc.deliveryOrderId))
        : undefined;
      const validDeliveryInvoiceLink = Boolean(linkedDeliveryOrder &&
        linkedDeliveryOrder.status === "تم التسليم" &&
        linkedDeliveryOrder.invoiceId === doc.id &&
        linkedDeliveryOrder.partyId === doc.partyId &&
        linkedDeliveryOrder.branchId === String(doc.branchId || "") &&
        String(linkedDeliveryOrder.sourceSystem || "") === String(doc.sourceSystem || "") &&
        linkedDeliveryOrder.lines.length === doc.cart.length &&
        linkedDeliveryOrder.lines.every((line, index) => {
          const invoiceLine = doc.cart[index];
          return line.itemId === invoiceLine.itemId &&
            String(line.variantId || "") === String(invoiceLine.variantId || "") &&
            Number(line.q) === Number(invoiceLine.q) &&
            Number(line.p) === Number(invoiceLine.p) &&
            Number(line.cost) === Number(invoiceLine.cost);
        }));
      if (doc.deliveryOrderId && !validDeliveryInvoiceLink) throw new Error("فاتورة الشحن لا تطابق طلبًا مسلّمًا ومعتمدًا.");
      const configuredLimit = Number(state.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10);
      // Only the promotion discount persisted on a server-linked delivered order
      // is exempt. A caller-supplied activity tag alone cannot turn manual discounts into promotions.
      const verifiedPromotionDiscount = isSale && !isReturn && validDeliveryInvoiceLink && Boolean(doc.sourceSystem)
        ? Number(linkedDeliveryOrder?.discountTotal || 0)
        : 0;
      const manualDiscount = Math.max(0, discount - verifiedPromotionDiscount);
      if (isSale && !doc.subscriptionOnly && doc.name === "المبيعات" && grossAmount > 0 &&
        manualDiscount / grossAmount * 100 > configuredLimit &&
        !String(doc.discountApprovedBy || "").trim()) {
        throw new Error("الخصم اليدوي تجاوز الحد المسموح للكاشير ويحتاج اعتماد مدير.");
      }
      const shippingFee = Number(doc.shippingFee || 0);
      if (!Number.isFinite(shippingFee) || shippingFee < 0) throw new Error("مصاريف الشحن غير صحيحة.");
      if (taxIncludedAmount > taxAmount + 0.01) throw new Error("قيمة الضريبة الشاملة غير صحيحة.");
      if (!Number.isFinite(settlementAmount) || settlementAmount < 0 || settlementAmount > grossAmount + taxAmount + shippingFee + 0.01) {
        throw new Error("مبلغ التسوية غير صحيح.");
      }
      if (doc.dueDate && !validDateOnly(String(doc.dueDate))) throw new Error("تاريخ الاستحقاق غير صحيح.");
      const attachments = Array.isArray(doc.attachments) ? doc.attachments.map((file) => ({
        name: String(file.name || ""),
        type: String(file.type || ""),
        size: Number(file.size || 0),
        dataUrl: String(file.dataUrl || "")
      })) : [];
      if (attachments.some((file) =>
        !file.name || !file.dataUrl.startsWith("data:") || !Number.isFinite(file.size) ||
        file.size < 0 || file.size > 2 * 1024 * 1024
      ) || attachments.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
        throw new Error("المرفقات غير صحيحة أو تجاوزت الحد المسموح.");
      }
      const computed = grossAmount - discount + taxAmount - taxIncludedAmount + shippingFee - settlementAmount;
      const amount = Math.round(Math.max(computed, 0) * 100) / 100;
      requirePositive(amount, "صافي الفاتورة");
      if (isReturn && !String(doc.refId || "").trim()) throw new Error("اختر الفاتورة الأصلية للمرتجع.");
      if (isReturn && doc.refId) {
        const source = state.docs.find((x) => x.id === doc.refId && x.partyId === doc.partyId && x.name === (doc.name === "مرتجع مبيعات" ? "المبيعات" : "المشتريات"));
        if (!source) throw new Error("الفاتورة الأصلية غير موجودة لهذا الطرف.");
        const sourceBranchId = String(source.branchId || branchId);
        const crossBranchReturn = sourceBranchId !== branchId;
        if (crossBranchReturn && (
          getBranchPartnerList(state, sourceBranchId) !== getBranchPartnerList(state, branchId) ||
          !isPartyAvailableInBranch(state, party, sourceBranchId) ||
          !isPartyAvailableInBranch(state, party, branchId)
        )) throw new Error("لا يمكن تنفيذ المرتجع من فرع آخر إلا إذا كان الفرعان مرتبطين بقائمة الشركاء نفسها.");
        const sourceGross = totalOf(source.cart, (line) => Number(line.q) * Number(line.p));
        const returnedGross = totalOf(doc.cart, (line) => {
          const sourceLine = source.cart.find((entry) =>
            entry.itemId === line.itemId &&
            String(entry.variantId || "") === String(line.variantId || "") &&
            (crossBranchReturn || String(entry.branchId || source.branchId || branchId) === String(line.branchId || branchId))
          );
          if (!sourceLine) throw new Error("الصنف أو المتغير غير موجود في الفاتورة الأصلية.");
          if (crossBranchReturn && !isItemAvailableInBranch(state, findItem(state, line.itemId, true), branchId)) throw new Error("الصنف غير متاح في قائمة منتجات الفرع الذي يستقبل المرتجع.");
          const sourceUnitFactor = Math.max(0.000001, Number(sourceLine.unitFactor || 1));
          const returnUnitFactor = Math.max(0.000001, Number(line.unitFactor || 1));
          const sourceBasePrice = Number(sourceLine.p) / sourceUnitFactor;
          const returnBasePrice = Number(line.p) / returnUnitFactor;
          if (Math.abs(returnBasePrice - sourceBasePrice) > 0.0001) throw new Error("سعر المرتجع يجب أن يطابق سعر الوحدة الأساسية في الفاتورة الأصلية.");
          line.branchId = crossBranchReturn ? branchId : String(line.branchId || sourceLine.branchId || source.branchId || branchId);
          line.cost = (Number(sourceLine.cost) || 0) / sourceUnitFactor * returnUnitFactor;
          return Number(line.q) * Number(line.p);
        });
        const expectedReturnDiscount = sourceGross > 0
          ? Math.round((Number(source.disc || 0) * returnedGross / sourceGross) * 100) / 100
          : 0;
        const expectedReturnTax = sourceGross > 0
          ? Math.round((Number(source.taxAmount || 0) * returnedGross / sourceGross) * 100) / 100
          : 0;
        const expectedIncludedReturnTax = sourceGross > 0
          ? Math.round((Number(source.taxIncludedAmount || 0) * returnedGross / sourceGross) * 100) / 100
          : 0;
        const expectedReturnSettlement = sourceGross > 0
          ? Math.round((Number(source.settlementAmount || 0) * returnedGross / sourceGross) * 100) / 100
          : 0;
        const expectedReturnShipping = sourceGross > 0
          ? Math.round((Number(source.shippingFee || 0) * returnedGross / sourceGross) * 100) / 100
          : 0;
        if (Math.abs(discount - expectedReturnDiscount) > 0.01) {
          throw new Error("خصم المرتجع يجب أن يُحسب بنسبة الخصم المسجلة في الفاتورة الأصلية.");
        }
        if (Math.abs(taxAmount - expectedReturnTax) > 0.01 ||
            Math.abs(taxIncludedAmount - expectedIncludedReturnTax) > 0.01 ||
            Math.abs(settlementAmount - expectedReturnSettlement) > 0.01 ||
            Math.abs(shippingFee - expectedReturnShipping) > 0.01) {
          throw new Error("ضريبة المرتجع يجب أن تُحسب بنسبة الضريبة المسجلة في الفاتورة الأصلية، كما يجب احتساب التسوية والشحن بنسبة القيم المسجلة.");
        }
        const returnQuantities = new Map<string, number>();
        doc.cart.forEach((line) => {
          const key = String(line.itemId) + "::" + String(line.variantId || "");
          returnQuantities.set(key, (returnQuantities.get(key) || 0) + Number(line.q) * Number(line.unitFactor || 1));
        });
        for (const [key, quantity] of returnQuantities) {
          const [itemId, variantId] = key.split("::");
          const sameVariant = (line: InvoiceLine) =>
            line.itemId === itemId &&
            String(line.variantId || "") === variantId;
          const sold = totalOf(source.cart.filter(sameVariant), (line) => Number(line.q) * Number(line.unitFactor || 1));
          const returned = totalOf(
            state.docs.filter((entry) => entry.refId === doc.refId && entry.status !== "cancelled"),
            (returnDoc: InvoiceDoc) => totalOf(returnDoc.cart.filter(sameVariant), (line: InvoiceLine) => Number(line.q) * Number(line.unitFactor || 1))
          );
          if (quantity > sold - returned) throw new Error("كمية المرتجع أكبر من الكمية المتبقية لنفس المقاس واللون في الفاتورة.");
        }
      }
      doc.cart = doc.cart.map((line) => {
        const item = findItem(state, line.itemId, isReturn);
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && (isReturn || !entry.off)) : undefined;
        const unitFactor = Number(line.unitFactor || 1);
        const trustedCost = isReturn ? Number(line.cost || 0) : isSale ? Number(variant?.cost ?? item.cost) * unitFactor : Number(line.p);
        if (!Number.isFinite(trustedCost) || trustedCost < 0) throw new Error("تكلفة الصنف غير صحيحة ولا يمكن اعتمادها في الفاتورة.");
        const lineBranchId = String(line.branchId || branchId);
        if (!state.branches.some((entry) => entry.id === lineBranchId && !entry.off)) {
          throw new Error("فرع أحد بنود الفاتورة غير متاح.");
        }
        return { ...line, branchId: lineBranchId, unitFactor, cost: Math.round(trustedCost * 100) / 100 };
      });
      const invoiceQuantities = new Map<string, number>();
      doc.cart.forEach((line) => {
        requirePositive(Number(line.q), "الكمية");
        if (!Number.isFinite(Number(line.p)) || Number(line.p) < 0) throw new Error("سعر الصنف غير صحيح.");
        const lineBranchId = String(line.branchId || branchId);
        const key = String(line.itemId) + "::" + String(line.variantId || "") + "::" + lineBranchId;
        invoiceQuantities.set(key, (invoiceQuantities.get(key) || 0) + Number(line.q) * Number(line.unitFactor || 1));
      });
      invoiceQuantities.forEach((quantity, key) => {
        const [itemId, variantId, lineBranchId] = key.split("::");
        if (!state.branches.some((entry) => entry.id === lineBranchId && !entry.off)) {
          throw new Error("فرع أحد بنود الفاتورة غير متاح.");
        }
        const item = findItem(state, itemId, isReturn);
        if (item.kind === "service") return;
        const variant = variantId ? item.variants?.find((entry) => entry.id === variantId && (isReturn || !entry.off)) : undefined;
        if (item.variants?.length && !variantId) throw new Error("اختر المقاس واللون للصنف " + item.n + " قبل تسجيل الحركة.");
        if (variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف.");
        const available = variant ? Number(variant.stock[lineBranchId] || 0) : Number(item.stock[lineBranchId] || 0);
        const reserved = stockDirection < 0 ? getReservedStock(state, lineBranchId, item.id, variantId || undefined) : 0;
        if (stockDirection < 0 && available - reserved < quantity && !allowNegativeStock) {
          throw new Error("الكمية المطلوبة أكبر من المخزون المتاح للصنف " + item.n + (variant ? " · " + variant.color + " · " + variant.size : ""));
        }
      });
      const paymentParts = Array.isArray(doc.paymentParts) ? doc.paymentParts : null;
      let paidTotal = 0;
      if (!isReturn && paymentParts) {
        paidTotal = totalOf(paymentParts, (part) => Number(part.amount));
        if (paymentParts.some((part) => !Number.isInteger(Number(part.account)) || Number(part.account) < 0 || Number(part.account) > 2 || !Number.isFinite(Number(part.amount)) || Number(part.amount) < 0) || paidTotal > amount + 0.01) {
          throw new Error("تفاصيل دفعات الفاتورة غير صحيحة.");
        }
        paymentParts.forEach((part) => {
          if (Number(part.amount) <= 0 || !part.treasuryId) return;
          paymentLineTreasuryCode(state, part, isSale, branchId);
          const methods = Array.isArray(state.systemSettings.preferences?.paymentMethods)
            ? state.systemSettings.preferences.paymentMethods as ConfiguredPaymentMethod[]
            : [];
          const configuredMethod = methods.find((method) => method.id === String(part.paymentMethodId || ""));
          if (part.paymentMethodId && methods.length && !configuredMethod) throw new Error("طريقة الدفع المحددة لم تعد موجودة في الإعدادات.");
          const methodTreasuryType = configuredMethod?.accountType === "الحسابات البنكية" ? "bank" : configuredMethod?.accountType === "محافظ إلكترونية" ? "wallet" : configuredMethod?.accountType === "الخزائن النقدية" ? "cash" : undefined;
          const selectedMethodTreasury = state.treasuries.find((entry) => entry.id === String(part.treasuryId || "") && entry.active);
          if (methodTreasuryType && selectedMethodTreasury && selectedMethodTreasury.type !== methodTreasuryType) throw new Error("نوع الحساب لا يطابق نوع طريقة الدفع المحددة.");
          const posShift = doc.shiftId ? state.cashierShifts.find((entry) => entry.id === String(doc.shiftId) && entry.status === "مفتوحة") : undefined;
          const usesPosTill = Number(part.account) === 0 && Boolean(posShift?.posTreasuryId) && posShift?.posTreasuryId === part.treasuryId;
          if (configuredMethod?.treasuryId && configuredMethod.treasuryId !== part.treasuryId && !usesPosTill) throw new Error("الحساب المحدد لا يطابق الحساب الثابت لطريقة الدفع.");
        });
      }
      const outstanding = !isReturn
        ? Math.round((amount - (paymentParts ? paidTotal : account >= 0 ? amount : 0)) * 100) / 100
        : 0;
      const returnBalanceBranchId = isReturn && doc.refId
        ? String(state.docs.find((entry) => entry.id === doc.refId)?.branchId || branchId)
        : branchId;
      let returnDueOffset = 0;
      if (isReturn && doc.refId) {
        const sourceInvoice = state.docs.find((entry) => entry.id === doc.refId && entry.partyId === party.id);
        if (!sourceInvoice) throw new Error("الفاتورة الأصلية غير موجودة لتسوية المرتجع.");
        const sourcePaid = sourceInvoice.paidAmount !== undefined
          ? Number(sourceInvoice.paidAmount || 0)
          : Array.isArray(sourceInvoice.paymentParts)
            ? totalOf(sourceInvoice.paymentParts, (part) => Number(part.amount))
            : Number(sourceInvoice.pay) >= 0 ? Number(sourceInvoice.total || 0) : 0;
        const sourceDue = Math.max(0, Math.round((Number(sourceInvoice.total || 0) - sourcePaid) * 100) / 100);
        const priorOffsets = totalOf(state.docs.filter((entry) =>
          entry.refId === sourceInvoice.id && entry.status !== "cancelled" && !entry.cancelledAt &&
          (entry.name === "مرتجع مبيعات" || entry.name === "مرتجع مشتريات")
        ), (entry) => Number(entry.returnDueOffset ?? (Number(entry.pay) < 0 ? entry.total : 0)));
        // Apply the return against the original invoice's actual remaining balance first,
        // regardless of the return's selected cash account. Any amount beyond the due
        // balance is a refund/credit to the customer or supplier.
        returnDueOffset = Math.min(amount, Math.max(0, sourceDue - priorOffsets));
        returnDueOffset = Math.round(returnDueOffset * 100) / 100;
      }
      if (isReturn && paymentParts) {
        const refundTotal = totalOf(paymentParts, (part) => Number(part.amount));
        if (paymentParts.some((part) => !Number.isInteger(Number(part.account)) || Number(part.account) < 0 || Number(part.account) > 2 || !Number.isFinite(Number(part.amount)) || Number(part.amount) < 0) ||
            Math.abs(refundTotal - Math.max(0, amount - returnDueOffset)) > 0.01) {
          throw new Error("تفاصيل رد مبالغ المرتجع غير صحيحة أو تتجاوز المبلغ المستحق رده.");
        }
        paymentParts.forEach((part) => {
          if (Number(part.amount) > 0) paymentLineTreasuryCode(state, part, false, branchId);
        });
      }
      if (isSale && !isReturn && outstanding > 0 && party.creditLimit !== undefined) {
        const creditLimit = Number(party.creditLimit);
        if (!Number.isFinite(creditLimit) || creditLimit < 0) throw new Error("حد ائتمان العميل غير صحيح.");
        if (partyBalanceForBranch(state, party, branchId) + outstanding > creditLimit + 0.01) {
          throw new Error("تم تجاوز حد ائتمان العميل. قلّل المبلغ الآجل أو سجّل تحصيلًا قبل إصدار الفاتورة.");
        }
      }
      const gatedInvoiceLines: Array<{branchId:string;type:"استلام"|"صرف";itemId:string;variantId?:string;quantity:number;unit:string;unitCost:number}> = [];
      const completedInvoiceLines: Array<{branchId:string;type:"استلام"|"صرف";itemId:string;variantId?:string;quantity:number;unit:string;unitCost:number}> = [];
      doc.cart.forEach((line) => {
        const item = findItem(state, line.itemId, isReturn);
        if (item.kind === "service") return;
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && (isReturn || !entry.off)) : undefined;
        const lineBranchId = String(line.branchId || branchId);
        if (item.variants?.length && !line.variantId) throw new Error("اختر المقاس واللون للصنف " + item.n + " قبل تسجيل الحركة.");
        if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف.");
        const quantity = Number(line.q) * Number(line.unitFactor || 1);
        const warehouse = state.branches.find(entry => entry.id === lineBranchId);
        const movementType: "استلام" | "صرف" = stockDirection > 0 ? "استلام" : "صرف";
        const requiresApproval = Boolean(warehouse && (stockDirection > 0 ? warehouse.receiveApproval : warehouse.issueApproval));
        const unit = String(item.unit || "وحدة");
        const unitCost = Math.round((Number(line.cost || 0) / Math.max(0.000001, Number(line.unitFactor || 1))) * 100) / 100;
        const stockLine = {branchId:lineBranchId,type:movementType,itemId:item.id,...(variant?{variantId:variant.id}:{}),quantity,unit,unitCost};
        if (requiresApproval) {
          gatedInvoiceLines.push(stockLine);
          return;
        }
        if (variant) {
          variant.stock[lineBranchId] = Number(variant.stock[lineBranchId] || 0) + stockDirection * quantity;
          item.stock[lineBranchId] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[lineBranchId] || 0), 0);
        } else item.stock[lineBranchId] = Number(item.stock[lineBranchId] || 0) + stockDirection * quantity;
        const detail = (variant ? party.n + " · " + variant.color + " · " + variant.size + (variant.model ? " · " + variant.model : "") : party.n) + " · " + unit;
        addStockMovement(state, operation, item, lineBranchId, stockDirection * quantity, doc.name, detail, docDate, String(doc.id || operation.id));
        completedInvoiceLines.push(stockLine);
      });
      const invoiceId = String(doc.id || operation.id);
      const completedGroups = new Map<string, typeof completedInvoiceLines>();
      completedInvoiceLines.forEach(line => { const key = line.branchId + "::" + line.type; completedGroups.set(key,[...(completedGroups.get(key)||[]),line]); });
      completedGroups.forEach((lines,key) => {
        const separator = key.lastIndexOf("::");
        const warehouseId = key.slice(0, separator);
        const type: "استلام" | "صرف" = key.slice(separator + 2) === "استلام" ? "استلام" : "صرف";
        const lineCost = lines.reduce((sum,line) => sum + line.quantity * line.unitCost, 0);
        state.stockRequests.unshift({
          id: invoiceId + ":stock:" + warehouseId + ":" + type,
          code: nextStockRequestCode(state, docDate), branchId: warehouseId, type,
          source: (doc.code || doc.name) + " · " + doc.name,
          note: "حركة مخزنية آلية مرتبطة بفاتورة " + String(doc.code || invoiceId),
          date: docDate, requestedBy: String(doc.createdBy || ""), decidedBy: String(doc.createdBy || ""),
          decidedAt: opDate, sourceDocumentId: invoiceId, journalEntryId: "invoice-journal:" + invoiceId,
          totalCost: Math.round(lineCost * 100) / 100,
          lines: lines.map(line => ({itemId:line.itemId,...(line.variantId?{variantId:line.variantId}:{}),unit:line.unit,quantity:line.quantity,baseQuantity:line.quantity,unitCost:line.unitCost,approvedQuantity:line.quantity})),
          status: "تمت"
        });
      });
      const gatedGroups = new Map<string, typeof gatedInvoiceLines>();
      gatedInvoiceLines.forEach(line => { const key = line.branchId + "::" + line.type; gatedGroups.set(key,[...(gatedGroups.get(key)||[]),line]); });
      gatedGroups.forEach((lines,key) => {
        const separator = key.lastIndexOf("::");
        const warehouseId = key.slice(0, separator);
        const type: "استلام" | "صرف" = key.slice(separator + 2) === "استلام" ? "استلام" : "صرف";
        const warehouse = state.branches.find(entry => entry.id === warehouseId);
        const lineCost = lines.reduce((sum,line) => sum + line.quantity * line.unitCost, 0);
        state.stockRequests.unshift({
          id: invoiceId + ":stock:" + warehouseId + ":" + type,
          code: nextStockRequestCode(state, docDate), branchId: warehouseId, type,
          source: (doc.code || doc.name) + " · " + doc.name,
          note: "إذن مرتبط بفاتورة " + String(doc.code || invoiceId),
          date: docDate, requestedBy: String(doc.createdBy || ""), sourceDocumentId: invoiceId,
          journalEntryId: "invoice-journal:" + invoiceId, totalCost: Math.round(lineCost * 100) / 100,
          lines: lines.map(line => ({itemId:line.itemId,...(line.variantId?{variantId:line.variantId}:{}),unit:line.unit,quantity:line.quantity,baseQuantity:line.quantity,unitCost:line.unitCost,approvedQuantity:0})),
          status: "في انتظار الإذن", storekeeperIds: warehouse?.storekeeperIds || []
        });
      });
      if (!isReturn && paymentParts) {
        paymentParts.forEach((part) => {
          const value = Number(part.amount), index = Number(part.account);
          if (value <= 0) return;
          const cashChange = isSale ? value : -value;
          if (cashChange < 0 && state.balances[index] < Math.abs(cashChange)) throw new Error("رصيد الحساب لا يكفي في " + ["الخزنة", "البنك", "المحفظة"][index]);
          state.balances[index] += cashChange;
          addLedger(state, operation, index, cashChange, doc.name + " · " + party.n, docDate);
        });
        if (outstanding > 0) {
          changePartyBalance(state, party, branchId, outstanding);
          addPartyMovement(state, operation, party, outstanding, doc.name + " · آجل", docDate, branchId);
        }
      } else if (isReturn && paymentParts) {
        paymentParts.forEach((part, index) => {
          const value = Math.round(Number(part.amount) * 100) / 100;
          const accountIndex = Number(part.account);
          if (value <= 0) return;
          if (state.balances[accountIndex] < value) throw new Error("رصيد " + ["الخزينة", "البنك", "المحفظة"][accountIndex] + " لا يكفي لرد مبلغ المرتجع.");
          state.balances[accountIndex] -= value;
          addLedger(state, { ...operation, id: operation.id + "-return-refund-" + index }, accountIndex, -value, doc.name + " · رد للعميل " + party.n, docDate);
        });
        if (returnDueOffset > 0) {
          changePartyBalance(state, party, returnBalanceBranchId, -returnDueOffset);
          addPartyMovement(state, operation, party, -returnDueOffset, doc.name + " · تسوية رصيد الفاتورة الأصلية", docDate, returnBalanceBranchId);
        }
      } else if (account >= 0) {
        const cashDirection = isSale ? 1 : -1;
        const cashSettlement = isReturn ? Math.max(0, amount - returnDueOffset) : amount;
        const signedCash = cashDirection * (isReturn ? -cashSettlement : cashSettlement);
        if (signedCash < 0 && state.balances[account] < Math.abs(signedCash)) throw new Error("رصيد الحساب لا يكفي.");
        state.balances[account] += signedCash;
        if (signedCash !== 0) addLedger(state, operation, account, signedCash, doc.name + " · " + party.n, docDate);
        if (isReturn && returnDueOffset > 0) {
          changePartyBalance(state, party, returnBalanceBranchId, -returnDueOffset);
          addPartyMovement(state, operation, party, -returnDueOffset, doc.name + " · تسوية رصيد الفاتورة الأصلية", docDate, returnBalanceBranchId);
        }
      } else {
        const partyChange = isReturn ? -amount : amount;
        const balanceBranchId = isReturn ? returnBalanceBranchId : branchId;
        changePartyBalance(state, party, balanceBranchId, partyChange);
        addPartyMovement(state, operation, party, partyChange, doc.name, docDate, balanceBranchId);
      }
      if (isSale) state.week[6] += isReturn ? -amount : amount;
      else state.buy += isReturn ? -amount : amount;
      const inheritedSourceSystem = isReturn && doc.refId ? state.docs.find((entry) => entry.id === doc.refId)?.sourceSystem : undefined;
      const invoiceCustomFields = Array.isArray(state.systemSettings.preferences?.customFields)
        ? state.systemSettings.preferences.customFields as CustomFieldDefinition[]
        : [];
      const invoiceEntity = isSale ? "فواتير المبيعات" : "فواتير المشتريات";
      const sourceCustomData = isReturn && doc.refId
        ? state.docs.find((entry) => entry.id === doc.refId)?.customData
        : undefined;
      const customData = normalizeCustomFieldValues(
        invoiceCustomFields,
        isReturn ? [] : [invoiceEntity],
        doc.customData || sourceCustomData,
      );
      const cleanDoc: InvoiceDoc = {
        ...doc,
        customData,
        sourceSystem: doc.sourceSystem || inheritedSourceSystem,
        id: String(doc.id || operation.id),
        cart: doc.cart.map((line) => ({ ...line, q: Number(line.q), p: Number(line.p), cost: Number(line.cost) || 0 })),
        total: amount,
        disc: Number(doc.disc) || 0,
        taxAmount,
        taxIncludedAmount,
        invoiceDiscountAmount: Number(doc.invoiceDiscountAmount ?? 0),
        settlementAmount,
        shippingFee,
        attachments,
        pay: account,
        paidAmount: paymentParts ? Math.round(totalOf(paymentParts, (part) => Number(part.amount)) * 100) / 100 : doc.paidAmount,
        paymentParts: paymentParts ? paymentParts.map((part) => ({ ...part, account: Number(part.account) as AccountIndex, amount: Number(part.amount) })) : undefined,
        ...(isReturn ? { returnDueOffset } : {}),
        date: docDate,
        hour: Number(doc.hour ?? new Date().getHours()),
        createdAt: doc.createdAt || opDate
      };
      if (cleanDoc.name === "المبيعات" && cleanDoc.sellerId) {
        const preferences = state.systemSettings.preferences || {};
        const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
        const rules = Array.isArray(commissionConfig.rules) ? commissionConfig.rules as Array<Record<string, unknown>> : [];
        const entries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
        const seller = state.sellers.find(entry => entry.id === String(cleanDoc.sellerId));
        const directEmployeeSeller = state.hrms.employees.find(person => person.id === String(cleanDoc.sellerId) && person.isSeller === true);
        const linkedEmployee = seller?.employeeId ? state.hrms.employees.find(person => person.id === seller.employeeId && person.isSeller === true) : undefined;
        const employee = directEmployeeSeller || linkedEmployee;
        const linkedLegacySellerIds = employee ? state.sellers.filter(entry => entry.employeeId === employee.id).map(entry => entry.id) : [];
        const matchedBeneficiaryIds = new Set([String(seller?.id || ""), String(employee?.id || ""), ...linkedLegacySellerIds].filter(Boolean));
        const matchedRules = rules.filter(rule => rule.active !== false && matchedBeneficiaryIds.has(String(rule.beneficiaryId || "")) &&
          (!String(rule.branchId || "") || String(rule.branchId) === branchId));
        const fallbackRate = Number(directEmployeeSeller?.commissionRate ?? linkedEmployee?.commissionRate ?? seller?.rate ?? 0);
        if (!matchedRules.length && (seller || directEmployeeSeller || linkedEmployee) && fallbackRate > 0) matchedRules.push({
          id: "legacy-seller-rate:" + String(cleanDoc.sellerId), name: "النسبة الأساسية للبائع",
          beneficiaryType: directEmployeeSeller ? "employee" : "seller",
          beneficiaryId: directEmployeeSeller?.id || seller?.id || linkedEmployee?.id || String(cleanDoc.sellerId),
          beneficiaryName: directEmployeeSeller?.name || seller?.n || linkedEmployee?.name || "بائع", calcType: "sale_percent", value: fallbackRate,
          scope: "all", priority: 999, accrualAt: "sale", active: true
        });
        const invoiceGross = totalOf(cleanDoc.cart, line => Number(line.q) * Number(line.p));
        const itemDiscounts = totalOf(cleanDoc.cart, line => {
          const gross = Number(line.q) * Number(line.p);
          const raw = Number(line.discount || 0);
          return line.discountType === "p" ? gross * raw / 100 : raw;
        });
        const invoiceDiscount = Math.max(0, Number(cleanDoc.disc || 0) - itemDiscounts);
        const netLines = cleanDoc.cart.map(line => {
          const gross = Number(line.q) * Number(line.p);
          const raw = Number(line.discount || 0);
          const lineDiscount = line.discountType === "p" ? gross * raw / 100 : raw;
          return Math.max(0, gross - lineDiscount);
        });
        const netLineTotal = totalOf(netLines, value => value);
        const taxIncludedAmount = Math.max(0, Number(cleanDoc.taxIncludedAmount || 0));
        const netBeforeTax = Math.max(0, invoiceGross - Number(cleanDoc.disc || 0) - taxIncludedAmount - Number(cleanDoc.settlementAmount || 0));
        const groups = new Map<string, { rule: Record<string, unknown>; base: number; amount: number; tierBase: number }>();
        const calculateTierAmount = (baseValue: number, tiersInput: unknown, defaultRate: number) => {
          const tiers = Array.isArray(tiersInput) ? (tiersInput as Array<{ upTo?: number | null; rate?: number }>).slice().sort((x,y) => Number(x.upTo ?? Number.MAX_SAFE_INTEGER) - Number(y.upTo ?? Number.MAX_SAFE_INTEGER)) : [];
          if (!tiers.length) return baseValue * defaultRate / 100;
          let remaining = baseValue, lower = 0, result = 0;
          tiers.forEach(tier => {
            const upper = tier.upTo == null ? Number.POSITIVE_INFINITY : Math.max(lower, Number(tier.upTo));
            const portion = Math.max(0, Math.min(remaining, upper - lower));
            result += portion * Number(tier.rate ?? defaultRate) / 100;
            remaining -= portion;
            lower = upper;
          });
          return result;
        };
        cleanDoc.cart.forEach((line, index) => {
          const item = state.items.find(entry => entry.id === line.itemId);
          const gross = Number(line.q) * Number(line.p);
          const raw = Number(line.discount || 0);
          const lineDiscount = line.discountType === "p" ? gross * raw / 100 : raw;
          const lineNet = Math.max(0, gross - lineDiscount);
          const discountShare = netLineTotal > 0 ? invoiceDiscount * lineNet / netLineTotal : 0;
          const taxShare = netLineTotal > 0 ? taxIncludedAmount * lineNet / netLineTotal : 0;
          const base = Math.max(0, lineNet - discountShare - taxShare);
          const applicable = matchedRules.filter(rule => String(rule.calcType || "") !== "fixed_invoice").filter(rule => {
            const scope = String(rule.scope || "all");
            return scope === "all" || (scope === "category" && String(rule.targetId || "") === String(item?.cat || "")) ||
              (scope === "item" && String(rule.targetId || "") === String(item?.id || ""));
          }).sort((a,b) => Number(a.priority || 10) - Number(b.priority || 10));
          const rule = applicable[0];
          if (!rule) return;
          const calcType = String(rule.calcType || "sale_percent");
          const value = Number(rule.value || 0);
          const profit = Math.max(0, base - Number(line.cost || item?.cost || 0) * Number(line.q || 0));
          const amount = calcType === "sale_percent" ? base * value / 100 :
            calcType === "profit_percent" ? profit * value / 100 :
            calcType === "fixed_item" ? Number(line.q || 0) * value : 0;
          const key = String(rule.id);
          const group = groups.get(key) || { rule, base: 0, amount: 0, tierBase: 0 };
          group.base += base;
          group.amount += amount;
          group.tierBase += calcType === "profit_percent" ? profit : base;
          groups.set(key, group);
        });
        matchedRules.filter(rule => String(rule.calcType) === "fixed_invoice" && !groups.has(String(rule.id))).forEach(rule => {
          const applicable = cleanDoc.cart.some(line => {
            const item = state.items.find(entry => entry.id === line.itemId);
            const scope = String(rule.scope || "all");
            return scope === "all" || (scope === "category" && String(rule.targetId || "") === String(item?.cat || "")) ||
              (scope === "item" && String(rule.targetId || "") === String(item?.id || ""));
          });
          if (applicable) groups.set(String(rule.id), { rule, base: netBeforeTax, amount: Number(rule.value || 0), tierBase: netBeforeTax });
        });
        groups.forEach(group => {
          const calcType = String(group.rule.calcType || "sale_percent");
          if ((calcType === "sale_percent" || calcType === "profit_percent") && Array.isArray(group.rule.tiers) && group.rule.tiers.length) {
            group.amount = roundCommission(calculateTierAmount(group.tierBase, group.rule.tiers, Number(group.rule.value || 0)));
          }
        });
        groups.forEach(({ rule, base, amount }, ruleId) => {
          const accrualAt = String(rule.accrualAt || "sale");
          const paidValue = Number(cleanDoc.paidAmount ?? (Number(cleanDoc.pay) >= 0 ? cleanDoc.total : 0));
          const paidRatio = Math.min(1, Math.max(0, paidValue / Math.max(1, Number(cleanDoc.total || 0))));
          let commissionAmount = roundCommission(amount);
          let accruedAmount = accrualAt === "sale" ? commissionAmount : roundCommission(commissionAmount * paidRatio);
          if (accruedAmount > 0) {
            const offsets = entries.filter(entry => entry.kind === "return" && entry.status === "معلقة" &&
              String(entry.beneficiaryId || "") === String(rule.beneficiaryId || "") &&
              String(entry.ruleId || "") === String(ruleId) && Number(entry.amount || 0) < 0);
            offsets.forEach(offset => {
              const applied = Math.min(accruedAmount, Math.abs(Number(offset.amount || 0)));
              accruedAmount = roundCommission(accruedAmount - applied);
              offset.amount = roundCommission(Number(offset.amount || 0) + applied);
              offset.accruedAmount = offset.amount;
              if (Math.abs(Number(offset.amount || 0)) < 0.01) offset.status = "مخصومة من مستحق لاحق";
            });
            if (accrualAt === "sale") commissionAmount = accruedAmount;
          }
          const ruleBeneficiaryType = String(rule.beneficiaryType || "seller");
          const ruleBeneficiaryId = String(rule.beneficiaryId || "");
          const ruleSeller = state.sellers.find(person => person.id === ruleBeneficiaryId);
          const ruleEmployee = state.hrms.employees.find(person => person.id === ruleBeneficiaryId);
          const resolvedBeneficiaryName = ruleBeneficiaryType === "seller"
            ? String(ruleSeller?.n || seller?.n || "بائع")
            : ruleBeneficiaryType === "employee"
              ? String(ruleEmployee?.name || ruleEmployee?.code || "موظف بائع")
              : String(rule.beneficiaryName || "مستفيد");
          const commissionEntryId = "commission:" + cleanDoc.id + ":" + ruleId;
          if (entries.some(entry => String(entry.id) === commissionEntryId)) return;
          entries.unshift({ id: commissionEntryId, invoiceId: cleanDoc.id, invoiceCode: String(cleanDoc.code || cleanDoc.id),
            date: cleanDoc.date, branchId, sellerId: String(cleanDoc.sellerId || ""), beneficiaryType: ruleBeneficiaryType,
            beneficiaryId: ruleBeneficiaryId, beneficiaryName: resolvedBeneficiaryName,
            ruleId, ruleName: String(rule.name || "عمولة"), ruleSnapshot: { ...rule }, baseAmount: roundCommission(base), invoiceNetAmount: roundCommission(netBeforeTax),
            originalAmount: commissionAmount, amount: commissionAmount, accruedAmount,
            status: accruedAmount > 0 ? "مستحقة" : "معلقة", kind: "sale", accrualAt });
        });
        commissionConfig.entries = entries;
        state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      }
      if (cleanDoc.name === "مرتجع مبيعات" && cleanDoc.refId) {
        const preferences = state.systemSettings.preferences || {};
        const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
        const entries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
        const originals = entries.filter(entry => String(entry.invoiceId) === String(cleanDoc.refId) && entry.kind !== "return");
        const sourceInvoice = state.docs.find(entry => entry.id === String(cleanDoc.refId));
        const sourceBase = Math.max(0, Number(sourceInvoice?.total || 0) - Number(sourceInvoice?.taxAmount || 0));
        const returnBase = Math.max(0, Number(cleanDoc.total || 0) - Number(cleanDoc.taxAmount || 0));
        if (sourceBase > 0 && returnBase > 0) originals.forEach(original => {
          const ratio = Math.min(1, returnBase / sourceBase);
          const originalCommission = Number(original.originalAmount ?? original.amount ?? 0);
          const adjustment = roundCommission(originalCommission * ratio);
          if (adjustment <= 0) return;
          const isAlreadyPaid = ["مدفوعة", "مضافة للراتب"].includes(String(original.status || ""));
          const paidPortion = isAlreadyPaid ? Math.min(Number(original.amount || 0), Number(original.accruedAmount ?? original.amount ?? 0)) : 0;
          const unpaidPortion = Math.max(0, Number(original.amount || 0) - paidPortion);
          const reduceUnpaid = Math.min(adjustment, unpaidPortion);
          const carryForward = roundCommission(adjustment - reduceUnpaid);
          if (reduceUnpaid > 0) {
            original.amount = Math.max(0, roundCommission(Number(original.amount || 0) - reduceUnpaid));
            if (!isAlreadyPaid) original.accruedAmount = Math.max(0, roundCommission(Number(original.accruedAmount || 0) - reduceUnpaid));
            if (Number(original.amount) <= 0.009) original.status = "ملغاة";
            else if (original.status === "معتمدة") original.status = "مستحقة";
          }
          if (carryForward > 0) {
            entries.unshift({ id: "commission-return:" + cleanDoc.id + ":" + String(original.id), invoiceId: cleanDoc.id, invoiceCode: String(cleanDoc.code || cleanDoc.id),
              date: cleanDoc.date, branchId, sellerId: String(original.sellerId || ""), beneficiaryType: String(original.beneficiaryType || "seller"),
              beneficiaryId: String(original.beneficiaryId || ""), beneficiaryName: String(original.beneficiaryName || ""), ruleId: String(original.ruleId || ""),
              ruleName: "تسوية مرتجع · " + String(original.ruleName || ""), ruleSnapshot: original.ruleSnapshot, baseAmount: -roundCommission(returnBase), invoiceNetAmount: -roundCommission(returnBase),
              originalAmount: -carryForward, amount: -carryForward, accruedAmount: -carryForward, status: "معلقة", kind: "return", sourceEntryId: String(original.id) });
          }
        });
        commissionConfig.entries = entries;
        state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      }
      state.docs.unshift(cleanDoc);
      if (doc.draftId) state.invoiceDrafts = state.invoiceDrafts.filter((entry) => entry.id !== String(doc.draftId));
      const transactionAt = new Date(docDate + "T00:00:00.000Z").toISOString();
      addTransaction(state, operation, doc.name, party.n + (account < 0 ? " (آجل)" : ""), account, amount, transactionAt);
      postInvoiceJournal(state, operation, cleanDoc, amount, isSale, isReturn, account, paymentParts, outstanding, docDate);
      const invoiceJournal = state.journalEntries.find((entry) => entry.id === "invoice-journal:" + cleanDoc.id);
      if (invoiceJournal) state.stockRequests.filter((request) => request.sourceDocumentId === cleanDoc.id).forEach((request) => {
        request.journalEntryId = invoiceJournal.id;
      });
      break;
    }
    case "invoice.delete": {
      const invoiceId = String(payload.invoiceId || "");
      const original = state.docs.find((entry) => entry.id === invoiceId);
      if (!original) throw new Error("الفاتورة المطلوب حذفها غير موجودة.");
      if (original.deletedAt) throw new Error("تم حذف الفاتورة بالفعل.");
      const cancelled = applyShopOperation(state, {
        id: operation.id + "-reverse",
        type: "invoice.cancel",
        createdAt: operation.createdAt || nowIso(),
        payload: { invoiceId, reason: "حذف الفاتورة من قائمة الفواتير الصادرة", cancelledBy: payload.deletedBy }
      });
      const deleted = cancelled.docs.find((entry) => entry.id === invoiceId);
      if (!deleted) throw new Error("تعذر استكمال حذف الفاتورة.");
      deleted.deletedAt = operation.createdAt || nowIso();
      deleted.deletedBy = String(payload.deletedBy || "");
      Object.assign(state, cancelled);
      break;
    }
    case "invoice.cancel": {
      const invoiceId = String(payload.invoiceId || "");
      const doc = state.docs.find((entry) => entry.id === invoiceId);
      if (!doc) throw new Error("الفاتورة المطلوب إلغاؤها غير موجودة.");
      if (doc.status === "cancelled" || String(doc.name || "").startsWith("ملغي: ")) throw new Error("تم إلغاء الفاتورة بالفعل.");
      const originalName = String(doc.originalName || doc.name);
      const isSale = originalName === "المبيعات" || originalName === "مرتجع مبيعات";
      const isReturn = originalName === "مرتجع مبيعات" || originalName === "مرتجع مشتريات";
      if (!["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"].includes(originalName)) throw new Error("نوع الفاتورة غير صالح للإلغاء.");
      if (state.docs.some((entry) => entry.refId === invoiceId && entry.status !== "cancelled")) throw new Error("لا يمكن إلغاء الفاتورة لوجود مرتجع نشط مرتبط بها. ألغِ المرتجع أولًا.");
      if (state.vouchers.some((voucher) => (voucher.allocations || []).some((allocation) => allocation.invoiceId === invoiceId))) throw new Error("لا يمكن إلغاء الفاتورة لوجود سند قبض أو صرف موزع عليها.");
      if (state.purchaseOrders.some((order) => order.convertedInvoiceId === invoiceId)) throw new Error("لا يمكن إلغاء فاتورة مرتبطة بأمر شراء مستلم.");
      if (state.deliveryOrders.some((order) => order.invoiceId === invoiceId)) throw new Error("لا يمكن إلغاء فاتورة مرتبطة بطلب شحن مُسلّم.");
      const cancellationDate = String(opDate).slice(0, 10);
      const branchId = String(doc.branchId || state.branches.find((entry) => entry.primary)?.id || "");
      if (!String(payload.reason || "").trim()) throw new Error("سبب إلغاء الفاتورة مطلوب.");
      if (!validDateOnly(cancellationDate)) throw new Error("تاريخ الإلغاء غير صحيح.");
      if (isAccountingDateClosed(state, cancellationDate)) throw new Error("لا يمكن إلغاء الفاتورة داخل فترة محاسبية مقفولة.");
      const amount = Number(doc.total || 0);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("قيمة الفاتورة غير صالحة للإلغاء.");
      const party = findParty(state, doc.partyId, isSale ? 1 : 0, true);
      const account = doc.pay === null || doc.pay === undefined ? -1 : Number(doc.pay);
      const paymentParts = Array.isArray(doc.paymentParts) ? doc.paymentParts : null;
      const cashReversals = new Map<number, number>();
      if (isSale && !isReturn && paymentParts) {
        for (const part of paymentParts) {
          const index = Number(part.account), value = Number(part.amount);
          if (!Number.isInteger(index) || index < 0 || index > 2 || !Number.isFinite(value) || value < 0) throw new Error("بيانات دفعات الفاتورة الأصلية غير صالحة للإلغاء.");
          if (value > 0) cashReversals.set(index, (cashReversals.get(index) || 0) - value);
        }
        const paid = totalOf(paymentParts, (part) => Number(part.amount));
        const due = Math.max(0, Math.round((amount - paid) * 100) / 100);
        if (due > 0) {
          changePartyBalance(state, party, String(doc.branchId || branchId), -due);
          addPartyMovement(state, operation, party, -due, "إلغاء فاتورة " + (doc.code || doc.id), cancellationDate, String(doc.branchId || branchId));
        }
      } else if (account >= 0) {
        const originalCashDelta = (isSale ? 1 : -1) * (isReturn ? -amount : amount);
        cashReversals.set(account, -originalCashDelta);
      } else {
        const originalPartyDelta = isReturn ? -amount : amount;
        changePartyBalance(state, party, String(doc.branchId || branchId), -originalPartyDelta);
        addPartyMovement(state, operation, party, -originalPartyDelta, "إلغاء فاتورة " + (doc.code || doc.id), cancellationDate, String(doc.branchId || branchId));
      }
      for (const [index, delta] of cashReversals) {
        if (state.balances[index] + delta < -0.01) throw new Error("لا يمكن عكس الفاتورة لأن رصيد " + ["الخزنة", "البنك", "المحفظة"][index] + " لا يكفي بعد حركات لاحقة.");
        state.balances[index] = Math.round((state.balances[index] + delta) * 100) / 100;
        addLedger(state, operation, index, delta, "إلغاء فاتورة " + (doc.code || doc.id), cancellationDate, branchId);
      }
      const stockDirection = originalName === "المبيعات" || originalName === "مرتجع مشتريات" ? -1 : 1;
      const inventorySettings = state.systemSettings.preferences?.inventory;
      const allowNegativeStock = Boolean(inventorySettings && typeof inventorySettings === "object" && !Array.isArray(inventorySettings) &&
        (inventorySettings as Record<string, unknown>).allowNegativeStock);
      const invoiceStockRequests = state.stockRequests.filter(request => request.sourceDocumentId === invoiceId);
      const approvedInvoiceStock = new Map<string,number>();
      invoiceStockRequests.forEach(request => {
        request.lines.forEach(line => {
          const key = request.branchId + "::" + request.type + "::" + line.itemId + "::" + String(line.variantId || "");
          approvedInvoiceStock.set(key,(approvedInvoiceStock.get(key)||0)+Number(line.approvedQuantity || 0));
        });
        if (["في انتظار الإذن","تمت الموافقة جزئياً"].includes(request.status)) {
          request.status = "مرفوضة";
          request.decisionNote = "إلغاء الفاتورة الأصلية";
          request.decidedAt = opDate;
        } else if (request.status === "تمت") {
          request.status = "ملغاة";
          request.cancelledAt = opDate;
          request.cancelledBy = String(payload.cancelledBy || "");
          request.decisionNote = "تم عكس الحركة المخزنية بإلغاء الفاتورة المصدر.";
        }
      });
      for (const line of doc.cart) {
        const item = findItem(state, line.itemId, true);
        if (item.kind === "service") continue;
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId) : undefined;
        if (line.variantId && !variant) throw new Error("تعذر عكس المخزون: متغير الصنف غير موجود.");
        const lineBranchId = String(line.branchId || branchId);
        if (!state.branches.some((entry) => entry.id === lineBranchId && !entry.off)) {
          throw new Error("لا يمكن عكس المخزون لأن فرع أحد البنود غير متاح.");
        }
        const stockRequestKey = lineBranchId + "::" + (stockDirection > 0 ? "استلام" : "صرف") + "::" + line.itemId + "::" + String(line.variantId || "");
        const originalLineQuantity = Number(line.q) * Number(line.unitFactor || 1);
        const approvedRemaining = Number(approvedInvoiceStock.get(stockRequestKey) || 0);
        const postedQuantity = invoiceStockRequests.length ? Math.min(originalLineQuantity,approvedRemaining) : originalLineQuantity;
        if (invoiceStockRequests.length) approvedInvoiceStock.set(stockRequestKey,Math.max(0,approvedRemaining-postedQuantity));
        const reverseQuantity = -stockDirection * postedQuantity;
        if (Math.abs(reverseQuantity) < 0.0001) continue;
        const availableStock = variant ? Number(variant.stock[lineBranchId] || 0) : Number(item.stock[lineBranchId] || 0);
        if (reverseQuantity < 0 && availableStock < Math.abs(reverseQuantity) && !allowNegativeStock) {
          throw new Error("لا يمكن إلغاء الفاتورة لأن المخزون الحالي لا يكفي لعكس الكمية. أعد الإذن/الجرد أو راجع الحركات اللاحقة أولًا.");
        }
        if (variant) {
          variant.stock[lineBranchId] = Number(variant.stock[lineBranchId] || 0) + reverseQuantity;
          item.stock[lineBranchId] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[lineBranchId] || 0), 0);
        } else {
          item.stock[lineBranchId] = Number(item.stock[lineBranchId] || 0) + reverseQuantity;
        }
        const detail = party.n + (variant ? " · " + variant.color + " · " + variant.size : "");
        addStockMovement(state, operation, item, lineBranchId, reverseQuantity, "إلغاء: " + originalName, detail, cancellationDate, invoiceId);
      }
      if (isSale) state.week[6] -= isReturn ? -amount : amount;
      else state.buy -= isReturn ? -amount : amount;

      const originalJournal = state.journalEntries.find((entry) => entry.id === "invoice-journal:" + invoiceId || entry.sourceDocumentId === invoiceId);
      if (!originalJournal) {
        const paid = paymentParts ? totalOf(paymentParts, (part) => Number(part.amount)) : 0;
        const due = isSale && !isReturn ? (paymentParts ? Math.max(0, amount - paid) : account < 0 ? amount : 0) : 0;
        postInvoiceJournal(state, { ...operation, id: invoiceId, createdAt: doc.createdAt } as ShopOperation, doc, amount, isSale, isReturn, account, paymentParts, due, cancellationDate);
      }
      const sourceJournal = state.journalEntries.find((entry) => entry.id === "invoice-journal:" + invoiceId || entry.sourceDocumentId === invoiceId);
      if (sourceJournal && !state.journalEntries.some((entry) => entry.reversalOf === sourceJournal.id)) {
        const reversedLines = sourceJournal.lines.map((line) => ({ ...line, note: "عكس · " + line.note, debit: line.credit, credit: line.debit }));
        const reverseTotal = totalOf(reversedLines, (line) => line.debit);
        state.journalEntries.unshift({
          id: "invoice-reversal:" + invoiceId,
          no: "REV-INV-" + String(doc.code || invoiceId).replace(/[^A-Za-z0-9_-]/g, "").slice(-24),
          date: cancellationDate,
          description: "عكس قيد الفاتورة " + (doc.code || invoiceId),
          source: "إلغاء فاتورة",
          lines: reversedLines,
          total: reverseTotal,
          status: "تمت",
          createdAt: opDate,
          sourceDocumentId: invoiceId,
          sourceDocumentType: "invoice",
          autoGenerated: true,
          reversalOf: sourceJournal.id
        });
      }
      const quote = doc.quoteId ? state.quotes.find((entry) => entry.id === doc.quoteId) : undefined;
      if (quote && quote.invoiceRef === doc.code) {
        quote.status = "مفتوح";
        quote.invoiceRef = undefined;
        quote.updatedAt = opDate;
      }
      addTransaction(state, operation, "إلغاء فاتورة", "إلغاء " + originalName + " · " + (doc.code || invoiceId), account, -amount, opDate);
      doc.originalName = originalName;
      doc.name = "ملغي: " + originalName;
      doc.status = "cancelled";
      doc.cancelledAt = opDate;
      doc.cancelledBy = String(payload.cancelledBy || "");
      doc.cancellationReason = String(payload.reason || "").trim().slice(0, 500);
      break;
    }
    case "invoice.replace": {
      const invoiceId = String(payload.invoiceId || "");
      const original = state.docs.find((entry) => entry.id === invoiceId);
      const replacementInput = payload.replacement as InvoiceDoc;
      const correctionReason = String(payload.reason || "").trim().slice(0, 500);
      if (!original || original.status === "cancelled" || String(original.name || "").startsWith("ملغي: ")) {
        throw new Error("الفاتورة المطلوب تعديلها غير موجودة أو ملغاة.");
      }
      if (!replacementInput || !Array.isArray(replacementInput.cart) || !replacementInput.cart.length) {
        throw new Error("بيانات الفاتورة البديلة غير مكتملة.");
      }
      const originalName = String(original.originalName || original.name);
      if (String(replacementInput.name || "") !== originalName) throw new Error("لا يمكن تغيير نوع الفاتورة أثناء التصحيح.");
      if (String(replacementInput.branchId || "") !== String(original.branchId || "")) throw new Error("يجب أن تظل الفاتورة المصححة في نفس الفرع.");
      if (String(replacementInput.id || "") === invoiceId || state.docs.some((entry) => entry.id === String(replacementInput.id || ""))) {
        throw new Error("يجب إنشاء معرف جديد للفاتورة المصححة.");
      }
      const linkedVoucherRows = state.vouchers.flatMap((voucher) =>
        !voucher.cancelledAt && !voucher.off
          ? (voucher.allocations || [])
            .filter((allocation) => allocation.invoiceId === invoiceId)
            .map((allocation) => ({ voucherId: voucher.id, amount: Number(allocation.amount || 0) }))
          : []
      );
      const directPaid = Array.isArray(replacementInput.paymentParts)
        ? totalOf(replacementInput.paymentParts, (part) => Number(part.amount))
        : Number(replacementInput.pay) >= 0 ? Number(replacementInput.total || 0) : 0;
      if (!Number.isFinite(directPaid) || directPaid < 0 || directPaid > Number(replacementInput.total || 0) + 0.01) {
        throw new Error("قيمة المدفوع في الفاتورة المصححة غير صحيحة.");
      }
      // Detach allocations only inside this atomic correction. The voucher cash and
      // journal remain untouched; allocations are reattached to the replacement below.
      state.vouchers.forEach((voucher) => {
        voucher.allocations = (voucher.allocations || []).filter((allocation) => allocation.invoiceId !== invoiceId);
      });
      const cancelled = applyShopOperation(state, {
        id: operation.id + "-cancel-original",
        type: "invoice.cancel",
        createdAt: operation.createdAt || nowIso(),
        payload: { invoiceId, reason: "تصحيح الفاتورة" + (correctionReason ? ": " + correctionReason : ""), cancelledBy: payload.cancelledBy }
      });
      const replacement: InvoiceDoc = {
        ...replacementInput,
        supersedesInvoiceId: invoiceId,
        correctionReason: correctionReason || undefined,
        originalName: undefined,
        status: "active"
      };
      const corrected = applyShopOperation(cancelled, {
        id: operation.id + "-create-replacement",
        type: "invoice.create",
        createdAt: operation.createdAt || nowIso(),
        payload: { invoice: replacement }
      });
      const newInvoice = corrected.docs.find((entry) => entry.id === String(replacement.id));
      const oldInvoice = corrected.docs.find((entry) => entry.id === invoiceId);
      if (!oldInvoice || !newInvoice) throw new Error("تعذر ربط الفاتورة المصححة بالفاتورة الأصلية.");
      let voucherCapacity = Math.max(0, Number(newInvoice.total || 0) - directPaid);
      let transferredVoucherPaid = 0;
      linkedVoucherRows.forEach((row) => {
        const voucher = corrected.vouchers.find((entry) => entry.id === row.voucherId);
        if (!voucher || voucherCapacity <= 0 || row.amount <= 0) return;
        const moved = Math.min(row.amount, voucherCapacity);
        if (moved > 0) {
          voucher.allocations = [...(voucher.allocations || []), { invoiceId: newInvoice.id, amount: Math.round(moved * 100) / 100 }];
          voucherCapacity = Math.round((voucherCapacity - moved) * 100) / 100;
          transferredVoucherPaid = Math.round((transferredVoucherPaid + moved) * 100) / 100;
        }
      });
      newInvoice.paidAmount = Math.min(Number(newInvoice.total || 0), Math.round((directPaid + transferredVoucherPaid) * 100) / 100);
      oldInvoice.replacedByInvoiceId = String(replacement.id);
      Object.assign(state, corrected);
      break;
    }
    case "voucher.create": {
      const voucher = payload.voucher as Voucher;
      if (!voucher || !Array.isArray(voucher.parts)) throw new Error("بيانات السند غير مكتملة.");
      const party = findParty(state, voucher.partyId);
      const customerReceipt = voucher.type === "قبض من عميل";
      const supplierReceipt = voucher.type === "قبض من مورد";
      const cashIn = customerReceipt || supplierReceipt;
      const cashOut = voucher.type === "صرف لمورد" || voucher.type === "رد لعميل";
      if (!cashIn && !cashOut) throw new Error("نوع السند غير صحيح.");
      if (customerReceipt && party.c !== 1) throw new Error("سند القبض يجب أن يكون من عميل.");
      if ((voucher.type === "صرف لمورد" || supplierReceipt) && party.c !== 0) throw new Error("سند المورد يجب أن يكون لمورد.");
      if (voucher.type === "رد لعميل" && party.c !== 1) throw new Error("رد المبلغ يجب أن يكون لعميل.");
      if (voucher.parts.length !== 3) throw new Error("يجب تحديد مبالغ الخزينة والبنك والمحفظة.");
      const parts = (voucher.parts as unknown[]).map((value) => value === "" || value === null || value === undefined ? 0 : Number(value));
      if (parts.some((part) => !Number.isFinite(part) || part < 0)) throw new Error("مبالغ السند يجب أن تكون أرقامًا غير سالبة.");
      const amount = totalOf(parts, (x) => x);
      requirePositive(amount, "مبلغ السند");
      const explicitPaymentLines = Array.isArray(voucher.paymentLines) ? voucher.paymentLines as PaymentPart[] : [];
      const legacyTreasuryId = String(voucher.treasuryId || "").trim();
      const paymentLines: PaymentPart[] = explicitPaymentLines.length
        ? explicitPaymentLines
        : legacyTreasuryId
          ? parts.flatMap((value, account) => Number(value) > 0 ? [{
              account: account as AccountIndex,
              amount: Number(value),
              ...(voucher.paymentMethodId ? { paymentMethodId: String(voucher.paymentMethodId) } : {}),
              ...(voucher.methodName ? { methodName: String(voucher.methodName) } : {}),
              treasuryId: legacyTreasuryId,
              ...(voucher.treasuryName ? { treasuryName: String(voucher.treasuryName) } : {})
            }] : [])
          : [];
      if (paymentLines.length) {
        const grouped = [0, 0, 0];
        paymentLines.forEach((part) => {
          const account = Number(part.account);
          const value = Number(part.amount);
          if (!Number.isInteger(account) || account < 0 || account > 2 || !Number.isFinite(value) || value <= 0) {
            throw new Error("تفاصيل وسائل الدفع يجب أن تحتوي حسابًا ومبلغًا صحيحين أكبر من صفر.");
          }
          grouped[account] = Math.round((grouped[account] + value) * 100) / 100;
        });
        if (grouped.some((value, index) => Math.abs(value - Number(parts[index] || 0)) > 0.01)) {
          throw new Error("إجمالي وسائل الدفع لا يطابق توزيع الخزينة والبنك والمحفظة.");
        }
      }
      const voucherId = String(voucher.id || operation.id);
      if (state.vouchers.some((entry) => entry.id === voucherId)) throw new Error("رقم السند مستخدم بالفعل.");
      const voucherCode = String(voucher.code || "").trim();
      if (voucherCode && state.vouchers.some((entry) => entry.id !== voucherId && String(entry.code || "") === voucherCode)) {
        throw new Error("رقم السند مستخدم بالفعل.");
      }
      const linkedShiftId = String(voucher.shiftId || "");
      const linkedShift = linkedShiftId ? state.cashierShifts.find((entry) => entry.id === linkedShiftId && entry.status === "مفتوحة") : undefined;
      if (linkedShiftId && (!linkedShift || (voucher.branchId && voucher.branchId !== linkedShift.branchId))) {
        throw new Error("جلسة نقاط البيع المرتبطة بالسند غير مفتوحة أو لا تتبع الفرع المحدد.");
      }
      if (linkedShift?.posTreasuryId && paymentLines.some((part) => Number(part.account) === 0 && part.treasuryId && part.treasuryId !== linkedShift.posTreasuryId)) {
        throw new Error("التحصيل النقدي يجب أن يُسجل على صندوق جلسة نقاط البيع الحالية.");
      }
      const voucherDate = String(voucher.date || today());
      const parsedVoucherDate = Date.parse(voucherDate + "T00:00:00Z");
      if (voucherDate.length !== 10 || voucherDate[4] !== "-" || voucherDate[7] !== "-" ||
        !Number.isFinite(parsedVoucherDate) || new Date(parsedVoucherDate).toISOString().slice(0, 10) !== voucherDate) {
        throw new Error("تاريخ السند غير صحيح.");
      }
      if (isAccountingDateClosed(state, voucherDate)) throw new Error("لا يمكن تسجيل السند داخل فترة محاسبية مغلقة.");
      const rawAllocations = Array.isArray(voucher.allocations) ? voucher.allocations : [];
      const supplierPayment = voucher.type === "صرف لمورد";
      if (rawAllocations.length && !customerReceipt && !supplierPayment) throw new Error("توزيع الفواتير متاح لسندات القبض من العملاء أو الصرف للموردين فقط.");
      const allocationMap = new Map<string, number>();
      rawAllocations.forEach((row) => {
        const invoiceId = String(row.invoiceId || "");
        const rowAmount = Number(row.amount);
        if (!invoiceId || !Number.isFinite(rowAmount) || rowAmount <= 0) throw new Error("توزيع مبالغ الفواتير غير صحيح.");
        allocationMap.set(invoiceId, Math.round(((allocationMap.get(invoiceId) || 0) + rowAmount) * 100) / 100);
      });
      const allocations = Array.from(allocationMap, ([invoiceId, rowAmount]) => ({ invoiceId, amount: rowAmount }));
      const allocationTotal = totalOf(allocations, (row) => row.amount);
      if (allocationTotal > amount) throw new Error("توزيع مبالغ الفواتير لا يمكن أن يتجاوز مبلغ السند.");
      const allocationBranchId = allocations.length
        ? state.docs.find((entry) => entry.id === allocations[0].invoiceId)?.branchId
        : String(voucher.branchId || party.branchId || state.branches.find((entry) => entry.primary && !entry.off)?.id || "");
      if (allocationBranchId && !isPartyAvailableInBranch(state, party, allocationBranchId)) throw new Error("العميل أو المورد غير مرتبط بقائمة الشركاء المتاحة لهذا الفرع.");
      paymentLines.forEach((part) => {
        if (!part.treasuryId) return;
        paymentLineTreasuryCode(state, part, cashIn, allocationBranchId);
        const methods = Array.isArray(state.systemSettings.preferences?.paymentMethods)
          ? state.systemSettings.preferences.paymentMethods as ConfiguredPaymentMethod[]
          : [];
        const configuredMethod = methods.find((method) => method.id === String(part.paymentMethodId || ""));
        if (part.paymentMethodId && methods.length && !configuredMethod) throw new Error("طريقة الدفع المحددة لم تعد موجودة في الإعدادات.");
        const methodTreasuryType = configuredMethod?.accountType === "الحسابات البنكية" ? "bank" : configuredMethod?.accountType === "محافظ إلكترونية" ? "wallet" : configuredMethod?.accountType === "الخزائن النقدية" ? "cash" : undefined;
        const selectedMethodTreasury = state.treasuries.find((entry) => entry.id === String(part.treasuryId || "") && entry.active);
        if (methodTreasuryType && selectedMethodTreasury && selectedMethodTreasury.type !== methodTreasuryType) throw new Error("نوع الحساب لا يطابق نوع طريقة الدفع المحددة.");
        if (configuredMethod?.treasuryId && configuredMethod.treasuryId !== part.treasuryId) throw new Error("الحساب المحدد لا يطابق الحساب الثابت لطريقة الدفع.");
      });
      allocations.forEach((row) => {
        const expectedInvoiceName = cashIn ? "المبيعات" : "المشتريات";
        const doc = state.docs.find((entry) => entry.id === row.invoiceId && entry.partyId === party.id &&
          entry.name === expectedInvoiceName && entry.pay === -1 && entry.status !== "cancelled");
        if (!doc) throw new Error("إحدى الفواتير المحددة غير متاحة للتسديد.");
        const due = Math.max(0, Math.round((doc.total - (doc.paidAmount || 0)) * 100) / 100);
        if (row.amount > due) throw new Error("مبلغ التسديد أكبر من المتبقي في الفاتورة " + (doc.code || doc.id));
      });
      allocations.forEach((row) => {
        const doc = state.docs.find((entry) => entry.id === row.invoiceId)!;
        doc.paidAmount = Math.round(((doc.paidAmount || 0) + row.amount) * 100) / 100;
      });
      if (allocations.length) {
        const preferences = state.systemSettings.preferences || {};
        const commissionConfig = preferences.commissions && typeof preferences.commissions === "object" ? preferences.commissions as Record<string, unknown> : {};
        const commissionEntries = Array.isArray(commissionConfig.entries) ? commissionConfig.entries as Array<Record<string, unknown>> : [];
        allocations.forEach(row => {
          const invoice = state.docs.find(doc => doc.id === row.invoiceId);
          if (!invoice) return;
          commissionEntries.filter(entry => String(entry.invoiceId) === invoice.id && String(entry.accrualAt || (entry.ruleSnapshot && (entry.ruleSnapshot as Record<string, unknown>).accrualAt) || "") === "collection" && entry.kind !== "return" && !["مدفوعة","مضافة للراتب","ملغاة"].includes(String(entry.status || ""))).forEach(entry => {
            const ratio = Math.min(1, Math.max(0, Number(invoice.paidAmount || 0) / Math.max(1, Number(invoice.total || 0))));
            let accrued = roundCommission(Number(entry.amount || 0) * ratio);
            const offsets = commissionEntries.filter(offset => offset.kind === "return" && offset.status === "معلقة" &&
              String(offset.beneficiaryId || "") === String(entry.beneficiaryId || "") &&
              String(offset.ruleId || "") === String(entry.ruleId || "") && Number(offset.amount || 0) < 0);
            offsets.forEach(offset => {
              const applied = Math.min(accrued, Math.abs(Number(offset.amount || 0)));
              accrued = roundCommission(accrued - applied);
              offset.amount = roundCommission(Number(offset.amount || 0) + applied);
              offset.accruedAmount = offset.amount;
              if (Math.abs(Number(offset.amount || 0)) < 0.01) offset.status = "مخصومة من مستحق لاحق";
            });
            entry.accruedAmount = accrued;
            entry.status = accrued > 0 ? "مستحقة" : "معلقة";
          });
;
        });
        commissionConfig.entries = commissionEntries;
        state.systemSettings.preferences = { ...preferences, commissions: commissionConfig };
      }
      parts.forEach((part, index) => {
        if (part < 0) throw new Error("قيمة الحساب لا يمكن أن تكون سالبة.");
        const sign = cashIn ? 1 : -1;
        if (sign < 0 && part > state.balances[index]) throw new Error("الرصيد لا يكفي في " + ["الخزينة", "البنك", "المحفظة"][index]);
        state.balances[index] += sign * part;
        addLedger(state, operation, index, sign * part, voucher.type + " · " + party.n);
      });
      const partyChange = voucher.type === "رد لعميل" || supplierReceipt ? amount : -amount;
      const voucherBranchId = String(voucher.branchId || allocationBranchId || party.branchId || primaryBranchId(state));
      changePartyBalance(state, party, voucherBranchId, partyChange);
      addPartyMovement(state, operation, party, partyChange, voucher.type, String(voucher.date || today()), voucherBranchId);
      const savedVoucher: Voucher = {
        ...voucher, id: voucherId, ...(voucherCode ? { code: voucherCode } : {}),
        branchId: String(voucher.branchId || allocationBranchId || ""),
        parts, ...(paymentLines.length ? { paymentLines } : {}), allocations, date: voucherDate,
        ...(voucher.createdAt ? {} : { createdAt: operation.createdAt || nowIso() })
      };
      state.vouchers.unshift(savedVoucher);
      postVoucherJournal(state, operation, savedVoucher, party.n);
      const usedAccounts = parts.map((part, index) => part > 0 ? index : -1).filter((index) => index >= 0);
      addTransaction(state, operation, voucher.type, party.n, usedAccounts.length === 1 ? usedAccounts[0] : -1, amount);
      break;
    }
    case "voucher.cancel": {
      const voucher = state.vouchers.find((entry) => entry.id === String(payload.voucherId || ""));
      if (!voucher || voucher.off || voucher.cancelledAt) throw new Error("السند غير موجود أو تم إلغاؤه بالفعل.");
      const party = findParty(state, voucher.partyId);
      const customerReceipt = voucher.type === "قبض من عميل";
      const supplierReceipt = voucher.type === "قبض من مورد";
      const cashIn = customerReceipt || supplierReceipt;
      const cashOut = voucher.type === "صرف لمورد" || voucher.type === "رد لعميل";
      if (!cashIn && !cashOut) throw new Error("نوع السند لا يدعم الإلغاء.");
      const parts = Array.isArray(voucher.parts) ? voucher.parts.map(Number) : [];
      if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) throw new Error("تفاصيل حسابات السند غير صالحة؛ لم يتم تنفيذ الإلغاء.");
      const amount = totalOf(parts, (part) => part);
      requirePositive(amount, "مبلغ السند");
      const reverseSign = cashIn ? -1 : 1;
      parts.forEach((part, index) => {
        if (reverseSign < 0 && Number(state.balances[index] || 0) - part < -0.009) {
          throw new Error("لا يمكن إلغاء السند لأن رصيد " + ["الخزينة", "البنك", "المحفظة"][index] + " الحالي لا يكفي لعكس المبلغ.");
        }
      });
      const allocations = Array.isArray(voucher.allocations) ? voucher.allocations : [];
      const allocationDocuments = allocations.map((row) => {
        const invoice = state.docs.find((entry) => entry.id === String(row.invoiceId || ""));
        const rowAmount = Number(row.amount);
        const expectedInvoiceName = cashIn ? "المبيعات" : "المشتريات";
        if (!invoice || invoice.partyId !== party.id || invoice.name !== expectedInvoiceName ||
            !Number.isFinite(rowAmount) || rowAmount <= 0 ||
            Number(invoice.paidAmount || 0) + 0.009 < rowAmount) {
          throw new Error("تعذر عكس توزيع إحدى الفواتير المرتبطة؛ لم يتم تعديل الأرصدة.");
        }
        return { invoice, amount: rowAmount };
      });
      parts.forEach((part, index) => {
        const reversal = reverseSign * part;
        state.balances[index] = Math.round((Number(state.balances[index] || 0) + reversal) * 100) / 100;
        addLedger(state, operation, index, reversal, "إلغاء " + voucher.type + " · " + party.n, String(voucher.date || today()), voucher.branchId || party.branchId);
      });
      allocationDocuments.forEach(({ invoice, amount: allocated }) => {
        invoice.paidAmount = Math.max(0, Math.round((Number(invoice.paidAmount || 0) - allocated) * 100) / 100);
      });
      const originalPartyChange = voucher.type === "رد لعميل" || supplierReceipt ? amount : -amount;
      const voucherBranchId = String(voucher.branchId || party.branchId || primaryBranchId(state));
      changePartyBalance(state, party, voucherBranchId, -originalPartyChange);
      addPartyMovement(state, operation, party, -originalPartyChange, "إلغاء " + voucher.type, String(voucher.date || today()), voucherBranchId);
      reverseVoucherJournal(state, operation, voucher);
      voucher.off = true;
      voucher.cancelledAt = opDate;
      voucher.cancelledBy = String(payload.cancelledBy || "");
      const usedAccounts = parts.map((part, index) => part > 0 ? index : -1).filter((index) => index >= 0);
      addTransaction(state, operation, "إلغاء " + voucher.type, party.n, usedAccounts.length === 1 ? usedAccounts[0] : -1, amount);
      break;
    }
    case "category.save": {
      const name = String(payload.name || "").trim();
      const previous = String(payload.previous || "").trim();
      const parentName = String(payload.parentName || "").trim();
      if (!name) throw new Error("اسم القسم مطلوب.");
      if (parentName && (parentName === name || !state.categories.includes(parentName))) throw new Error("القسم الأب المحدد غير صالح.");
      if (previous && parentName) {
        let ancestor = parentName;
        const seen = new Set<string>();
        while (ancestor && !seen.has(ancestor)) {
          if (ancestor === previous) throw new Error("لا يمكن نقل القسم أسفل أحد أقسامه التابعة.");
          seen.add(ancestor);
          ancestor = state.categoryParents?.[ancestor] || "";
        }
      }
      if (state.categories.some((entry) => entry.toLowerCase() === name.toLowerCase() && entry !== previous)) throw new Error("القسم موجود بالفعل.");
      if (previous) {
        if (!state.categories.includes(previous)) throw new Error("القسم المطلوب تعديله غير موجود.");
        state.items.forEach((item) => { if (item.cat === previous) item.cat = name; });
        state.categories = state.categories.map((entry) => entry === previous ? name : entry);
        const oldParent = state.categoryParents?.[previous] || "";
        state.categoryParents = { ...(state.categoryParents || {}) };
        Object.entries(state.categoryParents).forEach(([child, parent]) => { if (parent === previous) state.categoryParents![child] = name; });
        delete state.categoryParents[previous];
        if (parentName) state.categoryParents[name] = parentName;
        else if (oldParent) delete state.categoryParents[name];
      } else {
        state.categories.push(name);
        state.categoryParents = { ...(state.categoryParents || {}) };
        if (parentName) state.categoryParents[name] = parentName;
      }
      break;
    }
    case "category.delete": {
      const name = String(payload.name || "");
      if (!state.categories.includes(name)) throw new Error("القسم غير موجود.");
      const removed = new Set<string>([name]);
      const queue = [name];
      while (queue.length) {
        const parent = queue.shift()!;
        state.categories.forEach((entry) => {
          if (state.categoryParents?.[entry] === parent && !removed.has(entry)) {
            removed.add(entry);
            queue.push(entry);
          }
        });
      }
      state.categories = state.categories.filter((entry) => !removed.has(entry));
      state.items.forEach((item) => { if (removed.has(item.cat)) item.cat = ""; });
      state.categoryParents = Object.fromEntries(Object.entries(state.categoryParents || {}).filter(([child, parent]) => !removed.has(child) && !removed.has(parent)));
      break;
    }
    case "stock.manual.create": {
      const branchId = String(payload.branchId || "");
      const type = payload.type === "استلام" ? "استلام" : "صرف";
      const date = String(payload.date || opDate.slice(0, 10));
      const note = String(payload.note || "").trim();
      const counterpartCode = String(payload.counterpartAccountCode || "");
      const lines = payload.lines as Array<{ itemId: string; variantId?: string; unitId?: string; quantity: number; unitCost?: number }>;
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر مستودعًا نشطًا.");
      if (!validDateOnly(date)) throw new Error("تاريخ السند غير صحيح.");
      if (!Array.isArray(lines) || !lines.length) throw new Error("أضف صنفًا واحدًا على الأقل.");
      const counterpart = state.financeAccounts.find((account) => account.code === counterpartCode && account.active);
      const inventoryAccount = state.financeAccounts.find((account) => account.code === "1201" && account.active);
      if (!counterpart || !inventoryAccount || counterpart.code === inventoryAccount.code) throw new Error("اختر حسابًا مقابلًا تفصيليًا نشطًا، وتأكد من تفعيل حساب المخزون 1201.");
      const seen = new Set<string>();
      const prepared = lines.map((line) => {
        const item = findItem(state, String(line.itemId));
        if (item.kind === "service") throw new Error("الخدمات لا تدخل في حركات المخزون.");
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
        if (item.variants?.length && !variant) throw new Error("حدد متغير الصنف " + item.n + ".");
        if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف.");
        const unit = resolveItemUnit(item, line.unitId);
        const quantity = Number(line.quantity);
        requirePositive(quantity, "الكمية");
        const key = item.id + "::" + String(line.variantId || "") + "::" + String(unit.id || "base");
        if (seen.has(key)) throw new Error("لا تكرر الصنف والوحدة نفسها في السند.");
        seen.add(key);
        const baseQuantity = Math.round(quantity * unit.factor * 1000) / 1000;
        const unitCost = type === "استلام" ? Number(line.unitCost) : Number(variant?.cost ?? item.cost) * unit.factor;
        if (type === "استلام" && (!Number.isFinite(unitCost) || unitCost < 0)) throw new Error("أدخل تكلفة صحيحة لكل صنف في سند الإضافة.");
        const stock = variant ? variant.stock : item.stock;
        const reserved = type === "صرف" ? getReservedStock(state, branchId, item.id, variant?.id) : 0;
        if (type === "صرف" && Number(stock[branchId] || 0) - reserved < baseQuantity) throw new Error("الرصيد لا يكفي للصنف بعد خصم الكميات المحجوزة لإذن صرف آخر: " + item.n);
        return { item, variant, unit, quantity, baseQuantity, unitCost, value: Math.round(baseQuantity * (unitCost / unit.factor) * 100) / 100 };
      });
      const total = Math.round(prepared.reduce((sum, line) => sum + line.value, 0) * 100) / 100;
      if (total <= 0) throw new Error("قيمة السند يجب أن تكون أكبر من صفر.");
      const id = String(payload.id || operation.id);
      const description = (type === "استلام" ? "سند إضافة مخزون " : "سند صرف مخزون ") + id;
      const warehouse = state.branches.find(branch => branch.id === branchId);
      const requiresApproval = Boolean(warehouse && (type === "استلام" ? warehouse.receiveApproval : warehouse.issueApproval));
      if (requiresApproval) {
        state.stockRequests.unshift({
          id, code: String(payload.code || id), branchId, type, source: description, note, date,
          requestedBy: String(payload.createdBy || ""), storekeeperIds: warehouse?.storekeeperIds || [],
          counterpartAccountCode: counterpart.code, manual: true,
          lines: prepared.map(line => ({itemId:line.item.id,...(line.variant?{variantId:line.variant.id}:{}),...(line.unit.id?{unitId:line.unit.id}:{}),unit:line.unit.name,quantity:line.baseQuantity,baseQuantity:line.baseQuantity,unitCost:Math.round((line.unitCost / line.unit.factor)*100)/100,approvedQuantity:0})),
          status: "في انتظار الإذن"
        });
        break;
      }
      prepared.forEach((line) => {
        const stock = line.variant ? line.variant.stock : line.item.stock;
        stock[branchId] = Number(stock[branchId] || 0) + (type === "استلام" ? line.baseQuantity : -line.baseQuantity);
        if (line.variant) line.item.stock[branchId] = line.item.variants!.reduce((sum, entry) => sum + Number(entry.stock[branchId] || 0), 0);
        addStockMovement(state, operation, line.item, branchId, (type === "استلام" ? 1 : -1) * line.baseQuantity, type === "استلام" ? "إضافة يدوية" : "صرف يدوي", note, date, id);
        state.stockLog[0].unitCost = Math.round((line.unitCost / line.unit.factor) * 100) / 100;
      });
      appendBalancedJournal(state, {
        id: "stock-manual-journal:" + id,
        no: "ST-" + String(payload.code || id).replace(/[^A-Za-z0-9_-]/g, "").slice(-24),
        date,
        description: description + (note ? " · " + note : ""),
        source: "سند مخزني يدوي",
        lines: type === "استلام"
          ? [{ account: inventoryAccount.code, note: description, debit: total, credit: 0 }, { account: counterpart.code, note: description, debit: 0, credit: total }]
          : [{ account: counterpart.code, note: description, debit: total, credit: 0 }, { account: inventoryAccount.code, note: description, debit: 0, credit: total }],
        total,
        status: "تمت",
        createdAt: operation.createdAt || nowIso(),
        sourceDocumentId: id,
        autoGenerated: true
      });
      const branch = state.branches.find((entry) => entry.id === branchId);
      state.stockRequests.unshift({
        id, code: String(payload.code || id), branchId, type, source: description, note, date, requestedBy: String(payload.createdBy || ""),
        decidedBy: String(payload.createdBy || ""), decidedAt: operation.createdAt || nowIso(),
        counterpartAccountCode: counterpart.code, journalEntryId: "stock-manual-journal:" + id,
        totalCost: total, manual: true,
        lines: prepared.map((line) => ({ itemId: line.item.id, ...(line.variant ? { variantId: line.variant.id } : {}), ...(line.unit.id ? { unitId: line.unit.id } : {}), unit: line.unit.name, quantity: line.quantity, baseQuantity: line.baseQuantity, unitCost: line.unitCost })),
        status: "تمت"
      });
      state.moves.unshift({ id: operation.id, name: type === "استلام" ? "سند إضافة مخزون يدوي" : "سند صرف مخزون يدوي", text: description + " · " + (branch?.n || ""), date });
      addTransaction(state, operation, description, note, 0, total, date);
      break;
    }
    case "stock.request": {
      const branchId = String(payload.branchId || "");
      const type = payload.type === "استلام" ? "استلام" : "صرف";
      const lines = payload.lines as Array<{ itemId: string; quantity: number }>;
      const targetBranch = state.branches.find((branch) => branch.id === branchId && !branch.off);
      if (!targetBranch) throw new Error("المستودع أو الفرع غير موجود.");
      if (type === "استلام" && targetBranch.receiveApproval === false) throw new Error("أذونات الاستلام غير مفعلة على هذا المستودع.");
      if (type === "صرف" && targetBranch.issueApproval === false) throw new Error("أذونات الصرف غير مفعلة على هذا المستودع.");
      if (!Array.isArray(lines) || !lines.length) throw new Error("أضف صنفًا واحدًا على الأقل.");
      const totals = new Map<string, number>();
      lines.forEach((line) => {
        const item = findItem(state, String(line.itemId));
        if (item.kind === "service") throw new Error("الخدمات لا تدخل في حركات المخزون.");
        const quantity = Number(line.quantity);
        requirePositive(quantity, "الكمية");
        totals.set(item.id, (totals.get(item.id) || 0) + quantity);
      });
      const clean = Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
      if (type === "صرف") clean.forEach((line) => {
        const item = findItem(state, line.itemId);
        const reserved = getReservedStock(state, branchId, line.itemId);
        if (Number(item.stock[branchId] || 0) - reserved < line.quantity) throw new Error("الكمية المطلوبة أكبر من الرصيد المتاح بعد خصم الكميات المحجوزة للصرف: " + item.n);
      });
      state.stockRequests.unshift({
        id: String(payload.id || operation.id), branchId, type,
        source: String(payload.source || "حركة مخزنية"), note: String(payload.note || ""),
        date: String(payload.date || today()), requestedBy: String(payload.requestedBy || ""),
        lines: clean, status: "في انتظار الإذن"
      });
      break;
    }
    case "stock.request.approve": {
      const request = state.stockRequests.find((entry) => entry.id === String(payload.requestId));
      if (!request || !["في انتظار الإذن", "تمت الموافقة جزئياً"].includes(request.status)) throw new Error("الإذن غير موجود أو تمت معالجته.");
      const approvalBranch = state.branches.find(branch => branch.id === request.branchId);
      const assignedStorekeepers = request.storekeeperIds || approvalBranch?.storekeeperIds || [];
      const approvalEnabled = request.type === "استلام" ? Boolean(approvalBranch?.receiveApproval) : Boolean(approvalBranch?.issueApproval);
      const approver = String(payload.decidedBy || "");
      if (approvalEnabled && !assignedStorekeepers.length) throw new Error("لا يوجد أمين مستودع معين لهذا النوع من الأذونات.");
      if (assignedStorekeepers.length && !state.users.some(user => assignedStorekeepers.includes(user.id) && (user.user === approver || user.n === approver || user.id === approver))) throw new Error("اعتماد الإذن متاح لأمناء المستودع المعينين فقط.");
      const approvedQuantities = Array.isArray(payload.approvedQuantities) ? payload.approvedQuantities as number[] : request.lines.map(line => Number(line.quantity) - Number(line.approvedQuantity || 0));
      if (approvedQuantities.length !== request.lines.length) throw new Error("كميات الموافقة لا تطابق بنود الإذن.");
      if (request.transferId) {
        const transfer = state.moves.find((move) => move.id === request.transferId && move.name === "تحويلات بين الفروع");
        if (!transfer || transfer.status !== "بانتظار الموافقة") throw new Error("مستند التحويل غير موجود أو تمت معالجته.");
        const accepted = request.lines.map((line, index) => {
          const remaining = Math.max(0, Number(line.quantity) - Number(line.approvedQuantity || 0));
          const amount = Number(approvedQuantities[index]);
          if (!Number.isFinite(amount) || Math.abs(amount - remaining) > 0.0001) {
            throw new Error("اعتماد التحويل يكون بكامل الكمية لكل بند حتى لا يختل التطابق بين المستودعين.");
          }
          return amount;
        });
        request.lines.forEach((line, index) => { line.approvedQuantity = Math.round((Number(line.approvedQuantity || 0) + accepted[index]) * 1000) / 1000; });
        request.status = "تمت";
        request.decidedBy = approver;
        request.decidedAt = opDate;
        request.decisionNote = String(payload.note || "").trim();
        request.approvedBy = approver;
        request.approvedAt = opDate;
        const linkedRequests = state.stockRequests.filter((entry) => entry.transferId === request.transferId);
        if (linkedRequests.length && linkedRequests.every((entry) => entry.status === "تمت")) {
          postWarehouseTransfer(state, operation, transfer);
          transfer.approvedBy = Array.from(new Set(linkedRequests.map((entry) => String(entry.decidedBy || "")).filter(Boolean)));
          transfer.approvalNote = linkedRequests.map((entry) => entry.decisionNote).filter(Boolean).join(" · ");
        }
        break;
      }
      const increments = request.lines.map((line,index) => {
        const remaining = Math.max(0, Number(line.quantity) - Number(line.approvedQuantity || 0));
        const approved = Number(approvedQuantities[index]);
        if (!Number.isFinite(approved) || approved < 0 || approved > remaining + 0.0001) throw new Error("الكمية الموافق عليها يجب أن تكون بين صفر والكمية المتبقية.");
        const item = findItem(state, line.itemId);
        if (item.kind === "service") throw new Error("الخدمات لا يمكن استلامها أو صرفها كمخزون.");
        const variant = line.variantId ? item.variants?.find(entry => entry.id === line.variantId && !entry.off) : undefined;
        if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف.");
        const current = Number((variant ? variant.stock : item.stock)[request.branchId] || 0);
        if (request.type === "صرف" && current < approved) throw new Error("الرصيد الحالي لا يكفي للصنف: " + item.n);
        return {line,item,variant,approved};
      });
      if (!increments.some(entry => entry.approved > 0)) throw new Error("أدخل كمية واحدة على الأقل للموافقة.");
      let manualJournalTotal = 0;
      increments.forEach(({line,item,variant,approved}) => {
        if (!approved) return;
        const delta = request.type === "استلام" ? approved : -approved;
        const stock = variant ? variant.stock : item.stock;
        stock[request.branchId] = Number(stock[request.branchId] || 0) + delta;
        if (variant) item.stock[request.branchId] = item.variants!.reduce((sum,entry) => sum + Number(entry.stock[request.branchId] || 0),0);
        line.approvedQuantity = Math.round((Number(line.approvedQuantity || 0) + approved) * 1000) / 1000;
        addStockMovement(state, operation, item, request.branchId, delta, request.manual ? (request.type === "استلام" ? "إضافة يدوية" : "صرف يدوي") : request.type, request.note || request.source, request.date, request.sourceDocumentId);
        if (request.manual && state.stockLog[0]) state.stockLog[0].unitCost = Number(line.unitCost || 0);
        if (request.manual) manualJournalTotal += approved * Number(line.unitCost || 0);
      });
      if (request.manual && manualJournalTotal > 0) {
        const total = Math.round(manualJournalTotal * 100) / 100;
        const counterpart = String(request.counterpartAccountCode || "");
        if (!counterpart || !state.financeAccounts.some(account => account.code === counterpart && account.active)) throw new Error("الحساب المقابل لسند المخزون غير نشط.");
        appendBalancedJournal(state, {
          id: "stock-manual-approval:" + request.id + ":" + operation.id,
          no: "ST-APP-" + operation.id.slice(0,12),
          date: request.date,
          description: request.source + " · اعتماد أمين المستودع",
          source: "اعتماد سند مخزني يدوي",
          lines: request.type === "استلام"
            ? [{account:"1201",note:request.source,debit:total,credit:0},{account:counterpart,note:request.source,debit:0,credit:total}]
            : [{account:counterpart,note:request.source,debit:total,credit:0},{account:"1201",note:request.source,debit:0,credit:total}],
          total,status:"تمت",createdAt:operation.createdAt || nowIso(),sourceDocumentId:request.id,autoGenerated:true
        });
      }
      const fullyApproved = request.lines.every(line => Number(line.approvedQuantity || 0) >= Number(line.quantity) - 0.0001);
      request.status = fullyApproved ? "تمت" : "تمت الموافقة جزئياً";
      request.decidedBy = String(payload.decidedBy || "");
      request.decidedAt = opDate;
      request.decisionNote = String(payload.note || "").trim();
      request.approvedBy = String(payload.decidedBy || "");
      request.approvedAt = opDate;
      const branch = state.branches.find((entry) => entry.id === request.branchId);
      state.moves.unshift({ id: operation.id, name: request.type, text: request.source + " · " + (branch?.n || ""), date: request.date });
      addTransaction(state, operation, request.type + " مخزني", request.source, 0, request.lines.reduce((n, line) => n + line.quantity, 0));
      break;
    }
    case "stock.request.reject": {
      const request = state.stockRequests.find((entry) => entry.id === String(payload.requestId));
      if (!request || !["في انتظار الإذن", "تمت الموافقة جزئياً"].includes(request.status)) throw new Error("الإذن غير موجود أو تمت معالجته.");
      if (request.transferId) {
        const linkedTransfer = state.moves.find((move) => move.id === request.transferId && move.name === "تحويلات بين الفروع");
        if (!linkedTransfer || linkedTransfer.status !== "بانتظار الموافقة") throw new Error("مستند التحويل غير موجود أو تمت معالجته.");
        const assigned = request.storekeeperIds || state.branches.find((branch) => branch.id === request.branchId)?.storekeeperIds || [];
        const rejector = String(payload.decidedBy || "");
        if (assigned.length && !state.users.some((user) => assigned.includes(user.id) && (user.user === rejector || user.n === rejector || user.id === rejector))) {
          throw new Error("رفض التحويل متاح لأمين المستودع المعين لهذا المستودع فقط.");
        }
        const rejectionNote = String(payload.note || "").trim();
        state.stockRequests.filter((entry) => entry.transferId === request.transferId).forEach((entry) => {
          entry.status = "مرفوضة";
          entry.decidedBy = rejector;
          entry.decidedAt = opDate;
          entry.decisionNote = rejectionNote || "تم رفض أحد طرفي التحويل.";
        });
        linkedTransfer.status = "مرفوضة";
        linkedTransfer.approvalNote = rejectionNote;
        break;
      }
      request.status = "مرفوضة";
      request.decidedBy = String(payload.decidedBy || "");
      request.decidedAt = opDate;
      request.decisionNote = String(payload.note || "").trim();
      break;
    }
    case "stock.adjust": {
      const mode = String(payload.mode);
      const branchId = String(payload.branchId);
      const lines = payload.lines as Array<{ itemId: string; variantId?: string; quantity: number }>;
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود أو موقوف.");
      if (!Array.isArray(lines) || !lines.length) throw new Error("أدخل كميات الأصناف.");
      const adjustmentKeys = lines.map((line) => String(line.itemId) + "::" + String(line.variantId || ""));
      if (new Set(adjustmentKeys).size !== adjustmentKeys.length) throw new Error("يوجد صنف مكرر في قائمة التسوية.");
      const movementDescriptions: string[] = [];
      lines.forEach((line) => {
        const item = findItem(state, line.itemId);
        if (item.kind === "service") throw new Error("الخدمات لا تدخل في التسويات المخزنية.");
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
        if (item.variants?.length && !line.variantId) throw new Error("حدد المقاس واللون عند تسوية الصنف " + item.n + ".");
        if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف.");
        const quantity = Number(line.quantity);
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error("أدخل كميات صحيحة.");
        const stock = variant ? variant.stock : item.stock;
        const current = Number(stock[branchId] || 0);
        let difference = 0;
        if (mode === "opening" || mode === "set") {
          stock[branchId] = quantity;
          difference = quantity - current;
        } else if (mode === "waste") {
          if (quantity > current) throw new Error("كمية التالف أكبر من الرصيد المتاح.");
          stock[branchId] = current - quantity;
          difference = -quantity;
        } else throw new Error("نوع تسوية المخزون غير صحيح.");
        if (variant) item.stock[branchId] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[branchId] || 0), 0);
        const balanceAfter = Number((variant ? variant.stock : item.stock)[branchId] || 0);
        const itemLabel = item.n + (variant ? " · " + variant.color + " · " + variant.size : "");
        const movementLabel = difference < 0 ? "خصم " + Math.abs(difference) : difference > 0 ? "إضافة " + difference : "دون تغيير";
        movementDescriptions.push(itemLabel + " — " + movementLabel + " — الرصيد المتبقي " + balanceAfter);
        const detail = String(payload.note || "") + (variant ? " · " + variant.color + " · " + variant.size : "");
        addStockMovement(state, operation, item, branchId, difference, mode === "waste" ? "التوالف والهالك" : mode === "opening" ? "مخزون أول المدة" : "تسوية سريعة", detail);
      });
      const branch = state.branches.find((x) => x.id === branchId);
      state.moves.unshift({ id: operation.id, name: mode === "opening" ? "مخزون أول المدة" : mode === "set" ? "تسوية سريعة" : "التوالف والهالك", text: movementDescriptions.join(" | ") + " · " + (branch?.n || ""), date: today() });
      addTransaction(state, operation, mode === "waste" ? "توالف وهالك" : "تسوية مخزون", String(payload.note || ""), 0, totalOf(lines, (x) => x.quantity));
      break;
    }
    case "stock.count.start": {
      const branchId = String(payload.branchId);
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود.");
      if (state.counts.some((count) => count.branchId === branchId)) throw new Error("توجد جلسة جرد مفتوحة لهذا الفرع.");
      const start: Record<string, number> = {};
      state.items.forEach((item) => {
        if (item.kind === "service") return;
        if (item.variants?.length) item.variants.filter((variant) => !variant.off).forEach((variant) => { start[item.id + "::" + variant.id] = Number(variant.stock[branchId] || 0); });
        else start[item.id] = Number(item.stock[branchId] || 0);
      });
      const countDate = String(payload.date || opDate.slice(0, 10));
      if (!validDateOnly(countDate)) throw new Error("تاريخ الجرد غير صحيح.");
      const countTime = String(payload.time || opDate.slice(11, 16));
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(countTime)) throw new Error("وقت الجرد غير صحيح.");
      const counterpartAccountCode = String(payload.counterpartAccountCode || "5201");
      const counterpart = state.financeAccounts.find((account) => account.code === counterpartAccountCode && account.active);
      if (!counterpart || counterpart.code === "1201" || ["1", "2", "3", "4", "5", "11", "12", "21", "31", "41", "51", "52", "53", "54"].includes(counterpart.code)) {
        throw new Error("اختر حسابًا مقابلًا نشطًا من الحسابات التفصيلية.");
      }
      state.counts.push({ branchId, start, baseline: { ...start }, counted: {}, openedAt: opDate, date: countDate, time: countTime, description: String(payload.description || "").trim(), counterpartAccountCode });
      break;
    }
    case "stock.count.save": {
      const branchId = String(payload.branchId);
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود أو موقوف.");
      const session = state.counts.find((count) => count.branchId === branchId);
      if (!session) throw new Error("لا توجد جلسة جرد مفتوحة لهذا الفرع.");
      const lines = payload.lines as Array<{ itemId: string; variantId?: string; counted: number }>;
      if (!Array.isArray(lines)) throw new Error("بيانات الجرد غير صحيحة.");
      const countKeys = lines.map((line) => String(line.itemId) + "::" + String(line.variantId || ""));
      if (new Set(countKeys).size !== countKeys.length) throw new Error("يوجد صنف مكرر في بيانات الجرد.");
      session.baseline ||= { ...session.start };
      lines.forEach((line) => {
        const item = findItem(state, line.itemId);
        if (item.kind === "service") throw new Error("الخدمات لا تدخل في الجرد المخزني.");
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === line.variantId && !entry.off) : undefined;
        if (item.variants?.length && !line.variantId) throw new Error("حدد المقاس واللون في بيانات الجرد للصنف " + item.n + ".");
        if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف.");
        const counted = Number(line.counted);
        if (!Number.isFinite(counted) || counted < 0) throw new Error("كمية الجرد غير صحيحة.");
        const key = variant ? item.id + "::" + variant.id : item.id;
        const stock = variant ? variant.stock : item.stock;
        session.baseline![key] = Number(stock[branchId] || 0);
        session.counted[key] = counted;
      });
      break;
    }
    case "stock.count.commit": {
      const branchId = String(payload.branchId);
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود أو موقوف.");
      const session = state.counts.find((count) => count.branchId === branchId);
      if (!session) throw new Error("لا توجد جلسة جرد مفتوحة لهذا الفرع.");
      const entries = Object.entries(session.counted);
      if (!entries.length) throw new Error("احفظ الكميات المعدودة أولًا.");
      const countDate = session.date || String(session.openedAt).slice(0, 10);
      const counterpartCode = session.counterpartAccountCode || "5201";
      const counterpart = state.financeAccounts.find((account) => account.code === counterpartCode && account.active);
      const inventoryAccount = state.financeAccounts.find((account) => account.code === "1201" && account.active);
      if (!counterpart || !inventoryAccount || counterpart.code === inventoryAccount.code) throw new Error("حساب المخزون أو الحساب المقابل غير موجود أو موقوف.");
      if (!validDateOnly(countDate)) throw new Error("تاريخ الجرد المحفوظ غير صحيح.");
      const countId = "stock-count:" + branchId + ":" + session.openedAt;
      let increaseValue = 0;
      let decreaseValue = 0;
      const increaseDescriptions: string[] = [];
      const decreaseDescriptions: string[] = [];
      const countDescription = (session.description || "جرد مخزني") + " · " + (session.time || String(session.openedAt).slice(11, 16));
      entries.forEach(([key, rawCounted]) => {
        const [itemId, variantId] = key.split("::");
        const item = findItem(state, itemId);
        if (item.kind === "service") throw new Error("الخدمات لا تدخل في الجرد المخزني.");
        const variant = variantId ? item.variants?.find((entry) => entry.id === variantId && !entry.off) : undefined;
        if (variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف أثناء اعتماد الجرد.");
        const counted = Number(rawCounted);
        const current = variant ? Number(variant.stock[branchId] || 0) : Number(item.stock[branchId] || 0);
        const baseline = Number(session.baseline?.[key] ?? session.start[key] ?? current);
        const difference = counted - baseline;
        const nextStock = current + difference;
        if (!Number.isFinite(counted) || counted < 0) throw new Error("كمية الجرد غير صحيحة.");
        if (nextStock < 0) throw new Error("حركات المخزون بعد حفظ كمية الجرد تجاوزت الرصيد المعدود. راجع الحركات ثم أعد حفظ العد.");
        if (variant) {
          variant.stock[branchId] = nextStock;
          item.stock[branchId] = item.variants!.reduce((sum, entry) => sum + Number(entry.stock[branchId] || 0), 0);
        } else item.stock[branchId] = nextStock;
        const unitCost = Number(variant?.cost ?? item.cost) || 0;
        const differenceValue = Math.round(Math.abs(difference) * unitCost * 100) / 100;
        const itemLabel = item.n + (variant ? " · " + variant.color + " · " + variant.size : "");
        if (difference > 0) {
          increaseValue += differenceValue;
          increaseDescriptions.push(itemLabel + " — إضافة " + difference + " — الرصيد المتبقي " + nextStock);
        }
        if (difference < 0) {
          decreaseValue += differenceValue;
          decreaseDescriptions.push(itemLabel + " — خصم " + Math.abs(difference) + " — الرصيد المتبقي " + nextStock);
        }
        const detail = (session.description ? session.description + " · " : "") + (variant ? variant.color + " · " + variant.size : "اعتماد جرد");
        if (difference) addStockMovement(state, operation, item, branchId, difference, difference > 0 ? "زيادة جردية" : "عجز جردي", detail, countDate, countId);
      });
      const postCountJournal = (suffix: string, amount: number, increase: boolean) => {
        const total = Math.round(amount * 100) / 100;
        if (total <= 0) return;
        const description = countDescription + " · " + (increase ? "زيادة جردية" : "عجز جردي");
        appendBalancedJournal(state, {
          id: countId + ":" + suffix,
          no: "ST-" + operation.id.slice(0, 12) + "-" + suffix,
          date: countDate,
          description,
          source: "تسوية جرد مخزني",
          lines: increase
            ? [{ account: "1201", note: description, debit: total, credit: 0 }, { account: counterpart.code, note: description, debit: 0, credit: total }]
            : [{ account: counterpart.code, note: description, debit: total, credit: 0 }, { account: "1201", note: description, debit: 0, credit: total }],
          total,
          status: "تمت",
          createdAt: operation.createdAt || nowIso(),
          sourceDocumentId: countId,
          autoGenerated: true
        });
      };
      postCountJournal("ADD", increaseValue, true);
      postCountJournal("ISSUE", decreaseValue, false);
      state.counts = state.counts.filter((x) => x.branchId !== branchId);
      const branch = state.branches.find((entry) => entry.id === branchId);
      if (decreaseDescriptions.length) state.moves.unshift({ id: operation.id + "-issue", name: "صرف جردي", text: decreaseDescriptions.join(" | ") + " · " + (branch?.n || ""), date: countDate });
      if (increaseDescriptions.length) state.moves.unshift({ id: operation.id + "-add", name: "إضافة جردية", text: increaseDescriptions.join(" | ") + " · " + (branch?.n || ""), date: countDate });
      break;
    }
    case "item.composition": {
      const item = findItem(state, String(payload.itemId || ""));
      if (item.kind !== "composite") throw new Error("اختر منتجًا مجمعًا لتنفيذ التجميع أو التفكيك.");
      const branchId = String(payload.branchId || "");
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر مستودعًا نشطًا.");
      const quantity = Number(payload.quantity);
      requirePositive(quantity, "كمية المنتج المجمع");
      const mode = payload.mode === "disassemble" ? "disassemble" : payload.mode === "assemble" ? "assemble" : "";
      if (!mode) throw new Error("نوع العملية غير صحيح.");
      if (!Array.isArray(item.components) || !item.components.length) throw new Error("المنتج المجمع ليس له وصفة مكونات محفوظة.");
      const resolved = item.components.map((component) => {
        const componentItem = findItem(state, component.itemId);
        const variant = component.variantId ? componentItem.variants?.find((entry) => entry.id === component.variantId && !entry.off) : undefined;
        if (componentItem.kind === "service" || componentItem.kind === "composite") throw new Error("وصفة المنتج تحتوي على مكوّن غير مخزني.");
        if (componentItem.variants?.length && !variant) throw new Error("متغير أحد المكونات غير متاح؛ راجع وصفة المنتج.");
        if (component.variantId && !variant) throw new Error("متغير أحد المكونات غير متاح؛ راجع وصفة المنتج.");
        const lineQuantity = Number(component.quantity) * quantity;
        requirePositive(lineQuantity, "كمية المكوّن");
        const stock = variant ? variant.stock : componentItem.stock;
        return { componentItem, variant, stock, lineQuantity };
      });
      const parentCurrent = Number(item.stock[branchId] || 0);
      if (mode === "assemble") {
        const shortage = resolved.find((entry) => Number(entry.stock[branchId] || 0) < entry.lineQuantity);
        if (shortage) throw new Error("الرصيد لا يكفي لتجميع المنتج؛ المكوّن الناقص: " + shortage.componentItem.n);
        resolved.forEach(({ componentItem, variant, stock, lineQuantity }) => {
          stock[branchId] = Number(stock[branchId] || 0) - lineQuantity;
          if (variant) componentItem.stock[branchId] = componentItem.variants!.reduce((total, entry) => total + Number(entry.stock[branchId] || 0), 0);
          addStockMovement(state, operation, componentItem, branchId, -lineQuantity, "استهلاك مكونات للتجميع", item.n, String(payload.date || today()));
        });
        item.stock[branchId] = parentCurrent + quantity;
        addStockMovement(state, operation, item, branchId, quantity, "تجميع منتج", String(payload.note || "تجميع"), String(payload.date || today()));
      } else {
        if (parentCurrent < quantity) throw new Error("رصيد المنتج المجمع لا يكفي لعملية التفكيك.");
        item.stock[branchId] = parentCurrent - quantity;
        addStockMovement(state, operation, item, branchId, -quantity, "تفكيك منتج", String(payload.note || "تفكيك"), String(payload.date || today()));
        resolved.forEach(({ componentItem, variant, stock, lineQuantity }) => {
          stock[branchId] = Number(stock[branchId] || 0) + lineQuantity;
          if (variant) componentItem.stock[branchId] = componentItem.variants!.reduce((total, entry) => total + Number(entry.stock[branchId] || 0), 0);
          addStockMovement(state, operation, componentItem, branchId, lineQuantity, "ناتج تفكيك", item.n, String(payload.date || today()));
        });
      }
      state.moves.unshift({ id: operation.id, name: mode === "assemble" ? "تجميع منتجات" : "تفكيك منتجات", text: quantity + " × " + item.n + " · " + (state.branches.find((branch) => branch.id === branchId)?.n || branchId) + (String(payload.note || "").trim() ? " · " + String(payload.note).trim() : ""), date: String(payload.date || today()) });
      break;
    }
    case "transfer.create": {
      const from = String(payload.from || "");
      const to = String(payload.to || "");
      if (from === to) throw new Error("اختر مستودعين مختلفين.");
      const sourceBranch = state.branches.find((entry) => entry.id === from && !entry.off);
      const targetBranch = state.branches.find((entry) => entry.id === to && !entry.off);
      if (!sourceBranch || !targetBranch) throw new Error("المستودع المصدر أو المستهدف غير موجود أو موقوف.");
      const date = String(payload.date || today());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00"))) throw new Error("تاريخ التحويل غير صحيح.");
      const rawLines = Array.isArray(payload.lines) ? payload.lines as Array<Record<string, unknown>> : [{ itemId: payload.itemId, variantId: payload.variantId, quantity: payload.quantity }];
      if (!rawLines.length) throw new Error("أضف صنفاً واحداً على الأقل إلى مستند التحويل.");
      const resolved = rawLines.map((line) => {
        const item = findItem(state, String(line.itemId || ""));
        if (item.kind === "service") throw new Error("لا يمكن تحويل خدمة كمخزون: " + item.n);
        const variant = line.variantId ? item.variants?.find((entry) => entry.id === String(line.variantId) && !entry.off) : undefined;
        if (item.variants?.length && !line.variantId) throw new Error("اختر المقاس واللون للصنف: " + item.n);
        if (line.variantId && !variant) throw new Error("متغير الصنف غير موجود أو موقوف: " + item.n);
        const quantity = Number(line.quantity);
        requirePositive(quantity, "كمية " + item.n);
        return { item, variant, quantity, variantLabel: variant ? variant.color + " · " + variant.size : "" };
      });
      const sourceTotals = new Map<string, number>();
      resolved.forEach(({ item, variant, quantity }) => {
        const key = item.id + "::" + (variant?.id || "");
        sourceTotals.set(key, (sourceTotals.get(key) || 0) + quantity);
      });
      sourceTotals.forEach((quantity, key) => {
        const [itemId, variantId] = key.split("::");
        const item = findItem(state, itemId);
        const variant = variantId ? item.variants?.find((entry) => entry.id === variantId) : undefined;
        const available = Number((variant ? variant.stock : item.stock)[from] || 0);
        const reserved = getReservedStock(state, from, item.id, variant?.id);
        if (available - reserved < quantity) throw new Error("الرصيد غير كافٍ للصنف " + item.n + " في المستودع المصدر بعد خصم الحجوزات. المتاح: " + Math.max(0, available - reserved));
      });
      const attachments = Array.isArray(payload.attachments) ? payload.attachments as Array<{ name: string; type: string; size: number; dataUrl: string }> : [];
      if (attachments.some((file) => !file || typeof file.name !== "string" || typeof file.dataUrl !== "string" || !file.dataUrl.startsWith("data:") || Number(file.size) > 2 * 1024 * 1024)) throw new Error("المرفق غير صالح أو يتجاوز 2 ميجابايت.");
      if (attachments.reduce((total, file) => total + Number(file.size || 0), 0) > 5 * 1024 * 1024) throw new Error("إجمالي المرفقات يتجاوز 5 ميجابايت.");
      const note = String(payload.note || "").trim().slice(0, 2000);
      const documentLines: NonNullable<StockMove["lines"]> = resolved.map(({ item, variant, quantity, variantLabel }) => ({
        itemId: item.id, itemName: item.n, ...(variant ? { variantId: variant.id, variantLabel } : {}), quantity
      }));
      const sequence = state.moves.filter((move) => move.name === "تحويلات بين الفروع").length + 1;
      const code = "TRF-" + date.replace(/-/g, "") + "-" + String(sequence).padStart(4, "0");
      const requiresIssueApproval = Boolean(sourceBranch.issueApproval);
      const requiresReceiveApproval = Boolean(targetBranch.receiveApproval);
      if (requiresIssueApproval && !(sourceBranch.storekeeperIds || []).length) throw new Error("حدد أمين مستودع لموافقة الصرف في المستودع المصدر.");
      if (requiresReceiveApproval && !(targetBranch.storekeeperIds || []).length) throw new Error("حدد أمين مستودع لموافقة الاستلام في المستودع المستهدف.");
      const requiresApproval = requiresIssueApproval || requiresReceiveApproval;
      const document: StockMove = {
        id: operation.id, name: "تحويلات بين الفروع", code,
        text: documentLines.map((line) => line.quantity + " × " + line.itemName + (line.variantLabel ? " · " + line.variantLabel : "")).join("، ") + " من " + sourceBranch.n + " إلى " + targetBranch.n,
        date, note, fromBranchId: from, toBranchId: to,
        status: requiresApproval ? "بانتظار الموافقة" : "تمت",
        lines: documentLines, ...(attachments.length ? { attachments } : {})
      };
      state.moves.unshift(document);
      if (requiresIssueApproval) {
        state.stockRequests.unshift({
          id: operation.id + ":transfer:issue", code: code + "-OUT", transferId: operation.id, transferLeg: "issue",
          branchId: from, type: "صرف", source: "تحويل مخزني " + code + " · موافقة صرف من " + sourceBranch.n,
          note, date, requestedBy: String(payload.requestedBy || ""), storekeeperIds: sourceBranch.storekeeperIds || [],
          sourceDocumentId: operation.id,
          lines: documentLines.map((line) => ({ itemId: line.itemId, ...(line.variantId ? { variantId: line.variantId } : {}), quantity: line.quantity, approvedQuantity: 0 })),
          status: "في انتظار الإذن"
        });
      }
      if (requiresReceiveApproval) {
        state.stockRequests.unshift({
          id: operation.id + ":transfer:receive", code: code + "-IN", transferId: operation.id, transferLeg: "receive",
          branchId: to, type: "استلام", source: "تحويل مخزني " + code + " · موافقة استلام في " + targetBranch.n,
          note, date, requestedBy: String(payload.requestedBy || ""), storekeeperIds: targetBranch.storekeeperIds || [],
          sourceDocumentId: operation.id,
          lines: documentLines.map((line) => ({ itemId: line.itemId, ...(line.variantId ? { variantId: line.variantId } : {}), quantity: line.quantity, approvedQuantity: 0 })),
          status: "في انتظار الإذن"
        });
      }
      if (!requiresApproval) postWarehouseTransfer(state, operation, document);
      break;
    }
    case "balances.set": {
      const balances = payload.balances as number[];
      if (!Array.isArray(balances) || balances.length !== 3 || balances.some((x) => !Number.isFinite(Number(x)))) {
        throw new Error("أدخل الأرصدة الافتتاحية الثلاثة بشكل صحيح.");
      }
      const openingLines: JournalLine[] = [];
      balances.forEach((value, index) => {
        const next = Number(value);
        const difference = Math.round((next - Number(state.balances[index] || 0)) * 100) / 100;
        state.balances[index] = next;
        if (Math.abs(difference) > 0.001) {
          const cashCode = cashAccountCode(state, index);
          ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
          const suspenseCode = ensureFinanceAccount(state, "1299", "تسويات نقدية وأرصدة افتتاحية تحت المراجعة", "12").code;
          if (difference > 0) openingLines.push({ account: cashCode, note: "رصيد نقدي افتتاحي", debit: difference, credit: 0 }, { account: suspenseCode, note: "مقابل رصيد نقدي افتتاحي تحت المراجعة", debit: 0, credit: difference });
          else openingLines.push({ account: suspenseCode, note: "تسوية تخفيض رصيد نقدي افتتاحي", debit: Math.abs(difference), credit: 0 }, { account: cashCode, note: "تخفيض رصيد نقدي افتتاحي", debit: 0, credit: Math.abs(difference) });
          addLedger(state, { ...operation, id: operation.id + "-opening-" + index }, index, difference, "تعديل الرصيد الافتتاحي", String(opDate).slice(0, 10), primaryBranchId(state));
        }
      });
      if (openingLines.length) appendBalancedJournal(state, { id: "opening-balances:" + operation.id, no: "OPEN-" + operation.id.slice(-18), date: String(opDate).slice(0, 10), branchId: primaryBranchId(state), description: "تسجيل الأرصدة النقدية الافتتاحية", source: "أرصدة افتتاحية", lines: openingLines, total: openingLines.filter((line) => line.debit > 0).reduce((sum, line) => sum + line.debit, 0), status: "تمت", createdAt: opDate, sourceDocumentId: operation.id, autoGenerated: true });
      break;
    }
    case "expense.create": {
      const kind = payload.kind === "إيراد" ? "إيراد" : "مصروف";
      const category = String(payload.category || "").trim().slice(0, 80);
      const amount = Math.round(Number(payload.amount) * 100) / 100;
      const account = Number(payload.account);
      const note = String(payload.note || "").trim().slice(0, 500);
      const date = String(payload.date || today());
      const payer = String(payload.payer || "").trim().slice(0, 100);
      const paymentMethod = String(payload.paymentMethod || "").trim().slice(0, 60);
      const taxRate = Number(payload.taxRate || 0);
      const taxAmount = Math.round(amount * taxRate) / 100;
      const total = Math.round((amount + taxAmount) * 100) / 100;
      const accountCode = String(payload.accountCode || "").trim();
      const treasuryId = String(payload.treasuryId || "").trim();
      const treasury = treasuryId ? state.treasuries.find((entry) => entry.id === treasuryId && entry.active && (kind === "إيراد" ? entry.receive : entry.issue)) : undefined;
      const branchId = String(payload.branchId || treasury?.branchId || primaryBranchId(state));
      const linkedShiftId = String(payload.shiftId || "");
      const linkedShift = linkedShiftId ? state.cashierShifts.find((entry) => entry.id === linkedShiftId && entry.status === "مفتوحة") : undefined;
      if (linkedShiftId && (!linkedShift || linkedShift.branchId !== branchId)) throw new Error("جلسة نقاط البيع المرتبطة بالمصروف غير مفتوحة أو لا تتبع الفرع المحدد.");
      if (linkedShift?.posTreasuryId && account === 0 && treasuryId !== linkedShift.posTreasuryId) throw new Error("مصروف الدرج يجب أن يُسجل على صندوق جهاز نقاط البيع الحالي.");
      if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر فرعًا نشطًا لتسجيل العملية المالية.");
      const treasuryBranchIds = treasury?.type === "bank" && Array.isArray(treasury.branchIds) && treasury.branchIds.length ? treasury.branchIds : treasury ? [treasury.branchId] : [];
      if (treasury && !treasuryBranchIds.includes(branchId)) throw new Error("الخزينة أو الحساب البنكي المحدد غير متاح للفرع المختار.");
      const modernExpense = Boolean(accountCode || treasuryId || payload.taxRate !== undefined || payload.costCenterId ||
        (Array.isArray(payload.costCenterAllocations) && payload.costCenterAllocations.length > 0) || payload.attachments);
      const costCenterId = String(payload.costCenterId || "").trim();
      const costCenterAllocations = normalizeCostCenterAllocations(state, payload.costCenterAllocations, costCenterId);
      const attachments = Array.isArray(payload.attachments) ? payload.attachments as PartyAttachment[] : [];
      const expenseCodePrefix = "EXP-" + date.slice(2, 4) + "-";
      const usedExpenseCodes = state.expenses.map((entry) => String(entry.code || "")).filter((code) => code.startsWith(expenseCodePrefix)).map((code) => Number(code.slice(expenseCodePrefix.length))).filter((value) => Number.isSafeInteger(value) && value > 0);
      const expenseCode = expenseCodePrefix + String(Math.max(0, ...usedExpenseCodes) + 1).padStart(6, "0");
      const parsedDate = Date.parse(date + "T00:00:00Z");
      if (date.length !== 10 || date[4] !== "-" || date[7] !== "-" || !Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== date) {
        throw new Error("تاريخ المصروف أو الإيراد غير صحيح.");
      }
      if (isAccountingDateClosed(state, date)) throw new Error("لا يمكن التسجيل داخل فترة محاسبية مغلقة.");
      requirePositive(amount, "المبلغ");
      if (!category) throw new Error("بند المصروف أو الإيراد مطلوب.");
      if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("الحساب غير صحيح.");
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error("نسبة الضريبة غير صحيحة.");
      if (attachments.some((file) => !file || !String(file.name || "").trim() || !String(file.dataUrl || "").startsWith("data:") || Number(file.size) > 2 * 1024 * 1024) ||
          attachments.reduce((sum, file) => sum + Number(file.size || 0), 0) > 5 * 1024 * 1024) throw new Error("المرفقات غير صالحة أو تجاوزت حدود الحجم المسموح.");
      if (costCenterId && !costCenterAllocations?.length) throw new Error("مركز التكلفة غير موجود أو موقوف.");
      if ((modernExpense || payload.generalAccountSelection === true) && !treasuryId) throw new Error(kind === "إيراد" ? "الرجاء تحديد خزينة أو حسابًا بنكيًا يسمح بالاستلام." : "الرجاء تحديد خزينة أو حسابًا بنكيًا يسمح بالصرف.");
      if (treasuryId && !treasury) throw new Error("الخزنة أو الحساب البنكي غير موجود أو لا يسمح بالصرف.");
      if (treasury && account !== (treasury.type === "bank" ? 1 : treasury.type === "wallet" ? 2 : 0)) throw new Error("نوع الحساب لا يطابق الخزينة أو المحفظة المحددة.");
      const direction = kind === "مصروف" ? -1 : 1;
      if (direction < 0 && total > state.balances[account]) throw new Error("الرصيد لا يكفي.");
      const cashCode = treasury?.code || cashAccountCode(state, account);
      const cashAccount = state.financeAccounts.find((entry) => entry.code === cashCode && entry.active);
      if (!cashAccount || state.financeAccounts.some((entry) => entry.parent === cashCode && entry.active)) throw new Error("حساب الخزنة أو البنك غير موجود أو ليس حسابًا تفصيليًا نشطًا.");
      let counterpartCode = accountCode || (kind === "مصروف" ? "5101" : "");
      if (payload.generalAccountSelection === true) {
        const expectedPrefix = kind === "مصروف" ? "5" : "4";
        const counterpart = state.financeAccounts.find((entry) => entry.code === counterpartCode && entry.active);
        if (!counterpart || !counterpart.code.startsWith(expectedPrefix) ||
            !state.financeAccounts.some((entry) => entry.code === counterpart.parent && entry.code.startsWith(expectedPrefix)) ||
            state.financeAccounts.some((entry) => entry.parent === counterpartCode && entry.active)) {
          throw new Error(kind === "مصروف"
            ? "اختر حساب مصروف تفصيليًا نشطًا من شجرة المصروفات."
            : "اختر حساب إيراد تفصيليًا نشطًا من شجرة الإيرادات.");
        }
      } else if (kind === "مصروف") {
        if (!counterpartCode) throw new Error("اختر حساب المصروف من شجرة الحسابات.");
        const expenseAccount = state.financeAccounts.find((entry) => entry.code === counterpartCode && entry.active);
        if (!expenseAccount || !state.financeAccounts.some((entry) => entry.code === expenseAccount.parent && entry.code.startsWith("5")) ||
            state.financeAccounts.some((entry) => entry.parent === counterpartCode && entry.active)) throw new Error("اختر حساب مصروف فرعيًا نشطًا من شجرة المصروفات.");
      } else {
        ensureFinanceAccount(state, "4", "الإيرادات", "");
        ensureFinanceAccount(state, "41", "إيرادات النشاط", "4");
        counterpartCode = ensureFinanceAccount(state, "4103", "إيرادات أخرى", "41").code;
      }
      if (taxAmount > 0 && kind === "مصروف") {
        ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
        ensureFinanceAccount(state, "1180", "ضريبة قيمة مضافة مدخلات", "12");
      }
      state.balances[account] = Math.round((state.balances[account] + direction * total) * 100) / 100;
      if (kind === "مصروف") state.exp += amount;
      const savedExpense: ExpenseEntry = {
        id: operation.id, code: expenseCode, date, kind, category, amount, account: account as AccountIndex, note,
        ...(payer ? { payer } : {}), paymentMethod, createdBy: String(payload.createdBy || ""),
        ...(linkedShiftId ? { shiftId: linkedShiftId } : {}),
        ...(accountCode ? { accountCode } : {}), taxRate, taxAmount, total,
        ...(treasury ? { treasuryId: treasury.id, treasuryName: treasury.name } : {}), branchId,
        ...(costCenterAllocations?.length ? { costCenterAllocations, ...(costCenterAllocations.length === 1 ? { costCenterId: costCenterAllocations[0].costCenterId } : {}) } : {}), ...(attachments.length ? { attachments } : {})
      };
      state.expenses.unshift(savedExpense);
      addLedger(state, operation, account, direction * total, kind + " · " + category + (note ? " · " + note : ""), date);
      addTransaction(state, operation, kind, category + (note ? " · " + note : ""), account, total);
      const description = category + (note ? " · " + note : "");
      const centerFields = costCenterAllocations?.length ? { costCenterAllocations, ...(costCenterAllocations.length === 1 ? { costCenterId: costCenterAllocations[0].costCenterId } : {}) } : {};
      const expenseLine: JournalLine = { account: counterpartCode, note: description, debit: kind === "مصروف" ? amount : 0, credit: kind === "إيراد" ? amount : 0, ...centerFields };
      const taxLine: JournalLine | null = taxAmount > 0 && kind === "مصروف" ? { account: "1180", note: "ضريبة مدخلات · " + description, debit: taxAmount, credit: 0, ...centerFields } : null;
      const cashLine: JournalLine = { account: cashCode, note: description, debit: kind === "إيراد" ? total : 0, credit: kind === "مصروف" ? total : 0, ...centerFields };
      const lines: JournalLine[] = kind === "مصروف"
        ? [expenseLine, ...(taxLine ? [taxLine] : []), cashLine]
        : [cashLine, expenseLine];
      appendBalancedJournal(state, {
        id: "expense-journal:" + operation.id,
        no: "EXP-" + operation.id.slice(-20),
        date, branchId, description, source: kind, lines, total, status: "تمت",
        createdAt: operation.createdAt || nowIso(), sourceDocumentId: operation.id, autoGenerated: true
      });
      break;
    }
    case "expense.cancel": {
      const expense = state.expenses.find((entry) => entry.id === String(payload.expenseId || ""));
      if (!expense || expense.cancelledAt) throw new Error("عملية المصروف غير موجودة أو تم إلغاؤها بالفعل.");
      const amount = Math.round((Number(expense.total || expense.amount) || 0) * 100) / 100;
      const direction = expense.kind === "مصروف" ? 1 : -1;
      if (direction < 0 && amount > Number(state.balances[expense.account] || 0)) throw new Error("لا يمكن عكس العملية لأن رصيد الحساب لا يكفي.");
      state.balances[expense.account] = Math.round((Number(state.balances[expense.account] || 0) + direction * amount) * 100) / 100;
      if (expense.kind === "مصروف") state.exp = Math.max(0, Math.round((state.exp - Number(expense.amount || 0)) * 100) / 100);
      addLedger(state, operation, expense.account, direction * amount, "إلغاء " + expense.kind + " · " + expense.category, String(opDate).slice(0, 10), expense.branchId);
      addTransaction(state, { ...operation, payload: { ...payload, treasuryId: expense.treasuryId, treasuryName: expense.treasuryName } }, "إلغاء " + expense.kind, expense.category, expense.account, amount);
      const original = state.journalEntries.find((entry) => entry.id === "expense-journal:" + expense.id);
      if (original && !state.journalEntries.some((entry) => entry.reversalOf === original.id)) {
        appendBalancedJournal(state, {
          id: "expense-reversal:" + operation.id, no: "EXP-R-" + operation.id.slice(-18),
          date: opDate, branchId: expense.branchId, description: "عكس سند صرف " + expense.category, source: "عكس مصروف",
          lines: original.lines.map((line) => ({ ...line, debit: line.credit, credit: line.debit, note: "عكس " + line.note })),
          total: original.total, status: "تمت", createdAt: operation.createdAt || nowIso(),
          sourceDocumentId: expense.id, reversalOf: original.id, autoGenerated: true
        });
      }
      expense.cancelledAt = opDate;
      expense.cancelledBy = String(payload.cancelledBy || "");
      break;
    }
    case "account.adjust": {
      const account = Number(payload.account);
      const amount = Number(payload.amount);
      const direction = Number(payload.direction);
      requirePositive(amount, "المبلغ");
      if (!Number.isInteger(account) || account < 0 || account > 2 || (direction !== 1 && direction !== -1)) throw new Error("بيانات الحركة غير صحيحة.");
      if (direction < 0 && amount > state.balances[account]) throw new Error("الرصيد لا يكفي.");
      state.balances[account] += direction * amount;
      const cashCode = cashAccountCode(state, account);
      ensureFinanceAccount(state, "12", "المخزون والمدينون", "1");
      const suspenseCode = ensureFinanceAccount(state, "1299", "تسويات نقدية وأرصدة افتتاحية تحت المراجعة", "12").code;
      const adjustmentBranchId = String(payload.branchId || primaryBranchId(state));
      const adjustmentLines: JournalLine[] = direction > 0
        ? [{ account: cashCode, note: "زيادة رصيد نقدي", debit: amount, credit: 0 }, { account: suspenseCode, note: "مقابل تسوية نقدية غير مصنفة", debit: 0, credit: amount }]
        : [{ account: suspenseCode, note: "مقابل تسوية نقدية غير مصنفة", debit: amount, credit: 0 }, { account: cashCode, note: "نقص رصيد نقدي", debit: 0, credit: amount }];
      appendBalancedJournal(state, { id: "cash-adjustment:" + operation.id, no: "ADJ-" + operation.id.slice(-20), date: String(opDate).slice(0, 10), branchId: adjustmentBranchId, description: String(payload.note || (direction > 0 ? "إيداع" : "سحب")), source: "تسوية نقدية", lines: adjustmentLines, total: amount, status: "تمت", createdAt: opDate, sourceDocumentId: operation.id, autoGenerated: true });
      addLedger(state, operation, account, direction * amount, String(payload.note || (direction > 0 ? "إيداع" : "سحب")), String(opDate).slice(0, 10), adjustmentBranchId);
      addTransaction(state, operation, direction > 0 ? "إيداع" : "سحب", String(payload.note || ""), account, amount);
      break;
    }
    case "money.transfer": {
      const from = Number(payload.from);
      const to = Number(payload.to);
      const amount = Number(payload.amount);
      requirePositive(amount, "المبلغ");
      if (![from, to].every((x) => Number.isInteger(x) && x >= 0 && x <= 2) || from === to) throw new Error("اختر حسابين مختلفين.");
      if (amount > state.balances[from]) throw new Error("الرصيد لا يكفي.");
      state.balances[from] -= amount;
      state.balances[to] += amount;
      const fromCode = cashAccountCode(state, from);
      const toCode = cashAccountCode(state, to);
      const transferDate = String(opDate).slice(0, 10);
      const transferBranch = String(payload.branchId || primaryBranchId(state));
      appendBalancedJournal(state, { id: "cash-transfer:" + operation.id, no: "TRF-" + operation.id.slice(-20), date: transferDate, branchId: transferBranch, description: "تحويل بين الحسابات النقدية", source: "تحويل مالي", lines: [{ account: toCode, note: "تحويل وارد من " + ["الخزينة", "البنك", "المحفظة"][from], debit: amount, credit: 0 }, { account: fromCode, note: "تحويل صادر إلى " + ["الخزينة", "البنك", "المحفظة"][to], debit: 0, credit: amount }], total: amount, status: "تمت", createdAt: opDate, sourceDocumentId: operation.id, autoGenerated: true });
      addLedger(state, { ...operation, createdAt: transferDate }, from, -amount, "تحويل إلى " + ["الخزينة", "البنك", "المحفظة"][to], transferDate, transferBranch);
      addLedger(state, { ...operation, id: operation.id + "-to", createdAt: transferDate }, to, amount, "تحويل من " + ["الخزينة", "البنك", "المحفظة"][from], transferDate, transferBranch);
      state.moves.unshift({ id: operation.id, name: "التحويلات المالية", text: amount + " من الحساب " + from + " إلى " + ["الخزينة", "البنك", "المحفظة"][to] + " · " + String(payload.note || ""), date: transferDate });
      break;
    }
    case "check.create": {
      const record = payload.check as CheckRecord;
      if (!record || !String(record.no || "").trim() || !String(record.due || "")) throw new Error("أكمل بيانات الشيك.");
      requirePositive(Number(record.amount), "مبلغ الشيك");
      findParty(state, record.partyId, record.direction === "in" ? 1 : 0);
      if (record.branchId && !state.branches.some((branch) => branch.id === record.branchId && !branch.off)) throw new Error("فرع الشيك غير موجود أو موقوف.");
      if (record.direction !== "in" && record.direction !== "out") throw new Error("اتجاه الشيك غير صحيح.");
      const treasuryId = String(record.treasuryId || "").trim();
      const treasury = state.treasuries.find((entry) => entry.id === treasuryId && entry.active && entry.type === "bank");
      if (!treasury) throw new Error("اختر حسابًا بنكيًا نشطًا للشيك.");
      if (record.direction === "in" && !treasury.receive) throw new Error("الحساب البنكي المحدد لا يسمح بالإيداع.");
      if (record.direction === "out" && !treasury.issue) throw new Error("الحساب البنكي المحدد لا يسمح بالصرف.");
      if (state.checks.some((check) => check.no === String(record.no).trim() && check.treasuryId === treasuryId && check.direction === record.direction && check.status !== "ملغي")) {
        throw new Error("رقم الشيك مسجل بالفعل على هذا الحساب البنكي.");
      }
      const initialStatus = record.direction === "in" ? "منتظر" : "قيد التجهيز";
      state.checks.unshift({
        ...record, no: String(record.no).trim(), id: String(record.id || operation.id),
        amount: Number(record.amount), treasuryId, treasuryName: treasury.name,
        status: initialStatus, issueDate: String(record.issueDate || today()),
        statusHistory: [{ status: initialStatus, date: today() }]
      });
      break;
    }
    case "check.status": {
      const check = state.checks.find((x) => x.id === String(payload.checkId));
      if (!check) throw new Error("الشيك غير موجود.");
      if (["مرتد", "ملغي"].includes(check.status)) throw new Error("الشيك مرتد أو ملغي ولا يمكن معالجته مرة أخرى.");
      const party = findParty(state, check.partyId);
      const treasury = state.treasuries.find((entry) => entry.id === String(check.treasuryId || payload.treasuryId || "") && entry.active && entry.type === "bank");
      if (!treasury) throw new Error("الحساب البنكي المرتبط بالشيك غير موجود أو موقوف.");
      if (!check.treasuryId) {
        check.treasuryId = treasury.id;
        check.treasuryName = treasury.name;
      }
      const requested = String(payload.status || "");
      const wasSettled = Boolean(check.settledAt) || check.status === "تم الصرف" || check.status === "تم التحصيل";
      const bankBookBalance = totalOf(state.journalEntries.filter((entry) => entry.status === "تمت"), (entry) =>
        totalOf(entry.lines.filter((line) => line.account === treasury.code), (line) => Number(line.debit || 0) - Number(line.credit || 0))
      );
      const checkBranchId = String(check.branchId || party.branchId || primaryBranchId(state));
      const settle = check.direction === "in" ? requested === "تم التحصيل" : requested === "تم الصرف";
      const intermediate = check.direction === "in" ? requested === "تم الإيداع" : requested === "تم التسليم";
      if (intermediate) {
        const allowed = check.direction === "in" ? ["منتظر", "تم الإيداع"] : ["قيد التجهيز", "منتظر", "تم التسليم"];
        if (!allowed.includes(check.status)) throw new Error("لا يمكن تغيير حالة الشيك من حالته الحالية.");
        check.status = requested as CheckRecord["status"];
        check.statusHistory = [...(check.statusHistory || []), { status: requested, date: today() }];
        break;
      }
      if (settle) {
        const allowed = check.direction === "in" ? ["منتظر", "تم الإيداع"] : ["قيد التجهيز", "منتظر", "تم التسليم"];
        if (!allowed.includes(check.status)) throw new Error("لا يمكن تسوية الشيك من حالته الحالية.");
        const account: AccountIndex = 1;
        const sign = check.direction === "in" ? 1 : -1;
        if (sign < 0 && check.amount > bankBookBalance) throw new Error("رصيد الحساب البنكي المحدد لا يكفي لصرف الشيك.");
        state.balances[account] += sign * check.amount;
        changePartyBalance(state, party, checkBranchId, -check.amount);
        addPartyMovement(state, operation, party, -check.amount, (check.direction === "in" ? "تحصيل" : "صرف") + " شيك " + check.no, today(), checkBranchId);
        const cashCode = treasury.code;
        const partyCode = check.direction === "in"
          ? (ensureFinanceAccount(state, "12", "المخزون والمدينون", "1"), ensureFinanceAccount(state, "1202", "العملاء", "12").code)
          : (ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2"), ensureFinanceAccount(state, "2101", "الموردون", "21").code);
        const checkLines: JournalLine[] = check.direction === "in"
          ? [{ account: cashCode, note: "تحصيل شيك " + check.no, debit: check.amount, credit: 0 }, { account: partyCode, note: "تخفيض رصيد العميل بالشيك " + check.no, debit: 0, credit: check.amount }]
          : [{ account: partyCode, note: "سداد المورد بالشيك " + check.no, debit: check.amount, credit: 0 }, { account: cashCode, note: "صرف شيك " + check.no, debit: 0, credit: check.amount }];
        appendBalancedJournal(state, { id: "check-journal:" + check.id, no: "CHK-" + check.no, date: today(), branchId: checkBranchId, description: "تسوية شيك " + check.no, source: "شيك", lines: checkLines, total: check.amount, status: "تمت", createdAt: opDate, sourceDocumentId: check.id, autoGenerated: true });
        addLedger(state, operation, account, sign * check.amount, "شيك " + check.no, today(), checkBranchId, treasury.id);
        check.status = requested as CheckRecord["status"];
        check.settledAt = today();
        check.settledAccount = account;
        check.statusHistory = [...(check.statusHistory || []), { status: requested, date: today() }];
        break;
      }
      if (requested === "مرتد") {
        if (wasSettled) {
          const account: AccountIndex = 1;
          const sign = check.direction === "in" ? -1 : 1;
          const customerOrSupplier = check.direction === "in"
            ? (ensureFinanceAccount(state, "12", "المخزون والمدينون", "1"), ensureFinanceAccount(state, "1202", "العملاء", "12").code)
            : (ensureFinanceAccount(state, "21", "الموردون والالتزامات", "2"), ensureFinanceAccount(state, "2101", "الموردون", "21").code);
          const originalCheckJournal = state.journalEntries.find((entry) => entry.id === "check-journal:" + check.id);
          const reversalCashCode = originalCheckJournal?.lines.find((line) => line.account !== customerOrSupplier)?.account || treasury.code;
          const reversalBankBalance = totalOf(state.journalEntries.filter((entry) => entry.status === "تمت"), (entry) =>
            totalOf(entry.lines.filter((line) => line.account === reversalCashCode), (line) => Number(line.debit || 0) - Number(line.credit || 0))
          );
          if (sign < 0 && check.amount > reversalBankBalance) throw new Error("لا يمكن عكس التحصيل؛ رصيد الحساب البنكي الأصلي غير كافٍ.");
          state.balances[account] += sign * check.amount;
          changePartyBalance(state, party, checkBranchId, check.amount);
          addPartyMovement(state, operation, party, check.amount, "عكس تسوية شيك مرتد " + check.no, today(), checkBranchId);
          const reversalLines: JournalLine[] = check.direction === "in"
            ? [{ account: customerOrSupplier, note: "إعادة مديونية العميل لارتداد الشيك " + check.no, debit: check.amount, credit: 0 }, { account: reversalCashCode, note: "عكس تحصيل شيك مرتد " + check.no, debit: 0, credit: check.amount }]
            : [{ account: reversalCashCode, note: "عكس صرف شيك مرتد " + check.no, debit: check.amount, credit: 0 }, { account: customerOrSupplier, note: "إعادة مديونية المورد لارتداد الشيك " + check.no, debit: 0, credit: check.amount }];
          appendBalancedJournal(state, { id: "check-reversal:" + operation.id, no: "CHK-REV-" + check.no, date: today(), branchId: checkBranchId, description: "عكس تسوية شيك مرتد " + check.no, source: "عكس شيك", lines: reversalLines, total: check.amount, status: "تمت", createdAt: opDate, sourceDocumentId: check.id, autoGenerated: true, reversalOf: "check-journal:" + check.id });
          addLedger(state, operation, account, sign * check.amount, "عكس تسوية شيك مرتد " + check.no, today(), checkBranchId, treasury.id);
        }
        check.status = "مرتد";
      } else if (requested === "ملغي") {
        if (check.settledAt) throw new Error("لا يمكن إلغاء شيك تمت تسويته؛ استخدم حالة مرتد لعكس التسوية.");
        check.status = "ملغي";
      } else {
        throw new Error("حالة الشيك لا تتوافق مع اتجاهه.");
      }
      check.statusHistory = [...(check.statusHistory || []), { status: check.status, date: today() }];
      break;
    }
    case "bank.match": {
      const date = String(payload.date || "");
      const statement = Number(payload.statement);
      const treasuryId = String(payload.treasuryId || "");
      const treasury = state.treasuries.find((entry) => entry.id === treasuryId && entry.active && entry.type === "bank");
      if (!date || !Number.isFinite(statement) || !treasury) throw new Error("اختر الحساب البنكي وأدخل تاريخ المطابقة ورصيد الكشف.");
      const book = Math.round(totalOf(state.journalEntries.filter((entry) => entry.status === "تمت" && entry.date <= date), (entry) =>
        totalOf(entry.lines.filter((line) => line.account === treasury.code), (line) => Number(line.debit || 0) - Number(line.credit || 0))
      ) * 100) / 100;
      state.matches.unshift({ id: operation.id, date, statement, book, treasuryId: treasury.id, treasuryName: treasury.name });
      break;
    }
    default:
      throw new Error("نوع العملية غير مدعوم: " + operation.type);
  }

  return recalculate(state);
}

export function getItemStock(item: ShopItem, branchId?: string) {
  if (Array.isArray(item.variants) && item.variants.length) {
    return item.variants.filter((variant) => !variant.off).reduce((sum, variant) => {
      const values = branchId ? [Number(variant.stock?.[branchId] || 0)] : Object.values(variant.stock || {}).map(Number);
      return sum + values.reduce((branchSum, value) => branchSum + Number(value || 0), 0);
    }, 0);
  }
  if (branchId) return Number(item.stock?.[branchId] || 0);
  return stockOf(item);
}

export function getAvailableReturnQuantity(state: ShopSnapshot, sourceId: string, itemId: string, variantId?: string) {
  const source = state.docs.find((x) => x.id === sourceId);
  if (!source) return 0;
  const matches = (line: InvoiceLine) => line.itemId === itemId && String(line.variantId || "") === String(variantId || "");
  const sold = totalOf(source.cart.filter(matches), (x) => Number(x.q) * Number(x.unitFactor || 1));
  const returned = totalOf(state.docs.filter((x) => x.refId === sourceId && x.status !== "cancelled" && !x.cancelledAt), (doc: InvoiceDoc) =>
    totalOf(doc.cart.filter(matches), (x: InvoiceLine) => Number(x.q) * Number(x.unitFactor || 1))
  );
  return Math.max(0, sold - returned);
}

type CurrencyDisplayNames = { of: (code: string) => string | undefined };
let cachedCurrencyDisplayNames: CurrencyDisplayNames | null | undefined;
function getCurrencyDisplayName(currencyCode: string) {
  if (cachedCurrencyDisplayNames === undefined) {
    try {
      const DisplayNames = (Intl as unknown as {
        DisplayNames?: new (locales: string[], options: { type: "currency" }) => CurrencyDisplayNames
      }).DisplayNames;
      cachedCurrencyDisplayNames = DisplayNames ? new DisplayNames(["ar"], { type: "currency" }) : null;
    } catch {
      cachedCurrencyDisplayNames = null;
    }
  }
  try {
    return cachedCurrencyDisplayNames?.of(currencyCode) || currencyCode;
  } catch {
    return currencyCode;
  }
}

export function formatMoney(value: number, currencyCode = "EGP") {
  const symbols: Record<string, string> = {
    EGP: "ج.م", SAR: "ر.س", JOD: "د.أ", AED: "د.إ", KWD: "د.ك", DZD: "د.ج", MAD: "د.م", IQD: "د.ع", SYP: "ل.س", QAR: "ر.ق",
    BHD: "د.ب", OMR: "ر.ع", USD: "$", EUR: "€", GBP: "£",
    TRY: "₺", CAD: "C$", AUD: "A$", CHF: "CHF", INR: "₹"
  };
  const code = String(currencyCode || "EGP").toUpperCase();
  const label = symbols[code] || (code ? getCurrencyDisplayName(code) : "ج.م");
  return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + label;
}