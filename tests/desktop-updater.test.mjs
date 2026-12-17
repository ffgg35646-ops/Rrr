import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { compareVersions, validateManifest } = require("../desktop/updater.cjs");

test("portable updater compares semantic versions numerically", () => {
  assert.equal(compareVersions("1.0.10", "1.0.9"), 1);
  assert.equal(compareVersions("1.0.7", "1.0.7"), 0);
  assert.equal(compareVersions("1.0.6", "1.0.7"), -1);
  assert.equal(compareVersions("v2.0.0", "1.99.99"), 1);
});

test("portable updater accepts a correctly shaped release manifest", () => {
  const manifest = {
    formatVersion: 1,
    channel: "stable",
    version: "1.0.7",
    assetName: "RRR-Windows-Portable-1.0.7.exe",
    size: 10 * 1024 * 1024,
    sha256: "a".repeat(64)
  };
  assert.equal(validateManifest(manifest), manifest);
});

test("portable updater rejects mismatched or unsafe release manifests", () => {
  assert.throws(() => validateManifest({
    version: "1.0.7",
    assetName: "RRR-Windows-Portable-1.0.8.exe",
    size: 10 * 1024 * 1024,
    sha256: "a".repeat(64)
  }));
  assert.throws(() => validateManifest({
    version: "1.0.7",
    assetName: "../RRR.exe",
    size: 10 * 1024 * 1024,
    sha256: "a".repeat(64)
  }));
});
