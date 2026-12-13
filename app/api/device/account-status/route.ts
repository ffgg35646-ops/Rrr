import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const session = verifySession(bearerToken(request));
    if (!session?.accountId) return NextResponse.json({ error: "سجل الدخول أولًا." }, { status: 401 });
    const links = await (await getDb()).collection("device_links")
      .find({ accountId: session.accountId, status: "active", revokedAt: { $exists: false } })
      .sort({ createdAt: -1 })
      .toArray();
    const now = Date.now();
    const devices = links.map((link) => {
      const lastSeen = link.lastSeenAt instanceof Date ? link.lastSeenAt : null;
      const online = Boolean(lastSeen && now - lastSeen.getTime() < 60_000);
      return {
        deviceId: String(link.deviceId || ""),
        label: "جهاز Windows · " + String(link.deviceId || "").slice(-6),
        online,
        lastSeenAt: lastSeen?.toISOString() || null,
        createdAt: link.createdAt instanceof Date ? link.createdAt.toISOString() : null
      };
    });
    return NextResponse.json({
      linked: devices.length > 0,
      online: devices.some(device => device.online),
      deviceCount: devices.length,
      devices
    });
  } catch {
    return NextResponse.json({ error: "تعذر قراءة حالة الأجهزة." }, { status: 503 });
  }
}
