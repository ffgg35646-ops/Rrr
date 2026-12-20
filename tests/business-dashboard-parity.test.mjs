import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboard = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");

test("every specialized business dashboard exposes sales, returns, purchases and receivables KPIs", () => {
  for (const label of [
    "فواتير المبيعات",
    "مرتجعات المبيعات",
    "فواتير المشتريات",
    "مرتجعات المشتريات",
    "مستحقات العملاء الآجلة",
    "مستحقات الموردين الآجلة",
    "طلبات الشحن المفتوحة",
    "طلبات الموافقة المعلقة"
  ]) assert.ok(dashboard.includes(label), "missing dashboard KPI: " + label);
});

test("specialized dashboard financial figures use the active domain source key", () => {
  assert.match(dashboard, /const activityScopeKey = getBusinessDomainSourceKey/);
  assert.match(dashboard, /financeEntries = useMemo\(\(\) => selected \? snapshot\.expenses\.filter\(\(entry\) => matchesActivityScope/);
  assert.match(dashboard, /domainSales = selected \? snapshot\.docs\.filter\(\(doc\) => doc\.name === "المبيعات" && matchesActivityScope\(doc\.sourceSystem\) && doc\.status !== "cancelled"/);
});

test("dashboard outstanding balances use paid amounts and treat deferred invoices as unpaid", () => {
  assert.match(dashboard, /const documentPaidAmount = \(doc: \(typeof snapshot\.docs\)\[number\]\)/);
  assert.match(dashboard, /doc\.paymentParts\.reduce\(\(sum, part\) => sum \+ Number\(part\.amount \|\| 0\), 0\)/);
  assert.match(dashboard, /return Number\(doc\.pay\) === -1 \? 0 : Number\(doc\.total \|\| 0\)/);
});

test("specialized dashboard includes period, collection, tax, product ranking and recent invoice analytics", () => {
  for (const label of [
    "مبيعات الشهر الحالي",
    "متوسط فاتورة البيع",
    "المبالغ المحصلة من المبيعات",
    "ضريبة المبيعات المسجلة",
    "الأصناف الأكثر مبيعاً",
    "آخر حركة فواتير"
  ]) assert.ok(dashboard.includes(label), "missing dashboard analytics: " + label);
  assert.match(dashboard, /domainMonthSales = domainSales\.filter/);
  assert.match(dashboard, /domainReturns\.forEach\(\(doc\) => doc\.cart\.forEach/);
  assert.match(dashboard, /recentDomainDocuments = \[\.\.\.domainSales, \.\.\.domainReturns, \.\.\.domainPurchases, \.\.\.domainPurchaseReturns\]/);
});
