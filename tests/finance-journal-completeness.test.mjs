import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const at = "2026-12-19T10:00:00.000Z";
const op = (id, type, payload) => ({ id, type, payload, createdAt: at });
const balanced = (entry) => {
  assert.ok(entry, "journal entry should be created");
  const debit = entry.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const credit = entry.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  assert.equal(debit, credit);
  assert.equal(debit, entry.total);
  assert.equal(entry.status, "تمت");
};

test("cash adjustments and opening balance edits create explicit balanced suspense journals", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("cash-adjust-in", "account.adjust", {
    account: 0, amount: 250, direction: 1, note: "إيداع غير مصنف"
  }));
  let journal = state.journalEntries.find((entry) => entry.id === "cash-adjustment:cash-adjust-in");
  balanced(journal);
  assert.equal(journal.branchId, "branch-main");
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.debit === 250));
  assert.ok(journal.lines.some((line) => line.account === "1299" && line.credit === 250));

  state = applyShopOperation(state, op("opening-balances-set", "balances.set", {
    balances: [400, 100, 0]
  }));
  journal = state.journalEntries.find((entry) => entry.id === "opening-balances:opening-balances-set");
  balanced(journal);
  assert.equal(state.balances[0], 400);
  assert.equal(state.balances[1], 100);
  assert.equal(journal.lines.filter((line) => line.account === "1299").length, 2);
});

test("cash transfers create one balanced inter-account journal and branch-tagged ledger movements", () => {
  const state = createDefaultSnapshot();
  state.balances = [500, 100, 0];
  const saved = applyShopOperation(state, op("bank-transfer", "money.transfer", {
    from: 0, to: 1, amount: 125, branchId: "branch-main", note: "إيداع بالبنك"
  }));
  const journal = saved.journalEntries.find((entry) => entry.id === "cash-transfer:bank-transfer");
  balanced(journal);
  assert.equal(journal.branchId, "branch-main");
  assert.ok(journal.lines.some((line) => line.account === "1102" && line.debit === 125));
  assert.ok(journal.lines.some((line) => line.account === "1101" && line.credit === 125));
  assert.equal(saved.balances[0], 375);
  assert.equal(saved.balances[1], 225);
  assert.ok(saved.ledger.filter((line) => line.id.startsWith("bank-transfer")).every((line) => line.branchId === "branch-main"));
});

test("cleared customer and supplier checks post to their control accounts", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 100;
  state = applyShopOperation(state, op("checks-bank-save", "finance.treasury.save", {
    treasury: { id: "checks-bank", name: "بنك الاختبار", code: "1102", type: "bank", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  state = applyShopOperation(state, op("customer-check-create", "check.create", {
    check: { id: "customer-check", no: "CHK-IN-01", partyId: "party-cash", branchId: "branch-main", amount: 40, due: "2026-12-20", status: "منتظر", direction: "in", treasuryId: "checks-bank" }
  }));
  state = applyShopOperation(state, op("customer-check-clear", "check.status", {
    checkId: "customer-check", status: "تم التحصيل", account: 1
  }));
  let journal = state.journalEntries.find((entry) => entry.id === "check-journal:customer-check");
  balanced(journal);
  assert.ok(journal.lines.some((line) => line.account === "1102" && line.debit === 40));
  assert.ok(journal.lines.some((line) => line.account === "1202" && line.credit === 40));

  state = applyShopOperation(state, op("supplier-check-create", "check.create", {
    check: { id: "supplier-check", no: "CHK-OUT-01", partyId: "party-supplier-cash", branchId: "branch-main", amount: 25, due: "2026-12-20", status: "منتظر", direction: "out", treasuryId: "checks-bank" }
  }));
  state = applyShopOperation(state, op("supplier-check-clear", "check.status", {
    checkId: "supplier-check", status: "تم الصرف", account: 1
  }));
  journal = state.journalEntries.find((entry) => entry.id === "check-journal:supplier-check");
  balanced(journal);
  assert.ok(journal.lines.some((line) => line.account === "2101" && line.debit === 25));
  assert.ok(journal.lines.some((line) => line.account === "1102" && line.credit === 25));
});

test("legacy quick sales, purchases and expenses also create linked journals", () => {
  let state = createDefaultSnapshot();
  state.balances[0] = 500;
  state = applyShopOperation(state, { id: "legacy-sale", type: "sale", amount: 100, account: 0, note: "بيع قديم", createdAt: at });
  let journal = state.journalEntries.find((entry) => entry.id === "legacy-entry:legacy-sale");
  balanced(journal);
  assert.ok(journal.lines.some((line) => line.account === "4101" && line.credit === 100));

  state = applyShopOperation(state, { id: "legacy-purchase", type: "purchase", amount: 50, account: 0, note: "شراء قديم", createdAt: at });
  journal = state.journalEntries.find((entry) => entry.id === "legacy-entry:legacy-purchase");
  balanced(journal);
  assert.ok(journal.lines.some((line) => line.account === "1201" && line.debit === 50));

  state = applyShopOperation(state, { id: "legacy-expense", type: "expense", amount: 20, account: 0, note: "مصروف قديم", createdAt: at });
  journal = state.journalEntries.find((entry) => entry.id === "legacy-entry:legacy-expense");
  balanced(journal);
  assert.ok(journal.lines.some((line) => line.account === "5101" && line.debit === 20));
});


test("closed accounting periods explain the blocking period and reopening only the latest period restores posting", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("close-december", "finance.period.close", {
    name: "إقفال ديسمبر", date: "2026-12-20"
  }));
  assert.throws(
    () => applyShopOperation(state, op("cash-adjust-closed", "account.adjust", {
      account: 0, amount: 50, direction: 1, note: "بعد الإقفال"
    })),
    /إقفال ديسمبر.*2026-12-20/
  );

  state = applyShopOperation(state, op("reopen-december", "finance.period.reopen", {
    periodId: "close-december", reopenedBy: "owner"
  }));
  assert.equal(state.accountingPeriods[0].status, "reopened");
  assert.equal(state.accountingPeriods[0].reopenedBy, "owner");

  state = applyShopOperation(state, op("cash-adjust-after-reopen", "account.adjust", {
    account: 0, amount: 50, direction: 1, note: "بعد إعادة الفتح"
  }));
  assert.equal(state.balances[0], 50);
  assert.equal(state.journalEntries.some((entry) => entry.id === "cash-adjustment:cash-adjust-after-reopen"), true);

  // Reopening must restore posting consistently for manual journals too.
  state = applyShopOperation(state, op("manual-journal-after-reopen", "finance.entry.save", {
    entry: {
      id: "manual-journal-after-reopen", no: "JE-REOPEN-01", date: "2026-12-15",
      description: "قيد بعد إعادة الفتح", source: "يدوي", status: "تمت",
      lines: [
        { account: "5101", debit: 25, credit: 0 },
        { account: "2101", debit: 0, credit: 25 }
      ]
    }
  }));
  assert.equal(state.journalEntries.some((entry) => entry.id === "manual-journal-after-reopen"), true);
});

test("accounting period closing rejects impossible calendar dates", () => {
  const state = createDefaultSnapshot();
  assert.throws(
    () => applyShopOperation(state, op("close-invalid-date", "finance.period.close", {
      name: "تاريخ غير صحيح", date: "2026-02-30"
    })),
    /التاريخ صحيح/
  );
});

test("only the latest active accounting period can be reopened", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("close-november", "finance.period.close", {
    name: "إقفال نوفمبر", date: "2026-11-30"
  }));
  state = applyShopOperation(state, op("close-december-latest", "finance.period.close", {
    name: "إقفال ديسمبر", date: "2026-12-20"
  }));
  assert.throws(
    () => applyShopOperation(state, op("reopen-november-first", "finance.period.reopen", {
      periodId: "close-november", reopenedBy: "owner"
    })),
    /أحدث فترة مغلقة فقط/
  );
  state = applyShopOperation(state, op("reopen-december-latest", "finance.period.reopen", {
    periodId: "close-december-latest", reopenedBy: "owner"
  }));
  assert.equal(state.accountingPeriods.find((period) => period.id === "close-december-latest")?.status, "reopened");
  assert.equal(state.accountingPeriods.find((period) => period.id === "close-november")?.status, "closed");
});


test("transaction history keeps more than sixty operations", () => {
  let state = createDefaultSnapshot();
  for (let index = 0; index < 75; index += 1) {
    state = applyShopOperation(state, {
      id: "retained-sale-" + index, type: "sale", amount: 1, account: 0,
      note: "بيع " + index, createdAt: at
    });
  }
  assert.equal(state.transactions.length, 75);
  assert.ok(state.transactions.some((entry) => entry.id === "retained-sale-0"));
});

test("POS till and employee custody treasury categories persist and require dedicated accounts", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push(
    { code: "1104", name: "صندوق نقطة البيع", parent: "11", active: true },
    { code: "1105", name: "عهدة الموظف", parent: "11", active: true }
  );
  state = applyShopOperation(state, op("save-pos-till", "finance.treasury.save", {
    treasury: { id: "till-main", name: "صندوق الكاشير", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  state = applyShopOperation(state, op("save-employee-custody", "finance.treasury.save", {
    treasury: { id: "custody-ali", name: "عهدة الموظف علي", code: "1105", type: "cash", category: "employee", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  assert.equal(state.treasuries.find((entry) => entry.id === "till-main")?.category, "pos");
  assert.equal(state.treasuries.find((entry) => entry.id === "custody-ali")?.category, "employee");
  assert.throws(() => applyShopOperation(state, op("duplicate-pos-code", "finance.treasury.save", {
    treasury: { id: "till-duplicate", name: "صندوق مكرر", code: "1104", type: "cash", category: "pos", branchId: "branch-main", receive: true, issue: true, active: true }
  })), /حسابًا محاسبيًا تفصيليًا مستقلًا/);
});

test("cash treasury accounts cannot share a chart-of-accounts code", () => {
  let state = createDefaultSnapshot();
  state.financeAccounts.push(
    { code: "1106", name: "خزينة نقدية ثانية", parent: "11", active: true }
  );
  assert.ok(state.treasuries.some((entry) => entry.id === "treasury-main" && entry.code === "1101"));
  assert.throws(() => applyShopOperation(state, op("save-cash-treasury-duplicate", "finance.treasury.save", {
    treasury: { id: "cash-two", name: "خزينة ثانية", code: "1101", type: "cash", category: "cash", branchId: "branch-main", receive: true, issue: true, active: true }
  })), /لا يمكن مشاركة كود الحساب بين أكثر من خزينة/);
  state = applyShopOperation(state, op("save-cash-treasury-two", "finance.treasury.save", {
    treasury: { id: "cash-two", name: "خزينة ثانية", code: "1106", type: "cash", category: "cash", branchId: "branch-main", receive: true, issue: true, active: true }
  }));
  assert.equal(state.treasuries.filter((entry) => entry.type === "cash").length, 2);
});


test("cost centers validate allocation totals, protect active descendants, and retain used centers", () => {
  let state = createDefaultSnapshot();
  state.systemSettings.preferences = { accounting: { enableCostCenters: true } };
  state = applyShopOperation(state, op("center-root", "finance.center.save", {
    center: { id: "center-root", code: "CC-001", name: "الإدارة", active: true }
  }));
  state = applyShopOperation(state, op("center-child", "finance.center.save", {
    center: { id: "center-child", code: "CC-002", name: "المبيعات", parentId: "center-root", active: true }
  }));
  state = applyShopOperation(state, op("center-grandchild", "finance.center.save", {
    center: { id: "center-grandchild", code: "CC-003", name: "فرع المبيعات", parentId: "center-child", active: true }
  }));

  assert.throws(
    () => applyShopOperation(state, op("disable-root-too-soon", "finance.center.save", {
      center: { ...state.costCenters.find((center) => center.id === "center-root"), active: false }
    })),
    /جميع مراكز التكلفة الفرعية/
  );

  assert.throws(
    () => applyShopOperation(state, op("rounding-cost-allocation", "finance.entry.save", {
      entry: {
        id: "rounding-cost-allocation", no: "JE-CC-ROUNDING", date: "2026-12-19",
        description: "نسبة ناقصة بسبب التقريب", status: "تمت",
        lines: [
          { account: "5101", debit: 100, credit: 0, costCenterAllocations: [
            { costCenterId: "center-root", percentage: 99.99 }
          ] },
          { account: "2101", debit: 0, credit: 100 }
        ]
      }
    })),
    /إجمالي نسب تحميل/
  );

  assert.throws(
    () => applyShopOperation(state, op("invalid-cost-allocation", "finance.entry.save", {
      entry: {
        id: "invalid-cost-allocation", no: "JE-CC-INVALID", date: "2026-12-19",
        description: "توزيع غير مكتمل", status: "تمت",
        lines: [
          { account: "5101", debit: 100, credit: 0, costCenterAllocations: [
            { costCenterId: "center-root", percentage: 60 },
            { costCenterId: "center-child", percentage: 30 }
          ] },
          { account: "2101", debit: 0, credit: 100 }
        ]
      }
    })),
    /إجمالي نسب تحميل/
  );

  state = applyShopOperation(state, op("valid-cost-allocation", "finance.entry.save", {
    entry: {
      id: "valid-cost-allocation", no: "JE-CC-VALID", date: "2026-12-19",
      description: "توزيع صحيح", status: "تمت",
      lines: [
        { account: "5101", debit: 100, credit: 0, costCenterAllocations: [
          { costCenterId: "center-root", percentage: 70 },
          { costCenterId: "center-child", percentage: 30 }
        ] },
        { account: "2101", debit: 0, credit: 100 }
      ]
    }
  }));
  assert.equal(state.journalEntries.find((entry) => entry.id === "valid-cost-allocation")?.lines[0].costCenterAllocations?.length, 2);

  state = applyShopOperation(state, op("delete-unused-grandchild", "finance.center.delete", {
    centerId: "center-grandchild"
  }));
  assert.throws(
    () => applyShopOperation(state, op("delete-used-cost-center", "finance.center.delete", {
      centerId: "center-child"
    })),
    /لا يمكن حذف مركز تكلفة مستخدم/
  );
  assert.throws(
    () => applyShopOperation(state, op("delete-parent-with-child", "finance.center.delete", {
      centerId: "center-root"
    })),
    /له مراكز فرعية/
  );
});
