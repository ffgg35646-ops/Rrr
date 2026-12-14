import { NextResponse } from "next/server";
import { createOwnerAdminToken, verifyOwnerAdminCredentials } from "@/lib/owner-admin";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { username?: string; password?: string };
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!username || !password || username.length > 120 || password.length > 256) {
      return NextResponse.json({ error: "أدخل اسم المستخدم وكلمة المرور." }, { status: 400 });
    }
    const retryAfter = await rateLimitExceeded([
      { scope: "owner-admin-login-ip", identity: requestIp(request), limit: 20, windowMs: 15 * 60 * 1000 },
      { scope: "owner-admin-login-user", identity: username, limit: 8, windowMs: 15 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json(
      { error: "محاولات تسجيل دخول كثيرة. حاول مرة أخرى بعد انتهاء المهلة." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (!verifyOwnerAdminCredentials(username, password)) {
      return NextResponse.json({ error: "بيانات دخول لوحة المالك غير صحيحة." }, { status: 401 });
    }
    return NextResponse.json({
      token: createOwnerAdminToken(username),
      username,
      expiresInSeconds: 12 * 60 * 60
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر تسجيل دخول لوحة المالك.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
