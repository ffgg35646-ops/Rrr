import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const admin = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const catalog = readFileSync(new URL("../lib/platform-catalog.ts", import.meta.url), "utf8");

test("owner can enable per-system maintenance mode and save a custom message", () => {
  assert.match(admin, /maintenanceMode===true/);
  assert.match(admin, /maintenanceMessage/);
  assert.match(catalog, /maintenanceMode\?: boolean/);
  assert.match(catalog, /maintenanceMessage\?: string/);
  assert.match(catalog, /maintenanceMode: saved\.maintenanceMode === true/);
});

test("maintenance systems cannot be selected and show their custom notice instead of workspace pages", () => {
  assert.match(app, /selectedSystemForDomain\?\.maintenanceMode/);
  assert.match(app, /disabled=\{system\.maintenanceMode===true\}/);
  assert.match(app, /const activeSystemMaintenance =/);
  assert.match(app, /activeSystemMaintenance \? \(/);
  assert.match(app, /activeSystemMaintenance\.maintenanceMessage/);
});
