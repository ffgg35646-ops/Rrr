import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const operation = (type, payload, id) => ({
  id,
  type,
  payload,
  createdAt: "2026-12-16T12:00:00.000Z"
});

function addCustomer(state, overrides = {}) {
  return applyShopOperation(state, operation("party.save", {
    party: {
      id: "customer-real-record-1",
      n: "عميل فعلي للاختبار",
      c: 1,
      phone: "01000000000",
      mobile: "01100000000",
      bal: 0,
      branchId: "branch-main",
      code: "1-000001",
      kind: "فردي",
      ...overrides
    }
  }, "customer-save-1"));
}

test("customer save keeps phone/mobile separately and rejects duplicate account codes", () => {
  let state = addCustomer(createDefaultSnapshot());
  const saved = state.parties.find((party) => party.id === "customer-real-record-1");
  assert.equal(saved.phone, "01000000000");
  assert.equal(saved.mobile, "01100000000");
  assert.equal(saved.code, "1-000001");

  assert.throws(() => applyShopOperation(state, operation("party.save", {
    party: {
      id: "customer-real-record-2",
      n: "عميل بكود مكرر",
      c: 1,
      phone: "",
      bal: 0,
      branchId: "branch-main",
      code: "1-000001"
    }
  }, "customer-save-duplicate")), /كود العميل أو المورد مستخدم بالفعل/);

  assert.doesNotThrow(() => applyShopOperation(state, operation("party.save", {
    party: {
      id: "supplier-same-sequence",
      n: "مورد مستقل",
      c: 0,
      phone: "",
      bal: 0,
      branchId: "branch-main",
      code: "1-000001"
    }
  }, "supplier-same-sequence-save")));
});

test("customer deletion succeeds only when the customer has no linked records", () => {
  let state = addCustomer(createDefaultSnapshot());
  state = applyShopOperation(state, operation("party.delete", {
    partyId: "customer-real-record-1"
  }, "customer-delete-1"));
  assert.equal(state.parties.some((party) => party.id === "customer-real-record-1"), false);
});

test("customer deletion is blocked when invoices reference the customer", () => {
  let state = addCustomer(createDefaultSnapshot());
  state.docs.push({
    id: "invoice-linked-customer",
    partyId: "customer-real-record-1",
    name: "المبيعات"
  });
  assert.throws(() => applyShopOperation(state, operation("party.delete", {
    partyId: "customer-real-record-1"
  }, "customer-delete-linked")), /لا يمكن حذف العميل لوجود فواتير أو سندات أو حركات أو سجلات مرتبطة به/);
});

test("customer deletion never removes default cash accounts or suppliers", () => {
  let state = addCustomer(createDefaultSnapshot(), {
    id: "customer-safe-delete",
    code: "1-000002"
  });
  const supplierBefore = state.parties.find((party) => party.id === "party-supplier-cash");
  assert.ok(supplierBefore);
  assert.throws(() => applyShopOperation(state, operation("party.delete", {
    partyId: "party-supplier-cash"
  }, "customer-cannot-delete-supplier")), /لا يمكن حذف حساب مورد من شاشة العملاء/);
  state = applyShopOperation(state, operation("party.delete", {
    partyId: "customer-safe-delete"
  }, "customer-delete-safe"));
  assert.ok(state.parties.some((party) => party.id === "party-supplier-cash"));
  assert.ok(state.parties.some((party) => party.id === "party-cash"));
  assert.equal(state.parties.some((party) => party.id === "customer-safe-delete"), false);
});
