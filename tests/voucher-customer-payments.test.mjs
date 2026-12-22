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
  assert.equal(Number(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount || 0), 0);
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


test("customer receipt supports partial allocation and keeps the unallocated remainder as customer credit", () => {
  let state = stateWithOpenCustomerInvoice();
  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "customer-receipt-partial",
      code: "26-1-000004",
      type: "قبض من عميل",
      partyId: "payment-customer",
      parts: [30, 0, 0],
      note: "تحصيل مع رصيد زائد",
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 20 }]
    }
  }, "payment-partial-allocation-op"));

  assert.equal(state.balances[0], 30);
  assert.equal(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount, 20);
  assert.deepEqual(state.vouchers[0].allocations, [{ invoiceId: "payment-sale-invoice", amount: 20 }]);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, -10);
  const journal = state.journalEntries.find((entry) => entry.id === "voucher-journal:customer-receipt-partial");
  assert.equal(journal.total, 30);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), 30);
  assert.equal(journal.lines.reduce((sum, line) => sum + line.credit, 0), 30);
});

test("customer receipt rejects allocations above the receipt amount or invoice due without partial mutation", () => {
  const state = stateWithOpenCustomerInvoice();
  assert.throws(() => applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "customer-receipt-over",
      type: "قبض من عميل",
      partyId: "payment-customer",
      parts: [10, 0, 0],
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 11 }]
    }
  }, "payment-over-receipt-op")), /لا يمكن أن يتجاوز مبلغ السند/);
  assert.throws(() => applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "customer-receipt-over-invoice",
      type: "قبض من عميل",
      partyId: "payment-customer",
      parts: [30, 0, 0],
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 21 }]
    }
  }, "payment-over-invoice-op")), /مبلغ التسديد أكبر من المتبقي/);
  assert.equal(Number(state.balances[0] || 0), 0);
  assert.equal(state.vouchers.length, 0);
  assert.equal(Number(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount || 0), 0);
});


test("customer invoice can be settled in separate cash and multiple named bank treasuries", () => {
  let state = stateWithOpenCustomerInvoice();
  state.financeAccounts.push({ code: "110201", name: "الحساب البنكي الرئيسي", parent: "1102", active: true });
  state.financeAccounts.push({ code: "110202", name: "بنك الراجحي", parent: "1102", active: true });
  state.treasuries.push({
    id: "bank-main-payment-test",
    name: "الحساب البنكي الرئيسي",
    code: "110201",
    type: "bank",
    branchId: "branch-main",
    receive: true,
    issue: true,
    active: true
  });
  state.treasuries.push({
    id: "bank-rajhi-payment-test",
    name: "بنك الراجحي",
    code: "110202",
    type: "bank",
    branchId: "branch-main",
    receive: true,
    issue: true,
    active: true
  });
  state.systemSettings.preferences.paymentMethods = [
    { id: "cash-method", name: "نقدي", accountType: "الخزائن النقدية", treasuryId: "treasury-main" },
    { id: "main-bank-method", name: "تحويل بنكي رئيسي", accountType: "الحسابات البنكية", treasuryId: "bank-main-payment-test" },
    { id: "rajhi-method", name: "بنك الراجحي", accountType: "الحسابات البنكية", treasuryId: "bank-rajhi-payment-test" }
  ];

  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "named-cash-payment",
      type: "قبض من عميل",
      partyId: "payment-customer",
      branchId: "branch-main",
      parts: [10, 0, 0],
      paymentLines: [{
        account: 0,
        amount: 10,
        paymentMethodId: "cash-method",
        methodName: "نقدي",
        treasuryId: "treasury-main",
        treasuryName: "الخزنة الرئيسية"
      }],
      note: "الدفعة النقدية الأولى",
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 10 }]
    }
  }, "named-cash-payment-create"));

  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 10);
  assert.equal(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount, 10);
  assert.equal(state.balances[0], 10);
  assert.equal(state.vouchers.find((voucher) => voucher.id === "named-cash-payment").paymentLines[0].methodName, "نقدي");

  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "named-bank-payment",
      type: "قبض من عميل",
      partyId: "payment-customer",
      branchId: "branch-main",
      parts: [0, 10, 0],
      paymentLines: [
        {
          account: 1,
          amount: 5,
          paymentMethodId: "main-bank-method",
          methodName: "تحويل بنكي رئيسي",
          treasuryId: "bank-main-payment-test",
          treasuryName: "الحساب البنكي الرئيسي"
        },
        {
          account: 1,
          amount: 5,
          paymentMethodId: "rajhi-method",
          methodName: "بنك الراجحي",
          treasuryId: "bank-rajhi-payment-test",
          treasuryName: "بنك الراجحي"
        }
      ],
      note: "الدفعة البنكية الثانية",
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 10 }]
    }
  }, "named-bank-payment-create"));

  const invoice = state.docs.find((doc) => doc.id === "payment-sale-invoice");
  const bankVoucher = state.vouchers.find((voucher) => voucher.id === "named-bank-payment");
  const bankJournal = state.journalEntries.find((entry) => entry.id === "voucher-journal:named-bank-payment");
  assert.equal(invoice.paidAmount, 20);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 0);
  assert.equal(state.balances[0], 10);
  assert.equal(state.balances[1], 10);
  assert.deepEqual(bankVoucher.paymentLines.map((line) => line.methodName), ["تحويل بنكي رئيسي", "بنك الراجحي"]);
  assert.equal(bankJournal.lines.find((line) => line.account === "110201").debit, 5);
  assert.equal(bankJournal.lines.find((line) => line.account === "110202").debit, 5);
  assert.equal(bankJournal.lines.reduce((sum, line) => sum + line.debit, 0), 10);
  assert.equal(bankJournal.lines.reduce((sum, line) => sum + line.credit, 0), 10);

  state = applyShopOperation(state, operation("voucher.cancel", {
    voucherId: "named-bank-payment",
    cancelledBy: "manager-1"
  }, "named-bank-payment-cancel"));

  assert.equal(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount, 10);
  assert.equal(state.parties.find((party) => party.id === "payment-customer").bal, 10);
  assert.equal(state.balances[1], 0);
  const reversal = state.journalEntries.find((entry) => entry.reversalOf === bankJournal.id);
  assert.ok(reversal);
  assert.equal(reversal.lines.find((line) => line.account === "110201").credit, 5);
  assert.equal(reversal.lines.find((line) => line.account === "110202").credit, 5);
});


test("legacy finance receipt records its configured treasury instead of the aggregated bank or cash account", () => {
  let state = stateWithOpenCustomerInvoice();
  state.systemSettings.preferences.paymentMethods = [
    { id: "cash", name: "نقدي", accountType: "الخزائن النقدية", treasuryId: "treasury-main" }
  ];
  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "finance-screen-cash-receipt",
      type: "قبض من عميل",
      partyId: "payment-customer",
      branchId: "branch-main",
      parts: [10, 0, 0],
      paymentMethodId: "cash",
      methodName: "نقدي",
      treasuryId: "treasury-main",
      treasuryName: "الخزنة الرئيسية",
      note: "سند قبض من شاشة المالية",
      date: "2026-12-16",
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 10 }]
    }
  }, "finance-screen-cash-receipt-create"));

  const voucher = state.vouchers.find((entry) => entry.id === "finance-screen-cash-receipt");
  const journal = state.journalEntries.find((entry) => entry.id === "voucher-journal:finance-screen-cash-receipt");
  assert.equal(voucher.paymentLines[0].paymentMethodId, "cash");
  assert.equal(voucher.paymentLines[0].treasuryId, "treasury-main");
  assert.equal(voucher.branchId, "branch-main");
  assert.equal(journal.lines.find((line) => line.account === "1101").debit, 10);
  assert.equal(state.docs.find((doc) => doc.id === "payment-sale-invoice").paidAmount, 10);
});
test("POS collection of a previous invoice is allocated to the invoice and counted in the active session close", () => {
  let state = stateWithOpenCustomerInvoice();
  state.financeAccounts.push({ code: "1104", name: "صندوق جهاز نقاط البيع", parent: "11", active: true });
  state.treasuries.push({
    id: "treasury-pos-collection",
    name: "صندوق جهاز نقاط البيع",
    code: "1104",
    type: "cash",
    category: "pos",
    branchId: "branch-main",
    receive: true,
    issue: true,
    active: true
  });
  state.balances[0] = 5;
  state.cashierShifts.unshift({
    id: "pos-collection-shift",
    cashier: "cashier-1",
    branchId: "branch-main",
    openingCash: 5,
    openedAt: createdAt,
    status: "مفتوحة",
    deviceId: "pos-collection-device",
    deviceName: "جهاز الكاشير",
    deviceMode: "custody",
    posTreasuryId: "treasury-pos-collection"
  });

  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "pos-old-invoice-receipt",
      type: "قبض من عميل",
      partyId: "payment-customer",
      branchId: "branch-main",
      shiftId: "pos-collection-shift",
      parts: [10, 0, 0],
      paymentLines: [{
        account: 0,
        amount: 10,
        paymentMethodId: "cash",
        methodName: "نقدي",
        treasuryId: "treasury-pos-collection",
        treasuryName: "صندوق جهاز نقاط البيع"
      }],
      allocations: [{ invoiceId: "payment-sale-invoice", amount: 10 }],
      note: "تحصيل فاتورة سابقة من نقاط البيع",
      date: "2026-12-16"
    }
  }, "pos-old-invoice-receipt-create"));

  assert.equal(state.vouchers.find((entry) => entry.id === "pos-old-invoice-receipt").shiftId, "pos-collection-shift");
  assert.equal(state.docs.find((entry) => entry.id === "payment-sale-invoice").paidAmount, 10);

  state = applyShopOperation(state, operation("voucher.create", {
    voucher: {
      id: "pos-general-customer-receipt",
      type: "قبض من عميل",
      partyId: "payment-customer",
      branchId: "branch-main",
      shiftId: "pos-collection-shift",
      parts: [3, 0, 0],
      paymentLines: [{
        account: 0, amount: 3, methodName: "نقدي",
        treasuryId: "treasury-pos-collection", treasuryName: "صندوق جهاز نقاط البيع"
      }],
      allocations: [],
      note: "قبض عام من عميل أثناء الجلسة",
      date: "2026-12-16"
    }
  }, "pos-general-customer-receipt"));

  assert.equal(state.vouchers.find((entry) => entry.id === "pos-general-customer-receipt").shiftId, "pos-collection-shift");

  state = applyShopOperation(state, operation("shift.close", {
    shiftId: "pos-collection-shift",
    closingCash: 18,
    settlements: [{ treasuryId: "treasury-main", amount: 18 }]
  }, "pos-collection-shift-close"));

  const closed = state.cashierShifts.find((entry) => entry.id === "pos-collection-shift");
  assert.equal(closed.expectedCash, 18);
  assert.equal(closed.variance, 0);
  assert.equal(closed.status, "مغلقة");
});



test("wallet payment method routes customer receipts to the wallet ledger and rejects a mismatched treasury", () => {
  let state = stateWithOpenCustomerInvoice();
  state.balances = [0, 0, 500];
  state = applyShopOperation(state, operation("wallet-method-setup", "finance.treasury.save", {
    treasury: {
      id: "wallet-receipts", name: "محفظة التحصيل", code: "1103",
      type: "wallet", category: "wallet", branchId: "branch-main",
      receive: true, issue: true, active: true
    }
  }, "wallet-method-setup"));
  state.systemSettings.preferences.paymentMethods = [
    { id: "wallet-method", name: "محفظة إلكترونية", accountType: "محافظ إلكترونية", treasuryId: "wallet-receipts" }
  ];
  state = applyShopOperation(state, operation("wallet-customer-receipt", "voucher.create", {
    voucher: {
      id: "wallet-receipt", code: "26-1-WALLET", type: "قبض من عميل",
      partyId: "payment-customer", parts: [0, 0, 30],
      paymentLines: [{
        account: 2, amount: 30, paymentMethodId: "wallet-method",
        methodName: "محفظة إلكترونية", treasuryId: "wallet-receipts", treasuryName: "محفظة التحصيل"
      }],
      paymentMethodId: "wallet-method", methodName: "محفظة إلكترونية",
      treasuryId: "wallet-receipts", treasuryName: "محفظة التحصيل",
      date: "2026-12-16", allocations: [{ invoiceId: "payment-sale-invoice", amount: 20 }]
    }
  }, "wallet-customer-receipt"));
  assert.equal(state.balances[2], 530);
  const journal = state.journalEntries.find(entry => entry.id === "voucher-journal:wallet-receipt");
  assert.ok(journal.lines.some(line => line.account === "1103" && line.debit === 30));

  const invalid = structuredClone(state);
  invalid.systemSettings.preferences.paymentMethods = [
    { id: "wrong-method", name: "محفظة خاطئة", accountType: "الحسابات البنكية", treasuryId: "wallet-receipts" }
  ];
  assert.throws(() => applyShopOperation(invalid, operation("wallet-wrong-type", "voucher.create", {
    voucher: {
      id: "wallet-wrong", code: "26-1-WALLET-X", type: "قبض من عميل",
      partyId: "payment-customer", parts: [0, 0, 10],
      paymentLines: [{
        account: 2, amount: 10, paymentMethodId: "wrong-method",
        methodName: "محفظة خاطئة", treasuryId: "wallet-receipts", treasuryName: "محفظة التحصيل"
      }],
      paymentMethodId: "wrong-method", methodName: "محفظة خاطئة",
      treasuryId: "wallet-receipts", treasuryName: "محفظة التحصيل",
      date: "2026-12-16", allocations: []
    }
  }, "wallet-wrong-type")), /نوع الحساب لا يطابق نوع طريقة الدفع المحددة/);
});
