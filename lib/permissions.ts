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

export const HRMS_TABS = [
  "لوحة HRMS", "الموظفون", "الحضور والانصراف", "الإجازات", "المرتبات",
  "السلف والقروض", "الورديات", "الجزاءات والمكافآت", "التوظيف", "التقييمات", "التقارير"
] as const;

export function getHrmsTabsForRole(snapshot: ShopSnapshot, role: string): string[] {
  const normalized = String(role || "").trim().toLowerCase();
  if (isPrivilegedRole(normalized)) return [...HRMS_TABS];
  if (!canAccessPage(snapshot, role, "نظام إدارة الموارد البشرية (HRMS)", "view")) return [];
  if (normalized === "موظف" || normalized === "employee") {
    return ["لوحة HRMS", "الحضور والانصراف", "الإجازات", "المرتبات", "التقييمات"];
  }
  if (normalized === "المحاسبة" || normalized === "accounting") {
    return ["لوحة HRMS", "المرتبات", "السلف والقروض", "التقارير"];
  }
  if (normalized === "المدير" || normalized === "manager") {
    return ["لوحة HRMS", "التقييمات", "التقارير"];
  }
  return [...HRMS_TABS];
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

  if (operation.type === "hrms.loan.repayment") {
    return { page: "نظام إدارة الموارد البشرية (HRMS)", action: "edit" };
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
  if (operation.type === "user.save") {
    const user = payload.user as { id?: string } | undefined;
    return { page: "المستخدمين", action: existing(snapshot.users, String(user?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "item.save") {
    const item = payload.item as { id?: string } | undefined;
    return { page: "الأصناف", action: existing(snapshot.items, String(item?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "branch.save") {
    const branch = payload.branch as { id?: string } | undefined;
    return { page: "الفروع", action: existing(snapshot.branches, String(branch?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "seller.save") {
    const seller = payload.seller as { id?: string } | undefined;
    return { page: "البائعين", action: existing(snapshot.sellers, String(seller?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "quote.save") {
    const quote = payload.quote as { id?: string } | undefined;
    return { page: "عروض الأسعار", action: existing(snapshot.quotes, String(quote?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "purchaseOrder.save") {
    const order = payload.purchaseOrder as { id?: string } | undefined;
    return { page: "إضافة طلب شراء", action: existing(snapshot.purchaseOrders, String(order?.id || "")) ? "edit" : "add" };
  }
  if (operation.type === "stock.adjust") {
    const mode = String(payload.mode || "");
    return { page: mode === "opening" ? "مخزون أول المدة" : mode === "waste" ? "التوالف والهالك" : "تسوية سريعة", action: "edit" };
  }
  if (operation.type === "system.settings.save") {
    const input = payload.settings as ShopSnapshot["systemSettings"] | undefined;
    const changedRoles = Boolean(input && JSON.stringify(input.roles) !== JSON.stringify(snapshot.systemSettings.roles));
    const changedLists = Boolean(input && (
      JSON.stringify(input.partnerLists) !== JSON.stringify(snapshot.systemSettings.partnerLists) ||
      JSON.stringify(input.productLists) !== JSON.stringify(snapshot.systemSettings.productLists) ||
      JSON.stringify(input.generalTemplates) !== JSON.stringify(snapshot.systemSettings.generalTemplates) ||
      JSON.stringify(input.invoiceTemplates) !== JSON.stringify(snapshot.systemSettings.invoiceTemplates)
    ));
    return { page: changedRoles || changedLists ? "المستخدمين" : "الإعدادات", action: "edit" };
  }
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

function existingOperationRecord(snapshot: ShopSnapshot, operation: ShopOperation): unknown {
  const payload = operation.payload || {};
  if (operation.type === "note.delete") return snapshot.notes.find(note => note.id === String(payload.noteId || ""));
  if (operation.type === "user.save") return snapshot.users.find(user => user.id === String((payload.user as { id?: string } | undefined)?.id || ""));
  if (operation.type === "item.save") return snapshot.items.find(item => item.id === String((payload.item as { id?: string } | undefined)?.id || ""));
  if (operation.type === "branch.save") return snapshot.branches.find(branch => branch.id === String((payload.branch as { id?: string } | undefined)?.id || ""));
  if (operation.type === "seller.save") return snapshot.sellers.find(seller => seller.id === String((payload.seller as { id?: string } | undefined)?.id || ""));
  if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
    const record = payload.record as { id?: string } | undefined;
    const id = operation.type === "business.record.save" ? String(record?.id || "") : String(payload.recordId || "");
    const systems = snapshot.systemSettings.preferences?.businessSystems as Record<string, Record<string, unknown>> | undefined;
    const rows = systems?.[String(payload.systemKey || "")]?.[String(payload.moduleKey || "")];
    return Array.isArray(rows) ? rows.find(row => String((row as { id?: unknown }).id || "") === id) : undefined;
  }
  if (operation.type === "hrms.loan.repayment") return snapshot.hrms.loans.find(row => row.id === String(payload.loanId || ""));
  if (operation.type === "hrms.save" || operation.type === "hrms.status") {
    const kind = String(payload.kind || "");
    const id = operation.type === "hrms.save"
      ? String((payload.record as { id?: string } | undefined)?.id || "")
      : String(payload.recordId || "");
    const rows = snapshot.hrms[kind as keyof ShopSnapshot["hrms"]] as Array<{ id?: string }> | undefined;
    return rows?.find(row => String(row.id || "") === id);
  }
  if (operation.type === "invoice.delete") return snapshot.docs.find(doc => doc.id === String(payload.invoiceId || ""));
  if (operation.type === "user.toggle") return snapshot.users.find(user => user.id === String(payload.userId || ""));
  if (operation.type === "party.toggle") return snapshot.parties.find(party => party.id === String(payload.partyId || ""));
  if (operation.type === "item.toggle") return snapshot.items.find(item => item.id === String(payload.itemId || ""));
  if (operation.type === "branch.toggle") return snapshot.branches.find(branch => branch.id === String(payload.branchId || ""));
  if (operation.type === "seller.toggle") return snapshot.sellers.find(seller => seller.id === String(payload.sellerId || ""));
  return undefined;
}

function operationBranches(snapshot: ShopSnapshot, operation: ShopOperation): string[] {
  const payload = operation.payload || {};
  if (operation.type === "invoice.create") {
    const invoice = payload.invoice as { branchId?: string } | undefined;
    return invoice?.branchId ? [invoice.branchId] : [];
  }
  if (operation.type === "quote.save") {
    const quote = payload.quote as { branchId?: string } | undefined;
    return quote?.branchId ? [quote.branchId] : [];
  }
  if (operation.type === "purchaseOrder.save") {
    const order = payload.purchaseOrder as { branchId?: string } | undefined;
    return order?.branchId ? [order.branchId] : [];
  }
  if (operation.type === "stock.adjust" || operation.type === "stock.request" ||
      operation.type === "stock.count.start" || operation.type === "stock.count.save" ||
      operation.type === "stock.count.commit") {
    return payload.branchId ? [String(payload.branchId)] : [];
  }
  if (operation.type === "transfer.create") return [String(payload.from || ""), String(payload.to || "")].filter(Boolean);
  if (operation.type === "stock.request.approve" || operation.type === "stock.request.reject") {
    const request = snapshot.stockRequests.find(item => item.id === String(payload.requestId || ""));
    return request?.branchId ? [request.branchId] : [];
  }
  return [];
}

export function canPerformSyncOperation(
  snapshot: ShopSnapshot,
  role: string,
  operation: ShopOperation,
  username: string,
  assignedBranchId = ""
): boolean {
  // Personal notes stay private even from organization administrators.
  if (operation.type === "note.save") {
    const note = operation.payload?.note as { id?: string; ownerId?: string } | undefined;
    if (!note || String(note.ownerId || "").toLowerCase() !== username.toLowerCase()) return false;
    const existing = snapshot.notes.find(item => item.id === String(note.id || ""));
    if (existing && existing.ownerId.toLowerCase() !== username.toLowerCase()) return false;
    return canAccessPage(snapshot, role, "ملاحظاتي", existing ? "edit" : "add");
  }
  if (operation.type === "note.delete") {
    const note = snapshot.notes.find((item) => item.id === String(operation.payload?.noteId || ""));
    if (note && note.ownerId.toLowerCase() !== username.toLowerCase()) return false;
    // Deleting an already-absent note is an idempotent no-op, but still
    // requires the caller's configured delete permission.
    return canAccessPage(snapshot, role, "ملاحظاتي", "delete");
  }
  if (isPrivilegedRole(role)) return true;
  if (assignedBranchId && assignedBranchId !== "*" &&
      operationBranches(snapshot, operation).some(branch => branch !== assignedBranchId)) return false;
  const requirement = operationPage(snapshot, operation);
  if (!requirement || !requirement.page || !canAccessPage(snapshot, role, requirement.page, requirement.action)) return false;
  if (hasOwnScope(snapshot, role, requirement.page) && requirement.action !== "add") {
    const existing = existingOperationRecord(snapshot, operation);
    if (!existing || !isOwnedRecord(snapshot, existing, username)) return false;
  }
  return true;
}

export function canViewSyncOperation(
  snapshot: ShopSnapshot,
  role: string,
  operation: ShopOperation,
  username: string,
  createdBy = "",
  assignedBranchId = ""
): boolean {
  // Do not fan out another user's private note events to an administrator.
  if (operation.type === "note.save") {
    const note = operation.payload?.note as { ownerId?: string } | undefined;
    return String(note?.ownerId || "").toLowerCase() === username.toLowerCase() &&
      canAccessPage(snapshot, role, "ملاحظاتي", "view");
  }
  if (operation.type === "note.delete") {
    const note = snapshot.notes.find(item => item.id === String(operation.payload?.noteId || ""));
    return Boolean((note?.ownerId.toLowerCase() === username.toLowerCase() || (!note && createdBy.toLowerCase() === username.toLowerCase())) &&
      canAccessPage(snapshot, role, "ملاحظاتي", "view"));
  }
  if (isPrivilegedRole(role)) return true;
  if (assignedBranchId && assignedBranchId !== "*" &&
      operationBranches(snapshot, operation).some(branch => branch !== assignedBranchId)) return false;
  const requirement = operationPage(snapshot, operation);
  if (!requirement || !requirement.page || !canAccessPage(snapshot, role, requirement.page, "view")) return false;
  if (!hasOwnScope(snapshot, role, requirement.page)) return true;
  if (createdBy.toLowerCase() === username.toLowerCase()) return true;
  if (operation.type === "hrms.save") {
    const record = operation.payload?.record;
    return isEmployeeRecord(snapshot, record, username);
  }
  const existing = existingOperationRecord(snapshot, operation);
  return Boolean(existing && isOwnedRecord(snapshot, existing, username));
}

function hasOwnScope(snapshot: ShopSnapshot, role: string, page: string): boolean {
  const permission = snapshot.systemSettings.roles.find(item => item.name === role)?.permissions?.[page] as PermissionValue | undefined;
  return permission?.scope === "الخاص به فقط";
}

function isEmployeeRecord(snapshot: ShopSnapshot, value: unknown, username: string): boolean {
  if (!value || typeof value !== "object") return false;
  const employeeId = String((value as Record<string, unknown>).employeeId || "");
  if (!employeeId) return false;
  return snapshot.hrms.employees.some(employee =>
    employee.id === employeeId && String(employee.username || "").toLowerCase() === username.toLowerCase()
  );
}

function isOwnedRecord(snapshot: ShopSnapshot, value: unknown, username: string): boolean {
  return isOwnedBy(value, username) || isEmployeeRecord(snapshot, value, username);
}

function isOwnedBy(value: unknown, username: string): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const ownerValues = [record.createdBy, record.createdByUsername, record.ownerId, record.username, record.assignedTo];
  return ownerValues.some(item => String(item || "").toLowerCase() === username.toLowerCase());
}

function filterOwned<T>(rows: T[], username: string): T[] {
  return rows.filter(row => isOwnedBy(row, username));
}

function scrubSecrets(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (/(token|secret|password|api.?key|authorization|private.?key)/i.test(key)) continue;
    if (item && typeof item === "object" && !Array.isArray(item)) output[key] = scrubSecrets(item);
    else if (Array.isArray(item)) output[key] = item.map(entry => entry && typeof entry === "object" ? scrubSecrets(entry) : entry);
    else output[key] = item;
  }
  return output;
}

export function projectSnapshotForRole(
  snapshot: ShopSnapshot,
  role: string,
  username: string,
  branchId = ""
): ShopSnapshot {
  if (isPrivilegedRole(role)) {
    return {
      ...snapshot,
      notes: snapshot.notes.filter(note => String(note.ownerId || "").toLowerCase() === username.toLowerCase())
    };
  }
  const has = (page: string) => canAccessPage(snapshot, role, page, "view");
  const own = <T,>(page: string, rows: T[]): T[] =>
    hasOwnScope(snapshot, role, page) ? filterOwned(rows, username) : rows;
  const projected = { ...snapshot };

  projected.notes = has("ملاحظاتي") ? snapshot.notes.filter(note => note.ownerId.toLowerCase() === username.toLowerCase()) : [];

  if (!has("المبيعات") && !has("تقارير المبيعات")) projected.week = [0, 0, 0, 0, 0, 0, 0];
  if (!has("المشتريات")) projected.buy = 0;
  if (!has("المصروفات والإيرادات")) projected.exp = 0;
  if (!has("العملاء والموردون") && !has("إضافة عميل") && !has("إضافة مورد")) {
    projected.receivables = 0;
    projected.payables = 0;
  }

  const canTransact = has("إضافة فاتورة") || has("المبيعات") || has("المشتريات") ||
    has("نقاط البيع") || has("إضافة طلب شراء") || has("السداد");
  const canReadProducts = has("الأصناف") || has("المخزون") || canTransact;
  const canReadParties = has("العملاء والموردون") || has("إضافة عميل") || has("إضافة مورد") || canTransact;

  projected.docs = snapshot.docs.filter(doc => {
    const page = doc.name.includes("مشتريات") ? "المشتريات" : "المبيعات";
    return has(page) && (hasOwnScope(snapshot, role, page) ? isOwnedBy(doc, username) : true);
  });
  projected.quotes = has("عروض الأسعار") ? own("عروض الأسعار", snapshot.quotes) : [];
  projected.purchaseOrders = has("إضافة طلب شراء") ? own("إضافة طلب شراء", snapshot.purchaseOrders) : [];
  if (has("الأصناف") || has("المخزون")) {
    projected.items = own(has("الأصناف") ? "الأصناف" : "المخزون", snapshot.items);
  } else if (canTransact) {
    projected.items = snapshot.items.filter(item => !item.off).map(item => ({
      ...item,
      cost: 0,
      min: 0,
      stock: branchId && branchId !== "*"
        ? { [branchId]: Number(item.stock?.[branchId] || 0) }
        : Object.fromEntries(snapshot.branches.filter(branch => !branch.off).map(branch => [branch.id, Number(item.stock?.[branch.id] || 0)]))
    }));
  } else {
    projected.items = [];
  }
  const canReadCost = has("المشتريات") || has("المخزون") || has("المالية والمحاسبة");
  projected.items = projected.items.map(item => canReadCost ? item : { ...item, cost: 0 });
  projected.docs = projected.docs.map(doc => canReadCost ? doc : {
    ...doc,
    cart: doc.cart.map(line => ({ ...line, cost: 0 }))
  });
  projected.categories = canReadProducts ? snapshot.categories : [];
  projected.stockLog = has("المخزون") || has("تقارير المخزون") ? own("المخزون", snapshot.stockLog) : [];
  projected.stockRequests = has("المخزون") ? own("المخزون", snapshot.stockRequests) : [];
  projected.counts = has("الجرد") ? own("الجرد", snapshot.counts) : [];
  projected.moves = has("تحويلات بين الفروع") || has("المخزون") ? own("تحويلات بين الفروع", snapshot.moves) : [];

  if (has("العملاء والموردون") || has("إضافة عميل") || has("إضافة مورد")) {
    projected.parties = own("العملاء والموردون", snapshot.parties);
  } else if (canTransact) {
    projected.parties = snapshot.parties.filter(party => !party.off).map(party => ({
      id: party.id, n: party.n, phone: "", c: party.c, bal: 0, off: party.off,
      kind: party.kind, code: party.code, contacts: [], attachments: [], notes: ""
    }));
  } else {
    projected.parties = [];
  }
  projected.partyLog = has("العملاء والموردون") ? own("العملاء والموردون", snapshot.partyLog) : [];
  projected.users = has("المستخدمين") ? own("المستخدمين", snapshot.users) : [];
  projected.sellers = has("البائعين") ? own("البائعين", snapshot.sellers) : [];

  if (!has("نظام إدارة الموارد البشرية (HRMS)")) {
    projected.hrms = { employees: [], attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [] };
  } else {
    const employeeIds = new Set(snapshot.hrms.employees
      .filter(employee => String(employee.username || "").toLowerCase() === username.toLowerCase())
      .map(employee => employee.id));
    const employeeRows = (rows: ShopSnapshot["hrms"]["employees"]) =>
      hasOwnScope(snapshot, role, "نظام إدارة الموارد البشرية (HRMS)")
        ? rows.filter(row => isOwnedBy(row, username) || String(row.username || "").toLowerCase() === username.toLowerCase())
        : rows;
    const employeeRelatedRows = <T extends { id: string; employeeId?: string }>(rows: T[]): T[] =>
      hasOwnScope(snapshot, role, "نظام إدارة الموارد البشرية (HRMS)")
        ? rows.filter(row => isOwnedBy(row, username) || employeeIds.has(String(row.employeeId || "")))
        : rows;
    projected.hrms = {
      employees: employeeRows(snapshot.hrms.employees),
      attendance: employeeRelatedRows(snapshot.hrms.attendance),
      leaves: employeeRelatedRows(snapshot.hrms.leaves),
      payroll: employeeRelatedRows(snapshot.hrms.payroll),
      loans: employeeRelatedRows(snapshot.hrms.loans),
      shifts: employeeRows(snapshot.hrms.shifts),
      rewards: employeeRelatedRows(snapshot.hrms.rewards),
      applicants: employeeRows(snapshot.hrms.applicants),
      evaluations: employeeRelatedRows(snapshot.hrms.evaluations)
    };
  }

  const businessSystems = (snapshot.systemSettings.preferences?.businessSystems || {}) as Record<string, Record<string, unknown>>;
  const filteredSystems: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(businessSystems)) {
    const page = BUSINESS_PAGES[key];
    if (!page || !has(page)) continue;
    const modules = value && typeof value === "object" ? value : {};
    filteredSystems[key] = hasOwnScope(snapshot, role, page)
      ? Object.fromEntries(Object.entries(modules).map(([module, records]) => [
          module,
          Array.isArray(records) ? filterOwned(records, username) : records
        ]))
      : modules;
  }
  const rawPreferences = snapshot.systemSettings.preferences || {};
  const safePreferences = has("الإعدادات") ? scrubSecrets(rawPreferences) : {};
  projected.systemSettings = {
    ...snapshot.systemSettings,
    preferences: { ...safePreferences, businessSystems: filteredSystems }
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
  } else {
    projected.balances = [
      has("المالية والمحاسبة") || has("الخزينة") ? snapshot.balances[0] : 0,
      has("المالية والمحاسبة") || has("البنوك") ? snapshot.balances[1] : 0,
      has("المالية والمحاسبة") || has("المحافظ") ? snapshot.balances[2] : 0
    ];
    const expensePage = has("المصروفات والإيرادات") ? "المصروفات والإيرادات" : "المالية والمحاسبة";
    projected.expenses = has(expensePage) ? own(expensePage, snapshot.expenses) : [];
    projected.journalEntries = has("المالية والمحاسبة") ? own("المالية والمحاسبة", snapshot.journalEntries) : [];
    projected.vouchers = has("السداد") ? own("السداد", snapshot.vouchers) : [];
    projected.checks = has("الشيكات") ? own("الشيكات", snapshot.checks) : [];
    const ledgerPage = has("كشف حساب تفصيلي") ? "كشف حساب تفصيلي" : has("الخزينة") ? "الخزينة" : has("البنوك") ? "البنوك" : "المحافظ";
    projected.ledger = has(ledgerPage) ? own(ledgerPage, snapshot.ledger) : [];
    projected.transactions = has("مركز التقارير") ? own("مركز التقارير", snapshot.transactions) : [];
  }

  if (branchId && branchId !== "*") {
    projected.branches = snapshot.branches.filter(branch => branch.id === branchId)
      .map(branch => ({ id: branch.id, key: branch.key, n: branch.n, primary: branch.primary, off: branch.off }));
    projected.docs = projected.docs.filter(record => record.branchId === branchId);
    projected.quotes = projected.quotes.filter(record => record.branchId === branchId);
    projected.purchaseOrders = projected.purchaseOrders.filter(record => record.branchId === branchId);
    projected.items = projected.items.map(item => ({ ...item, stock: { [branchId]: Number(item.stock?.[branchId] || 0) } }));
    projected.stockLog = projected.stockLog.filter(record => record.branchId === branchId);
    projected.stockRequests = projected.stockRequests.filter(record => record.branchId === branchId);
    projected.counts = projected.counts.filter(record => record.branchId === branchId);
  } else if (!has("الفروع") && canTransact) {
    projected.branches = snapshot.branches.filter(branch => !branch.off).map(branch => ({
      id: branch.id, key: branch.key, n: branch.n, primary: branch.primary, off: branch.off
    }));
  } else if (!has("الفروع")) {
    projected.branches = [];
  } else {
    projected.branches = own("الفروع", snapshot.branches);
  }
  projected.lowStockCount = has("المخزون") || has("الأصناف") || has("تقارير المخزون") ? projected.items.filter(item => Object.values(item.stock || {}).reduce((sum, quantity) => sum + Number(quantity || 0), 0) < Number(item.min || 0)).length : 0;
  return projected;
}
