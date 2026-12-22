import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync(new URL("../components/commission-management-screen.tsx", import.meta.url), "utf8");
const data = readFileSync(new URL("../lib/shop-data.ts", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const invoice = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");

test("commission page is routed as a full independent workspace screen", () => {
  assert.match(workspace, /page === "العمولات"\) return <CommissionManagementScreen/);
  assert.match(screen, /<h2>العمولات<\/h2>/);
  assert.match(screen, /إضافة عمولة/);
  assert.match(screen, /سجل العمولات/);
  assert.match(screen, /قواعد العمولات/);
  assert.match(screen, /اعتماد وصرف العمولات/);
  assert.doesNotMatch(screen, /tab === "tracking"|tab === "rules"|tab === "payout"/);
});

test("commission rules support beneficiaries, calculation methods, scope, priority, tiers and accrual timing", () => {
  for (const value of ["seller", "employee", "representative", "broker", "sale_percent", "profit_percent", "fixed_item", "fixed_invoice", "category", "item", "priority", "tiers", "accrualAt"]) {
    assert.ok(screen.includes(value) || data.includes(value), "missing commission rule field: " + value);
  }
});

test("sales invoices create immutable commission snapshots using discounted tax-exclusive bases", () => {
  assert.match(data, /cleanDoc\.name === "المبيعات" && cleanDoc\.sellerId/);
  assert.match(data, /ruleSnapshot: \{ \.\.\.rule \}/);
  assert.match(data, /invoiceGross - Number\(cleanDoc\.disc \|\| 0\) - taxIncludedAmount/);
  assert.match(data, /group\.amount = roundCommission\(calculateTierAmount\(group\.tierBase/);
  assert.match(data, /accrualAt === "sale" \? commissionAmount/);
});

test("returns reverse unpaid commission and carry paid commission deductions forward", () => {
  assert.match(data, /cleanDoc\.name === "مرتجع مبيعات" && cleanDoc\.refId/);
  assert.match(data, /isAlreadyPaid = \["مدفوعة", "مضافة للراتب"\]/);
  assert.match(data, /kind: "return"/);
  assert.match(data, /مخصومة من مستحق لاحق/);
});

test("commission approval and settlement reject duplicate or ineligible payouts", () => {
  assert.match(data, /case "commission\.approve"/);
  assert.match(data, /case "commission\.payout"/);
  assert.match(data, /entry\.status !== "معتمدة".*entry\.payoutExpenseId.*entry\.payrollId/);
  assert.match(data, /type: "expense\.create"/);
  assert.match(data, /case "commission\.payroll"/);
});


test("seller commissions always resolve to the invoice seller, never the customer party", () => {
  assert.match(data, /مستفيد عمولة البائع يجب أن يكون بائعًا مسجلًا ونشطًا، وليس عميلًا/);
  assert.match(data, /const invoiceSeller = state\.sellers\.find\(person => person\.id === String\(entry\.sellerId \|\| ""\) && !person\.off\)/);
  assert.match(data, /لا يمكن صرف العمولة باسم العميل/);
  assert.match(screen, /resolvedBeneficiary\(entry\)\.name/);
});


test("sales commission accrues per invoice and uses the logged-in user's linked seller by default", () => {
  assert.match(data, /const commissionEntryId = "commission:" \+ cleanDoc\.id \+ ":" \+ ruleId/);
  assert.match(data, /entries\.some\(entry => String\(entry\.id\) === commissionEntryId\)/);
  assert.match(data, /cleanDoc\.name === "المبيعات" && cleanDoc\.sellerId/);
  assert.match(invoice, /const defaultSellerId = sellers\.find/);
  assert.match(invoice, /name === "المبيعات" && requireSellerOnSales && !sellerId/);
  assert.match(workspace, /const currentSellerId = activeSellers\.find/);
  assert.match(workspace, /requireSellerOnSales && !cart\.sellerId/);
});
