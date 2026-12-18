import { GridFSBucket, ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { Readable } from "node:stream";

export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  try {
    const db = await getDb();
    const bucket = new GridFSBucket(db, { bucketName: "training_videos" });
    const file = await db.collection("training_videos.files").findOne({ _id: new ObjectId(id) });
    if (!file) return new Response("Not found", { status: 404 });
    const size = Number(file.length || 0);
    const range = request.headers.get("range");
    let start = 0;
    let end = Math.max(0, size - 1);
    let status = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2]) || size <= 0) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
      if (match[1]) start = Number(match[1]);
      if (match[2]) end = Number(match[2]);
      if (!match[1] && match[2]) start = Math.max(0, size - Number(match[2]));
      if (start > end || start >= size || !Number.isFinite(start) || !Number.isFinite(end) || end < 0) {
        return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
      }
      end = Math.min(end, size - 1);
      status = 206;
    }
    const stream = bucket.openDownloadStream(new ObjectId(id), { start, end: end + 1 });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status,
      headers: {
        "Content-Type": String(file.metadata?.contentType || "video/mp4"),
        "Content-Length": String(end - start + 1),
        "Content-Disposition": "inline",
        "Accept-Ranges": "bytes",
        ...(status === 206 ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
        "Cache-Control": "public, max-age=3600"
      }
    });
  } catch { return new Response("Video unavailable", { status: 503 }); }
}
