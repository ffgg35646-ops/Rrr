import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const operation = (type, payload, id, createdAt = "2026-12-16T08:00:00.000Z") => ({
  id, type, payload, createdAt
});

function withItem() {
  return applyShopOperation(createDefaultSnapshot(), operation("item.save", {
    item: {
      id: "invoice-screen-item",
      code: "INV-SCREEN-1",
      n: "صنف فحص الفاتورة",
      bar: "622000000099",
      cat: "اختبار",
      unit: "قطعة",
      cost: 10,
      price: 20,
      min: 0,
      stock: { "branch-main": 10 }
    }
  }, "seed-invoice-screen-item"));
}

function invoice(overrides = {}) {
  return {
    id: "invoice-screen-sale-1",
    code: "INV-SCREEN-001",
    name: "المبيعات",
    partyId: "party-cash",
    branchId: "branch-main",
    cart: [{ itemId: "invoice-screen-item", q: 1, p: 20, cost: 10 }],
    disc: 0,
    total: 20,
    refId: null,
    sellerId: null,
    pay: -1,
    date: "2026-12-16",
    hour: 8,
    createdAt: "2026-12-16T08:00:00.000Z",
    ...overrides
  };
}

test("invoice drafts persist without changing stock, balances, or posted invoices", () => {
  const before = withItem();
  const draft = {
    id: "invoice-draft-real-1",
    name: "المبيعات",
    code: "DRAFT-001",
    partyId: "party-cash",
    branchId: "branch-main",
    cart: [{ itemId: "invoice-screen-item", q: 2, p: 20, cost: 10 }],
    disc: 0,
    pay: -1,
    paymentMode: "credit",
    date: "2026-12-16",
    attachments: [],
    updatedAt: "2026-12-16T08:00:00.000Z"
  };
  const saved = applyShopOperation(before, operation("invoice.draft.save", { draft }, "save-invoice-draft"));
  assert.equal(saved.invoiceDrafts.length, 1);
  assert.equal(saved.invoiceDrafts[0].id, draft.id);
  assert.equal(saved.docs.length, 0);
  assert.equal(saved.items[0].stock["branch-main"], 10);
  assert.deepEqual(saved.balances, before.balances);
  assert.equal(saved.journalEntries.length, 0);

  const issued = applyShopOperation(saved, operation("invoice.create", {
    invoice: invoice({ id: "invoice-from-draft-1", draftId: draft.id, cart: draft.cart, total: 40 })
  }, "issue-from-draft"));
  assert.equal(issued.invoiceDrafts.length, 0);
  assert.equal(issued.docs[0].id, "invoice-from-draft-1");
  assert.equal(issued.items[0].stock["branch-main"], 8);
  assert.ok(issued.journalEntries.some((entry) => entry.sourceDocumentId === "invoice-from-draft-1"));
});

test("deleting a draft does not create a transaction or stock movement", () => {
  let state = withItem();
  const draft = {
    id: "invoice-draft-delete-1",
    name: "المشتريات",
    code: "PUR-DRAFT-001",
    partyId: "party-supplier-cash",
    branchId: "branch-main",
    cart: [],
    disc: 0,
    pay: -1,
    date: "2026-12-16",
    attachments: [],
    updatedAt: "2026-12-16T08:00:00.000Z"
  };
  state = applyShopOperation(state, operation("invoice.draft.save", { draft }, "save-purchase-draft"));
  state = applyShopOperation(state, operation("invoice.draft.delete", { draftId: draft.id }, "delete-purchase-draft"));
  assert.equal(state.invoiceDrafts.length, 0);
  assert.equal(state.docs.length, 0);
  assert.equal(state.stockLog.length, 0);
  assert.equal(state.transactions.length, 0);
});

test("invoice stock movement and cancellation use each line's selected branch", () => {
  let state = withItem();
  state.branches.push({
    id: "branch-second",
    key: "second",
    n: "فرع الفحص الثاني",
    primary: false
  });
  state.items[0].stock["branch-second"] = 5;

  state = applyShopOperation(state, operation("invoice.create", {
    invoice: invoice({
      id: "invoice-second-branch-line",
      code: "INV-SECOND-BRANCH",
      pay: 0,
      cart: [{ itemId: "invoice-screen-item", q: 1, p: 20, cost: 10, branchId: "branch-second" }]
    })
  }, "issue-invoice-second-branch-line"));

  assert.equal(state.items[0].stock["branch-main"], 10);
  assert.equal(state.items[0].stock["branch-second"], 4);
  assert.equal(state.stockLog[0].branchId, "branch-second");
  assert.equal(state.stockLog[0].sourceDocumentId, "invoice-second-branch-line");

  state = applyShopOperation(state, operation("invoice.cancel", {
    invoiceId: "invoice-second-branch-line",
    reason: "اختبار عكس المخزون"
  }, "cancel-invoice-second-branch-line", "2026-12-16T08:30:00.000Z"));

  assert.equal(state.items[0].stock["branch-main"], 10);
  assert.equal(state.items[0].stock["branch-second"], 5);
  assert.equal(state.stockLog[0].branchId, "branch-second");
  assert.equal(state.stockLog[0].sourceDocumentId, "invoice-second-branch-line");
});
