import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("product profit margin accepts loss-making prices down to a 100% loss", () => {
  const workspace = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /هامش الربح %[\s\S]{0,500}min="-100"/);
  assert.match(workspace, /Number\.isFinite\(margin\) && margin >= -100/);
});
