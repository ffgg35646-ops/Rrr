export type ScaleBarcodeSettings = {
  scaleBarcodeEnabled?: boolean;
  scaleBarcodePrefix?: string;
  scaleItemCodeLength?: string | number;
  scaleValueLength?: string | number;
  scaleValueMode?: "weight" | "price";
  scaleValueDecimals?: string | number;
};

export type ParsedScaleBarcode = {
  itemCode: string;
  value: number;
  mode: "weight" | "price";
  rawValue: string;
};

export function isValidEan13(value: string): boolean {
  if (!/^[0-9]{13}$/.test(value)) return false;
  const digits = value.slice(0, 12);
  const sum = [...digits].reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return Number(value[12]) === (10 - (sum % 10)) % 10;
}

export function parseScaleBarcode(
  raw: string,
  settings: ScaleBarcodeSettings
): ParsedScaleBarcode | null {
  if (settings.scaleBarcodeEnabled !== true) return null;
  const code = String(raw || "").replace(/[^0-9]/g, "");
  const prefix = String(settings.scaleBarcodePrefix || "20").replace(/[^0-9]/g, "");
  const itemCodeLength = Math.max(1, Math.min(8, Math.floor(Number(settings.scaleItemCodeLength || 5))));
  const valueLength = Math.max(1, Math.min(8, Math.floor(Number(settings.scaleValueLength || 5))));
  const decimals = Math.max(0, Math.min(5, Math.floor(Number(settings.scaleValueDecimals ?? 3))));
  if (!prefix || !code.startsWith(prefix) || code.length !== prefix.length + itemCodeLength + valueLength + 1) return null;
  if (!isValidEan13(code)) return null;
  const itemCode = code.slice(prefix.length, prefix.length + itemCodeLength);
  const rawValue = code.slice(prefix.length + itemCodeLength, -1);
  const integerValue = Number(rawValue);
  if (!itemCode || !Number.isFinite(integerValue)) return null;
  const mode = settings.scaleValueMode === "price" ? "price" : "weight";
  return { itemCode, value: integerValue / Math.pow(10, decimals), mode, rawValue };
}
