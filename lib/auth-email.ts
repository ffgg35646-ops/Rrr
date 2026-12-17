import nodemailer from "nodemailer";
import type { Document } from "mongodb";
import { buildAuthActionUrl } from "@/lib/auth-flow";
import { getDb } from "@/lib/mongodb";
import { decryptEmailSecret } from "@/lib/email-settings";

function escapeHtml(value: string): string {
  const replacements: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, character => replacements[character] || character);
}

export function applicationOrigin(): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "";
  if (!configured) throw new Error("Application URL is not configured.");
  const candidate = /^https?:\/\//i.test(configured) ? configured : "https://" + configured;
  const parsed = new URL(candidate);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname))) throw new Error("Application URL must use HTTPS.");
  return parsed.origin;
}

async function getGmailCredentials() {
  const settings = await (await getDb()).collection<Document & { _id: string; gmail?: { user?: string; encryptedAppPassword?: string } }>("owner_admin_settings").findOne(
    { _id: "owner-global" },
    { projection: { "gmail.user": 1, "gmail.encryptedAppPassword": 1 } }
  );
  const user = typeof settings?.gmail?.user === "string" ? settings.gmail.user : "";
  const encrypted = typeof settings?.gmail?.encryptedAppPassword === "string" ? settings.gmail.encryptedAppPassword : "";
  if (!user || !encrypted) throw new Error("إعدادات Gmail غير مكتملة في قاعدة البيانات. افتح لوحة المالك ثم إعدادات Gmail واحفظ البريد وApp Password.");
  const password = await decryptEmailSecret(encrypted);
  return { user, password };
}

export async function sendAuthEmail(input: {
  to: string; subject: string; heading: string; message: string; actionLabel: string; actionPath: string; token: string; expiryLabel: string;
}): Promise<void> {
  const { user, password } = await getGmailCredentials();
  const actionUrl = buildAuthActionUrl(applicationOrigin(), input.actionPath, input.token);
  const transporter = nodemailer.createTransport({ service: "gmail", auth: { user, pass: password } });
  const heading = escapeHtml(input.heading), message = escapeHtml(input.message), label = escapeHtml(input.actionLabel), expiry = escapeHtml(input.expiryLabel);
  await transporter.sendMail({
    from: { name: "السيستم", address: user }, to: input.to, subject: input.subject,
    text: input.heading + "\n\n" + input.message + "\n\n" + label + ": " + actionUrl + "\n\n" + expiry,
    html: `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;padding:32px;background:#f6f1ff;font-family:Arial,Tahoma,sans-serif;color:#281747"><main style="max-width:560px;margin:auto;padding:32px;background:#fff;border:1px solid #e5d8fb;border-radius:18px;box-shadow:0 12px 36px rgba(91,45,145,.08)"><div style="font-size:13px;font-weight:700;color:#6d28d9">السيستم · إدارة الأعمال</div><h1 style="font-size:24px;margin:18px 0 10px">${heading}</h1><p style="font-size:15px;line-height:1.9;color:#5d5272">${message}</p><p style="margin:28px 0"><a href="${actionUrl}" style="display:inline-block;padding:13px 22px;border-radius:10px;background:#6d28d9;color:#fff;text-decoration:none;font-weight:700">${label}</a></p><p style="font-size:12px;line-height:1.8;color:#796c8e">${expiry}</p><p style="font-size:11px;color:#a397b5">إذا لم تطلب هذه العملية، يمكنك تجاهل الرسالة.</p></main></body></html>`
  });
}
