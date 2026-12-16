import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const createdAt = "2026-12-16T09:00:00.000Z";
const operation = (type, payload, id) => ({ id, type, payload, createdAt });

function stateWithOpenCustomerInvoice() {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, operation("item.save", {
    item: {
      id: "payment-item",
      code: "PAY-ITEM-1",
      n: "صنف اختبار المدفوعات",
      bar: "622000000501",
      cat: "اختبار",
      unit: "قطعة",
      cost: 10,
      price: 20,
      min: 0,
      stock: { "branch-main": 10 }
    }
  }, "payment-seed-item"));
  state = applyShopOperation(state, operation("party.save", {
    party: {
      id: "payment-customer",
      n: "عميل اختبار المدفوعات",
      phone: "",
      c: 1,
      branchId: "branch-main"
    }
  }, "payment-seed-customer"));
  state = applyShopOperation(state, operation("invoice.create", {
    invoice: {
      id: "payment-sale-invoice",
      code: "SALE-PAY-001",
      name: "المبيعات",
      partyId: "payment-customer",
      branchId: "branch-main",
      cart: [{ itemId: "payment-item", q: 1, p: 20, cost: 999 }],
      disc: 0,
      total: 20,
      refId: null,
      sellerId: null,
      pay: -1,
      date: "2026-12-16",
      hour: 9,
      createdAt
    }
  }, "payment-create-credit-sale"));
  return state;
}

test("customer receipt uses real voucher, treasury, customer balance and invoice allocation, then reverses safely", () => {
  let state = stateWithOpenCustomerInvoice();
  const attachment = {
    name: "receipt-proof.pdf",
    type: "application/pdf",
    size: 12,
    dataUrl: "data:application/pdf;base64,dGVzdA=="
  };
  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "customer-receipt-1",
      code: "26-1-000001",
      type: "قبض من عميل",
      partyId: "payment-customer",
      parts: [10, 0, 0],
      note: "دفعة على الفاتورة",
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 10 }],
      attachments: [attachment],
      paymentMethodId: "cash",
      methodName: "نقدي",
      createdBy: "cashier-1",
      createdAt
    }
  }, "payment-receipt-create"));

  assert.equal(state.balances[0], 10);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 10);
  assert.equal(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount, 10);
  assert.equal(state.vouchers[0].code, "26-1-000001");
  assert.equal(state.vouchers[0].attachments[0].name, "receipt-proof.pdf");

  state = applyShopOperation(state, operation("voucher.cancel", {
    voucherId: "customer-receipt-1",
    cancelledBy: "manager-1"
  }, "payment-receipt-cancel"));

  assert.equal(state.balances[0], 0);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 20);
  assert.equal(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount, 0);
  assert.equal(state.vouchers[0].off, true);
  assert.ok(state.vouchers[0].cancelledAt);
  assert.equal(state.vouchers[0].cancelledBy, "manager-1");
  assert.throws(
    () => applyShopOperation(state, operation("voucher.cancel", { voucherId: "customer-receipt-1" }, "payment-receipt-cancel-again")),
    /السند غير موجود أو تم إلغاؤه بالفعل/
  );
});

test("customer refund reduces the treasury and its cancellation restores the original state", () => {
  let state = stateWithOpenCustomerInvoice();
  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "customer-receipt-full",
      code: "26-1-000002",
      type: "قبض من عميل",
      partyId: "payment-customer",
      parts: [20, 0, 0],
      note: "",
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 20 }]
    }
  }, "payment-receipt-full"));
  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "customer-refund-1",
      code: "26-1-000003",
      type: "رد لعميل",
      partyId: "payment-customer",
      parts: [5, 0, 0],
      note: "رد جزء من المبلغ",
      date: "2026-12-16",
      allocations: []
    }
  }, "payment-refund-create"));

  assert.equal(state.balances[0], 15);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 5);

  state = applyShopOperation(state, operation("voucher.cancel", {
    voucherId: "customer-refund-1",
    cancelledBy: "manager-1"
  }, "payment-refund-cancel"));

  assert.equal(state.balances[0], 20);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 0);
  assert.equal(state.vouchers.find((voucher) => voucher.id === "customer-refund-1").off, true);
});
