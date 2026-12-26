import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";
import { desktopCorsOptions, withDesktopCors } from "@/lib/desktop-cors";

export const runtime = "nodejs";

async function postLogin(request: Request) {
  let diagnosticStage = "request";
  try {
    const body = await request.json().catch(() => ({})) as { username?: string; email?: string; password?: string; loginType?: "admin" | "user"; deviceId?: string };
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const loginType = body.loginType === "user" ? "user" : "admin";
    const password = String(body.password || "");
    if (!(username || email) || (username && username.length > 80) || (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) || !password || password.length > 256) {
      return NextResponse.json({ error: loginType === "user" ? "اكتب اسم المستخدم أو البريد الإلكتروني وكلمة المرور بشكل صحيح." : "اكتب اسم مستخدم الأدمن وكلمة المرور بشكل صحيح." }, { status: 400 });
    }

    diagnosticStage = "database_config";
    if (!process.env.MONGODB_URI) {
      return NextResponse.json({ error: "إعداد اتصال قاعدة البيانات غير مكتمل: متغير MONGODB_URI غير موجود.", diagnosticCode: "DATABASE_CONFIG_MISSING" }, { status: 503 });
    }

    diagnosticStage = "database_connection";
    const db = await getDb();
    await db.command({ ping: 1 });

    diagnosticStage = "users_collection";
    const usersCollectionExists = await db.listCollections({ name: "users" }, { nameOnly: true }).hasNext();
    const canBootstrapOwner = Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD);
    if (!usersCollectionExists && !canBootstrapOwner) {
      return NextResponse.json({ error: "اتصال قاعدة البيانات ناجح، لكن مجموعة حسابات المستخدمين (users) غير موجودة. راجع قاعدة البيانات أو أنشئ الحساب الأول من مسار التسجيل.", diagnosticCode: "USERS_COLLECTION_MISSING" }, { status: 503 });
    }

    diagnosticStage = "rate_limit";
    const retryAfter = await rateLimitExceeded([
      { scope: "auth-login-ip", identity: requestIp(request), limit: 40, windowMs: 15 * 60 * 1000 },
      { scope: "auth-login-user", identity: username, limit: 12, windowMs: 15 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json(
      { error: "محاولات تسجيل الدخول كثيرة. حاول مرة أخرى بعد انتهاء المهلة." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );

    diagnosticStage = "user_lookup";
    const users = db.collection("users");
    const loginIdentifier = String(username || email).trim();
    let user = loginType === "user"
      ? await users.findOne({ $or: [{ username: loginIdentifier }, { email: loginIdentifier.toLowerCase() }] })
      : await users.findOne({ username: loginIdentifier });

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

    if (user?.accountBlocked === true) return NextResponse.json(
      { error: String(user.accountBlockedReason || "تم إيقاف حساب المؤسسة بواسطة مالك النظام.") }, { status: 403 }
    );
    if (user?.active === false) return NextResponse.json(
      { error: "تم إيقاف هذا الحساب. تواصل مع مدير المنشأة." }, { status: 403 }
    );
    const isAdminAccount = ["owner", "admin", "مالك", "المالك", "مدير النظام"].includes(String(user?.role || "").trim().toLowerCase());
    if (user && loginType === "admin" && !isAdminAccount) return NextResponse.json({ error: "قسم الأدمن مخصص لحسابات الإدارة فقط." }, { status: 403 });
    if (user && loginType === "user" && isAdminAccount) return NextResponse.json({ error: "حساب الإدارة يجب أن يدخل من قسم الأدمن." }, { status: 403 });

    if (!user || typeof user.salt !== "string" || typeof user.passwordHash !== "string") {
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });
    }

    diagnosticStage = "password_verification";
    const candidate = await makePasswordHash(password, user.salt);
    const valid = candidate.length === user.passwordHash.length &&
      Buffer.from(candidate, "hex").equals(Buffer.from(user.passwordHash, "hex"));
    if (!valid) return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });

    if (loginType === "user" && (!user.email || user.emailVerified !== true)) return NextResponse.json(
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

    if ((!user.businessDomainKey || !user.businessStoreName || !user.businessSpecialization) && user.accountId && user.storeId) {
      const accountAdmin = await users.findOne({
        accountId: user.accountId, storeId: user.storeId,
        role: { $in: ["owner", "admin"] }, businessDomainKey: { $exists: true, $ne: "" }
      });
      if (accountAdmin?.businessDomainKey) {
        user = { ...user, businessDomainKey: accountAdmin.businessDomainKey, businessDomainName: accountAdmin.businessDomainName || "", businessStoreName: accountAdmin.businessStoreName || "", businessSpecialization: accountAdmin.businessSpecialization || "" };
        await users.updateOne({ _id: user._id, accountId: user.accountId, storeId: user.storeId }, { $set: { businessDomainKey: user.businessDomainKey, businessDomainName: user.businessDomainName, businessStoreName: user.businessStoreName, businessSpecialization: user.businessSpecialization } });
      }
    }

    diagnosticStage = "session_creation";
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
        role: user.role || "owner", accountId: user.accountId, storeId: user.storeId, branchId: user.branchId, branchIds: Array.isArray(user.branchIds) ? user.branchIds.map(String) : undefined, employeeId: String(user.employeeId || "") || undefined, businessDomainKey: String(user.businessDomainKey || ""), businessDomainName: String(user.businessDomainName || ""), businessStoreName: String(user.businessStoreName || ""), businessSpecialization: String(user.businessSpecialization || ""), pages: user.pages && typeof user.pages === "object" ? user.pages : undefined
      },
      offlineCredential: { salt: user.salt, hash: user.passwordHash }
    });
  } catch (error) {
    console.error("[auth/login] Authentication service failure at stage:", diagnosticStage, error);
    const message = error instanceof Error ? error.message : "";
    const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code || "") : "";
    let diagnosticCode = "AUTH_SERVICE_FAILURE";
    let userMessage = "تعذر إكمال فحص تسجيل الدخول في مرحلة " + diagnosticStage + ". راجع سجلات السيرفر لمعرفة التفاصيل.";
    if (/MONGODB_URI is missing/i.test(message)) {
      diagnosticCode = "DATABASE_CONFIG_MISSING";
      userMessage = "إعداد اتصال قاعدة البيانات غير مكتمل: متغير MONGODB_URI غير موجود.";
    } else if (diagnosticStage === "database_connection" && (/authentication failed|bad auth|auth failed/i.test(message) || code === "18")) {
      diagnosticCode = "DATABASE_CREDENTIALS_INVALID";
      userMessage = "تعذر الاتصال بقاعدة البيانات بسبب رفض بيانات مستخدم MongoDB. راجع اسم المستخدم وكلمة مروره وصلاحياته في Atlas.";
    } else if (diagnosticStage === "database_connection" && /server selection|timeout|ENOTFOUND|ECONN|network/i.test(message)) {
      diagnosticCode = "DATABASE_UNREACHABLE";
      userMessage = "تعذر الوصول إلى خادم قاعدة البيانات. راجع عنوان الاتصال وقائمة IP المسموح بها وحالة Atlas.";
    } else if (diagnosticStage === "users_collection") {
      diagnosticCode = "DATABASE_INSPECTION_FAILED";
      userMessage = "تم الاتصال بقاعدة البيانات، لكن تعذر فحص مجموعة حسابات المستخدمين. راجع صلاحيات القراءة في MongoDB.";
    } else if (diagnosticStage === "rate_limit") {
      diagnosticCode = "RATE_LIMIT_STORAGE_FAILURE";
      userMessage = "قاعدة البيانات متصلة، لكن تعذر قراءة أو تحديث سجل حماية محاولات الدخول.";
    } else if (diagnosticStage === "user_lookup") {
      diagnosticCode = "USER_LOOKUP_FAILED";
      userMessage = "قاعدة البيانات متصلة، لكن تعذر البحث عن حساب المستخدم. راجع صلاحيات مجموعة users.";
    } else if (diagnosticStage === "session_creation") {
      diagnosticCode = "SESSION_CREATION_FAILED";
      userMessage = "تم التحقق من الحساب وكلمة المرور، لكن تعذر إنشاء جلسة الدخول. راجع إعداد SESSION_SECRET.";
    }
    return NextResponse.json({ error: userMessage, diagnosticCode, diagnosticStage }, { status: 503 });
  }
}


export const POST = withDesktopCors(postLogin);
export function OPTIONS(request: Request) { return desktopCorsOptions(request); }
