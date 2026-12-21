import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const operation = (type, payload, id) => ({
  id,
  type,
  payload,
  createdAt: "2026-12-20T10:00:00.000Z"
});

test("supplier disbursement reduces the supplier balance, pays a purchase invoice and posts a balanced journal", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 100;
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "supplier-pay-test", n: "مورد اختبار", phone: "", c: 0, bal: 0, branchId: "branch-main" }
  }, "supplier-pay-seed"));
  state.docs.push({
    id: "supplier-purchase-invoice",
    code: "PUR-SUP-001",
    name: "المشتريات",
    partyId: "supplier-pay-test",
    branchId: "branch-main",
    pay: -1,
    total: 30,
    paidAmount: 0,
    cart: [],
    date: "2026-12-20"
  });

  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "supplier-payment-1",
      type: "صرف لمورد",
      partyId: "supplier-pay-test",
      branchId: "branch-main",
      parts: [10, 0, 0],
      allocations: [{ invoiceId: "supplier-purchase-invoice", amount: 10 }],
      note: "دفعة للمورد",
      date: "2026-12-20"
    }
  }, "supplier-payment-create"));

  assert.equal(state.docs.find((doc) => doc.id === "supplier-purchase-invoice").paidAmount, 10);
  assert.equal(state.balances[0], 90);
  assert.equal(state.parties.find((party) => party.id === "supplier-pay-test").bal, -10);
  const journal = state.journalEntries.find((entry) => entry.id === "voucher-journal:supplier-payment-1");
  assert.ok(journal);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), 10);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.credit, 0), 10);
});

test("supplier receipt records money received from a supplier and reverses supplier balance direction", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 20;
  state = applyShopOperation(state, operation("party.save", {
    party: { id: "supplier-receipt-test", n: "مورد استرداد", phone: "", c: 0, bal: 0, branchId: "branch-main" }
  }, "supplier-receipt-seed"));

  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "supplier-receipt-1",
      type: "قبض من مورد",
      partyId: "supplier-receipt-test",
      branchId: "branch-main",
      parts: [5, 0, 0],
      allocations: [],
      note: "استرداد من المورد",
      date: "2026-12-20"
    }
  }, "supplier-receipt-create"));

  assert.equal(state.balances[0], 25);
  assert.equal(state.parties.find((party) => party.id === "supplier-receipt-test").bal, 5);
  const journal = state.journalEntries.find((entry) => entry.id === "voucher-journal:supplier-receipt-1");
  assert.ok(journal);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), 5);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.credit, 0), 5);
});
