export function getUserFacingError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (!message) return fallback;
  if (/(mongo|mongodb|database|db\\s|server|internal server|network|fetch failed|timeout|timed out|econn|enotfound|writeconflict|transienttransaction|unknowntransactioncommitresult|authentication failed|unsupported state|unable to authenticate|duplicate key|server selection|\\b50[0-4]\\b)/i.test(message)) {
    return "تعذر إتمام العملية الآن، يمكنك التجربة لاحقًا.";
  }
  return message;
}
