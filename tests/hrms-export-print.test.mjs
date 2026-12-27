import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
const printer = readFileSync(new URL("../lib/desktop-print.ts", import.meta.url), "utf8");
test("HRMS reports, contract view, and payroll details use dedicated PDF targets", () => {
  assert.ok(screen.includes('saveHRMSDocumentPdf("reports"'));
  assert.ok(screen.includes('saveHRMSDocumentPdf("contract"'));
  assert.ok(screen.includes('saveHRMSDocumentPdf("payroll-run"'));
  assert.ok(screen.includes('className="hrms-report-print-area"'));
  assert.ok(screen.includes('selector:"#hrms-report-contracts"'));
  for (const id of ["hrms-report-leaves","hrms-report-leave-balances","hrms-report-loan-summary","hrms-report-loan-movements","hrms-report-payroll","hrms-report-employees"]) assert.ok(screen.includes(`selector:"#${id}"`));
  assert.ok(printer.includes("options.selector || selectors[target]"));
  assert.ok(screen.includes('className="erp-modal hrms-contract-print-document"'));
  assert.ok(screen.includes('className="erp-modal hrms-payroll-run-print-document"'));
  assert.ok(printer.includes("export async function saveHRMSDocumentPdf"));
  assert.ok(printer.includes('body * { visibility:hidden !important; }'));
  assert.ok(printer.includes('purpose:"a4"'));
});
test("contract and payroll views offer CSV downloads", () => {
  assert.ok(screen.includes("تصدير CSV"));
  assert.ok(screen.includes("hrms-print-exclude"));
  assert.ok(screen.includes("تصدير CSV"));
  assert.ok(screen.includes('selectedRun.rows.map(row=>[employeeName'));
  assert.ok(screen.includes('selectedContract.contractNo'));
});
test("CSV downloads wait before revoking object URLs", () => {
  assert.ok(screen.includes("URL.revokeObjectURL(url);},1500)"));
  assert.ok(screen.includes('const csv="\\uFEFF"'));
});
