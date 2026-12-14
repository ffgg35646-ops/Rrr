import nodemailer from "nodemailer";
import { buildAuthActionUrl } from "@/lib/auth-flow";

function escapeHtml(value: string): string {
  const replacements: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  };
  return value.replace(/[&<>"']/g, (character) => replacements[character] || character);
}

export function applicationOrigin(): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "";
  if (!configured) throw new Error("Application URL is not configured.");
  const candidate = /^https?:\/\//i.test(configured) ? configured : "https://" + configured;
  const parsed = new URL(candidate);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname))) {
    throw new Error("Application URL must use HTTPS.");
  }
  return parsed.origin;
}

export async function sendAuthEmail(input: {
  to: string;
  subject: string;
  heading: string;
  message: string;
  actionLabel: string;
  actionPath: string;
  token: string;
  expiryLabel: string;
}): Promise<void> {
  const gmailUser = process.env.GMAIL_USER;
  const appPassword = process.env.GMAIL_APP_PASSWORD;
  if (!gmailUser || !appPassword) throw new Error("Personal Gmail delivery is not configured.");
  const actionUrl = buildAuthActionUrl(applicationOrigin(), input.actionPath, input.token);
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: gmailUser, pass: appPassword.replace(/\s+/g, "") }
  });
  const heading = escapeHtml(input.heading);
  const message = escapeHtml(input.message);
  const label = escapeHtml(input.actionLabel);
  const expiry = escapeHtml(input.expiryLabel);
  await transporter.sendMail({
    from: { name: "السيستم", address: gmailUser },
    to: input.to,
    subject: input.subject,
    text: input.heading + "\n\n" + input.message + "\n\n" + label + ": " + actionUrl + "\n\n" + expiry,
    html: `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;padding:32px;background:#f4f7fb;font-family:Arial,Tahoma,sans-serif;color:#172b45"><main style="max-width:560px;margin:auto;padding:32px;background:#fff;border:1px solid #dce5ef;border-radius:18px"><div style="font-size:13px;font-weight:700;color:#9b7626">السيستم · إدارة الأعمال</div><h1 style="font-size:24px;margin:18px 0 10px">${heading}</h1><p style="font-size:15px;line-height:1.9;color:#52627a">${message}</p><p style="margin:28px 0"><a href="${actionUrl}" style="display:inline-block;padding:13px 22px;border-radius:10px;background:#173653;color:#fff;text-decoration:none;font-weight:700">${label}</a></p><p style="font-size:12px;line-height:1.8;color:#738196">${expiry}</p><p style="font-size:11px;color:#98a3b2">إذا لم تطلب هذه العملية، يمكنك تجاهل الرسالة.</p></main></body></html>`
  });
}
