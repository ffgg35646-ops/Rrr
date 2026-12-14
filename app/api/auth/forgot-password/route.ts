import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { isValidEmail, normalizeEmail } from "@/lib/auth-flow";
import { sendAuthEmail } from "@/lib/auth-email";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
const genericMessage = "إذا كان البريد مسجلًا ومؤكدًا، فستصلك رسالة تحتوي على خطوات إعادة تعيين كلمة المرور.";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { email?: string };
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) return NextResponse.json({ error: "اكتب بريدًا إلكترونيًا صحيحًا." }, { status: 400 });

    const retryAfter = await rateLimitExceeded([
      { scope: "auth-forgot-ip", identity: requestIp(request), limit: 8, windowMs: 60 * 60 * 1000 },
      { scope: "auth-forgot-email", identity: email, limit: 3, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json({ error: "تم تجاوز عدد محاولات الاستعادة. حاول لاحقًا." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

    const db = await getDb();
    const users = db.collection("users");
    const user = await users.findOne({ email, emailVerified: true, active: { $ne: false } });
    if (user) {
      const token = newSecret(32);
      await users.updateOne({ _id: user._id, emailVerified: true, active: { $ne: false } }, { $set: {
        passwordResetHash: hashSecret(token),
        passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
      } });
      try {
        await sendAuthEmail({
          to: email, subject: "إعادة تعيين كلمة المرور - السيستم",
          heading: "إعادة تعيين كلمة المرور",
          message: "وصلنا طلبًا لإعادة تعيين كلمة مرور حسابك. استخدم الزر التالي لإنشاء كلمة مرور جديدة.",
          actionLabel: "تعيين كلمة مرور جديدة", actionPath: "/reset-password", token,
          expiryLabel: "الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة."
        });
      } catch (error) {
        console.error("[auth/forgot-password] Email delivery failed", error);
        return NextResponse.json({ error: "تعذر إرسال الرسالة الآن. تحقق من إعداد Gmail وحاول لاحقًا." }, { status: 503 });
      }
    }
    return NextResponse.json({ ok: true, message: genericMessage });
  } catch (error) {
    console.error("[auth/forgot-password] Request failed", error);
    return NextResponse.json({ error: "تعذر تنفيذ الطلب الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
