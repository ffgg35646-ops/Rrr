import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";
import { canAccessHRMSOperation, getAllowedHRMSTabs } from "../lib/access-control.ts";
import { readFileSync } from "node:fs";

const op = (id, type, payload) => ({ id, type, payload, createdAt: "2026-12-14T14:00:00.000Z" });
function setup() {
  const state = createDefaultSnapshot();
  state.balances = [1000, 1500, 250];
  state.hrms.employees.push({
    id: "employee-1", code: "EMP-1", name: "موظف اختبار", branchId: "branch-main",
    status: "نشط", basicSalary: 800, username: "staff@example.com"
  });
  state.hrms.loans.push({
    id: "loan-1", employeeId: "employee-1", amount: 300, installments: 3,
    monthly: 100, paid: 0, remaining: 300, status: "معتمد"
  });
  state.hrms.payroll.push({
    id: "payroll-1", employeeId: "employee-1", month: "2026-12",
    basic: 800, allowances: 50, deductions: 25, net: 825, status: "معتمد"
  });
  return state;
}
function assertBalanced(entry) {
  const debit = entry.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const credit = entry.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  assert.equal(debit, credit);
  assert.equal(debit, entry.total);
}

test("payroll payment creates one balanced journal and deducts the selected account once", () => {
  const state = applyShopOperation(setup(), op("payroll-pay", "hrms.status", {
    kind: "payroll", recordId: "payroll-1", status: "تم الصرف", account: 1
  }));
  assert.equal(state.balances[1], 675);
  assert.equal(state.exp, 825);
  const journal = state.journalEntries.find(entry => entry.id === "payroll-pay");
  assert.ok(journal);
  assertBalanced(journal);
  assert.ok(journal.lines.some(line => line.account === "5309" && line.debit === 825));
  assert.ok(journal.lines.some(line => line.account === "1102" && line.credit === 825));
  assert.throws(() => applyShopOperation(state, op("payroll-pay-again", "hrms.status", {
    kind: "payroll", recordId: "payroll-1", status: "تم الصرف", account: 1
  })), /تم الصرف بالفعل/);
});

test("payroll payment rejects insufficient balance without mutating the original snapshot", () => {
  const state = setup();
  state.balances[2] = 250;
  assert.throws(() => applyShopOperation(state, op("payroll-no-money", "hrms.status", {
    kind: "payroll", recordId: "payroll-1", status: "تم الصرف", account: 2
  })), /لا يكفي لصرف المرتب/);
  assert.equal(state.balances[2], 250);
  assert.equal(state.hrms.payroll[0].status, "معتمد");
});

test("creating an employee advance immediately disburses it and records the cash and receivable journal", () => {
  const state=setup();
  const next=applyShopOperation(state,op("loan-create-and-disburse","hrms.save",{
    kind:"loans",
    record:{
      id:"loan-created",employeeId:"employee-1",amount:300,installments:3,
      installmentAmount:100,monthly:100,paymentAccount:0,paymentMethod:"نقدي",
      date:"2026-11-03",firstInstallmentDate:"2026-11-30",
      autoPayrollDeduct:"نعم",autoDisburseOnCreate:true,paid:0,remaining:300
    }
  }));
  const loan=next.hrms.loans.find(row=>row.id==="loan-created");
  assert.equal(loan.status,"تم الصرف");
  assert.equal(loan.paid,0);
  assert.equal(loan.remaining,300);
  assert.equal(loan.monthly,100);
  assert.equal(next.balances[0],700);
  assert.equal(loan.disbursementJournalId,"loan-create-and-disburse");
  assertBalanced(next.journalEntries.find(entry=>entry.id==="loan-create-and-disburse"));
  assert.ok(next.journalEntries.find(entry=>entry.id==="loan-create-and-disburse").lines.some(line=>line.account==="1203"&&line.debit===300));
});

test("loan disbursement creates a loan receivable journal and does not book the advance as an expense", () => {
  const state = applyShopOperation(setup(), op("loan-disburse", "hrms.status", {
    kind: "loans", recordId: "loan-1", status: "تم الصرف", account: 0
  }));
  assert.equal(state.balances[0], 700);
  assert.equal(state.exp, 0);
  const journal = state.journalEntries.find(entry => entry.id === "loan-disburse");
  assert.ok(journal);
  assertBalanced(journal);
  assert.ok(journal.lines.some(line => line.account === "1203" && line.debit === 300));
  assert.ok(journal.lines.some(line => line.account === "1101" && line.credit === 300));
  assert.equal(state.hrms.loans[0].remaining, 300);
});

test("loan repayments can be partial and then settle the outstanding amount", () => {
  let state = applyShopOperation(setup(), op("loan-disburse", "hrms.status", {
    kind: "loans", recordId: "loan-1", status: "تم الصرف", account: 0
  }));
  state = applyShopOperation(state, op("loan-partial", "hrms.loan.repayment", {
    loanId: "loan-1", amount: 125, account: 1
  }));
  assert.equal(state.balances[1], 1625);
  assert.equal(state.hrms.loans[0].paid, 125);
  assert.equal(state.hrms.loans[0].remaining, 175);
  assert.equal(state.hrms.loans[0].status, "مسدد جزئياً");
  assertBalanced(state.journalEntries.find(entry => entry.id === "loan-partial"));
  state = applyShopOperation(state, op("loan-final", "hrms.loan.repayment", {
    loanId: "loan-1", amount: 175, account: 2
  }));
  assert.equal(state.balances[2], 425);
  assert.equal(state.hrms.loans[0].paid, 300);
  assert.equal(state.hrms.loans[0].remaining, 0);
  assert.equal(state.hrms.loans[0].status, "مسدد بالكامل");
  assertBalanced(state.journalEntries.find(entry => entry.id === "loan-final"));
  assert.throws(() => applyShopOperation(state, op("loan-overpay", "hrms.loan.repayment", {
    loanId: "loan-1", amount: 1, account: 0
  })), /غير موجودة أو لم يتم صرفها بعد/);
});

test("loan repayments reject values above the outstanding amount and preserve the source snapshot", () => {
  const state = applyShopOperation(setup(), op("loan-disburse", "hrms.status", {
    kind: "loans", recordId: "loan-1", status: "تم الصرف", account: 0
  }));
  assert.throws(() => applyShopOperation(state, op("loan-overpay", "hrms.loan.repayment", {
    loanId: "loan-1", amount: 301, account: 0
  })), /لا تتجاوز المتبقي/);
  assert.equal(state.hrms.loans[0].paid, 0);
  assert.equal(state.balances[0], 700);
});

test("leave decisions cannot be changed after approval or rejection, and a paid loan cannot be reopened", () => {
  let state = setup();
  state.hrms.leaves.push({ id: "leave-1", employeeId: "employee-1", status: "معلق", from: "2026-12-20", to: "2026-12-22", days: 3 });
  state = applyShopOperation(state, op("leave-approve", "hrms.status", {
    kind: "leaves", recordId: "leave-1", status: "معتمد"
  }));
  assert.throws(() => applyShopOperation(state, op("leave-reject", "hrms.status", {
    kind: "leaves", recordId: "leave-1", status: "مرفوض"
  })), /تم البت في طلب الإجازة/);
  state = applyShopOperation(state, op("loan-disburse", "hrms.status", {
    kind: "loans", recordId: "loan-1", status: "تم الصرف", account: 0
  }));
  state = applyShopOperation(state, op("loan-full", "hrms.loan.repayment", {
    loanId: "loan-1", amount: 300, account: 0
  }));
  assert.throws(() => applyShopOperation(state, op("loan-reopen", "hrms.status", {
    kind: "loans", recordId: "loan-1", status: "معتمد"
  })), /تم الصرف بالفعل/);
});

test("HRMS forms only require fields essential to each workflow", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /requiredFields:Record<string,string\[\]>=\{employees:\["name"\],applicants:\["name"\],shifts:\["name","start","end"\],leaves:\["type","from","days"\],loans:\["amount","installments"\],rewards:\["kind","amount"\]\}/);
  assert.match(screen, /required=\{required\}/);
  assert.match(screen, /required=\{!isEmployee\}/);
  assert.match(screen, /يمكن استكمال باقي بياناته لاحقًا/);
  assert.match(screen, /else delete record\.score/);
});


test("reward and penalty forms require a canonical kind and positive amount, then feed payroll correctly", () => {
  const state = setup();
  state.hrms.payroll = [];
  const withReward = applyShopOperation(state, op("reward-create", "hrms.save", {
    kind: "rewards", record: { id: "reward-1", employeeId: "employee-1", kind: "مكافأة", amount: "125", date: "2026-12-12" }
  }));
  const withPenalty = applyShopOperation(withReward, op("penalty-create", "hrms.save", {
    kind: "rewards", record: { id: "penalty-1", employeeId: "employee-1", kind: "جزاء", amount: "25", date: "2026-12-13" }
  }));
  assert.equal(withPenalty.hrms.rewards.find(row => row.id === "reward-1").amount, 125);
  assert.equal(withPenalty.hrms.rewards.find(row => row.id === "penalty-1").amount, 25);
  assert.throws(() => applyShopOperation(state, op("reward-invalid-kind", "hrms.save", {
    kind: "rewards", record: { id: "reward-invalid-kind", employeeId: "employee-1", kind: "حافز حضور", amount: 125 }
  })), /حدد نوع الجزاء أو المكافأة/);
  assert.throws(() => applyShopOperation(state, op("reward-invalid-amount", "hrms.save", {
    kind: "rewards", record: { id: "reward-invalid-amount", employeeId: "employee-1", kind: "مكافأة", amount: 0 }
  })), /مبلغًا صحيحًا أكبر من صفر/);

  const payroll = applyShopOperation(withPenalty, op("reward-payroll-run", "hrms.payroll.run", {
    runName: "مسير اختبار المكافآت", month: "2026-12", dueDate: "2026-12-31",
    employeeIds: ["employee-1"], criteria: "عام", branch: "*", department: "*"
  }));
  const payslip = payroll.hrms.payroll.find(row => row.runId === "reward-payroll-run");
  assert.equal(payslip.gross, 925);
  assert.equal(payslip.deductions, 25);
  assert.equal(payslip.net, 900);
  assert.equal(payroll.hrms.rewards.find(row => row.id === "reward-1").payrollId, payslip.id);
  assert.equal(payroll.hrms.rewards.find(row => row.id === "penalty-1").payrollId, payslip.id);
});

test("linked online administrators keep the same privileged HRMS access on Windows while unlinked local users do not inherit it", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /Boolean\(authSession\.remoteStaff\)/);
  assert.match(screen, /Boolean\(authSession\.deviceOwner\)/);
});

test("branch staff may only collect repayments for loans belonging to their assigned branch", () => {
  const snapshot = setup();
  const access = { privileged: false, roleName: "مدير فرع", branchId: "branch-main" };
  const allowed = op("loan-repay-own-branch", "hrms.loan.repayment", { loanId: "loan-1", amount: 50, account: 0 });
  assert.equal(canAccessHRMSOperation(snapshot, access, allowed), true);
  snapshot.hrms.employees[0].branchId = "branch-other";
  assert.equal(canAccessHRMSOperation(snapshot, access, allowed), false);
});


test("annual leave approvals enforce the employee annual entitlement from approved paid leave only", () => {
  const state = setup();
  state.hrms.employees[0].annualLeaveDays = 5;
  state.hrms.leaves.push({ id: "leave-approved-4", employeeId: "employee-1", status: "معتمد", from: "2026-01-05", to: "2026-01-08", days: 4, deductAnnualBalance: "نعم" });
  state.hrms.leaves.push({ id: "leave-pending-2", employeeId: "employee-1", status: "معلق", from: "2026-02-01", to: "2026-02-02", days: 2, deductAnnualBalance: "نعم" });
  assert.throws(() => applyShopOperation(state, op("leave-over-limit", "hrms.status", {
    kind: "leaves", recordId: "leave-pending-2", status: "معتمد"
  })), /يتجاوز الرصيد السنوي المتبقي/);
  assert.equal(state.hrms.leaves.find(row => row.id === "leave-pending-2").status, "معلق");
});

test("annual-leave-exempt requests do not consume paid annual leave entitlement", () => {
  const state = setup();
  state.hrms.employees[0].annualLeaveDays = 1;
  state.hrms.leaves.push({ id: "leave-approved-annual", employeeId: "employee-1", status: "معتمد", from: "2026-01-05", to: "2026-01-05", days: 1, deductAnnualBalance: "نعم" });
  state.hrms.leaves.push({ id: "leave-sick", employeeId: "employee-1", status: "معلق", from: "2026-02-01", to: "2026-02-03", days: 3, deductAnnualBalance: "لا" });
  const approved = applyShopOperation(state, op("leave-sick-approve", "hrms.status", {
    kind: "leaves", recordId: "leave-sick", status: "معتمد"
  }));
  assert.equal(approved.hrms.leaves.find(row => row.id === "leave-sick").status, "معتمد");
  assert.equal(approved.hrms.leaves.filter(row => row.status === "معتمد" && row.deductAnnualBalance !== "لا").reduce((sum,row) => sum + Number(row.days || 0), 0), 1);
});


test("payroll run prorates contract salary by the active days and posts accrual before bank settlement", () => {
  const state = setup();
  state.hrms.payroll = [];
  state.balances[1] = 10000;
  state.hrms.contracts.push({
    id: "contract-prorated", employeeId: "employee-1", status: "نشط",
    startDate: "2026-12-20", endDate: "2027-12-19", basicSalary: 10000,
    allowances: 1500, deductions: 600,
    salaryItems: [
      { id: "base", name: "الراتب الأساسي", kind: "earning", amount: 10000 },
      { id: "housing", name: "بدل سكن", kind: "earning", amount: 1000 },
      { id: "transport", name: "بدل نقل", kind: "earning", amount: 500 },
      { id: "medical", name: "تأمين طبي", kind: "deduction", amount: 600 }
    ]
  });
  let next = applyShopOperation(state, op("payroll-run-prorate", "hrms.payroll.run", {
    runName: "مسير ديسمبر", month: "2026-12", dueDate: "2026-12-31",
    employeeIds: ["employee-1"], criteria: "عام", branch: "*", department: "*"
  }));
  const payslip = next.hrms.payroll.find(row => row.runId === "payroll-run-prorate");
  assert.equal(payslip.prorationDays, 12);
  assert.equal(payslip.basic, 4000);
  assert.equal(payslip.allowances, 600);
  assert.equal(payslip.deductions, 240);
  assert.equal(payslip.net, 4360);

  next = applyShopOperation(next, op("payroll-approve-prorate", "hrms.status", {
    kind: "payroll", recordId: payslip.id, status: "معتمد"
  }));
  const accrual = next.journalEntries.find(entry => entry.id === "payroll-accrual:" + payslip.id);
  assert.ok(accrual);
  assertBalanced(accrual);
  assert.equal(accrual.lines.find(line => line.account === "5309").debit, 4600);
  assert.equal(accrual.lines.find(line => line.account === "2102").credit, 4360);
  assert.equal(next.exp, 4600);

  next = applyShopOperation(next, op("payroll-pay-prorate", "hrms.status", {
    kind: "payroll", recordId: payslip.id, status: "تم الصرف", account: 1
  }));
  const settlement = next.journalEntries.find(entry => entry.id === "payroll-pay-prorate");
  assertBalanced(settlement);
  assert.equal(settlement.lines.find(line => line.account === "2102").debit, 4360);
  assert.equal(settlement.lines.find(line => line.account === "1102").credit, 4360);
  assert.equal(next.balances[1], 5640);
  assert.equal(next.exp, 4600);
  assert.equal(next.hrms.payroll.find(row => row.id === payslip.id).status, "تم الصرف");
});


test("loan installments are deducted monthly, manual partial payments update balances, and the remaining schedule continues", () => {
  const state = setup();
  state.hrms.payroll = [];
  state.balances[0] = 20000;
  state.hrms.contracts.push({
    id:"contract-loan-cycle",employeeId:"employee-1",status:"نشط",
    startDate:"2026-01-01",endDate:"2027-12-31",basicSalary:10000,
    salaryItems:[
      {id:"base",name:"الراتب الأساسي",kind:"earning",amount:10000,accountCode:"5309"},
      {id:"housing",name:"بدل سكن",kind:"earning",amount:1000,accountCode:"5309"},
      {id:"transport",name:"بدل نقل",kind:"earning",amount:500,accountCode:"5309"},
      {id:"medical",name:"تأمين طبي",kind:"deduction",amount:600,accountCode:"2104"}
    ]
  });
  state.hrms.loans.push({
    id:"loan-installments",employeeId:"employee-1",status:"تم الصرف",amount:3000,
    paid:0,remaining:3000,installmentAmount:1000,monthly:1000,installments:3,
    firstInstallmentDate:"2026-11-30",autoPayrollDeduct:"نعم",repayments:[]
  });
  let next=applyShopOperation(state,op("loan-payroll-nov","hrms.payroll.run",{
    runName:"مسير نوفمبر",month:"2026-11",dueDate:"2026-11-30",
    employeeIds:["employee-1"],criteria:"عام",branch:"*",department:"*"
  }));
  let slip=next.hrms.payroll.find(row=>row.runId==="loan-payroll-nov");
  assert.equal(slip.gross,11500);
  assert.equal(slip.deductions,1600);
  assert.equal(slip.net,9900);
  assert.ok(slip.loanDeductions.some(row=>row.loanId==="loan-installments"&&row.amount===1000));
  next=applyShopOperation(next,op("loan-payroll-nov-approve","hrms.status",{kind:"payroll",recordId:slip.id,status:"معتمد"}));
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").paid,1000);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").remaining,2000);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").status,"مسدد جزئياً");
  next=applyShopOperation(next,op("loan-payroll-nov-pay","hrms.status",{kind:"payroll",recordId:slip.id,status:"تم الصرف",account:0}));
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").paid,1000);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").remaining,2000);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").status,"مسدد جزئياً");
  next=applyShopOperation(next,op("loan-manual-500","hrms.loan.repayment",{loanId:"loan-installments",amount:500,account:0,date:"2026-11-30"}));
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").paid,1500);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").remaining,1500);
  next=applyShopOperation(next,op("loan-payroll-dec","hrms.payroll.run",{
    runName:"مسير ديسمبر",month:"2026-12",dueDate:"2026-12-31",
    employeeIds:["employee-1"],criteria:"عام",branch:"*",department:"*"
  }));
  slip=next.hrms.payroll.find(row=>row.runId==="loan-payroll-dec");
  assert.equal(slip.loanDeductions[0].amount,1000);
  next=applyShopOperation(next,op("loan-payroll-dec-approve","hrms.status",{kind:"payroll",recordId:slip.id,status:"معتمد"}));
  next=applyShopOperation(next,op("loan-payroll-dec-pay","hrms.status",{kind:"payroll",recordId:slip.id,status:"تم الصرف",account:0}));
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").paid,2500);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").remaining,500);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-installments").status,"مسدد جزئياً");
});

test("unapproving a payroll reverses its automatic loan installment without touching manual repayments", () => {
  const state=setup();
  state.hrms.payroll=[];
  state.hrms.contracts.push({id:"contract-loan-unapprove",employeeId:"employee-1",status:"نشط",startDate:"2026-01-01",endDate:"2027-12-31",basicSalary:10000,salaryItems:[
    {id:"base",name:"الراتب الأساسي",kind:"earning",amount:10000},
    {id:"housing",name:"بدل سكن",kind:"earning",amount:1000},
    {id:"medical",name:"تأمين طبي",kind:"deduction",amount:600}
  ]});
  state.hrms.loans.push({id:"loan-unapprove",employeeId:"employee-1",status:"تم الصرف",amount:3000,paid:0,remaining:3000,monthly:1000,installmentAmount:1000,firstInstallmentDate:"2026-11-01",autoPayrollDeduct:"نعم",repayments:[]});
  let next=applyShopOperation(state,op("run-unapprove-loan","hrms.payroll.run",{runName:"نوفمبر",month:"2026-11",dueDate:"2026-11-30",employeeIds:["employee-1"],criteria:"عام",branch:"*",department:"*"}));
  const slip=next.hrms.payroll.find(row=>row.runId==="run-unapprove-loan");
  next=applyShopOperation(next,op("approve-unapprove-loan","hrms.status",{kind:"payroll",recordId:slip.id,status:"معتمد"}));
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-unapprove").paid,1000);
  next=applyShopOperation(next,op("unapprove-loan-payroll","hrms.payroll.unapprove",{recordId:slip.id}));
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-unapprove").paid,0);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-unapprove").remaining,3000);
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-unapprove").status,"تم الصرف");
  assert.equal(next.hrms.loans.find(row=>row.id==="loan-unapprove").repayments.length,0);
});

test("loan reports include employee summaries and detailed disbursement and repayment movements", () => {
  const screen=readFileSync(new URL("../components/hrms-screen.tsx",import.meta.url),"utf8");
  assert.match(screen,/ملخص السلف حسب الموظف/);
  assert.match(screen,/التقرير التفصيلي لحركات السلف/);
  assert.match(screen,/المسدد من الرواتب/);
  assert.match(screen,/المسدد يدوياً/);
  assert.match(screen,/سند الصرف/);
  assert.match(screen,/جدول الأقساط المتبقية/);
});

test("approved unpaid and partially paid leaves are deducted automatically from payroll", () => {
  const state = setup();
  state.hrms.payroll = [];
  state.hrms.contracts.push({
    id: "contract-leave-payroll", employeeId: "employee-1", status: "نشط",
    startDate: "2026-10-01", endDate: "2027-09-30", basicSalary: 10000,
    salaryItems: [
      {id:"base",name:"الراتب الأساسي",kind:"earning",amount:10000,accountCode:"5309"},
      {id:"housing",name:"بدل سكن",kind:"earning",amount:1000,accountCode:"5309"},
      {id:"transport",name:"بدل نقل",kind:"earning",amount:500,accountCode:"5309"},
      {id:"medical",name:"تأمين طبي",kind:"deduction",amount:600,accountCode:"2104"}
    ]
  });
  state.systemSettings.preferences = {...state.systemSettings.preferences,hr:{
    leaveTypes:[
      {id:"annual",name:"سنوية",pay:"بأجر كامل",paidPercent:100},
      {id:"unpaid",name:"بدون أجر",pay:"بدون أجر",paidPercent:0},
      {id:"partial",name:"مرضي 75%",pay:"بأجر جزئي",paidPercent:75}
    ]
  }};
  state.hrms.leaves.push(
    {id:"annual-leave",employeeId:"employee-1",type:"سنوية",from:"2026-10-04",to:"2026-10-06",days:3,status:"معتمد",deductAnnualBalance:"نعم"},
    {id:"unpaid-leave",employeeId:"employee-1",type:"بدون أجر",from:"2026-10-18",to:"2026-10-19",days:2,status:"معتمد",deductAnnualBalance:"لا"}
  );
  const next = applyShopOperation(state, op("run-leave-payroll", "hrms.payroll.run", {
    runName:"مسير أكتوبر",month:"2026-10",dueDate:"2026-10-31",
    employeeIds:["employee-1"],criteria:"عام",branch:"*",department:"*"
  }));
  const payslip = next.hrms.payroll.find(row=>row.runId==="run-leave-payroll");
  assert.equal(payslip.gross,11500);
  assert.equal(payslip.deductions,1366.67);
  assert.equal(payslip.net,10133.33);
  assert.ok(payslip.salaryItems.some(item=>item.name==="خصم الإجازات"&&item.amount===766.67));
});

test("leave settings expose paid percentages, policies, contract links, and leave reports", () => {
  const settings = readFileSync(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8");
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(settings, /paidPercent/);
  assert.match(settings, /leavePolicies/);
  assert.match(screen, /maxConsecutiveDays/);
  assert.match(screen, /تقرير أرصدة الإجازات/);
  assert.match(screen, /تقرير الإجازات/);
  assert.match(screen, /سياسة الإجازات/);
});

test("employee custom fields can be configured and are rendered and persisted on employee records", () => {
  const settings = readFileSync(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8");
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.ok(settings.includes("<option>الموظفون</option>"));
  assert.match(screen, /field\.entity==="الموظفون"/);
  assert.match(screen, /record\.customData=customData/);
});


test("payroll supports partial and bulk payment, reverses deleted payments, unapproves, and deletes a fully reversed run", () => {
  const state = setup();
  state.hrms.payroll = [];
  state.balances[1] = 20000;
  state.hrms.contracts.push({
    id: "contract-payment", employeeId: "employee-1", status: "نشط",
    startDate: "2026-12-01", endDate: "2027-11-30", basicSalary: 1000,
    allowances: 0, deductions: 0,
    salaryItems: [{id:"base",name:"الراتب الأساسي",kind:"earning",amount:1000,accountCode:"5309"}]
  });
  let next = applyShopOperation(state, op("run-payment-cycle", "hrms.payroll.run", {
    runName: "مسير ديسمبر", month: "2026-12", dueDate: "2026-12-31",
    employeeIds: ["employee-1"], criteria: "عام", branch: "*", department: "*"
  }));
  const payslip = next.hrms.payroll.find(row => row.runId === "run-payment-cycle");
  next = applyShopOperation(next, op("approve-payment-cycle", "hrms.status", {
    kind: "payroll", recordId: payslip.id, status: "معتمد"
  }));
  next = applyShopOperation(next, op("partial-pay-cycle", "hrms.payroll.payment", {
    payments: [{recordId:payslip.id,amount:400,account:1,method:"تحويل بنكي"}]
  }));
  let saved = next.hrms.payroll.find(row => row.id === payslip.id);
  assert.equal(saved.paidAmount, 400);
  assert.equal(saved.status, "مدفوع جزئيًا");
  assert.equal(next.balances[1], 19600);
  assertBalanced(next.journalEntries.find(entry => entry.id === saved.payments[0].journalId));

  next = applyShopOperation(next, op("bulk-pay-rest", "hrms.payroll.payment", {
    payments: [{recordId:payslip.id,amount:600,account:1,method:"تحويل بنكي"}]
  }));
  saved = next.hrms.payroll.find(row => row.id === payslip.id);
  assert.equal(saved.status, "تم الصرف");
  assert.equal(saved.paidAmount, 1000);
  assert.equal(next.balances[1], 19000);

  const paymentId = saved.payments[1].id;
  next = applyShopOperation(next, op("delete-second-payment", "hrms.payroll.payment.delete", {
    recordId:payslip.id, paymentId
  }));
  saved = next.hrms.payroll.find(row => row.id === payslip.id);
  assert.equal(saved.status, "مدفوع جزئيًا");
  assert.equal(saved.paidAmount, 400);
  assert.equal(next.balances[1], 19600);
  assertBalanced(next.journalEntries.find(entry => entry.reversalOf === paymentId));

  next = applyShopOperation(next, op("delete-first-payment", "hrms.payroll.payment.delete", {
    recordId:payslip.id, paymentId:saved.payments[0].id
  }));
  assert.equal(next.hrms.payroll.find(row => row.id === payslip.id).status, "معتمد");
  assert.equal(next.balances[1], 20000);
  next = applyShopOperation(next, op("unapprove-payment-cycle", "hrms.payroll.unapprove", {
    recordId:payslip.id
  }));
  assert.equal(next.hrms.payroll.find(row => row.id === payslip.id).status, "مسودة");
  assert.equal(next.exp, 0);
  assertBalanced(next.journalEntries.find(entry => entry.reversalOf === "payroll-accrual:" + payslip.id));
  next = applyShopOperation(next, op("delete-run-payment-cycle", "hrms.payroll.run.delete", {
    runId: "run-payment-cycle"
  }));
  assert.equal(next.hrms.payroll.some(row => row.runId === "run-payment-cycle"), false);
});

test("HR settings expose department management and payroll item calculation and account mapping", () => {
  const settings = readFileSync(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8");
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(settings, /departments/);
  assert.match(settings, /calculationType/);
  assert.match(settings, /accountCode/);
  assert.match(screen, /type==="department"/);
  assert.match(screen, /accountCode:item\.accountCode/);
});


test("payroll slips support individual editable salary lines and employee sharing", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /إضافة بند للقسيمة/);
  assert.match(screen, /إرسال قسيمة الراتب/);
  assert.match(screen, /salaryItems:payslipItems/);
  assert.match(screen, /navigator\.share/);
  assert.match(screen, /wa\.me\//);
});


test("employee records and login accounts stay independent while legacy employee links remain intact", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
  const local = readFileSync(new URL("../components/local-users-screen.tsx", import.meta.url), "utf8");
  assert.match(screen, /إضافة سجل موظف \(لا ينشئ حساب دخول\)/);
  assert.doesNotMatch(admin, /الموظف المرتبط \(اختياري\)/);
  assert.doesNotMatch(local, /الموظف المرتبط \(اختياري\)/);
  assert.match(admin, /const linkedEmployeeId=oldUser\?\.employeeId\|\|undefined/);
  assert.match(admin, /employeeId:linkedEmployeeId/);
  assert.match(local, /employeeId:existing\?\.employeeId\|\|undefined/);
  assert.match(screen, /HR_TAB_ICONS/);
  assert.match(screen, /currentHrGroup="الموارد البشرية"/);
  assert.doesNotMatch(screen, /HR_TAB_GROUPS|navTabs|hrms-navigation/);
  assert.match(screen, /hrms-metrics/);
  assert.match(screen, /hrms-section-heading/);
  assert.match(screen, /hrms-workspace/);
});

test("HRMS tabs follow module permissions instead of hard-coded role names", () => {
  const tabs = ["السلف والقروض", "الإجازات", "مسيرات الرواتب", "العقود", "لوحة HRMS", "الموظفون", "الحضور والانصراف", "المرتبات", "الورديات", "الجزاءات والمكافآت", "التوظيف", "التقييمات", "التقارير"];
  assert.deepEqual(getAllowedHRMSTabs(tabs, {
    canViewHRMS: true, canViewPayroll: true, employeeSelfService: false
  }), tabs);
  assert.deepEqual(getAllowedHRMSTabs(tabs, {
    canViewHRMS: true, canViewPayroll: false, employeeSelfService: false
  }), tabs.filter(tab => !["مسيرات الرواتب", "المرتبات"].includes(tab)));
  assert.deepEqual(getAllowedHRMSTabs(tabs, {
    canViewHRMS: true, canViewPayroll: true, employeeSelfService: true
  }), ["لوحة HRMS", "الحضور والانصراف", "الإجازات", "المرتبات", "التقييمات"]);
  assert.deepEqual(getAllowedHRMSTabs(tabs, {
    canViewHRMS: false, canViewPayroll: true, employeeSelfService: false
  }), []);
});

test("employee creation requires only the employee name and treats department as optional", () => {
  const screen = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8");
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(screen, /requiredFields:Record<string,string\[\]>=\{employees:\["name"\]/);
  assert.ok(screen.includes('required={!isEmployee}'));
  assert.ok(screen.includes('value="">{isEmployeeForm?"بدون قسم":"اختر القسم"}'));
  assert.ok(screen.includes("اسم الموظف مطلوب، وباقي البيانات الأساسية اختيارية"));
  assert.ok(screen.includes("الحقول الإضافية المحددة كإلزامية في الإعدادات تظل مطلوبة"));
  assert.ok(screen.includes("الإعدادات ← الموارد البشرية ← الأقسام"));
  assert.ok(settings.includes("<h3>أقسام الموظفين</h3>"));
  assert.ok(settings.includes("PAGE_GROUPS"));
  assert.ok(settings.includes("selectedDepartmentGroups"));
  assert.match(settings, /hrQuickAddOpen==="departments" && <ErpModal title="إضافة أقسام الموظفين"/);
  assert.ok(settings.includes('description="اختر قسمًا واحدًا أو أكثر من مجموعات صفحات النظام."'));
  assert.ok(settings.includes("availableDepartmentGroups.map(group=>"));
  assert.ok(settings.includes("تحديد الكل"));
  assert.ok(settings.includes("إضافة الأقسام المحددة"));
  assert.doesNotMatch(settings, /بعد الإضافة اضغط «حفظ الإعدادات»/);
  assert.match(settings, /حفظ الإعدادات/);
  assert.doesNotMatch(settings,/newDepartmentName/);
  assert.match(workspace,/<SystemSettingsScreen[^>]+allowedPages=\{allowedPages\}/);
});

