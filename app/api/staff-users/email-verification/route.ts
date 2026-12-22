import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { isValidEmail, normalizeEmail } from "@/lib/auth-flow";
import { sendAuthEmail } from "@/lib/auth-email";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

async function ownerAccess(request: Request) {
  const session = verifySession(bearerToken(request));
  if (!session?.storeId || !session.accountId || !ObjectId.isValid(session.sub)) return { error: "انتهت جلسة الدخول.", status: 401 as const };
  const db = await getDb();
  const actor = await db.collection("users").findOne({ _id: new ObjectId(session.sub), accountId: session.accountId, storeId: session.storeId });
  const role = String(actor?.role || "").trim().toLowerCase();
  if (actor?.active === false || !(session.legacyOwner || actor && ["owner", "admin"].includes(role))) {
    return { error: "هذه العملية متاحة لمدير المنشأة فقط.", status: 403 as const };
  }
  return { db, session };
}

export async function GET(request: Request) {
  try {
    const access = await ownerAccess(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const userId = new URL(request.url).searchParams.get("userId") || "";
    if (!userId || userId.length > 120) return NextResponse.json({ error: "معرّف المستخدم غير صالح." }, { status: 400 });
    const user = await access.db.collection("users").findOne({ accountId: access.session.accountId, storeId: access.session.storeId, shopUserId: userId });
    return NextResponse.json({ email: String(user?.email || ""), verified: user?.emailVerified === true });
  } catch (error) {
    console.error("[staff-users/email-verification] status failed", error);
    return NextResponse.json({ error: "تعذر التحقق من حالة البريد الآن." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await ownerAccess(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = await request.json().catch(() => ({})) as { userId?: string; username?: string; email?: string };
    const userId = String(body.userId || "").trim();
    const username = String(body.username || "").trim();
    const email = normalizeEmail(body.email);
    if (!userId || userId.length > 120 || username.length < 2 || username.length > 80 || !isValidEmail(email)) {
      return NextResponse.json({ error: "اكتب اسم المستخدم وبريدًا إلكترونيًا صحيحًا." }, { status: 400 });
    }
    const retryAfter = await rateLimitExceeded([
      { scope: "staff-email-verify-account", identity: String(access.session.accountId), limit: 20, windowMs: 60 * 60 * 1000 },
      { scope: "staff-email-verify-ip", identity: requestIp(request), limit: 30, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json({ error: "تجاوزت عدد محاولات إرسال روابط التوثيق. حاول لاحقًا." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

    const users = access.db.collection("users");
    const existing = await users.findOne({ accountId: access.session.accountId, storeId: access.session.storeId, shopUserId: userId });
    if (existing && ["owner", "admin"].includes(String(existing.role || "").trim().toLowerCase())) {
      return NextResponse.json({ error: "لا يمكن تغيير بريد حساب الإدارة من شاشة المستخدمين." }, { status: 409 });
    }
    if (existing?.emailVerified === true && String(existing.email || "").trim().toLowerCase() === email) {
      return NextResponse.json({ sent: false, verified: true, email, message: "البريد الإلكتروني موثق بالفعل." });
    }
    const emailOwner = await users.findOne({
      $expr: { $eq: [{ $toLower: "$email" }, email] },
      ...(existing?._id ? { _id: { $ne: existing._id } } : {})
    });
    if (emailOwner) return NextResponse.json({ error: "هذا البريد مرتبط بحساب آخر ولا يمكن استخدامه هنا." }, { status: 409 });

    const token = newSecret(32);
    const now = new Date();
    const update = {
      shopUserId: userId,
      accountId: access.session.accountId,
      storeId: access.session.storeId,
      username,
      email,
      emailVerified: false,
      active: false,
      emailVerificationHash: hashSecret(token),
      emailVerificationExpiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      updatedAt: now,
      ...(!existing ? { role: "pending-staff-verification", createdAt: now } : {})
    };
    if (existing) await users.updateOne({ _id: existing._id, accountId: access.session.accountId, storeId: access.session.storeId }, { $set: update });
    else await users.insertOne(update);
    try {
      await sendAuthEmail({
        to: email,
        subject: "تأكيد بريد مستخدم السيستم",
        heading: "تأكيد بريد المستخدم",
        message: "استخدم الرابط التالي لتأكيد البريد الإلكتروني قبل مزامنة حساب المستخدم.",
        actionLabel: "تأكيد البريد الإلكتروني",
        actionPath: "/verify-email",
        token,
        expiryLabel: "الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة."
      });
    } catch (error) {
      console.error("[staff-users/email-verification] email delivery failed", error);
      return NextResponse.json({ error: "تعذر إرسال رابط التأكيد. راجع إعدادات البريد وحاول مرة أخرى." }, { status: 503 });
    }
    return NextResponse.json({ sent: true, verified: false, email, message: "تم إرسال رابط تأكيد البريد. افتح الرسالة وأكّد البريد ثم حدّث الحالة هنا." });
  } catch (error) {
    console.error("[staff-users/email-verification] request failed", error);
    return NextResponse.json({ error: "تعذر إرسال رابط تأكيد البريد الآن." }, { status: 503 });
  }
}
