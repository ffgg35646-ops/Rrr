import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isValidEan13, parseScaleBarcode } from "../lib/barcode.ts";

function makeEan13(body) {
  assert.equal(body.length, 12);
  const sum = [...body].reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return body + String((10 - (sum % 10)) % 10);
}
const settings = {
  scaleBarcodeEnabled: true,
  scaleBarcodePrefix: "20",
  scaleItemCodeLength: "5",
  scaleValueLength: "5",
  scaleValueDecimals: "3",
  scaleValueMode: "weight"
};

test("scale EAN-13 barcode yields item code and weight in kilograms", () => {
  const barcode = makeEan13("201234501250");
  assert.equal(isValidEan13(barcode), true);
  assert.deepEqual(parseScaleBarcode(barcode, settings), {
    itemCode: "12345", value: 1.25, mode: "weight", rawValue: "01250"
  });
});

test("scale barcode supports encoded total price and configurable decimal precision", () => {
  const barcode = makeEan13("201234500799");
  const parsed = parseScaleBarcode(barcode, { ...settings, scaleValueMode: "price", scaleValueDecimals: 2 });
  assert.equal(parsed?.itemCode, "12345");
  assert.equal(parsed?.value, 7.99);
  assert.equal(parsed?.mode, "price");
});

test("scale barcode parsing rejects disabled, wrong-prefix, wrong-length and invalid-checksum labels", () => {
  const valid = makeEan13("201234500125");
  assert.equal(parseScaleBarcode(valid, { ...settings, scaleBarcodeEnabled: false }), null);
  assert.equal(parseScaleBarcode(makeEan13("211234500125"), settings), null);
  assert.equal(parseScaleBarcode(valid.slice(0, -1), settings), null);
  assert.equal(parseScaleBarcode(valid.slice(0, -1) + String((Number(valid.at(-1)) + 1) % 10), settings), null);
  assert.equal(isValidEan13("2000000000000"), false);
});

test("automatic serial scale is available in every cashier business domain", () => {
  const pos = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
  const desktopMain = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
  const desktopPreload = readFileSync(new URL("../desktop/preload.cjs", import.meta.url), "utf8");

  assert.ok(pos.includes('const bridge = (window as Window & { rrrDesktop?: { onScale?'));
  assert.ok(!pos.includes('if (businessDomainKey !== "supermarket") return;'));
  assert.ok(pos.includes('className="erp-message pos-scale-status"'));
  assert.ok(!pos.includes('{businessDomainKey === "supermarket" && <div className="erp-message"'));
  assert.ok(pos.includes('const weighedQuantity = scannedScale?.quantity ?? (scaleWeight !== null ? scaleWeight : 1);'));
  assert.ok(pos.includes('if (scaleWeight !== null) setScaleWeight(null);'));
  assert.match(desktopMain, /scaleService\.start\(\(entry\) => publishDesktopEvent\("rrr:scale", entry\)\)/);
  assert.ok(desktopPreload.includes('onScale: (callback) => subscribe("rrr:scale", callback)'));
});
