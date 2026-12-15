export function normalizeEmail(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

export function isValidEmail(value: unknown): boolean {
  const email = normalizeEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function passwordValidationError(password: unknown, confirmation?: unknown): string | null {
  const value = String(password || "");
  if (value.length < 10 || value.length > 256) return "كلمة المرور يجب أن تكون بين 10 و256 حرفًا.";
  if (confirmation !== undefined && value !== String(confirmation)) return "تأكيد كلمة المرور غير مطابق.";
  return null;
}

export function isUnexpiredAction(expiresAt: unknown, now = Date.now()): boolean {
  const expiry = expiresAt instanceof Date ? expiresAt.getTime() : new Date(String(expiresAt || "")).getTime();
  return Number.isFinite(expiry) && expiry > now;
}

export function buildAuthActionUrl(origin: string, path: string, token: string): string {
  const base = new URL(origin);
  if (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname))) {
    throw new Error("An HTTPS application URL is required.");
  }
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Invalid authentication action path.");
  const target = new URL(path, base.origin);
  target.searchParams.set("token", token);
  return target.toString();
}
