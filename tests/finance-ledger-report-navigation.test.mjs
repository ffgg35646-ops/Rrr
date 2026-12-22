import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("general account movement report lives under accounting reports, not finance transactions", () => {
  assert.doesNotMatch(source, /\[\s*"ledger"\s*,\s*"تقرير حساب الأستاذ"\s*\]/);
  assert.doesNotMatch(source, /\{tab === "ledger" && <Panel title=/);
  assert.match(source, /\{ key: "accounting", label: "المحاسبة", reports: \[[\s\S]*?\{ key: "account_ledger", label: "كشف حركة حساب" \}/);
  assert.match(source, /account_ledger:"كشف حركة حساب"/);
  assert.match(source, /report==="account_ledger" && <Field label="الحساب">/);
  assert.doesNotMatch(source, /حساب الأستاذ|حركات الأستاذ/);
});
