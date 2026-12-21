import { createSign } from "node:crypto";
import { NextResponse } from "next/server";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return new Response("Same-origin QZ signing requests only.", { status: 403 });
    }
    const token = bearerToken(request);
    const session = verifySession(token);
    const device = session?.storeId && session.accountId ? null : await getActiveDevice(request);
    const hasSession = Boolean(session?.sub && session.storeId && session.accountId);
    if (!hasSession && !device) {
      return new Response("يجب تسجيل الدخول بحساب مرتبط لاستخدام خدمة توقيع QZ Tray.", { status: 401 });
    }
    const retryAfter = await rateLimitExceeded([{
      scope: "qz-signature",
      identity: requestIp(request),
      limit: 60,
      windowMs: 60_000
    }]);
    if (retryAfter) {
      return new Response("Too many QZ signing requests.", {
        status: 429,
        headers: { "Retry-After": String(retryAfter) }
      });
    }
    const body = await request.json().catch(() => null) as { request?: unknown } | null;
    const message = typeof body?.request === "string" ? body.request : "";
    if (!message || message.length > 20_000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(message)) {
      return new Response("Invalid QZ signing payload.", { status: 400 });
    }
    const privateKey = String(process.env.QZ_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
    if (!privateKey.includes("BEGIN") || !privateKey.includes("PRIVATE KEY")) {
      return new Response("QZ_PRIVATE_KEY is not configured.", { status: 503 });
    }
    const signer = createSign("RSA-SHA512");
    signer.update(message, "utf8");
    signer.end();
    const signature = signer.sign(privateKey, "base64");
    return new Response(signature, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
    });
  } catch (error) {
    console.error("[qz/sign] signature failed", error);
    return NextResponse.json({ error: "تعذر توقيع طلب QZ Tray." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
