import { NextResponse } from "next/server";
import { withDesktopCors, desktopCorsOptions } from "@/lib/desktop-cors";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { accountLicenseDeviceId } from "@/lib/license-device";

export const runtime = "nodejs";

type SyncModeName = "manual" | "auto-web" | "auto-windows";
type SyncSide = "web" | "windows";

type SyncModeRecord = {
  _id: string;
  mode: SyncModeName;
  intervalSeconds: 10 | 60;
  ownerSide: SyncSide | null;
  updatedAt: Date;
  updatedBy: SyncSide;
  ownerClientId?: string | null;
  lastRunAt?: Date;
};

async function getIdentity(request: Request) {
  const session = verifySession(bearerToken(request));
  if (session?.storeId) {
    return {
      storeId: String(session.storeId),
      accountId: String(session.accountId || ""),
      userId: String(session.sub || ""),
      legacyOwner: Boolean(session.legacyOwner),
      side: "web" as const,
      clientId: accountLicenseDeviceId(String(session.accountId || ""), String(session.storeId))
    };
  }

  const device = await getActiveDevice(request);
  if (!device) return null;
  return {
    storeId: String(device.storeId),
    accountId: String(device.accountId),
    side: "windows" as const,
    clientId: String(device.deviceId).slice(0, 120)
  };
}

async function validateWebIdentity(
  identity: Awaited<ReturnType<typeof getIdentity>>,
  db: Awaited<ReturnType<typeof getDb>>,
  requireAdmin: boolean
): Promise<string | null> {
  if (!identity || identity.side !== "web") return null;
  if (!ObjectId.isValid(identity.userId)) return "انتهت جلسة الدخول.";
  const actor = await db.collection("users").findOne({
    _id: new ObjectId(identity.userId),
    accountId: identity.accountId
  });
  if (!actor || actor.active === false || actor.accountBlocked === true) return "حساب المؤسسة موقوف أو لا يملك صلاحية الوصول.";
  if (requireAdmin && !identity.legacyOwner && !["owner", "admin"].includes(String(actor.role || ""))) {
    return "تغيير وضع المزامنة العام متاح لمالك المنشأة أو المدير فقط.";
  }
  return null;
}

function normalizeMode(value: unknown): SyncModeName | null {
  return value === "manual" || value === "auto-web" || value === "auto-windows" ? value : null;
}

function normalizeInterval(value: unknown): 10 | 60 {
  return Number(value) === 10 ? 10 : 60;
}

function publicMode(record?: SyncModeRecord | null) {
  const mode = record?.mode || "manual";
  return {
    mode,
    ownerSide: record?.ownerSide || (mode === "auto-web" ? "web" : mode === "auto-windows" ? "windows" : null),
    intervalSeconds: normalizeInterval(record?.intervalSeconds),
    updatedAt: record?.updatedAt instanceof Date ? record.updatedAt.toISOString() : null,
    lastRunAt: record?.lastRunAt instanceof Date ? record.lastRunAt.toISOString() : null
  };
}

async function getmode(request: Request) {
  try {
    const identity = await getIdentity(request);
    if (!identity) return NextResponse.json({ error: "سجل الدخول أو اربط الجهاز أولًا." }, { status: 401 });

    const db = await getDb();
    const identityError = await validateWebIdentity(identity, db, false);
    if (identityError) return NextResponse.json({ error: identityError }, { status: 403 });
    const record = await db.collection<SyncModeRecord>("sync_modes").findOne({ _id: identity.storeId });
    const linkedDevice = await db.collection("license_devices").findOne({
      platform: "windows",
      accountId: identity.accountId,
      storeId: identity.storeId,
      activatedAt: { $exists: true },
      linkStatus: "linked",
      blockedAt: { $exists: false }
    }) || await db.collection("device_links").findOne({
      accountId: identity.accountId,
      storeId: identity.storeId,
      status: "active",
      revokedAt: { $exists: false }
    });
    const lastSeenAt = linkedDevice?.lastSeenAt instanceof Date ? linkedDevice.lastSeenAt : null;
    return NextResponse.json({
      ...publicMode(record),
      side: identity.side,
      linked: Boolean(linkedDevice),
      otherOnline: Boolean(lastSeenAt && Date.now() - lastSeenAt.getTime() < 60_000),
      isOwner: Boolean(record && record.mode !== "manual" && record.ownerSide === identity.side && (identity.side === "web" || record.ownerClientId === identity.clientId)),
      serverTime: new Date().toISOString()
    });
  } catch {
    return NextResponse.json({ error: "تعذر قراءة وضع المزامنة حاليًا، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}

async function postmode(request: Request) {
  try {
    const identity = await getIdentity(request);
    if (!identity) return NextResponse.json({ error: "سجل الدخول أو اربط الجهاز أولًا." }, { status: 401 });

    const body = await request.json() as { mode?: unknown; intervalSeconds?: unknown };
    const requestedMode = normalizeMode(body.mode);
    if (!requestedMode) return NextResponse.json({ error: "وضع المزامنة غير صالح." }, { status: 400 });

    if (requestedMode === "auto-web" && identity.side !== "web") {
      return NextResponse.json({ error: "تفعيل التلقائي من الويب يتطلب فتح الموقع." }, { status: 403 });
    }
    if (requestedMode === "auto-windows" && identity.side !== "windows") {
      return NextResponse.json({ error: "تفعيل التلقائي من Windows يتطلب فتح برنامج Windows." }, { status: 403 });
    }

    const db = await getDb();
    const identityError = await validateWebIdentity(identity, db, true);
    if (identityError) return NextResponse.json({ error: identityError }, { status: 403 });
    const collection = db.collection<SyncModeRecord>("sync_modes");
    const current = await collection.findOne({ _id: identity.storeId });
    const currentMode = current?.mode || "manual";
    const currentOwner = current?.ownerSide || (currentMode === "auto-web" ? "web" : currentMode === "auto-windows" ? "windows" : null);

    // Only the side that enabled automatic mode may turn it off. The other
    // side's three controls stay disabled until the owner returns and stops it.
    const currentOwnerClientId = current?.ownerClientId || "";
    if (currentMode !== "manual" && (currentOwner !== identity.side || (identity.side !== "web" && currentOwnerClientId !== identity.clientId))) {
      return NextResponse.json({
        error: currentOwner === "web"
          ? "التحديث التلقائي مفعّل من الويب. أوقفه من الموقع أولًا قبل تغيير الوضع."
          : "التحديث التلقائي مفعّل من Windows. أوقفه من البرنامج أولًا قبل تغيير الوضع.",
        ...publicMode(current)
      }, { status: 409 });
    }

    if (requestedMode.startsWith("auto-")) {
      const linked = await db.collection("license_devices").findOne({
        platform: "windows",
        accountId: identity.accountId,
        storeId: identity.storeId,
        activatedAt: { $exists: true },
        linkStatus: "linked",
        blockedAt: { $exists: false }
      }) || await db.collection("device_links").findOne({
        accountId: identity.accountId,
        storeId: identity.storeId,
        status: "active",
        revokedAt: { $exists: false }
      });
      if (!linked) return NextResponse.json({ error: "اربط برنامج Windows بحساب الموقع أولًا لتفعيل المزامنة التلقائية." }, { status: 409 });
    }

    const next: SyncModeRecord = {
      _id: identity.storeId,
      mode: requestedMode,
      ownerSide: requestedMode === "manual" ? null : identity.side,
      intervalSeconds: normalizeInterval(body.intervalSeconds ?? current?.intervalSeconds),
      updatedAt: new Date(),
      updatedBy: identity.side,
      ownerClientId: requestedMode === "manual" ? null : identity.clientId,
      ...(requestedMode === "manual" ? {} : current?.lastRunAt ? { lastRunAt: current.lastRunAt } : {})
    };

    if (!current) {
      try {
        await collection.insertOne(next);
      } catch {
        const raced = await collection.findOne({ _id: identity.storeId });
        return NextResponse.json({
          error: "تم تغيير وضع المزامنة من الجهاز الآخر في نفس الوقت. حدّث الصفحة وحاول مرة أخرى.",
          ...publicMode(raced)
        }, { status: 409 });
      }
    } else {
      const { _id: _ignoredId, ...fields } = next;
      const result = await collection.updateOne(
        {
          _id: identity.storeId,
          mode: currentMode,
          ownerSide: current.ownerSide ?? null,
          ownerClientId: current.ownerClientId ?? null
        },
        { $set: fields }
      );
      if (result.matchedCount !== 1) {
        const raced = await collection.findOne({ _id: identity.storeId });
        return NextResponse.json({
          error: "تم تغيير وضع المزامنة من الجهاز الآخر في نفس الوقت. حدّث الصفحة وحاول مرة أخرى.",
          ...publicMode(raced)
        }, { status: 409 });
      }
    }

    const linkedAfterSave = await db.collection("license_devices").findOne({
      platform: "windows",
      accountId: identity.accountId,
      storeId: identity.storeId,
      activatedAt: { $exists: true },
      linkStatus: "linked",
      blockedAt: { $exists: false }
    }) || await db.collection("device_links").findOne({
      accountId: identity.accountId,
      storeId: identity.storeId,
      status: "active",
      revokedAt: { $exists: false }
    });
    return NextResponse.json({
      ok: true,
      ...publicMode(next),
      side: identity.side,
      linked: Boolean(linkedAfterSave),
      isOwner: Boolean(requestedMode !== "manual" && next.ownerClientId === identity.clientId)
    });
  } catch {
    return NextResponse.json({ error: "تعذر تغيير وضع المزامنة الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}


export const GET = withDesktopCors(getmode);
export const POST = withDesktopCors(postmode);
export function OPTIONS(request: Request) { return desktopCorsOptions(request); }
