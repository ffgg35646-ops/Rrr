import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Public registration creates an independent business administrator account.
// Staff accounts are created later by that administrator through /api/staff-users.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as {
      username?: string;
      email?: string;
      fullName?: string;
      phone?: string;
      password?: string;
    };
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.fullName || "").trim();
    const phone = String(body.phone || "").trim();
    const password = String(body.password || "");

    if (username.length < 3 || username.length > 80 || /\\s/.test(username)) {
      return NextResponse.json({ error: "اسم المستخدم يجب أن يكون 3 أحرف على الأقل وبدون مسافات." }, { status: 400 });
    }
    if (email && (email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))) {
      return NextResponse.json({ error: "البريد الإلكتروني غير صحيح." }, { status: 400 });
    }
    if (fullName.length > 120 || phone.length > 40) {
      return NextResponse.json({ error: "راجع الاسم ورقم الهاتف." }, { status: 400 });
    }
    if (password.length < 10 || password.length > 256) {
      return NextResponse.json({ error: "كلمة المرور يجب ألا تقل عن 10 أحرف." }, { status: 400 });
    }

    const retryAfter = await rateLimitExceeded([
      { scope: "auth-register-ip", identity: requestIp(request), limit: 5, windowMs: 60 * 60 * 1000 },
      { scope: "auth-register-username", identity: username.toLowerCase(), limit: 3, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) {
      return NextResponse.json(
        { error: "محاولات إنشاء الحساب كثيرة. حاول مرة أخرى لاحقًا." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    const db = await getDb();
    const users = db.collection("users");
    const duplicateConditions: Record<string, unknown>[] = [{ username }];
    if (email) duplicateConditions.push({ email });
    const duplicate = await users.findOne({ $or: duplicateConditions });
    if (duplicate) {
      return NextResponse.json({ error: "اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل." }, { status: 409 });
    }

    const salt = newPasswordSalt();
    const passwordHash = await makePasswordHash(password, salt);
    const now = new Date();
    const accountId = randomUUID();
    const storeId = randomUUID();
    const admin = {
      username,
      ...(email ? { email } : {}),
      ...(fullName ? { fullName } : {}),
      ...(phone ? { phone } : {}),
      salt,
      passwordHash,
      role: "admin",
      accountId,
      storeId,
      active: true,
      accountBlocked: false,
      emailVerified: true,
      createdAt: now,
      updatedAt: now
    };
    await users.insertOne(admin);

    return NextResponse.json({
      success: true,
      message: "تم إنشاء حساب المدير بنجاح. يمكنك تسجيل الدخول الآن من قسم الأدمن.",
      user: { username, role: "admin" }
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("duplicate key")) {
      return NextResponse.json({ error: "اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل." }, { status: 409 });
    }
    console.error("[auth/register] registration failed", error);
    return NextResponse.json({ error: "تعذر إنشاء الحساب حاليًا. حاول مرة أخرى." }, { status: 503 });
  }
}
