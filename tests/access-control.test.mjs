import test from "node:test";
import assert from "node:assert/strict";
import { canApplyOperation, canAccessHRMSOperation, canAccessBranchOperation, canApproveInvoiceDiscount, canDecideBusinessReturn, canReopenAccountingPeriod, restrictOperationForAccess, canViewOperation, restrictSnapshotForAccess, permissionModuleForOperation } from "../lib/access-control.ts";
import { createDefaultSnapshot } from "../lib/shop-data.ts";

const operation = (type, payload = {}) => ({ id: "op-" + type, type, payload, createdAt: "2026-12-14T00:00:00.000Z" });
const access = { privileged: false, roleName: "كاشير", branchId: "branch-main" };
const configuredSnapshot = () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles = [{
    id: "cashier", name: "كاشير", permissions: {
      "المبيعات": { view: true, add: true, edit: false, delete: false },
      "العملاء": { view: true, add: true, edit: false, delete: false },
      "المخزون": { view: true, add: false, edit: false, delete: false },
      "الموارد البشرية": { view: false, add: false, edit: false, delete: false }
    }
  }];
  snapshot.items = [{ id: "item-1", code: "100", n: "صنف", bar: "", cat: "", unit: "قطعة", cost: 1, price: 2, min: 0, stock: {} }];
  snapshot.hrms.employees = [{ id: "employee-1", name: "موظف" }];
  snapshot.docs = [{ id: "invoice-1", name: "فاتورة", partyId: "", branchId: "branch-main", cart: [], disc: 0, total: 0, refId: null, sellerId: null, pay: 0, date: "2026-12-14", hour: 1, createdAt: "2026-12-14" }];
  return snapshot;
};

test("staff can create sales only when both view and add are granted", () => {
  const snapshot = configuredSnapshot();
  assert.equal(canApplyOperation(snapshot, access, operation("invoice.create")), true);
  snapshot.systemSettings.roles[0].permissions["المبيعات"].view = false;
  assert.equal(canApplyOperation(snapshot, access, operation("invoice.create")), false);
});

test("POS sales use the POS page while ordinary invoices use the sales invoice page", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["نقاط البيع"] = { view: true, add: true, edit: true, delete: true };
  snapshot.systemSettings.roles[0].pages = { "نقاط البيع": true, "إضافة فاتورة": false };
  const posInvoice = operation("invoice.create", {
    invoice: { id: "pos-invoice", name: "المبيعات", branchId: "branch-main", shiftId: "shift-1", cart: [], total: 1 }
  });
  const normalInvoice = operation("invoice.create", {
    invoice: { id: "normal-invoice", name: "المبيعات", branchId: "branch-main", cart: [], total: 1 }
  });
  assert.equal(canApplyOperation(snapshot, access, posInvoice), true);
  assert.equal(canApplyOperation(snapshot, access, normalInvoice), false);
});

test("POS sessions and products have dedicated role permissions with legacy module compatibility", () => {
  const snapshot = configuredSnapshot();
  const openShift = operation("shift.open", { cashier: "كاشير", branchId: "branch-main", openingCash: 0 });
  const closeShift = operation("shift.close", { shiftId: "shift-1", closingCash: 0 });
  snapshot.systemSettings.roles[0].permissions["نقاط البيع"] = { view: true, add: true, edit: true, delete: true };
  snapshot.systemSettings.roles[0].permissions["المخزون"] = { view: true, add: true, edit: true, delete: true };
  assert.equal(permissionModuleForOperation(openShift, snapshot), "جلسات نقاط البيع");
  assert.equal(canApplyOperation(snapshot, access, openShift), true);
  assert.equal(canApplyOperation(snapshot, access, closeShift), true);

  snapshot.systemSettings.roles[0].permissions["جلسات نقاط البيع"] = { view: true, add: false, edit: true, delete: false };
  assert.equal(canApplyOperation(snapshot, access, openShift), false);
  assert.equal(canApplyOperation(snapshot, access, closeShift), true);
  snapshot.systemSettings.roles[0].permissions["جلسات نقاط البيع"].view = false;
  assert.equal(canApplyOperation(snapshot, access, closeShift), false);

  const saveProduct = operation("item.save", { item: { id: "new-product", code: "P-1", n: "منتج" } });
  assert.equal(permissionModuleForOperation(saveProduct, snapshot), "المنتجات");
  snapshot.systemSettings.roles[0].permissions["المنتجات"] = { view: true, add: false, edit: true, delete: false };
  assert.equal(canApplyOperation(snapshot, access, saveProduct), false);
  snapshot.systemSettings.roles[0].permissions["المنتجات"].add = true;
  assert.equal(canApplyOperation(snapshot, access, saveProduct), true);
});

test("cashiers see only their own open POS shift when session management is not granted", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["نقاط البيع"] = { view: true, add: true, edit: false, delete: false };
  snapshot.systemSettings.roles[0].permissions["جلسات نقاط البيع"] = { view: false, add: false, edit: false, delete: false };
  snapshot.cashierShifts = [
    { id: "own-open", cashier: "cashier1", branchId: "branch-main", status: "مفتوحة" },
    { id: "other-open", cashier: "cashier2", branchId: "branch-main", status: "مفتوحة" },
    { id: "own-closed", cashier: "cashier1", branchId: "branch-main", status: "مغلقة" }
  ];
  const scoped = restrictSnapshotForAccess(snapshot, { ...access, username: "cashier1" });
  assert.deepEqual(scoped.cashierShifts.map((shift) => shift.id), ["own-open"]);
  assert.deepEqual(restrictSnapshotForAccess(snapshot, access).cashierShifts, []);
});

test("invoice cancellation requires delete permission on the invoice module and matching branch", () => {
  const snapshot = configuredSnapshot();
  snapshot.docs[0].name = "المبيعات";
  const cancel = operation("invoice.cancel", { invoiceId: "invoice-1", reason: "تصحيح" });
  assert.equal(permissionModuleForOperation(cancel, snapshot), "المبيعات");
  assert.equal(canApplyOperation(snapshot, access, cancel), false);
  assert.equal(canViewOperation(snapshot, access, cancel), true);
  assert.equal(canAccessBranchOperation(snapshot, access, cancel), true);

  snapshot.systemSettings.roles[0].permissions["المبيعات"].delete = true;
  assert.equal(canApplyOperation(snapshot, access, cancel), true);

  snapshot.docs[0].branchId = "branch-other";
  assert.equal(canApplyOperation(snapshot, access, cancel), true);
  assert.equal(canAccessBranchOperation(snapshot, access, cancel), false);
});

test("invoice correction requires edit permission on the source invoice and matching branch", () => {
  const snapshot = configuredSnapshot();
  snapshot.docs[0].name = "المبيعات";
  const correction = operation("invoice.replace", {
    invoiceId: "invoice-1",
    reason: "تصحيح",
    replacement: { id: "invoice-2", name: "المبيعات", branchId: "branch-main", cart: [{ itemId: "item-1", q: 1, p: 2, cost: 1 }] }
  });
  assert.equal(permissionModuleForOperation(correction, snapshot), "المبيعات");
  assert.equal(canApplyOperation(snapshot, access, correction), false);
  snapshot.systemSettings.roles[0].permissions["المبيعات"].edit = true;
  assert.equal(canApplyOperation(snapshot, access, correction), true);
  snapshot.docs[0].branchId = "branch-other";
  assert.equal(canAccessBranchOperation(snapshot, access, correction), false);
});

test("editing an existing chart-of-accounts code requires edit permission", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["المحاسبة"] = { view: true, add: true, edit: false, delete: false };
  assert.equal(canApplyOperation(snapshot, access, operation("finance.account.save", {
    originalCode: "1101", account: { code: "1101", name: "الخزنة الرئيسية", parent: "11", active: true }
  })), false);
  snapshot.systemSettings.roles[0].permissions["المحاسبة"].edit = true;
  assert.equal(canApplyOperation(snapshot, access, operation("finance.account.save", {
    originalCode: "1101", account: { code: "1101", name: "الخزنة الرئيسية", parent: "11", active: true }
  })), true);
});

test("editing existing customer and purchase order requires edit permission", () => {
  const snapshot = configuredSnapshot();
  snapshot.parties.push({ id: "party-edit-1", n: "عميل", phone: "", c: 1, bal: 0 });
  snapshot.purchaseOrders.push({
    id: "purchase-edit-1", code: "PO-1", partyId: "party-supplier-cash", branchId: "branch-main",
    date: "2026-12-14", lines: [], subtotal: 0, invoiceDiscount: 0, invoiceDiscountType: "v",
    total: 0, notes: "", attachments: [], status: "طلب شراء", createdAt: "2026-12-14"
  });
  assert.equal(canApplyOperation(snapshot, access, operation("party.save", { party: { id: "party-edit-1", n: "تعديل" } })), false);
  assert.equal(canApplyOperation(snapshot, access, operation("purchaseOrder.save", { purchaseOrder: { id: "purchase-edit-1" } })), false);
  snapshot.systemSettings.roles[0].permissions["العملاء"] = { view: true, add: true, edit: true, delete: false };
  snapshot.systemSettings.roles[0].permissions["المشتريات"] = { view: true, add: true, edit: true, delete: false };
  assert.equal(canApplyOperation(snapshot, access, operation("party.save", { party: { id: "party-edit-1", n: "تعديل" } })), true);
  assert.equal(canApplyOperation(snapshot, access, operation("purchaseOrder.save", { purchaseOrder: { id: "purchase-edit-1" } })), true);
});

test("staff cannot edit existing inventory or delete records without those permissions", () => {
  const snapshot = configuredSnapshot();
  assert.equal(canApplyOperation(snapshot, access, operation("item.save", { item: { id: "item-1" } })), false);
  assert.equal(canApplyOperation(snapshot, access, operation("item.toggle", { itemId: "item-1", off: true })), false);
});

test("unknown operations are denied to non-privileged staff", () => {
  assert.equal(canApplyOperation(configuredSnapshot(), access, operation("unknown.admin.operation")), false);
});

test("non-privileged reads are filtered by module view permission", () => {
  const snapshot = configuredSnapshot();
  const filtered = restrictSnapshotForAccess(snapshot, access);
  assert.equal(filtered.docs.length, 1);
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.hrms.employees.length, 0);
  assert.equal(canViewOperation(snapshot, access, operation("hrms.save")), false);
});

test("only owners, admins and system managers can reopen a closed accounting period", () => {
  const snapshot = configuredSnapshot();
  const reopen = operation("finance.period.reopen", {
    periodId: "period-1",
    reopenedBy: "manager"
  });
  assert.equal(canReopenAccountingPeriod({ privileged: false, roleName: "كاشير", branchId: "branch-main" }), false);
  assert.equal(canViewOperation(snapshot, access, reopen), false);
  assert.equal(canApplyOperation(snapshot, access, reopen), false);
  const manager = { privileged: false, roleName: "مدير النظام", branchId: "branch-main" };
  assert.equal(canReopenAccountingPeriod(manager), true);
  assert.equal(canViewOperation(snapshot, manager, reopen), true);
  assert.equal(canApplyOperation(snapshot, manager, reopen), true);
  assert.equal(canReopenAccountingPeriod({ privileged: false, roleName: "مدير فرع", branchId: "branch-main" }), false);
});

test("only owners and manager roles may approve or reject specialized returns", () => {
  assert.equal(canDecideBusinessReturn({ privileged:true }),true);
  assert.equal(canDecideBusinessReturn({ privileged:false, roleName:"مدير فرع" }),true);
  assert.equal(canDecideBusinessReturn({ privileged:false, roleName:"مدير المبيعات" }),true);
  assert.equal(canDecideBusinessReturn({ privileged:false, roleName:"كاشير" }),false);
  assert.equal(canDecideBusinessReturn({ privileged:false, roleName:"موظف مخزون" }),false);
});

test("owners retain full access regardless of configured role permissions", () => {
  const snapshot = configuredSnapshot();
  const owner = { privileged: true };
  assert.equal(canApplyOperation(snapshot, owner, operation("unknown.admin.operation")), true);
  assert.equal(restrictSnapshotForAccess(snapshot, owner), snapshot);
});

test("branch-scoped users receive only assigned branch data and no shared cash balances", () => {
  const snapshot = configuredSnapshot();
  snapshot.branches.push({ id: "branch-other", key: "other", n: "فرع آخر" });
  snapshot.items[0].stock = { "branch-main": 8, "branch-other": 19 };
  snapshot.docs[0].branchId = "branch-main";
  snapshot.docs.push({ ...snapshot.docs[0], id: "invoice-other", branchId: "branch-other" });
  snapshot.docs.push({ ...snapshot.docs[0], id: "invoice-unassigned", branchId: undefined });
  snapshot.systemSettings.roles[0].permissions["الأنظمة المتخصصة"] = { view: true, add: true, edit: false, delete: false };
  snapshot.businessSystems = { clinic: { "module-02": [{ id: "patient-main", branchId: "branch-main" }, { id: "patient-other", branchId: "branch-other" }, { id: "patient-unassigned" }] } };
  snapshot.parties.push({ id: "party-main", n: "عميل الفرع", phone: "", c: 1, bal: 500, branchId: "branch-main" });
  snapshot.parties.push({ id: "party-other", n: "عميل فرع آخر", phone: "", c: 1, bal: 900, branchId: "branch-other" });
  snapshot.partyLog = [{ id: "movement-main", date: "2026-12-14", partyId: "party-main", type: "sale", amount: 100, after: 500 }, { id: "movement-other", date: "2026-12-14", partyId: "party-other", type: "sale", amount: 200, after: 900 }];
  snapshot.balances = [1000, 2000, 3000];
  const filtered = restrictSnapshotForAccess(snapshot, { ...access, branchId: "branch-main" });
  assert.deepEqual(filtered.branches.map((branch) => branch.id), ["branch-main"]);
  assert.deepEqual(filtered.items[0].stock, { "branch-main": 8 });
  assert.deepEqual(filtered.docs.map((doc) => doc.id), ["invoice-1"]);
  const businessSystems = filtered.businessSystems || {};
  assert.deepEqual(businessSystems.clinic["module-02"].map((row) => row.id), ["patient-main"]);
  assert.deepEqual(filtered.parties.map((party) => party.id).sort(), ["party-cash", "party-main", "party-supplier-cash"]);
  assert.deepEqual(filtered.partyLog.map((entry) => entry.partyId), ["party-main"]);
  assert.deepEqual(filtered.balances, [0, 0, 0]);
});

test("invoice permissions distinguish purchases, standard sales and POS sales", () => {
  assert.equal(permissionModuleForOperation(operation("invoice.create", { invoice: { name: "المشتريات" } })), "المشتريات");
  assert.equal(permissionModuleForOperation(operation("invoice.create", { invoice: { name: "مرتجع مشتريات" } })), "المشتريات");
  assert.equal(permissionModuleForOperation(operation("invoice.create", { invoice: { name: "المبيعات" } })), "المبيعات");
  assert.equal(permissionModuleForOperation(operation("invoice.create", { invoice: { name: "المبيعات", shiftId: "shift-1" } })), "نقاط البيع");
});

test("POS-only staff retain the generic cash counterparty without customer data access", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.parties.push({ id: "customer-private", n: "عميل خاص", phone: "01000000000", c: 1, bal: 500, branchId: "branch-main" });
  snapshot.systemSettings.roles = [{
    id: "pos-only", name: "كاشير", permissions: {
      "نقاط البيع": { view: true, add: true, edit: false, delete: false }
    }
  }];
  const filtered = restrictSnapshotForAccess(snapshot, access);
  assert.deepEqual(filtered.parties.map((party) => party.id), ["party-cash", "party-supplier-cash"]);
  assert.equal(filtered.parties.every((party) => party.bal === 0), true);
});


test("branch-scoped HRMS writes and decisions cannot cross employee branches or spend shared cash", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({ id:"branch-other", key:"other", n:"فرع آخر" });
  snapshot.hrms.employees = [
    { id:"employee-main", name:"موظف الفرع الرئيسي", branchId:"branch-main" },
    { id:"employee-other", name:"موظف الفرع الآخر", branchId:"branch-other" }
  ];
  snapshot.hrms.leaves = [
    { id:"leave-main", employeeId:"employee-main", status:"معلق" },
    { id:"leave-other", employeeId:"employee-other", status:"معلق" }
  ];
  snapshot.hrms.payroll = [{ id:"payroll-main", employeeId:"employee-main", month:"2026-12", net:100, status:"معتمد" }];
  const branchAccess = { privileged:false, roleName:"مدير الموارد البشرية", branchId:"branch-main" };
  const saveOwn = operation("hrms.save", { kind:"leaves", record:{ id:"leave-new", employeeId:"employee-main" } });
  const saveOther = operation("hrms.save", { kind:"leaves", record:{ id:"leave-new-2", employeeId:"employee-other" } });
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, saveOwn), true);
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, saveOther), false);
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, operation("hrms.status", {kind:"leaves",recordId:"leave-other",status:"معتمد"})), false);
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, operation("hrms.status", {kind:"leaves",recordId:"leave-main",status:"معتمد"})), true);
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, operation("hrms.status", {kind:"payroll",recordId:"payroll-main",status:"تم الصرف"})), false);
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, operation("hrms.save", {kind:"employees",record:{id:"employee-new"}})), true);
  assert.equal(canAccessHRMSOperation(snapshot, branchAccess, operation("hrms.save", {kind:"employees",record:{id:"employee-new",branchId:"branch-other"}})), false);
});


test("branch-scoped sync events hide other branches and redact foreign stock quantities", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({ id:"branch-other", key:"other", n:"فرع آخر" });
  snapshot.systemSettings.roles = [{
    id:"branch-role", name:"مدير فرع", permissions:{
      "المخزون":{view:true,add:true,edit:true,delete:false},
      "الأنظمة المتخصصة":{view:true,add:true,edit:true,delete:false},
      "الموارد البشرية":{view:true,add:true,edit:true,delete:false}
    }
  }];
  snapshot.hrms.employees = [{id:"employee-other",name:"موظف آخر",branchId:"branch-other"}];
  const branchAccess = {privileged:false,roleName:"مدير فرع",branchId:"branch-main"};
  assert.equal(canViewOperation(snapshot,branchAccess,operation("business.record.save",{systemKey:"clinic",moduleKey:"module-02",record:{id:"p-1",branchId:"branch-other"}})),false);
  assert.equal(canViewOperation(snapshot,branchAccess,operation("hrms.save",{kind:"attendance",record:{id:"a-1",employeeId:"employee-other"}})),false);
  assert.equal(canViewOperation(snapshot,branchAccess,operation("invoice.create",{invoice:{name:"المبيعات",branchId:"branch-other"}})),false);
  const itemOperation=operation("item.save",{item:{id:"item-1",stock:{"branch-main":5,"branch-other":99},variants:[{id:"v-1",stock:{"branch-main":2,"branch-other":88}}]}});
  const safe=restrictOperationForAccess(snapshot,branchAccess,itemOperation);
  assert.deepEqual(safe.payload.item.stock,{"branch-main":5});
  assert.deepEqual(safe.payload.item.variants[0].stock,{"branch-main":2});
  assert.equal(safe.payload.item.stock["branch-other"],undefined);
});


test("branch-scoped approvals cannot mutate another branch or shared financial balances", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({id:"branch-other",key:"other",n:"فرع آخر"});
  snapshot.purchaseOrders.push({id:"po-other",code:"PO-OTHER",partyId:"party-supplier-cash",branchId:"branch-other",date:"2026-12-14",lines:[],subtotal:0,invoiceDiscount:0,invoiceDiscountType:"v",total:0,notes:"",attachments:[],status:"طلب شراء",createdAt:"2026-12-14"});
  snapshot.stockRequests.push({id:"request-other",branchId:"branch-other",type:"صرف",source:"طلب",note:"",date:"2026-12-14",requestedBy:"",lines:[],status:"في انتظار الإذن"});
  snapshot.quotes.push({id:"quote-other",code:"Q-OTHER",partyId:"party-cash",branchId:"branch-other",date:"2026-12-14",lines:[],subtotal:0,discount:0,total:0,status:"جديد",createdAt:"2026-12-14"});
  const branchAccess = {privileged:false,roleName:"مدير فرع",branchId:"branch-main"};
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("purchaseOrder.approval",{purchaseOrderId:"po-other",status:"معتمد"})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("stock.request.reject",{requestId:"request-other"})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("quote.delete",{quoteId:"quote-other"})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("voucher.create",{voucher:{amount:100}})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("stock.adjust",{branchId:"branch-other"})),false);
  assert.equal(canViewOperation(snapshot,branchAccess,operation("stock.request.reject",{requestId:"request-other"})),false);
});


test("branch-scoped edits cannot move existing purchase, quote, seller, or user records", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({id:"branch-other",key:"other",n:"فرع آخر"});
  snapshot.purchaseOrders.push({id:"po-other",code:"PO-OTHER",partyId:"party-supplier-cash",branchId:"branch-other",date:"2026-12-14",lines:[],subtotal:0,invoiceDiscount:0,invoiceDiscountType:"v",total:0,notes:"",attachments:[],status:"طلب شراء",createdAt:"2026-12-14"});
  snapshot.quotes.push({id:"quote-other",code:"Q-OTHER",partyId:"party-cash",branchId:"branch-other",date:"2026-12-14",cart:[],disc:0,total:0,status:"مفتوح",createdAt:"2026-12-14"});
  snapshot.sellers.push({id:"seller-other",n:"بائع آخر",rate:1,branchId:"branch-other"});
  snapshot.users.push({id:"user-other",n:"مستخدم آخر",user:"other",role:"موظف",branchId:"branch-other"});
  const branchAccess = {privileged:false,roleName:"مدير فرع",branchId:"branch-main"};
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("purchaseOrder.save",{purchaseOrder:{id:"po-other"}})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("quote.save",{quote:{id:"quote-other"}})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("seller.save",{seller:{id:"seller-other"}})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("user.save",{user:{id:"user-other"}})),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,operation("quote.save",{quote:{id:"quote-new"}})),true);
});


test("only a delivered server-linked clothing order can exempt its verified promotion discount", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.preferences.cashierDiscountLimitPercent = 10;
  const cashier = {privileged:false,roleName:"كاشير",branchId:"branch-main"};
  const deliveryOrder = {
    id:"delivery-promo",invoiceId:"promo-invoice",code:"SHP-1",partyId:"party-cash",branchId:"branch-main",
    lines:[{itemId:"item-1",q:1,p:100,cost:1}],shippingFee:0,discountTotal:20,total:80,sourceSystem:"clothing",
    status:"تم التسليم",company:"",trackingNo:"",notes:"",createdAt:"2026-12-14"
  };
  snapshot.deliveryOrders = [deliveryOrder];
  const promotedSale = {id:"promo-invoice",deliveryOrderId:"delivery-promo",name:"المبيعات",partyId:"party-cash",branchId:"branch-main",
    sourceSystem:"clothing",date:"2026-12-14",cart:[{itemId:"item-1",q:1,p:100,cost:1}],disc:20};
  assert.equal(canApproveInvoiceDiscount(snapshot,cashier,promotedSale),true);
  assert.equal(canApproveInvoiceDiscount(snapshot,cashier,{...promotedSale,disc:25}),true);
  assert.equal(canApproveInvoiceDiscount(snapshot,cashier,{...promotedSale,disc:35,discountApprovedBy:"مدير"}),false);
  assert.equal(canApproveInvoiceDiscount(snapshot,{...cashier,roleName:"مدير"},{...promotedSale,disc:35,discountApprovedBy:"مدير"}),true);
  // A regular clothing sale has promotion-adjusted unit prices; its separate manual discount is never exempt.
  const regularSale = {...promotedSale,id:"regular-clothing-sale",deliveryOrderId:undefined,cart:[{itemId:"item-1",q:1,p:80,cost:1}],disc:15};
  assert.equal(canApproveInvoiceDiscount(snapshot,cashier,regularSale),false);
  assert.equal(canApproveInvoiceDiscount(snapshot,cashier,{...promotedSale,deliveryOrderId:"missing-delivery"}),false);
});

test("POS discount overrides require an authorized manager, not a forged approver name", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.preferences.cashierDiscountLimitPercent = 10;
  const invoice = {name:"المبيعات",cart:[{q:1,p:100}],disc:30,discountApprovedBy:"مدير"};
  assert.equal(canApproveInvoiceDiscount(snapshot,{privileged:false,roleName:"كاشير",branchId:"branch-main"},invoice),false);
  assert.equal(canApproveInvoiceDiscount(snapshot,{privileged:false,roleName:"مدير",branchId:"branch-main"},invoice),true);
  assert.equal(canApproveInvoiceDiscount(snapshot,{privileged:false,roleName:"مدير",branchId:"branch-main"},{...invoice,discountApprovedBy:""}),false);
  assert.equal(canApproveInvoiceDiscount(snapshot,{privileged:false,roleName:"كاشير",branchId:"branch-main"},{...invoice,disc:10}),true);
});


test("branch-scoped business records cannot rewrite central finance entries", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({id:"branch-other",key:"other",n:"فرع آخر"});
  snapshot.systemSettings.roles = [{id:"branch-role",name:"مدير فرع",permissions:{"الأنظمة المتخصصة":{view:true,add:true,edit:true,delete:true}}}];
  snapshot.expenses.push({id:"business-finance:clinic:paid-record",kind:"إيراد",amount:500,account:0,category:"تحصيل عيادة"});
  const access = {privileged:false,roleName:"مدير فرع",branchId:"branch-main"};
  assert.equal(canAccessBranchOperation(snapshot,access,operation("business.record.save",{
    systemKey:"clinic",moduleKey:"module-08",record:{id:"paid-record",branchId:"branch-main",paid:500}
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("business.record.delete",{
    systemKey:"clinic",moduleKey:"module-08",recordId:"paid-record"
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("business.record.save",{
    systemKey:"clinic",moduleKey:"module-08",record:{id:"new-record",branchId:"branch-main",paid:500}
  })),true);
  const event = restrictOperationForAccess(snapshot,access,operation("business.record.save",{
    systemKey:"clinic",moduleKey:"module-08",record:{id:"new-record",branchId:"branch-main",paid:500}
  }));
  assert.equal(event.payload.skipFinanceSync,true);
});


test("branch staff can delete only specialized records belonging to their branch", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles = [{
    id:"branch-manager",name:"مدير فرع",permissions:{
      "الأنظمة المتخصصة":{view:true,add:true,edit:true,delete:true}
    }
  }];
  snapshot.businessSystems = {
    clinic:{"module-02":[
      {id:"patient-main",branchId:"branch-main",name:"مريض الفرع"},
      {id:"patient-other",branchId:"branch-other",name:"مريض فرع آخر"}
    ]}
  };
  const branchAccess = {privileged:false,roleName:"مدير فرع",branchId:"branch-main"};
  const ownDelete = operation("business.record.delete",{systemKey:"clinic",moduleKey:"module-02",recordId:"patient-main"});
  const otherDelete = operation("business.record.delete",{systemKey:"clinic",moduleKey:"module-02",recordId:"patient-other"});
  assert.equal(canViewOperation(snapshot,branchAccess,ownDelete),true);
  assert.equal(canViewOperation(snapshot,branchAccess,otherDelete),false);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,ownDelete),true);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,otherDelete),false);
});


test("purchase order receiving is limited to procurement editors in the order's branch", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.purchaseOrders = [
    {id:"po-main",code:"PO-M",branchId:"branch-main",status:"أمر شراء",partyId:"supplier-1",date:"2026-12-14",lines:[],subtotal:0,invoiceDiscount:0,invoiceDiscountType:"v",total:0,notes:"",attachments:[],createdAt:""},
    {id:"po-other",code:"PO-O",branchId:"branch-other",status:"أمر شراء",partyId:"supplier-2",date:"2026-12-14",lines:[],subtotal:0,invoiceDiscount:0,invoiceDiscountType:"v",total:0,notes:"",attachments:[],createdAt:""}
  ];
  snapshot.systemSettings.roles = [{
    id:"procurement-branch",name:"مدير مشتريات فرع",permissions:{
      "المشتريات":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مدير مشتريات فرع",branchId:"branch-main"};
  const own = operation("purchaseOrder.receive",{purchaseOrderId:"po-main"});
  const other = operation("purchaseOrder.receive",{purchaseOrderId:"po-other"});
  const canReceive = (candidate) => canApplyOperation(snapshot,access,candidate) && canAccessBranchOperation(snapshot,access,candidate);
  assert.equal(canApplyOperation(snapshot,access,own),true);
  assert.equal(canAccessBranchOperation(snapshot,access,own),true);
  assert.equal(canReceive(own),true);
  assert.equal(canApplyOperation(snapshot,access,other),true);
  assert.equal(canAccessBranchOperation(snapshot,access,other),false);
  assert.equal(canReceive(other),false);
  const ownDelete = operation("purchaseOrder.delete",{purchaseOrderId:"po-main"});
  const otherDelete = operation("purchaseOrder.delete",{purchaseOrderId:"po-other"});
  const canDelete = (candidate) => canApplyOperation(snapshot,access,candidate) && canAccessBranchOperation(snapshot,access,candidate);
  assert.equal(canApplyOperation(snapshot,access,ownDelete),true);
  assert.equal(canAccessBranchOperation(snapshot,access,ownDelete),true);
  assert.equal(canDelete(ownDelete),true);
  assert.equal(canApplyOperation(snapshot,access,otherDelete),true);
  assert.equal(canAccessBranchOperation(snapshot,access,otherDelete),false);
  assert.equal(canDelete(otherDelete),false);
});


test("quote conversion is restricted to sales editors in the quote's branch", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.quotes = [
    {id:"quote-main",code:"QT-M",partyId:"customer-1",branchId:"branch-main",cart:[],disc:0,total:0,date:"2026-12-14",status:"مفتوح",createdAt:""},
    {id:"quote-other",code:"QT-O",partyId:"customer-2",branchId:"branch-other",cart:[],disc:0,total:0,date:"2026-12-14",status:"مفتوح",createdAt:""}
  ];
  snapshot.systemSettings.roles = [
    {id:"sales-branch",name:"مدير مبيعات فرع",permissions:{
      "المبيعات":{view:true,add:true,edit:true,delete:false}
    }},
    {id:"sales-add-only",name:"مبيعات إضافة فقط",permissions:{
      "المبيعات":{view:true,add:true,edit:false,delete:false}
    }}
  ];
  const access = {privileged:false,roleName:"مدير مبيعات فرع",branchId:"branch-main"};
  const own = operation("quote.convert",{quoteId:"quote-main"});
  const other = operation("quote.convert",{quoteId:"quote-other"});
  assert.equal(canApplyOperation(snapshot,access,own),true);
  assert.equal(canAccessBranchOperation(snapshot,access,own),true);
  assert.equal(canApplyOperation(snapshot,access,other),true);
  assert.equal(canAccessBranchOperation(snapshot,access,other),false);
  assert.equal(canViewOperation(snapshot,access,other),false);
  assert.equal(canApplyOperation(snapshot,{...access,roleName:"مبيعات إضافة فقط"},own),false);
});


test("local branch roles see only permitted modules and their assigned branch data", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles = [{
    id:"local-branch-role",name:"كاشير فرع",permissions:{
      "المبيعات":{view:true,add:true,edit:false,delete:false},
      "المخزون":{view:true,add:false,edit:false,delete:false}
    }
  }];
  snapshot.docs = [
    {id:"sale-main",name:"المبيعات",branchId:"branch-main",cart:[],disc:0,total:10},
    {id:"sale-other",name:"المبيعات",branchId:"branch-other",cart:[],disc:0,total:20}
  ];
  snapshot.items = [
    {id:"item-branch",n:"صنف",stock:{"branch-main":4,"branch-other":8},variants:[],cat:"عام"}
  ];
  snapshot.users = [{id:"user-other",branchId:"branch-other",user:"other",role:"موظف"}];
  const localAccess = {privileged:false,roleName:"كاشير فرع",branchId:"branch-main"};
  const visible = restrictSnapshotForAccess(snapshot,localAccess);
  assert.deepEqual(visible.docs.map((doc) => doc.id),["sale-main"]);
  assert.deepEqual(visible.items[0].stock,{"branch-main":4});
  assert.deepEqual(visible.branches.map((branch) => branch.id),["branch-main"]);
  assert.equal(visible.users.length,0);
  assert.equal(canApplyOperation(snapshot,localAccess,operation("invoice.create",{invoice:{name:"المبيعات",branchId:"branch-main"}})),true);
  assert.equal(canAccessBranchOperation(snapshot,localAccess,operation("invoice.create",{invoice:{name:"المبيعات",branchId:"branch-main"}})),true);
  assert.equal(canAccessBranchOperation(snapshot,localAccess,operation("invoice.create",{invoice:{name:"المبيعات",branchId:"branch-other"}})),false);
});

test("branch staff can toggle only users assigned to their own branch", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({id:"branch-other",key:"other",n:"فرع آخر"});
  snapshot.users = [
    {id:"user-main",n:"مستخدم الفرع",user:"main",role:"موظف",branchId:"branch-main"},
    {id:"user-other",n:"مستخدم فرع آخر",user:"other",role:"موظف",branchId:"branch-other"}
  ];
  snapshot.systemSettings.roles = [{
    id:"branch-user-admin",name:"مسؤول مستخدمي الفرع",permissions:{
      "المستخدمون":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مسؤول مستخدمي الفرع",branchId:"branch-main"};
  const own = operation("user.toggle",{userId:"user-main",active:false});
  const other = operation("user.toggle",{userId:"user-other",active:false});
  assert.equal(canApplyOperation(snapshot,access,own),true);
  assert.equal(canAccessBranchOperation(snapshot,access,own),true);
  assert.equal(canApplyOperation(snapshot,access,other),true);
  assert.equal(canAccessBranchOperation(snapshot,access,other),false);
});

test("branch HRMS users can use but cannot modify shared shift templates", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.hrms.shifts = [{id:"shift-main",name:"الوردية الصباحية",start:"08:00",end:"16:00"}];
  snapshot.systemSettings.roles = [{
    id:"branch-hr",name:"مسؤول موارد بشرية فرع",permissions:{
      "الموارد البشرية":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مسؤول موارد بشرية فرع",branchId:"branch-main"};
  const edit = operation("hrms.save",{kind:"shifts",record:{id:"shift-main",name:"وردية معدلة",start:"09:00",end:"17:00"}});
  const create = operation("hrms.save",{kind:"shifts",record:{id:"shift-new",name:"وردية جديدة",start:"10:00",end:"18:00"}});
  assert.equal(canApplyOperation(snapshot,access,edit),true);
  assert.equal(canAccessHRMSOperation(snapshot,access,edit),false);
  assert.equal(canAccessHRMSOperation(snapshot,access,create),false);
  assert.equal(canAccessHRMSOperation(snapshot,{privileged:true},edit),true);
  const allBranchAccess = {privileged:false,roleName:"مدير جميع الفروع",branchId:"*"};
  assert.equal(canAccessHRMSOperation(snapshot,allBranchAccess,edit),false);
  assert.equal(canAccessHRMSOperation(snapshot,allBranchAccess,operation("hrms.save",{
    kind:"payroll",record:{id:"payroll-any",employeeId:"employee-other",net:1000,status:"مسودة"}
  })),true);
});

test("branch users cannot post legacy unscoped sale or purchase cash movements", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles = [{
    id:"branch-commerce",name:"مدير مبيعات ومشتريات فرع",permissions:{
      "المبيعات":{view:true,add:true,edit:true,delete:true},
      "المشتريات":{view:true,add:true,edit:true,delete:true},
      "المصروفات والإيرادات":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مدير مبيعات ومشتريات فرع",branchId:"branch-main"};
  for (const type of ["sale","purchase","expense"]) {
    const legacy = operation(type,{amount:100,account:0});
    assert.equal(canApplyOperation(snapshot,access,legacy),true);
    assert.equal(canAccessBranchOperation(snapshot,access,legacy),false);
    assert.equal(canViewOperation(snapshot,access,legacy),false);
  }
  assert.equal(canAccessBranchOperation(snapshot,access,operation("invoice.create",{
    invoice:{id:"sale-main",name:"المبيعات",branchId:"branch-main",cart:[],disc:0,total:0}
  })),true);
});

test("branch users may change only their stock, not shared product or variant master data", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.items = [{
    id:"item-branch",code:"SKU-1",n:"صنف مشترك",bar:"6221",cat:"عام",unit:"قطعة",
    cost:10,price:20,min:1,stock:{"branch-main":4,"branch-other":8},
    variants:[{id:"variant-1",code:"SKU-1-B",bar:"6222",color:"أسود",size:"M",model:"موديل",season:"2026",cost:10,price:20,min:1,stock:{"branch-main":2,"branch-other":3}}]
  }];
  snapshot.systemSettings.roles = [{
    id:"branch-inventory",name:"مدير مخزون فرع",permissions:{
      "المخزون":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مدير مخزون فرع",branchId:"branch-main"};
  const ownStock = operation("item.save",{item:{
    ...snapshot.items[0],stock:{"branch-main":6,"branch-other":8},
    variants:[{...snapshot.items[0].variants[0],stock:{"branch-main":4,"branch-other":3}}]
  }});
  const changedPrice = operation("item.save",{item:{...snapshot.items[0],price:25}});
  const changedVariant = operation("item.save",{item:{
    ...snapshot.items[0],
    variants:[{...snapshot.items[0].variants[0],price:25}]
  }});
  const newItem = operation("item.save",{item:{id:"new-item",code:"SKU-2",n:"صنف جديد",price:10}});
  assert.equal(canApplyOperation(snapshot,access,ownStock),true);
  assert.equal(canAccessBranchOperation(snapshot,access,ownStock),true);
  const noVariantStockUpdate = operation("item.save",{item:{
    id:"item-no-variants",code:"SKU-EMPTY",n:"صنف بلا متغيرات",bar:"",cat:"عام",unit:"قطعة",
    cost:1,price:2,min:0,stock:{"branch-main":1},off:false,variants:[]
  }});
  snapshot.items.push({id:"item-no-variants",code:"SKU-EMPTY",n:"صنف بلا متغيرات",bar:"",cat:"عام",unit:"قطعة",
    cost:1,price:2,min:0,stock:{"branch-main":1}});
  assert.equal(canAccessBranchOperation(snapshot,access,noVariantStockUpdate),true);
  assert.equal(canAccessBranchOperation(snapshot,access,changedPrice),false);
  assert.equal(canAccessBranchOperation(snapshot,access,changedVariant),false);
  assert.equal(canAccessBranchOperation(snapshot,access,newItem),false);
  const changedExtraField = operation("item.save",{item:{
    ...snapshot.items[0],warrantyMonths:24
  }});
  assert.equal(canAccessBranchOperation(snapshot,access,changedExtraField),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("item.delete",{itemId:"item-branch"})),false);
});

test("branch user administration cannot create or modify central admin and owner accounts", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.users = [
    {id:"user-main",n:"مستخدم الفرع",user:"main",role:"موظف",branchId:"branch-main"},
    {id:"admin-main",n:"مدير مركزي",user:"admin",role:"admin",branchId:"branch-main"},
    {id:"owner-main",n:"مالك",user:"owner",role:"owner",branchId:"branch-main"}
  ];
  snapshot.systemSettings.roles = [{
    id:"branch-users",name:"مسؤول مستخدمي الفرع",permissions:{
      "المستخدمون":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مسؤول مستخدمي الفرع",branchId:"branch-main"};
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.save",{
    user:{id:"user-new",n:"مستخدم جديد",user:"new",role:"موظف",branchId:"branch-main"}
  })),true);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.save",{
    user:{id:"user-new-admin",n:"مدير",user:"new-admin",role:"admin",branchId:"branch-main"}
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.save",{
    user:{id:"user-main",n:"مستخدم",user:"main",role:"admin",branchId:"branch-main"}
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.save",{
    user:{id:"user-new",n:"مستخدم جديد",user:"new",role:"موظف",branchId:"*"}
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.toggle",{userId:"admin-main",off:true})),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.toggle",{userId:"owner-main",off:true})),false);
});

test("branch users cannot change store-wide promotions or cashier discount limits", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles = [{
    id:"branch-sales",name:"مدير مبيعات فرع",permissions:{
      "المبيعات":{view:true,add:true,edit:true,delete:true},
      "نقاط البيع":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مدير مبيعات فرع",branchId:"branch-main"};
  assert.equal(canApplyOperation(snapshot,access,operation("promotion.save",{
    promotion:{id:"promo-1",name:"عرض الفرع",kind:"p",value:10,target:"all",targetId:"",startsAt:"2026-12-14",endsAt:"2026-12-31",active:true}
  })),true);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("promotion.save",{
    promotion:{id:"promo-1",name:"عرض الفرع",kind:"p",value:10,target:"all",targetId:"",startsAt:"2026-12-14",endsAt:"2026-12-31",active:true}
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("promotion.delete",{promotionId:"promo-1"})),false);
  assert.equal(canApplyOperation(snapshot,access,operation("cashier.discount.limit",{percent:5})),true);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("cashier.discount.limit",{percent:5})),false);
});

test("accounts without an explicit branch fail closed while explicit all-branch access remains supported", () => {
  const snapshot = configuredSnapshot();
  const unassigned = {privileged:false,roleName:"مدير فرع"};
  const invoice = operation("invoice.create",{
    invoice:{id:"new-invoice",name:"المبيعات",branchId:"branch-main",cart:[],disc:0,total:0}
  });
  assert.equal(canApplyOperation(snapshot,unassigned,invoice),false);
  assert.equal(canViewOperation(snapshot,unassigned,invoice),false);
  assert.equal(canAccessBranchOperation(snapshot,unassigned,invoice),false);
  const explicitAllBranches = {privileged:false,roleName:"مدير فرع",branchId:"*"};
  assert.equal(canAccessBranchOperation(snapshot,explicitAllBranches,operation("invoice.create",{
    invoice:{id:"all-branches-invoice",name:"المبيعات",branchId:"branch-other",cart:[],disc:0,total:0}
  })),true);
});

test("explicit all-branch managers still cannot create or disable central owner/admin accounts", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.users = [
    {id:"admin-central",n:"مدير مركزي",user:"admin",role:"admin",branchId:"*"},
    {id:"owner-central",n:"مالك",user:"owner",role:"owner",branchId:"*"},
    {id:"user-other",n:"موظف فرع",user:"staff",role:"موظف",branchId:"branch-other"}
  ];
  snapshot.systemSettings.roles = [{
    id:"all-branch-users",name:"مسؤول جميع الفروع",permissions:{
      "المستخدمون":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const access = {privileged:false,roleName:"مسؤول جميع الفروع",branchId:"*"};
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.save",{
    user:{id:"user-new",n:"موظف جديد",user:"new",role:"موظف",branchId:"branch-other"}
  })),true);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.save",{
    user:{id:"user-new-admin",n:"مدير",user:"new-admin",role:"admin",branchId:"branch-other"}
  })),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.toggle",{userId:"admin-central",off:true})),false);
  assert.equal(canAccessBranchOperation(snapshot,access,operation("user.toggle",{userId:"owner-central",off:true})),false);
});

test("branch and all-branch staff cannot create shared treasury vouchers", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles = [{
    id:"branch-cashier",name:"كاشير فرع",permissions:{
      "الخزينة والبنوك":{view:true,add:true,edit:true,delete:true},
      "المبيعات":{view:true,add:true,edit:true,delete:true}
    }
  }];
  const voucher = operation("voucher.create",{
    voucher:{id:"voucher-1",type:"قبض من عميل",partyId:"party-cash",parts:[100,0,0],date:"2026-12-14",note:"اختبار"}
  });
  const branchAccess = {privileged:false,roleName:"كاشير فرع",branchId:"branch-main"};
  const allBranchAccess = {privileged:false,roleName:"كاشير فرع",branchId:"*"};
  assert.equal(canApplyOperation(snapshot,branchAccess,voucher),true);
  assert.equal(canAccessBranchOperation(snapshot,branchAccess,voucher),false);
  assert.equal(canApplyOperation(snapshot,allBranchAccess,voucher),true);
  assert.equal(canAccessBranchOperation(snapshot,allBranchAccess,voucher),false);
  assert.equal(canAccessBranchOperation(snapshot,{privileged:true},voucher),true);
});


test("product saves preserve purchase costs unless the role has explicit purchase-cost visibility", () => {
  const snapshot = configuredSnapshot();
  const incoming = {
    id: "item-1", code: "100", n: "صنف معدل", bar: "", cat: "", unit: "قطعة",
    cost: 999, price: 3, min: 0, stock: { "branch-main": 5 },
    variants: [{ id: "variant-1", code: "100-A", bar: "123", color: "أحمر", size: "M", cost: 777, price: 4, min: 0, stock: {} }],
    units: [{ id: "unit-1", name: "كرتونة", conversionFactor: 12, barcode: "456", cost: 555 }]
  };
  const restricted = restrictOperationForAccess(snapshot, access, operation("item.save", { item: incoming }));
  assert.equal(restricted.payload.item.cost, 1);
  assert.equal(restricted.payload.item.variants[0].cost, 0);
  assert.equal(restricted.payload.item.units[0].cost, undefined);
  assert.equal(restricted.payload.item.price, 3);

  snapshot.systemSettings.roles[0].permissions["المخزون"].viewPurchaseCost = true;
  incoming.cost = 999;
  incoming.variants[0].cost = 777;
  incoming.units[0].cost = 555;
  const allowed = restrictOperationForAccess(snapshot, access, operation("item.save", { item: incoming }));
  assert.equal(allowed.payload.item.cost, 999);
  assert.equal(allowed.payload.item.variants[0].cost, 777);
  assert.equal(allowed.payload.item.units[0].cost, 555);
});


test("restricted product snapshots do not expose purchase cost fields", () => {
  const snapshot = configuredSnapshot();
  snapshot.items[0].cost = 125;
  snapshot.items[0].variants = [{ id: "v1", code: "100-V1", bar: "123", color: "أحمر", size: "M", model: "", season: "", cost: 90, price: 180, min: 0, stock: {} }];
  snapshot.items[0].units = [{ id: "u1", name: "كرتونة", conversionFactor: 12, barcode: "456", cost: 80 }];
  const restricted = restrictSnapshotForAccess(snapshot, access);
  assert.equal(restricted.items[0].cost, 0);
  assert.equal(restricted.items[0].variants[0].cost, 0);
  assert.equal(restricted.items[0].units[0].cost, undefined);
  snapshot.systemSettings.roles[0].permissions["المخزون"].viewPurchaseCost = true;
  const allowed = restrictSnapshotForAccess(snapshot, access);
  assert.equal(allowed.items[0].cost, 125);
  assert.equal(allowed.items[0].variants[0].cost, 90);
});


test("invoice operations recover authoritative product cost when the client snapshot is redacted", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["المبيعات"] = { view: true, add: true, edit: true, delete: false };
  snapshot.items[0].cost = 12;
  snapshot.items[0].units = [{ id: "case", name: "كرتونة", conversionFactor: 6, barcode: "123456", price: 50 }];
  const incoming = operation("invoice.create", {
    invoice: {
      id: "invoice-cost-check", name: "المبيعات", partyId: "party-cash", branchId: "branch-main",
      cart: [{ itemId: "item-1", unitId: "case", unitFactor: 6, q: 1, p: 50, cost: 0 }]
    }
  });
  const restricted = restrictOperationForAccess(snapshot, access, incoming);
  assert.equal(restricted.payload.invoice.cart[0].cost, 72);
});
test("POS cashiers can record current-session receipts, drawer expenses and cash handovers with add permission only", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["نقاط البيع"] = { view: true, add: true, edit: false, delete: false };
  snapshot.systemSettings.roles[0].permissions["جلسات نقاط البيع"] = { view: true, add: true, edit: false, delete: false };
  snapshot.systemSettings.roles[0].permissions["الخزينة والبنوك"] = { view: false, add: false, edit: false, delete: false };
  snapshot.systemSettings.roles[0].permissions["المصروفات"] = { view: false, add: false, edit: false, delete: false };
  snapshot.systemSettings.roles[0].pages = { "نقاط البيع": true, "إضافة سند قبض": false, "إضافة مصروف": false };
  snapshot.cashierShifts = [{ id: "shift-1", cashier: "cashier1", branchId: "branch-main", status: "مفتوحة" }];

  const receipt = operation("voucher.create", {
    voucher: { id: "pos-customer-receipt", type: "قبض من عميل", partyId: "party-1", branchId: "branch-main", shiftId: "shift-1", parts: [10, 0, 0] }
  });
  const expense = operation("expense.create", {
    id: "pos-drawer-expense", branchId: "branch-main", shiftId: "shift-1", account: 0, amount: 5
  });
  const transfer = operation("shift.cash.transfer", {
    shiftId: "shift-1", branchId: "branch-main", kind: "تسليم نقدي", treasuryId: "treasury-main", amount: 3
  });

  assert.equal(permissionModuleForOperation(receipt, snapshot), "نقاط البيع");
  assert.equal(permissionModuleForOperation(expense, snapshot), "نقاط البيع");
  assert.equal(permissionModuleForOperation(transfer, snapshot), "جلسات نقاط البيع");
  assert.equal(canApplyOperation(snapshot, access, receipt), true);
  assert.equal(canApplyOperation(snapshot, access, expense), true);
  assert.equal(canApplyOperation(snapshot, access, transfer), true);
  assert.equal(canAccessBranchOperation(snapshot, access, receipt), true);
  assert.equal(canAccessBranchOperation(snapshot, access, expense), true);
  assert.equal(canAccessBranchOperation(snapshot, access, transfer), true);
  assert.equal(canAccessBranchOperation(snapshot, { ...access, branchId: "branch-other" }, receipt), false);
  assert.equal(canAccessBranchOperation(snapshot, { ...access, branchId: "branch-other" }, expense), false);
  assert.equal(canAccessBranchOperation(snapshot, { ...access, branchId: "branch-other" }, transfer), false);
});
test("POS-only cashiers receive branch treasury routing references and only session-scoped cash history", () => {
  const snapshot = configuredSnapshot();
  const role = snapshot.systemSettings.roles[0];
  role.permissions["نقاط البيع"] = { view: true, add: true, edit: false, delete: false };
  role.permissions["جلسات نقاط البيع"] = { view: true, add: true, edit: false, delete: false };
  role.permissions["الخزينة والبنوك"] = { view: false, add: false, edit: false, delete: false };
  role.permissions["المحاسبة"] = { view: false, add: false, edit: false, delete: false };
  role.permissions["المصروفات والإيرادات"] = { view: false, add: false, edit: false, delete: false };
  snapshot.cashierShifts = [
    { id: "shift-pos-main", cashier: "كاشير", branchId: "branch-main", status: "مفتوحة" },
    { id: "shift-pos-other", cashier: "موظف آخر", branchId: "branch-other", status: "مفتوحة" }
  ];
  snapshot.treasuries = [
    { id: "pos-till-main", name: "درج POS", type: "cash", category: "pos", branchId: "branch-main", active: true },
    { id: "safe-main", name: "الخزينة الرئيسية", type: "cash", category: "cash", branchId: "branch-main", active: true },
    { id: "bank-shared", name: "حساب بنكي مشترك", type: "bank", category: "bank", branchId: "branch-other", branchIds: ["branch-main", "branch-other"], active: true },
    { id: "safe-other", name: "خزينة الفرع الآخر", type: "cash", category: "cash", branchId: "branch-other", active: true }
  ];
  snapshot.vouchers = [
    { id: "voucher-pos", shiftId: "shift-pos-main", branchId: "branch-main" },
    { id: "voucher-other", shiftId: "shift-pos-other", branchId: "branch-other" },
    { id: "voucher-general", branchId: "branch-main" }
  ];
  snapshot.expenses = [
    { id: "expense-pos", shiftId: "shift-pos-main", branchId: "branch-main" },
    { id: "expense-other", shiftId: "shift-pos-other", branchId: "branch-other" },
    { id: "expense-general", branchId: "branch-main" }
  ];
  const restricted = restrictSnapshotForAccess(snapshot, access);
  assert.deepEqual(restricted.treasuries.map((treasury) => treasury.id).sort(), ["bank-shared", "pos-till-main", "safe-main"]);
  assert.deepEqual(restricted.vouchers.map((voucher) => voucher.id), ["voucher-pos"]);
  assert.deepEqual(restricted.expenses.map((expense) => expense.id), ["expense-pos"]);
  assert.deepEqual(restricted.balances, [0, 0, 0]);
  assert.deepEqual(restricted.journalEntries, []);
  assert.deepEqual(restricted.financeAccounts, []);
});


test("custom bookings require the dedicated bookings page permission and specialized-system access", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["إدارة الحجوزات"] = { view: true, add: true, edit: true, delete: false };
  snapshot.systemSettings.roles[0].pages = { "الحجوزات": true };
  const saveBooking = operation("business.record.save", {
    systemKey: "custom-bookings", moduleKey: "module-06",
    record: { id: "booking-1", branchId: "branch-main", bookingNo: "BK-1" }
  });
  assert.equal(canApplyOperation(snapshot, access, saveBooking), true);
  snapshot.systemSettings.roles[0].pages["الحجوزات"] = false;
  assert.equal(canApplyOperation(snapshot, access, saveBooking), false);
  snapshot.systemSettings.roles[0].pages["الحجوزات"] = true;
  snapshot.systemSettings.roles[0].permissions["إدارة الحجوزات"].add = false;
  assert.equal(canApplyOperation(snapshot, access, saveBooking), false);
});

test("booking page access does not bypass separate sales, customer, product or treasury permissions", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].permissions["إدارة الحجوزات"] = { view: true, add: true, edit: true, delete: false };
  snapshot.systemSettings.roles[0].pages = { "الحجوزات": true };
  const booking = operation("business.record.save", { systemKey: "custom-bookings", moduleKey: "module-06", record: { id: "booking-2", branchId: "branch-main" } });
  const invoice = operation("invoice.create", { invoice: { id: "booking-invoice", name: "المبيعات", branchId: "branch-main", cart: [], total: 1 } });
  const receipt = operation("voucher.create", { voucher: { id: "booking-receipt", type: "قبض من عميل", branchId: "branch-main" } });
  const customer = operation("party.save", { party: { id: "booking-customer", n: "عميل الحجز", branchId: "branch-main" } });
  const product = operation("item.save", { item: { id: "item-1", code: "100", n: "صنف", bar: "", cat: "", unit: "قطعة", cost: 1, price: 2, min: 0, stock: { "branch-main": 1 } } });
  const bookingServiceItem = operation("item.save", { item: {
    id: "booking-service", code: "BKG-BOOK-1", n: "خدمة حجز", cat: "خدمات الحجوزات",
    kind: "service", cost: 0, price: 100, stock: { "branch-main": 0 }
  } });
  const permissions = snapshot.systemSettings.roles[0].permissions;
  permissions["المبيعات"] = { view: false, add: false, edit: false, delete: false };
  permissions["العملاء"] = { view: false, add: false, edit: false, delete: false };
  permissions["المنتجات"] = { view: false, add: false, edit: false, delete: false };
  permissions["الخزينة والبنوك"] = { view: false, add: false, edit: false, delete: false };
  snapshot.systemSettings.roles[0].pages["إضافة فاتورة"] = false;
  snapshot.systemSettings.roles[0].pages["الخزينة"] = false;
  assert.equal(canApplyOperation(snapshot, access, booking), true);
  assert.equal(permissionModuleForOperation(bookingServiceItem, snapshot), "إدارة الحجوزات");
  assert.equal(canApplyOperation(snapshot, access, bookingServiceItem), true);
  assert.equal(canAccessBranchOperation(snapshot, access, bookingServiceItem), true);
  assert.equal(canApplyOperation(snapshot, access, invoice), false);
  assert.equal(canApplyOperation(snapshot, access, receipt), false);
  assert.equal(canApplyOperation(snapshot, access, customer), false);
  assert.equal(canApplyOperation(snapshot, access, product), false);
  permissions["المبيعات"] = { view: true, add: true, edit: true, delete: false };
  permissions["الخزينة والبنوك"] = { view: true, add: true, edit: true, delete: false };
  snapshot.systemSettings.roles[0].pages["إضافة فاتورة"] = true;
  snapshot.systemSettings.roles[0].pages["الخزينة"] = true;
  assert.equal(canApplyOperation(snapshot, access, invoice), true);
  assert.equal(canApplyOperation(snapshot, access, receipt), true);
  assert.equal(canApplyOperation(snapshot, access, customer), false);
  assert.equal(canApplyOperation(snapshot, access, product), false);
  permissions["العملاء"] = { view: true, add: true, edit: true, delete: false };
  permissions["المنتجات"] = { view: true, add: true, edit: true, delete: false };
  snapshot.systemSettings.roles[0].pages["العملاء والموردون"] = true;
  snapshot.systemSettings.roles[0].pages["المنتجات"] = true;
  assert.equal(canApplyOperation(snapshot, access, customer), true);
  assert.equal(canApplyOperation(snapshot, access, product), true);
  const otherBranchBooking = operation("business.record.save", { systemKey: "custom-bookings", moduleKey: "module-06", record: { id: "booking-3", branchId: "branch-other" } });
  assert.equal(canAccessBranchOperation(snapshot, access, otherBranchBooking), false);
  snapshot.businessSystems = {
    ...snapshot.businessSystems,
    "custom-bookings": {
      ...(snapshot.businessSystems?.["custom-bookings"] || {}),
      "module-06": [{ id: "booking-other-branch", branchId: "branch-other" }]
    }
  };
  const updateOtherBranchBooking = operation("business.record.save", {
    systemKey: "custom-bookings", moduleKey: "module-06", record: { id: "booking-other-branch", status: "مؤكد" }
  });
  assert.equal(canAccessBranchOperation(snapshot, access, updateOtherBranchBooking), false);
  const moveOtherBranchBooking = operation("business.record.save", {
    systemKey: "custom-bookings", moduleKey: "module-06",
    record: { id: "booking-other-branch", branchId: "branch-main", status: "مؤكد" }
  });
  assert.equal(canAccessBranchOperation(snapshot, access, moveOtherBranchBooking), false);
  const deleteOtherBranchBooking = operation("business.record.delete", {
    systemKey: "custom-bookings", moduleKey: "module-06", recordId: "booking-other-branch"
  });
  assert.equal(canAccessBranchOperation(snapshot, access, deleteOtherBranchBooking), false);
});

test("booking configuration and resource setup have separate role permissions", () => {
  const snapshot = configuredSnapshot();
  const saveSettings = operation("business.record.save", {
    systemKey: "custom-bookings", moduleKey: "module-02",
    record: { id: "booking-settings", branchId: "branch-main" }
  });
  const saveResource = operation("business.record.save", {
    systemKey: "custom-bookings", moduleKey: "module-04",
    record: { id: "booking-resource", branchId: "branch-main" }
  });
  assert.equal(permissionModuleForOperation(saveSettings, snapshot), "إعدادات الحجوزات");
  assert.equal(permissionModuleForOperation(saveResource, snapshot), "موارد الحجوزات");
  snapshot.systemSettings.roles[0].pages = { "الحجوزات": true };
  snapshot.systemSettings.roles[0].permissions["إدارة الحجوزات"] = { view: true, add: true, edit: true, delete: false };
  assert.equal(canApplyOperation(snapshot, access, saveSettings), false);
  snapshot.systemSettings.roles[0].permissions["إعدادات الحجوزات"] = { view: true, add: true, edit: true, delete: false };
  assert.equal(canApplyOperation(snapshot, access, saveSettings), true);
});

test("generated non-stock booking service items use booking permissions instead of general product permissions", () => {
  const snapshot = configuredSnapshot();
  snapshot.systemSettings.roles[0].pages = { "الحجوزات": true };
  snapshot.systemSettings.roles[0].permissions["إدارة الحجوزات"] = { view: true, add: true, edit: true, delete: false };
  const generatedService = operation("item.save", {
    item: { id: "booking-service", code: "BKG-BK-1", cat: "خدمات الحجوزات", kind: "service", branchId: "branch-main" }
  });
  assert.equal(permissionModuleForOperation(generatedService, snapshot), "إدارة الحجوزات");
  assert.equal(canApplyOperation(snapshot, access, generatedService), true);
});
