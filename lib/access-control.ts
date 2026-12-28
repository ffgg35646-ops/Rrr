import type { ShopOperation, ShopSnapshot } from "./shop-data";

export type PermissionAction = "add" | "view" | "edit" | "delete";
export type AccessContext = { privileged: boolean; roleName?: string; branchId?: string; branchIds?: string[]; username?: string };

export function canReopenAccountingPeriod(access: AccessContext): boolean {
  if (access.privileged) return true;
  const role = String(access.roleName || "").trim().toLowerCase();
  return ["owner", "admin", "manager", "مدير", "مدير النظام"].includes(role);
}

export function canDecideBusinessReturn(access: AccessContext): boolean {
  if (access.privileged) return true;
  const role = String(access.roleName || "").trim().toLowerCase();
  return ["owner", "admin", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(role) || role.startsWith("مدير ");
}
type Permission = { add?: boolean; view?: boolean; edit?: boolean; delete?: boolean; viewPurchaseCost?: boolean };

const operationModules: Record<string, string> = {
  sale: "المبيعات", "invoice.create": "المبيعات", "quote.save": "المبيعات", "quote.delete": "المبيعات",
  "quote.converted": "المبيعات", "quote.convert": "المبيعات", "delivery.create": "المبيعات", "delivery.update": "المبيعات",
  "promotion.save": "المبيعات", "promotion.delete": "المبيعات", "cashier.discount.limit": "نقاط البيع", "shift.open": "جلسات نقاط البيع", "shift.close": "جلسات نقاط البيع", "shift.cash.transfer": "جلسات نقاط البيع",
  purchase: "المشتريات", "purchaseOrder.save": "المشتريات", "purchaseOrder.approval": "المشتريات", "purchaseOrder.receive": "المشتريات", "purchaseOrder.delete": "المشتريات",
  "item.save": "المنتجات", "item.toggle": "المنتجات", "item.delete": "المنتجات", "category.save": "المنتجات", "category.delete": "المنتجات",
  "stock.request": "المخزون", "stock.request.approve": "المخزون", "stock.request.reject": "المخزون",
  "stock.adjust": "المخزون", "stock.count.start": "المخزون", "stock.count.save": "المخزون",
  "stock.count.commit": "المخزون", "transfer.create": "المخزون",
  "party.save": "العملاء", "party.toggle": "العملاء",
  "partner.save": "الشركاء", "partner.toggle": "الشركاء", "partner.movement.create": "الشركاء",
  "crm.lead.save": "إدارة العملاء والصفقات", "crm.activity.add": "إدارة العملاء والصفقات",
  "crm.lead.convert": "إدارة العملاء والصفقات", "crm.lead.delete": "إدارة العملاء والصفقات",
  "project.save": "المشاريع والمهام", "project.delete": "المشاريع والمهام",
  "project.task.save": "المشاريع والمهام", "project.task.status": "المشاريع والمهام",
  "project.task.comment": "المشاريع والمهام", "project.task.delete": "المشاريع والمهام", "contact.save": "دليل الهاتف", "contact.delete": "دليل الهاتف", "contacts.import": "دليل الهاتف",
  "hrms.save": "الموارد البشرية", "hrms.status": "الموارد البشرية", "hrms.loan.repayment": "الموارد البشرية", "hrms.payroll.run": "الموارد البشرية", "hrms.payroll.payment": "الموارد البشرية", "hrms.payroll.payment.delete": "الموارد البشرية", "hrms.payroll.unapprove": "الموارد البشرية", "hrms.payroll.run.delete": "الموارد البشرية",
  "business.record.save": "الأنظمة المتخصصة", "business.record.delete": "الأنظمة المتخصصة",
  "user.save": "المستخدمون", "user.toggle": "المستخدمون", "branch.save": "الفروع",
  "branch.toggle": "الفروع", "seller.save": "البائعون", "seller.toggle": "البائعون",
  "system.settings.save": "الإعدادات", "data.import": "الاستيراد",
  "approval.submit": "الموافقات", "approval.decide": "الموافقات",
  "finance.account.save": "المحاسبة", "finance.account.delete": "المحاسبة",
  "finance.entry.save": "المحاسبة", "finance.entry.status": "المحاسبة",
  "finance.treasury.save": "الخزينة والبنوك", "finance.center.save": "المحاسبة",
  "finance.period.close": "المحاسبة", "finance.period.reopen": "المحاسبة", "voucher.create": "الخزينة والبنوك", "voucher.cancel": "الخزينة والبنوك",
  "expense.create": "المصروفات والإيرادات", "expense": "المصروفات والإيرادات",
  "capital.move": "الخزينة والبنوك", "balances.set": "الخزينة والبنوك",
  "account.adjust": "الخزينة والبنوك", "money.transfer": "الخزينة والبنوك",
  "check.create": "الخزينة والبنوك", "check.status": "الخزينة والبنوك",
  "bank.match": "الخزينة والبنوك", rename: "الإعدادات"
};

export function permissionModuleForOperation(operation: ShopOperation, snapshot?: ShopSnapshot): string | null {
  const hrKind = String(operation.payload?.kind || "");
  if (operation.type.startsWith("hrms.payroll.") || ((operation.type === "hrms.save" || operation.type === "hrms.status") && ["payroll", "rewards"].includes(hrKind))) return "المرتبات";
  if (operation.type.startsWith("commission.")) return "العمولات";
  if (operation.type === "item.save") {
    const item = operation.payload?.item && typeof operation.payload.item === "object" ? operation.payload.item as Record<string, unknown> : {};
    if (String(item.code || "").startsWith("BKG-") && String(item.cat || "") === "خدمات الحجوزات") return "إدارة الحجوزات";
  }
  if (operation.type === "voucher.create") {
    const voucher = operation.payload?.voucher && typeof operation.payload.voucher === "object" ? operation.payload.voucher as Record<string, unknown> : {};
    if (voucher.shiftId) return "نقاط البيع";
  }
  if (["business.record.save","business.record.delete"].includes(operation.type) && String(operation.payload?.systemKey || "") === "custom-bookings") {
    const bookingModules: Record<string, string> = {
      "module-02": "إعدادات الحجوزات", "module-03": "عملاء الحجوزات",
      "module-04": "موارد الحجوزات", "module-05": "خدمات الحجوزات",
      "module-06": "إدارة الحجوزات", "module-07": "باقات الحجوزات",
      "module-08": "إدارة الحجوزات", "module-09": "إدارة الحجوزات",
      "module-11": "اشتراكات الحجوزات"
    };
    return bookingModules[String(operation.payload?.moduleKey || "")] || "إدارة الحجوزات";
  }
  if (operation.type === "expense.create" && operation.payload?.shiftId) return "نقاط البيع";
  if (operation.type === "invoice.cancel" || operation.type === "invoice.replace") {
    const invoiceId = String(operation.payload?.invoiceId || "");
    const invoice = snapshot?.docs.find((entry) => entry.id === invoiceId);
    if (!invoice) return null;
    const name = String(invoice.originalName || invoice.name || "");
    if (name.includes("مشتريات")) return "المشتريات";
    if (invoice.shiftId) return "نقاط البيع";
    return "المبيعات";
  }
  if (operation.type === "invoice.create") {
    const invoice = operation.payload?.invoice;
    const row = invoice && typeof invoice === "object" ? invoice as Record<string, unknown> : {};
    const name = String(row.name || "");
    if (name.includes("مشتريات")) return "المشتريات";
    if (row.shiftId) return "نقاط البيع";
    return "المبيعات";
  }
  if (operation.type === "invoice.draft.save") {
    const draft = operation.payload?.draft;
    const row = draft && typeof draft === "object" ? draft as Record<string, unknown> : {};
    return String(row.name || "").includes("مشتريات") ? "المشتريات" : "المبيعات";
  }
  if (operation.type === "invoice.draft.delete") {
    const draft = snapshot?.invoiceDrafts.find((entry) => entry.id === String(operation.payload?.draftId || ""));
    const draftName = String(operation.payload?.name || draft?.name || "");
    if (!draftName) return null;
    return draftName.includes("مشتريات") ? "المشتريات" : "المبيعات";
  }
  return operationModules[operation.type] || null;
}

function findPayloadId(payload: Record<string, unknown> | undefined): string {
  if (!payload) return "";
  for (const key of ["id", "recordId"]) if (typeof payload[key] === "string" && payload[key]) return String(payload[key]);
  for (const key of ["item", "user", "branch", "seller", "party", "purchaseOrder", "record", "project", "task", "quote", "entry", "account", "treasury", "center", "partner"]) {
    const value = payload[key];
    if (value && typeof value === "object" && "id" in value && typeof (value as { id?: unknown }).id === "string") return String((value as { id: string }).id);
  }
  return "";
}

function containsRecordId(value: unknown, id: string, depth = 0): boolean {
  if (!id || depth > 6 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((entry) => containsRecordId(entry, id, depth + 1));
  const record = value as Record<string, unknown>;
  if (String(record.id || "") === id) return true;
  return Object.values(record).some((entry) => containsRecordId(entry, id, depth + 1));
}

export function permissionActionForOperation(snapshot: ShopSnapshot, operation: ShopOperation): Exclude<PermissionAction, "view"> {
  if (["hrms.payroll.payment", "hrms.payroll.unapprove", "commission.payout"].includes(operation.type)) return "edit";
  if (operation.type === "invoice.cancel" || operation.type === "voucher.cancel" || operation.type === "invoice.draft.delete") return "delete";
  if (operation.type === "invoice.replace") return "edit";
  if (operation.type === "finance.account.save") {
    const input = operation.payload?.account;
    const account = input && typeof input === "object" ? input as Record<string, unknown> : {};
    const code = String(operation.payload?.originalCode || account.code || "");
    return code && snapshot.financeAccounts.some((entry) => entry.code === code) ? "edit" : "add";
  }
  if (operation.type === "hrms.loan.repayment") return "edit";
  if (operation.type === "purchaseOrder.receive") return "edit";
  if (operation.type === "quote.convert") return "edit";
  if (operation.type === "purchaseOrder.delete") return "delete";
  if (operation.type.endsWith(".delete")) return "delete";
  if (operation.type.endsWith(".toggle") || operation.type.endsWith(".status") ||
      operation.type.endsWith(".approval") || operation.type.endsWith(".approve") || operation.type.endsWith(".reject") || operation.type.endsWith(".decide") ||
      operation.type.endsWith(".close") || operation.type.endsWith(".commit") ||
      operation.type.endsWith(".update") || operation.type === "system.settings.save" ||
      operation.type === "rename" || operation.type === "balances.set" ||
      operation.type === "capital.move" || operation.type === "account.adjust" ||
      operation.type === "money.transfer" || operation.type === "check.status" ||
      operation.type === "bank.match" || operation.type === "stock.count.start") return "edit";
  if (operation.type === "invoice.draft.save") {
    const draft = operation.payload?.draft && typeof operation.payload.draft === "object" ? operation.payload.draft as Record<string, unknown> : {};
    const id = String(draft.id || "");
    return id && snapshot.invoiceDrafts.some((entry) => entry.id === id) ? "edit" : "add";
  }
  if (operation.type.endsWith(".save")) {
    const id = findPayloadId(operation.payload);
    return id && containsRecordId(snapshot, id) ? "edit" : "add";
  }
  return "add";
}

export function hasModulePermission(snapshot: ShopSnapshot, access: AccessContext, module: string, action: PermissionAction): boolean {
  if (access.privileged) return true;
  const role = snapshot.systemSettings.roles.find((item) => item.name === access.roleName);
  const legacyModule = module === "جلسات نقاط البيع" ? "نقاط البيع" : module === "المنتجات" ? "المخزون" : "";
  const permission = (role?.permissions?.[module] || (legacyModule ? role?.permissions?.[legacyModule] : undefined)) as Permission | undefined;
  return Boolean(permission && permission[action] === true);
}

export const HRMS_NAVIGATION_PAGE_TABS: Record<string, string> = {
  "لوحة HRMS": "لوحة HRMS",
  "الموظفون": "الموظفون",
  "الحضور والانصراف": "الحضور والانصراف",
  "الإجازات": "الإجازات",
  "المرتبات": "المرتبات",
  "مسيرات الرواتب": "مسيرات الرواتب",
  "السلف والقروض": "السلف والقروض",
  "ورديات الموظفين": "الورديات",
  "الجزاءات والمكافآت": "الجزاءات والمكافآت",
  "العقود": "العقود",
  "التوظيف": "التوظيف",
  "التقييمات": "التقييمات",
  "تقارير الموارد البشرية": "التقارير"
};
export const HRMS_NAVIGATION_PAGES = Object.keys(HRMS_NAVIGATION_PAGE_TABS);
export function getHRMSTabForNavigationPage(page: string): string {
  return HRMS_NAVIGATION_PAGE_TABS[page] || page;
}

export function getAllowedHRMSTabs(
  tabs: string[],
  permissions: { canViewHRMS: boolean; canViewPayroll: boolean; employeeSelfService: boolean }
): string[] {
  if (!permissions.canViewHRMS) return [];
  const employeeTabs = new Set(["لوحة HRMS", "الحضور والانصراف", "الإجازات", "المرتبات", "التقييمات"]);
  const roleTabs = permissions.employeeSelfService ? [...employeeTabs].filter(tab => tabs.includes(tab)) : tabs;
  return permissions.canViewPayroll ? roleTabs : roleTabs.filter(tab => tab !== "مسيرات الرواتب" && tab !== "المرتبات");
}

export function canViewPurchaseCost(snapshot: ShopSnapshot, access: AccessContext): boolean {
  if (access.privileged) return true;
  const role = snapshot.systemSettings.roles.find((item) => item.name === access.roleName);
  return role?.permissions?.["المخزون"]?.viewPurchaseCost === true;
}


export function canAccessHRMSOperation(snapshot: ShopSnapshot, access: AccessContext, operation: ShopOperation): boolean {
  if (access.privileged) return true;
  const allowedBranchIds = new Set([...(access.branchIds || []), ...(access.branchId ? [access.branchId] : [])].filter(Boolean));
  const allBranches = allowedBranchIds.has("*");
  if (!allBranches && allowedBranchIds.size === 0) return false;
  const branchMatches = (value: unknown) => allBranches || allowedBranchIds.has(String(value || ""));
  const payload = operation.payload || {};
  const kind = String(payload.kind || "");
  if (operation.type === "hrms.payroll.run") {
    const ids = Array.isArray(payload.employeeIds) ? payload.employeeIds.map(String) : [];
    return ids.length > 0 && ids.every((id) => snapshot.hrms.employees.some((employee) => employee.id === id && branchMatches(employee.branchId)));
  }
  if (["hrms.payroll.payment","hrms.payroll.payment.delete","hrms.payroll.unapprove","hrms.payroll.run.delete"].includes(operation.type)) {
    const records = operation.type === "hrms.payroll.payment"
      ? (Array.isArray(payload.payments) ? payload.payments as Array<Record<string, unknown>> : []).map(item => snapshot.hrms.payroll.find(row => row.id === String(item.recordId || "")))
      : operation.type === "hrms.payroll.run.delete"
        ? snapshot.hrms.payroll.filter(row => row.runId === String(payload.runId || ""))
        : [snapshot.hrms.payroll.find(row => row.id === String(payload.recordId || ""))];
    return records.length > 0 && records.every(record => {
      if (!record?.employeeId) return false;
      const employee = snapshot.hrms.employees.find(row => row.id === String(record.employeeId));
      return Boolean(employee && branchMatches(employee.branchId));
    });
  }
  if (operation.type === "hrms.save" && kind === "shifts") return false;
  if (allBranches) return true;
  if (operation.type === "hrms.save") {
    const incoming = payload.record && typeof payload.record === "object" ? payload.record as Record<string, unknown> : {};
    const id = String(incoming.id || "");
    if (kind === "employees") {
      const existing = snapshot.hrms.employees.find((row) => row.id === id);
      return (!existing || branchMatches(existing.branchId)) && (!incoming.branchId || branchMatches(incoming.branchId));
    }
    if (kind === "applicants") return false;
    if (kind === "payroll") {
      const existing = snapshot.hrms.payroll.find(row => row.id === id);
      const employeeId = String(incoming.employeeId || existing?.employeeId || "");
      const employee = snapshot.hrms.employees.find(row => row.id === employeeId);
      return Boolean(employee && branchMatches(employee.branchId));
    }
    const employeeId = String(incoming.employeeId || "");
    const employee = snapshot.hrms.employees.find((row) => row.id === employeeId);
    if (!employee || !branchMatches(employee.branchId)) return false;
    const rows = snapshot.hrms[kind as keyof ShopSnapshot["hrms"]] as unknown as Array<Record<string, unknown>>;
    if (!Array.isArray(rows)) return false;
    const existing = rows.find((row) => String(row.id || "") === id);
    return !existing || String(existing.employeeId || "") === employeeId;
  }
  if (operation.type === "hrms.status") {
    if (kind === "applicants") return false;
    const rows = snapshot.hrms[kind as keyof ShopSnapshot["hrms"]] as unknown as Array<Record<string, unknown>>;
    if (!Array.isArray(rows)) return false;
    const record = rows.find((row) => String(row.id || "") === String(payload.recordId || ""));
    if (!record || !record.employeeId) return false;
    const employee = snapshot.hrms.employees.find((row) => row.id === String(record.employeeId));
    if (!employee || !branchMatches(employee.branchId)) return false;
    if (String(payload.status || "") === "تم الصرف") return false;
  }
  if (operation.type === "hrms.loan.repayment") {
    const loan = snapshot.hrms.loans.find((row) => row.id === String(payload.loanId || ""));
    if (!loan?.employeeId) return false;
    const employee = snapshot.hrms.employees.find((row) => row.id === String(loan.employeeId));
    if (!employee || !branchMatches(employee.branchId)) return false;
  }
  return true;
}

export function canApproveInvoiceDiscount(snapshot: ShopSnapshot, access: AccessContext, invoice: Record<string, unknown>): boolean {
  if (String(invoice.name || "") !== "المبيعات") return true;
  const cart = Array.isArray(invoice.cart) ? invoice.cart as Array<Record<string, unknown>> : [];
  const gross = cart.reduce((sum, line) => sum + Number(line.q || 0) * Number(line.p || 0), 0);
  const discount = Number(invoice.disc || 0);
  const configured = Number(snapshot.systemSettings.preferences?.cashierDiscountLimitPercent ?? 10);
  const limit = Number.isFinite(configured) ? Math.max(0, Math.min(100, configured)) : 10;

  const linkedDeliveryOrder = invoice.deliveryOrderId
    ? snapshot.deliveryOrders.find((entry) => entry.id === String(invoice.deliveryOrderId))
    : undefined;
  const validDeliveryInvoiceLink = Boolean(linkedDeliveryOrder &&
    linkedDeliveryOrder.status === "تم التسليم" &&
    linkedDeliveryOrder.invoiceId === String(invoice.id || "") &&
    linkedDeliveryOrder.partyId === String(invoice.partyId || "") &&
    linkedDeliveryOrder.branchId === String(invoice.branchId || "") &&
    String(linkedDeliveryOrder.sourceSystem || "") === String(invoice.sourceSystem || "") &&
    linkedDeliveryOrder.lines.length === cart.length &&
    linkedDeliveryOrder.lines.every((line, index) => {
      const invoiceLine = cart[index];
      return line.itemId === String(invoiceLine.itemId || "") &&
        String(line.variantId || "") === String(invoiceLine.variantId || "") &&
        Number(line.q) === Number(invoiceLine.q || 0) &&
        Number(line.p) === Number(invoiceLine.p || 0) &&
        Number(line.cost) === Number(invoiceLine.cost || 0);
    }));
  if (invoice.deliveryOrderId && !validDeliveryInvoiceLink) return false;
  // Only the saved discount on the delivered order is promotion-approved.
  const verifiedPromotionDiscount = validDeliveryInvoiceLink && invoice.sourceSystem === "clothing"
    ? Number(linkedDeliveryOrder?.discountTotal || 0)
    : 0;
  const manualDiscount = Math.max(0, discount - verifiedPromotionDiscount);
  if (gross <= 0 || manualDiscount / gross * 100 <= limit) return true;

  const role = String(access.roleName || "").trim().toLowerCase();
  const canApprove = access.privileged || ["admin", "manager", "مدير", "مدير النظام", "مدير فرع"].includes(role);
  return canApprove && Boolean(String(invoice.discountApprovedBy || "").trim());
}

export function canAccessBranchOperation(snapshot: ShopSnapshot, access: AccessContext, operation: ShopOperation): boolean {
  if (operation.type === "note.save" || operation.type === "note.delete" || operation.type.startsWith("contact.") || operation.type === "contacts.import") return true;
  if (access.privileged) return true;
  const allowedBranchIds = new Set([...(access.branchIds || []), ...(access.branchId ? [access.branchId] : [])].filter(Boolean));
  const allBranches = allowedBranchIds.has("*");
  if (!allBranches && allowedBranchIds.size === 0) return false;
  const payload = operation.payload || {};
  const nested = (key: string) => payload[key] && typeof payload[key] === "object" ? payload[key] as Record<string, unknown> : {};
  const branchMatches = (value: unknown) => allBranches || allowedBranchIds.has(String(value || ""));
  if (operation.type === "approval.submit") return branchMatches(nested("approval").branchId);
  if (operation.type === "approval.decide") {
    const request = snapshot.approvals.find((entry) => entry.id === String(payload.approvalId || ""));
    return Boolean(request?.branchId && branchMatches(request.branchId));
  }
  if (operation.type === "voucher.create") {
    const voucher = nested("voucher");
    const shiftId = String(voucher.shiftId || "");
    if (shiftId) {
      const shift = snapshot.cashierShifts.find((entry) => entry.id === shiftId && entry.status === "مفتوحة");
      return Boolean(shift && branchMatches(shift.branchId) && (!voucher.branchId || String(voucher.branchId) === shift.branchId));
    }
  }
  if (operation.type === "expense.create") {
    const shiftId = String(payload.shiftId || "");
    if (shiftId) {
      const shift = snapshot.cashierShifts.find((entry) => entry.id === shiftId && entry.status === "مفتوحة");
      return Boolean(shift && branchMatches(shift.branchId) && (!payload.branchId || String(payload.branchId) === shift.branchId));
    }
  }
  if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
    const systemKey = String(payload.systemKey || "");
    const moduleKey = String(payload.moduleKey || "");
    const incoming = nested("record");
    const recordId = String(incoming.id || payload.recordId || payload.id || "");
    const systems = snapshot.businessSystems && typeof snapshot.businessSystems === "object"
      ? snapshot.businessSystems as Record<string, Record<string, Array<Record<string, unknown>>>>
      : {};
    const existing = (systems[systemKey]?.[moduleKey] || []).find((record) => String(record.id || "") === recordId);
    const financeId = "business-finance:" + systemKey + ":" + recordId;
    if (recordId && snapshot.expenses.some((entry) => entry.id === financeId)) return false;
    const fallbackBranchId = snapshot.branches.find((branch) => branch.primary && !branch.off)?.id || snapshot.branches.find((branch) => !branch.off)?.id;
    if (operation.type === "business.record.delete" && !existing) return false;
    if (existing?.branchId && !branchMatches(existing.branchId)) return false;
    if (incoming.branchId && !branchMatches(incoming.branchId)) return false;
    if (!branchMatches(incoming.branchId || existing?.branchId || fallbackBranchId)) return false;
  }
  const directBranch = payload.branchId || nested("invoice").branchId || nested("purchaseOrder").branchId ||
    nested("quote").branchId || nested("deliveryOrder").branchId || nested("order").branchId ||
    nested("request").branchId || nested("shift").branchId || nested("seller").branchId ||
    nested("user").branchId || nested("party").branchId || nested("partner").branchId || nested("movement").branchId ||
    nested("record").branchId;
  if (directBranch && !branchMatches(directBranch)) return false;
  if (operation.type === "invoice.cancel" || operation.type === "invoice.replace") {
    const invoice = snapshot.docs.find((entry) => entry.id === String(payload.invoiceId || ""));
    return Boolean(invoice && branchMatches(invoice.branchId));
  }
  if (operation.type === "item.delete") return false;
  if (operation.type === "item.save") {
    const incoming = nested("item");
    const existing = snapshot.items.find((row) => row.id === String(incoming.id || ""));
    const isBookingServiceItem = (item: Record<string, unknown>) =>
      String(item.code || "").startsWith("BKG-") && String(item.cat || "") === "خدمات الحجوزات" &&
      String(item.kind || "") === "service" && !Array.isArray(item.variants) &&
      Object.values(item.stock && typeof item.stock === "object" ? item.stock as Record<string, unknown> : {}).every((quantity) => Number(quantity || 0) === 0);
    if (isBookingServiceItem(incoming)) return !existing || isBookingServiceItem(existing);
    // Product details and variants are shared by all branches; branch users may only update their own stock quantities.
    if (!existing) return false;
    const stripStock = (value: Record<string, unknown>) => {
      const result = { ...value };
      delete result.id;
      delete result.stock;
      result.off = Boolean(result.off);
      const variants = Array.isArray(result.variants) ? result.variants : [];
      result.variants = variants.map((raw) => {
        const variant = raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
        delete variant.id;
        delete variant.stock;
        variant.off = Boolean(variant.off);
        return variant;
      }).sort((left, right) => String(left.code || "").localeCompare(String(right.code || "")));
      return result;
    };
    const stable = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(stable);
      if (!value || typeof value !== "object") return value;
      return Object.fromEntries(Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, stable(entry)]));
    };
    if (JSON.stringify(stable(stripStock(existing as unknown as Record<string, unknown>))) !==
        JSON.stringify(stable(stripStock(incoming)))) return false;
    return true;
  }
  if (operation.type === "purchaseOrder.save") {
    const incoming = nested("purchaseOrder");
    const existing = snapshot.purchaseOrders.find((row) => row.id === String(incoming.id || ""));
    return (!existing || branchMatches(existing.branchId)) && (!incoming.branchId || branchMatches(incoming.branchId));
  }
  if (operation.type === "quote.save") {
    const incoming = nested("quote");
    const existing = snapshot.quotes.find((row) => row.id === String(incoming.id || ""));
    const lines = Array.isArray(incoming.cart) ? incoming.cart as Array<Record<string, unknown>> : [];
    return (!existing || branchMatches(existing.branchId)) &&
      (!incoming.branchId || branchMatches(incoming.branchId)) &&
      lines.every((line) => !line.branchId || branchMatches(line.branchId));
  }
  if (operation.type === "seller.save") {
    const incoming = nested("seller");
    const existing = snapshot.sellers.find((row) => row.id === String(incoming.id || ""));
    return (!existing || branchMatches(existing.branchId)) && (!incoming.branchId || branchMatches(incoming.branchId));
  }
  if (operation.type === "user.save") {
    const incoming = nested("user");
    const existing = snapshot.users.find((row) => row.id === String(incoming.id || ""));
    const protectedRoles = new Set(["admin", "owner"]);
    const requestedRole = String(incoming.role || "").trim().toLowerCase();
    const existingRole = String(existing?.role || "").trim().toLowerCase();
    if (protectedRoles.has(requestedRole) || protectedRoles.has(existingRole) || !incoming.branchId) return false;
    if (allBranches) return true;
    const requestedBranches = Array.isArray(incoming.branchIds) ? incoming.branchIds.map(String) : [String(incoming.branchId || "")];
    return (!existing || branchMatches(existing.branchId)) && branchMatches(incoming.branchId) && requestedBranches.length > 0 && requestedBranches.every(branchMatches);
  }
  if (operation.type === "business.record.save") {
    const incoming = nested("record");
    const financeId = "business-finance:" + String(payload.systemKey || "") + ":" + String(incoming.id || "");
    if (snapshot.expenses.some((entry) => entry.id === financeId)) return false;
    const record = nested("record");
    const system = snapshot.businessSystems;
    const modules = system && typeof system === "object" ? (system as Record<string, Record<string, Array<Record<string, unknown>>>>)[String(payload.systemKey || "")] : undefined;
    const existing = modules?.[String(payload.moduleKey || "")]?.find((row) => String(row.id || "") === String(record.id || ""));
    return existing ? branchMatches(existing.branchId) && (!record.branchId || branchMatches(record.branchId)) : (!record.branchId || branchMatches(record.branchId));
  }
  if (operation.type === "business.record.delete") {
    const financeId = "business-finance:" + String(payload.systemKey || "") + ":" + String(payload.recordId || "");
    if (snapshot.expenses.some((entry) => entry.id === financeId)) return false;
    const system = snapshot.businessSystems;
    const modules = system && typeof system === "object" ? (system as Record<string, Record<string, Array<Record<string, unknown>>>>)[String(payload.systemKey || "")] : undefined;
    const record = modules?.[String(payload.moduleKey || "")]?.find((row) => String(row.id || "") === String(payload.recordId || ""));
    return Boolean(record && branchMatches(record.branchId));
  }
  if (operation.type === "delivery.update") {
    const order = snapshot.deliveryOrders.find((row) => row.id === String(payload.orderId || ""));
    return Boolean(order && branchMatches(order.branchId));
  }
  if (operation.type === "quote.delete" || operation.type === "quote.converted" || operation.type === "quote.convert") {
    const quote = snapshot.quotes.find((row) => row.id === String(payload.quoteId || ""));
    return Boolean(quote && branchMatches(quote.branchId) && (!payload.branchId || branchMatches(payload.branchId)));
  }
  if (operation.type === "purchaseOrder.approval" || operation.type === "purchaseOrder.receive" || operation.type === "purchaseOrder.delete") {
    const order = snapshot.purchaseOrders.find((row) => row.id === String(payload.purchaseOrderId || ""));
    return Boolean(order && branchMatches(order.branchId));
  }
  if (operation.type === "stock.request.approve" || operation.type === "stock.request.reject") {
    const request = snapshot.stockRequests.find((row) => row.id === String(payload.requestId || ""));
    return Boolean(request && branchMatches(request.branchId));
  }
  if (operation.type === "partner.toggle") {
    const partner = snapshot.businessPartners.find((row) => row.id === String(payload.partnerId || ""));
    return Boolean(partner && branchMatches(partner.branchId));
  }
  if (operation.type === "party.toggle") {
    const party = snapshot.parties.find((row) => row.id === String(payload.partyId || ""));
    return Boolean(party && branchMatches(party.branchId));
  }
  if (operation.type === "seller.toggle") {
    const seller = snapshot.sellers.find((row) => row.id === String(payload.sellerId || ""));
    return Boolean(seller && branchMatches(seller.branchId));
  }
  if (operation.type === "user.toggle") {
    const user = snapshot.users.find((row) => row.id === String(payload.userId || ""));
    const role = String(user?.role || "").trim().toLowerCase();
    return Boolean(user && role !== "admin" && role !== "owner" && (allBranches || branchMatches(user.branchId)));
  }
  if (operation.type === "shift.close" || operation.type === "shift.cash.transfer") {
    const shift = snapshot.cashierShifts.find((row) => row.id === String(payload.shiftId || ""));
    return Boolean(shift && branchMatches(shift.branchId));
  }
  if (operation.type === "hrms.save" || operation.type === "hrms.status" || operation.type === "hrms.loan.repayment") {
    return canAccessHRMSOperation(snapshot, access, operation);
  }
  if (operation.type === "transfer.create") return false;
  if (operation.type === "item.toggle" || operation.type === "category.save" || operation.type === "category.delete" ||
      operation.type === "promotion.save" || operation.type === "promotion.delete" || operation.type === "cashier.discount.limit" ||
      operation.type === "branch.save" || operation.type === "branch.toggle" || operation.type === "system.settings.save" ||
      operation.type === "data.import" || operation.type === "rename" || operation.type.startsWith("finance.") ||
      ["sale", "purchase", "expense", "expense.create", "voucher.create", "capital.move", "balances.set", "account.adjust", "money.transfer",
       "check.create", "check.status", "bank.match"].includes(operation.type) ||
      operation.type.startsWith("crm.") || operation.type.startsWith("project.")) return false;
  if (operation.type.startsWith("stock.")) return Boolean(directBranch && branchMatches(directBranch));
  return !directBranch || branchMatches(directBranch);
}

function operationPageForPermission(snapshot: ShopSnapshot, operation: ShopOperation): string | null {
  const type = operation.type;
  const hrKind = String(operation.payload?.kind || "");
  if (type.startsWith("hrms.payroll.") || ((type === "hrms.save" || type === "hrms.status") && hrKind === "payroll")) return "مسيرات الرواتب";
  if (type.startsWith("commission.")) return "العمولات";
  if (type === "voucher.create") {
    const voucher = operation.payload?.voucher && typeof operation.payload.voucher === "object" ? operation.payload.voucher as Record<string, unknown> : {};
    if (voucher.shiftId) return "نقاط البيع";
  }
  if (type === "expense.create" && operation.payload?.shiftId) return "نقاط البيع";
  if (type === "invoice.create") {
    const invoice = operation.payload?.invoice && typeof operation.payload.invoice === "object"
      ? operation.payload.invoice as Record<string, unknown> : {};
    return invoice.shiftId ? "نقاط البيع" : "إضافة فاتورة";
  }
  if (type === "item.save") {
    const item = operation.payload?.item && typeof operation.payload.item === "object" ? operation.payload.item as Record<string, unknown> : {};
    if (String(item.code || "").startsWith("BKG-") && String(item.cat || "") === "خدمات الحجوزات") return "الحجوزات";
  }
  if (type === "invoice.cancel" || type === "invoice.replace") {
    const invoice = snapshot.docs.find((entry) => entry.id === String(operation.payload?.invoiceId || ""));
    if (invoice?.shiftId) return "نقاط البيع";
  }
  const fixed: Record<string, string> = {
    sale: "إضافة فاتورة", "invoice.create": "إضافة فاتورة", "invoice.cancel": "مرتجع مبيعات", "invoice.replace": "مرتجع مبيعات",
    "quote.save": "عروض الأسعار", "quote.delete": "عروض الأسعار", "quote.convert": "عروض الأسعار",
    purchase: "إضافة طلب شراء", "purchaseOrder.save": "إضافة طلب شراء", "purchaseOrder.receive": "المشتريات",
    "purchaseOrder.approval": "المشتريات", "purchaseOrder.delete": "المشتريات",
    "approval.submit": "الموافقات", "approval.decide": "الموافقات",
    "item.save": "المنتجات", "item.toggle": "المنتجات", "item.delete": "المنتجات",
    "category.save": "المنتجات", "category.delete": "المنتجات",
    "party.save": "العملاء والموردون", "party.toggle": "العملاء والموردون",
    "partner.save": "الشركاء", "partner.toggle": "الشركاء", "partner.movement.create": "الشركاء",
    "user.save": "المستخدمين", "user.toggle": "المستخدمين", "branch.save": "الفروع", "branch.toggle": "الفروع",
    "seller.save": "البائعين", "seller.toggle": "البائعين",
    "hrms.save": "نظام إدارة الموارد البشرية (HRMS)", "hrms.status": "نظام إدارة الموارد البشرية (HRMS)",
    "crm.lead.save": "إدارة العملاء والصفقات", "crm.activity.add": "إدارة العملاء والصفقات",
    "crm.lead.convert": "إدارة العملاء والصفقات", "crm.lead.delete": "إدارة العملاء والصفقات",
    "project.save": "المشاريع والمهام", "project.delete": "المشاريع والمهام",
    "project.task.save": "المشاريع والمهام", "project.task.status": "المشاريع والمهام",
    "project.task.comment": "المشاريع والمهام", "project.task.delete": "المشاريع والمهام",
    "system.settings.save": "الإعدادات", "data.import": "استيراد البيانات",
    "finance.account.save": "الحسابات", "finance.account.delete": "الحسابات",
    "finance.entry.save": "الحسابات", "finance.entry.status": "الحسابات",
    "finance.treasury.save": "الخزينة", "finance.center.save": "الحسابات",
    "finance.period.close": "الحسابات", "voucher.create": "الخزينة",
    "expense.create": "المصروفات والإيرادات", expense: "المصروفات والإيرادات",
    "capital.move": "الخزينة", "balances.set": "الخزينة",
    "account.adjust": "الحسابات", "money.transfer": "التحويلات المالية",
    "check.create": "الشيكات", "check.status": "الشيكات", "bank.match": "المطابقة البنكية",
    "shift.open": "جلسات نقاط البيع", "shift.close": "جلسات نقاط البيع", "shift.cash.transfer": "جلسات نقاط البيع",
    "delivery.create": "المبيعات", "delivery.update": "المبيعات",
    "stock.request": "المخزون", "stock.request.approve": "المخزون", "stock.request.reject": "المخزون",
    "stock.adjust": "المخزون", "stock.count.start": "الجرد", "stock.count.save": "الجرد",
    "stock.count.commit": "الجرد", "transfer.create": "تحويلات بين الفروع",
    rename: "الإعدادات", "promotion.save": "إدارة نشاط الملابس", "promotion.delete": "إدارة نشاط الملابس"
  };
  if (type === "business.record.save" || type === "business.record.delete") {
    const names: Record<string, string> = {
      clinic: "نظام إدارة العيادات", pharmacy: "نظام إدارة الصيدليات", gym: "نظام إدارة الجيمات",
      "real-estate": "نظام إدارة العقارات", "computer-shop": "نظام إدارة محلات الكمبيوتر",
      "law-office": "نظام إدارة مكاتب المحاماة", "spare-parts": "نظام إدارة قطع الغيار",
      salon: "نظام إدارة صالونات الحلاقة", "flight-booking": "نظام إدارة حجز الطيران",
      "driving-school": "نظام إدارة مدارس تعليم القيادة", restaurant: "نظام إدارة المطاعم",
      cashier: "نظام الكاشير", "clothing-commerce": "نظام إدارة الملابس", "custom-bookings": "الحجوزات"
    };
    return names[String(operation.payload?.systemKey || "")] || null;
  }
  return fixed[type] || null;
}

function hasOperationPageAccess(snapshot: ShopSnapshot, access: AccessContext, operation: ShopOperation): boolean {
  if (access.privileged) return true;
  const page = operationPageForPermission(snapshot, operation);
  if (!page) return true;
  const role = snapshot.systemSettings.roles.find((item) => item.name === access.roleName);
  const setting = role?.pages?.[page];
  return setting !== false;
}

export function canApplyOperation(snapshot: ShopSnapshot, access: AccessContext, operation: ShopOperation): boolean {
  if (operation.type === "commission.payroll" && (!hasModulePermission(snapshot, access, "المرتبات", "view") || !hasModulePermission(snapshot, access, "المرتبات", "add"))) return false;
  if (operation.type === "finance.period.reopen") return canReopenAccountingPeriod(access);
  if (operation.type === "note.save" || operation.type === "note.delete" || operation.type.startsWith("contact.") || operation.type === "contacts.import") return true;
  if (access.privileged) return true;
  if (!access.branchId) return false;
  if (operation.type === "hrms.save") {
    const kind = String(operation.payload?.kind || "");
    const incoming = operation.payload?.record && typeof operation.payload.record === "object" ? operation.payload.record as Record<string, unknown> : {};
    if (kind === "employees") {
      const existing = snapshot.hrms.employees.find(row => row.id === String(incoming.id || ""));
      const salaryChanged = Object.prototype.hasOwnProperty.call(incoming, "basicSalary") && Number(incoming.basicSalary || 0) !== Number(existing?.basicSalary || 0);
      const commissionChanged = (Object.prototype.hasOwnProperty.call(incoming, "isSeller") && Boolean(incoming.isSeller) !== Boolean(existing?.isSeller)) ||
        (Object.prototype.hasOwnProperty.call(incoming, "commissionRate") && Number(incoming.commissionRate || 0) !== Number(existing?.commissionRate || 0)) ||
        (Object.prototype.hasOwnProperty.call(incoming, "commissionToPayroll") && Boolean(incoming.commissionToPayroll) !== Boolean(existing?.commissionToPayroll));
      if (salaryChanged && !hasModulePermission(snapshot, access, "المرتبات", "edit")) return false;
      if (commissionChanged && !hasModulePermission(snapshot, access, "العمولات", "edit")) return false;
    }
    if (kind === "contracts") {
      const existing = snapshot.hrms.contracts.find(row => row.id === String(incoming.id || ""));
      const salaryKeys = ["basicSalary", "allowances", "deductions", "salaryItems"];
      const salaryChanged = salaryKeys.some(key => Object.prototype.hasOwnProperty.call(incoming, key) && JSON.stringify(incoming[key] ?? null) !== JSON.stringify(existing?.[key] ?? null));
      if (salaryChanged && !hasModulePermission(snapshot, access, "المرتبات", "edit")) return false;
    }
    if (kind === "payroll") {
      const existing = snapshot.hrms.payroll.find(row => row.id === String(incoming.id || ""));
      const protectedItems = Array.isArray(existing?.salaryItems) ? existing.salaryItems.filter(item => item.source === "commission" || item.source === "reward") : [];
      const submittedItems = Array.isArray(incoming.salaryItems) ? incoming.salaryItems as Array<Record<string, unknown>> : [];
      if (protectedItems.some(oldItem => !submittedItems.some(item => String(item.id || "") === String(oldItem.id || "") && item.source === oldItem.source && Number(item.amount || 0) === Number(oldItem.amount || 0) && item.kind === oldItem.kind))) return false;
    }
  }
  const moduleName = permissionModuleForOperation(operation, snapshot);
  if (!moduleName || !hasOperationPageAccess(snapshot, access, operation)) return false;
  const action = permissionActionForOperation(snapshot, operation);
  return hasModulePermission(snapshot, access, moduleName, "view") && hasModulePermission(snapshot, access, moduleName, action);
}

export function restrictOperationForAccess(snapshot: ShopSnapshot, access: AccessContext, operation: ShopOperation): ShopOperation | null {
  if (!canViewOperation(snapshot, access, operation)) return null;
  if (access.privileged) return operation;
  if (["invoice.create", "invoice.draft.save", "quote.save"].includes(operation.type)) {
    const payload = operation.payload || {};
    const recordKey = operation.type === "invoice.create" ? "invoice" : operation.type === "invoice.draft.save" ? "draft" : "quote";
    const record = payload[recordKey] && typeof payload[recordKey] === "object" ? payload[recordKey] as Record<string, unknown> : null;
    if (record && Array.isArray(record.cart)) {
      const cart = (record.cart as Array<Record<string, unknown>>).map((line) => {
        const item = snapshot.items.find((entry) => entry.id === String(line.itemId || ""));
        if (!item) return line;
        const variant = item.variants?.find((entry) => entry.id === String(line.variantId || ""));
        const unit = item.units?.find((entry) => entry.id === String(line.unitId || ""));
        const factor = Math.max(0.000001, Number(unit?.conversionFactor || line.unitFactor || 1));
        const baseCost = Number(variant?.cost ?? item.cost ?? 0);
        return { ...line, cost: Number(unit?.cost ?? baseCost * factor) };
      });
      return { ...operation, payload: { ...payload, [recordKey]: { ...record, cart } } };
    }
  }
  if (!access.branchId && !access.branchIds?.length) return operation;
  if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
    return { ...operation, payload: { ...(operation.payload || {}), skipFinanceSync: true } };
  }
  if (operation.type !== "item.save") return operation;
  const payload = operation.payload || {};
  const incoming = payload.item && typeof payload.item === "object" ? payload.item as Record<string, unknown> : null;
  if (!incoming) return null;
  const allowedBranchIds = new Set([...(access.branchIds || []), ...(access.branchId ? [access.branchId] : [])].filter(Boolean));
  const allBranches = allowedBranchIds.has("*");
  if (!canViewPurchaseCost(snapshot, access)) {
    const itemId = String(incoming.id || "");
    const existingItem = snapshot.items.find((item) => item.id === itemId);
    const existingVariants = new Map((existingItem?.variants || []).map((variant) => [variant.id, variant]));
    const incomingVariants = Array.isArray(incoming.variants) ? incoming.variants.map((value) => {
      const variant = value && typeof value === "object" ? value as Record<string, unknown> : {};
      const oldVariant = existingVariants.get(String(variant.id || ""));
      return { ...variant, cost: Number(oldVariant?.cost || 0) };
    }) : undefined;
    const existingUnits = new Map((existingItem?.units || []).map((unit) => [unit.id, unit]));
    const incomingUnits = Array.isArray(incoming.units) ? incoming.units.map((value) => {
      const unit = value && typeof value === "object" ? value as Record<string, unknown> : {};
      const oldUnit = existingUnits.get(String(unit.id || ""));
      return { ...unit, cost: oldUnit?.cost };
    }) : undefined;
    Object.assign(incoming, {
      cost: Number(existingItem?.cost || 0),
      ...(incomingVariants ? { variants: incomingVariants } : {}),
      ...(incomingUnits ? { units: incomingUnits } : {})
    });
  }
  if (allBranches) return operation;
  const stock = incoming.stock && typeof incoming.stock === "object" ? incoming.stock as Record<string, unknown> : {};
  const variants = Array.isArray(incoming.variants) ? incoming.variants.map((value) => {
    const variant = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const variantStock = variant.stock && typeof variant.stock === "object" ? variant.stock as Record<string, unknown> : {};
    return { ...variant, stock: Object.fromEntries([...allowedBranchIds].map(id => [id, Number(variantStock[id] || 0)])) };
  }) : undefined;
  return {
    ...operation,
    payload: {
      ...payload,
      item: {
        ...incoming,
        stock: Object.fromEntries([...allowedBranchIds].map(id => [id, Number(stock[id] || 0)])),
        ...(variants ? { variants } : {})
      }
    }
  };
}

export function canViewOperation(snapshot: ShopSnapshot, access: AccessContext, operation: ShopOperation): boolean {
  if (operation.type === "finance.period.reopen") return canReopenAccountingPeriod(access);
  if (operation.type === "note.save" || operation.type === "note.delete" || operation.type.startsWith("contact.") || operation.type === "contacts.import") return true;
  if (access.privileged) return true;
  const moduleName = permissionModuleForOperation(operation, snapshot);
  if (!moduleName || !hasOperationPageAccess(snapshot, access, operation) || !hasModulePermission(snapshot, access, moduleName, "view")) return false;
  const allowedBranchIds = new Set([...(access.branchIds || []), ...(access.branchId ? [access.branchId] : [])].filter(Boolean));
  if (!allowedBranchIds.size) return false;
  if (allowedBranchIds.has("*")) return true;
  const payload = operation.payload || {};
  const nestedRecord = (key: string) => payload[key] && typeof payload[key] === "object" ? payload[key] as Record<string, unknown> : {};
  const matchesBranch = (value: unknown) => allowedBranchIds.has(String(value || ""));
  if (operation.type === "approval.submit") return matchesBranch(nestedRecord("approval").branchId);
  if (operation.type === "approval.decide") {
    const request = snapshot.approvals.find((entry) => entry.id === String(payload.approvalId || ""));
    return Boolean(request?.branchId && matchesBranch(request.branchId));
  }
  if (operation.type === "hrms.save" || operation.type === "hrms.status") {
    return canAccessHRMSOperation(snapshot, access, operation);
  }
  if (operation.type === "business.record.save") return matchesBranch(nestedRecord("record").branchId);
  if (operation.type === "business.record.delete") {
    const system = snapshot.businessSystems;
    const modules = system && typeof system === "object"
      ? (system as Record<string, Record<string, Array<Record<string, unknown>>>>)[String(payload.systemKey || "")]
      : undefined;
    const record = modules?.[String(payload.moduleKey || "")]?.find((row) => String(row.id || "") === String(payload.recordId || ""));
    return Boolean(record && matchesBranch(record.branchId));
  }
  if (operation.type === "invoice.create") return matchesBranch(nestedRecord("invoice").branchId);
  if (operation.type === "invoice.cancel" || operation.type === "invoice.replace") {
    const invoice = snapshot.docs.find((entry) => entry.id === String(payload.invoiceId || ""));
    return Boolean(invoice && matchesBranch(invoice.branchId));
  }
  if (operation.type === "delivery.create") return matchesBranch(nestedRecord("order").branchId);
  if (operation.type === "delivery.update") {
    const order = snapshot.deliveryOrders.find((entry) => entry.id === String(payload.orderId || ""));
    return Boolean(order && matchesBranch(order.branchId));
  }
  if (operation.type === "purchaseOrder.save") return matchesBranch(nestedRecord("purchaseOrder").branchId);
  if (operation.type === "purchaseOrder.approval" || operation.type === "purchaseOrder.receive" || operation.type === "purchaseOrder.delete") {
    const order = snapshot.purchaseOrders.find((entry) => entry.id === String(payload.purchaseOrderId || ""));
    return Boolean(order && matchesBranch(order.branchId));
  }
  if (operation.type === "party.save") {
    const party = nestedRecord("party");
    const existing = snapshot.parties.find((entry) => entry.id === String(party.id || ""));
    return matchesBranch(party.branchId || existing?.branchId);
  }
  if (operation.type === "party.toggle") {
    const party = snapshot.parties.find((entry) => entry.id === String(payload.partyId || ""));
    return Boolean(party && matchesBranch(party.branchId));
  }
  if (operation.type === "shift.close" || operation.type === "shift.cash.transfer") {
    const shift = snapshot.cashierShifts.find((entry) => entry.id === String(payload.shiftId || ""));
    return Boolean(shift && matchesBranch(shift.branchId));
  }
  if (operation.type === "quote.save") return matchesBranch(nestedRecord("quote").branchId);
  if (operation.type === "quote.delete" || operation.type === "quote.converted" || operation.type === "quote.convert") {
    const quote = snapshot.quotes.find((entry) => entry.id === String(payload.quoteId || ""));
    return matchesBranch(payload.branchId || quote?.branchId);
  }
  if (operation.type === "seller.save") return matchesBranch(nestedRecord("seller").branchId);
  if (operation.type === "user.save") return matchesBranch(nestedRecord("user").branchId);
  if (operation.type === "user.toggle") {
    const user = snapshot.users.find((entry) => entry.id === String(payload.userId || ""));
    return Boolean(user && matchesBranch(user.branchId));
  }
  if (operation.type === "shift.open") return matchesBranch(payload.branchId);
  if (operation.type === "branch.save") {
    const branch = nestedRecord("branch");
    return allowedBranchIds.has(String(branch.id || ""));
  }
  if (operation.type === "branch.toggle") return matchesBranch(payload.branchId);
  if (operation.type === "system.settings.save" || operation.type === "data.import" || operation.type === "rename") return false;
  if (operation.type === "seller.toggle") {
    const seller = snapshot.sellers.find((entry) => entry.id === String(payload.sellerId || ""));
    return Boolean(seller && matchesBranch(seller.branchId));
  }
  if (operation.type === "user.toggle") {
    const user = snapshot.users.find((entry) => entry.id === String(payload.userId || ""));
    return Boolean(user && matchesBranch(user.branchId));
  }
  if (operation.type === "stock.request.approve" || operation.type === "stock.request.reject") {
    const request = snapshot.stockRequests.find((entry) => entry.id === String(payload.requestId || ""));
    return Boolean(request && matchesBranch(request.branchId));
  }
  if (operation.type.startsWith("stock.") || operation.type === "stock.adjust" || operation.type === "shift.open") {
    return matchesBranch(payload.branchId || nestedRecord("shift").branchId || nestedRecord("request").branchId);
  }
  if (operation.type === "transfer.create" || ["sale", "purchase", "expense"].includes(operation.type)) return false;
  if (["المحاسبة", "الخزينة والبنوك", "المصروفات والإيرادات"].includes(moduleName)) return false;
  if (["approval.submit", "approval.decide"].includes(operation.type) ||
      operation.type.startsWith("crm.") || operation.type.startsWith("project.")) return false;
  return true;
}

export function restrictSnapshotForAccess(snapshot: ShopSnapshot, access: AccessContext): ShopSnapshot {
  if (access.privileged) return snapshot;
  const result: ShopSnapshot = { ...snapshot };
  const canView = (module: string) => hasModulePermission(snapshot, access, module, "view");
  const canUsePOS = canView("نقاط البيع") || canView("جلسات نقاط البيع");
  if (!canView("جلسات نقاط البيع")) {
    const username = String(access.username || "").trim().toLowerCase();
    result.cashierShifts = username
      ? snapshot.cashierShifts.filter((shift) => shift.status === "مفتوحة" && String(shift.cashier || "").trim().toLowerCase() === username)
      : [];
  }
  const canSeePurchaseCost = canViewPurchaseCost(snapshot, access);
  if (!canSeePurchaseCost) {
    result.items = result.items.map((item) => ({
      ...item,
      cost: 0,
      variants: item.variants?.map((variant) => ({ ...variant, cost: 0 })),
      units: item.units?.map((unit) => ({ ...unit, cost: undefined }))
    }));
  }
  if (!canView("المبيعات") && !canView("نقاط البيع")) {
    result.docs = []; result.quotes = []; result.deliveryOrders = []; result.clothingPromotions = [];
  }
  if (!canView("المشتريات")) result.purchaseOrders = [];
  if (!canView("المنتجات") && !canView("المخزون")) {
    result.items = []; result.categories = []; result.categoryParents = {};
  }
  if (!canView("المخزون")) {
    result.stockRequests = []; result.counts = [];
    result.stockLog = []; result.moves = []; result.lowStockCount = 0;
  }
  if (!canView("العملاء")) { result.parties = result.parties.filter((party) => party.id === "party-cash" || party.id === "party-supplier-cash").map((party) => ({ ...party, bal: 0 })); result.partyLog = []; result.receivables = 0; result.payables = 0; }
  if (!canView("إدارة العملاء والصفقات")) result.crmLeads = [];
  if (!canView("المشاريع والمهام")) { result.projects = []; result.projectTasks = []; }
  if (!canView("الموارد البشرية")) {
    result.hrms = {
      employees: (canUsePOS || canView("العمولات") || canView("البائعين")) ? snapshot.hrms.employees.filter(employee => employee.isSeller === true && employee.status !== "موقوف").map(employee => ({ id: employee.id, code: employee.code, name: employee.name, branchId: employee.branchId, status: employee.status, isSeller: true })) : [],
      attendance: [], leaves: [], payroll: [], loans: [], shifts: [], rewards: [], applicants: [], evaluations: [], contracts: []
    };
  } else if (!canView("المرتبات")) {
    result.hrms = {
      ...result.hrms,
      payroll: [],
      employees: result.hrms.employees.map(employee => ({ ...employee, basicSalary: undefined })),
      contracts: result.hrms.contracts.map(contract => ({ ...contract, basicSalary: undefined, allowances: undefined, deductions: undefined, salaryItems: undefined })),
      rewards: result.hrms.rewards.map(reward => ({ ...reward, amount: undefined }))
    };
  }
  if (!canView("العمولات")) {
    result.hrms.employees = result.hrms.employees.map(employee => ({ ...employee, commissionRate: undefined }));
    const preferences = result.systemSettings.preferences && typeof result.systemSettings.preferences === "object" ? result.systemSettings.preferences as Record<string, unknown> : {};
    result.systemSettings = { ...result.systemSettings, preferences: { ...preferences, commissions: { rules: [], entries: [] } } };
  }
  if (!canView("الأنظمة المتخصصة")) {
    result.businessSystems = {};
  }
  if (!canView("المستخدمون")) {
    const username = String(access.username || "").trim().toLowerCase();
    result.users = username ? snapshot.users.filter(user => String(user.user || "").trim().toLowerCase() === username) : [];
  }
  if (!canView("البائعون")) result.sellers = (canUsePOS || canView("العمولات"))
    ? snapshot.sellers.filter(seller => !seller.off).map(seller => ({ ...seller, user: canView("العمولات") ? seller.user : "", rate: canView("العمولات") ? seller.rate : 0 }))
    : [];
  if (!canView("الفروع")) { result.branches = []; result.openedBranches = []; }
  if (!canView("الموافقات")) result.approvals = [];
  if (!canView("المحاسبة") && !canView("الخزينة والبنوك") && !canView("المصروفات والإيرادات")) {
    result.balances = [0, 0, 0]; result.week = [0, 0, 0, 0, 0, 0, 0]; result.buy = 0; result.exp = 0;
    result.capitalMovements = []; result.financeAccounts = []; result.journalEntries = [];
    result.treasuries = canUsePOS
      ? snapshot.treasuries.filter((treasury) => treasury.active && ["cash","bank"].includes(treasury.type))
      : [];
    result.costCenters = []; result.accountingPeriods = [];
    result.vouchers = []; result.ledger = []; result.checks = []; result.matches = [];
    result.expenses = []; result.transactions = []; result.receivables = 0; result.payables = 0;
  } else {
    if (!canView("الخزينة والبنوك")) {
      result.balances = [0, 0, 0]; result.capitalMovements = [];
      result.treasuries = canUsePOS
        ? snapshot.treasuries.filter((treasury) => treasury.active && ["cash","bank"].includes(treasury.type))
        : [];
      result.vouchers = []; result.ledger = []; result.checks = []; result.matches = [];
    }
    if (!canView("المحاسبة")) {
      result.financeAccounts = []; result.journalEntries = []; result.costCenters = []; result.accountingPeriods = [];
    }
    if (!canView("المصروفات والإيرادات")) { result.expenses = []; result.exp = 0; }
  }
  if (!canView("التقارير")) result.transactions = [];
  const allowedBranchIds = new Set([...(access.branchIds || []), ...(access.branchId ? [access.branchId] : [])].filter(Boolean));
  const allBranches = allowedBranchIds.has("*");
  if (!allBranches && allowedBranchIds.size > 0) {
    result.branches = snapshot.branches.filter((branch) => allowedBranchIds.has(branch.id));
    result.openedBranches = result.openedBranches.filter((id) => allowedBranchIds.has(id));
    result.items = result.items.map((item) => ({
      ...item,
      stock: Object.fromEntries([...allowedBranchIds].map(id => [id, Number(item.stock?.[id] || 0)])),
      variants: item.variants?.map((variant) => ({ ...variant, stock: Object.fromEntries([...allowedBranchIds].map(id => [id, Number(variant.stock?.[id] || 0)])) }))
    }));
    result.docs = result.docs.filter((doc) => allowedBranchIds.has(String(doc.branchId || "")));
    result.quotes = result.quotes.filter((doc) => allowedBranchIds.has(doc.branchId));
    result.purchaseOrders = result.purchaseOrders.filter((doc) => allowedBranchIds.has(doc.branchId));
    result.deliveryOrders = result.deliveryOrders.filter((doc) => allowedBranchIds.has(doc.branchId));
    result.stockRequests = result.stockRequests.filter((row) => allowedBranchIds.has(row.branchId));
    result.counts = result.counts.filter((row) => allowedBranchIds.has(row.branchId));
    result.cashierShifts = result.cashierShifts.filter((row) => allowedBranchIds.has(row.branchId));
    result.parties = result.parties.filter((party) =>
      allowedBranchIds.has(String(party.branchId || "")) || party.id === "party-cash" || party.id === "party-supplier-cash"
    );
    const visiblePartyIds = new Set(result.parties.map((party) => party.id));
    result.partyLog = result.partyLog.filter((entry) => visiblePartyIds.has(entry.partyId));
    result.sellers = result.sellers.filter((row) => allowedBranchIds.has(row.branchId));
    result.users = result.users.filter((row) => allowedBranchIds.has(row.branchId) || (row.branchIds || []).some(id => allowedBranchIds.has(id)) || String(row.user || "").trim().toLowerCase() === String(access.username || "").trim().toLowerCase());
    result.treasuries = result.treasuries.filter((row) => row.type === "bank"
      ? (Array.isArray(row.branchIds) && row.branchIds.length ? row.branchIds.some(id => allowedBranchIds.has(id)) : allowedBranchIds.has(row.branchId))
      : allowedBranchIds.has(row.branchId));
    result.stockLog = result.stockLog.filter((row) => allowedBranchIds.has(row.branchId));
    result.moves = [];
    result.approvals = result.approvals.filter((request) => Boolean(request.branchId) && allowedBranchIds.has(String(request.branchId)));
    result.receivables = 0;
    result.payables = 0;
    result.balances = [0, 0, 0];
    result.vouchers = [];
    result.ledger = [];
    result.checks = [];
    result.matches = [];
    result.expenses = [];
    result.exp = 0;
    result.capitalMovements = [];
    result.financeAccounts = [];
    result.journalEntries = [];
    result.costCenters = [];
    result.accountingPeriods = [];
    result.transactions = [];
    const employeeIds = new Set(result.hrms.employees.filter((employee) => allowedBranchIds.has(String(employee.branchId || ""))).map((employee) => employee.id));
    result.hrms = {
      employees: result.hrms.employees.filter((employee) => allowedBranchIds.has(String(employee.branchId || ""))),
      attendance: result.hrms.attendance.filter((record) => employeeIds.has(String(record.employeeId || ""))),
      leaves: result.hrms.leaves.filter((record) => employeeIds.has(String(record.employeeId || ""))),
      payroll: result.hrms.payroll.filter((record) => employeeIds.has(String(record.employeeId || ""))),
      loans: result.hrms.loans.filter((record) => employeeIds.has(String(record.employeeId || ""))),
      shifts: result.hrms.shifts,
      rewards: result.hrms.rewards.filter((record) => employeeIds.has(String(record.employeeId || ""))),
      applicants: [],
      evaluations: result.hrms.evaluations.filter((record) => employeeIds.has(String(record.employeeId || ""))),
      contracts: result.hrms.contracts.filter((record) => employeeIds.has(String(record.employeeId || "")))
    };
    result.crmLeads = [];
    result.projects = [];
    result.projectTasks = [];
    const sourceBusinessSystems = result.businessSystems || {};
    const branchBusinessSystems: ShopSnapshot["businessSystems"] = {};
    for (const [systemKey, modules] of Object.entries(sourceBusinessSystems)) {
      branchBusinessSystems[systemKey] = {};
      for (const [moduleKey, rows] of Object.entries(modules || {})) {
        branchBusinessSystems[systemKey][moduleKey] = Array.isArray(rows)
          ? rows.filter((row) => row && typeof row === "object" && allowedBranchIds.has(String((row as Record<string, unknown>).branchId || "")))
          : [];
      }
    }
    result.businessSystems = branchBusinessSystems;
  }
  if (canUsePOS && !canView("الخزينة والبنوك")) {
    const visibleShiftIds = new Set(result.cashierShifts.map((shift) => shift.id));
    result.vouchers = snapshot.vouchers.filter((voucher) => Boolean(voucher.shiftId && visibleShiftIds.has(voucher.shiftId)));
    result.expenses = snapshot.expenses.filter((expense) => Boolean(expense.shiftId && visibleShiftIds.has(expense.shiftId)));
  }
  return result;
}
