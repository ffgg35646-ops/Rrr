import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const session = verifySession(bearerToken(request));
    if (!session?.accountId || !ObjectId.isValid(session.sub)) return NextResponse.json({ error: "سجل الدخول أولًا." }, { status: 401 });
    const db = await getDb();
    const actor = await db.collection("users").findOne({ _id: new ObjectId(session.sub), accountId: session.accountId });
    if (!actor || actor.active === false) return NextResponse.json({ error: "الحساب غير نشط ولا يملك صلاحية الوصول." }, { status: 403 });
    const link = await db.collection("device_links").findOne({
      accountId: session.accountId, status: "active", revokedAt: { $exists: false }
    });
    if (!link) return NextResponse.json({ linked: false, online: false });
    const lastSeen = link.lastSeenAt instanceof Date ? link.lastSeenAt : null;
    const online = Boolean(lastSeen && Date.now() - lastSeen.getTime() < 60_000);
    return NextResponse.json({ linked: true, online, lastSeenAt: lastSeen?.toISOString() || null });
  } catch {
    return NextResponse.json({ error: "تعذر قراءة حالة البرنامج." }, { status: 503 });
  }
}
