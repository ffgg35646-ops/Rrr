import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const start = component.indexOf('<Panel title="طلبات اعتماد المصروفات"');
const end = component.indexOf('<Panel title="طلبات اعتماد القيود المحاسبية"', start);
const panel = start >= 0 && end > start ? component.slice(start, end) : "";

test("expense approval queue exposes the full information needed for a decision", () => {
  assert.ok(panel, "expense approval panel exists");
  assert.match(panel, /requestedExpense\.paymentMethod/, "payment method is visible");
  assert.match(panel, /requestedExpense\.costCenterAllocations/, "cost-center allocations are visible");
  assert.match(panel, /center\?\.name/, "cost-center names are resolved for the approver");
  assert.match(panel, /requestedExpense\.attachments/, "attachments are listed");
  assert.match(panel, /href=\{attachment\.dataUrl\}/, "attachments can be opened");
  assert.match(panel, /download=\{attachment\.name\}/, "attachments can be downloaded");
  assert.match(panel, /taxAmount/, "tax amount is shown separately from the total");
});


test("financial approvals provide creation shortcuts and status history", () => {
  const financeStart = component.indexOf("function FinanceAccountingScreen()");
  const approvalStart = component.indexOf('{tab === "requisitions" && <>', financeStart);
  const journalStart = component.indexOf('<Panel title="طلبات اعتماد القيود المحاسبية"', approvalStart);
  const block = approvalStart >= 0 ? component.slice(approvalStart, component.indexOf('{tab === "centers" && <>', approvalStart)) : "";
  assert.ok(block, "financial approvals tab exists");
  assert.match(block, /\+ طلب اعتماد مصروف/, "expense requests can be started from their source screen");
  assert.match(block, /\+ قيد جديد للاعتماد/, "journal approval shortcut opens a pending journal");
  assert.match(block, /approvalStatusFilter/, "the queue can filter by decision status");
  assert.match(block, /entry\.requestedBy/, "expense and journal requester identities are visible");
  assert.match(block, /entry\.decidedBy/, "the reviewer identity is visible");
  assert.ok(journalStart > approvalStart, "journal approvals remain in the financial approvals centre");
});
