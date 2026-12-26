import { NextResponse } from "next/server";
import { withDesktopCors, desktopCorsOptions } from "@/lib/desktop-cors";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { getLicenseAccessError } from "@/lib/license-device";

export const runtime = "nodejs";

async function authorize(request: Request) {
  const db = await getDb();
  const token = bearerToken(request);
  const session = verifySession(token);
  let accountId = "";
  let storeId = "";
  let deviceId = "";

  if (session?.sub && session.accountId && session.storeId && ObjectId.isValid(session.sub)) {
    const actor = await db.collection("users").findOne({
      _id: new ObjectId(session.sub),
      accountId: session.accountId,
      storeId: session.storeId,
      active: { $ne: false }
    });
    const role = String(actor?.role || "").trim().toLowerCase();
    if (!actor || (!session.legacyOwner && !["owner", "admin"].includes(role))) {
      return { error: "مزامنة حسابات الموظفين متاحة لمدير المنشأة فقط.", status: 403 as const };
    }
    accountId = String(session.accountId);
    storeId = String(session.storeId);
  } else {
    const device = await getActiveDevice(request);
    if (!device) return { error: "جلسة الجهاز غير صالحة أو غير مرتبطة بالمنشأة.", status: 401 as const };
    deviceId = String(device.deviceId);
    const requestedDeviceId = String(request.headers.get("x-rrr-client-id") || "");
    if (!requestedDeviceId || requestedDeviceId !== deviceId) {
      return { error: "معرّف الجهاز لا يطابق الجهاز المرتبط.", status: 403 as const };
    }
    accountId = String(device.accountId);
    storeId = String(device.storeId);
    const licenseError = await getLicenseAccessError(db, "windows", deviceId, { accountId, storeId });
    if (licenseError) return { error: licenseError, status: 403 as const };
  }

  return { db, accountId, storeId, deviceId };
}

async function getstaffSync(request: Request) {
  try {
    const access = await authorize(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const [storedUsers, resetMarker] = await Promise.all([
      access.db.collection("users").find({
        accountId: access.accountId,
        storeId: access.storeId
      }).toArray(),
      access.db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: access.storeId })
    ]);
    const users = storedUsers.filter(user => !["owner", "admin"].includes(String(user.role || "").trim().toLowerCase()));
    return NextResponse.json({
      resetVersion: Number(resetMarker?.version || 0),
      users: users.filter(user => typeof user.salt === "string" && typeof user.passwordHash === "string").map(user => ({
        id: String(user.shopUserId || user._id),
        username: String(user.username || ""),
        role: String(user.role || "موظف"),
        branchId: String(user.branchId || "*"),
        fullName: String(user.fullName || user.username || ""),
        email: String(user.email || ""),
        phone: String(user.phone || ""),
        pages: user.pages && typeof user.pages === "object" ? user.pages : {},
        branchIds: Array.isArray(user.branchIds) ? user.branchIds.map(String) : [],
        employeeId: String(user.employeeId || ""),
        employeeStatusDisabled: user.disabledByEmployeeStatus === true,
        salt: String(user.salt),
        passwordHash: String(user.passwordHash),
        active: user.active !== false,
        createdAt: user.createdAt instanceof Date ? user.createdAt.toISOString() : String(user.createdAt || new Date().toISOString()),
        updatedAt: user.updatedAt instanceof Date ? user.updatedAt.toISOString() : String(user.updatedAt || new Date().toISOString())
      }))
    });
  } catch (error) {
    console.error("[staff-users/sync] download failed", error);
    return NextResponse.json({ error: "تعذر تنزيل حسابات الموظفين." }, { status: 503 });
  }
}

async function poststaffSync(request: Request) {
  try {
    const access = await authorize(request);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const body = await request.json().catch(() => ({})) as { users?: Array<Record<string, unknown>>; syncCursor?: number };
    if (!Array.isArray(body.users) || body.users.length > 500) {
      return NextResponse.json({ error: "قائمة حسابات الموظفين غير صالحة أو تجاوزت الحد المسموح." }, { status: 400 });
    }
    const resetMarker = await access.db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: access.storeId });
    const localCursor = Number.isFinite(Number(body.syncCursor)) ? Math.max(0, Number(body.syncCursor)) : 0;
    if (resetMarker && Number(resetMarker.version || 0) > localCursor) {
      return NextResponse.json({
        error: "تمت استعادة البيانات الافتراضية من الجهاز الآخر. حدّث بيانات هذا الجهاز أولًا قبل مزامنة حسابات الموظفين.",
        resetRequired: true,
        resetVersion: Number(resetMarker.version)
      }, { status: 409 });
    }

    const collection = access.db.collection("users");
    const results: Array<{ id: string; username: string }> = [];
    for (const input of body.users) {
      const id = String(input.id || "").trim();
      const username = String(input.username || "").trim();
      const role = String(input.role || "").trim();
      const branchId = String(input.branchId || "*").trim();
      const branchIds = Array.isArray(input.branchIds) ? Array.from(new Set(input.branchIds.map(String).filter(Boolean))) : [branchId];
      const employeeId = String(input.employeeId || "").trim();
      const employeeStatusDisabled = input.employeeStatusDisabled === true;
      const salt = String(input.salt || "");
      const passwordHash = String(input.passwordHash || "");
      if (!id || id.length > 120 || username.length < 2 || username.length > 80 ||
          !role || ["owner", "admin"].includes(role.toLowerCase()) ||
          !/^[a-f0-9]{32,128}$/i.test(salt) || !/^[a-f0-9]{64}$/i.test(passwordHash)) {
        return NextResponse.json({ error: "بيانات أحد حسابات الموظفين غير مكتملة؛ لم يتم اعتماد المزامنة." }, { status: 400 });
      }

      const existing = await collection.findOne({
        accountId: access.accountId,
        storeId: access.storeId,
        shopUserId: id
      });
      const escapedUsername = username.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
      const duplicate = await collection.findOne({
        accountId: access.accountId,
        storeId: access.storeId,
        $or: [
          { username: { $regex: "^" + escapedUsername + "$", $options: "i" } },
          { email: { $regex: "^" + escapedUsername + "$", $options: "i" } }
        ],
        ...(existing?._id ? { _id: { $ne: existing._id } } : {})
      });
      const normalizedEmail = String(input.email || "").trim().toLowerCase();
      if (!normalizedEmail || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail) ||
          existing?.emailVerified !== true || String(existing.email || "").trim().toLowerCase() !== normalizedEmail) {
        return NextResponse.json({ error: "لا يمكن مزامنة حساب " + username + " قبل تأكيد بريده الإلكتروني." }, { status: 409 });
      }
      const emailOwner = await collection.findOne({
        email: normalizedEmail,
        ...(existing?._id ? { _id: { $ne: existing._id } } : {})
      });
      if (emailOwner) return NextResponse.json({ error: "البريد الإلكتروني مرتبط بحساب آخر." }, { status: 409 });
      if (duplicate) {
        return NextResponse.json({ error: "اسم المستخدم " + username + " مرتبط بحساب آخر؛ لم يتم استبدال أي حساب." }, { status: 409 });
      }

      const now = new Date();
      const update = {
        shopUserId: id,
        accountId: access.accountId,
        storeId: access.storeId,
        username,
        fullName: String(input.fullName || username).slice(0, 120),
        ...(String(input.email || "").trim() ? { email: String(input.email).trim().toLowerCase() } : {}),
        phone: String(input.phone || ""),
        pages: input.pages && typeof input.pages === "object" ? input.pages : {},
        salt,
        passwordHash,
        role,
        branchId,
        branchIds,
        ...(employeeId ? { employeeId } : {}),
        disabledByEmployeeStatus: employeeStatusDisabled,
        active: input.active !== false && !employeeStatusDisabled,
        // A sync payload cannot prove ownership of an email address.
        emailVerified: Boolean(existing?.emailVerified === true && String(input.email || "").trim().toLowerCase() && String(existing.email || "").trim().toLowerCase() === String(input.email || "").trim().toLowerCase()),
        updatedAt: now,
        ...(existing ? {} : { createdAt: now })
      };
      if (existing) {
        await collection.updateOne({ _id: existing._id, accountId: access.accountId, storeId: access.storeId }, { $set: update, ...(!String(input.email || "").trim() || !employeeId ? { $unset: { ...(!String(input.email || "").trim() ? { email: "" } : {}), ...(!employeeId ? { employeeId: "" } : {}) } } : {}) });
      } else {
        await collection.insertOne(update);
      }
      results.push({ id, username });
    }
    return NextResponse.json({ success: true, synced: results.length });
  } catch (error) {
    console.error("[staff-users/sync] upload failed", error);
    return NextResponse.json({ error: "تعذر رفع حسابات الموظفين إلى الموقع." }, { status: 503 });
  }
}


export const GET = withDesktopCors(getstaffSync);
export const POST = withDesktopCors(poststaffSync);
export function OPTIONS(request: Request) { return desktopCorsOptions(request); }
