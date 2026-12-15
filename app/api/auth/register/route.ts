import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { isValidEmail, normalizeEmail, passwordValidationError } from "@/lib/auth-flow";
import { sendAuthEmail } from "@/lib/auth-email";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as {
      fullName?: string; username?: string; email?: string; phone?: string;
      password?: string; confirmPassword?: string; deviceId?: string;
    };
    const fullName = String(body.fullName || "").trim().replace(/\s+/g, " ");
    const username = String(body.username || "").trim();
    const email = normalizeEmail(body.email);
    const phone = String(body.phone || "").trim();
    const password = String(body.password || "");
    const phoneDigits = phone.replace(/\D/g, "");

    if (fullName.length < 2 || fullName.length > 120) return NextResponse.json({ error: "اكتب الاسم بالكامل بشكل صحيح." }, { status: 400 });
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) return NextResponse.json({ error: "اسم المستخدم يجب أن يكون من 3 إلى 40 حرفًا إنجليزيًا أو رقمًا." }, { status: 400 });
    if (!isValidEmail(email)) return NextResponse.json({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, { status: 400 });
    if (!/^[+\d\s()-]{7,24}$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) return NextResponse.json({ error: "اكتب رقم هاتف صحيحًا." }, { status: 400 });
    const passwordError = passwordValidationError(password, body.confirmPassword);
    if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

    const retryAfter = await rateLimitExceeded([
      { scope: "auth-register-ip", identity: requestIp(request), limit: 8, windowMs: 60 * 60 * 1000 },
      { scope: "auth-register-email", identity: email, limit: 3, windowMs: 60 * 60 * 1000 },
      { scope: "auth-register-username", identity: username, limit: 5, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json(
      { error: "تم تجاوز عدد محاولات إنشاء الحساب أو إعادة إرسال التأكيد. حاول لاحقًا." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );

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
      if (user.active === false) {
        return NextResponse.json({ error: "تم إيقاف هذا الحساب. تواصل مع مدير المؤسسة." }, { status: 403 });
      }
      if (user.emailVerified === true) {
        const accountId = String(user.accountId || randomUUID());
        const storeId = String(user.storeId || randomUUID());
        if (!user.accountId || !user.storeId) {
          await users.updateOne({ _id: user._id }, { $set: { accountId, storeId, legacyOwner: true } });
          user = { ...user, accountId, storeId, legacyOwner: true };
        }
        const id = String(user._id);
        const deviceId = String(body.deviceId || "").slice(0, 120);
        const token = createSession({ id, username: user.username, accountId, storeId, legacyOwner: user.legacyOwner, deviceId });
        return NextResponse.json({
          token,
          user: { id, username, fullName: user.fullName || fullName, phone: user.phone || phone, email, role: user.role || "owner", accountId: user.accountId, storeId: user.storeId, businessDomainKey: String(user.businessDomainKey || ""), businessDomainName: String(user.businessDomainName || "") },
          offlineCredential: { salt: user.salt, hash: user.passwordHash }
        });
      }
      await users.updateOne({ _id: user._id, emailVerified: { $ne: true } }, { $set: { fullName, phone } });
      user = { ...user, fullName, phone };
    } else {
      const salt = newPasswordSalt();
      const passwordHash = await makePasswordHash(password, salt);
      const created = {
        fullName, username, email, phone, salt, passwordHash,
        accountId: randomUUID(), storeId: randomUUID(), role: "owner",
        emailVerified: false, createdAt: new Date()
      };
      const result = await users.insertOne(created);
      user = { ...created, _id: result.insertedId };
    }

    const verificationToken = newSecret(32);
    await users.updateOne({ _id: user._id, emailVerified: { $ne: true } }, { $set: {
      emailVerified: false,
      emailVerificationHash: hashSecret(verificationToken),
      emailVerificationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
    } });

    try {
      await sendAuthEmail({
        to: email, subject: "تأكيد البريد الإلكتروني - السيستم",
        heading: "أهلًا بك في السيستم",
        message: "تم إنشاء حسابك. أكّد ملكية بريدك الإلكتروني لتفعيل الحساب وبدء استخدام النظام.",
        actionLabel: "تأكيد الحساب", actionPath: "/verify-email", token: verificationToken,
        expiryLabel: "رابط التأكيد صالح لمدة 30 دقيقة ويُستخدم مرة واحدة."
      });
      return NextResponse.json({
        verificationRequired: true,
        message: "تم إنشاء الحساب وإرسال رابط التأكيد إلى بريدك الإلكتروني."
      }, { status: 202 });
    } catch (error) {
      console.error("[auth/register] Verification email delivery failed", error);
      return NextResponse.json({
        verificationRequired: true,
        deliveryPending: true,
        message: "تم حفظ الحساب، لكن تعذر إرسال رسالة التأكيد الآن. استخدم زر إعادة إرسال الرسالة بعد مراجعة إعداد Gmail."
      }, { status: 202 });
    }
  } catch (error) {
    console.error("[auth/register] Account registration failure", error);
    const duplicate = error instanceof Error && /duplicate key/i.test(error.message);
    return NextResponse.json(
      { error: duplicate ? "اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل." : "تعذر إنشاء الحساب الآن، يمكنك المحاولة لاحقًا." },
      { status: duplicate ? 409 : 503 }
    );
  }
}
