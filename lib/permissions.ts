import type { ShopOperation, ShopSnapshot } from "@/lib/shop-data";

type PermissionAction = "view" | "add" | "edit" | "delete";
type PermissionValue = { view?: boolean; add?: boolean; edit?: boolean; delete?: boolean; scope?: string };

const BUSINESS_PAGES: Record<string, string> = {
  clinic: "نظام إدارة العيادات",
  pharmacy: "نظام إدارة الصيدليات",
  gym: "نظام إدارة الجيمات",
  "real-estate": "نظام إدارة العقارات",
  "computer-shop": "نظام إدارة محلات الكمبيوتر",
  "law-office": "نظام إدارة مكاتب المحاماة",
  "spare-parts": "نظام إدارة قطع الغيار",
  salon: "نظام إدارة صالونات الحلاقة",
  "flight-booking": "نظام إدارة حجز الطيران",
  "driving-school": "نظام إدارة مدارس تعليم القيادة"
};

export function isPrivilegedRole(role: string): boolean {
  return ["owner", "admin"].includes(String(role || "").toLowerCase());
}

export function canAccessPage(snapshot: ShopSnapshot, role: string, page: string, action: PermissionAction = "view"): boolean {
  if (page === "الرئيسية" || isPrivilegedRole(role)) return true;
  const configured = snapshot.systemSettings.roles.find((item) => item.name === role);
  const permission = configured?.permissions?.[page] as PermissionValue | undefined;
  return Boolean(permission && permission[action] === true);
}

function operationPage(snapshot: ShopSnapshot, operation: ShopOperation): { page: string; action: PermissionAction } | null {
  const payload = operation.payload || {};
  const existing = (collection: unknown, id: string) =>
    Array.isArray(collection) && collection.some((row) => row && typeof row === "object" && String((row as { id?: unknown }).id || "") === id);

  if (operation.type === "note.save" || operation.type === "note.delete") {
    const note = payload.note as { id?: string } | undefined;
    const id = operation.type === "note.save" ? String(note?.id || "") : String(payload.noteId || "");
    return { page: "ملاحظاتي", action: operation.type === "note.delete" ? "delete" : existing(snapshot.notes, id) ? "edit" : "add" };
  }

  if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
    const systemKey = String(payload.systemKey || "");
    const moduleKey = String(payload.moduleKey || "");
    const system = snapshot.systemSettings.preferences?.businessSystems as Record<string, Record<string, unknown>> | undefined;
    const rows = system?.[systemKey]?.[moduleKey];
    const record = payload.record as { id?: string } | undefined;
    const id = operation.type === "business.record.save" ? String(record?.id || "") : String(payload.recordId || "");
    return {
      page: BUSINESS_PAGES[systemKey] || "",
      action: operation.type === "business.record.delete" ? "delete" : existing(rows, id) ? "edit" : "add"
    };
  }

  if (operation.type === "hrms.save" || operation.type === "hrms.status") {
    const kind = String(payload.kind || "");
    const rows = snapshot.hrms[kind as keyof ShopSnapshot["hrms"]] as unknown;
    const record = payload.record as { id?: string } | undefined;
    const id = operation.type === "hrms.save" ? String(record?.id || "") : String(payload.recordId || "");
    return {
      page: "نظام إدارة الموارد البشرية (HRMS)",
      action: operation.type === "hrms.status" ? "edit" : existing(rows, id) ? "edit" : "add"
    };
  }

  const fixed: Record<string, { page: string; action: PermissionAction }> = {
    "rename": { page: "الإعدادات", action: "edit" },
    "finance.account.save": { page: "المالية والمحاسبة", action: "edit" },
    "finance.account.delete": { page: "المالية والمحاسبة", action: "delete" },
    "finance.entry.save": { page: "المالية والمحاسبة", action: "add" },
    "finance.entry.status": { page: "المالية والمحاسبة", action: "edit" },
    "finance.treasury.save": { page: "المالية والمحاسبة", action: "edit" },
    "finance.center.save": { page: "المالية والمحاسبة", action: "edit" },
    "finance.period.close": { page: "المالية والمحاسبة", action: "edit" },
    "purchaseOrder.save": { page: "إضافة طلب شراء", action: "add" },
    "item.save": { page: "الأصناف", action: "edit" },
    "item.toggle": { page: "الأصناف", action: "edit" },
    "branch.save": { page: "الفروع", action: "edit" },
    "branch.toggle": { page: "الفروع", action: "edit" },
    "seller.save": { page: "البائعين", action: "edit" },
    "seller.toggle": { page: "البائعين", action: "edit" },
    "user.save": { page: "المستخدمين", action: "edit" },
    "user.toggle": { page: "المستخدمين", action: "edit" },
    "quote.save": { page: "عروض الأسعار", action: "add" },
    "quote.delete": { page: "عروض الأسعار", action: "delete" },
    "quote.converted": { page: "عروض الأسعار", action: "edit" },
    "category.save": { page: "الأصناف", action: "edit" },
    "category.delete": { page: "الأصناف", action: "delete" },
    "stock.request": { page: "المخزون", action: "add" },
    "stock.request.approve": { page: "المخزون", action: "edit" },
    "stock.request.reject": { page: "المخزون", action: "edit" },
    "stock.adjust": { page: "تسوية سريعة", action: "edit" },
    "stock.count.start": { page: "الجرد", action: "add" },
    "stock.count.save": { page: "الجرد", action: "edit" },
    "stock.count.commit": { page: "الجرد", action: "edit" },
    "transfer.create": { page: "تحويلات بين الفروع", action: "add" },
    "balances.set": { page: "الرصيد الافتتاحي", action: "edit" },
    "expense.create": { page: "المصروفات والإيرادات", action: "add" },
    "account.adjust": { page: "الخزينة", action: "edit" },
    "money.transfer": { page: "التحويلات المالية", action: "add" },
    "check.create": { page: "الشيكات", action: "add" },
    "check.status": { page: "الشيكات", action: "edit" },
    "bank.match": { page: "المطابقة البنكية", action: "edit" }
  };
  if (fixed[operation.type]) return fixed[operation.type];

  if (operation.type === "invoice.create") {
    const invoice = payload.invoice as { name?: string } | undefined;
    const name = String(invoice?.name || "");
    return { page: name.includes("مشتريات") ? "المشتريات" : "المبيعات", action: "add" };
  }
  if (operation.type === "voucher.create") return { page: "السداد", action: "add" };
  if (operation.type === "party.save") {
    const party = payload.party as { id?: string } | undefined;
    return { page: "العملاء والموردون", action: existing(snapshot.parties, String(party?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "party.toggle") return { page: "العملاء والموردون", action: "edit" };
  if (operation.type === "invoice.delete") return { page: "المبيعات", action: "delete" };
  return null;
}

export function canPerformSyncOperation(snapshot: ShopSnapshot, role: string, operation: ShopOperation, username: string): boolean {
  if (isPrivilegedRole(role)) return true;
  if (operation.type === "note.save") {
    const note = operation.payload?.note as { ownerId?: string } | undefined;
    if (String(note?.ownerId || "").toLowerCase() !== username.toLowerCase()) return false;
  }
  if (operation.type === "note.delete") {
    const note = snapshot.notes.find((item) => item.id === String(operation.payload?.noteId || ""));
    if (note && note.ownerId.toLowerCase() !== username.toLowerCase()) return false;
  }
  const requirement = operationPage(snapshot, operation);
  return Boolean(requirement && requirement.page && canAccessPage(snapshot, role, requirement.page, requirement.action));
}

export function canViewSyncOperation(snapshot: ShopSnapshot, role: string, operation: ShopOperation): boolean {
  if (isPrivilegedRole(role)) return true;
  const requirement = operationPage(snapshot, operation);
  return Boolean(requirement && requirement.page && canAccessPage(snapshot, role, requirement.page, "view"));
}

export function projectSnapshotForRole(snapshot: ShopSnapshot, role: string, username: string): ShopSnapshot {
  if (isPrivilegedRole(role)) return snapshot;
  const has = (page: string) => canAccessPage(snapshot, role, page, "view");
  const projected = { ...snapshot };
  projected.notes = snapshot.notes.filter(note => note.ownerId.toLowerCase() === username.toLowerCase());

  if (!has("المبيعات") && !has("المشتريات") && !has("إضافة فاتورة")) projected.docs = [];
  if (!has("الأصناف") && !has("المخزون")) {
    projected.items = [];
    projected.categories = [];
    projected.stockLog = [];
    projected.stockRequests = [];
    projected.counts = [];
    projected.moves = [];
  }
  if (!has("العملاء والموردون") && !has("إضافة عميل") && !has("إضافة مورد")) {
    projected.parties = [];
    projected.partyLog = [];
  }
  if (!has("ملاحظاتي")) projected.notes = [];
  if (!has("المستخدمين")) projected.users = [];
  if (!has("نظام إدارة الموارد البشرية (HRMS)")) {
    projected.hrms = { employees: [], attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [] };
  }
  const businessSystems = (snapshot.systemSettings.preferences?.businessSystems || {}) as Record<string, unknown>;
  const filteredSystems: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(businessSystems)) {
    const page = BUSINESS_PAGES[key];
    if (page && has(page)) filteredSystems[key] = value;
  }
  projected.systemSettings = {
    ...snapshot.systemSettings,
    preferences: { ...(snapshot.systemSettings.preferences || {}), businessSystems: filteredSystems }
  };
  if (!has("المالية والمحاسبة") && !has("الخزينة") && !has("المصروفات والإيرادات") && !has("السداد")) {
    projected.balances = [0, 0, 0];
    projected.week = [0, 0, 0, 0, 0, 0, 0];
    projected.buy = 0;
    projected.exp = 0;
    projected.expenses = [];
    projected.journalEntries = [];
    projected.ledger = [];
    projected.vouchers = [];
    projected.checks = [];
    projected.transactions = [];
    projected.receivables = 0;
    projected.payables = 0;
  }
  if (!has("الفروع")) projected.branches = snapshot.branches.map(branch => ({
    id: branch.id, key: branch.key, n: branch.n, primary: branch.primary, off: branch.off
  }));
  return projected;
}
