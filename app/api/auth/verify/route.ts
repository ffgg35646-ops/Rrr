import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { hashSecret } from "@/lib/device-sync-auth";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get("token") || "";
    if (token.length < 32 || token.length > 200) return NextResponse.redirect(new URL("/?verification=invalid", request.url));
    const retryAfter = await rateLimitExceeded([
      { scope: "auth-verify-ip", identity: requestIp(request), limit: 40, windowMs: 15 * 60 * 1000 },
      { scope: "auth-verify-token", identity: hashSecret(token), limit: 8, windowMs: 15 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.redirect(new URL("/?verification=error", request.url));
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
