export type AccountIndex = 0 | 1 | 2;
export const MAX_USER_NOTE_IMAGE_BYTES = 400 * 1024;
export const MAX_USER_NOTE_IMAGES_BYTES = 2 * 1024 * 1024;
export type Branch = {
  id: string; key: string; n: string; phone?: string; activity?: string;
  address?: string; register?: string; tax?: string; email?: string; city?: string; country?: string; partnerList?: string; productList?: string; off?: boolean; primary?: boolean;
};
export type ShopItem = {
  id: string; code: string; n: string; bar: string; cat: string; unit: string;
  cost: number; price: number; min: number; stock: Record<string, number>; off?: boolean;
};
export type PartyContact = { name: string; phone: string; email: string };
export type PartyAttachment = { name: string; type: string; size: number; dataUrl: string };
export type Party = {
  id: string; n: string; phone: string; c: 0 | 1; bal: number; off?: boolean;
  code?: string; kind?: "فردي" | "تجاري"; nationalId?: string; taxNumber?: string; commercialRegister?: string;
  contactName?: string; email?: string; address1?: string; address2?: string; district?: string;
  city?: string; postalCode?: string; province?: string; country?: string; notes?: string;
  contacts?: PartyContact[]; attachments?: PartyAttachment[];
};
export type InvoiceLine = { itemId: string; q: number; p: number; cost: number };
export type InvoiceDoc = {
  id: string; code?: string; name: string; partyId: string; branchId?: string; cart: InvoiceLine[]; disc: number; total: number;
  refId: string | null; sellerId: string | null; pay: number | null; paidAmount?: number; reason?: string; quoteId?: string;
  date: string; hour: number; createdAt: string;
  paymentParts?: Array<{ account: number; amount: number }>;
};
export type PurchaseOrderLine = { itemId: string; description: string; quantity: number; price: number; discount: number; discountType: "p" | "v"; tax: number; total: number };
export type PurchaseOrder = { id: string; code: string; partyId: string; branchId: string; date: string; lines: PurchaseOrderLine[]; subtotal: number; invoiceDiscount: number; invoiceDiscountType: "p" | "v"; total: number; notes: string; attachments: Array<{ name: string; type: string; size: number; dataUrl: string }>; status: "طلب شراء" | "أمر شراء"; createdAt: string };
export type SalesQuote = {
  id: string; code: string; partyId: string; branchId: string; cart: InvoiceLine[]; disc: number; total: number;
  date: string; validUntil?: string; notes?: string; status: "مفتوح" | "محول إلى فاتورة" | "ملغي"; invoiceRef?: string;
  createdAt: string; updatedAt?: string;
};
export type Voucher = { id: string; type: string; partyId: string; parts: number[]; note: string; date: string; allocations?: Array<{ invoiceId: string; amount: number }>; off?: boolean };
export type LedgerEntry = { id: string; a: AccountIndex; amount: number; date: string; text: string };
export type CheckRecord = {
  id: string; no: string; partyId: string; amount: number; due: string;
  status: "منتظر" | "تم الصرف" | "مرتد"; direction: "in" | "out";
};
export type BankMatch = { id: string; date: string; statement: number; book: number };
export type StockMovement = { id: string; date: string; type: string; itemId: string; branchId: string; quantity: number; unitCost: number; note: string };
export type PartyMovement = { id: string; date: string; partyId: string; type: string; amount: number; after: number };
export type ExpenseEntry = { id: string; date: string; kind: "مصروف" | "إيراد"; category: string; amount: number; account: AccountIndex; note: string; createdBy?: string };
export type StockMove = { id: string; name: string; text: string; date: string };
export type ShopUser = {
  id: string; n: string; user: string; branchId: string; phone: string; email: string;
  role: string; type?: "مستخدم" | "موظف"; off?: boolean;
};
export type Seller = { id: string; n: string; code: string; branchId: string; user: string; rate: number; off?: boolean };
export type StockCount = { branchId: string; start: Record<string, number>; counted: Record<string, number>; openedAt: string };
export type StockRequest = { id: string; createdBy?: string; branchId: string; type: "استلام" | "صرف"; source: string; note: string; date: string; lines: Array<{ itemId: string; quantity: number }>; status: "في انتظار الإذن" | "تمت" | "مرفوضة" };

export type FinanceAccount = { code: string; name: string; parent: string; branchId?: string; active: boolean };
export type JournalLine = { account: string; note: string; debit: number; credit: number; costCenterId?: string };
export type JournalEntry = { id: string; no: string; date: string; description: string; source: string; lines: JournalLine[]; total: number; status: "معلق" | "تمت" | "مرفوض"; createdAt: string };
export type FinanceTreasury = { id: string; name: string; code: string; type: "cash" | "bank"; branchId: string; receive: boolean; issue: boolean; active: boolean };
export type CostCenter = { id: string; code: string; name: string; active: boolean };
export type AccountingPeriod = { id: string; name: string; date: string; closedAt: string; closingEntryId?: string };

export type HRMSRecord = {
  id: string; employeeId?: string; status?: string; net?: number; month?: string; amount?: number;
  code?: string; username?: string; name?: string; nationalId?: string; phone?: string; email?: string;
  department?: string; jobTitle?: string; branchId?: string; hireDate?: string; contractType?: string; contractEnd?: string; basicSalary?: number;
  date?: string; checkIn?: string; checkOut?: string; lateMinutes?: number; type?: string; from?: string; to?: string; days?: number | string[]; reason?: string;
  basic?: number; allowances?: number; deductions?: number; installments?: number; monthly?: number; paid?: number;
  start?: string; end?: string; graceMinutes?: number; kind?: string; interviewDate?: string; stage?: string; score?: number; evaluator?: string; notes?: string;
  [key: string]: unknown;
};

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

export type ShopSnapshot = {
  version: number;
  name: string;
  balances: number[];
  week: number[];
  buy: number;
  exp: number;
  branches: Branch[];
  categories: string[];
  stockRequests: StockRequest[];
  items: ShopItem[];
  parties: Party[];
  docs: InvoiceDoc[];
  quotes: SalesQuote[];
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
  expenses: ExpenseEntry[];
  moves: StockMove[];
  notes: UserNote[];
  users: ShopUser[];
  sellers: Seller[];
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
  };
  systemSettings: {
    roles: Array<{ id: string; name: string; permissions: Record<string, { add: boolean; view: boolean; edit: boolean; delete: boolean; scope: "الكل" | "الخاص به فقط" }> }>;
    partnerLists: string[];
    productLists: string[];
    generalTemplates: Array<{ id: string; name: string; base: string; language?: string; paperSize?: string; orientation?: string }>;
    invoiceTemplates: Array<{ id: string; name: string; base: string; language?: string; paperSize?: string; orientation?: string }>;
    preferences?: Record<string, unknown>;
  };
  openedBranches: string[];
  counts: StockCount[];
  transactions: Array<{
    id: string; type: string; note: string; account: number; amount: number; createdAt: string;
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
    name: "REE لإدارة المحل",
    balances: [7200, 12500, 3300],
    week: [900, 1400, 1100, 2600, 700, 0, 1250],
    buy: 4300,
    exp: 650,
    branches: [
      { id: "branch-main", key: "main", n: "الفرع الرئيسي", primary: true },
      { id: "branch-2", key: "branch2", n: "الفرع الثاني" }
    ],
    categories: ["قرطاسية", "أدوات مكتبية"],
    stockRequests: [],
    items: [
      { id: "item-1", code: "1001", n: "كشكول 100 ورقة", bar: "6220001001", cat: "قرطاسية", unit: "قطعة", cost: 18, price: 25, min: 10, stock: { "branch-main": 40, "branch-2": 0 } },
      { id: "item-2", code: "1002", n: "قلم جاف أزرق", bar: "6220001002", cat: "أدوات مكتبية", unit: "قطعة", cost: 3, price: 5, min: 30, stock: { "branch-main": 200, "branch-2": 0 } },
      { id: "item-3", code: "1003", n: "آلة حاسبة", bar: "6220001003", cat: "أدوات مكتبية", unit: "قطعة", cost: 140, price: 180, min: 10, stock: { "branch-main": 8, "branch-2": 0 } }
    ],
    parties: [
      { id: "party-cash", n: "عميل نقدي", phone: "", c: 1, bal: 0 },
      { id: "party-client-1", n: "مكتبة النور", phone: "", c: 1, bal: 5400 },
      { id: "party-supplier-cash", n: "مورد نقدي", phone: "", c: 0, bal: 0 },
      { id: "party-supplier-1", n: "مصنع الأمل", phone: "", c: 0, bal: 3100 }
    ],
    docs: [],
    quotes: [],
    purchaseOrders: [],
    financeAccounts: [
      { code: "1", name: "الأصول", parent: "", active: true },
      { code: "11", name: "النقدية وما في حكمها", parent: "1", active: true },
      { code: "1101", name: "الخزنة الرئيسية", parent: "11", active: true },
      { code: "1102", name: "البنوك", parent: "11", active: true },
      { code: "1103", name: "المحافظ الإلكترونية", parent: "11", active: true },
      { code: "12", name: "المخزون والمدينون", parent: "1", active: true },
      { code: "1201", name: "المخزون", parent: "12", active: true },
      { code: "1202", name: "العملاء", parent: "12", active: true },
      { code: "2", name: "الخصوم", parent: "", active: true },
      { code: "21", name: "الموردون والالتزامات", parent: "2", active: true },
      { code: "2101", name: "الموردون", parent: "21", active: true },
      { code: "3", name: "حقوق الملكية", parent: "", active: true },
      { code: "31", name: "رأس المال", parent: "3", active: true },
      { code: "3101", name: "رأس المال المدفوع", parent: "31", active: true },
      { code: "4", name: "الإيرادات", parent: "", active: true },
      { code: "41", name: "إيرادات النشاط", parent: "4", active: true },
      { code: "4101", name: "مبيعات البضائع", parent: "41", active: true },
      { code: "5", name: "المصروفات", parent: "", active: true },
      { code: "51", name: "مصروفات التشغيل", parent: "5", active: true },
      { code: "5101", name: "مصروفات عامة", parent: "51", active: true }
    ],
    journalEntries: [],
    treasuries: [{ id: "treasury-main", name: "الخزنة الرئيسية", code: "1101", type: "cash", branchId: "branch-main", receive: true, issue: true, active: true }],
    costCenters: [],
    accountingPeriods: [],
    vouchers: [],
    ledger: [
      { id: "ledger-seed", a: 0, amount: 1250, date: today(), text: "فاتورة نقدية تجريبية" }
    ],
    checks: [],
    matches: [],
    stockLog: [],
    partyLog: [],
    expenses: [],
    moves: [],
    notes: [],
    users: [],
    sellers: [],
    hrms: { employees: [], attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [] },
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
    transactions: [
      { id: "demo-first", type: "بيع", note: "فاتورة نقدي", account: 0, amount: 1250, createdAt: nowIso() }
    ],
    receivables: 5400,
    payables: 3100,
    lowStockCount: 1
  };
}

export function normaliseSnapshot(value: Partial<ShopSnapshot> | null | undefined): ShopSnapshot {
  const input = value ? JSON.parse(JSON.stringify(value)) as Partial<ShopSnapshot> : undefined;
  const base = createDefaultSnapshot();
  if (!input) return base;
  const merged = { ...base, ...input } as ShopSnapshot;
  merged.balances = Array.isArray(input.balances) ? input.balances : base.balances;
  merged.week = Array.isArray(input.week) ? input.week : base.week;
  merged.branches = Array.isArray(input.branches) ? input.branches : base.branches;
  merged.items = Array.isArray(input.items) ? input.items : base.items;
  merged.categories = Array.isArray(input.categories) ? input.categories : Array.from(new Set(merged.items.map((item) => item.cat).filter(Boolean)));
  merged.stockRequests = Array.isArray(input.stockRequests) ? input.stockRequests : [];
  merged.parties = Array.isArray(input.parties) ? input.parties.map((party) => ({ ...party, contacts: Array.isArray(party.contacts) ? party.contacts : [], attachments: Array.isArray(party.attachments) ? party.attachments : [] })) : base.parties;
  merged.docs = Array.isArray(input.docs) ? input.docs : [];
  merged.quotes = Array.isArray(input.quotes) ? input.quotes : [];
  merged.financeAccounts = Array.isArray(input.financeAccounts) ? input.financeAccounts : base.financeAccounts;
  merged.journalEntries = Array.isArray(input.journalEntries) ? input.journalEntries : [];
  merged.treasuries = Array.isArray(input.treasuries) ? input.treasuries : base.treasuries;
  merged.costCenters = Array.isArray(input.costCenters) ? input.costCenters : [];
  merged.accountingPeriods = Array.isArray(input.accountingPeriods) ? input.accountingPeriods : [];
  merged.vouchers = Array.isArray(input.vouchers) ? input.vouchers : [];
  merged.ledger = Array.isArray(input.ledger) ? input.ledger : base.ledger;
  merged.checks = Array.isArray(input.checks) ? input.checks : [];
  merged.matches = Array.isArray(input.matches) ? input.matches : [];
  merged.stockLog = Array.isArray(input.stockLog) ? input.stockLog : [];
  merged.partyLog = Array.isArray(input.partyLog) ? input.partyLog : [];
  merged.expenses = Array.isArray(input.expenses) ? input.expenses : [];
  merged.moves = Array.isArray(input.moves) ? input.moves : [];
  merged.notes = Array.isArray(input.notes) ? input.notes : [];
  merged.users = Array.isArray(input.users) ? input.users : [];
  merged.sellers = Array.isArray(input.sellers) ? input.sellers : [];
  const emptyHrms = { employees: [], attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [] };
  merged.hrms = input.hrms && typeof input.hrms === "object" ? { ...emptyHrms, ...input.hrms } : emptyHrms;
  merged.systemSettings = input.systemSettings && typeof input.systemSettings === "object"
    ? { ...base.systemSettings, ...input.systemSettings,
        roles: Array.isArray(input.systemSettings.roles) ? [...input.systemSettings.roles, ...base.systemSettings.roles.filter((role) => !input.systemSettings!.roles!.some((existing) => existing.name === role.name))] : base.systemSettings.roles,
        partnerLists: Array.isArray(input.systemSettings.partnerLists) ? input.systemSettings.partnerLists : base.systemSettings.partnerLists,
        productLists: Array.isArray(input.systemSettings.productLists) ? input.systemSettings.productLists : base.systemSettings.productLists,
        generalTemplates: Array.isArray(input.systemSettings.generalTemplates) ? input.systemSettings.generalTemplates : base.systemSettings.generalTemplates,
        invoiceTemplates: Array.isArray(input.systemSettings.invoiceTemplates) ? input.systemSettings.invoiceTemplates : base.systemSettings.invoiceTemplates,
        preferences: input.systemSettings.preferences && typeof input.systemSettings.preferences === "object" ? input.systemSettings.preferences : {} }
    : base.systemSettings;
  merged.openedBranches = Array.isArray(input.openedBranches) ? input.openedBranches : [];
  merged.counts = Array.isArray(input.counts) ? input.counts : [];
  merged.transactions = Array.isArray(input.transactions) ? input.transactions : [];
  recalculate(merged);
  return merged;
}

function totalOf<T>(list: T[], selector: (value: T) => number): number {
  return list.reduce((sum, item) => sum + selector(item), 0);
}

function stockOf(item: ShopItem) {
  return Object.values(item.stock || {}).reduce((sum, value) => sum + Number(value || 0), 0);
}

function recalculate(state: ShopSnapshot) {
  state.receivables = totalOf(state.parties.filter((p) => p.c === 1 && !p.off), (p) => Math.max(Number(p.bal) || 0, 0));
  state.payables = totalOf(state.parties.filter((p) => p.c === 0 && !p.off), (p) => Math.max(Number(p.bal) || 0, 0));
  state.lowStockCount = state.items.filter((item) => !item.off && stockOf(item) < Number(item.min || 0)).length;
  return state;
}

function addTransaction(state: ShopSnapshot, operation: ShopOperation, type: string, note: string, account: number, amount: number) {
  state.transactions.unshift({
    id: operation.id,
    type,
    note,
    account,
    amount,
    createdAt: operation.createdAt || nowIso()
  });
  state.transactions = state.transactions.slice(0, 60);
}

function addLedger(state: ShopSnapshot, operation: ShopOperation, account: number, amount: number, text: string) {
  if (!amount) return;
  state.ledger.unshift({
    id: operation.id + "-ledger-" + account,
    a: account as AccountIndex,
    amount,
    date: today(),
    text
  });
}

function postHrmsLoanRepaymentJournal(
  state: ShopSnapshot,
  operation: ShopOperation,
  accountIndex: number,
  amount: number,
  description: string
) {
  const cashCode = ["1101", "1102", "1103"][accountIndex];
  if (!cashCode) throw new Error("حساب التحصيل غير صحيح.");
  const cashAccount = state.financeAccounts.find(account => account.code === cashCode);
  const loanAccount = state.financeAccounts.find(account => account.code === "1203");
  if (!cashAccount?.active || !loanAccount?.active) {
    throw new Error("حساب الخزينة أو حساب سلف الموظفين غير موجود أو موقوف.");
  }
  if (state.journalEntries.some(entry => entry.id === operation.id)) return;
  state.journalEntries.unshift({
    id: operation.id,
    no: "HR-R-" + operation.id.slice(0, 14),
    date: today(),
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

function postHrmsCashJournal(
  state: ShopSnapshot,
  operation: ShopOperation,
  accountIndex: number,
  amount: number,
  debitAccountCode: string,
  description: string
) {
  const cashCode = ["1101", "1102", "1103"][accountIndex];
  if (!cashCode) throw new Error("حساب الصرف غير صحيح.");
  const debitAccount = state.financeAccounts.find(account => account.code === debitAccountCode);
  const cashAccount = state.financeAccounts.find(account => account.code === cashCode);
  if (!debitAccount || !debitAccount.active || !cashAccount || !cashAccount.active) {
    throw new Error("حساب الصرف أو الحساب المقابل غير موجود أو موقوف في دليل الحسابات.");
  }
  if (state.journalEntries.some(entry => entry.id === operation.id)) return;
  const date = today();
  state.journalEntries.unshift({
    id: operation.id,
    no: "HR-" + operation.id.slice(0, 16),
    date,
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

type BusinessFinanceEntry = { kind: "مصروف" | "إيراد"; category: string; amount: number; account: AccountIndex; note: string; date: string };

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
  else if (systemKey === "pharmacy" && moduleKey === "module-03") { category = "مبيعات صيدلية"; amount = Object.prototype.hasOwnProperty.call(record, "paid") ? amountOf("paid") : amountOf("total"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-06") { category = "مشتريات صيدلية"; kind = "مصروف"; amount = amountOf("paid"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-07") { category = "استرداد مرتجع صيدلية"; kind = "مصروف"; amount = amountOf("refundAmount"); }
  else if (systemKey === "pharmacy" && moduleKey === "module-09") { category = "حركة خزينة الصيدلية"; kind = textOf("transactionType") === "صرف" ? "مصروف" : "إيراد"; amount = amountOf("amount"); }
  else if (systemKey === "gym" && moduleKey === "module-04") { category = "اشتراكات الجيم"; amount = Object.prototype.hasOwnProperty.call(record, "paid") ? amountOf("paid") : amountOf("amount"); }
  else if (systemKey === "gym" && moduleKey === "module-09") { category = "مبيعات وخدمات الجيم"; amount = amountOf("amount"); }
  else if (systemKey === "real-estate" && moduleKey === "module-05") { category = "تحصيل أقساط عقارية"; amount = amountOf("paid"); }
  else if (systemKey === "real-estate" && moduleKey === "module-08") { category = textOf("type") === "مصروف" ? "مصروفات عقارية" : "إيرادات عقارية"; kind = textOf("type") === "مصروف" ? "مصروف" : "إيراد"; amount = amountOf("amount"); }
  else if (systemKey === "computer-shop" && moduleKey === "module-06") { kind = textOf("transactionType") === "شراء" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مشتريات محل الكمبيوتر" : "مبيعات محل الكمبيوتر"; amount = Object.prototype.hasOwnProperty.call(record, "paid") ? amountOf("paid") : amountOf("total") || amountOf("quantity") * amountOf("unitPrice"); }
  else if (systemKey === "law-office" && moduleKey === "module-09") { kind = textOf("type") === "مصروف" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مصروفات مكتب المحاماة" : "أتعاب مكتب المحاماة"; amount = amountOf("paid"); }
  else if (systemKey === "spare-parts" && moduleKey === "module-07") { kind = textOf("transactionType") === "شراء" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مشتريات قطع الغيار" : "مبيعات قطع الغيار"; amount = Object.prototype.hasOwnProperty.call(record, "paid") ? amountOf("paid") : amountOf("total") || amountOf("quantity") * amountOf("unitPrice"); }
  else if (systemKey === "salon" && moduleKey === "module-09") { kind = textOf("type") === "مصروف" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "مصروفات الصالون" : "مبيعات الصالون"; amount = amountOf("amount"); }
  else if (systemKey === "flight-booking" && moduleKey === "module-07") { kind = textOf("type") === "استرداد" ? "مصروف" : "إيراد"; category = kind === "مصروف" ? "استردادات حجوزات الطيران" : "تحصيل وعمولات الطيران"; amount = amountOf("amount"); }
  else if (systemKey === "driving-school" && moduleKey === "module-09") { category = "رسوم مدرسة القيادة"; amount = amountOf("paid"); }

  if (!category || !Number.isFinite(amount) || amount <= 0) return null;
  return { kind, category, amount: Math.round(amount * 100) / 100, account, note, date };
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
  if (state.accountingPeriods.some((period) => entry.date <= period.date)) throw new Error("لا يمكن تسجيل حركة داخل فترة محاسبية مغلقة.");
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
  state.transactions.unshift({ id: financeId, type: entry.kind, note: entry.category + (entry.note ? " · " + entry.note : ""), account: entry.account, amount: entry.amount, createdAt: nowIso() });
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
  state.transactions = state.transactions.slice(0, 60);
}

function addStockMovement(state: ShopSnapshot, operation: ShopOperation, item: ShopItem, branchId: string, quantity: number, type: string, note = "") {
  if (!quantity) return;
  state.stockLog.unshift({
    id: operation.id + "-stock-" + state.stockLog.length,
    date: today(),
    type,
    itemId: item.id,
    branchId,
    quantity,
    unitCost: Number(item.cost) || 0,
    note
  });
}

function addPartyMovement(state: ShopSnapshot, operation: ShopOperation, party: Party, amount: number, type: string) {
  if (!amount) return;
  state.partyLog.unshift({
    id: operation.id + "-party",
    date: today(),
    partyId: party.id,
    type,
    amount,
    after: party.bal
  });
}

function requirePositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(label + " يجب أن يكون أكبر من صفر.");
}

function findItem(state: ShopSnapshot, id: string) {
  const item = state.items.find((entry) => entry.id === id && !entry.off);
  if (!item) throw new Error("الصنف غير موجود أو موقوف.");
  return item;
}

function findParty(state: ShopSnapshot, id: string, kind?: 0 | 1) {
  const party = state.parties.find((entry) => entry.id === id && !entry.off);
  if (!party || (kind !== undefined && party.c !== kind)) throw new Error("الحساب غير موجود أو نوعه غير صحيح.");
  return party;
}

export function applyShopOperation(source: ShopSnapshot, operation: ShopOperation): ShopSnapshot {
  const state = normaliseSnapshot(source);
  const payload = operation.payload || {};
  const opDate = operation.createdAt || nowIso();

  if (operation.type === "rename") {
    const name = String(payload.name ?? operation.name ?? "").trim().slice(0, 80);
    if (!name) throw new Error("اسم المنصة مطلوب.");
    state.name = name;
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
    addLedger(state, operation, account, operation.type === "sale" ? amount : -amount, String(operation.note || operation.type));
    addTransaction(state, operation, operation.type === "sale" ? "بيع" : operation.type === "purchase" ? "شراء" : "مصروف", String(operation.note || ""), account, amount);
    return recalculate(state);
  }

  switch (operation.type) {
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
      if (state.accountingPeriods.some((p) => date <= p.date)) throw new Error("لا يمكن التسجيل داخل فترة محاسبية مغلقة.");
      const lines = input.lines.map((line) => {
        const account = String(line.account || "");
        if (!state.financeAccounts.some((a) => a.code === account && a.active && !state.financeAccounts.some((child) => child.parent === account && child.active))) throw new Error("اختر حسابًا نشطًا تفصيليًا لكل سطر.");
        const debit = Number(line.debit), credit = Number(line.credit);
        if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0 || ((debit > 0) === (credit > 0))) throw new Error("كل سطر يجب أن يحتوي مدينًا أو دائنًا فقط.");
        const costCenterId = String(line.costCenterId || "");
        if (costCenterId && !state.costCenters.some((center) => center.id === costCenterId && center.active)) throw new Error("مركز التكلفة غير صحيح.");
        return { account, note: String(line.note || ""), debit: Math.round(debit * 100) / 100, credit: Math.round(credit * 100) / 100, costCenterId: costCenterId || undefined };
      });
      const debitTotal = totalOf(lines, (line) => line.debit), creditTotal = totalOf(lines, (line) => line.credit);
      if (debitTotal <= 0 || Math.abs(debitTotal - creditTotal) > 0.001) throw new Error("القيد غير متزن: إجمالي المدين يجب أن يساوي إجمالي الدائن.");
      const no = String(input.no || "").trim() || ("JE-" + String(state.journalEntries.length + 1).padStart(6, "0"));
      if (state.journalEntries.some((entry) => entry.no === no && entry.id !== input.id)) throw new Error("رقم القيد مستخدم بالفعل.");
      const entry: JournalEntry = { id: String(input.id || operation.id), no, date, description: String(input.description || ""), source: String(input.source || "يدوي"), lines, total: debitTotal, status: input.status === "معلق" ? "معلق" : "تمت", createdAt: input.createdAt || opDate };
      const index = state.journalEntries.findIndex((existing) => existing.id === entry.id);
      if (index >= 0) break; // Idempotent replay: never apply the same journal twice.
      const cashAccounts: Record<string, number> = { "1101": 0, "1102": 1, "1103": 2 };
      const cashDeltas = new Map<number, number>();
      for (const line of lines) {
        const cashIndex = cashAccounts[line.account];
        if (cashIndex !== undefined) cashDeltas.set(cashIndex, (cashDeltas.get(cashIndex) || 0) + line.debit - line.credit);
      }
      for (const [cashIndex, delta] of cashDeltas) {
        if (state.balances[cashIndex] + delta < 0) throw new Error("رصيد " + ["الخزنة", "البنك", "المحفظة"][cashIndex] + " لا يكفي لترحيل القيد.");
      }
      state.journalEntries.unshift(entry);
      for (const [cashIndex, delta] of cashDeltas) {
        state.balances[cashIndex] += delta;
        if (delta) state.ledger.unshift({ id: operation.id + "-finance-" + cashIndex, a: cashIndex as AccountIndex, amount: delta, date, text: "قيد " + no + (entry.description ? " · " + entry.description : "") });
      }
      break;
    }
    case "finance.entry.status": {
      const entry = state.journalEntries.find((x) => x.id === String(payload.entryId));
      if (!entry || entry.status !== "معلق") throw new Error("القيد غير موجود أو تمت معالجته.");
      if (payload.status !== "تمت" && payload.status !== "مرفوض") throw new Error("حالة الاعتماد غير صحيحة.");
      if (payload.status === "تمت" && state.accountingPeriods.some((p) => entry.date <= p.date)) throw new Error("تاريخ القيد داخل فترة مغلقة.");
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
      break;
    }
    case "finance.treasury.save": {
      const input = payload.treasury as FinanceTreasury;
      if (!input || !String(input.name || "").trim()) throw new Error("اسم الخزنة مطلوب.");
      if (!state.financeAccounts.some((a) => a.code === String(input.code) && a.active && !state.financeAccounts.some((child) => child.parent === a.code && child.active))) throw new Error("اربط الخزنة بحساب تفصيلي نشط.");
      if (!state.branches.some((b) => b.id === input.branchId && !b.off)) throw new Error("اختر فرعًا نشطًا.");
      const clean = { ...input, id: String(input.id || operation.id), name: String(input.name).trim(), type: input.type === "bank" ? "bank" as const : "cash" as const, receive: Boolean(input.receive), issue: Boolean(input.issue), active: input.active !== false };
      const index = state.treasuries.findIndex((t) => t.id === clean.id);
      if (index >= 0) state.treasuries[index] = clean; else state.treasuries.unshift(clean);
      break;
    }
    case "finance.center.save": {
      const input = payload.center as CostCenter;
      if (!input || !String(input.code || "").trim() || !String(input.name || "").trim()) throw new Error("كود واسم مركز التكلفة مطلوبان.");
      if (state.costCenters.some((c) => c.code === input.code && c.id !== input.id)) throw new Error("كود مركز التكلفة مستخدم بالفعل.");
      const clean = { ...input, id: String(input.id || operation.id), code: String(input.code).trim(), name: String(input.name).trim(), active: input.active !== false };
      const index = state.costCenters.findIndex((c) => c.id === clean.id);
      if (index >= 0) state.costCenters[index] = clean; else state.costCenters.unshift(clean);
      break;
    }
    case "finance.period.close": {
      const name = String(payload.name || "").trim(), date = String(payload.date || "");
      if (!name || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) throw new Error("اسم وتاريخ الفترة مطلوبان.");
      if (state.accountingPeriods.some((p) => p.date === date || p.date > date)) throw new Error("تاريخ الإقفال يجب أن يكون بعد آخر فترة مغلقة.");
      if (state.journalEntries.some((entry) => entry.status === "معلق" && entry.date <= date)) throw new Error("اعتمد أو ارفض القيود المعلقة قبل إقفال الفترة.");
      const period = { id: operation.id, name, date, closedAt: opDate };
      state.accountingPeriods.unshift(period);
      break;
    }
    case "purchaseOrder.save": {
      const input = payload.purchaseOrder as PurchaseOrder;
      if (!input || !Array.isArray(input.lines) || !input.lines.length) throw new Error("أضف صنفًا واحدًا على الأقل لطلب الشراء.");
      const supplier = findParty(state, input.partyId, 0);
      const branchId = String(input.branchId || "");
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("اختر مستودعًا نشطًا.");
      let subtotal = 0;
      const lines = input.lines.map((line) => {
        const item = findItem(state, String(line.itemId));
        const quantity = Number(line.quantity), price = Number(line.price), discount = Number(line.discount || 0);
        const tax = Number(line.tax || 0);
        requirePositive(quantity, "الكمية");
        if (!Number.isFinite(price) || price < 0) throw new Error("سعر الصنف غير صحيح.");
        if (!Number.isFinite(discount) || discount < 0 || ![0, 14].includes(tax)) throw new Error("الخصم أو الضريبة غير صحيحين.");
        const gross = quantity * price;
        const lineDiscount = line.discountType === "p" ? gross * discount / 100 : discount;
        if (lineDiscount > gross) throw new Error("خصم البند لا يمكن أن يتجاوز قيمته.");
        const total = Math.round((gross - lineDiscount) * (1 + tax / 100) * 100) / 100;
        subtotal += total;
        return { itemId: item.id, description: String(line.description || item.n), quantity, price, discount, discountType: line.discountType === "p" ? "p" as const : "v" as const, tax, total };
      });
      const invoiceDiscount = Number(input.invoiceDiscount || 0);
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
      if (state.purchaseOrders.some((entry) => entry.id !== input.id && entry.code === code)) throw new Error("رقم طلب الشراء مستخدم بالفعل.");
      const clean: PurchaseOrder = {
        ...input, id: String(input.id || operation.id), code,
        partyId: supplier.id, branchId, date: String(input.date || today()), lines,
        subtotal: Math.round(subtotal * 100) / 100,
        invoiceDiscount, invoiceDiscountType: input.invoiceDiscountType === "p" ? "p" : "v",
        total: Math.round((subtotal - invoiceDiscountValue) * 100) / 100,
        notes: String(input.notes || ""),
        attachments,
        status: input.status === "أمر شراء" ? "أمر شراء" : "طلب شراء",
        createdAt: input.createdAt || opDate
      };
      const index = state.purchaseOrders.findIndex((entry) => entry.id === clean.id);
      if (index >= 0) state.purchaseOrders[index] = clean;
      else state.purchaseOrders.unshift(clean);
      break;
    }
    case "item.save": {
      const item = payload.item as ShopItem;
      if (!item || !String(item.n || "").trim()) throw new Error("اسم الصنف مطلوب.");
      if (state.items.some((x) => x.id !== item.id && (x.code === item.code || x.bar === item.bar))) {
        throw new Error("الكود أو الباركود مسجل من قبل.");
      }
      const clean: ShopItem = {
        ...item,
        id: String(item.id || operation.id),
        code: String(item.code || "").trim(),
        n: String(item.n).trim(),
        bar: String(item.bar || "").trim(),
        cat: String(item.cat || ""),
        unit: String(item.unit || "قطعة"),
        cost: Number(item.cost) || 0,
        price: Number(item.price) || 0,
        min: Number(item.min) || 0,
        stock: item.stock || Object.fromEntries(state.branches.map((b) => [b.id, 0]))
      };
      const index = state.items.findIndex((x) => x.id === clean.id);
      if (index >= 0) state.items[index] = clean;
      else state.items.push(clean);
      break;
    }
    case "item.toggle": {
      const item = state.items.find((x) => x.id === String(payload.itemId));
      if (!item) throw new Error("الصنف غير موجود.");
      item.off = Boolean(payload.off);
      break;
    }
    case "business.record.save": {
      const systemKey = String(payload.systemKey || "");
      const moduleKey = String(payload.moduleKey || "");
      const record = payload.record as Record<string, unknown>;
      if (!/^[a-z0-9-]{2,64}$/.test(systemKey) || !/^[a-z0-9-]{2,64}$/.test(moduleKey) || !record || !String(record.id || "")) {
        throw new Error("بيانات سجل النظام المتخصص غير صحيحة.");
      }
      const preferences = state.systemSettings.preferences || {};
      const current = preferences.businessSystems && typeof preferences.businessSystems === "object"
        ? preferences.businessSystems as Record<string, Record<string, Array<Record<string, unknown>>>>
        : {};
      const system = current[systemKey] || {};
      const rows = Array.isArray(system[moduleKey]) ? [...system[moduleKey]] : [];
      const index = rows.findIndex((row) => String(row.id) === String(record.id));
      const previousRecord = index >= 0 ? rows[index] : null;
      const uniqueFields: Record<string, string[]> = {
        "clinic:module-02": ["patientNo"],
        "pharmacy:module-02": ["code", "barcode"],
        "gym:module-02": ["memberNo"],
        "real-estate:module-02": ["propertyCode"],
        "real-estate:module-04": ["contractNo"],
        "computer-shop:module-02": ["code", "serial"],
        "computer-shop:module-06": ["invoiceNo"],
        "law-office:module-02": ["clientNo"],
        "law-office:module-03": ["caseNo"],
        "spare-parts:module-02": ["code", "partNo"],
        "spare-parts:module-07": ["invoiceNo"],
        "salon:module-02": ["clientNo"],
        "salon:module-03": ["bookingNo"],
        "flight-booking:module-02": ["passengerNo"],
        "flight-booking:module-04": ["bookingNo", "pnr"],
        "flight-booking:module-05": ["ticketNo"],
        "driving-school:module-02": ["traineeNo"],
        "driving-school:module-04": ["plateNo"]
      };
      for (const field of uniqueFields[systemKey + ":" + moduleKey] || []) {
        const value = String(record[field] || "").trim().toLowerCase();
        if (!value) continue;
        if (rows.some(row => String(row.id) !== String(record.id) && String(row[field] || "").trim().toLowerCase() === value)) {
          throw new Error("القيمة " + field + " مسجلة بالفعل في هذا القسم.");
        }
      }

      const timeMinutes = (value: unknown) => {
        const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
        return match ? Number(match[1]) * 60 + Number(match[2]) : null;
      };
      const overlaps = (startA: number | null, endA: number | null, startB: number | null, endB: number | null) =>
        startA !== null && endA !== null && startB !== null && endB !== null && startA < endB && startB < endA;

      const bookingConflicts: Record<string, { fields: string[]; message: string }> = {
        "clinic:module-04": { fields: ["doctor", "date", "time"], message: "لدى الطبيب موعد آخر في نفس الوقت." },
        "gym:module-05": { fields: ["memberNo", "date"], message: "تم تسجيل حضور هذا العضو في هذا اليوم بالفعل." },
        "law-office:module-05": { fields: ["caseNo", "sessionDate", "sessionTime"], message: "تم تسجيل جلسة لهذه القضية في نفس الموعد." }
      };
      const bookingRule = bookingConflicts[systemKey + ":" + moduleKey];
      if (bookingRule && bookingRule.fields.every((field) => String(record[field] ?? "").trim())) {
        const duplicate = rows.find((row) => String(row.id) !== String(record.id) &&
          bookingRule.fields.every((field) => String(row[field] ?? "").trim() === String(record[field] ?? "").trim()));
        if (duplicate) throw new Error(bookingRule.message);
      }

      if (systemKey === "driving-school" && moduleKey === "module-05") {
        const date = String(record.lessonDate || "");
        const start = timeMinutes(record.startTime);
        const end = timeMinutes(record.endTime);
        if (!date || start === null || end === null || end <= start) throw new Error("حدد تاريخ الدرس ووقت بداية ونهاية صحيحين.");
        const duplicate = rows.find(row => {
          if (String(row.id) === String(record.id) || String(row.lessonDate || "") !== date) return false;
          const sameInstructor = String(record.instructor || "").trim() &&
            String(row.instructor || "").trim() === String(record.instructor || "").trim();
          const sameVehicle = String(record.vehicle || "").trim() &&
            String(row.vehicle || "").trim() === String(record.vehicle || "").trim();
          return Boolean(sameInstructor || sameVehicle) && overlaps(
            start, end, timeMinutes(row.startTime), timeMinutes(row.endTime)
          );
        });
        if (duplicate) throw new Error("موعد الدرس يتداخل مع حجز آخر للمدرب أو المركبة.");
      }

      if (systemKey === "real-estate" && moduleKey === "module-04") {
        const property = String(record.property || "").trim().toLowerCase();
        const unit = String(record.unit || "").trim().toLowerCase();
        const startDate = String(record.startDate || "");
        const endDate = String(record.endDate || "9999-12-31");
        if (!property || !unit || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
            (record.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(record.endDate))) || endDate < startDate) {
          throw new Error("أدخل العقار والوحدة وتواريخ عقد صحيحة.");
        }
        const overlap = rows.some(row => {
          if (String(row.id) === String(record.id) ||
              String(row.property || "").trim().toLowerCase() !== property ||
              String(row.unit || "").trim().toLowerCase() !== unit) return false;
          const oldStart = String(row.startDate || "");
          const oldEnd = String(row.endDate || "9999-12-31");
          return Boolean(oldStart && oldStart <= endDate && startDate <= oldEnd);
        });
        if (overlap) throw new Error("توجد بالفعل مدة عقد متداخلة للعقار والوحدة المحددين.");
      }

      if (systemKey === "real-estate" && moduleKey === "module-04" && previousRecord) {
        const oldContractNo = String(previousRecord.contractNo || "").trim();
        const nextContractNo = String(record.contractNo || "").trim();
        const installments = Array.isArray(system["module-05"]) ? system["module-05"] : [];
        const linkedInstallments = installments.filter(row => String(row.contractNo || "").trim() === oldContractNo);
        if (linkedInstallments.length && nextContractNo !== oldContractNo) {
          throw new Error("لا يمكن تغيير رقم عقد له أقساط مسجلة.");
        }
        const scheduledTotal = linkedInstallments.reduce((sum, row) => sum + Number(row.amount || 0), 0);
        const paidTotal = linkedInstallments.reduce((sum, row) => sum + Number(row.paid || 0), 0);
        const updatedContractAmount = Number(record.amount || 0);
        if (!Number.isFinite(updatedContractAmount) || updatedContractAmount <= 0 ||
            scheduledTotal > updatedContractAmount + 0.001 || paidTotal > updatedContractAmount + 0.001) {
          throw new Error("لا يمكن تقليل قيمة العقد عن إجمالي الأقساط أو المدفوعات المسجلة.");
        }
      }

      if (systemKey === "real-estate" && moduleKey === "module-05") {
        const contractNo = String(record.contractNo || "").trim();
        const amount = Number(record.amount);
        const paid = Number(record.paid || 0);
        const contracts = Array.isArray(system["module-04"]) ? system["module-04"] : [];
        const contract = contracts.find(row => String(row.contractNo || "").trim() === contractNo);
        if (!contract) throw new Error("رقم العقد غير موجود في عقود العقارات.");
        if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(paid) || paid < 0 || paid > amount) {
          throw new Error("قيمة القسط والمبلغ المدفوع غير صحيحين.");
        }
        const previousPayments = rows.filter(row => String(row.id) !== String(record.id) &&
          String(row.contractNo || "").trim() === contractNo);
        const scheduledTotal = previousPayments.reduce((sum, row) => sum + Number(row.amount || 0), 0) + amount;
        const paidTotal = previousPayments.reduce((sum, row) => sum + Number(row.paid || 0), 0) + paid;
        if (scheduledTotal > Number(contract.amount || 0) + 0.001 || paidTotal > Number(contract.amount || 0) + 0.001) {
          throw new Error("إجمالي الأقساط أو المدفوعات يتجاوز قيمة العقد.");
        }
      }

      if (systemKey === "flight-booking" && moduleKey === "module-04" && previousRecord) {
        const oldBookingNo = String(previousRecord.bookingNo || "").trim();
        const nextBookingNo = String(record.bookingNo || "").trim();
        const tickets = Array.isArray(system["module-05"]) ? system["module-05"] : [];
        const transactions = Array.isArray(system["module-07"]) ? system["module-07"] : [];
        const linkedTickets = tickets.some(row => String(row.bookingNo || "").trim() === oldBookingNo);
        const linkedTransactions = transactions.some(row => String(row.bookingNo || "").trim() === oldBookingNo);
        if ((linkedTickets || linkedTransactions) && oldBookingNo !== nextBookingNo) {
          throw new Error("لا يمكن تغيير رقم حجز مرتبط بتذاكر أو حركات مالية.");
        }
        if (record.status === "ملغي" && linkedTickets) {
          throw new Error("لا يمكن إلغاء حجز له تذاكر صادرة. عالج التذاكر أولًا.");
        }
      }

      if (systemKey === "flight-booking" && (moduleKey === "module-05" || moduleKey === "module-07")) {
        const bookingNo = String(record.bookingNo || "").trim();
        const bookings = Array.isArray(system["module-04"]) ? system["module-04"] : [];
        const booking = bookings.find(row => String(row.bookingNo || "").trim() === bookingNo);
        if (!booking) throw new Error("رقم الحجز غير موجود في حجوزات الطيران.");
        if (booking.status === "ملغي" && moduleKey === "module-05") throw new Error("لا يمكن إصدار تذكرة لحجز ملغي.");
      }

      if (systemKey === "flight-booking" && moduleKey === "module-07") {
        const transactionType = String(record.type || "");
        const amount = Number(record.amount);
        const bookingNo = String(record.bookingNo || "").trim();
        if (!["تحصيل", "استرداد", "عمولة"].includes(transactionType) || !Number.isFinite(amount) || amount <= 0) {
          throw new Error("نوع أو مبلغ حركة حجز الطيران غير صحيح.");
        }
        const previousTransactions = rows.filter(row => String(row.id) !== String(record.id) &&
          String(row.bookingNo || "").trim() === bookingNo);
        const collected = previousTransactions.filter(row => row.type === "تحصيل")
          .reduce((sum, row) => sum + Number(row.amount || 0), 0) +
          (transactionType === "تحصيل" ? amount : 0);
        const refunded = previousTransactions.filter(row => row.type === "استرداد")
          .reduce((sum, row) => sum + Number(row.amount || 0), 0) +
          (transactionType === "استرداد" ? amount : 0);
        if (refunded > collected + 0.001) {
          throw new Error("قيمة استردادات الطيران تتجاوز المبالغ المحصلة من الحجز.");
        }
      }

      if (systemKey === "salon" && moduleKey === "module-03") {
        const date = String(record.date || "");
        const start = timeMinutes(record.time);
        const serviceName = String(record.service || "").trim();
        const service = (Array.isArray(system["module-05"]) ? system["module-05"] : [])
          .find(row => String(row.name || "").trim() === serviceName);
        const duration = Number(service?.duration || 0);
        if (!date || start === null || duration <= 0) throw new Error("اختر خدمة لها مدة محددة وأدخل تاريخًا ووقتًا صحيحين.");
        const end = start + duration;
        const cancelled = String(record.status || "") === "ملغي";
        if (!cancelled) {
          const duplicate = rows.find(row => {
            if (String(row.id) === String(record.id) || String(row.date || "") !== date ||
                String(row.status || "") === "ملغي" ||
                String(row.employee || "").trim() !== String(record.employee || "").trim()) return false;
            const rowStart = timeMinutes(row.time);
            const rowService = (Array.isArray(system["module-05"]) ? system["module-05"] : [])
              .find(item => String(item.name || "").trim() === String(row.service || "").trim());
            const rowDuration = Number(rowService?.duration || 0);
            return overlaps(start, end, rowStart, rowStart === null ? null : rowStart + rowDuration);
          });
          if (duplicate) throw new Error("مدة الحجز تتداخل مع موعد آخر للحلاق.");
        }
      }
      const stockModuleKey = systemKey === "pharmacy" ? "module-04" : (systemKey === "computer-shop" || systemKey === "spare-parts") ? "module-05" : "";
      const saleModuleKey = systemKey === "pharmacy" ? "module-03" : systemKey === "computer-shop" ? "module-06" : systemKey === "spare-parts" ? "module-07" : "";
      const purchaseModuleKey = systemKey === "pharmacy" ? "module-06" : "";
      const returnModuleKey = systemKey === "pharmacy" ? "module-07" : "";
      const stockRows = stockModuleKey && Array.isArray(system[stockModuleKey]) ? [...system[stockModuleKey]] : [];
      if (systemKey === "pharmacy" && moduleKey === "module-03" && previousRecord) {
        const oldInvoiceNo = String(previousRecord.invoiceNo || "").trim();
        const oldItemCode = String(previousRecord.itemCode || "").trim();
        const linkedReturns = (Array.isArray(system["module-07"]) ? system["module-07"] : []).filter((row) =>
          String(row.originalInvoice || "").trim() === oldInvoiceNo || String(row.originalInvoice || "").trim() === String(previousRecord.id || "")
        );
        if (linkedReturns.length) {
          const returnedQuantity = linkedReturns
            .filter((row) => String(row.itemCode || "").trim() === oldItemCode)
            .reduce((sum, row) => sum + Number(row.quantity || 0), 0);
          if (String(record.invoiceNo || "").trim() !== oldInvoiceNo ||
              String(record.itemCode || "").trim() !== oldItemCode ||
              Number(record.quantity || 0) < returnedQuantity) {
            throw new Error("لا يمكن تغيير بيانات فاتورة بيع مرتبطة بمرتجعات مسجلة إلا بعد معالجة المرتجعات أولًا.");
          }
        }
      }
      if (systemKey === "pharmacy" && moduleKey === "module-07") {
        const originalInvoice = String(record.originalInvoice || "").trim();
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity);
        const sales = Array.isArray(system["module-03"]) ? system["module-03"] : [];
        const sourceSale = sales.find((sale) =>
          String(sale.invoiceNo || "").trim() === originalInvoice || String(sale.id || "") === originalInvoice
        );
        if (!sourceSale) throw new Error("فاتورة البيع الأصلية غير موجودة في سجلات الصيدلية.");
        if (!itemCode || itemCode !== String(sourceSale.itemCode || "").trim() || !Number.isFinite(quantity) || quantity <= 0) {
          throw new Error("كود الدواء أو كمية المرتجع لا تطابق الفاتورة الأصلية.");
        }
        const alreadyReturned = rows
          .filter((row) => String(row.id) !== String(record.id) && String(row.originalInvoice || "").trim() === originalInvoice && String(row.itemCode || "").trim() === itemCode)
          .reduce((sum, row) => sum + Number(row.quantity || 0), 0);
        const soldQuantity = Number(sourceSale.quantity || 0);
        if (alreadyReturned + quantity > soldQuantity) throw new Error("كمية المرتجع تتجاوز الكمية المباعة المتبقية في الفاتورة الأصلية.");
      }
      const matchesItemCode = (item: Record<string, unknown>, itemCode: string) =>
        [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode);
      const adjustStock = (itemCode: string, delta: number) => {
        const stockIndex = stockRows.findIndex((item) => matchesItemCode(item, itemCode));
        if (stockIndex < 0) throw new Error("الصنف غير موجود في المخزون. أضف الصنف للمخزون أولًا.");
        const currentQuantity = Number(stockRows[stockIndex].quantity || 0);
        const nextQuantity = currentQuantity + delta;
        if (nextQuantity < 0) throw new Error("الكمية المتاحة في المخزون لا تكفي لإتمام البيع.");
        stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: nextQuantity };
      };
      const findAllocationBatch = (allocation: Record<string, unknown>, fallbackCode: string) => stockRows.findIndex((item) => {
        const id = String(allocation.stockId || "");
        if (id && String(item.id || "") === id) return true;
        const code = String(allocation.itemCode || fallbackCode || "").trim();
        const batchNo = String(allocation.batchNo || "").trim();
        return matchesItemCode(item, code) && (!batchNo || String(item.batchNo || "").trim() === batchNo);
      });
      const adjustAllocation = (allocation: Record<string, unknown>, fallbackCode: string, direction: 1 | -1) => {
        const stockIndex = findAllocationBatch(allocation, fallbackCode);
        const quantity = Number(allocation.quantity || 0);
        if (stockIndex < 0 || !Number.isFinite(quantity) || quantity <= 0) throw new Error("تعذر تحديد تشغيلة المخزون المرتبطة بالحركة.");
        const nextQuantity = Number(stockRows[stockIndex].quantity || 0) + direction * quantity;
        if (nextQuantity < 0) throw new Error("الرصيد المتاح في التشغيلة لا يكفي لعكس الحركة.");
        stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: nextQuantity };
      };
      const allocatePharmacySale = (itemCode: string, quantity: number, batchNo: string) => {
        const todayDate = today();
        const candidates = stockRows.map((item, index) => ({ item, index }))
          .filter(({ item }) => matchesItemCode(item, itemCode) &&
            Number(item.quantity || 0) > 0 &&
            (!item.expiry || String(item.expiry) >= todayDate) &&
            (!batchNo || String(item.batchNo || "").trim() === batchNo))
          .sort((a, b) => {
            const expiryA = String(a.item.expiry || "9999-12-31");
            const expiryB = String(b.item.expiry || "9999-12-31");
            return expiryA.localeCompare(expiryB) || String(a.item.batchNo || "").localeCompare(String(b.item.batchNo || ""));
          });
        let remaining = quantity;
        const allocations: Array<{ stockId: string; itemCode: string; batchNo: string; quantity: number }> = [];
        for (const candidate of candidates) {
          if (remaining <= 0) break;
          const available = Number(stockRows[candidate.index].quantity || 0);
          const take = Math.min(available, remaining);
          if (take <= 0) continue;
          stockRows[candidate.index] = { ...stockRows[candidate.index], quantity: available - take };
          allocations.push({
            stockId: String(stockRows[candidate.index].id || ""),
            itemCode,
            batchNo: String(stockRows[candidate.index].batchNo || ""),
            quantity: take
          });
          remaining -= take;
        }
        if (remaining > 0) throw new Error(batchNo
          ? "الكمية المتاحة في التشغيلة المحددة لا تكفي أو أن صلاحيتها منتهية."
          : "المخزون الصالح للبيع لا يكفي لهذه الكمية.");
        return allocations;
      };

      if (systemKey === "pharmacy" && moduleKey === "module-03") {
        if (previousRecord) {
          const oldCode = String(previousRecord.itemCode || "");
          const oldAllocations = Array.isArray(previousRecord.batchAllocations) ? previousRecord.batchAllocations as Array<Record<string, unknown>> : [];
          if (oldAllocations.length) oldAllocations.forEach((allocation) => adjustAllocation(allocation, oldCode, 1));
          else if (oldCode && Number(previousRecord.quantity || 0) > 0) adjustStock(oldCode, Number(previousRecord.quantity || 0));
        }
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity || 0);
        if (!itemCode || !Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كود الدواء وكمية بيع صحيحة.");
        record.batchAllocations = allocatePharmacySale(itemCode, quantity, String(record.batchNo || "").trim());
      } else if (systemKey === "pharmacy" && moduleKey === "module-06") {
        const itemCode = String(record.itemCode || "").trim();
        const batchNo = String(record.batchNo || "").trim();
        const expiry = String(record.expiry || "").trim();
        const quantity = Number(record.quantity || 0);
        const unitCost = Number(record.unitCost || 0);
        if (!itemCode || !batchNo || !expiry || expiry < today() || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
          throw new Error("أدخل كود الدواء ورقم التشغيلة وتاريخ صلاحية مستقبلي وكمية وتكلفة صحيحة.");
        }
        if (previousRecord) {
          const oldCode = String(previousRecord.itemCode || "");
          const oldQuantity = Number(previousRecord.quantity || 0);
          const oldBatchNo = String(previousRecord.batchNo || "").trim();
          const oldBatchId = String(previousRecord.stockBatchId || "");
          const oldIndex = stockRows.findIndex((item) => oldBatchId
            ? String(item.id || "") === oldBatchId
            : matchesItemCode(item, oldCode) && String(item.batchNo || "").trim() === oldBatchNo);
          if (oldIndex < 0) throw new Error("التشغيلة المرتبطة بفاتورة الشراء غير موجودة.");
          const oldBatch = stockRows[oldIndex];
          const received = Number(oldBatch.receivedTotal ?? oldBatch.quantity ?? 0);
          const available = Number(oldBatch.quantity || 0);
          const soldOrIssued = Math.max(0, received - available);
          const nextReceived = received - oldQuantity;
          if (nextReceived < soldOrIssued) throw new Error("لا يمكن تقليل كمية الشراء لأن جزءًا من التشغيلة تم صرفه أو بيعه.");
          stockRows[oldIndex] = { ...oldBatch, receivedTotal: nextReceived, quantity: nextReceived - soldOrIssued };
        }
        let batchIndex = stockRows.findIndex((item) =>
          matchesItemCode(item, itemCode) &&
          String(item.batchNo || "").trim() === batchNo &&
          String(item.expiry || "").trim() === expiry
        );
        if (batchIndex >= 0) {
          const batch = stockRows[batchIndex];
          const received = Number(batch.receivedTotal ?? batch.quantity ?? 0);
          const available = Number(batch.quantity || 0);
          const nextReceived = received + quantity;
          stockRows[batchIndex] = {
            ...batch, quantity: available + quantity, receivedTotal: nextReceived,
            purchasePrice: unitCost, supplier: String(record.supplier || batch.supplier || "")
          };
        } else {
          const batchId = String(previousRecord?.stockBatchId || ("pharmacy-batch:" + record.id));
          stockRows.push({
            id: batchId, code: itemCode, name: String(record.itemName || record.name || itemCode),
            batchNo, expiry, quantity, receivedTotal: quantity, purchasePrice: unitCost,
            sellingPrice: Number(record.sellingPrice || 0), supplier: String(record.supplier || "")
          });
          batchIndex = stockRows.length - 1;
        }
        record.stockBatchId = String(stockRows[batchIndex].id || "");
      } else if (systemKey === "pharmacy" && moduleKey === "module-07") {
        const originalInvoice = String(record.originalInvoice || "").trim();
        const itemCode = String(record.itemCode || "").trim();
        const quantity = Number(record.quantity || 0);
        const sales = Array.isArray(system["module-03"]) ? system["module-03"] : [];
        const sourceSale = sales.find((sale) =>
          String(sale.invoiceNo || "").trim() === originalInvoice || String(sale.id || "") === originalInvoice
        );
        if (!sourceSale) throw new Error("فاتورة البيع الأصلية غير موجودة في سجلات الصيدلية.");
        if (!itemCode || itemCode !== String(sourceSale.itemCode || "").trim() || !Number.isFinite(quantity) || quantity <= 0) {
          throw new Error("كود الدواء أو كمية المرتجع لا تطابق الفاتورة الأصلية.");
        }
        if (previousRecord) {
          const previousAllocations = Array.isArray(previousRecord.returnAllocations) ? previousRecord.returnAllocations as Array<Record<string, unknown>> : [];
          if (previousAllocations.length) previousAllocations.forEach((allocation) => adjustAllocation(allocation, itemCode, -1));
          else adjustStock(itemCode, -Number(previousRecord.quantity || 0));
        }
        const soldAllocations = Array.isArray(sourceSale.batchAllocations) && sourceSale.batchAllocations.length
          ? sourceSale.batchAllocations as Array<Record<string, unknown>>
          : (() => {
              const stockIndex = stockRows.findIndex((item) => matchesItemCode(item, itemCode) &&
                (!sourceSale.batchNo || String(item.batchNo || "").trim() === String(sourceSale.batchNo).trim()));
              if (stockIndex < 0) throw new Error("لا توجد تشغيلة مرتبطة بفاتورة البيع الأصلية.");
              return [{ stockId: String(stockRows[stockIndex].id || ""), itemCode, batchNo: String(stockRows[stockIndex].batchNo || ""), quantity: Number(sourceSale.quantity || 0) }];
            })();
        const usedByBatch = new Map<string, number>();
        const previousReturns = rows.filter((row) =>
          String(row.id) !== String(record.id) && String(row.originalInvoice || "").trim() === originalInvoice &&
          String(row.itemCode || "").trim() === itemCode
        );
        const paidOnSource = Number(sourceSale.paid ?? sourceSale.total ?? 0);
        const alreadyRefunded = previousReturns.reduce((sum, row) => sum + Number(row.refundAmount || 0), 0);
        const refundAmount = Number(record.refundAmount || 0);
        if (!Number.isFinite(refundAmount) || refundAmount < 0 ||
            refundAmount + alreadyRefunded > paidOnSource + 0.001) {
          throw new Error("قيمة المبلغ المسترد تتجاوز المبلغ المحصل من فاتورة البيع الأصلية.");
        }
        for (const prior of previousReturns) {
          const savedAllocations = Array.isArray(prior.returnAllocations) ? prior.returnAllocations as Array<Record<string, unknown>> : [];
          if (savedAllocations.length) {
            for (const allocation of savedAllocations) {
              const key = String(allocation.stockId || allocation.batchNo || "default");
              usedByBatch.set(key, (usedByBatch.get(key) || 0) + Number(allocation.quantity || 0));
            }
          } else {
            let leftover = Number(prior.quantity || 0);
            for (const allocation of soldAllocations) {
              if (leftover <= 0) break;
              const key = String(allocation.stockId || allocation.batchNo || "default");
              const available = Math.max(0, Number(allocation.quantity || 0) - (usedByBatch.get(key) || 0));
              const take = Math.min(available, leftover);
              usedByBatch.set(key, (usedByBatch.get(key) || 0) + take);
              leftover -= take;
            }
          }
        }
        let remaining = quantity;
        const returnAllocations: Array<{ stockId: string; itemCode: string; batchNo: string; quantity: number }> = [];
        for (const allocation of soldAllocations) {
          if (remaining <= 0) break;
          const key = String(allocation.stockId || allocation.batchNo || "default");
          const available = Math.max(0, Number(allocation.quantity || 0) - (usedByBatch.get(key) || 0));
          const take = Math.min(available, remaining);
          if (take <= 0) continue;
          const stockIndex = findAllocationBatch(allocation, itemCode);
          if (stockIndex < 0) throw new Error("تشغيلة فاتورة البيع الأصلية غير موجودة في المخزون.");
          stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Number(stockRows[stockIndex].quantity || 0) + take };
          returnAllocations.push({
            stockId: String(stockRows[stockIndex].id || ""), itemCode,
            batchNo: String(stockRows[stockIndex].batchNo || ""), quantity: take
          });
          remaining -= take;
        }
        if (remaining > 0) throw new Error("كمية المرتجع تتجاوز الكمية المباعة المتبقية في الفاتورة الأصلية.");
        record.returnAllocations = returnAllocations;
      } else if (systemKey === "pharmacy" && moduleKey === "module-06") {
        // Pharmacy purchases are handled batch-by-batch above.
      } else if (systemKey === "pharmacy" && moduleKey === "module-07") {
        // Pharmacy returns are handled against the source invoice batches above.
      } else if (saleModuleKey && moduleKey === saleModuleKey) {
        const bidirectionalStock = systemKey === "computer-shop" || systemKey === "spare-parts";
        const oldDirection = previousRecord && bidirectionalStock && String(previousRecord.transactionType || "") === "شراء" ? 1 : -1;
        const newDirection = bidirectionalStock && String(record.transactionType || "") === "شراء" ? 1 : -1;
        if (bidirectionalStock && !["بيع", "شراء"].includes(String(record.transactionType || ""))) {
          throw new Error("اختر نوع حركة صالحًا: بيع أو شراء.");
        }
        if (previousRecord) {
          const oldCode = String(previousRecord.itemCode || "");
          const oldQuantity = Number(previousRecord.quantity || 0);
          if (oldCode && oldQuantity > 0) adjustStock(oldCode, -oldDirection * oldQuantity);
        }
        const itemCode = String(record.itemCode || "");
        const quantity = Number(record.quantity || 0);
        if (!itemCode || !Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كود الصنف وكمية صحيحة.");
        adjustStock(itemCode, newDirection * quantity);
      } else if ((purchaseModuleKey && moduleKey === purchaseModuleKey) || (returnModuleKey && moduleKey === returnModuleKey)) {
        if (previousRecord) {
          const oldCode = String(previousRecord.itemCode || "");
          const oldQuantity = Number(previousRecord.quantity || 0);
          if (oldCode && oldQuantity > 0) adjustStock(oldCode, -oldQuantity);
        }
        const itemCode = String(record.itemCode || "");
        const quantity = Number(record.quantity || 0);
        if (!itemCode || !Number.isFinite(quantity) || quantity <= 0) throw new Error("أدخل كود الصنف وكمية صحيحة لإضافة المخزون.");
        adjustStock(itemCode, quantity);
      }
      if (index >= 0) rows[index] = { ...rows[index], ...record };
      else rows.unshift(record);
      state.systemSettings.preferences = {
        ...preferences,
        businessSystems: {
          ...current,
          [systemKey]: {
            ...system,
            [moduleKey]: rows,
            ...((stockModuleKey && (moduleKey === saleModuleKey || moduleKey === purchaseModuleKey || moduleKey === returnModuleKey)) ? { [stockModuleKey]: stockRows } : {})
          }
        }
      };
      syncBusinessFinance(state, systemKey, String(record.id), businessFinanceEntry(systemKey, moduleKey, record));
      break;
    }
    case "business.record.delete": {
      const systemKey = String(payload.systemKey || "");
      const moduleKey = String(payload.moduleKey || "");
      const recordId = String(payload.recordId || "");
      if (!/^[a-z0-9-]{2,64}$/.test(systemKey) || !/^[a-z0-9-]{2,64}$/.test(moduleKey) || !recordId) {
        throw new Error("بيانات حذف السجل غير صحيحة.");
      }
      const preferences = state.systemSettings.preferences || {};
      const current = preferences.businessSystems && typeof preferences.businessSystems === "object"
        ? preferences.businessSystems as Record<string, Record<string, Array<Record<string, unknown>>>>
        : {};
      const system = current[systemKey] || {};
      const rows = Array.isArray(system[moduleKey]) ? system[moduleKey] : [];
      const deletedRecord = rows.find((row) => String(row.id) === recordId);
      if (deletedRecord && systemKey === "real-estate" && moduleKey === "module-04") {
        const contractNo = String(deletedRecord.contractNo || "").trim();
        const installments = Array.isArray(system["module-05"]) ? system["module-05"] : [];
        if (installments.some(row => String(row.contractNo || "").trim() === contractNo)) {
          throw new Error("لا يمكن حذف عقد له أقساط مسجلة. عالج الأقساط أولًا.");
        }
      }
      if (deletedRecord && systemKey === "flight-booking" && moduleKey === "module-04") {
        const bookingNo = String(deletedRecord.bookingNo || "").trim();
        const tickets = Array.isArray(system["module-05"]) ? system["module-05"] : [];
        const transactions = Array.isArray(system["module-07"]) ? system["module-07"] : [];
        if (tickets.some(row => String(row.bookingNo || "").trim() === bookingNo) ||
            transactions.some(row => String(row.bookingNo || "").trim() === bookingNo)) {
          throw new Error("لا يمكن حذف حجز مرتبط بتذاكر أو حركات مالية. عالج التذاكر والحركات أولًا.");
        }
      }
      if (deletedRecord && systemKey === "flight-booking" && moduleKey === "module-07" && deletedRecord.type === "تحصيل") {
        const bookingNo = String(deletedRecord.bookingNo || "").trim();
        const remaining = rows.filter(row => String(row.id) !== recordId &&
          String(row.bookingNo || "").trim() === bookingNo);
        const collected = remaining.filter(row => row.type === "تحصيل")
          .reduce((sum, row) => sum + Number(row.amount || 0), 0);
        const refunded = remaining.filter(row => row.type === "استرداد")
          .reduce((sum, row) => sum + Number(row.amount || 0), 0);
        if (refunded > collected + 0.001) {
          throw new Error("لا يمكن حذف التحصيل لأن الاستردادات المسجلة ستتجاوز إجمالي المقبوض.");
        }
      }
      if (deletedRecord && systemKey === "pharmacy" && moduleKey === "module-03") {
        const invoiceNo = String(deletedRecord.invoiceNo || "").trim();
        const returns = Array.isArray(system["module-07"]) ? system["module-07"] : [];
        if (returns.some((row) =>
          String(row.originalInvoice || "").trim() === invoiceNo ||
          String(row.originalInvoice || "").trim() === recordId
        )) throw new Error("لا يمكن حذف فاتورة بيع لها مرتجعات مسجلة. احذف المرتجعات أولًا.");
      }
      const stockModuleKey = systemKey === "pharmacy" ? "module-04" : (systemKey === "computer-shop" || systemKey === "spare-parts") ? "module-05" : "";
      const saleModuleKey = systemKey === "pharmacy" ? "module-03" : systemKey === "computer-shop" ? "module-06" : systemKey === "spare-parts" ? "module-07" : "";
      const purchaseModuleKey = systemKey === "pharmacy" ? "module-06" : "";
      const returnModuleKey = systemKey === "pharmacy" ? "module-07" : "";
      const stockRows = stockModuleKey && Array.isArray(system[stockModuleKey]) ? [...system[stockModuleKey]] : [];
      if (deletedRecord && systemKey === "pharmacy" && moduleKey === "module-03") {
        const itemCode = String(deletedRecord.itemCode || "");
        const allocations = Array.isArray(deletedRecord.batchAllocations) ? deletedRecord.batchAllocations as Array<Record<string, unknown>> : [];
        if (allocations.length) {
          allocations.forEach((allocation) => {
            const stockIndex = stockRows.findIndex((item) =>
              String(item.id || "") === String(allocation.stockId || "") ||
              ([item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode) && String(item.batchNo || "").trim() === String(allocation.batchNo || "").trim())
            );
            if (stockIndex < 0) throw new Error("لا يمكن حذف البيع لأن إحدى التشغيلات المرتبطة لم تعد موجودة.");
            stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Number(stockRows[stockIndex].quantity || 0) + Number(allocation.quantity || 0) };
          });
        } else {
          const stockIndex = stockRows.findIndex((item) => [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode));
          if (stockIndex >= 0) stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Number(stockRows[stockIndex].quantity || 0) + Number(deletedRecord.quantity || 0) };
        }
      } else if (deletedRecord && systemKey === "pharmacy" && moduleKey === "module-06") {
        const itemCode = String(deletedRecord.itemCode || "");
        const quantity = Number(deletedRecord.quantity || 0);
        const batchId = String(deletedRecord.stockBatchId || "");
        const stockIndex = stockRows.findIndex((item) => batchId
          ? String(item.id || "") === batchId
          : [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode) && String(item.batchNo || "").trim() === String(deletedRecord.batchNo || "").trim());
        if (stockIndex < 0) throw new Error("لا يمكن حذف فاتورة الشراء لأن التشغيلة المرتبطة غير موجودة.");
        const batch = stockRows[stockIndex];
        const received = Number(batch.receivedTotal ?? batch.quantity ?? 0);
        const available = Number(batch.quantity || 0);
        const soldOrIssued = Math.max(0, received - available);
        const nextReceived = received - quantity;
        if (nextReceived < soldOrIssued) throw new Error("لا يمكن حذف فاتورة الشراء لأن جزءًا من كمية التشغيلة تم بيعه أو صرفه.");
        stockRows[stockIndex] = { ...batch, receivedTotal: nextReceived, quantity: nextReceived - soldOrIssued };
      } else if (deletedRecord && systemKey === "pharmacy" && moduleKey === "module-07") {
        const itemCode = String(deletedRecord.itemCode || "");
        const allocations = Array.isArray(deletedRecord.returnAllocations) ? deletedRecord.returnAllocations as Array<Record<string, unknown>> : [];
        if (allocations.length) {
          allocations.forEach((allocation) => {
            const stockIndex = stockRows.findIndex((item) =>
              String(item.id || "") === String(allocation.stockId || "") ||
              ([item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode) && String(item.batchNo || "").trim() === String(allocation.batchNo || "").trim())
            );
            if (stockIndex < 0 || Number(stockRows[stockIndex].quantity || 0) < Number(allocation.quantity || 0)) {
              throw new Error("لا يمكن حذف المرتجع لأن رصيد التشغيلة المرتبطة غير كافٍ.");
            }
            stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Number(stockRows[stockIndex].quantity || 0) - Number(allocation.quantity || 0) };
          });
        } else {
          const stockIndex = stockRows.findIndex((item) => [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode));
          if (stockIndex < 0 || Number(stockRows[stockIndex].quantity || 0) < Number(deletedRecord.quantity || 0)) throw new Error("لا يمكن حذف المرتجع لأن رصيد المخزون لا يكفي.");
          stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: Number(stockRows[stockIndex].quantity || 0) - Number(deletedRecord.quantity || 0) };
        }
      } else if (deletedRecord && stockModuleKey && (moduleKey === saleModuleKey || moduleKey === purchaseModuleKey || moduleKey === returnModuleKey)) {
        const itemCode = String(deletedRecord.itemCode || "");
        const quantity = Number(deletedRecord.quantity || 0);
        const stockIndex = stockRows.findIndex((item) => [item.code, item.itemCode, item.barcode, item.partNo].some((value) => String(value || "").trim() === itemCode));
        if (stockIndex >= 0 && quantity > 0) {
          let delta = moduleKey === saleModuleKey ? quantity : -quantity;
          if ((systemKey === "computer-shop" || systemKey === "spare-parts") && moduleKey === saleModuleKey) {
            const originalDirection = String(deletedRecord.transactionType || "") === "شراء" ? 1 : -1;
            delta = -originalDirection * quantity;
          }
          const nextQuantity = Number(stockRows[stockIndex].quantity || 0) + delta;
          if (nextQuantity < 0) throw new Error("لا يمكن حذف الحركة لأن الكمية المضافة تم بيعها أو صرفها بالفعل.");
          stockRows[stockIndex] = { ...stockRows[stockIndex], quantity: nextQuantity };
        }
      }
      state.systemSettings.preferences = {
        ...preferences,
        businessSystems: {
          ...current,
          [systemKey]: {
            ...system,
            [moduleKey]: rows.filter((row) => String(row.id) !== recordId),
            ...(deletedRecord && stockModuleKey && (moduleKey === saleModuleKey || moduleKey === purchaseModuleKey || moduleKey === returnModuleKey) ? { [stockModuleKey]: stockRows } : {})
          }
        }
      };
      syncBusinessFinance(state, systemKey, recordId, null);
      break;
    }
    case "hrms.save": {
      const kind = String(payload.kind || "");
      const record = payload.record as HRMSRecord;
      const allowed = ["employees","attendance","leaves","payroll","loans","shifts","rewards","applicants","evaluations"];
      if (!allowed.includes(kind) || !record || !String(record.id || "")) throw new Error("بيانات الموارد البشرية غير صحيحة.");
      const rows = state.hrms[kind as keyof ShopSnapshot["hrms"]];
      if (!Array.isArray(rows)) throw new Error("قسم الموارد البشرية غير معروف.");
      const existing = rows.findIndex((row) => row.id === record.id);
      if (kind === "employees" && record.code && rows.some((row) => row.id !== record.id && String(row.code || "").trim() === String(record.code).trim())) {
        throw new Error("كود الموظف مستخدم بالفعل.");
      }
      if (kind === "attendance" && record.employeeId && record.date && rows.some((row) =>
        row.id !== record.id && row.employeeId === record.employeeId && row.date === record.date
      )) throw new Error("تم تسجيل حضور هذا الموظف في هذا اليوم بالفعل.");
      if (kind === "payroll" && record.employeeId && record.month && rows.some((row) =>
        row.id !== record.id && row.employeeId === record.employeeId && row.month === record.month
      )) throw new Error("يوجد مسير راتب مسجل لهذا الموظف في هذا الشهر بالفعل.");
      if (existing >= 0) rows[existing] = { ...rows[existing], ...record };
      else rows.unshift(record);
      break;
    }
    case "hrms.loan.repayment": {
      const loanId = String(payload.loanId || "");
      const loan = state.hrms.loans.find(row => row.id === loanId);
      if (!loan || loan.status !== "تم الصرف") throw new Error("السلفة غير موجودة أو لم يتم صرفها بعد.");
      const amount = Number(payload.amount);
      const account = Number(payload.account ?? 0);
      const paid = Number(loan.paid || 0);
      const outstanding = Math.max(0, Number(loan.amount || 0) - paid);
      if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding + 0.001) {
        throw new Error("قيمة القسط يجب أن تكون أكبر من صفر ولا تتجاوز المتبقي من السلفة.");
      }
      if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("حساب التحصيل غير صحيح.");
      if (!state.financeAccounts.some(entry => entry.code === "1203" && entry.active)) {
        throw new Error("حساب سلف الموظفين غير موجود أو موقوف.");
      }
      state.balances[account] += amount;
      loan.paid = Math.round((paid + amount) * 100) / 100;
      loan.remaining = Math.max(0, Math.round((Number(loan.amount || 0) - loan.paid) * 100) / 100);
      if (Number(loan.remaining) <= 0.001) {
        loan.remaining = 0;
        loan.status = "مسدد بالكامل";
      }
      const description = "تحصيل قسط سلفة " + String(loan.employeeId || "") + " · " + loanId;
      addLedger(state, operation, account, amount, description);
      addTransaction(state, operation, "تحصيل قسط سلفة", description, account, amount);
      postHrmsLoanRepaymentJournal(state, operation, account, amount, description);
      break;
    }
    case "hrms.status": {
      const kind = String(payload.kind || "");
      const allowed = ["leaves","payroll","loans","applicants"];
      if (!allowed.includes(kind)) throw new Error("نوع طلب الموارد البشرية غير مدعوم.");
      const rows = state.hrms[kind as keyof ShopSnapshot["hrms"]];
      const record = rows.find((row) => row.id === String(payload.recordId || ""));
      if (!record) throw new Error("السجل غير موجود.");
      const nextStatus = String(payload.status || "");
      if (kind === "leaves") {
        if (!["معتمد","مرفوض"].includes(nextStatus)) throw new Error("حالة الإجازة غير صحيحة.");
        if (!["معلق", undefined, ""].includes(record.status)) throw new Error("تم البت في طلب الإجازة ولا يمكن تغيير قراره مرة أخرى.");
      }
      if (kind === "payroll") {
        if (!["معتمد","تم الصرف"].includes(nextStatus)) throw new Error("حالة المرتب غير صحيحة.");
        if (record.status === "تم الصرف") throw new Error("تم صرف هذا المرتب بالفعل ولا يمكن إعادته إلى حالة الاعتماد.");
        if (nextStatus === "معتمد" && !["مسودة", undefined, ""].includes(record.status)) throw new Error("لا يمكن إعادة اعتماد مسير المرتب بعد معالجة حالته.");
      }
      if (kind === "loans") {
        if (!["معتمد","مرفوض","تم الصرف"].includes(nextStatus)) throw new Error("حالة السلفة غير صحيحة.");
        if (["معتمد","مرفوض"].includes(nextStatus) && !["معلق", undefined, ""].includes(record.status)) throw new Error("تم البت في طلب السلفة ولا يمكن تغيير القرار مرة أخرى.");
        if (nextStatus === "تم الصرف" && record.status !== "معتمد") throw new Error("لا يمكن صرف السلفة إلا بعد اعتمادها.");
      }
      if (kind === "applicants" && !["مقابلة","مقبول","مرفوض","تم التعيين"].includes(nextStatus)) throw new Error("مرحلة التوظيف غير صحيحة.");
      if (kind === "payroll" && nextStatus === "تم الصرف") {
        if (record.status !== "معتمد") throw new Error("اعتمد مسير المرتب قبل الصرف.");
        const account = Number(payload.account ?? 0);
        const amount = Number(record.net || 0);
        if (!Number.isInteger(account) || account < 0 || account > 2 || amount <= 0 || amount > state.balances[account]) throw new Error("رصيد الحساب لا يكفي لصرف المرتب.");
        if (!state.financeAccounts.some(entry => entry.code === "5102")) {
          state.financeAccounts.push({ code: "5102", name: "مصروف الرواتب والأجور", parent: "51", active: true });
        }
        state.balances[account] -= amount;
        state.exp += amount;
        addLedger(state, { ...operation, id: operation.id }, account, -amount, "صرف مرتبات " + record.month);
        addTransaction(state, operation, "صرف مرتبات", "مسير " + record.month, account, amount);
        postHrmsCashJournal(state, operation, account, amount, "5102", "صرف مرتبات " + record.month);
      }
      if (kind === "loans" && nextStatus === "تم الصرف") {
        if (record.status !== "معتمد") throw new Error("اعتمد السلفة قبل صرفها.");
        const account = Number(payload.account ?? 0);
        const amount = Number(record.amount || 0);
        if (!Number.isInteger(account) || account < 0 || account > 2 || amount <= 0 || amount > state.balances[account]) throw new Error("رصيد الحساب لا يكفي لصرف السلفة.");
        if (!state.financeAccounts.some(entry => entry.code === "1203")) {
          state.financeAccounts.push({ code: "1203", name: "سلف الموظفين", parent: "12", active: true });
        }
        state.balances[account] -= amount;
        addLedger(state, operation, account, -amount, "صرف سلفة " + String(record.employeeId || ""));
        addTransaction(state, operation, "صرف سلفة", "سلفة موظف", account, amount);
        postHrmsCashJournal(state, operation, account, amount, "1203", "صرف سلفة موظف " + String(record.employeeId || ""));
      }
      record.status = nextStatus;
      break;
    }
    case "party.save": {
      const input = payload.party as Party;
      if (!input || !String(input.n || "").trim()) throw new Error("اسم العميل أو المورد مطلوب.");
      const existing = input.id ? state.parties.find((x) => x.id === input.id) : undefined;
      if (existing) {
        Object.assign(existing, input, {
          n: String(input.n).trim(),
          phone: String(input.phone || ""),
          c: Number(input.c) === 1 ? 1 : 0
        });
      } else {
        const created: Party = {
          ...input,
          id: String(input.id || operation.id),
          n: String(input.n).trim(),
          phone: String(input.phone || ""),
          c: Number(input.c) === 1 ? 1 : 0,
          bal: Number(input.bal) || 0,
          contacts: Array.isArray(input.contacts) ? input.contacts : [],
          attachments: Array.isArray(input.attachments) ? input.attachments : []
        };
        state.parties.push(created);
        addPartyMovement(state, operation, created, created.bal, "رصيد افتتاحي");
      }
      break;
    }
    case "party.toggle": {
      const party = state.parties.find((x) => x.id === String(payload.partyId));
      if (!party) throw new Error("الحساب غير موجود.");
      party.off = Boolean(payload.off);
      break;
    }
    case "note.save": {
      const input = payload.note as UserNote;
      if (!input || !String(input.id || "") || !String(input.ownerId || "").trim()) throw new Error("بيانات الملاحظة غير مكتملة.");
      const title = String(input.title || "").trim().slice(0, 140);
      const content = String(input.content || "").slice(0, 12000);
      if (!title && !content.trim() && !(Array.isArray(input.images) && input.images.length)) throw new Error("اكتب عنوانًا أو محتوى أو أضف صورة للملاحظة.");
      const allowedFonts = ["Arial", "Tahoma", "Georgia", "Times New Roman", "Courier New", "Verdana"];
      const fontFamily = allowedFonts.includes(String(input.fontFamily)) ? String(input.fontFamily) : "Arial";
      const fontSize = Number(input.fontSize);
      const color = /^#[0-9a-fA-F]{6}$/.test(String(input.color)) ? String(input.color) : "#1f2937";
      const backgroundColor = /^#[0-9a-fA-F]{6}$/.test(String(input.backgroundColor)) ? String(input.backgroundColor) : "#fffbea";
      const images = Array.isArray(input.images) ? input.images : [];
      if (images.length > 8) throw new Error("يمكن إرفاق 8 صور كحد أقصى في الملاحظة الواحدة.");
      let imageBytes = 0;
      const cleanImages = images.map((image) => {
        const dataUrl = String(image?.dataUrl || "");
        if (!/^data:image\/(jpeg|png|webp);base64,/i.test(dataUrl)) throw new Error("صيغة إحدى الصور غير مدعومة.");
        const approximateBytes = Math.floor(dataUrl.length * 3 / 4);
        imageBytes += approximateBytes;
        if (approximateBytes > MAX_USER_NOTE_IMAGE_BYTES) throw new Error("حجم الصورة الواحدة بعد الضغط يجب ألا يتجاوز 400 كيلوبايت.");
        return { id: String(image.id || operation.id), name: String(image.name || "صورة").slice(0, 120), dataUrl };
      });
      if (imageBytes > MAX_USER_NOTE_IMAGES_BYTES) throw new Error("إجمالي صور الملاحظة يجب ألا يتجاوز 2 ميجابايت.");
      const existing = state.notes.find((note) => note.id === String(input.id));
      const otherNotesImageBytes = state.notes
        .filter((note) => note.id !== String(input.id))
        .reduce((sum, note) => sum + note.images.reduce((total, image) => total + Math.floor(image.dataUrl.length * 3 / 4), 0), 0);
      if (otherNotesImageBytes + imageBytes > MAX_USER_NOTE_IMAGES_BYTES) {
        throw new Error("إجمالي صور الملاحظات في المتجر يجب ألا يتجاوز 2 ميجابايت لحماية النسخ والمزامنة.");
      }
      if (existing && existing.ownerId !== String(input.ownerId)) throw new Error("لا يمكنك تعديل ملاحظة تخص مستخدمًا آخر.");
      const clean: UserNote = {
        id: String(input.id),
        ownerId: String(input.ownerId).trim().slice(0, 120),
        title,
        content,
        fontFamily,
        fontSize: Number.isFinite(fontSize) ? Math.max(12, Math.min(32, Math.round(fontSize))) : 16,
        color,
        backgroundColor,
        images: cleanImages,
        createdAt: String(existing?.createdAt || input.createdAt || opDate),
        updatedAt: opDate
      };
      if (existing) Object.assign(existing, clean);
      else state.notes.unshift(clean);
      break;
    }
    case "note.delete": {
      const noteId = String(payload.noteId || "");
      const ownerId = String(payload.ownerId || "");
      const note = state.notes.find((entry) => entry.id === noteId);
      if (!note) break;
      if (note.ownerId !== ownerId) throw new Error("لا يمكنك حذف ملاحظة تخص مستخدمًا آخر.");
      state.notes = state.notes.filter((entry) => entry.id !== noteId);
      break;
    }
    case "system.settings.save": {
      const input = payload.settings as ShopSnapshot["systemSettings"];
      if (!input || !Array.isArray(input.roles) || !Array.isArray(input.partnerLists) || !Array.isArray(input.productLists) || !Array.isArray(input.generalTemplates) || !Array.isArray(input.invoiceTemplates)) throw new Error("بيانات إعدادات النظام غير صحيحة.");
      const names = input.roles.map((role) => String(role.name || "").trim());
      if (names.some((name) => !name) || new Set(names).size !== names.length) throw new Error("أسماء الأدوار مطلوبة ويجب ألا تتكرر.");
      state.systemSettings = {
        roles: input.roles,
        partnerLists: input.partnerLists.map(String),
        productLists: input.productLists.map(String),
        generalTemplates: input.generalTemplates,
        invoiceTemplates: input.invoiceTemplates,
        preferences: input.preferences && typeof input.preferences === "object" ? input.preferences : state.systemSettings.preferences || {}
      };
      break;
    }
    case "branch.save": {
      const input = payload.branch as Branch;
      if (!input || !String(input.n || "").trim()) throw new Error("اسم الفرع مطلوب.");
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
      break;
    }
    case "quote.save": {
      const quote = payload.quote as SalesQuote;
      if (!quote || !Array.isArray(quote.cart) || !quote.cart.length) throw new Error("أضف صنفًا واحدًا على الأقل لعرض السعر.");
      const party = findParty(state, quote.partyId, 1);
      const branchId = String(quote.branchId || state.branches.find((x) => x.primary && !x.off)?.id || "");
      if (!branchId || !state.branches.some((x) => x.id === branchId && !x.off)) throw new Error("اختر فرعًا نشطًا.");
      const gross = totalOf(quote.cart, (line) => Number(line.q) * Number(line.p));
      const discount = Number(quote.disc || 0);
      if (!Number.isFinite(discount) || discount < 0 || discount > gross) throw new Error("قيمة الخصم غير صحيحة.");
      quote.cart.forEach((line) => {
        requirePositive(Number(line.q), "الكمية");
        if (!Number.isFinite(Number(line.p)) || Number(line.p) < 0) throw new Error("سعر الصنف غير صحيح.");
        findItem(state, line.itemId);
      });
      const clean: SalesQuote = {
        ...quote, id: String(quote.id || operation.id), code: String(quote.code || ""),
        partyId: party.id, branchId, cart: quote.cart.map((line) => ({ ...line, q: Number(line.q), p: Number(line.p), cost: Number(line.cost) || 0 })),
        disc: discount, total: Math.round((gross - discount) * 100) / 100,
        status: quote.status || "مفتوح", date: quote.date || today(), createdAt: quote.createdAt || opDate, updatedAt: opDate
      };
      const index = state.quotes.findIndex((x) => x.id === clean.id);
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
    case "invoice.create": {
      const doc = payload.invoice as InvoiceDoc;
      if (!doc || !Array.isArray(doc.cart) || !doc.cart.length) throw new Error("أضف صنفًا واحدًا على الأقل.");
      const isSale = doc.name === "المبيعات" || doc.name === "مرتجع مبيعات";
      const isReturn = doc.name === "مرتجع مبيعات" || doc.name === "مرتجع مشتريات";
      const party = findParty(state, doc.partyId, isSale ? 1 : 0);
      const branchId = String(doc.branchId || state.branches.find((x) => x.primary && !x.off)?.id || state.branches.find((x) => !x.off)?.id || "");
      if (!branchId || !state.branches.some((branch) => branch.id === branchId && !branch.off)) {
        throw new Error("اختر فرعًا نشطًا للفاتورة.");
      }
      const stockDirection = doc.name === "المبيعات" || doc.name === "مرتجع مشتريات" ? -1 : 1;
      if (!["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"].includes(doc.name)) throw new Error("نوع الفاتورة غير صحيح.");
      const account = doc.pay === null ? -1 : Number(doc.pay);
      if (!Number.isInteger(account) || account < -1 || account > 2) throw new Error("طريقة الدفع غير صحيحة.");
      const grossAmount = totalOf(doc.cart, (line) => Number(line.q) * Number(line.p));
      const discount = Number(doc.disc || 0);
      if (!Number.isFinite(discount) || discount < 0 || discount > grossAmount) throw new Error("قيمة الخصم غير صحيحة.");
      const computed = grossAmount - discount;
      const amount = Math.round(Math.max(computed, 0) * 100) / 100;
      requirePositive(amount, "صافي الفاتورة");
      if (doc.name === "مرتجع مبيعات" && !String(doc.reason || "").trim()) throw new Error("سبب إرجاع المبيعات مطلوب.");
      if (doc.name === "مرتجع مشتريات" && !String(doc.reason || "").trim()) throw new Error("سبب إرجاع المشتريات مطلوب.");
      if (isReturn && doc.refId) {
        const source = state.docs.find((x) => x.id === doc.refId && x.partyId === doc.partyId && x.name === (doc.name === "مرتجع مبيعات" ? "المبيعات" : "المشتريات"));
        if (!source) throw new Error("الفاتورة الأصلية غير موجودة لهذا الطرف.");
        const returnQuantities = new Map<string, number>();
        doc.cart.forEach((line) => returnQuantities.set(line.itemId, (returnQuantities.get(line.itemId) || 0) + Number(line.q)));
        for (const [itemId, quantity] of returnQuantities) {
          const sold = totalOf(source.cart.filter((x) => x.itemId === itemId), (x) => x.q);
          const returned = totalOf(state.docs.filter((x) => x.refId === doc.refId), (x: InvoiceDoc) => totalOf(x.cart.filter((y: InvoiceLine) => y.itemId === itemId), (y: InvoiceLine) => y.q));
          if (quantity > sold - returned) throw new Error("كمية المرتجع أكبر من الكمية المتبقية في الفاتورة.");
        }
      }
      const invoiceQuantities = new Map<string, number>();
      doc.cart.forEach((line) => {
        requirePositive(Number(line.q), "الكمية");
        if (!Number.isFinite(Number(line.p)) || Number(line.p) < 0) throw new Error("سعر الصنف غير صحيح.");
        invoiceQuantities.set(line.itemId, (invoiceQuantities.get(line.itemId) || 0) + Number(line.q));
      });
      invoiceQuantities.forEach((quantity, itemId) => {
        const item = findItem(state, itemId);
        if (stockDirection < 0 && Number(item.stock[branchId] || 0) < quantity) {
          throw new Error("الكمية المطلوبة أكبر من مخزون الصنف " + item.n);
        }
      });
      doc.cart.forEach((line) => {
        const item = findItem(state, line.itemId);
        item.stock[branchId] = Number(item.stock[branchId] || 0) + stockDirection * Number(line.q);
        addStockMovement(state, operation, item, branchId, stockDirection * Number(line.q), doc.name, party.n);
      });
      const paymentParts = Array.isArray(doc.paymentParts) ? doc.paymentParts : null;
      if (isSale && !isReturn && paymentParts) {
        const paidTotal = totalOf(paymentParts, (part) => Number(part.amount));
        if (paymentParts.some((part) => !Number.isInteger(Number(part.account)) || Number(part.account) < 0 || Number(part.account) > 2 || !Number.isFinite(Number(part.amount)) || Number(part.amount) < 0) || paidTotal > amount) throw new Error("تفاصيل دفعات نقطة البيع غير صحيحة.");
        paymentParts.forEach((part) => {
          const value = Number(part.amount), index = Number(part.account);
          if (value <= 0) return;
          state.balances[index] += value;
          addLedger(state, operation, index, value, doc.name + " · " + party.n);
        });
        const outstanding = Math.round((amount - paidTotal) * 100) / 100;
        if (outstanding > 0) {
          party.bal += outstanding;
          addPartyMovement(state, operation, party, outstanding, doc.name + " · آجل");
        }
      } else if (account >= 0) {
        const cashDirection = isSale ? 1 : -1;
        const signedCash = cashDirection * (isReturn ? -amount : amount);
        if (signedCash < 0 && state.balances[account] < Math.abs(signedCash)) throw new Error("رصيد الحساب لا يكفي.");
        state.balances[account] += signedCash;
        addLedger(state, operation, account, signedCash, doc.name + " · " + party.n);
      } else {
        const partyChange = isReturn ? -amount : amount;
        party.bal += partyChange;
        addPartyMovement(state, operation, party, partyChange, doc.name);
      }
      if (isSale) state.week[6] += isReturn ? -amount : amount;
      else state.buy += isReturn ? -amount : amount;
      const cleanDoc: InvoiceDoc = {
        ...doc,
        id: String(doc.id || operation.id),
        cart: doc.cart.map((line) => ({ ...line, q: Number(line.q), p: Number(line.p), cost: Number(line.cost) || 0 })),
        total: amount,
        disc: Number(doc.disc) || 0,
        pay: account,
        paidAmount: paymentParts ? Math.round(totalOf(paymentParts, (part) => Number(part.amount)) * 100) / 100 : doc.paidAmount,
        paymentParts: paymentParts ? paymentParts.map((part) => ({ account: Number(part.account), amount: Number(part.amount) })) : undefined,
        date: doc.date || today(),
        hour: Number(doc.hour ?? new Date().getHours()),
        createdAt: doc.createdAt || opDate
      };
      state.docs.unshift(cleanDoc);
      addTransaction(state, operation, doc.name, party.n + (account < 0 ? " (آجل)" : ""), account, amount);
      break;
    }
    case "voucher.create": {
      const voucher = payload.voucher as Voucher;
      if (!voucher || !Array.isArray(voucher.parts)) throw new Error("بيانات السند غير مكتملة.");
      const party = findParty(state, voucher.partyId);
      const cashIn = voucher.type === "قبض من عميل";
      const cashOut = voucher.type === "صرف لمورد" || voucher.type === "رد لعميل";
      if (!cashIn && !cashOut) throw new Error("نوع السند غير صحيح.");
      if (cashIn && party.c !== 1) throw new Error("سند القبض يجب أن يكون من عميل.");
      if (voucher.type === "صرف لمورد" && party.c !== 0) throw new Error("سند الصرف يجب أن يكون لمورد.");
      if (voucher.type === "رد لعميل" && party.c !== 1) throw new Error("رد المبلغ يجب أن يكون لعميل.");
      if (voucher.parts.length !== 3) throw new Error("يجب تحديد مبالغ الخزينة والبنك والمحفظة.");
      const parts = voucher.parts.map((x) => Number(x) || 0);
      if (parts.some((part) => !Number.isFinite(part))) throw new Error("مبالغ السند غير صحيحة.");
      const amount = totalOf(parts, (x) => x);
      requirePositive(amount, "مبلغ السند");
      const allocations = Array.isArray(voucher.allocations) ? voucher.allocations : [];
      if (allocations.length && !cashIn) throw new Error("توزيع الفواتير متاح لسندات القبض فقط.");
      const allocationTotal = totalOf(allocations, (row) => Number(row.amount));
      if (allocations.some((row) => !Number.isFinite(Number(row.amount)) || Number(row.amount) <= 0) || allocationTotal > amount) throw new Error("توزيع مبالغ الفواتير غير صحيح.");
      allocations.forEach((row) => {
        const doc = state.docs.find((entry) => entry.id === row.invoiceId && entry.partyId === party.id && entry.name === "المبيعات" && entry.pay === -1);
        if (!doc) throw new Error("إحدى الفواتير المحددة غير متاحة للتسديد.");
        const due = Math.max(0, Math.round((doc.total - (doc.paidAmount || 0)) * 100) / 100);
        if (Number(row.amount) > due) throw new Error("مبلغ التسديد أكبر من المتبقي في الفاتورة " + (doc.code || doc.id));
      });
      allocations.forEach((row) => {
        const doc = state.docs.find((entry) => entry.id === row.invoiceId)!;
        doc.paidAmount = Math.round(((doc.paidAmount || 0) + Number(row.amount)) * 100) / 100;
      });
      parts.forEach((part, index) => {
        if (part < 0) throw new Error("قيمة الحساب لا يمكن أن تكون سالبة.");
        const sign = cashIn ? 1 : -1;
        if (sign < 0 && part > state.balances[index]) throw new Error("الرصيد لا يكفي في " + ["الخزينة", "البنك", "المحفظة"][index]);
        state.balances[index] += sign * part;
        addLedger(state, operation, index, sign * part, voucher.type + " · " + party.n);
      });
      const partyChange = voucher.type === "رد لعميل" ? amount : -amount;
      party.bal += partyChange;
      addPartyMovement(state, operation, party, partyChange, voucher.type);
      state.vouchers.unshift({ ...voucher, id: String(voucher.id || operation.id), parts, date: voucher.date || today() });
      const usedAccounts = parts.map((part, index) => part > 0 ? index : -1).filter((index) => index >= 0);
      addTransaction(state, operation, voucher.type, party.n, usedAccounts.length === 1 ? usedAccounts[0] : -1, amount);
      break;
    }
    case "category.save": {
      const name = String(payload.name || "").trim();
      const previous = String(payload.previous || "").trim();
      if (!name) throw new Error("اسم التصنيف مطلوب.");
      if (state.categories.some((entry) => entry.toLowerCase() === name.toLowerCase() && entry !== previous)) throw new Error("التصنيف موجود بالفعل.");
      if (previous) {
        if (!state.categories.includes(previous)) throw new Error("التصنيف المطلوب تعديله غير موجود.");
        state.items.forEach((item) => { if (item.cat === previous) item.cat = name; });
        state.categories = state.categories.map((entry) => entry === previous ? name : entry);
      } else state.categories.push(name);
      break;
    }
    case "category.delete": {
      const name = String(payload.name || "");
      if (!state.categories.includes(name)) throw new Error("التصنيف غير موجود.");
      state.categories = state.categories.filter((entry) => entry !== name);
      state.items.forEach((item) => { if (item.cat === name) item.cat = ""; });
      break;
    }
    case "stock.request": {
      const branchId = String(payload.branchId || "");
      const type = payload.type === "استلام" ? "استلام" : "صرف";
      const lines = payload.lines as Array<{ itemId: string; quantity: number }>;
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("المستودع أو الفرع غير موجود.");
      if (!Array.isArray(lines) || !lines.length) throw new Error("أضف صنفًا واحدًا على الأقل.");
      const totals = new Map<string, number>();
      lines.forEach((line) => {
        const item = findItem(state, String(line.itemId));
        const quantity = Number(line.quantity);
        requirePositive(quantity, "الكمية");
        totals.set(item.id, (totals.get(item.id) || 0) + quantity);
      });
      const clean = Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
      if (type === "صرف") clean.forEach((line) => {
        const item = findItem(state, line.itemId);
        if (Number(item.stock[branchId] || 0) < line.quantity) throw new Error("الكمية المطلوبة أكبر من الرصيد المتاح للصنف: " + item.n);
      });
      state.stockRequests.unshift({
        id: String(payload.id || operation.id), branchId, type, createdBy: String(payload.createdBy || ""),
        source: String(payload.source || "حركة مخزنية"), note: String(payload.note || ""),
        date: String(payload.date || today()), lines: clean, status: "في انتظار الإذن"
      });
      break;
    }
    case "stock.request.approve": {
      const request = state.stockRequests.find((entry) => entry.id === String(payload.requestId));
      if (!request || request.status !== "في انتظار الإذن") throw new Error("الإذن غير موجود أو تمت معالجته.");
      request.lines.forEach((line) => {
        const item = findItem(state, line.itemId);
        const current = Number(item.stock[request.branchId] || 0);
        if (request.type === "صرف" && current < line.quantity) throw new Error("الرصيد الحالي لا يكفي للصنف: " + item.n);
      });
      request.lines.forEach((line) => {
        const item = findItem(state, line.itemId);
        const delta = request.type === "استلام" ? line.quantity : -line.quantity;
        item.stock[request.branchId] = Number(item.stock[request.branchId] || 0) + delta;
        addStockMovement(state, operation, item, request.branchId, delta, request.type, request.note || request.source);
      });
      request.status = "تمت";
      const branch = state.branches.find((entry) => entry.id === request.branchId);
      state.moves.unshift({ id: operation.id, name: request.type, text: request.source + " · " + (branch?.n || ""), date: request.date });
      addTransaction(state, operation, request.type + " مخزني", request.source, 0, request.lines.reduce((n, line) => n + line.quantity, 0));
      break;
    }
    case "stock.request.reject": {
      const request = state.stockRequests.find((entry) => entry.id === String(payload.requestId));
      if (!request || request.status !== "في انتظار الإذن") throw new Error("الإذن غير موجود أو تمت معالجته.");
      request.status = "مرفوضة";
      break;
    }
    case "stock.adjust": {
      const mode = String(payload.mode);
      const branchId = String(payload.branchId);
      const lines = payload.lines as Array<{ itemId: string; quantity: number }>;
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود أو موقوف.");
      if (!Array.isArray(lines) || !lines.length) throw new Error("أدخل كميات الأصناف.");
      if (mode === "opening" && state.openedBranches.includes(branchId)) throw new Error("تم تسجيل مخزون أول المدة لهذا الفرع من قبل.");
      lines.forEach((line) => {
        const item = findItem(state, line.itemId);
        const quantity = Number(line.quantity);
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error("أدخل كميات صحيحة.");
        const current = Number(item.stock[branchId] || 0);
        let difference = 0;
        if (mode === "opening" || mode === "set") {
          item.stock[branchId] = quantity;
          difference = quantity - current;
        } else if (mode === "waste") {
          if (quantity > current) throw new Error("كمية التالف أكبر من الرصيد المتاح.");
          item.stock[branchId] = current - quantity;
          difference = -quantity;
        } else throw new Error("نوع تسوية المخزون غير صحيح.");
        addStockMovement(state, operation, item, branchId, difference, mode === "waste" ? "التوالف والهالك" : mode === "opening" ? "مخزون أول المدة" : "تسوية سريعة", String(payload.note || ""));
      });
      if (mode === "opening") state.openedBranches.push(branchId);
      const branch = state.branches.find((x) => x.id === branchId);
      state.moves.unshift({ id: operation.id, name: mode === "opening" ? "مخزون أول المدة" : mode === "set" ? "تسوية سريعة" : "التوالف والهالك", text: String(payload.note || lines.length + " صنف") + " · " + (branch?.n || ""), date: today() });
      addTransaction(state, operation, mode === "waste" ? "توالف وهالك" : "تسوية مخزون", String(payload.note || ""), 0, totalOf(lines, (x) => x.quantity));
      break;
    }
    case "stock.count.start": {
      const branchId = String(payload.branchId);
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود.");
      if (state.counts.some((count) => count.branchId === branchId)) throw new Error("توجد جلسة جرد مفتوحة لهذا الفرع.");
      state.counts.push({
        branchId,
        start: Object.fromEntries(state.items.map((item) => [item.id, Number(item.stock[branchId] || 0)])),
        counted: {},
        openedAt: opDate
      });
      break;
    }
    case "stock.count.save": {
      const branchId = String(payload.branchId);
      if (!state.branches.some((branch) => branch.id === branchId && !branch.off)) throw new Error("الفرع غير موجود أو موقوف.");
      const session = state.counts.find((count) => count.branchId === branchId);
      if (!session) throw new Error("لا توجد جلسة جرد مفتوحة لهذا الفرع.");
      const lines = payload.lines as Array<{ itemId: string; counted: number }>;
      if (!Array.isArray(lines)) throw new Error("بيانات الجرد غير صحيحة.");
      lines.forEach((line) => {
        const item = findItem(state, line.itemId);
        const counted = Number(line.counted);
        if (!Number.isFinite(counted) || counted < 0) throw new Error("كمية الجرد غير صحيحة.");
        session.counted[item.id] = counted;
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
      entries.forEach(([itemId, rawCounted]) => {
        const item = findItem(state, itemId);
        const counted = Number(rawCounted);
        const difference = counted - Number(session.start[itemId] || 0);
        item.stock[branchId] = Math.max(Number(item.stock[branchId] || 0) + difference, 0);
        addStockMovement(state, operation, item, branchId, difference, "الجرد", "اعتماد جرد");
      });
      state.counts = state.counts.filter((x) => x.branchId !== branchId);
      state.moves.unshift({ id: operation.id, name: "الجرد", text: "اعتماد جرد " + entries.length + " صنف", date: today() });
      break;
    }
    case "transfer.create": {
      const item = findItem(state, String(payload.itemId));
      const from = String(payload.from);
      const to = String(payload.to);
      const quantity = Number(payload.quantity);
      requirePositive(quantity, "الكمية");
      if (from === to) throw new Error("اختر فرعين مختلفين.");
      if (!state.branches.some((x) => x.id === from && !x.off) || !state.branches.some((x) => x.id === to && !x.off)) throw new Error("الفرع غير موجود أو موقوف.");
      if (Number(item.stock[from] || 0) < quantity) throw new Error("الكمية غير متاحة في الفرع المصدر.");
      item.stock[from] -= quantity;
      item.stock[to] = Number(item.stock[to] || 0) + quantity;
      addStockMovement(state, operation, item, from, -quantity, "تحويل صادر", "إلى " + to);
      addStockMovement(state, operation, item, to, quantity, "تحويل وارد", "من " + from);
      state.moves.unshift({ id: operation.id, name: "تحويلات بين الفروع", text: quantity + " × " + item.n + " من " + from + " إلى " + to, date: today() });
      break;
    }
    case "balances.set": {
      const balances = payload.balances as number[];
      if (!Array.isArray(balances) || balances.length !== 3 || balances.some((x) => !Number.isFinite(Number(x)))) {
        throw new Error("أدخل الأرصدة الافتتاحية الثلاثة بشكل صحيح.");
      }
      balances.forEach((value, index) => {
        const next = Number(value);
        const difference = next - Number(state.balances[index] || 0);
        state.balances[index] = next;
        addLedger(state, operation, index, difference, "تعديل الرصيد الافتتاحي");
      });
      break;
    }
    case "expense.create": {
      const kind = payload.kind === "إيراد" ? "إيراد" : "مصروف";
      const category = String(payload.category || "").trim().slice(0, 80);
      const amount = Number(payload.amount);
      const account = Number(payload.account);
      const note = String(payload.note || "").trim().slice(0, 160);
      requirePositive(amount, "المبلغ");
      if (!category) throw new Error("بند المصروف أو الإيراد مطلوب.");
      if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("الحساب غير صحيح.");
      const direction = kind === "مصروف" ? -1 : 1;
      if (direction < 0 && amount > state.balances[account]) throw new Error("الرصيد لا يكفي.");
      state.balances[account] += direction * amount;
      if (kind === "مصروف") state.exp += amount;
      state.expenses.unshift({
        id: operation.id, date: today(), kind, category, amount, account: account as AccountIndex, note, createdBy: String(payload.createdBy || "")
      });
      addLedger(state, operation, account, direction * amount, kind + " · " + category + (note ? " · " + note : ""));
      addTransaction(state, operation, kind, category + (note ? " · " + note : ""), account, amount);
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
      addLedger(state, operation, account, direction * amount, String(payload.note || (direction > 0 ? "إيداع" : "سحب")));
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
      addLedger(state, operation, from, -amount, "تحويل إلى " + ["الخزينة", "البنك", "المحفظة"][to]);
      addLedger(state, operation, to, amount, "تحويل من " + ["الخزينة", "البنك", "المحفظة"][from]);
      state.moves.unshift({ id: operation.id, name: "التحويلات المالية", text: amount + " من الحساب " + from + " إلى " + to + " · " + String(payload.note || ""), date: today() });
      break;
    }
    case "check.create": {
      const record = payload.check as CheckRecord;
      if (!record || !String(record.no || "").trim() || !String(record.due || "")) throw new Error("أكمل بيانات الشيك.");
      requirePositive(Number(record.amount), "مبلغ الشيك");
      findParty(state, record.partyId, record.direction === "in" ? 1 : 0);
      if (record.direction !== "in" && record.direction !== "out") throw new Error("اتجاه الشيك غير صحيح.");
      if (state.checks.some((check) => check.no === String(record.no).trim())) throw new Error("رقم الشيك مسجل من قبل.");
      state.checks.unshift({ ...record, no: String(record.no).trim(), id: String(record.id || operation.id), amount: Number(record.amount), status: "منتظر" });
      break;
    }
    case "check.status": {
      const check = state.checks.find((x) => x.id === String(payload.checkId));
      if (!check || check.status !== "منتظر") throw new Error("الشيك غير موجود أو تمت معالجته.");
      const party = findParty(state, check.partyId);
      if (payload.status === "تم الصرف") {
        const account = Number(payload.account ?? 1);
        if (!Number.isInteger(account) || account < 0 || account > 2) throw new Error("الحساب غير صحيح.");
        const sign = check.direction === "in" ? 1 : -1;
        if (sign < 0 && check.amount > state.balances[account]) throw new Error("الرصيد لا يكفي لصرف الشيك.");
        state.balances[account] += sign * check.amount;
        party.bal -= check.amount;
        addPartyMovement(state, operation, party, -check.amount, "صرف / تحصيل شيك " + check.no);
        addLedger(state, operation, account, sign * check.amount, "شيك " + check.no);
        check.status = "تم الصرف";
      } else if (payload.status === "مرتد") check.status = "مرتد";
      else throw new Error("حالة الشيك غير صحيحة.");
      break;
    }
    case "bank.match": {
      const date = String(payload.date || "");
      const statement = Number(payload.statement);
      if (!date || !Number.isFinite(statement)) throw new Error("أدخل تاريخ المطابقة ورصيد الكشف.");
      const later = totalOf(state.ledger.filter((x) => x.a === 1 && x.date > date), (x) => x.amount);
      const book = state.balances[1] - later;
      state.matches.unshift({ id: operation.id, date, statement, book });
      break;
    }
    default:
      throw new Error("نوع العملية غير مدعوم: " + operation.type);
  }

  return recalculate(state);
}

export function getItemStock(item: ShopItem, branchId?: string) {
  if (branchId) return Number(item.stock?.[branchId] || 0);
  return stockOf(item);
}

export function getAvailableReturnQuantity(state: ShopSnapshot, sourceId: string, itemId: string) {
  const source = state.docs.find((x) => x.id === sourceId);
  if (!source) return 0;
  const sold = totalOf(source.cart.filter((x) => x.itemId === itemId), (x) => x.q);
  const returned = totalOf(state.docs.filter((x) => x.refId === sourceId), (doc: InvoiceDoc) =>
    totalOf(doc.cart.filter((x: InvoiceLine) => x.itemId === itemId), (x: InvoiceLine) => x.q)
  );
  return Math.max(0, sold - returned);
}

export function formatMoney(value: number) {
  return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " ج.م";
}