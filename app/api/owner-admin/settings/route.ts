import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";
import { encryptEmailSecret } from "@/lib/email-settings";
import nodemailer from "nodemailer";
import { decryptEmailSecret } from "@/lib/email-settings";
import { normalisePlatformCatalog, type PlatformCatalog } from "@/lib/platform-catalog";

export const runtime = "nodejs";
const SETTINGS_ID = "owner-global";
type Settings = Document & { _id: string; whatsapp?: string; facebookUrl?: string; systemCatalog?: PlatformCatalog; trialDuration?: { value: number; unit: "hours" | "days" }; gmail?: { user?: string; encryptedAppPassword?: string }; updatedAt?: Date };

async function settingsCollection() {
  return (await getDb()).collection<Settings>("owner_admin_settings");
}

export async function GET(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const record = await (await settingsCollection()).findOne({ _id: SETTINGS_ID });
    return NextResponse.json({
      whatsapp: String(record?.whatsapp || ""),
      facebookUrl: String(record?.facebookUrl || ""),
      systemCatalog: normalisePlatformCatalog(record?.systemCatalog),
      trialDuration: record?.trialDuration || { value: 1000, unit: "days" },
      gmailUser: String(record?.gmail?.user || ""),
      gmailConfigured: Boolean(record?.gmail?.user && record?.gmail?.encryptedAppPassword)
    });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل إعدادات لوحة المالك حاليًا." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const body = await request.json() as { whatsapp?: string; facebookUrl?: string; systemCatalog?: unknown; trialDuration?: { value?: number; unit?: string }; gmailUser?: string; gmailAppPassword?: string };
    const whatsapp = body.whatsapp === undefined ? undefined : String(body.whatsapp || "").replace(/[^0-9]/g, "");
    const facebookUrl = body.facebookUrl === undefined ? undefined : String(body.facebookUrl || "").trim();
    if (facebookUrl) {
      try {
        const url = new URL(facebookUrl);
        if (url.protocol !== "https:" || !["facebook.com", "www.facebook.com", "m.facebook.com", "fb.me"].includes(url.hostname.toLowerCase())) throw new Error();
      } catch {
        return NextResponse.json({ error: "أدخل رابط صفحة فيسبوك صحيحًا يبدأ بـ https." }, { status: 400 });
      }
    }
    if (whatsapp && (whatsapp.length < 8 || whatsapp.length > 15)) return NextResponse.json({ error: "أدخل رقم واتساب مع مفتاح الدولة، من 8 إلى 15 رقمًا." }, { status: 400 });
    let trialDuration: { value: number; unit: "hours" | "days" } | undefined;
    if (body.trialDuration !== undefined) {
      const value = Number(body.trialDuration.value);
      const unit = body.trialDuration.unit;
      if (!Number.isSafeInteger(value) || value < 1 || value > 876000 || (unit !== "hours" && unit !== "days")) return NextResponse.json({ error: "مدة التجربة يجب أن تكون رقمًا صحيحًا من 1 إلى 876000، والوحدة ساعات أو أيام." }, { status: 400 });
      trialDuration = { value, unit };
    }
    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (whatsapp !== undefined) update.whatsapp = whatsapp;
    if (facebookUrl !== undefined) update.facebookUrl = facebookUrl;
    if (body.systemCatalog !== undefined) {
      update.systemCatalog = normalisePlatformCatalog(body.systemCatalog);
    }
    if (trialDuration) update.trialDuration = trialDuration;
    if (body.gmailUser !== undefined || body.gmailAppPassword !== undefined) {
      const gmailUser = String(body.gmailUser || "").trim();
      const password = String(body.gmailAppPassword || "").replace(/\s+/g, "");
      const existing = await (await settingsCollection()).findOne({ _id: SETTINGS_ID }, { projection: { gmail: 1 } });
      const current = existing?.gmail || {};
      if (gmailUser && !/^[^\s@]+@gmail\.com$/i.test(gmailUser)) return NextResponse.json({ error: "أدخل عنوان Gmail صحيحًا." }, { status: 400 });
      if (password && password.length !== 16) return NextResponse.json({ error: "كلمة مرور التطبيقات من Google يجب أن تتكون من 16 حرفًا." }, { status: 400 });
      const nextPassword = password ? await encryptEmailSecret(password) : current.encryptedAppPassword;
      if (gmailUser && !nextPassword) return NextResponse.json({ error: "أدخل App Password لحفظ إعدادات Gmail لأول مرة." }, { status: 400 });
      update.gmail = gmailUser ? { user: gmailUser, ...(nextPassword ? { encryptedAppPassword: nextPassword } : {}) } : current;
    }
    await (await settingsCollection()).updateOne({ _id: SETTINGS_ID }, { $set: update }, { upsert: true });
    return NextResponse.json({ ok: true, ...(whatsapp !== undefined ? { whatsapp } : {}), ...(facebookUrl !== undefined ? { facebookUrl } : {}), ...(trialDuration ? { trialDuration } : {}), ...(body.gmailUser !== undefined || body.gmailAppPassword !== undefined ? { gmailUser: String((update.gmail as {user?:string})?.user || ""), gmailConfigured: Boolean((update.gmail as {encryptedAppPassword?:string})?.encryptedAppPassword) } : {}) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر حفظ الإعدادات حاليًا." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const record = await (await settingsCollection()).findOne({ _id: SETTINGS_ID });
    const user = record?.gmail?.user;
    const encrypted = record?.gmail?.encryptedAppPassword;
    if (!user || !encrypted) return NextResponse.json({ error: "احفظ بريد Gmail وApp Password أولًا." }, { status: 400 });
    const transporter = nodemailer.createTransport({ service: "gmail", auth: { user, pass: await decryptEmailSecret(encrypted) } });
    await transporter.verify();
    return NextResponse.json({ ok: true, message: "اتصال Gmail ناجح وجاهز لإرسال الرسائل." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "فشل اختبار اتصال Gmail." }, { status: 502 });
  }
}
