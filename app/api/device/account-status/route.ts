import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const session = verifySession(bearerToken(request));
    if (!session?.accountId) return NextResponse.json({ error: "سجل الدخول أولًا." }, { status: 401 });
    const link = await (await getDb()).collection("device_links").findOne({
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
