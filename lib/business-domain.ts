/** Stable, storage-safe key for activity-scoped sales, offers, shipments and capital. */
export function getBusinessDomainSourceKey(domainKey: unknown, domainName?: unknown): string {
  const key = String(domainKey || "").trim();
  if (!key) return "";
  if (key !== "custom") return key;
  const name = String(domainName || "").trim().toLocaleLowerCase();
  if (!name) return "custom-default";
  let hash = 2166136261;
  for (const character of name) {
    hash ^= character.codePointAt(0) || 0;
    hash = Math.imul(hash, 16777619);
  }
  return "custom-" + (hash >>> 0).toString(36);
}
