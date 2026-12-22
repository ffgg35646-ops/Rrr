import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import {
  canAccessBranchOperation,
  canApplyOperation,
  canViewOperation,
  restrictSnapshotForAccess
} from "../lib/access-control.ts";

const operation = (type, payload = {}, id = "test-" + type) => ({
  id, type, payload, createdAt: "2026-12-22T10:00:00.000Z"
});

test("approved expense requests preserve the full financial payload and post only after approval", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.balances = [1000, 0, 0];
  const attachment = {
    name: "receipt.pdf",
    type: "application/pdf",
    size: 12,
    dataUrl: "data:application/pdf;base64,JVBERi0="
  };
  const submitted = applyShopOperation(snapshot, operation("approval.submit", {
    approval: {
      id: "approval-full-expense",
      kind: "مصروف",
      category: "مصروفات تشغيلية",
      amount: 100,
      account: 0,
      note: "صيانة",
      requestedBy: "branch-staff",
      requestedAt: "2026-12-22T09:00:00.000Z",
      branchId: "branch-main",
      expense: {
        kind: "مصروف",
        category: "مصروفات تشغيلية",
        amount: 100,
        account: 0,
        note: "صيانة",
        date: "2026-12-20",
        branchId: "branch-main",
        payer: "محمد",
        paymentMethod: "نقدي",
        createdBy: "branch-staff",
        accountCode: "5101",
        generalAccountSelection: true,
        treasuryId: "treasury-main",
        treasuryName: "الخزنة الرئيسية",
        taxRate: 14,
        costCenterAllocations: [],
        attachments: [attachment]
      }
    }
  }, "submit-full-expense"));

  assert.equal(submitted.expenses.length, 0);
  assert.equal(submitted.balances[0], 1000);
  assert.equal(submitted.approvals[0].status, "معلق");
  assert.equal(submitted.approvals[0].branchId, "branch-main");
  assert.equal(submitted.approvals[0].expense.accountCode, "5101");
  assert.equal(submitted.approvals[0].expense.treasuryId, "treasury-main");
  assert.equal(submitted.approvals[0].expense.date, "2026-12-20");
  assert.equal(submitted.approvals[0].expense.attachments[0].name, "receipt.pdf");
  const rejected = applyShopOperation(submitted, operation("approval.decide", {
    approvalId: "approval-full-expense",
    status: "مرفوض",
    decidedBy: "finance-manager",
    note: "المرفق غير مكتمل"
  }, "reject-full-expense"));
  assert.equal(rejected.expenses.length, 0);
  assert.equal(rejected.balances[0], 1000);
  assert.equal(rejected.approvals[0].status, "مرفوض");

  const approved = applyShopOperation(submitted, operation("approval.decide", {
    approvalId: "approval-full-expense",
    status: "معتمد",
    decidedBy: "finance-manager"
  }, "approve-full-expense"));
  const savedExpense = approved.expenses.find((entry) => entry.id === "approve-full-expense-approved-expense");
  assert.ok(savedExpense);
  assert.equal(savedExpense.branchId, "branch-main");
  assert.equal(savedExpense.date, "2026-12-20");
  assert.equal(savedExpense.payer, "محمد");
  assert.equal(savedExpense.createdBy, "branch-staff");
  assert.equal(savedExpense.accountCode, "5101");
  assert.equal(savedExpense.treasuryId, "treasury-main");
  assert.equal(savedExpense.treasuryName, "الخزنة الرئيسية");
  assert.equal(savedExpense.taxRate, 14);
  assert.equal(savedExpense.taxAmount, 14);
  assert.equal(savedExpense.total, 114);
  assert.equal(savedExpense.attachments[0].name, "receipt.pdf");
  assert.equal(approved.balances[0], 886);
  assert.equal(approved.approvals[0].status, "معتمد");
  assert.equal(approved.approvals[0].expenseId, savedExpense.id);
  const expenseJournal = approved.journalEntries.find((entry) => entry.id === "expense-journal:" + savedExpense.id);
  assert.ok(expenseJournal);
  assert.deepEqual(expenseJournal.lines.map((line) => line.account), ["5101", "1180", "1101"]);
});

test("branch-scoped approvers see and decide only expense approvals from their assigned branch", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.branches.push({ id: "branch-other", key: "other", n: "فرع آخر" });
  snapshot.systemSettings.roles = [{
    id: "branch-finance",
    name: "مسؤول موافقات فرع",
    permissions: {
      "الموافقات": { view: true, add: true, edit: false, delete: false }
    }
  }];
  snapshot.approvals = [
    { id: "approval-own", kind: "مصروف", category: "تشغيل", amount: 50, account: 0, note: "", requestedBy: "staff", requestedAt: "2026-12-22T08:00:00.000Z", status: "معلق", branchId: "branch-main" },
    { id: "approval-other", kind: "مصروف", category: "تشغيل", amount: 75, account: 0, note: "", requestedBy: "staff-2", requestedAt: "2026-12-22T08:00:00.000Z", status: "معلق", branchId: "branch-other" },
    { id: "approval-legacy", kind: "مصروف", category: "قديم", amount: 20, account: 0, note: "", requestedBy: "staff-legacy", requestedAt: "2026-12-22T08:00:00.000Z", status: "معلق" }
  ];
  const access = { privileged: false, roleName: "مسؤول موافقات فرع", branchId: "branch-main" };
  const scoped = restrictSnapshotForAccess(snapshot, access);
  assert.deepEqual(scoped.approvals.map((request) => request.id), ["approval-own"]);

  const submitOwn = operation("approval.submit", {
    approval: { id: "new-own", kind: "مصروف", branchId: "branch-main", category: "تشغيل", amount: 10, account: 0 }
  }, "submit-own");
  const submitOther = operation("approval.submit", {
    approval: { id: "new-other", kind: "مصروف", branchId: "branch-other", category: "تشغيل", amount: 10, account: 0 }
  }, "submit-other");
  const decideOwn = operation("approval.decide", { approvalId: "approval-own", status: "معتمد" }, "decide-own");
  const decideOther = operation("approval.decide", { approvalId: "approval-other", status: "معتمد" }, "decide-other");

  assert.equal(canApplyOperation(snapshot, access, submitOwn), true);
  assert.equal(canAccessBranchOperation(snapshot, access, submitOwn), true);
  assert.equal(canAccessBranchOperation(snapshot, access, submitOther), false);
  assert.equal(canViewOperation(snapshot, access, decideOwn), true);
  assert.equal(canAccessBranchOperation(snapshot, access, decideOwn), true);
  assert.equal(canViewOperation(snapshot, access, decideOther), false);
  assert.equal(canAccessBranchOperation(snapshot, access, decideOther), false);
  assert.equal(canApplyOperation(snapshot, access, decideOwn), false, "decision requires the edit permission");

  snapshot.systemSettings.roles[0].permissions["الموافقات"].edit = true;
  assert.equal(canApplyOperation(snapshot, access, decideOwn), true);
  assert.equal(canApplyOperation(snapshot, access, decideOther), true, "branch scope is enforced separately by canAccessBranchOperation");

  snapshot.systemSettings.roles[0].pages = { "الموافقات": false };
  assert.equal(canApplyOperation(snapshot, access, decideOwn), false, "an explicitly disabled approval page blocks the decision");
  snapshot.systemSettings.roles[0].pages["الموافقات"] = true;
  assert.equal(canApplyOperation(snapshot, access, decideOwn), true);
});

test("journal approval and expense approval use their own independent module permissions", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.systemSettings.roles = [{
    id: "finance-role",
    name: "مراجع مالي",
    permissions: {
      "الموافقات": { view: true, add: true, edit: false, delete: false },
      "المحاسبة": { view: true, add: true, edit: false, delete: false }
    }
  }];
  snapshot.journalEntries = [{
    id: "journal-pending",
    no: "J-1",
    date: "2026-12-22",
    description: "قيد يدوي",
    source: "يدوي",
    lines: [],
    total: 100,
    status: "معلق",
    createdAt: "2026-12-22T08:00:00.000Z"
  }];
  snapshot.approvals = [{
    id: "expense-pending",
    kind: "مصروف",
    category: "تشغيل",
    amount: 100,
    account: 0,
    note: "",
    requestedBy: "staff",
    requestedAt: "2026-12-22T08:00:00.000Z",
    status: "معلق",
    branchId: "branch-main"
  }];
  const access = { privileged: false, roleName: "مراجع مالي", branchId: "branch-main" };
  const decideExpense = operation("approval.decide", { approvalId: "expense-pending", status: "معتمد" }, "decide-expense");
  const decideJournal = operation("finance.entry.status", { entryId: "journal-pending", status: "تمت" }, "decide-journal");

  assert.equal(canApplyOperation(snapshot, access, decideExpense), false);
  assert.equal(canApplyOperation(snapshot, access, decideJournal), false);
  snapshot.systemSettings.roles[0].permissions["الموافقات"].edit = true;
  assert.equal(canApplyOperation(snapshot, access, decideExpense), true);
  assert.equal(canApplyOperation(snapshot, access, decideJournal), false);
  snapshot.systemSettings.roles[0].permissions["المحاسبة"].edit = true;
  assert.equal(canApplyOperation(snapshot, access, decideJournal), true);
});


test("financial requesters cannot decide their own requests and rejection requires a reason", () => {
  const snapshot = createDefaultSnapshot();
  snapshot.approvals = [{
    id: "self-expense", kind: "مصروف", category: "تشغيل", amount: 25, account: 0,
    note: "", requestedBy: "branch-staff", requestedAt: "2026-12-22T08:00:00.000Z", status: "معلق",
    branchId: "branch-main"
  }];
  assert.throws(() => applyShopOperation(snapshot, operation("approval.decide", {
    approvalId: "self-expense", status: "معتمد", decidedBy: "BRANCH-STAFF"
  }, "self-approve-expense")), /لا يمكن لصاحب طلب المصروف/);
  assert.throws(() => applyShopOperation(snapshot, operation("approval.decide", {
    approvalId: "self-expense", status: "مرفوض", decidedBy: "finance-manager"
  }, "reject-expense-without-reason")), /سبب الرفض/);

  snapshot.journalEntries = [{
    id: "self-journal", no: "JE-SELF", date: "2026-12-22", description: "قيد يدوي",
    source: "يدوي", lines: [], total: 25, status: "معلق", createdAt: "2026-12-22T08:00:00.000Z",
    requestedBy: "branch-staff"
  }];
  assert.throws(() => applyShopOperation(snapshot, operation("finance.entry.status", {
    entryId: "self-journal", status: "تمت", decidedBy: "branch-staff"
  }, "self-approve-journal")), /لا يمكن لمنشئ القيد/);
  assert.throws(() => applyShopOperation(snapshot, operation("finance.entry.status", {
    entryId: "self-journal", status: "مرفوض", decidedBy: "finance-manager"
  }, "reject-journal-without-reason")), /سبب الرفض/);
});
