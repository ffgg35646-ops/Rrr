import test from "node:test";
import assert from "node:assert/strict";
import { applyShopOperation, createDefaultSnapshot } from "../lib/shop-data.ts";

const op = (type, payload, id = type + "-" + Math.random().toString(16).slice(2)) => ({
  id, type, payload, createdAt: "2026-12-13T12:00:00.000Z"
});

test("CRM lead keeps a follow-up trail and converts to a customer once", () => {
  let state = createDefaultSnapshot();
  const lead = {
    id: "lead-1", name: "عميل تجريبي", company: "شركة تجريبية", phone: "01000000000",
    email: "client@example.com", source: "اتصال", stage: "مؤهلة", owner: "sales",
    expectedValue: 15000, nextFollowUp: "2026-12-14", notes: "طلب عرض سعر",
    activities: [], createdAt: "2026-12-13T09:00:00.000Z", updatedAt: "2026-12-13T09:00:00.000Z"
  };
  state = applyShopOperation(state, op("crm.lead.save", { lead }, "crm-save"));
  state = applyShopOperation(state, op("crm.activity.add", {
    leadId: lead.id,
    activity: { id: "activity-1", type: "اتصال", date: "2026-12-13T12:00:00.000Z", text: "تم الاتفاق على إرسال عرض السعر", user: "sales" }
  }, "crm-activity"));
  assert.equal(state.crmLeads[0].activities.length, 1);
  state = applyShopOperation(state, op("crm.lead.convert", { leadId: lead.id }, "crm-convert"));
  assert.equal(state.crmLeads[0].stage, "تم كسبها");
  assert.ok(state.crmLeads[0].partyId);
  assert.equal(state.parties.filter((party) => party.id === state.crmLeads[0].partyId && party.c === 1).length, 1);
  assert.throws(() => applyShopOperation(state, op("crm.lead.convert", { leadId: lead.id }, "crm-convert-again")), /بالفعل/);
});

test("CRM rejects duplicate phone numbers and negative opportunity value", () => {
  let state = createDefaultSnapshot();
  const base = {
    id: "lead-a", name: "أ", company: "", phone: "01011111111", email: "",
    source: "اتصال", stage: "جديدة", owner: "sales", expectedValue: 0,
    nextFollowUp: "", notes: "", activities: [], createdAt: "", updatedAt: ""
  };
  state = applyShopOperation(state, op("crm.lead.save", { lead: base }, "lead-a-save"));
  assert.throws(() => applyShopOperation(state, op("crm.lead.save", { lead: { ...base, id: "lead-b", name: "ب" } }, "lead-b-save")), /مسجل بالفعل/);
  assert.throws(() => applyShopOperation(createDefaultSnapshot(), op("crm.lead.save", { lead: { ...base, expectedValue: -1 } }, "lead-negative")), /سالبة/);
});

test("project task lifecycle preserves project links and blocks deletion with open tasks", () => {
  let state = createDefaultSnapshot();
  const project = {
    id: "project-1", code: "P-001", name: "مشروع تجريبي", manager: "manager",
    description: "نطاق العمل", startDate: "2026-12-13", dueDate: "2026-12-30",
    budget: 50000, status: "نشط", createdAt: "", updatedAt: ""
  };
  state = applyShopOperation(state, op("project.save", { project }, "project-save"));
  const task = {
    id: "task-1", projectId: project.id, title: "تنفيذ المرحلة الأولى", description: "",
    assignee: "employee", priority: "عالية", status: "جديدة", startDate: "2026-12-13",
    dueDate: "2026-12-20", estimateHours: 8, actualHours: 0, comments: [], createdAt: "", updatedAt: ""
  };
  state = applyShopOperation(state, op("project.task.save", { task }, "task-save"));
  assert.equal(state.projectTasks.length, 1);
  assert.throws(() => applyShopOperation(state, op("project.delete", { projectId: project.id }, "project-delete-open")), /المهام المفتوحة/);
  state = applyShopOperation(state, op("project.task.status", { taskId: task.id, status: "مكتملة" }, "task-complete"));
  state = applyShopOperation(state, op("project.delete", { projectId: project.id }, "project-delete-closed"));
  assert.equal(state.projects.length, 0);
  assert.equal(state.projectTasks.length, 0);
});

test("cashier shift reconciles opening custody with linked POS cash payments", () => {
  let state = createDefaultSnapshot();
  state = applyShopOperation(state, op("shift.open", {
    shiftId: "shift-1", cashier: "cashier-1", branchId: "branch-main", openingCash: 500
  }, "shift-open"));
  state.docs.push({
    id: "pos-1", name: "المبيعات", partyId: "party-cash", cart: [], disc: 0, total: 600,
    refId: null, sellerId: null, pay: 0, paidAmount: 600,
    paymentParts: [{ account: 0, amount: 600 }], shiftId: "shift-1",
    date: "2026-12-13", hour: 12, createdAt: "2026-12-13T12:00:00.000Z"
  });
  state = applyShopOperation(state, op("shift.close", {
    shiftId: "shift-1", closingCash: 1090, notes: "فرق 10 جنيه"
  }, "shift-close"));
  const shift = state.cashierShifts[0];
  assert.equal(shift.expectedCash, 1100);
  assert.equal(shift.variance, -10);
  assert.equal(shift.status, "مغلقة");
  assert.throws(() => applyShopOperation(state, op("shift.close", { shiftId: "shift-1", closingCash: 1100 }, "shift-close-again")), /مغلقة بالفعل/);
});
