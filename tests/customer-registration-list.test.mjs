import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const op = (type, payload, id) => ({ id, type, payload, createdAt: "2026-12-18T12:30:00.000Z" });
const customer = (id = "customer-1") => ({ id, n: "عميل اختبار", phone: "01000000000", c: 1, bal: 0 });

test("new customer keeps registration timestamp", () => {
  const state = applyShopOperation(createDefaultSnapshot(), op("party.save", { party: customer() }, "create-customer"));
  assert.equal(state.parties[0].createdAt, "2026-12-18T12:30:00.000Z");
});

test("unused customer can be permanently deleted", () => {
  let state = applyShopOperation(createDefaultSnapshot(), op("party.save", { party: customer() }, "create-customer"));
  state = applyShopOperation(state, op("party.delete", { partyId: "customer-1" }, "delete-customer"));
  assert.equal(state.parties.length, 0);
});

test("customer linked to invoice cannot be permanently deleted", () => {
  let state = applyShopOperation(createDefaultSnapshot(), op("party.save", { party: customer() }, "create-customer"));
  state.docs.push({ id: "invoice-1", partyId: "customer-1", cart: [] });
  assert.throws(
    () => applyShopOperation(state, op("party.delete", { partyId: "customer-1" }, "delete-customer")),
    /مرتبط بفواتير أو تحصيلات أو حركات مالية أو مستندات محفوظة/
  );
  assert.equal(state.parties.length, 1);
});

test("supplier cannot be deleted through customer deletion operation", () => {
  let state = applyShopOperation(createDefaultSnapshot(), op("party.save", { party: { ...customer(), id: "supplier-1", c: 0 } }, "create-supplier"));
  assert.throws(() => applyShopOperation(state, op("party.delete", { partyId: "supplier-1" }, "delete-supplier")), /العميل غير موجود/);
});
