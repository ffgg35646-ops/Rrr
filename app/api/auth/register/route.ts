import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

async function sendVerification(email: string, token: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) throw new Error("إعداد البريد غير مكتمل على الخادم: أضف RESEND_API_KEY و EMAIL_FROM.");
  const origin = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (!origin) throw new Error("أضف APP_URL إلى إعدادات الخادم لإرسال رابط التأكيد.");
  const verifyUrl = origin + "/api/auth/verify?token=" + encodeURIComponent(token);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from, to: [email], subject: "تأكيد البريد الإلكتروني - RRR",
      html: "<div dir=\"rtl\" style=\"font-family:Arial,sans-serif\"><h2>تأكيد البريد الإلكتروني</h2><p>اضغط على الرابط التالي لتفعيل حساب RRR:</p><p><a href=\"" + verifyUrl + "\">تأكيد البريد الإلكتروني</a></p><p>الرابط صالح لمدة 30 دقيقة ويستخدم مرة واحدة.</p></div>"
    })
  });
  if (!response.ok) throw new Error("تعذر إرسال رسالة التأكيد. تحقق من إعداد خدمة البريد.");
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { username?: string; email?: string; password?: string; accountId?: string; storeId?: string };
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const accountId = randomUUID();
    const proposedStoreId = randomUUID();
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 256) {
      return NextResponse.json({ error: "أدخل اسم مستخدم من 3 إلى 40 حرفًا، وبريدًا صحيحًا، وكلمة مرور من 8 أحرف على الأقل." }, { status: 400 });
    }
    const retryAfter = await rateLimitExceeded([
      { scope: "auth-register-ip", identity: requestIp(request), limit: 8, windowMs: 60 * 60 * 1000 },
      { scope: "auth-register-email", identity: email, limit: 3, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json({ error: "تم تجاوز عدد محاولات إنشاء الحساب أو إعادة إرسال التأكيد. حاول لاحقًا." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

    const db = await getDb();
    const users = db.collection("users");
    await users.createIndex({ username: 1 }, { unique: true });
    await users.createIndex({ email: 1 }, { unique: true, sparse: true });
    let user = await users.findOne({ $or: [{ username }, { email }] });
    if (user) {
      if (user.username !== username || String(user.email || "").toLowerCase() !== email || !user.salt || !user.passwordHash) {
        return NextResponse.json({ error: "اسم المستخدم أو البريد مستخدم بالفعل بحساب مختلف." }, { status: 409 });
      }
      const candidate = await makePasswordHash(password, user.salt);
      if (candidate !== user.passwordHash) return NextResponse.json({ error: "هذا الحساب موجود بالفعل، لكن كلمة المرور لا تطابقه." }, { status: 409 });
      if (user.emailVerified === true) {
        const id = String(user._id);
        const token = createSession({ id, username: user.username, role: user.role || "owner", accountId: user.accountId, storeId: user.storeId, legacyOwner: user.legacyOwner });
        return NextResponse.json({ token, user: { id, username: user.username, email: user.email, role: user.role || "owner", accountId: user.accountId, storeId: user.storeId }, offlineCredential: { salt: user.salt, hash: user.passwordHash } });
      }
    } else {
      const salt = newPasswordSalt();
      const passwordHash = await makePasswordHash(password, salt);
      const created = { username, email, salt, passwordHash, accountId, storeId: proposedStoreId, role: "owner", emailVerified: false, createdAt: new Date() };
      const result = await users.insertOne(created);
      user = { ...created, _id: result.insertedId };
    }
    const verificationToken = newSecret(32);
    await users.updateOne({ _id: user._id }, { $set: {
      emailVerified: false, emailVerificationHash: hashSecret(verificationToken),
      emailVerificationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
    } });
    await sendVerification(email, verificationToken);
    return NextResponse.json({ verificationRequired: true, message: "أرسلنا رابط تأكيد إلى بريدك الإلكتروني. افتح الرسالة لتفعيل الحساب." }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر إنشاء الحساب.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
