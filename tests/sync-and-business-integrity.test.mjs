import assert from "node:assert/strict";
import test from "node:test";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { isAppendOnlyOperation } from "../lib/sync-policy.ts";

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
});
