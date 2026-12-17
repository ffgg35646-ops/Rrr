import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { createOwnerAdminToken, hashOwnerAdminPassword, verifyOwnerAdminCredentials, verifyOwnerAdminPassword } from "@/lib/owner-admin";
import { getDb } from "@/lib/mongodb";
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
    const collection = (await getDb()).collection<Document & { _id: string; ownerCredentials?: { email?: string; salt?: string; hash?: string; updatedAt?: Date } }>("owner_admin_settings");
    const current = await collection.findOne({ _id: "owner-global" });
    const saved = current?.ownerCredentials as { email?: string; salt?: string; hash?: string } | undefined;
    let ownerEmail = "";

    if (saved?.email && saved.salt && saved.hash) {
      if (username.toLowerCase() !== saved.email.toLowerCase() || !verifyOwnerAdminPassword(password, saved.salt, saved.hash)) {
        return NextResponse.json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة." }, { status: 401 });
      }
      ownerEmail = saved.email;
    } else {
      if (!verifyOwnerAdminCredentials(username, password)) {
        return NextResponse.json({ error: "بيانات دخول المالك الأولية غير صحيحة." }, { status: 401 });
      }
      const initialEmail = String(process.env.OWNER_ADMIN_EMAIL || "ffgg35646@gmail.com").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(initialEmail)) {
        return NextResponse.json({ error: "إعداد بريد المالك الأولي غير صحيح." }, { status: 503 });
      }
      const credentials = { email: initialEmail, ...hashOwnerAdminPassword(password), updatedAt: new Date() };
      await collection.updateOne(
        { _id: "owner-global" },
        { $set: { ownerCredentials: credentials, updatedAt: new Date() } },
        { upsert: true }
      );
      const afterBootstrap = await collection.findOne({ _id: "owner-global" });
      const active = afterBootstrap?.ownerCredentials as { email?: string; salt?: string; hash?: string } | undefined;
      if (!active?.email || !active.salt || !active.hash || !verifyOwnerAdminPassword(password, active.salt, active.hash)) {
        return NextResponse.json({ error: "تعذر تهيئة حساب المالك. راجع بيانات الدخول الأولية." }, { status: 401 });
      }
      ownerEmail = active.email;
    }
    return NextResponse.json({
      token: createOwnerAdminToken(ownerEmail),
      username: ownerEmail,
      expiresInSeconds: 12 * 60 * 60
    });
  } catch {
    return NextResponse.json({ error: "تعذر تسجيل دخول لوحة المالك الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
