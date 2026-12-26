/**
 * Single source of truth for the licensing API host.
 * The production licensing API is hosted by the RRR web application.
 * Hosted web uses same-origin routes; portable Windows uses this HTTPS host.
 */
export const LICENSE_SERVER_BASE_URL =
  (process.env.NEXT_PUBLIC_LICENSE_SERVER_URL || "https://rrr-opal-eight.vercel.app")
    .trim()
    .replace(/\/+$/, "");

export function apiUrl(path: `/api/${string}`) {
  if (typeof window !== "undefined" &&
      (window.location.protocol === "http:" || window.location.protocol === "https:")) {
    return path;
  }
  if (!LICENSE_SERVER_BASE_URL || LICENSE_SERVER_BASE_URL.includes("YOUR-LICENSE-SERVER-DOMAIN")) {
    throw new Error("اتصال خدمات الموقع لم يُجهّز بعد. أضف رابط خادم الموقع في lib/license-server.ts ثم أعد بناء البرنامج.");
  }
  return LICENSE_SERVER_BASE_URL + path;
}

export function licenseApiUrl(path: "/api/license/check" | "/api/license/redeem") {
  return apiUrl(path);
}
