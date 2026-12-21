import test from "node:test";
import assert from "node:assert/strict";
import { isValidEan13, parseScaleBarcode } from "../lib/barcode.ts";

function ean13(body) {
  const digits = String(body).padStart(12, "0").slice(-12);
  const sum = [...digits].reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return digits + String((10 - (sum % 10)) % 10);
}

test("scale barcode parser reads embedded item code and weight with configured decimals", () => {
  const code = ean13("201234500125");
  assert.equal(isValidEan13(code), true);
  const result = parseScaleBarcode(code, {
    scaleBarcodeEnabled: true,
    scaleBarcodePrefix: "20",
    scaleItemCodeLength: 5,
    scaleValueLength: 5,
    scaleValueDecimals: 3,
    scaleValueMode: "weight"
  });
  assert.deepEqual(result, { itemCode: "12345", rawValue: "00125", value: 0.125, mode: "weight" });
});

test("scale barcode parser reads embedded total price when configured", () => {
  const code = ean13("207654300999");
  const result = parseScaleBarcode(code, {
    scaleBarcodeEnabled: true,
    scaleBarcodePrefix: "20",
    scaleItemCodeLength: 5,
    scaleValueLength: 5,
    scaleValueDecimals: 2,
    scaleValueMode: "price"
  });
  assert.equal(result?.itemCode, "76543");
  assert.equal(result?.value, 9.99);
  assert.equal(result?.mode, "price");
});

test("scale barcode is ignored when disabled, malformed, or has an invalid EAN-13 check digit", () => {
  const code = ean13("201234500125");
  assert.equal(parseScaleBarcode(code, { scaleBarcodeEnabled: false }), null);
  assert.equal(parseScaleBarcode(code.slice(0, -1) + (code.endsWith("0") ? "1" : "0"), {
    scaleBarcodeEnabled: true,
    scaleBarcodePrefix: "20",
    scaleItemCodeLength: 5,
    scaleValueLength: 5,
    scaleValueDecimals: 3,
    scaleValueMode: "weight"
  }), null);
  assert.equal(parseScaleBarcode("12345", { scaleBarcodeEnabled: true }), null);
});

test("EAN-13 check digit validation rejects malformed lengths and invalid digits", () => {
  const code = ean13("201234500125");
  assert.equal(isValidEan13(code), true);
  assert.equal(isValidEan13(code.slice(0, 12)), false);
  assert.equal(isValidEan13(code.slice(0, -1) + String((Number(code[12]) + 1) % 10)), false);
});
