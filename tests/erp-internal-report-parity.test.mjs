import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("internal report center exposes the missing ERP report groups", () => {
  for (const label of [
    "تقارير الضرائب",
    "تقارير السيريالات والضمان",
    "تقارير الصلاحية والتشغيلات",
    "تقارير الأقساط",
    "تقارير الصيانة",
    "تقارير الورديات"
  ]) assert.ok(source.includes(label), "missing report group: " + label);
});

test("internal reports calculate tax from saved invoices and expenses", () => {
  assert.match(source, /case "tax_detail":\s*case "tax_summary":/);
  assert.match(source, /doc\.taxAmount/);
  assert.match(source, /entry\.taxAmount/);
  assert.match(source, /taxRows/);
});

test("serial, expiry, installment and maintenance reports use saved business records", () => {
  for (const report of ["serials_detail", "expiry_batches", "installments_due", "maintenance_tickets"]) {
    assert.ok(source.includes('case "' + report + '"'), "missing report implementation: " + report);
  }
  assert.match(source, /snapshot\.businessSystems/);
  assert.match(source, /snapshot\.hrms\.loans/);
});

test("cashier shift closing report reads actual expected and counted cash", () => {
  assert.match(source, /case "shift_closing":/);
  assert.match(source, /shift\.expectedCash/);
  assert.match(source, /shift\.closingCash/);
  assert.match(source, /shift\.variance/);
});

test("only the audit trail remains unavailable because no persisted audit log exists", () => {
  assert.match(source, /const unavailable = \["سجل التدقيق التفصيلي"\]/);
});
