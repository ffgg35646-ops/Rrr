import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { getAccountOwner } from "@/lib/owner-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const owner = await getAccountOwner(request);
    if (!owner) return NextResponse.json({ error: "فك ربط الأجهزة متاح لمالك المؤسسة أو المدير فقط." }, { status: 403 });
    const session = owner.session;
    const body = await request.json().catch(() => ({})) as { deviceId?: string };
    const deviceId = String(body.deviceId || "").trim();
    const filter: Record<string, unknown> = {
      accountId: session.accountId,
      storeId: session.storeId,
      status: { $in: ["active", "pending"] },
      revokedAt: { $exists: false }
    };
    if (deviceId) filter.deviceId = deviceId;
    const result = await (await getDb()).collection("device_links").updateMany(
      filter,
      { $set: { status: "revoked", revokedAt: new Date() }, $unset: { tokenHash: "", accountLock: "", deviceLock: "" } }
    );
    return NextResponse.json({
      ok: true,
      revoked: result.modifiedCount,
      message: deviceId
        ? "تم فك ربط الجهاز المحدد. لم يتم حذف بياناته."
        : "تم فك ربط جميع الأجهزة. لم يتم حذف البيانات المحلية أو بيانات المحل."
    });
  } catch {
    return NextResponse.json({ error: "تعذر فك الربط." }, { status: 503 });
  }
}
