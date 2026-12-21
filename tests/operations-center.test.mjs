import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("activity history is stored locally for offline Windows and merged with cloud events by operation id", () => {
  const page = read("../app/page.tsx");
  const workspace = read("../components/erp-workspace.tsx");
  const screen = read("../components/operations-center-screen.tsx");
  assert.match(page, /key: "auditEvents"/);
  assert.match(page, /await recordLocalAudit\(operation\.id, type, operation\.createdAt, payload\)/);
  assert.match(page, /const merged = new Map<string, AuditLogEntry>\(\)/);
  assert.match(page, /if \(bearer && navigator\.onLine\)/);
  assert.match(workspace, /page === "سجل العمليات"/);
  assert.match(screen, /يُحفظ سجل Windows محليًا حتى دون اتصال/);
});

test("cloud audit history is restricted to privileged users and captures the actor and source", () => {
  const api = read("../app/api/sync/route.ts");
  assert.match(api, /url\.searchParams\.get\("audit"\) === "1"/);
  assert.match(api, /if \(!access\.privileged\)/);
  assert.match(api, /actorUsername: String\(identity\.username \|\| ""\)/);
  assert.match(api, /actorRole: String\(access\.roleName/);
  assert.match(api, /side: identity\.side/);
});

test("operations center reads real stock, batch expiry, due installments and pending cheques", () => {
  const screen = read("../components/operations-center-screen.tsx");
  assert.match(screen, /getItemStock\(item, branchId\)/);
  assert.match(screen, /snapshot\.businessSystems\?\.pharmacy\?\.\["module-04"\]/);
  assert.match(screen, /snapshot\.businessSystems\?\.\["real-estate"\]\?\.\["module-05"\]/);
  assert.match(screen, /snapshot\.hrms\?\.loans/);
  assert.match(screen, /check\.status === "منتظر"/);
});
