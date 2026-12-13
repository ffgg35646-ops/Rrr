import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get("token") || "";
    if (token.length < 32 || token.length > 200) return NextResponse.redirect(new URL("/?verification=invalid", request.url));
    const db = await getDb();
    const result = await db.collection("users").updateOne(
      { emailVerificationHash: hashSecret(token), emailVerificationExpiresAt: { $gt: new Date() }, emailVerified: { $ne: true } },
      { $set: { emailVerified: true, emailVerifiedAt: new Date() }, $unset: { emailVerificationHash: "", emailVerificationExpiresAt: "" } }
    );
    return NextResponse.redirect(new URL(result.modifiedCount === 1 ? "/?verification=success" : "/?verification=expired", request.url));
  } catch {
    return NextResponse.redirect(new URL("/?verification=error", request.url));
  }
}
