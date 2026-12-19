import test from "node:test";
import assert from "node:assert/strict";
import {
  applyShopOperation,
  createDefaultSnapshot,
  getBranchPartnerList,
  getBranchProductList,
  getPartyBranchBalance,
  isItemAvailableInBranch,
  isPartyAvailableInBranch
} from "../lib/shop-data.ts";

const at = "2026-12-19T11:00:00.000Z";
const op = (id, type, payload) => ({ id, type, payload, createdAt: at });
const PARTNERS = "قائمة الشركاء الافتراضية";
const PARTNERS_3 = "قائمة شركاء الفرع الثالث";
const PRODUCTS = "النشاط التجاري الرئيسي";
const PRODUCTS_3 = "نشاط الفرع الثالث";

function branchState() {
  let state = createDefaultSnapshot();
  state.systemSettings.partnerLists = [PARTNERS, PARTNERS_3];
  state.systemSettings.productLists = [PRODUCTS, PRODUCTS_3];
  state.systemSettings.preferences.general = { taxNumber: "310123456700003" };
  state.branches[0].tax = "310123456700003";
  state.branches[0].partnerList = PARTNERS;
  state.branches[0].productList = PRODUCTS;
  state.balances = [1000, 1000, 100];

  state = applyShopOperation(state, op("branch-test-item", "item.save", {
    item: {
      id: "branch-shared-product", code: "BR-ITEM-1", n: "صنف مشترك",
      bar: "622000001234", cat: "اختبار", unit: "قطعة",
      cost: 10, price: 25, min: 0, stock: { "branch-main": 12 },
      productList: PRODUCTS
    }
  }));
  return state;
}

function addBranch(state, id, name, partnerList, productList, tax = "310123456700003") {
  return applyShopOperation(state, op(id + "-save", "branch.save", {
    branch: {
      id, key: id, n: name, phone: "", activity: "تجاري",
      address: "", city: "", country: "المملكة العربية السعودية",
      register: "", tax, email: "", partnerList, productList
    }
  }));
}

function addSharedCustomer(state) {
  return applyShopOperation(state, op("shared-customer-save", "party.save", {
    party: {
      id: "shared-customer", n: "عميل مشترك", phone: "0500000000",
      c: 1, bal: 0, branchId: "branch-main", partnerList: PARTNERS
    },
    balanceBranchId: "branch-main"
  }));
}

function makeSale(id, branchId, overrides = {}) {
  return {
    id, code: "INV-" + id, name: "المبيعات",
    partyId: "shared-customer", branchId,
    cart: [{ itemId: "branch-shared-product", q: 1, p: 25, cost: 10 }],
    disc: 0, total: 25, refId: null, sellerId: null, pay: -1,
    date: "2026-12-19", hour: 11, createdAt: at,
    ...overrides
  };
}

test("a branch shares the primary branch catalog only when assigned the same partner and product lists", () => {
  let state = branchState();
  state = addBranch(state, "branch-shared", "الفرع الثاني", PARTNERS, PRODUCTS);
  state = addBranch(state, "branch-isolated", "الفرع الثالث", PARTNERS_3, PRODUCTS_3);

  const item = state.items.find((entry) => entry.id === "branch-shared-product");
  assert.equal(item.stock["branch-main"], 12);
  assert.equal(item.stock["branch-shared"], 0);
  assert.equal(item.stock["branch-isolated"], 0);
  assert.equal(getBranchProductList(state, "branch-shared"), PRODUCTS);
  assert.equal(getBranchPartnerList(state, "branch-shared"), PARTNERS);
  assert.equal(isItemAvailableInBranch(state, item, "branch-shared"), true);
  assert.equal(isItemAvailableInBranch(state, item, "branch-isolated"), false);

  state = addSharedCustomer(state);
  const customer = state.parties.find((entry) => entry.id === "shared-customer");
  assert.equal(isPartyAvailableInBranch(state, customer, "branch-shared"), true);
  assert.equal(isPartyAvailableInBranch(state, customer, "branch-isolated"), false);
});

test("branch creation rejects a different tax number and inherits the primary tax number when blank", () => {
  const state = branchState();
  assert.throws(() => addBranch(state, "branch-other-tax", "منشأة مستقلة", PARTNERS, PRODUCTS, "399999999900003"),
    /رقم ضريبي مختلف/);
  const saved = addBranch(state, "branch-same-tax", "الفرع الثاني", PARTNERS, PRODUCTS, "");
  assert.equal(saved.branches.find((branch) => branch.id === "branch-same-tax")?.tax, "310123456700003");
});

test("shared customer definitions keep independent receivable balances per branch", () => {
  let state = branchState();
  state = addBranch(state, "branch-shared", "الفرع الثاني", PARTNERS, PRODUCTS);
  state = addSharedCustomer(state);
  state.items.find((item) => item.id === "branch-shared-product").stock["branch-shared"] = 10;

  state = applyShopOperation(state, op("sale-main", "invoice.create", { invoice: makeSale("sale-main", "branch-main") }));
  state = applyShopOperation(state, op("sale-shared", "invoice.create", { invoice: makeSale("sale-shared", "branch-shared") }));

  const customer = state.parties.find((entry) => entry.id === "shared-customer");
  assert.equal(getPartyBranchBalance(state, customer, "branch-main"), 25);
  assert.equal(getPartyBranchBalance(state, customer, "branch-shared"), 25);
  assert.equal(customer.bal, 50);
});


test("branch-specific expenses can use an assigned shared bank but cannot borrow another branch cash treasury", () => {
  let state = branchState();
  state = addBranch(state, "branch-shared", "الفرع الثاني", PARTNERS, PRODUCTS);
  state = applyShopOperation(state, op("expense-shared-bank-save", "finance.treasury.save", {
    treasury: {
      id: "bank-shared-expense", name: "حساب بنكي مشترك", code: "1102",
      type: "bank", branchId: "branch-main", branchIds: ["branch-main", "branch-shared"],
      receive: true, issue: true, active: true
    }
  }));
  state = applyShopOperation(state, op("expense-shared-branch", "expense.create", {
    kind: "مصروف", category: "مصروف فرع ثاني", account: 1, accountCode: "5101",
    generalAccountSelection: true, treasuryId: "bank-shared-expense", branchId: "branch-shared",
    amount: 25, taxRate: 0, date: "2026-12-19", payer: "الإدارة", paymentMethod: "تحويل بنكي"
  }));
  const expense = state.expenses.find((entry) => entry.id === "expense-shared-branch");
  const journal = state.journalEntries.find((entry) => entry.id === "expense-journal:expense-shared-branch");
  assert.equal(expense?.branchId, "branch-shared");
  assert.equal(journal?.branchId, "branch-shared");

  assert.throws(() => applyShopOperation(state, op("expense-cross-branch-cash", "expense.create", {
    kind: "مصروف", category: "مصروف غير مسموح", account: 0, accountCode: "5101",
    generalAccountSelection: true, treasuryId: "treasury-main", branchId: "branch-shared",
    amount: 5, taxRate: 0, date: "2026-12-19", payer: "الإدارة", paymentMethod: "نقدي"
  })), /غير متاح للفرع المختار/);
});

test("a bank account can be shared by assigned branches but a cash treasury cannot", () => {
  let state = branchState();
  state = addBranch(state, "branch-shared", "الفرع الثاني", PARTNERS, PRODUCTS);
  state = addSharedCustomer(state);
  state.items.find((item) => item.id === "branch-shared-product").stock["branch-shared"] = 10;
  state = applyShopOperation(state, op("shared-bank-save", "finance.treasury.save", {
    treasury: {
      id: "bank-shared", name: "الحساب البنكي الرئيسي", code: "1102",
      type: "bank", branchId: "branch-main", branchIds: ["branch-main", "branch-shared"],
      receive: true, issue: true, active: true
    }
  }));
  state = applyShopOperation(state, op("bank-sale-create", "invoice.create", {
    invoice: makeSale("bank-sale", "branch-shared", {
      pay: 1,
      paymentParts: [{ account: 1, amount: 25, treasuryId: "bank-shared" }]
    })
  }));
  assert.equal(state.docs.some((doc) => doc.id === "bank-sale"), true);

  assert.throws(() => applyShopOperation(state, op("cash-sale-cross-branch", "invoice.create", {
    invoice: makeSale("cash-sale", "branch-shared", {
      pay: 0,
      paymentParts: [{ account: 0, amount: 25, treasuryId: "treasury-main" }]
    })
  })), /غير متاح لفرع الفاتورة/);
});
