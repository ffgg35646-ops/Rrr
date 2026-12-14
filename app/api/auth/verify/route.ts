import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const token = incoming.searchParams.get("token") || "";
  const target = new URL("/verify-email", request.url);
  if (token.length >= 32 && token.length <= 200) target.searchParams.set("token", token);
  else target.searchParams.set("invalid", "1");
  return NextResponse.redirect(target, 303);
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { token?: string };
    const token = String(body.token || "");
    if (token.length < 32 || token.length > 200) {
      return NextResponse.json({ error: "رابط التأكيد غير صالح أو منتهي الصلاحية." }, { status: 400 });
    }
    const db = await getDb();
    const result = await db.collection("users").updateOne(
      {
        emailVerificationHash: hashSecret(token),
        emailVerificationExpiresAt: { $gt: new Date() },
        emailVerified: { $ne: true }
      },
      {
        $set: { emailVerified: true, emailVerifiedAt: new Date() },
        $unset: { emailVerificationHash: "", emailVerificationExpiresAt: "" }
      }
    );
    if (result.modifiedCount !== 1) {
      return NextResponse.json({ error: "رابط التأكيد غير صالح أو انتهت صلاحيته أو تم استخدامه بالفعل." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, message: "تم تأكيد البريد الإلكتروني بنجاح. يمكنك تسجيل الدخول الآن." });
  } catch (error) {
    console.error("[auth/verify] Verification failed", error);
    return NextResponse.json({ error: "تعذر تأكيد البريد الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}
