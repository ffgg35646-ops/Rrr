import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const certificate = String(process.env.QZ_CERTIFICATE || "").trim();
  if (!certificate) {
    return new Response("QZ_CERTIFICATE is not configured.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
  return new Response(certificate + (certificate.endsWith("\n") ? "" : "\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
