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
