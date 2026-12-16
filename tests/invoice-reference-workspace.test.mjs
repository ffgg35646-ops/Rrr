import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const createdAt = "2026-12-16T09:00:00.000Z";
const run = (state, type, payload, id, at = createdAt) =>
  applyShopOperation(state, { id, type, payload, createdAt: at });

function withInvoiceData() {
  let state = createDefaultSnapshot();
  state.branches.push({ id: "branch-second", key: "second", n: "فرع ثاني" });
  state = run(state, "item.save", {
    item: {
      id: "invoice-item",
      code: "INV-ITEM-1",
      n: "صنف فاتورة",
      bar: "622000009911",
      cat: "اختبار",
      unit: "قطعة",
      cost: 10,
      price: 20,
      min: 0,
      stock: { "branch-main": 10, "branch-second": 5 }
    }
  }, "invoice-seed-item");
  return state;
}

function invoice(overrides = {}) {
  return {
    id: "invoice-sale-1",
    code: "SALE-001",
    name: "المبيعات",
    partyId: "party-cash",
    branchId: "branch-main",
    cart: [{ itemId: "invoice-item", q: 2, p: 20, cost: 999, branchId: "branch-main" }],
    disc: 0,
    total: 40,
    refId: null,
    sellerId: null,
    pay: -1,
    date: "2026-12-16",
    hour: 9,
    createdAt,
    ...overrides
  };
}

test("invoice drafts persist for each invoice type without posting inventory or financial activity", () => {
  for (const name of ["المبيعات", "المشتريات", "مرتجع مبيعات", "مرتجع مشتريات"]) {
    let state = withInvoiceData();
    const before = {
      mainStock: state.items[0].stock["branch-main"],
      secondStock: state.items[0].stock["branch-second"],
      balances: state.balances.slice(),
      customerBalance: state.parties.find((party) => party.id === "party-cash").bal,
      supplierBalance: state.parties.find((party) => party.id === "party-supplier-cash").bal,
      docs: state.docs.length,
      stockLog: state.stockLog.length,
      partyLog: state.partyLog.length,
      journals: state.journalEntries.length
    };
    const draft = {
      id: "draft-" + name,
      name,
      code: "DRAFT-" + name,
      partyId: name.includes("مشتريات") ? "party-supplier-cash" : "party-cash",
      branchId: "branch-main",
      cart: [{ itemId: "invoice-item", q: 1, p: 20, cost: 10, branchId: "branch-main" }],
      disc: 0,
      pay: -1,
      date: "2026-12-16",
      attachments: [],
      updatedAt: createdAt
    };
    state = run(state, "invoice.draft.save", { draft }, "save-" + name);
    assert.equal(state.invoiceDrafts.length, 1);
    assert.equal(state.invoiceDrafts[0].name, name);
    assert.equal(state.items[0].stock["branch-main"], before.mainStock);
    assert.equal(state.items[0].stock["branch-second"], before.secondStock);
    assert.deepEqual(state.balances, before.balances);
    assert.equal(state.parties.find((party) => party.id === "party-cash").bal, before.customerBalance);
    assert.equal(state.parties.find((party) => party.id === "party-supplier-cash").bal, before.supplierBalance);
    assert.equal(state.docs.length, before.docs);
    assert.equal(state.stockLog.length, before.stockLog);
    assert.equal(state.partyLog.length, before.partyLog);
    assert.equal(state.journalEntries.length, before.journals);

    state = run(state, "invoice.draft.delete", { draftId: draft.id, name }, "delete-" + name);
    assert.equal(state.invoiceDrafts.length, 0);
    assert.equal(state.items[0].stock["branch-main"], before.mainStock);
  }
});

test("sales purchases and both return types use the same invoice posting and linked source data", () => {
  let state = withInvoiceData();
  state = run(state, "invoice.create", { invoice: invoice() }, "issue-sale");
  assert.equal(state.items[0].stock["branch-main"], 8);
  assert.equal(state.parties.find((party) => party.id === "party-cash").bal, 40);
  assert.equal(state.stockLog[0].sourceDocumentId, "invoice-sale-1");

  const saleReturn = invoice({
    id: "invoice-sales-return-1",
    code: "SALE-RETURN-001",
    name: "مرتجع مبيعات",
    cart: [{ itemId: "invoice-item", q: 1, p: 20, cost: 10, branchId: "branch-main" }],
    total: 20,
    refId: "invoice-sale-1",
    reason: "مرتجع عميل"
  });
  state = run(state, "invoice.create", { invoice: saleReturn }, "issue-sales-return");
  assert.equal(state.items[0].stock["branch-main"], 9);
  assert.equal(state.parties.find((party) => party.id === "party-cash").bal, 20);
  assert.equal(state.stockLog[0].sourceDocumentId, "invoice-sales-return-1");

  const purchase = invoice({
    id: "invoice-purchase-1",
    code: "PUR-001",
    name: "المشتريات",
    partyId: "party-supplier-cash",
    cart: [{ itemId: "invoice-item", q: 3, p: 10, cost: 10, branchId: "branch-main" }],
    total: 30
  });
  state = run(state, "invoice.create", { invoice: purchase }, "issue-purchase");
  assert.equal(state.items[0].stock["branch-main"], 12);
  assert.equal(state.parties.find((party) => party.id === "party-supplier-cash").bal, 30);
  assert.equal(state.stockLog[0].sourceDocumentId, "invoice-purchase-1");

  const purchaseReturn = invoice({
    id: "invoice-purchase-return-1",
    code: "PUR-RETURN-001",
    name: "مرتجع مشتريات",
    partyId: "party-supplier-cash",
    cart: [{ itemId: "invoice-item", q: 1, p: 10, cost: 10, branchId: "branch-main" }],
    total: 10,
    refId: "invoice-purchase-1",
    reason: "مرتجع للمورد"
  });
  state = run(state, "invoice.create", { invoice: purchaseReturn }, "issue-purchase-return");
  assert.equal(state.items[0].stock["branch-main"], 11);
  assert.equal(state.parties.find((party) => party.id === "party-supplier-cash").bal, 20);
  assert.equal(state.stockLog[0].sourceDocumentId, "invoice-purchase-return-1");
});

test("invoice stock movement and cancellation use each line branch exactly once", () => {
  let state = withInvoiceData();
  state = run(state, "invoice.create", {
    invoice: invoice({
      id: "invoice-second-branch",
      code: "SALE-SECOND-001",
      cart: [{ itemId: "invoice-item", q: 2, p: 20, cost: 10, branchId: "branch-second" }]
    })
  }, "issue-second-branch-sale");

  assert.equal(state.items[0].stock["branch-main"], 10);
  assert.equal(state.items[0].stock["branch-second"], 3);
  const originalMovements = state.stockLog.filter((movement) => movement.sourceDocumentId === "invoice-second-branch");
  assert.equal(originalMovements.length, 1);
  assert.equal(originalMovements[0].branchId, "branch-second");
  assert.equal(originalMovements[0].quantity, -2);

  state = run(state, "invoice.cancel", {
    invoiceId: "invoice-second-branch",
    reason: "اختبار إلغاء",
    cancelledBy: "manager"
  }, "cancel-second-branch-sale", "2026-12-16T10:00:00.000Z");

  assert.equal(state.items[0].stock["branch-main"], 10);
  assert.equal(state.items[0].stock["branch-second"], 5);
  const allMovements = state.stockLog.filter((movement) => movement.sourceDocumentId === "invoice-second-branch");
  assert.equal(allMovements.length, 2);
  assert.deepEqual(allMovements.map((movement) => movement.quantity).sort((a, b) => a - b), [-2, 2]);
  assert.ok(state.docs.find((doc) => doc.id === "invoice-second-branch").status === "cancelled");
});

test("invoice taxes are taken from configured tax rows and included tax is not double counted", () => {
  let state = withInvoiceData();
  state.systemSettings.preferences = {
    ...state.systemSettings.preferences,
    taxRates: [{ id: "vat-14", name: "ضريبة 14%", rate: 14, included: false }]
  };
  state = run(state, "invoice.create", {
    invoice: invoice({
      id: "invoice-taxed",
      code: "SALE-TAX-001",
      cart: [{
        itemId: "invoice-item", q: 1, p: 20, cost: 10,
        discount: 0, discountType: "v", taxId: "vat-14", taxRate: 14,
        taxIncluded: false, branchId: "branch-main"
      }],
      invoiceDiscountAmount: 0,
      taxAmount: 2.8,
      taxIncludedAmount: 0,
      total: 22.8
    })
  }, "issue-taxed-invoice");
  assert.equal(state.docs[0].total, 22.8);
  assert.equal(state.docs[0].taxAmount, 2.8);

  assert.throws(() => run(state, "invoice.create", {
    invoice: invoice({
      id: "invoice-manual-tax",
      code: "SALE-TAX-MANUAL",
      cart: [{ itemId: "invoice-item", q: 1, p: 20, cost: 10, branchId: "branch-main" }],
      taxAmount: 2.8
    })
  }, "issue-manual-tax"), /لا يمكن إضافة ضريبة يدوية/);
});
