import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { isValidEmail, normalizeEmail } from "@/lib/auth-flow";
import { sendAuthEmail } from "@/lib/auth-email";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { email?: string };
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) return NextResponse.json({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, { status: 400 });

    const retryAfter = await rateLimitExceeded([
      { scope: "auth-resend-ip", identity: requestIp(request), limit: 8, windowMs: 60 * 60 * 1000 },
      { scope: "auth-resend-email", identity: email, limit: 3, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json({ error: "تم تجاوز عدد محاولات إعادة الإرسال. حاول لاحقًا." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

    const db = await getDb();
    const users = db.collection("users");
    const user = await users.findOne({ email, emailVerified: { $ne: true }, active: { $ne: false } });
    if (user) {
      const token = newSecret(32);
      await users.updateOne({ _id: user._id, emailVerified: { $ne: true }, active: { $ne: false } }, { $set: {
        emailVerificationHash: hashSecret(token),
        emailVerificationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
      } });
      try {
        await sendAuthEmail({
          to: email, subject: "تأكيد البريد الإلكتروني - السيستم",
          heading: "تأكيد البريد الإلكتروني",
          message: "استخدم الرابط التالي لتأكيد بريدك الإلكتروني وتفعيل حسابك.",
          actionLabel: "تأكيد الحساب", actionPath: "/verify-email", token,
          expiryLabel: "الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة."
        });
      } catch (error) {
        console.error("[auth/resend-verification] Email delivery failed", error);
        return NextResponse.json({ ok: true, message: "إذا كان البريد مرتبطًا بحساب غير مؤكد، فسيصلك رابط تأكيد جديد." });
      }
    }
    return NextResponse.json({ ok: true, message: "إذا كان البريد مرتبطًا بحساب غير مؤكد، فسيصلك رابط تأكيد جديد." });
  } catch (error) {
    console.error("[auth/resend-verification] Request failed", error);
    return NextResponse.json({ error: "تعذر تنفيذ الطلب الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
