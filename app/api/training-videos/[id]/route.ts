import { GridFSBucket, ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { Readable } from "node:stream";

export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
  try {
    const db = await getDb();
    const bucket = new GridFSBucket(db, { bucketName: "training_videos" });
    const file = await db.collection("training_videos.files").findOne({ _id: new ObjectId(id) });
    if (!file) return new Response("Not found", { status: 404 });
    const stream = bucket.openDownloadStream(new ObjectId(id));
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": String(file.contentType || file.metadata?.contentType || "video/mp4"),
        "Content-Length": String(file.length),
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=3600"
      }
    });
  } catch { return new Response("Video unavailable", { status: 503 }); }
}
