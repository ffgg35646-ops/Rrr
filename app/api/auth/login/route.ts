import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { username?: string; password?: string; deviceId?: string };
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!username || !password || username.length > 80 || password.length > 256) {
      return NextResponse.json({ error: "اكتب اسم المستخدم وكلمة المرور بشكل صحيح." }, { status: 400 });
    }

    const retryAfter = await rateLimitExceeded([
      { scope: "auth-login-ip", identity: requestIp(request), limit: 40, windowMs: 15 * 60 * 1000 },
      { scope: "auth-login-user", identity: username, limit: 12, windowMs: 15 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json(
      { error: "محاولات تسجيل الدخول كثيرة. حاول مرة أخرى بعد انتهاء المهلة." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );

    const db = await getDb();
    const users = db.collection("users");
    let user = await users.findOne({ $or: [{ username }, { email: username.toLowerCase() }] });

    if (!user && process.env.ADMIN_USERNAME === username && process.env.ADMIN_PASSWORD) {
      if (password !== process.env.ADMIN_PASSWORD) {
        return NextResponse.json({ error: "بيانات الدخول غير صحيحة." }, { status: 401 });
      }
      const salt = newPasswordSalt();
      const hash = await makePasswordHash(password, salt);
      const created = { username, salt, passwordHash: hash, role: "owner", emailVerified: true, createdAt: new Date() };
      try {
        const result = await users.insertOne(created);
        user = { ...created, _id: result.insertedId };
      } catch {
        user = await users.findOne({ username });
      }
    }

    if (user?.active === false) return NextResponse.json(
      { error: "تم إيقاف هذا الحساب. تواصل مع مدير المنشأة." }, { status: 403 }
    );

    if (!user || typeof user.salt !== "string" || typeof user.passwordHash !== "string") {
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });
    }

    const candidate = await makePasswordHash(password, user.salt);
    const valid = candidate.length === user.passwordHash.length &&
      Buffer.from(candidate, "hex").equals(Buffer.from(user.passwordHash, "hex"));
    if (!valid) return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });

    if (user.email && user.emailVerified !== true) return NextResponse.json(
      { error: "يجب تأكيد بريدك الإلكتروني قبل تسجيل الدخول. أعد إرسال رابط التأكيد من صفحة إنشاء الحساب.", verificationRequired: true },
      { status: 403 }
    );

    if (!user.accountId || !user.storeId) {
      const { randomUUID } = await import("node:crypto");
      const accountId = String(user.accountId || randomUUID());
      const storeId = String(user.storeId || randomUUID());
      await users.updateOne({ _id: user._id }, { $set: { accountId, storeId, legacyOwner: true } });
      user = { ...user, accountId, storeId, legacyOwner: true };
    }

    if (!user.businessDomainKey && user.accountId && user.storeId) {
      const accountAdmin = await users.findOne({
        accountId: user.accountId, storeId: user.storeId,
        role: { $in: ["owner", "admin"] }, businessDomainKey: { $exists: true, $ne: "" }
      });
      if (accountAdmin?.businessDomainKey) {
        user = { ...user, businessDomainKey: accountAdmin.businessDomainKey, businessDomainName: accountAdmin.businessDomainName || "" };
        await users.updateOne({ _id: user._id, accountId: user.accountId, storeId: user.storeId }, { $set: { businessDomainKey: user.businessDomainKey, businessDomainName: user.businessDomainName } });
      }
    }

    const id = String(user._id);
    const deviceId = String(body.deviceId || "").slice(0, 120);
    const token = createSession({
      id, username: user.username, accountId: user.accountId, storeId: user.storeId,
      legacyOwner: user.legacyOwner, deviceId
    });
    return NextResponse.json({
      token,
      user: {
        id, username: user.username, fullName: user.fullName, phone: user.phone, email: user.email,
        role: user.role || "owner", accountId: user.accountId, storeId: user.storeId, branchId: user.branchId, businessDomainKey: String(user.businessDomainKey || ""), businessDomainName: String(user.businessDomainName || ""), pages: user.pages && typeof user.pages === "object" ? user.pages : undefined
      },
      offlineCredential: { salt: user.salt, hash: user.passwordHash }
    });
  } catch (error) {
    console.error("[auth/login] Authentication service failure", error);
    return NextResponse.json({ error: "تعذر تسجيل الدخول الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
