import type { NextRequest } from "next/server";

const DESKTOP_APP_ORIGIN = "rrr://app";
const ALLOWED_METHODS = "GET, POST, PATCH, DELETE, OPTIONS";
const ALLOWED_HEADERS = [
  "Authorization",
  "Content-Type",
  "x-rrr-client-id",
  "x-rrr-device-id",
  "x-rrr-sync-purpose"
].join(", ");

function desktopCorsHeaders(request: Request, initial?: HeadersInit) {
  const headers = new Headers(initial);
  if (request.headers.get("origin") !== DESKTOP_APP_ORIGIN) return headers;
  headers.set("Access-Control-Allow-Origin", DESKTOP_APP_ORIGIN);
  headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
  headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  headers.set("Access-Control-Max-Age", "86400");
  headers.append("Vary", "Origin");
  return headers;
}

export function desktopCorsResponse(request: Request, response: Response) {
  if (request.headers.get("origin") !== DESKTOP_APP_ORIGIN) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: desktopCorsHeaders(request, response.headers)
  });
}

export function desktopCorsOptions(request: Request) {
  return new Response(null, {
    status: 204,
    headers: desktopCorsHeaders(request)
  });
}

type ApiHandler = (request: Request) => Promise<Response> | Response;

export function withDesktopCors(handler: ApiHandler): ApiHandler {
  return async (request: Request) => {
    if (request.method === "OPTIONS") return desktopCorsOptions(request);
    const response = await handler(request);
    return desktopCorsResponse(request, response);
  };
}
