import assert from "node:assert/strict";
import test from "node:test";
import { applyShopOperation, createDefaultSnapshot, MAX_USER_NOTE_IMAGE_BYTES } from "../lib/shop-data.ts";
import { chunkSyncOperations, isAppendOnlyOperation, syncBearerForSession } from "../lib/sync-policy.ts";
import { canAccessPage, canPerformSyncOperation, canViewSyncOperation, projectSnapshotForRole, getHrmsTabsForRole } from "../lib/permissions.ts";

function operation(type, payload) {
  return { id: "test-operation", type, payload, baseVersion: 1, createdAt: "2026-12-13T08:00:00.000Z" };
}

function withBusinessRows(systemKey, moduleKey, rows) {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.preferences = {
    ...snapshot.systemSettings.preferences,
    businessSystems: { [systemKey]: { [moduleKey]: rows } }
  };
  return snapshot;
}

test("Windows local staff cannot fall back to the privileged paired-device token", () => {
  assert.equal(syncBearerForSession({
    localUser: true, remoteStaff: true, token: "staff-token", deviceToken: "owner-device-token",
    user: { id: "local-staff-1" }
  }), "staff-token");
  assert.equal(syncBearerForSession({
    localUser: true, token: "", deviceToken: "owner-device-token", user: { id: "local-staff-2" }
  }), "");
  assert.equal(syncBearerForSession({
    localUser: true, token: "", deviceToken: "owner-device-token", user: { id: "local-admin" }
  }), "owner-device-token");
  assert.equal(syncBearerForSession({
    localUser: false, token: "web-staff-token", deviceToken: "owner-device-token", user: { id: "web-user" }
  }), "web-staff-token");
});

test("sync requests are split by serialized JSON size without losing operations", () => {
  const operations = Array.from({ length: 8 }, (_, index) => ({
    id: "batch-" + index, type: "expense.create",
    payload: { note: "x".repeat(90), amount: index + 1 },
    baseVersion: 1, createdAt: "2026-12-13T08:00:00.000Z"
  }));
  const batches = chunkSyncOperations(operations, "device-test", 520);
  assert.ok(batches.length > 1);
  assert.deepEqual(batches.flat().map(item => item.id), operations.map(item => item.id));
  for (const batch of batches) {
    const bytes = new TextEncoder().encode(JSON.stringify({ ops: batch, deviceId: "device-test" })).byteLength;
    assert.ok(bytes <= 520);
  }
  assert.throws(() => chunkSyncOperations([{
    id: "oversized", type: "note.save",
    payload: { note: "x".repeat(600) }, baseVersion: 1, createdAt: "2026-12-13T08:00:00.000Z"
  }], "device-test", 200), /أكبر من حد المزامنة الآمن/);
});

test("personal note images are bounded for safe sync and snapshot downloads", () => {
  const snapshot = createDefaultSnapshot();
  const image = "data:image/jpeg;base64," + "A".repeat(Math.ceil((MAX_USER_NOTE_IMAGE_BYTES + 1) * 4 / 3));
  assert.throws(() => applyShopOperation(snapshot, operation("note.save", {
    note: {
      id: "note-too-large", ownerId: "alice", title: "صورة كبيرة", content: "",
      fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff",
      images: [{ id: "large-image", name: "large.jpg", dataUrl: image }]
    }
  })), /400 كيلوبايت/);
});

test("business record creation is append-only, but update and delete are not", () => {
  const empty = withBusinessRows("clinic", "module-04", []);
  assert.equal(isAppendOnlyOperation(empty, operation("business.record.save", {
    systemKey: "clinic", moduleKey: "module-04", record: { id: "new-record" }
  })), true);

  const existing = withBusinessRows("clinic", "module-04", [{ id: "existing-record" }]);
  assert.equal(isAppendOnlyOperation(existing, operation("business.record.save", {
    systemKey: "clinic", moduleKey: "module-04", record: { id: "existing-record" }
  })), false);
  assert.equal(isAppendOnlyOperation(existing, operation("business.record.delete", {
    systemKey: "clinic", moduleKey: "module-04", recordId: "existing-record"
  })), false);
});

test("HRMS updates and status changes require conflict checks", () => {
  const snapshot = createDefaultSnapshot();
  assert.equal(isAppendOnlyOperation(snapshot, operation("hrms.save", {
    kind: "employees", record: { id: "new-employee" }
  })), true);
  snapshot.hrms.employees.push({ id: "existing-employee" });
  assert.equal(isAppendOnlyOperation(snapshot, operation("hrms.save", {
    kind: "employees", record: { id: "existing-employee" }
  })), false);
  assert.equal(isAppendOnlyOperation(snapshot, operation("hrms.status", {
    kind: "payroll", recordId: "payroll-1", status: "تم الصرف"
  })), false);
});

test("absolute stock counts require conflict checks; waste remains a validated delta", () => {
  const snapshot = createDefaultSnapshot();
  assert.equal(isAppendOnlyOperation(snapshot, operation("stock.adjust", { mode: "set" })), false);
  assert.equal(isAppendOnlyOperation(snapshot, operation("stock.adjust", { mode: "opening" })), false);
  assert.equal(isAppendOnlyOperation(snapshot, operation("stock.adjust", { mode: "waste" })), true);
});

test("role permissions restrict note ownership, private pages and branch visibility", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles.push({
    id: "role-clerk",
name: "كاتب اختبار",
    permissions: {
      "ملاحظاتي": { view: true, add: true, edit: true, delete: true, scope: "الخاص به فقط" },
      "المخزون": { view: true, add: false, edit: false, delete: false, scope: "الكل" },
      "تسوية سريعة": { view: true, add: false, edit: true, delete: false, scope: "الكل" },
      "المبيعات": { view: true, add: true, edit: false, delete: false, scope: "الكل" }
    }
  });
  snapshot.notes = [
    { id: "note-a", ownerId: "alice", title: "A", content: "", fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff", images: [], createdAt: "", updatedAt: "" },
    { id: "note-b", ownerId: "bob", title: "B", content: "", fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff", images: [], createdAt: "", updatedAt: "" }
  ];
  snapshot.balances = [1200, 2500, 3000];
  snapshot.branches = [
    { id: "branch-a", key: "a", n: "فرع A", primary: true },
    { id: "branch-b", key: "b", n: "فرع B", primary: false }
  ];
  snapshot.parties.push({ id: "customer-1", n: "عميل", phone: "01000000000", c: 1, bal: 500, nationalId: "SECRET-ID" });
  snapshot.items = [{
    id: "item-1", code: "X", n: "X", bar: "", cat: "", unit: "قطعة", cost: 50, price: 100, min: 0,
    stock: { "branch-a": 4, "branch-b": 9 }
  }];

  assert.equal(canAccessPage(snapshot, "كاتب اختبار", "ملاحظاتي", "view"), true);
  assert.equal(canAccessPage(snapshot, "كاتب اختبار", "المالية والمحاسبة", "view"), false);
  assert.equal(canPerformSyncOperation(snapshot, "كاتب اختبار", operation("note.delete", {
    noteId: "note-b", ownerId: "alice"
  }), "alice"), false);
  assert.equal(canPerformSyncOperation(snapshot, "كاتب اختبار", operation("note.delete", {
    noteId: "note-a", ownerId: "alice"
  }), "alice"), true);

  const projected = projectSnapshotForRole(snapshot, "كاتب اختبار", "alice", "branch-a");
  assert.deepEqual(projected.notes.map(note => note.id), ["note-a"]);
  assert.deepEqual(projected.balances, [0, 0, 0]);
  assert.deepEqual(projected.branches.map(branch => branch.id), ["branch-a"]);
  assert.deepEqual(projected.items[0].stock, { "branch-a": 4 });
  snapshot.systemSettings.roles.push({
    id: "role-cashier", name: "كاشير اختبار",
    permissions: {
      "المبيعات": { view: true, add: true, edit: false, delete: false, scope: "الكل" },
      "ملاحظاتي": { view: true, add: true, edit: true, delete: true, scope: "الخاص به فقط" }
    }
  });
  const cashierView = projectSnapshotForRole(snapshot, "كاشير اختبار", "cashier", "branch-a");
  assert.equal(cashierView.items[0].cost, 0, "cashiers should not receive purchase cost");
  assert.equal(cashierView.parties.find(party => party.id === "customer-1")?.n, "عميل", "sales users need a customer picker");
  assert.equal(cashierView.parties.find(party => party.id === "customer-1")?.phone, "", "sales lookup should not leak full customer phone data");
  assert.equal(cashierView.parties.find(party => party.id === "customer-1")?.nationalId, undefined, "sales lookup should not expose identity numbers");
  assert.deepEqual(cashierView.branches.map(branch => branch.id), ["branch-a"], "sales users need their permitted branch selector");

  const wrongBranch = operation("stock.adjust", {
    branchId: "branch-b", mode: "set", lines: [{ itemId: "item-1", quantity: 1 }]
  });
  assert.equal(canPerformSyncOperation(snapshot, "كاتب اختبار", wrongBranch, "alice", "branch-a"), false);
  const sameBranch = operation("stock.adjust", {
    branchId: "branch-a", mode: "set", lines: [{ itemId: "item-1", quantity: 1 }]
  });
  assert.equal(canPerformSyncOperation(snapshot, "كاتب اختبار", sameBranch, "alice", "branch-a"), true);

  const foreignInvoice = operation("invoice.create", {
    invoice: { name: "المبيعات", branchId: "branch-b", cart: [{ itemId: "item-1", q: 1, p: 2 }] }
  });
  const ownInvoice = operation("invoice.create", {
    invoice: { name: "المبيعات", branchId: "branch-a", cart: [{ itemId: "item-1", q: 1, p: 2 }] }
  });
  assert.equal(canViewSyncOperation(snapshot, "كاتب اختبار", foreignInvoice, "alice", "manager", "branch-a"), false);
  assert.equal(canViewSyncOperation(snapshot, "كاتب اختبار", ownInvoice, "alice", "manager", "branch-a"), true);
});

test("personal notes remain private even from privileged owner and admin sessions", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.notes = [
    { id: "note-owner", ownerId: "owner", title: "Private owner note", content: "", fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff", images: [], createdAt: "", updatedAt: "" },
    { id: "note-staff", ownerId: "staff", title: "Private staff note", content: "", fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff", images: [], createdAt: "", updatedAt: "" }
  ];

  const ownerView = projectSnapshotForRole(snapshot, "owner", "owner");
  assert.deepEqual(ownerView.notes.map(note => note.id), ["note-owner"]);
  assert.equal(canPerformSyncOperation(snapshot, "owner", operation("note.delete", {
    noteId: "note-staff"
  }), "owner"), false);
  assert.equal(canPerformSyncOperation(snapshot, "owner", operation("note.save", {
    note: { id: "forged-note", ownerId: "staff" }
  }), "owner"), false);
  assert.equal(canPerformSyncOperation(snapshot, "owner", operation("note.save", {
    note: { id: "note-staff", ownerId: "owner", title: "Hijack" }
  }), "owner"), false, "changing ownerId must not let an administrator take over another user's note");
  assert.equal(canPerformSyncOperation(snapshot, "owner", operation("note.save", {
    note: { id: "note-owner", ownerId: "owner", title: "Updated" }
  }), "owner"), true);
  assert.equal(canViewSyncOperation(snapshot, "admin", operation("note.save", {
    note: { id: "note-staff", ownerId: "staff" }
  }), "admin", "staff"), false);
  assert.equal(canViewSyncOperation(snapshot, "owner", operation("note.save", {
    note: { id: "note-owner", ownerId: "owner" }
  }), "owner", "owner"), true);
});

test("owner sync receives only notes belonging to the authenticated account owner", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.notes = [
    { id: "note-owner", ownerId: "owner@example.com", title: "Own", content: "", fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff", images: [], createdAt: "", updatedAt: "" },
    { id: "note-staff", ownerId: "staff@example.com", title: "Private", content: "", fontFamily: "Arial", fontSize: 16, color: "#000000", backgroundColor: "#ffffff", images: [], createdAt: "", updatedAt: "" }
  ];
  const ownerNote = operation("note.save", { note: { id: "note-owner", ownerId: "owner@example.com" } });
  const staffNote = operation("note.save", { note: { id: "note-staff", ownerId: "staff@example.com" } });
  assert.equal(canViewSyncOperation(snapshot, "owner", ownerNote, "owner@example.com", "owner@example.com"), true);
  assert.equal(canViewSyncOperation(snapshot, "owner", staffNote, "owner@example.com", "staff@example.com"), false);
  assert.equal(canViewSyncOperation(snapshot, "admin", staffNote, "admin", "staff@example.com"), false);

  const ownerDelete = operation("note.delete", { noteId: "note-owner", ownerId: "owner@example.com" });
  const staffDelete = operation("note.delete", { noteId: "note-staff", ownerId: "staff@example.com" });
  assert.equal(canViewSyncOperation(snapshot, "owner", ownerDelete, "owner@example.com", "owner@example.com"), true);
  assert.equal(canViewSyncOperation(snapshot, "owner", staffDelete, "owner@example.com", "staff@example.com"), false);
});

test("configured custom roles receive HRMS tabs only when the HRMS page is granted", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles.push({
    id: "role-custom-hr",
    name: "مسؤول شؤون الموظفين",
    permissions: { "نظام إدارة الموارد البشرية (HRMS)": { view: true, add: true, edit: true, delete: false } }
  });
  assert.ok(getHrmsTabsForRole(snapshot, "مسؤول شؤون الموظفين").includes("الموظفون"));
  assert.equal(getHrmsTabsForRole(snapshot, "دور بلا صلاحية").length, 0);
});

test("server reducer rejects duplicate appointments across devices", () => {
  const snapshot = withBusinessRows("clinic", "module-04", [{
    id: "appointment-1", doctor: "Dr A", date: "2026-12-14", time: "10:00"
  }]);
  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "clinic",
    moduleKey: "module-04",
    record: { id: "appointment-2", doctor: "Dr A", date: "2026-12-14", time: "10:00" }
  })), /لدى الطبيب موعد آخر/);
});

test("business systems reject duplicate identifiers and overlapping instructor/employee schedules", () => {
  const flights = withBusinessRows("flight-booking", "module-04", [
    { id: "booking-1", bookingNo: "BK-1", pnr: "PNR-123" }
  ]);
  assert.throws(() => applyShopOperation(flights, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-04",
    record: { id: "booking-2", bookingNo: "BK-2", pnr: "PNR-123" }
  })), /مسجلة بالفعل/);

  const driving = withBusinessRows("driving-school", "module-05", [
    { id: "lesson-1", lessonDate: "2026-12-15", startTime: "10:00", endTime: "11:00", instructor: "مدرب 1", vehicle: "سيارة 1" }
  ]);
  assert.throws(() => applyShopOperation(driving, operation("business.record.save", {
    systemKey: "driving-school", moduleKey: "module-05",
    record: { id: "lesson-2", lessonDate: "2026-12-15", startTime: "10:30", endTime: "11:30", instructor: "مدرب 1", vehicle: "سيارة 2" }
  })), /يتداخل/);

  const salon = withBusinessRows("salon", "module-03", [
    { id: "booking-1", employee: "حلاق 1", date: "2026-12-15", time: "10:00", service: "قص شعر", status: "مؤكد" }
  ]);
  salon.systemSettings.preferences.businessSystems.salon["module-05"] = [
    { id: "service-1", name: "قص شعر", duration: 45 },
    { id: "service-2", name: "حلاقة كاملة", duration: 60 }
  ];
  assert.throws(() => applyShopOperation(salon, operation("business.record.save", {
    systemKey: "salon", moduleKey: "module-03",
    record: { id: "booking-2", employee: "حلاق 1", date: "2026-12-15", time: "10:30", service: "حلاقة كاملة", status: "مؤكد" }
  })), /تتداخل/);
});

test("real-estate contracts do not overlap for the same property and unit", () => {
  const snapshot = withBusinessRows("real-estate", "module-04", [
    { id: "contract-old", contractNo: "RE-1", property: "Tower A", unit: "12", startDate: "2026-12-01", endDate: "2027-02-01", amount: 1000 }
  ]);
  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "real-estate", moduleKey: "module-04",
    record: { id: "contract-overlap", contractNo: "RE-2", property: "Tower A", unit: "12", startDate: "2027-01-15", endDate: "2027-03-01", amount: 500 }
  })), /مدة عقد متداخلة/);

  const valid = applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "real-estate", moduleKey: "module-04",
    record: { id: "contract-other-unit", contractNo: "RE-3", property: "Tower A", unit: "13", startDate: "2027-01-15", endDate: "2027-03-01", amount: 500 }
  }));
  assert.equal(valid.systemSettings.preferences.businessSystems["real-estate"]["module-04"].length, 2);
});

test("real-estate installments must reference a contract and stay within its value", () => {
  const snapshot = withBusinessRows("real-estate", "module-04", [
    { id: "contract-1", contractNo: "RE-100", property: "Building", unit: "1", startDate: "2026-01-01", endDate: "2027-01-01", amount: 1000 }
  ]);
  snapshot.systemSettings.preferences.businessSystems["real-estate"]["module-05"] = [
    { id: "installment-1", contractNo: "RE-100", amount: 600, paid: 500 }
  ];

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "real-estate", moduleKey: "module-05",
    record: { id: "installment-missing", contractNo: "RE-404", amount: 100, paid: 100 }
  })), /رقم العقد غير موجود/);

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "real-estate", moduleKey: "module-05",
    record: { id: "installment-over", contractNo: "RE-100", amount: 500, paid: 100 }
  })), /يتجاوز قيمة العقد/);

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "real-estate", moduleKey: "module-04",
    record: { id: "contract-1", contractNo: "RE-100", property: "Building", unit: "1", startDate: "2026-01-01", endDate: "2027-01-01", amount: 500 }
  })), /لا يمكن تقليل قيمة العقد/);
  assert.throws(() => applyShopOperation(snapshot, operation("business.record.delete", {
    systemKey: "real-estate", moduleKey: "module-04", recordId: "contract-1"
  })), /له أقساط مسجلة/);

  const valid = applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "real-estate", moduleKey: "module-05",
    record: { id: "installment-valid", contractNo: "RE-100", amount: 400, paid: 200, paymentMethod: "نقدي" }
  }));
  assert.equal(valid.expenses.find(entry => entry.id === "business-finance:real-estate:installment-valid")?.amount, 200);
});

test("flight tickets and refunds must reference a booking and refunds cannot exceed collections", () => {
  const snapshot = withBusinessRows("flight-booking", "module-04", [
    { id: "booking-1", bookingNo: "BK-100", pnr: "PNR-100", status: "مؤكد" },
    { id: "booking-cancelled", bookingNo: "BK-200", status: "ملغي" }
  ]);
  snapshot.systemSettings.preferences.businessSystems["flight-booking"]["module-05"] = [];
  snapshot.systemSettings.preferences.businessSystems["flight-booking"]["module-07"] = [
    { id: "collection-1", bookingNo: "BK-100", type: "تحصيل", amount: 200 }
  ];

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-05",
    record: { id: "ticket-missing", bookingNo: "BK-404", ticketNo: "T-404" }
  })), /رقم الحجز غير موجود/);
  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-05",
    record: { id: "ticket-cancelled", bookingNo: "BK-200", ticketNo: "T-200" }
  })), /حجز ملغي/);
  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-07",
    record: { id: "refund-over", bookingNo: "BK-100", type: "استرداد", amount: 201 }
  })), /تتجاوز المبالغ المحصلة/);

  const validTicket = applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-05",
    record: { id: "ticket-valid", bookingNo: "BK-100", ticketNo: "T-100" }
  }));
  assert.equal(validTicket.systemSettings.preferences.businessSystems["flight-booking"]["module-05"].length, 1);
  const validRefund = applyShopOperation(validTicket, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-07",
    record: { id: "refund-valid", bookingNo: "BK-100", type: "استرداد", amount: 100, paymentMethod: "نقدي" }
  }));
  assert.equal(validRefund.expenses.find(entry => entry.id === "business-finance:flight-booking:refund-valid")?.kind, "مصروف");
  assert.equal(validRefund.expenses.find(entry => entry.id === "business-finance:flight-booking:refund-valid")?.amount, 100);

  assert.throws(() => applyShopOperation(validRefund, operation("business.record.save", {
    systemKey: "flight-booking", moduleKey: "module-07",
    record: { id: "collection-1", bookingNo: "BK-100", type: "تحصيل", amount: 50 }
  })), /استردادات الطيران تتجاوز/);
  assert.throws(() => applyShopOperation(validRefund, operation("business.record.delete", {
    systemKey: "flight-booking", moduleKey: "module-07", recordId: "collection-1"
  })), /حذف التحصيل/);
  assert.throws(() => applyShopOperation(validRefund, operation("business.record.delete", {
    systemKey: "flight-booking", moduleKey: "module-04", recordId: "booking-1"
  })), /مرتبط بتذاكر أو حركات مالية/);
});

test("server reducer rejects duplicate employee attendance for the same day", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.hrms.attendance.push({
    id: "attendance-1", employeeId: "employee-1", date: "2026-12-13"
  });
  assert.throws(() => applyShopOperation(snapshot, operation("hrms.save", {
    kind: "attendance",
    record: { id: "attendance-2", employeeId: "employee-1", date: "2026-12-13" }
  })), /تم تسجيل حضور هذا الموظف/);
});

test("gym subscriptions, computer sales and spare-parts sales post only collected cash", () => {
  const gym = withBusinessRows("gym", "module-04", []);
  const gymPaid = applyShopOperation(gym, operation("business.record.save", {
    systemKey: "gym", moduleKey: "module-04",
    record: { id: "gym-sub-1", memberNo: "G-1", amount: 300, paid: 100, paymentMethod: "نقدي" }
  }));
  assert.equal(gymPaid.expenses.find(entry => entry.id === "business-finance:gym:gym-sub-1")?.amount, 100);
  assert.equal(gymPaid.balances[0], gym.balances[0] + 100);

  const computer = withBusinessRows("computer-shop", "module-06", []);
  computer.systemSettings.preferences.businessSystems["computer-shop"]["module-05"] = [
    { id: "computer-stock-1", itemCode: "PC-1", quantity: 5 }
  ];
  const computerSold = applyShopOperation(computer, operation("business.record.save", {
    systemKey: "computer-shop", moduleKey: "module-06",
    record: { id: "computer-sale-1", invoiceNo: "PC-INV-1", transactionType: "بيع", itemCode: "PC-1", quantity: 2, unitPrice: 100, total: 200, paid: 50, paymentMethod: "نقدي" }
  }));
  assert.equal(computerSold.expenses.find(entry => entry.id === "business-finance:computer-shop:computer-sale-1")?.amount, 50);
  assert.equal(computerSold.balances[0], computer.balances[0] + 50);
  assert.equal(computerSold.systemSettings.preferences.businessSystems["computer-shop"]["module-05"][0].quantity, 3);

  const spare = withBusinessRows("spare-parts", "module-07", []);
  spare.systemSettings.preferences.businessSystems["spare-parts"]["module-05"] = [
    { id: "spare-stock-1", code: "SP-1", quantity: 6 }
  ];
  const spareSold = applyShopOperation(spare, operation("business.record.save", {
    systemKey: "spare-parts", moduleKey: "module-07",
    record: { id: "spare-sale-1", invoiceNo: "SP-INV-1", transactionType: "بيع", itemCode: "SP-1", quantity: 3, unitPrice: 40, total: 120, paid: 0, paymentMethod: "نقدي" }
  }));
  assert.equal(spareSold.expenses.some(entry => entry.id === "business-finance:spare-parts:spare-sale-1"), false);
  assert.equal(spareSold.balances[0], spare.balances[0]);
  assert.equal(spareSold.systemSettings.preferences.businessSystems["spare-parts"]["module-05"][0].quantity, 3);
});

test("computer and spare-parts purchases add stock and reverse correctly on edit/delete", () => {
  const computer = withBusinessRows("computer-shop", "module-06", []);
  computer.systemSettings.preferences.businessSystems["computer-shop"]["module-05"] = [
    { id: "computer-stock", itemCode: "PC-PUR", quantity: 2 }
  ];
  const purchased = applyShopOperation(computer, operation("business.record.save", {
    systemKey: "computer-shop", moduleKey: "module-06",
    record: { id: "computer-purchase", invoiceNo: "PC-PUR-1", transactionType: "شراء", itemCode: "PC-PUR", quantity: 4, unitPrice: 25, total: 100, paid: 60, paymentMethod: "نقدي" }
  }));
  assert.equal(purchased.systemSettings.preferences.businessSystems["computer-shop"]["module-05"][0].quantity, 6);
  assert.equal(purchased.expenses.find(entry => entry.id === "business-finance:computer-shop:computer-purchase")?.kind, "مصروف");
  assert.equal(purchased.balances[0], computer.balances[0] - 60);

  const edited = applyShopOperation(purchased, operation("business.record.save", {
    systemKey: "computer-shop", moduleKey: "module-06",
    record: { id: "computer-purchase", invoiceNo: "PC-PUR-1", transactionType: "شراء", itemCode: "PC-PUR", quantity: 3, unitPrice: 25, total: 75, paid: 50, paymentMethod: "نقدي" }
  }));
  assert.equal(edited.systemSettings.preferences.businessSystems["computer-shop"]["module-05"][0].quantity, 5);
  assert.equal(edited.balances[0], computer.balances[0] - 50);
  const deleted = applyShopOperation(edited, operation("business.record.delete", {
    systemKey: "computer-shop", moduleKey: "module-06", recordId: "computer-purchase"
  }));
  assert.equal(deleted.systemSettings.preferences.businessSystems["computer-shop"]["module-05"][0].quantity, 2);
  assert.equal(deleted.balances[0], computer.balances[0]);

  const spare = withBusinessRows("spare-parts", "module-07", []);
  spare.systemSettings.preferences.businessSystems["spare-parts"]["module-05"] = [
    { id: "spare-stock", code: "SP-PUR", quantity: 1 }
  ];
  const sparePurchased = applyShopOperation(spare, operation("business.record.save", {
    systemKey: "spare-parts", moduleKey: "module-07",
    record: { id: "spare-purchase", invoiceNo: "SP-PUR-1", transactionType: "شراء", itemCode: "SP-PUR", quantity: 5, unitPrice: 10, total: 50, paid: 0 }
  }));
  assert.equal(sparePurchased.systemSettings.preferences.businessSystems["spare-parts"]["module-05"][0].quantity, 6);
  assert.equal(sparePurchased.expenses.some(entry => entry.id === "business-finance:spare-parts:spare-purchase"), false);
});

test("changing a business income cannot reverse more cash than remains available", () => {
  const snapshot = withBusinessRows("clinic", "module-08", [{
    id: "clinic-invoice-1", invoiceNo: "CL-1", date: "2026-12-13", total: 100, paid: 100
  }]);
  snapshot.balances[0] = 20;
  snapshot.expenses.push({
    id: "business-finance:clinic:clinic-invoice-1",
    date: "2026-12-13", kind: "إيراد", category: "تحصيل عيادة",
    amount: 100, account: 0, note: "CL-1"
  });
  snapshot.ledger.push({
    id: "business-finance:clinic:clinic-invoice-1-ledger-0",
    a: 0, amount: 100, date: "2026-12-13", text: "تحصيل عيادة"
  });
  snapshot.transactions.push({
    id: "business-finance:clinic:clinic-invoice-1",
    type: "إيراد", note: "تحصيل عيادة", account: 0, amount: 100, createdAt: "2026-12-13T08:00:00.000Z"
  });
  snapshot.journalEntries.push({
    id: "business-finance:clinic:clinic-invoice-1", no: "BIZ-clinic-clinic-invoice", date: "2026-12-13",
    description: "تحصيل عيادة", source: "نظام متخصص: clinic",
    lines: [
      { account: "1101", note: "تحصيل عيادة", debit: 100, credit: 0 },
      { account: "4101", note: "تحصيل عيادة", debit: 0, credit: 100 }
    ],
    total: 100, status: "تمت", createdAt: "2026-12-13T08:00:00.000Z"
  });

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "clinic", moduleKey: "module-08",
    record: { id: "clinic-invoice-1", invoiceNo: "CL-1", date: "2026-12-13", total: 100, paid: 0 }
  })), /الرصيد المتاح لا يكفي لعكس الإيراد السابق/);
});

test("personal notes are saved with bounded formatting and can be deleted by their owner", () => {
  const snapshot = createDefaultSnapshot();
  const note = {
    id: "note-1", ownerId: "mohamed", title: "ملاحظة", content: "نص تجريبي",
    fontFamily: "Tahoma", fontSize: 20, color: "#112233", backgroundColor: "#ffffff",
    images: [{ id: "image-1", name: "photo.jpg", dataUrl: "data:image/jpeg;base64,AAAA" }],
    createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z"
  };
  const saved = applyShopOperation(snapshot, operation("note.save", { note }));
  assert.equal(saved.notes.length, 1);
  assert.equal(saved.notes[0].fontFamily, "Tahoma");
  assert.throws(() => applyShopOperation(saved, operation("note.delete", { noteId: "note-1", ownerId: "someone-else" })), /ملاحظة تخص مستخدمًا آخر/);
  const removed = applyShopOperation(saved, operation("note.delete", { noteId: "note-1", ownerId: "mohamed" }));
  assert.equal(removed.notes.length, 0);
});

test("payroll and employee advances post balanced journal entries", () => {
  const snapshot = createDefaultSnapshot();
  const originalCashBalance = snapshot.balances[0];
  snapshot.hrms.payroll.push({ id: "payroll-1", employeeId: "emp-1", month: "2026-12", net: 125, status: "معتمد" });
  const payroll = applyShopOperation(snapshot, operation("hrms.status", {
    kind: "payroll", recordId: "payroll-1", status: "تم الصرف", account: 0
  }));
  assert.equal(payroll.balances[0], snapshot.balances[0] - 125);
  assert.equal(snapshot.balances[0], originalCashBalance, "applying an operation must not mutate its source snapshot");
  assert.equal(payroll.exp, snapshot.exp + 125);
  assert.equal(payroll.journalEntries[0].total, 125);
  assert.equal(payroll.journalEntries[0].lines[0].account, "5102");
  assert.equal(payroll.journalEntries[0].lines[1].account, "1101");

  const loanState = createDefaultSnapshot();
  loanState.hrms.loans.push({ id: "loan-1", employeeId: "emp-1", amount: 80, status: "معتمد" });
  const loan = applyShopOperation(loanState, operation("hrms.status", {
    kind: "loans", recordId: "loan-1", status: "تم الصرف", account: 1
  }));
  assert.equal(loan.balances[1], loanState.balances[1] - 80);
  assert.equal(loan.journalEntries[0].lines[0].account, "1203");
  assert.equal(loan.journalEntries[0].lines[1].account, "1102");

  const repaymentOperation = operation("hrms.loan.repayment", { loanId: "loan-1", amount: 20, account: 2 });
  repaymentOperation.id = "repayment-1";
  const afterRepayment = applyShopOperation(loan, repaymentOperation);
  const savedLoan = afterRepayment.hrms.loans.find(row => row.id === "loan-1");
  assert.equal(savedLoan.paid, 20);
  assert.equal(savedLoan.remaining, 60);
  assert.equal(afterRepayment.balances[2], loan.balances[2] + 20);
  assert.equal(afterRepayment.journalEntries[0].lines[0].account, "1103");
  assert.equal(afterRepayment.journalEntries[0].lines[1].account, "1203");

  const overpayment = operation("hrms.loan.repayment", { loanId: "loan-1", amount: 61, account: 2 });
  overpayment.id = "repayment-2";
  assert.throws(() => applyShopOperation(afterRepayment, overpayment), /لا تتجاوز المتبقي/);
});

test("paid payroll, rejected loans and decided leave requests cannot be reopened", () => {
  const payrollState = createDefaultSnapshot();
  payrollState.hrms.payroll.push({ id: "payroll-final", employeeId: "emp-1", month: "2026-12", net: 100, status: "معتمد" });
  const paid = applyShopOperation(payrollState, operation("hrms.status", {
    kind: "payroll", recordId: "payroll-final", status: "تم الصرف", account: 0
  }));
  assert.throws(() => applyShopOperation(paid, operation("hrms.status", {
    kind: "payroll", recordId: "payroll-final", status: "معتمد"
  })), /تم صرف هذا المرتب بالفعل/);

  const rejectedLoanState = createDefaultSnapshot();
  rejectedLoanState.hrms.loans.push({ id: "loan-rejected", employeeId: "emp-1", amount: 100, status: "مرفوض" });
  assert.throws(() => applyShopOperation(rejectedLoanState, operation("hrms.status", {
    kind: "loans", recordId: "loan-rejected", status: "معتمد"
  })), /تم البت في طلب السلفة/);

  const paidLoanState = createDefaultSnapshot();
  paidLoanState.hrms.loans.push({ id: "loan-paid", employeeId: "emp-1", amount: 100, status: "تم الصرف" });
  assert.throws(() => applyShopOperation(paidLoanState, operation("hrms.status", {
    kind: "loans", recordId: "loan-paid", status: "مرفوض"
  })), /تم البت في طلب السلفة/);

  const approvedLeaveState = createDefaultSnapshot();
  approvedLeaveState.hrms.leaves.push({ id: "leave-approved", employeeId: "emp-1", days: 2, status: "معتمد" });
  assert.throws(() => applyShopOperation(approvedLeaveState, operation("hrms.status", {
    kind: "leaves", recordId: "leave-approved", status: "مرفوض"
  })), /تم البت في طلب الإجازة/);
});

test("pharmacy sales consume earliest-expiring batches and returns restore the same batches", () => {
  const snapshot = withBusinessRows("pharmacy", "module-04", [
    { id: "batch-early", code: "MED-1", batchNo: "EARLY", expiry: "2027-01-01", quantity: 2 },
    { id: "batch-late", code: "MED-1", batchNo: "LATE", expiry: "2027-06-01", quantity: 4 }
  ]);
  const sold = applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-03",
    record: { id: "sale-fefo", invoiceNo: "PH-FEFO", itemCode: "MED-1", quantity: 5, unitPrice: 10, total: 50, paid: 0 }
  }));
  assert.equal(sold.expenses.some(entry => entry.id === "business-finance:pharmacy:sale-fefo"), false,
    "an explicitly unpaid pharmacy sale must not increase collected cash");
  const stockAfterSale = sold.systemSettings.preferences.businessSystems.pharmacy["module-04"];
  assert.equal(stockAfterSale.find(row => row.id === "batch-early").quantity, 0);
  assert.equal(stockAfterSale.find(row => row.id === "batch-late").quantity, 1);
  const sale = sold.systemSettings.preferences.businessSystems.pharmacy["module-03"][0];
  assert.deepEqual(sale.batchAllocations.map(allocation => allocation.quantity), [2, 3]);

  const returned = applyShopOperation(sold, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-07",
    record: { id: "return-fefo", originalInvoice: "PH-FEFO", itemCode: "MED-1", quantity: 3 }
  }));
  const stockAfterReturn = returned.systemSettings.preferences.businessSystems.pharmacy["module-04"];
  assert.equal(stockAfterReturn.find(row => row.id === "batch-early").quantity, 2);
  assert.equal(stockAfterReturn.find(row => row.id === "batch-late").quantity, 2);

  const afterDeleteReturn = applyShopOperation(returned, operation("business.record.delete", {
    systemKey: "pharmacy", moduleKey: "module-07", recordId: "return-fefo"
  }));
  const finalStock = afterDeleteReturn.systemSettings.preferences.businessSystems.pharmacy["module-04"];
  assert.equal(finalStock.find(row => row.id === "batch-early").quantity, 0);
  assert.equal(finalStock.find(row => row.id === "batch-late").quantity, 1);
});

test("pharmacy refunds reduce cash and post one expense journal", () => {
  const snapshot = withBusinessRows("pharmacy", "module-04", [
    { id: "batch-cash", code: "MED-CASH", batchNo: "CASH-1", expiry: "2027-03-01", quantity: 5 }
  ]);
  const sold = applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-03",
    record: {
      id: "sale-cash", invoiceNo: "PH-CASH", itemCode: "MED-CASH",
      quantity: 2, unitPrice: 50, total: 100, paid: 80, paymentMethod: "نقدي"
    }
  }));
  assert.equal(sold.balances[0], snapshot.balances[0] + 80);
  assert.equal(sold.expenses.find(entry => entry.id === "business-finance:pharmacy:sale-cash")?.amount, 80);

  const refunded = applyShopOperation(sold, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-07",
    record: {
      id: "return-cash", originalInvoice: "PH-CASH", itemCode: "MED-CASH",
      quantity: 1, refundAmount: 30, paymentMethod: "نقدي"
    }
  }));
  assert.equal(refunded.balances[0], sold.balances[0] - 30);
  const refund = refunded.expenses.find(entry => entry.id === "business-finance:pharmacy:return-cash");
  assert.equal(refund?.kind, "مصروف");
  assert.equal(refund?.amount, 30);
  assert.ok(refunded.journalEntries.some(entry => entry.id === "business-finance:pharmacy:return-cash" && entry.total === 30));

  const edited = applyShopOperation(refunded, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-07",
    record: {
      id: "return-cash", originalInvoice: "PH-CASH", itemCode: "MED-CASH",
      quantity: 1, refundAmount: 20, paymentMethod: "نقدي"
    }
  }));
  assert.equal(edited.balances[0], sold.balances[0] - 20);
  assert.equal(edited.expenses.filter(entry => entry.id === "business-finance:pharmacy:return-cash").length, 1);
  assert.equal(edited.journalEntries.filter(entry => entry.id === "business-finance:pharmacy:return-cash").length, 1);
});

test("pharmacy return must refer to a real sale and cannot exceed the unsold return quantity", () => {
  const snapshot = withBusinessRows("pharmacy", "module-03", [{
    id: "sale-1", invoiceNo: "PH-100", itemCode: "MED-1", quantity: 3
  }]);
  snapshot.systemSettings.preferences.businessSystems.pharmacy["module-04"] = [
    { id: "stock-1", code: "MED-1", quantity: 0 }
  ];
  snapshot.systemSettings.preferences.businessSystems.pharmacy["module-07"] = [];

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-07",
    record: { id: "return-invalid", originalInvoice: "PH-999", itemCode: "MED-1", quantity: 1 }
  })), /فاتورة البيع الأصلية/);

  assert.throws(() => applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-07",
    record: { id: "return-too-large", originalInvoice: "PH-100", itemCode: "MED-1", quantity: 4 }
  })), /تتجاوز الكمية المباعة/);

  const returned = applyShopOperation(snapshot, operation("business.record.save", {
    systemKey: "pharmacy", moduleKey: "module-07",
    record: { id: "return-valid", originalInvoice: "PH-100", itemCode: "MED-1", quantity: 2 }
  }));
  assert.equal(returned.systemSettings.preferences.businessSystems.pharmacy["module-04"][0].quantity, 2);
  assert.throws(() => applyShopOperation(returned, operation("business.record.delete", {
    systemKey: "pharmacy", moduleKey: "module-03", recordId: "sale-1"
  })), /لها مرتجعات مسجلة/);
});
