import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HRMS_NAVIGATION_PAGE_TABS,
  HRMS_NAVIGATION_PAGES,
  getAllowedHRMSTabs,
  getHRMSTabForNavigationPage
} from "../lib/access-control.ts";

const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const catalogue = readFileSync(new URL("../lib/platform-catalog.ts", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const hrms = readFileSync(new URL("../components/hrms-screen.tsx", import.meta.url), "utf8");

test("finance pages are direct children of the finance group in the main sidebar", () => {
  const financePages = [
    "المالية والمحاسبة", "الخزينة", "البنوك", "المحافظ", "المصروفات والإيرادات",
    "الحسابات", "كشف حساب تفصيلي", "الرصيد الافتتاحي", "الشيكات", "تقارير البنوك",
    "المطابقة البنكية", "التحويلات المالية", "الشركاء", "الورديات"
  ];
  for (const page of financePages) {
    assert.ok(catalogue.includes('"' + page + '"'), "catalogue is missing " + page);
    assert.ok(app.includes('"' + page + '"'), "sidebar menu is missing " + page);
  }
  assert.doesNotMatch(app, /"الخزينة والمالية": \["الخزينة والمالية"\]/);
  assert.doesNotMatch(workspace, /FinanceWorkspaceFrame|FINANCE_WORKSPACE_GROUPS/);
  assert.match(workspace, /if \(contentPage === "الخزينة"\) return <Stable\.AccountScreen/);
  assert.match(workspace, /if \(contentPage === "كشف حساب تفصيلي"\) return <Stable\.CashLedger \/>/);
});

test("HRMS sections are individually defined as children of the Human Resources sidebar group", () => {
  assert.deepEqual(HRMS_NAVIGATION_PAGES, [
    "لوحة HRMS", "الموظفون", "الحضور والانصراف", "الإجازات", "المرتبات",
    "مسيرات الرواتب", "السلف والقروض", "ورديات الموظفين", "الجزاءات والمكافآت",
    "العقود", "التوظيف", "التقييمات", "تقارير الموارد البشرية"
  ]);
  assert.match(app, /"الموارد البشرية": HRMS_NAVIGATION_PAGES/);
  assert.match(catalogue, /"الموارد البشرية": \["لوحة HRMS", "الموظفون", "الحضور والانصراف"/);
  assert.match(workspace, /HrmsScreen key=\{page\} initialTab=\{getHRMSTabForNavigationPage/);
  assert.doesNotMatch(hrms, /HR_TAB_GROUPS|HR_TAB_MARKS|navTabs/);
  assert.match(hrms, /initialTab\?:string/);
  assert.match(hrms, /tabs\.includes\(initialTab \|\| ""\) \? String\(initialTab\)/);
});

test("HRMS sidebar labels resolve to the correct internal screen, including employee shifts", () => {
  assert.equal(getHRMSTabForNavigationPage("ورديات الموظفين"), "الورديات");
  assert.equal(getHRMSTabForNavigationPage("تقارير الموارد البشرية"), "التقارير");
  assert.equal(getHRMSTabForNavigationPage("مسيرات الرواتب"), "مسيرات الرواتب");
  for (const page of HRMS_NAVIGATION_PAGES) {
    assert.ok(HRMS_NAVIGATION_PAGE_TABS[page], "missing HRMS destination for " + page);
  }
});

test("HRMS sidebar respects payroll access and employee self-service restrictions", () => {
  const tabs = Object.values(HRMS_NAVIGATION_PAGE_TABS);
  const fullAccess = getAllowedHRMSTabs(tabs, {
    canViewHRMS: true, canViewPayroll: true, employeeSelfService: false
  });
  assert.ok(fullAccess.includes("المرتبات"));
  assert.ok(fullAccess.includes("مسيرات الرواتب"));
  const noPayroll = getAllowedHRMSTabs(tabs, {
    canViewHRMS: true, canViewPayroll: false, employeeSelfService: false
  });
  assert.ok(!noPayroll.includes("المرتبات"));
  assert.ok(!noPayroll.includes("مسيرات الرواتب"));
  const employee = getAllowedHRMSTabs(tabs, {
    canViewHRMS: true, canViewPayroll: true, employeeSelfService: true
  });
  assert.deepEqual(employee.sort(), ["لوحة HRMS", "الحضور والانصراف", "الإجازات", "المرتبات", "التقييمات"].sort());
  assert.deepEqual(getAllowedHRMSTabs(tabs, {
    canViewHRMS: false, canViewPayroll: true, employeeSelfService: false
  }), []);
});

test("legacy finance and HR landing pages redirect to their new sidebar destinations", () => {
  assert.match(app, /"الخزينة والمالية": "المالية والمحاسبة"/);
  assert.match(app, /"نظام إدارة الموارد البشرية \(HRMS\)": "لوحة HRMS"/);
});

test("specialized systems are not a standalone sidebar group and domain changes return home", () => {
  assert.doesNotMatch(app, /"الأنظمة المتخصصة": \[/);
  assert.match(app, /\.filter\(group => group !== "الأنظمة المتخصصة"\)/);
  assert.match(app, /setShowDomainChooser\(false\);\s*setActivePage\("الرئيسية"\);/);
});
