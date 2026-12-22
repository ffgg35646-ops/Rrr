import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot, normaliseSnapshot } from "../lib/shop-data.ts";

const createdAt = "2026-12-19T09:00:00.000Z";
const op = (type, payload, id) => ({ id, type, payload, createdAt });
const partner = { id: "partner-1", name: "الشريك الأول", phone: "01000000000", branchId: "branch-main" };
const item = {
  id: "partner-item-1", code: "P-1", n: "رسيفر", bar: "622000000001", cat: "أجهزة",
  unit: "قطعة", cost: 100, price: 150, min: 0, stock: { "branch-main": 10 }, variants: []
};

function seeded() {
  let state = createDefaultSnapshot();
  state.items.push(structuredClone(item));
  state = applyShopOperation(state, op("partner.save", { partner }, "partner-create"));
  return state;
}

test("older snapshots are safely migrated with empty partner collections", () => {
  const state = normaliseSnapshot({ name: "قديم", parties: [], items: [] });
  assert.deepEqual(state.businessPartners, []);
  assert.deepEqual(state.partnerMovements, []);
});

test("goods issued to a partner reduce branch stock and goods received restore it", () => {
  let state = seeded();
  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-stock-out", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "بضاعة صادرة", lines: [{ itemId: item.id, quantity: 3 }], note: "تسليم للشريك"
    }
  }, "partner-stock-out-op"));
  assert.equal(state.items[0].stock["branch-main"], 7);
  assert.equal(state.partnerMovements[0].lines[0].quantityAfter, 3);
  assert.equal(state.stockLog[0].type, "صرف للشريك");

  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-stock-in", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "بضاعة واردة", lines: [{ itemId: item.id, quantity: 1 }], note: "استلام مرتجع من الشريك"
    }
  }, "partner-stock-in-op"));
  assert.equal(state.items[0].stock["branch-main"], 8);
  assert.equal(state.partnerMovements[0].lines[0].quantityAfter, 2);
  assert.equal(state.stockLog[0].type, "استلام من الشريك");

  assert.throws(() => applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-stock-over-return", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "بضاعة واردة", lines: [{ itemId: item.id, quantity: 3 }]
    }
  }, "partner-stock-over-return-op")), /أكبر من الرصيد المسجل لديه/);
  assert.equal(state.items[0].stock["branch-main"], 8);
});

test("opening stock at partner is recorded without deducting the business branch stock", () => {
  let state = seeded();
  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-opening-stock", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "رصيد افتتاحي لدى الشريك", lines: [{ itemId: item.id, quantity: 4 }], note: "رصيد عند بداية التشغيل"
    }
  }, "partner-opening-stock-op"));
  assert.equal(state.items[0].stock["branch-main"], 10);
  assert.equal(state.partnerMovements[0].lines[0].quantityAfter, 4);
});

test("partner money receipts and payments update cash, partner current-account balance and balanced journals", () => {
  let state = seeded();
  const attachment = { name: "supplier-invoice.jpg", type: "image/jpeg", size: 10, dataUrl: "data:image/jpeg;base64,dGVzdA==" };
  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-money-in", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "أموال واردة", amount: 100, account: 0, attachments: [attachment], note: "مبلغ أرسله الشريك"
    }
  }, "partner-money-in-op"));
  assert.equal(state.balances[0], 100);
  assert.equal(state.partnerMovements[0].moneyBalanceAfter, 100);
  assert.equal(state.partnerMovements[0].attachments[0].name, "supplier-invoice.jpg");

  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-money-out", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "أموال صادرة", amount: 30, account: 0, note: "تحويل للتاجر"
    }
  }, "partner-money-out-op"));
  assert.equal(state.balances[0], 70);
  assert.equal(state.partnerMovements[0].moneyBalanceAfter, 70);
  assert.equal(state.journalEntries.length, 2);
  for (const journal of state.journalEntries) {
    const debit = journal.lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = journal.lines.reduce((sum, line) => sum + line.credit, 0);
    assert.equal(debit, credit);
    assert.equal(journal.status, "تمت");
  }
});

test("partner cash payout cannot overdraw the selected account and does not partially mutate the snapshot", () => {
  const state = seeded();
  assert.throws(() => applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-cash-too-much", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "أموال صادرة", amount: 25, account: 0
    }
  }, "partner-cash-too-much-op")), /لا يكفي لصرف المبلغ للشريك/);
  assert.equal(state.balances[0], 0);
  assert.equal(state.partnerMovements.length, 0);
  assert.equal(state.journalEntries.length, 0);
});


test("partner-paid supplier settlement reduces supplier debt and clears the partner advance balance", () => {
  let state = seeded();
  state.balances[0] = 100;
  state.parties.push({
    id: "partner-supplier-1", n: "تاجر الأجهزة", phone: "", c: 0, bal: 200,
    balancesByBranch: { "branch-main": 200 }, branchId: "branch-main"
  });
  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-advance", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "أموال صادرة", amount: 70, account: 0, note: "مبلغ سلمته للشريك ليسدده للتاجر"
    }
  }, "partner-advance-op"));
  assert.equal(state.balances[0], 30);
  assert.equal(state.partnerMovements[0].moneyBalanceAfter, -70);

  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-vendor-settlement", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "سداد مورد بواسطة الشريك", amount: 70, supplierPartyId: "partner-supplier-1",
      supplierInvoiceRef: "SUP-44", note: "التاجر خصم المبلغ من الفاتورة", 
      attachments: [{ name: "supplier-proof.jpg", type: "image/jpeg", size: 10, dataUrl: "data:image/jpeg;base64,dGVzdA==" }]
    }
  }, "partner-vendor-settlement-op"));

  const supplier = state.parties.find((party) => party.id === "partner-supplier-1");
  assert.equal(supplier.bal, 130);
  assert.equal(supplier.balancesByBranch["branch-main"], 130);
  assert.equal(state.partnerMovements[0].moneyBalanceAfter, 0);
  assert.equal(state.partnerMovements[0].supplierName, "تاجر الأجهزة");
  assert.equal(state.partnerMovements[0].supplierInvoiceRef, "SUP-44");
  assert.equal(state.partnerMovements[0].attachments[0].name, "supplier-proof.jpg");
  assert.equal(state.balances[0], 30);

  const journal = state.journalEntries.find((entry) => entry.id === "partner-journal:partner-vendor-settlement");
  assert.equal(journal.lines.find((line) => line.account === "2101").debit, 70);
  assert.equal(journal.lines.find((line) => line.account === "2102").credit, 70);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), 70);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.credit, 0), 70);

  assert.throws(() => applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-vendor-settlement-too-large", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "سداد مورد بواسطة الشريك", amount: 131, supplierPartyId: "partner-supplier-1"
    }
  }, "partner-vendor-settlement-too-large-op")), /أكبر من مديونية المورد الحالية/);
  assert.equal(state.parties.find((party) => party.id === "partner-supplier-1").bal, 130);
  assert.equal(state.partnerMovements.length, 2);
});


test("partner stock movements keep variant quantity and aggregate item stock in sync", () => {
  let state = seeded();
  const storedItem = state.items.find((entry) => entry.id === item.id);
  storedItem.variants = [{
    id: "partner-variant-1", code: "P-1-BLACK-M", bar: "622000000002",
    color: "أسود", size: "M", model: "", season: "", cost: 90, price: 140, min: 0,
    stock: { "branch-main": 5 }
  }];
  storedItem.stock["branch-main"] = 5;

  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-variant-out", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "بضاعة صادرة", lines: [{ itemId: item.id, variantId: "partner-variant-1", quantity: 2 }]
    }
  }, "partner-variant-out-op"));
  assert.equal(state.items.find((entry) => entry.id === item.id).variants[0].stock["branch-main"], 3);
  assert.equal(state.items.find((entry) => entry.id === item.id).stock["branch-main"], 3);

  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: {
      id: "partner-variant-in", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19",
      kind: "بضاعة واردة", lines: [{ itemId: item.id, variantId: "partner-variant-1", quantity: 1 }]
    }
  }, "partner-variant-in-op"));
  assert.equal(state.items.find((entry) => entry.id === item.id).variants[0].stock["branch-main"], 4);
  assert.equal(state.items.find((entry) => entry.id === item.id).stock["branch-main"], 4);
});


test("partner opening money balance creates a balanced opening journal without changing cash", () => {
  let state = seeded();
  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: { id: "partner-opening-money", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19", kind: "رصيد افتتاحي نقدي", amount: 10000 }
  }, "partner-opening-money-op"));
  assert.equal(state.balances[0], 0);
  assert.equal(state.balances[1], 0);
  assert.equal(state.partnerMovements[0].moneyBalanceAfter, 10000);
  const journal = state.journalEntries.find((entry) => entry.id === "partner-journal:partner-opening-money");
  assert.ok(journal);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), 10000);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.credit, 0), 10000);
  assert.equal(journal.lines.find((line) => line.account === "2102").credit, 10000);
});

test("negative partner opening money balance records amount due from partner", () => {
  let state = seeded();
  state = applyShopOperation(state, op("partner.movement.create", {
    branchId: "branch-main",
    movement: { id: "partner-opening-debit", partnerId: "partner-1", branchId: "branch-main", date: "2026-12-19", kind: "رصيد افتتاحي نقدي", amount: -2500 }
  }, "partner-opening-debit-op"));
  assert.equal(state.partnerMovements[0].moneyBalanceAfter, -2500);
  const journal = state.journalEntries.find((entry) => entry.id === "partner-journal:partner-opening-debit");
  assert.equal(journal.lines.find((line) => line.account === "2102").debit, 2500);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), 2500);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.credit, 0), 2500);
});
