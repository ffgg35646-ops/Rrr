import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { hashSecret } from "@/lib/device-sync-auth";
import { passwordValidationError } from "@/lib/auth-flow";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { token?: string; password?: string; confirmPassword?: string };
    const token = String(body.token || "");
    const password = String(body.password || "");
    const validation = passwordValidationError(password, body.confirmPassword);
    if (validation) return NextResponse.json({ error: validation }, { status: 400 });
    if (token.length < 32 || token.length > 200) return NextResponse.json({ error: "رابط إعادة التعيين غير صالح أو منتهي الصلاحية." }, { status: 400 });

    const retryAfter = await rateLimitExceeded([
      { scope: "auth-reset-ip", identity: requestIp(request), limit: 12, windowMs: 60 * 60 * 1000 },
      { scope: "auth-reset-token", identity: hashSecret(token), limit: 5, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json({ error: "محاولات كثيرة. افتح رابطًا جديدًا من رسالة الاستعادة." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

    const db = await getDb();
    const users = db.collection("users");
    const user = await users.findOne({
      passwordResetHash: hashSecret(token),
      passwordResetExpiresAt: { $gt: new Date() },
      emailVerified: true,
      active: { $ne: false }
    });
    if (!user) return NextResponse.json({ error: "رابط إعادة التعيين غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا." }, { status: 400 });

    const salt = newPasswordSalt();
    const passwordHash = await makePasswordHash(password, salt);
    const result = await users.updateOne({
      _id: user._id,
      passwordResetHash: hashSecret(token),
      passwordResetExpiresAt: { $gt: new Date() }
    }, {
      $set: { salt, passwordHash, passwordChangedAt: new Date() },
      $unset: { passwordResetHash: "", passwordResetExpiresAt: "", emailVerificationHash: "", emailVerificationExpiresAt: "" },
      $inc: { sessionVersion: 1 }
    });
    if (result.modifiedCount !== 1) return NextResponse.json({ error: "انتهت صلاحية الرابط أو تم استخدامه بالفعل. اطلب رابطًا جديدًا." }, { status: 409 });
    return NextResponse.json({ ok: true, message: "تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن." });
  } catch (error) {
    console.error("[auth/reset-password] Password reset failed", error);
    return NextResponse.json({ error: "تعذر تغيير كلمة المرور الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
