import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  try {
    const users = await (await getDb()).collection("users").find({
      accountId: { $exists: true, $ne: "" }, storeId: { $exists: true, $ne: "" },
      role: { $in: ["owner", "admin", "مالك", "المالك", "مدير النظام"] }
    }).project({
      username: 1, fullName: 1, email: 1, phone: 1, role: 1, accountId: 1, storeId: 1,
      active: 1, accountBlocked: 1, createdAt: 1
    }).sort({ createdAt: -1 }).limit(2000).toArray();
    const accounts = new Map<string, { accountId: string; storeId: string; blocked: boolean; admins: Array<Record<string, unknown>>; ownerName: string; createdAt: Date | null }>();
    for (const user of users) {
      const accountId = String(user.accountId), storeId = String(user.storeId), key = accountId + ":" + storeId;
      let account = accounts.get(key);
      if (!account) {
        account = { accountId, storeId, blocked: false, admins: [], ownerName: "", createdAt: user.createdAt instanceof Date ? user.createdAt : null };
        accounts.set(key, account);
      }
      account.blocked ||= user.accountBlocked === true;
      const role = String(user.role || "");
      const entry = { id: String(user._id), username: String(user.username || ""), fullName: String(user.fullName || ""), email: String(user.email || ""), phone: String(user.phone || ""), role, active: user.active !== false, createdAt: user.createdAt instanceof Date ? user.createdAt.toISOString() : (typeof user.createdAt === "string" ? user.createdAt : null) };
      if (["owner", "مالك", "المالك"].includes(role)) account.ownerName ||= entry.fullName || entry.username;
      else account.admins.push(entry);
    }
    return NextResponse.json({ accounts: [...accounts.values()].map(a => ({ ...a, createdAt: a.createdAt?.toISOString() || null })) });
  } catch { return NextResponse.json({ error: "تعذر تحميل حسابات المؤسسات." }, { status: 503 }); }
}

export async function PATCH(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  try {
    const body = await request.json() as { accountId?: string; storeId?: string; userId?: string; action?: string; reason?: string };
    const users = (await getDb()).collection("users");
    if (body.userId && ["block-user", "unblock-user"].includes(String(body.action))) {
      if (!ObjectId.isValid(body.userId)) return NextResponse.json({ error: "معرّف المدير غير صالح." }, { status: 400 });
      const target = await users.findOne({ _id: new ObjectId(body.userId) });
      if (!target) return NextResponse.json({ error: "حساب المدير غير موجود." }, { status: 404 });
      if (!["admin", "مدير النظام"].includes(String(target.role || "").trim().toLowerCase())) return NextResponse.json({ error: "يمكن إيقاف حساب المدير فقط من هنا." }, { status: 403 });
      const active = body.action === "unblock-user";
      await users.updateOne({ _id: target._id, accountId: target.accountId, storeId: target.storeId }, { $set: { active, blockedAt: active ? null : new Date(), blockedReason: active ? "" : String(body.reason || "تم إيقاف حساب المدير بواسطة مالك النظام.").slice(0, 300) } });
      return NextResponse.json({ success: true, active });
    }
    const accountId = String(body.accountId || ""), storeId = String(body.storeId || "");
    if (!accountId || !storeId || accountId.length > 120 || storeId.length > 120 || !["block", "unblock"].includes(String(body.action))) return NextResponse.json({ error: "بيانات الحساب أو الإجراء غير صحيحة." }, { status: 400 });
    const filter = { accountId, storeId };
    if (!await users.countDocuments(filter)) return NextResponse.json({ error: "الحساب غير موجود." }, { status: 404 });
    const blocked = body.action === "block";
    const result = await users.updateMany(filter, { $set: {
      accountBlocked: blocked, accountBlockedAt: blocked ? new Date() : null,
      accountBlockedReason: blocked ? String(body.reason || "تم إيقاف الحساب بواسطة مالك النظام.").slice(0, 300) : ""
    } });
    return NextResponse.json({ success: true, blocked, affectedUsers: result.modifiedCount });
  } catch { return NextResponse.json({ error: "تعذر تحديث حالة الحساب." }, { status: 503 }); }
}

export async function DELETE(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  try {
    const body = await request.json() as { userId?: string }, userId = String(body.userId || "");
    if (!ObjectId.isValid(userId)) return NextResponse.json({ error: "معرّف المدير غير صالح." }, { status: 400 });
    const users = (await getDb()).collection("users"), target = await users.findOne({ _id: new ObjectId(userId) });
    if (!target) return NextResponse.json({ error: "حساب المدير غير موجود." }, { status: 404 });
    if (!["admin", "مدير النظام"].includes(String(target.role || "").trim().toLowerCase())) return NextResponse.json({ error: "الحذف متاح لحسابات المدير فقط، ولا يمكن حذف مالك المؤسسة من هنا." }, { status: 403 });
    const result = await users.deleteOne({ _id: target._id, accountId: target.accountId, storeId: target.storeId, role: target.role });
    if (!result.deletedCount) return NextResponse.json({ error: "لم يتم حذف حساب المدير." }, { status: 409 });
    return NextResponse.json({ success: true, deleted: true });
  } catch { return NextResponse.json({ error: "تعذر حذف حساب المدير." }, { status: 503 }); }
}
