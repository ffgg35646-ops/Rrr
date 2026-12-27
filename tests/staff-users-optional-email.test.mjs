import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const admin = readFileSync(new URL("../components/system-admin-screen.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../app/api/staff-users/route.ts", import.meta.url), "utf8");
const settings = readFileSync(new URL("../components/system-settings-screen.tsx", import.meta.url), "utf8");
const printer = readFileSync(new URL("../components/desktop-printer-settings.tsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");

test("staff account creation requires an email and sends verification before login", () => {
  assert.match(admin, /اسم المستخدم للدخول \*/);
  assert.match(admin, /البريد الإلكتروني \*/);
  assert.match(admin, /email\.trim\(\)\.includes\("@"\)/);
  assert.match(admin, /type="text" inputMode="email"/);
  assert.match(admin, /username:loginName/);
  assert.match(route, /body\.user\?\.username \|\| body\.user\?\.email/);
  assert.match(route, /!email \|\| !email\.includes\("@"\)/);
  assert.match(route, /emailVerified: emailAlreadyVerified/);
  assert.match(route, /sendAuthEmail\(/);
  assert.match(route, /emailVerificationHash: hashSecret\(verificationToken\)/);
});

test("POS devices can be bound to local printers and open their drawer after cash sales", () => {
  assert.match(settings, /autoOpenDrawer/);
  assert.match(printer, /rrr\.pos-printer-map\.v1/);
  assert.match(printer, /ربط طابعة بكل جهاز نقاط بيع/);
  assert.match(workspace, /paidCash/);
  assert.match(workspace, /activePosDevice\?\.autoOpenDrawer === true/);
  assert.match(workspace, /openCashDrawer/);
});
