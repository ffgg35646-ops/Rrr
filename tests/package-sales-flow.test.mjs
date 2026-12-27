import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getPackageEntitlementCount, getPackageValidityDays, isPackageAvailable } from "../lib/package-sales.ts";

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
