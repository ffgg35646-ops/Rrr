import { NextResponse } from "next/server";

const DESKTOP_ORIGIN = "rrr://app";

function licenseCorsHeaders(request: Request, initial?: HeadersInit) {
  const headers = new Headers(initial);
  const origin = request.headers.get("origin");
  if (origin === DESKTOP_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", DESKTOP_ORIGIN);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "86400");
    headers.set("Vary", "Origin");
  }
  return headers;
}

export function licenseJson(request: Request, body: unknown, init: ResponseInit = {}) {
  return NextResponse.json(body, {
    ...init,
    headers: licenseCorsHeaders(request, init.headers)
  });
}

export function licenseOptions(request: Request) {
  return new Response(null, {
    status: 204,
    headers: licenseCorsHeaders(request)
  });
}
