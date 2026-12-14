import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { makePasswordHash, createWindowsUserSession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

function sameHash(left: string, right: string) {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  const a = Buffer.from(left, "hex"), b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    const device = await getActiveDevice(request);
    if (!device) return NextResponse.json({ error: "الجهاز غير مرتبط أو تم إيقاف ربطه." }, { status: 401 });

    const body = await request.json().catch(() => ({})) as { userId?: string; password?: string };
    const userId = String(body.userId || "").trim();
    const password = String(body.password || "");
    if (!userId || userId.length > 120 || !password || password.length > 256) {
      return NextResponse.json({ error: "بيانات المستخدم غير صالحة." }, { status: 400 });
    }

    const db = await getDb();
    const user = await db.collection("windows_device_users").findOne({
      _id: userId, accountId: device.accountId, storeId: device.storeId, deviceId: device.deviceId
    });
    if (!user) return NextResponse.json({ error: "هذا المستخدم غير مسجل للمزامنة على هذا الجهاز. اطلب من مدير Windows مزامنة حسابه." }, { status: 401 });
    if (user.active === false) return NextResponse.json({ error: "تم إيقاف حساب Windows هذا من مدير المنشأة." }, { status: 403 });

    const candidate = await makePasswordHash(password, String(user.salt || ""));
    if (!sameHash(candidate, String(user.passwordHash || ""))) {
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });
    }

    const authVersion = Number(user.authVersion || 1);
    const token = createWindowsUserSession({
      id: userId,
      username: String(user.username),
      accountId: device.accountId,
      storeId: device.storeId,
      deviceId: device.deviceId,
      authVersion
    });
    return NextResponse.json({
      token,
      user: {
        id: userId,
        username: String(user.username),
        role: String(user.roleName || "user"),
        branchId: String(user.branchId || "")
      }
    });
  } catch (error) {
    console.error("[device/session/login] authentication failed", error);
    return NextResponse.json({ error: "تعذر التحقق من حساب Windows الآن." }, { status: 503 });
  }
}
