import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getPackageAvailableCredit, getPackageEntitlementCount, getPackagePrepaidBalance, getPackageValidityDays, hasSufficientPackageCredit, isPackageAvailable } from "../lib/package-sales.ts";

const screen = readFileSync(new URL("../components/business-systems-screen.tsx", import.meta.url), "utf8");

test("package entitlement supports visits, lessons, sessions and other domain units", () => {
  assert.equal(getPackageEntitlementCount({ sessions: 8 }), 8);
  assert.equal(getPackageEntitlementCount({ visits: 12 }), 12);
  assert.equal(getPackageEntitlementCount({ lessons: 6 }), 6);
  assert.equal(getPackageEntitlementCount({ classes: 4 }), 4);
  assert.equal(getPackageEntitlementCount({ sessions: 0, visits: 5 }), 5);
  assert.equal(getPackageEntitlementCount({ sessions: 0 }), 0);
});

test("package validity supports all existing domain field names", () => {
  assert.equal(getPackageValidityDays({ validityDays: 30 }), 30);
  assert.equal(getPackageValidityDays({ validDays: 14 }), 14);
  assert.equal(getPackageValidityDays({ durationDays: 60 }), 60);
  assert.equal(getPackageValidityDays({ validityDays: 0 }), 0);
});

test("stopped packages cannot be sold", () => {
  assert.equal(isPackageAvailable({ status: "متاحة" }), true);
  assert.equal(isPackageAvailable({}), true);
  assert.equal(isPackageAvailable({ status: "موقوفة" }), false);
  assert.equal(isPackageAvailable({ status: "غير نشطة" }), false);
});

test("package sale button opens the package chooser or package creation form", () => {
  assert.match(screen, /isPackageManagementModule \? <button[\s\S]*?بيع باقة/);
  assert.match(screen, /if \(!packageRowsForSale\.length\) \{ openNew\(\);/);
  assert.match(screen, /setPackageChooserOpen\(true\)/);
  assert.match(screen, /packageChooserOpen && <ErpModal title="اختيار باقة للبيع"/);
  assert.match(screen, /اختيار وبيع/);
});

test("package sales create linked subscriptions and invoices, with collection through real receipt allocation", () => {
  assert.match(screen, /totalSessions: sessions, remainingSessions: sessions/);
  assert.match(screen, /await createSubscriptionInvoice\(subscription, false, bookingExtraLines\)/);
  assert.match(screen, /allocations: \[\{ invoiceId: invoice\.id, amount \}\]/);
  assert.match(screen, /type: "قبض من عميل"/);
  assert.match(screen, /remainingSessions: remaining/);
});

test("package module is detected by its domain label rather than being clinic-only", () => {
  assert.match(screen, /bookingModuleLabels: Record<string, Record<string, string>>/);
  assert.match(screen, /const isPackageManagementModule = isBookingSystem && activeModuleDef\?\.key === "module-07" && \/باقة\|باقات\//);
  assert.match(screen, /teachers: \{ "module-03": "الطلاب"/);
  assert.match(screen, /playgrounds: \{ "module-03": "الفرق والعملاء"/);
  assert.match(screen, /salon: \{ "module-03": "العملاء"/);
});


test("booking package invoice is a paid service amount and does not require a product record", () => {
  assert.match(screen, /const itemId = packageMode \? "" : await bookingServiceItem/);
  assert.match(screen, /cart: \[\.\.\.\(packageMode \? \[\] : \[\{ itemId/);
  assert.match(screen, /subscriptionOnly: true, serviceAmount: configuredPrice/);
  assert.match(screen, /booking-report-printing/);
  assert.match(screen, /booking-weekday-option selected/);
});

test("booking payment account field explains which receiving account to select", () => {
  assert.match(screen, /خزينة للنقدي، حساب بنكي للبطاقة أو التحويل، أو محفظة للمحفظة الإلكترونية/);
});


test("package purchasing capacity uses prepaid balance and any configured credit line", () => {
  assert.equal(getPackagePrepaidBalance(0), 0);
  assert.equal(getPackagePrepaidBalance(-100), 100);
  assert.equal(getPackagePrepaidBalance(100), 0);
  assert.equal(getPackageAvailableCredit(0, undefined), 0);
  assert.equal(getPackageAvailableCredit(-100, undefined), 100);
  assert.equal(getPackageAvailableCredit(10, 100), 90);
  assert.equal(getPackageAvailableCredit(-100, 500), 600);
  assert.equal(hasSufficientPackageCredit(0, undefined, 500), false);
  assert.equal(hasSufficientPackageCredit(-100, undefined, 100), true);
  assert.equal(hasSufficientPackageCredit(-100, undefined, 500), false);
  assert.equal(hasSufficientPackageCredit(0, 500, 500), true);
  assert.equal(hasSufficientPackageCredit(100, 500, 400), true);
});
 
test("package sale shows balances for every booking domain and blocks the whole batch before saving", () => {
  assert.ok(screen.includes('const bookingCustomerDirectoryModule = isBookingSystem && activeModuleDef?.key === "module-03";'));
  assert.ok(screen.includes('f("balance", "الرصيد", "number")'));
  assert.ok(screen.includes('f("availableCredit", "المتاح للشراء", "text")'));
  assert.ok(screen.includes('{isBookingSystem ? <div className="erp-field">'));
  assert.ok(screen.includes('+ إضافة خانة اختيار'));
  assert.ok(screen.includes('const bookingPackageCustomerParties = clinicPatientParties;'));
  assert.equal(screen.includes('زر + يضيف خانة اختيار فقط ولا ينشئ حسابًا جديدًا'), false);
  assert.ok(screen.includes("const insufficientCustomers = isBookingSystem"));
  assert.ok(screen.includes("hasSufficientPackageCredit"));
  assert.ok(screen.includes("غير مسموح بإضافة الباقة للحسابات التالية لعدم كفاية حد الائتمان المتاح"));
});

test("package sales start immediately on save when no start date is selected", () => {
  assert.ok(screen.includes("const effectiveStartDate = subscriptionStartDate || today();"));
  assert.ok(screen.includes('if (!startDate) return "مسودة";'));
  assert.ok(screen.includes('if (expiryDate && expiryDate < today()) return "منتهي";'));
  assert.ok(screen.includes('if (startDate > today()) return "قائمة انتظار";'));
  assert.ok(screen.includes('status: getSubscriptionStatus(effectiveStartDate, endDate || "")'));
  assert.ok(screen.includes('activatedAt: subscriptionStartDate ? effectiveStartDate + "T00:00:00" : savedAt'));
  assert.ok(screen.includes('setSubscriptionStartDate(""); setSubscriptionEndDate("");'));
  assert.ok(screen.includes("paidAmount: 0, date: today(),"));
});

test("a subscription cannot be used before its exact activation timestamp", () => {
  assert.ok(screen.includes('new Date(String(form.date) + "T" + String(form.time) + ":00").getTime() >= new Date(String(row.activatedAt)).getTime()'));
  assert.ok(screen.includes("لا يمكن استخدام الاشتراك قبل وقت تفعيله."));
  assert.ok(screen.includes("لا يمكن خصم جلسة من اشتراك قبل وقت تفعيله."));
});

test("retrying a multi-customer package sale skips credit checks for already invoiced customers in that same batch", () => {
  assert.ok(screen.includes("const saleBatchId = subscriptionSaleBatchId || makeId();"));
  assert.ok(screen.includes('const existingBatchSubscriptions = (allData[dataSystemKey]?.["module-11"] || []).filter'));
  assert.ok(screen.includes("alreadyInvoicedCustomerIds.has(party.id)"));
});
