import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest, newActivationCode, hashOwnerCode } from "@/lib/owner-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const records = await (await getDb()).collection("activation_codes")
      .find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    return NextResponse.json({
      codes: records.map((item) => ({
        id: String(item._id),
        lastFour: String(item.codeLastFour || ""),
        createdAt: item.createdAt,
        status: item.status || "active",
        web: item.uses?.web ? { username: item.uses.web.username, deviceId: item.uses.web.deviceId, usedAt: item.uses.web.usedAt } : null,
        windows: item.uses?.windows ? { username: item.uses.windows.username, deviceId: item.uses.windows.deviceId, usedAt: item.uses.windows.usedAt } : null
      }))
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر تحميل أكواد التفعيل.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = ownerAdminFromRequest(request);
    if (!admin) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    const code = newActivationCode();
    const db = await getDb();
    const result = await db.collection("activation_codes").insertOne({
      codeHash: hashOwnerCode(code),
      codeLastFour: code.slice(-4),
      status: "active",
      uses: {},
      createdAt: new Date(),
      createdBy: admin.username
    });
    return NextResponse.json({
      ok: true,
      code,
      id: String(result.insertedId),
      message: "الكود صالح لاستخدام واحد على الويب واستخدام واحد على Windows. كل نوع له استخدام مستقل."
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر إنشاء كود التفعيل.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
