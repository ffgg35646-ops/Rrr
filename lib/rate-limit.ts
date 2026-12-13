import { createHash } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import type { Document } from "mongodb";

export type RateLimitDimension = {
  scope: string;
  identity: string;
  limit: number;
  windowMs: number;
};

/**
 * Persistent fixed-window rate limiting backed by MongoDB, so limits are shared
 * by serverless instances instead of resetting on each function invocation.
 * Returns the longest retry delay in seconds, or null when all limits pass.
 */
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

    await counters.updateOne(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(windowEnd), scope: dimension.scope } },
      { upsert: true }
    );
    const bucket = await counters.findOne({ _id: id }, { projection: { count: 1 } });
    if (Number(bucket?.count || 0) > dimension.limit) {
      retryAfter = Math.max(retryAfter, Math.ceil((windowEnd - now) / 1000));
    }
  }
  return retryAfter > 0 ? retryAfter : null;
}

export function requestIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = request.headers.get("x-real-ip")?.trim();
  return forwarded || real || "unknown";
}
