import test from "node:test";
import assert from "node:assert/strict";
import { chunkSyncOperations, isAppendOnlyOperation, isSyncDeviceIdentityMismatch } from "../lib/sync-policy.ts";
import { createDefaultSnapshot } from "../lib/shop-data.ts";

const makeOperation = (id, type = "invoice.create", payload = {}) => ({
  id, type, payload, baseVersion: 1, createdAt: "2026-12-14T10:00:00.000Z"
});

test("web browser client IDs are not compared with account-level license IDs", () => {
  assert.equal(isSyncDeviceIdentityMismatch(undefined, "browser-local-client-id"), false);
});

test("registered Windows installation IDs remain bound to their sync session", () => {
  assert.equal(isSyncDeviceIdentityMismatch("dev_registered_installation", "dev_registered_installation"), false);
  assert.equal(isSyncDeviceIdentityMismatch("dev_registered_installation", "dev_other_installation"), true);
});

test("sync queues are split into ordered batches of at most 100 operations", () => {
  const operations = Array.from({ length: 205 }, (_, index) => makeOperation("op-" + index));
  const batches = chunkSyncOperations(operations, "device-123");
  assert.deepEqual(batches.map(batch => batch.length), [100, 100, 5]);
  assert.deepEqual(batches.flat().map(item => item.id), operations.map(item => item.id));
  assert.ok(batches.every(batch => batch.length <= 100));
});

test("sync batches stay below the serialized JSON byte limit", () => {
  const operations = Array.from({ length: 9 }, (_, index) =>
    makeOperation("large-" + index, "purchase", { note: "x".repeat(140) })
  );
  const maxBytes = 650;
  const batches = chunkSyncOperations(operations, "device-123", maxBytes, 100);
  assert.ok(batches.length > 1);
  for (const batch of batches) {
    const byteLength = new TextEncoder().encode(JSON.stringify({ ops: batch, deviceId: "device-123" })).byteLength;
    assert.ok(byteLength <= maxBytes);
  }
  assert.deepEqual(batches.flat().map(item => item.id), operations.map(item => item.id));
});

test("an individually oversized sync operation is rejected without being silently dropped", () => {
  const operation = makeOperation("too-large", "purchase", { attachment: "x".repeat(2048) });
  assert.throws(() => chunkSyncOperations([operation], "device-123", 512), /أكبر من حد المزامنة/);
});

test("sync chunk limits reject invalid values above the server's operation cap", () => {
  assert.throws(() => chunkSyncOperations([], "device-123", 1024, 101), /عدد عمليات/);
  assert.throws(() => chunkSyncOperations([], "device-123", 1024, 0), /عدد عمليات/);
});

test("new business records are append-only, while edits and deletion of existing records conflict-check", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.businessSystems = {
    restaurant: {
      "module-01": [{ id: "existing", name: "طاولة 1" }]
    }
  };
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("new", "business.record.save", {
    systemKey: "restaurant", moduleKey: "module-01", record: { id: "new-record" }
  })), true);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("edit", "business.record.save", {
    systemKey: "restaurant", moduleKey: "module-01", record: { id: "existing", name: "طاولة 2" }
  })), false);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("delete", "business.record.delete", {
    systemKey: "restaurant", moduleKey: "module-01", recordId: "existing"
  })), false);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("delete-missing", "business.record.delete", {
    systemKey: "restaurant", moduleKey: "module-01", recordId: "missing"
  })), true);
});

test("new HRMS records can be appended but existing records and status transitions conflict-check", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.hrms.employees.push({ id: "employee-1", name: "موظف" });
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("new-hr", "hrms.save", {
    kind: "employees", record: { id: "employee-2", name: "موظف جديد" }
  })), true);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("edit-hr", "hrms.save", {
    kind: "employees", record: { id: "employee-1", name: "اسم جديد" }
  })), false);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("status-hr", "hrms.status", {
    kind: "employees", recordId: "employee-1", status: "موقوف"
  })), false);
});

test("absolute stock opening/set operations conflict-check while validated waste is a delta", () => {
  const snapshot = createDefaultSnapshot();
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("waste", "stock.adjust", { mode: "waste" })), true);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("set", "stock.adjust", { mode: "set" })), false);
  assert.equal(isAppendOnlyOperation(snapshot, makeOperation("opening", "stock.adjust", { mode: "opening" })), false);
});

test("ordinary immutable transactions remain append-only", () => {
  const snapshot = createDefaultSnapshot();
  for (const type of ["sale", "purchase", "expense", "invoice.create", "voucher.create", "transfer.create", "expense.create", "account.adjust", "money.transfer", "check.create", "bank.match", "crm.activity.add", "project.task.comment", "approval.submit"]) {
    assert.equal(isAppendOnlyOperation(snapshot, makeOperation("op-" + type, type)), true, type);
  }
  for (const type of ["hrms.status", "hrms.loan.repayment", "approval.decide", "purchaseOrder.approval", "data.import"]) {
    assert.equal(isAppendOnlyOperation(snapshot, makeOperation("op-" + type, type)), false, type);
  }
});
