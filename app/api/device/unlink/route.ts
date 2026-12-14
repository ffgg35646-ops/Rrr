import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const session = verifySession(bearerToken(request));
    if (!session?.accountId || !ObjectId.isValid(session.sub)) return NextResponse.json({ error: "سجل الدخول أولًا." }, { status: 401 });
    const db = await getDb();
    const actor = await db.collection("users").findOne({ _id: new ObjectId(session.sub), accountId: session.accountId });
    if (!actor || actor.active === false) return NextResponse.json({ error: "الحساب غير نشط ولا يمكنه فك ربط الأجهزة." }, { status: 403 });
    if (!session.legacyOwner && !["owner", "admin"].includes(String(actor.role || ""))) {
      return NextResponse.json({ error: "فك ربط برنامج Windows متاح لمالك المنشأة أو المدير فقط." }, { status: 403 });
    }
    const result = await db.collection("device_links").updateMany(
      { accountId: session.accountId, status: { $in: ["active", "pending"] }, revokedAt: { $exists: false } },
      { $set: { status: "revoked", revokedAt: new Date() }, $unset: { tokenHash: "", accountLock: "", deviceLock: "" } }
    );
    return NextResponse.json({ ok: true, revoked: result.modifiedCount, message: "تم فك ربط الجهاز. لم يتم حذف بياناته المحلية أو بيانات المحل." });
  } catch {
    return NextResponse.json({ error: "تعذر فك الربط." }, { status: 503 });
  }
}
