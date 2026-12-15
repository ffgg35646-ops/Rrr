import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { getDb } from "@/lib/mongodb";
import type { Document } from "mongodb";

export type RateLimitDimension = {
  scope: string;
  identity: string;
  limit: number;
  windowMs: number;
};

export async function rateLimitExceeded(dimensions: RateLimitDimension[]): Promise<number | null> {
  const db = await getDb();
  const counters = db.collection<Document & { _id: string; count?: number; expiresAt: Date; scope: string }>("api_rate_limits");
  await counters.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  const now = Date.now();
  let retryAfter = 0;
  for (const dimension of dimensions) {
    const identity = String(dimension.identity || "unknown").trim().toLowerCase().slice(0, 256);
    const windowMs = Math.max(1000, dimension.windowMs);
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const windowEnd = windowStart + windowMs;
    const id = createHash("sha256")
      .update(dimension.scope + "\0" + identity + "\0" + String(windowStart))
      .digest("hex");

    const bucket = await counters.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(windowEnd), scope: dimension.scope } },
      { upsert: true, returnDocument: "after", projection: { count: 1 } }
    );
    if (Number(bucket?.count || 0) > dimension.limit) {
      retryAfter = Math.max(retryAfter, Math.ceil((windowEnd - now) / 1000));
    }
  }
  return retryAfter > 0 ? retryAfter : null;
}

export function requestIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim() || "";
  if (isIP(real) !== 0) return real;

  // When the hosting proxy does not provide x-real-ip, use the nearest
  // syntactically valid address in the forwarded chain, not the client-
  // supplied first entry.
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const candidates = forwarded.split(",").map((value) => value.trim()).reverse();
  return candidates.find((value) => isIP(value) !== 0) || "unknown";
}
