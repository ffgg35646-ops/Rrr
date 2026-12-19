import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getAccountOwner } from "@/lib/owner-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const owner = await getAccountOwner(request);
    if (!owner) return NextResponse.json({ error: "إدارة الأجهزة المرتبطة متاحة لمالك المؤسسة أو المدير فقط." }, { status: 403 });
    const session = owner.session;
    const db = await getDb();
    const [links, licensedWindows] = await Promise.all([
      db.collection("device_links")
        .find({ accountId: session.accountId, storeId: session.storeId, status: "active", revokedAt: { $exists: false } })
        .sort({ createdAt: -1 })
        .toArray(),
      db.collection("license_devices")
        .find({
          platform: "windows",
          accountId: session.accountId,
          storeId: session.storeId,
          activatedAt: { $exists: true },
          linkStatus: "linked",
          blockedAt: { $exists: false }
        })
        .sort({ lastSeenAt: -1 })
        .toArray()
    ]);
    const now = Date.now();
    const deviceMap = new Map<string, {
      deviceId: string; label: string; online: boolean;
      lastSeenAt: string | null; createdAt: string | null; canUnlink: boolean;
    }>();
    for (const device of licensedWindows) {
      const id = String(device.deviceId || "");
      if (!id) continue;
      const lastSeen = device.lastSeenAt instanceof Date ? device.lastSeenAt : null;
      deviceMap.set(id, {
        deviceId: id,
        label: "جهاز Windows · " + id.slice(-6),
        online: Boolean(lastSeen && now - lastSeen.getTime() < 60_000),
        lastSeenAt: lastSeen?.toISOString() || null,
        createdAt: device.activatedAt instanceof Date ? device.activatedAt.toISOString() : null,
        canUnlink: false
      });
    }
    for (const link of links) {
      const id = String(link.deviceId || "");
      if (!id || deviceMap.has(id)) continue;
      const lastSeen = link.lastSeenAt instanceof Date ? link.lastSeenAt : null;
      deviceMap.set(id, {
        deviceId: id,
        label: "جهاز Windows · " + id.slice(-6),
        online: Boolean(lastSeen && now - lastSeen.getTime() < 60_000),
        lastSeenAt: lastSeen?.toISOString() || null,
        createdAt: link.createdAt instanceof Date ? link.createdAt.toISOString() : null,
        canUnlink: true
      });
    }
    const devices = [...deviceMap.values()];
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
