import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, makePasswordHash, newPasswordSalt, verifySession } from "@/lib/auth";
import { normaliseSnapshot } from "@/lib/shop-data";
import { normalisePlatformCatalog, pagesForDomain } from "@/lib/platform-catalog";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";
import { hashSecret, newSecret } from "@/lib/device-sync-auth";
import { sendAuthEmail } from "@/lib/auth-email";

export const runtime = "nodejs";

async function requireOwner(request: Request) {
  const session = verifySession(bearerToken(request));
  if (!session?.storeId || !session.accountId || !ObjectId.isValid(session.sub)) return { error: "انتهت جلسة الدخول.", status: 401 as const };
  const db = await getDb();
  const users = db.collection("users");
  const actor = await users.findOne({
    _id: new ObjectId(session.sub),
    accountId: session.accountId,
    storeId: session.storeId
  });
  if (actor?.active === false || actor?.accountBlocked === true) return { error: "تم إيقاف هذا الحساب أو المؤسسة.", status: 403 as const };
  const actorRole = String(actor?.role || "").trim().toLowerCase();
  const allowed = Boolean(session.legacyOwner) || Boolean(actor && ["owner", "admin"].includes(actorRole));
  if (!allowed) return { error: "ليس لديك صلاحية إدارة حسابات المستخدمين.", status: 403 as const };
  return { db, session };
}

function publicUser(user: Record<string, unknown>) {
  return {
    id: String(user.shopUserId || user._id || ""),
    username: String(user.username || ""),
    email: String(user.email || ""),
    fullName: String(user.fullName || ""),
    phone: String(user.phone || ""),
    role: String(user.role || "user"),
    branchId: String(user.branchId || ""),
    pages: user.pages && typeof user.pages === "object" ? user.pages : undefined,
    active: user.active !== false,
    employeeId: String(user.employeeId || "") || undefined,
    employeeStatusDisabled: user.disabledByEmployeeStatus === true,
    branchIds: Array.isArray(user.branchIds) ? user.branchIds.map(String) : undefined
  };
}

export async function GET(request: Request) {
  try {
    const access = await requireOwner(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const users = await access.db.collection("users").find({
      accountId: access.session.accountId,
      storeId: access.session.storeId
    }).toArray();
    return NextResponse.json({ users: users.map((user) => publicUser(user as Record<string, unknown>)) });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل المستخدمين حاليًا." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await requireOwner(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = await request.json() as {
      action?: string;
      user?: { id?: string; name?: string; username?: string; email?: string; phone?: string; role?: string; branchId?: string; branchIds?: string[]; employeeId?: string; pages?: Record<string, boolean> };
      password?: string;
      active?: boolean;
    };
    const retryAfter = await rateLimitExceeded([
      { scope: "staff-user-write-account", identity: String(access.session.accountId), limit: 30, windowMs: 60 * 60 * 1000 },
      { scope: "staff-user-write-ip", identity: requestIp(request), limit: 60, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) {
      return NextResponse.json(
        { error: "تجاوزت عدد محاولات تعديل حسابات الموظفين. حاول لاحقًا." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    const action = String(body.action || "");
    const users = access.db.collection("users");
    const shopUserId = String(body.user?.id || "").trim();
    if (!shopUserId || shopUserId.length > 120) return NextResponse.json({ error: "معرّف المستخدم غير صالح." }, { status: 400 });

    if (action === "disable" || action === "enable") {
      const currentUser = await users.findOne({ accountId: access.session.accountId, storeId: access.session.storeId, shopUserId });
      if (!currentUser) return NextResponse.json({ error: "حساب الدخول المرتبط بالمستخدم غير موجود." }, { status: 404 });
      if (action === "enable" && currentUser.disabledByEmployeeStatus === true) return NextResponse.json({ error: "لا يمكن تفعيل الحساب قبل إعادة تنشيط ملف الموظف المرتبط." }, { status: 409 });
      const result = await users.updateOne(
        { accountId: access.session.accountId, storeId: access.session.storeId, shopUserId },
        { $set: { active: action === "enable", disabledByEmployeeStatus: false, updatedAt: new Date() } }
      );
      if (!result.matchedCount) return NextResponse.json({ error: "حساب الدخول المرتبط بالمستخدم غير موجود." }, { status: 404 });
      return NextResponse.json({ success: true, active: action === "enable" });
    }

    if (action !== "create" && action !== "update") return NextResponse.json({ error: "نوع العملية غير مدعوم." }, { status: 400 });
    const name = String(body.user?.name || "").trim();
    const username = String(body.user?.username || body.user?.email || "").trim();
    const email = String(body.user?.email || "").trim().toLowerCase();
    const phone = String(body.user?.phone || "").trim();
    const role = String(body.user?.role || "").trim();
    const branchId = String(body.user?.branchId || "").trim();
    const branchIds = branchId === "*" ? ["*"] : Array.from(new Set([branchId, ...(Array.isArray(body.user?.branchIds) ? body.user!.branchIds!.map(value => String(value).trim()).filter(Boolean) : [])]));
    const employeeId = String(body.user?.employeeId || "").trim();
    const password = String(body.password || "");
    if (name.length < 2 || name.length > 120 || username.length < 2 || username.length > 80 || /\s/.test(username) || !email || !email.includes("@") || email.length > 254 || !role || !branchId) {
      return NextResponse.json({ error: "راجع الاسم واسم المستخدم والبريد الإلكتروني (يجب أن يحتوي على @) والدور والفرع." }, { status: 400 });
    }
    if (password && (password.length < 10 || password.length > 256)) {
      return NextResponse.json({ error: "كلمة المرور يجب أن تكون 10 أحرف على الأقل." }, { status: 400 });
    }
    if (action === "create" && !password) return NextResponse.json({ error: "كلمة المرور مطلوبة لإنشاء حساب الدخول." }, { status: 400 });

    const state = await access.db.collection<{ _id: string; snapshot?: unknown }>("shop_state").findOne({ _id: access.session.storeId });
    const snapshot = normaliseSnapshot(state?.snapshot || state);
    const roleExists = snapshot.systemSettings.roles.some((item) => item.name === role);
    const reservedRole = ["owner", "admin"].includes(role.trim().toLowerCase());
    const branchExists = branchId === "*" || snapshot.branches.some((item) => item.id === branchId && !item.off);
    if (reservedRole) return NextResponse.json({ error: "أدوار مالك المؤسسة ومدير النظام محجوزة ولا تُسند من شاشة الموظفين." }, { status: 400 });
    const allowedBranchesExist = branchIds.length > 0 && branchIds.every(id => id === "*" || snapshot.branches.some(branch => branch.id === id && !branch.off));
    if (!roleExists || !branchExists || !allowedBranchesExist) return NextResponse.json({ error: "الدور الوظيفي أو أحد الفروع المسموحة غير موجود أو غير نشط." }, { status: 400 });
    const linkedEmployee = employeeId ? snapshot.hrms.employees.find(employee => employee.id === employeeId && employee.status !== "موقوف") : undefined;
    if (employeeId && !linkedEmployee) return NextResponse.json({ error: "الموظف المرتبط غير موجود أو موقوف. اختر موظفًا نشطًا من القائمة." }, { status: 400 });
    if (linkedEmployee && !branchIds.includes("*") && !branchIds.includes(String(linkedEmployee.branchId || ""))) return NextResponse.json({ error: "يجب أن تشمل الفروع المسموحة فرع الموظف المرتبط." }, { status: 400 });

    const existing = await users.findOne({
      accountId: access.session.accountId,
      storeId: access.session.storeId,
      shopUserId
    });
    const duplicateConditions: Record<string, unknown>[] = [{ username }, { email: username.toLowerCase() }];
    if (email) duplicateConditions.push({ email });
    const duplicate = await users.findOne({
      accountId: access.session.accountId,
      storeId: access.session.storeId,
      $or: duplicateConditions,
      ...(existing?._id ? { _id: { $ne: existing._id } } : {})
    });
    const emailOwner = email ? await users.findOne({
      email,
      ...(existing?._id ? { _id: { $ne: existing._id } } : {})
    }) : null;
    if (emailOwner) return NextResponse.json({ error: "البريد الإلكتروني مرتبط بحساب آخر." }, { status: 409 });
    if (duplicate) return NextResponse.json({ error: "اسم المستخدم أو البريد الإلكتروني مرتبط بحساب آخر." }, { status: 409 });
    if (employeeId) {
      const duplicateEmployee = await users.findOne({ accountId: access.session.accountId, storeId: access.session.storeId, employeeId, ...(existing?._id ? { _id: { $ne: existing._id } } : {}) });
      if (duplicateEmployee) return NextResponse.json({ error: "هذا الموظف مرتبط بالفعل بحساب دخول آخر." }, { status: 409 });
    }
    if (action === "update" && !existing && !password) {
      return NextResponse.json({ error: "هذا المستخدم ليس له حساب دخول بعد. أدخل كلمة مرور لإنشاء الحساب." }, { status: 400 });
    }

    const accountAdmin = await users.findOne({
      accountId: access.session.accountId, storeId: access.session.storeId,
      role: { $in: ["owner", "admin"] }, businessDomainKey: { $exists: true, $ne: "" }
    });
    const catalogSettings = await access.db.collection<{ _id: string; systemCatalog?: unknown }>("owner_admin_settings").findOne({ _id: "owner-global" });
    const platformCatalog = normalisePlatformCatalog(catalogSettings?.systemCatalog);
    const allowedDomainIds = pagesForDomain(platformCatalog, String(accountAdmin?.businessDomainKey || ""), String(accountAdmin?.businessDomainName || ""));
    const allowedUserPages = platformCatalog.pages.filter(page => page.enabled && (allowedDomainIds.has(page.id) || page.targetPage === "ملاحظاتي")).map(page => page.targetPage);
    const submittedPages = body.user?.pages && typeof body.user.pages === "object" ? body.user.pages : {};
    const safePages = Object.fromEntries(allowedUserPages.map(page => [page, submittedPages[page] === true]));
    const emailAlreadyVerified = Boolean(existing?.emailVerified === true && String(existing.email || "").trim().toLowerCase() === email);
    const verificationToken = emailAlreadyVerified ? "" : newSecret(32);
    const update: Record<string, unknown> = {
      shopUserId, accountId: access.session.accountId, storeId: access.session.storeId,
      username, email, fullName: name, phone, role, branchId, branchIds, pages: safePages,
      ...(employeeId ? { employeeId } : {}),
      disabledByEmployeeStatus: false,
      ...(accountAdmin ? { businessDomainKey: accountAdmin.businessDomainKey, businessDomainName: accountAdmin.businessDomainName || "" } : {}),
      active: body.active !== false,
      emailVerified: emailAlreadyVerified,
      ...(verificationToken ? {
        emailVerificationHash: hashSecret(verificationToken),
        emailVerificationExpiresAt: new Date(Date.now() + 30 * 60 * 1000)
      } : {}),
      updatedAt: new Date()
    };
    if (password) {
      const salt = newPasswordSalt();
      update.salt = salt;
      update.passwordHash = await makePasswordHash(password, salt);
    }
    if (existing) {
      await users.updateOne({
        _id: existing._id,
        accountId: access.session.accountId,
        storeId: access.session.storeId
      }, { $set: update, ...(!email || !employeeId ? { $unset: { ...(!email ? { email: "" } : {}), ...(!employeeId ? { employeeId: "" } : {}) } } : {}) });
    } else {
      update.createdAt = new Date();
      await users.insertOne(update);
    }
    if (verificationToken) {
      try {
        await sendAuthEmail({
          to: email,
          subject: "تأكيد بريد مستخدم السيستم",
          heading: "تأكيد البريد الإلكتروني",
          message: "تم إنشاء حسابك. افتح الرابط التالي لتأكيد بريدك الإلكتروني قبل تسجيل الدخول.",
          actionLabel: "تأكيد البريد الإلكتروني",
          actionPath: "/verify-email",
          token: verificationToken,
          expiryLabel: "الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة."
        });
      } catch (error) {
        console.error("[staff-users] verification email delivery failed", error);
        return NextResponse.json({ error: "تم حفظ الحساب لكنه لم يُفعّل بعد. تعذر إرسال رسالة التأكيد؛ راجع إعدادات Gmail ثم أعد إرسال رابط التوثيق." }, { status: 503 });
      }
    }
    return NextResponse.json({
      success: true,
      verificationRequired: !emailAlreadyVerified,
      message: emailAlreadyVerified ? "تم حفظ المستخدم. البريد الإلكتروني مؤكد بالفعل." : "تم حفظ المستخدم وإرسال رابط تأكيد البريد. لن يستطيع تسجيل الدخول قبل التأكيد.",
      user: { id: shopUserId, username, email, fullName: name, role, branchId, branchIds, employeeId, active: body.active !== false, emailVerified: emailAlreadyVerified }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("duplicate key")) return NextResponse.json({ error: "البريد الإلكتروني مستخدم بالفعل." }, { status: 409 });
    console.error("[staff-users] operation failed", error);
    return NextResponse.json({ error: "تعذر حفظ حساب المستخدم حاليًا." }, { status: 503 });
  }
}
