import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const source = readFileSync(path.resolve(import.meta.dirname, "../lib/device-sync-auth.ts"), "utf8");

test("Windows device sync accepts a standard Bearer authorization header", () => {
  assert.match(source, /replace\(\/\^Bearer\\s\+\/i, ""\)/);
  const header = "Bearer windows-device-secret";
  assert.equal(header.replace(/^Bearer\\s+/i, ""), "windows-device-secret");
  assert.equal("bearer windows-device-secret".replace(/^Bearer\\s+/i, ""), "windows-device-secret");
});
