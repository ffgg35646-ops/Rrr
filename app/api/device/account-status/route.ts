import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getAccountOwner } from "@/lib/owner-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const owner = await getAccountOwner(request);
    if (!owner) return NextResponse.json({ error: "إدارة الأجهزة المرتبطة متاحة لمالك المؤسسة أو المدير فقط." }, { status: 403 });
    const session = owner.session;
    const links = await (await getDb()).collection("device_links")
      .find({ accountId: session.accountId, storeId: session.storeId, status: "active", revokedAt: { $exists: false } })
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
