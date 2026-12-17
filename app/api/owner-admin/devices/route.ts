import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";
import { type LicenseDeviceRecord, type LicensePlatform, licenseDeviceKey } from "@/lib/license-device";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const records = await (await getDb()).collection<LicenseDeviceRecord>("license_devices")
      .find({})
      .sort({ lastSeenAt: -1 })
      .limit(1000)
      .toArray();
    return NextResponse.json({
      devices: records.map((item) => ({
        deviceId: item.deviceId,
        platform: item.platform,
        name: item.name || item.fullName || item.displayName || item.username || "—",
        username: item.username || "—",
        activationCodeId: item.activationCodeId || null,
        linkStatus: item.linkStatus || null,
        accountId: item.accountId || null,
        storeId: item.storeId || null,
        firstSeenAt: item.firstSeenAt,
        lastSeenAt: item.lastSeenAt,
        trialEndsAt: item.trialEndsAt,
        activatedAt: item.activatedAt || null,
        status: item.blockedAt ? "blocked" : item.activatedAt ? "active" : item.trialEndsAt && item.trialEndsAt.getTime() <= Date.now() ? "activation_required" : "trial",
        blockedAt: item.blockedAt || null,
        blockedReason: item.blockedReason || "",
        userAgent: item.userAgent || ""
      }))
    });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل الأجهزة حاليًا." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const body = await request.json() as {
      deviceId?: string; platform?: string; action?: string; reason?: string
    };
    const deviceId = String(body.deviceId || "");
    const platform = body.platform === "web" || body.platform === "windows" ? body.platform as LicensePlatform : null;
    const action = body.action;
    if (!/^[a-zA-Z0-9_-]{12,120}$/.test(deviceId) || !platform || (action !== "block" && action !== "unblock")) {
      return NextResponse.json({ error: "بيانات الجهاز أو الإجراء غير صالح." }, { status: 400 });
    }

    const db = await getDb();
    const devices = db.collection<LicenseDeviceRecord>("license_devices");
    const key = licenseDeviceKey(platform, deviceId);
    const current = await devices.findOne({ _id: key });
    if (!current) return NextResponse.json({ error: "الجهاز غير موجود." }, { status: 404 });

    const linkedFilter = current.activationCodeId && current.linkStatus === "linked"
      ? { activationCodeId: current.activationCodeId }
      : { _id: key };
    if (action === "block") {
      await devices.updateMany(linkedFilter, {
        $set: {
          blockedAt: new Date(),
          blockedReason: String(body.reason || "تم الحظر بواسطة مالك النظام.").slice(0, 300),
          status: "blocked"
        }
      });
    } else {
      const now = new Date();
      const status = current.activatedAt ? "active" : current.trialEndsAt.getTime() > now.getTime() ? "trial" : "activation_required";
      const linkedRecords = await devices.find(linkedFilter).toArray();
      await devices.updateMany(linkedFilter, {
        $set: { status: current.activatedAt ? "active" : status },
        $unset: { blockedAt: "", blockedReason: "" }
      });
    }
    const affectedCount = current.activationCodeId && current.linkStatus === "linked"
      ? await devices.countDocuments({ activationCodeId: current.activationCodeId })
      : 1;
    return NextResponse.json({ ok: true, affectedCount, message: action === "block" ? (affectedCount > 1 ? "تم حظر البرنامج والموقع المرتبطين بهذا الترخيص." : "تم حظر الجهاز.") : (affectedCount > 1 ? "تم رفع الحظر عن البرنامج والموقع المرتبطين بهذا الترخيص." : "تم رفع الحظر عن الجهاز.") });
  } catch {
    return NextResponse.json({ error: "تعذر تحديث حالة الجهاز حاليًا." }, { status: 503 });
  }
}
