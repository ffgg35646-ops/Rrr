import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

async function sendVerification(email: string, token: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) throw new Error("Email delivery is not configured.");
  const configuredOrigin =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL;
  if (!configuredOrigin) throw new Error("Application URL is not configured.");
  const origin = (/^https?:\/\//i.test(configuredOrigin) ? configuredOrigin : "https://" + configuredOrigin).replace(/\/$/, "");
  let verifyUrl: string;
  try {
    verifyUrl = new URL("/api/auth/verify?token=" + encodeURIComponent(token), origin).toString();
  } catch {
    throw new Error("Application URL is invalid.");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from, to: [email], subject: "تأكيد البريد الإلكتروني - السيستم",
      html: "<div dir=\"rtl\" style=\"font-family:Arial,sans-serif\"><h2>تأكيد البريد الإلكتروني</h2><p>اضغط على الرابط التالي لتفعيل حسابك:</p><p><a href=\"" + verifyUrl + "\">تأكيد البريد الإلكتروني</a></p><p>الرابط صالح لمدة 30 دقيقة ويستخدم مرة واحدة.</p></div>"
    })
  });
  if (!response.ok) throw new Error("Email verification delivery failed.");
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      fullName?: string; username?: string; email?: string; phone?: string;
      password?: string; confirmPassword?: string; deviceId?: string;
    };
    const fullName = String(body.fullName || "").trim().replace(/\s+/g, " ");
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");
    const phoneDigits = phone.replace(/\D/g, "");

    if (fullName.length < 2 || fullName.length > 120) return NextResponse.json({ error: "اكتب الاسم بالكامل بشكل صحيح." }, { status: 400 });
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) return NextResponse.json({ error: "اسم المستخدم يجب أن يكون من 3 إلى 40 حرفًا إنجليزيًا أو رقمًا." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return NextResponse.json({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, { status: 400 });
    if (!/^[+\d\s()-]{7,24}$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) return NextResponse.json({ error: "اكتب رقم هاتف صحيحًا." }, { status: 400 });
    if (password.length < 8 || password.length > 256) return NextResponse.json({ error: "كلمة المرور يجب ألا تقل عن 8 أحرف." }, { status: 400 });
    if (password !== confirmPassword) return NextResponse.json({ error: "تأكيد كلمة المرور غير مطابق." }, { status: 400 });

    const db = await getDb();
    const users = db.collection("users");
    await users.createIndex({ username: 1 }, { unique: true });
    await users.createIndex({ email: 1 }, { unique: true, sparse: true });
    let user = await users.findOne({ $or: [{ username }, { email }] });

    if (user) {
      if (user.username !== username || String(user.email || "").toLowerCase() !== email || !user.salt || !user.passwordHash) {
        return NextResponse.json({ error: "اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل." }, { status: 409 });
      }
      const candidate = await makePasswordHash(password, user.salt);
      if (candidate !== user.passwordHash) return NextResponse.json({ error: "هذا الحساب موجود بالفعل، لكن كلمة المرور لا تطابقه." }, { status: 409 });
      if (user.emailVerified === true) {
        const id = String(user._id);
        const deviceId = String(body.deviceId || "").slice(0, 120);
        const token = createSession({ id, username: user.username, accountId: user.accountId, storeId: user.storeId, legacyOwner: user.legacyOwner, deviceId });
        return NextResponse.json({
          token,
          user: { id, username: user.username, fullName: user.fullName || fullName, phone: user.phone || phone, email: user.email, role: user.role || "owner", accountId: user.accountId, storeId: user.storeId },
          offlineCredential: { salt: user.salt, hash: user.passwordHash }
        });
      }
      await users.updateOne({ _id: user._id }, { $set: { fullName, phone } });
      user = { ...user, fullName, phone };
    } else {
      const salt = newPasswordSalt();
      const passwordHash = await makePasswordHash(password, salt);
      const created = { fullName, username, email, phone, salt, passwordHash, accountId: randomUUID(), storeId: randomUUID(), role: "owner", emailVerified: false, createdAt: new Date() };
      const result = await users.insertOne(created);
      user = { ...created, _id: result.insertedId };
    }

    const verificationToken = newSecret(32);
    await users.updateOne({ _id: user._id }, { $set: {
      emailVerified: false,
      emailVerificationHash: hashSecret(verificationToken),
      emailVerificationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
    } });
    await sendVerification(email, verificationToken);
    return NextResponse.json({ verificationRequired: true, message: "تم إنشاء الحساب. أرسلنا رابط تأكيد إلى بريدك الإلكتروني." }, { status: 202 });
  } catch (error) {
    console.error("[auth/register] Account registration failure", error);
    return NextResponse.json({ error: "تعذر إنشاء الحساب الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
