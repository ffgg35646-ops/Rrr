import { NextResponse } from "next/server";
import type { Document } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { createOwnerAdminToken, hashOwnerAdminPassword, ownerAdminFromRequest, verifyOwnerAdminPassword } from "@/lib/owner-admin";

export const runtime = "nodejs";
const SETTINGS_ID = "owner-global";

type OwnerCredentials = { email: string; salt: string; hash: string; updatedAt?: Date };
type OwnerSettings = Document & { _id: string; ownerCredentials?: OwnerCredentials };

export async function GET(request: Request) {
  try {
    const admin = ownerAdminFromRequest(request);
    if (!admin) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const collection = (await getDb()).collection<OwnerSettings>("owner_admin_settings");
    const record = await collection.findOne(
      { _id: SETTINGS_ID },
      { projection: { ownerCredentials: 1 } }
    );
    const credentials = record?.ownerCredentials as OwnerCredentials | undefined;
    if (!credentials?.email || credentials.email.toLowerCase() !== admin.username.toLowerCase()) {
      return NextResponse.json({ error: "انتهت جلسة المالك. سجّل الدخول مرة أخرى." }, { status: 401 });
    }
    return NextResponse.json({ email: credentials.email });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل بيانات حساب المالك." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const admin = ownerAdminFromRequest(request);
    if (!admin) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });

    const body = await request.json() as { currentPassword?: string; email?: string; newPassword?: string };
    const currentPassword = String(body.currentPassword || "");
    const email = String(body.email || "").trim().toLowerCase();
    const newPassword = String(body.newPassword || "");

    if (!currentPassword) return NextResponse.json({ error: "أدخل كلمة المرور الحالية لتأكيد التغيير." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return NextResponse.json({ error: "أدخل بريدًا إلكترونيًا صحيحًا." }, { status: 400 });
    }
    if (newPassword && (newPassword.length < 12 || newPassword.length > 128)) {
      return NextResponse.json({ error: "كلمة المرور الجديدة يجب أن تكون من 12 إلى 128 حرفًا." }, { status: 400 });
    }

    const collection = (await getDb()).collection<OwnerSettings>("owner_admin_settings");
    const record = await collection.findOne({ _id: SETTINGS_ID });
    const current = record?.ownerCredentials as OwnerCredentials | undefined;
    if (!current?.email || current.email.toLowerCase() !== admin.username.toLowerCase() ||
        !current.salt || !current.hash || !verifyOwnerAdminPassword(currentPassword, current.salt, current.hash)) {
      return NextResponse.json({ error: "كلمة المرور الحالية غير صحيحة أو انتهت الجلسة." }, { status: 401 });
    }
    if (email === current.email.toLowerCase() && !newPassword) {
      return NextResponse.json({ error: "غيّر البريد أو أدخل كلمة مرور جديدة." }, { status: 400 });
    }

    const nextPassword = newPassword ? hashOwnerAdminPassword(newPassword) : { salt: current.salt, hash: current.hash };
    const nextCredentials = { email, ...nextPassword, updatedAt: new Date() };
    const result = await collection.updateOne(
      { _id: SETTINGS_ID, "ownerCredentials.email": current.email, "ownerCredentials.hash": current.hash },
      { $set: { ownerCredentials: nextCredentials, updatedAt: new Date() } }
    );
    if (result.matchedCount !== 1) {
      return NextResponse.json({ error: "تم تغيير بيانات الحساب من جلسة أخرى. سجّل الدخول مجددًا." }, { status: 409 });
    }

    return NextResponse.json({
      ok: true,
      email,
      token: createOwnerAdminToken(email),
      message: "تم تحديث بيانات حساب المالك."
    });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ بيانات حساب المالك حاليًا." }, { status: 503 });
  }
}
