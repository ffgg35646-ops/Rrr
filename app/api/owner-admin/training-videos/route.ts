import { NextResponse } from "next/server";
import { GridFSBucket } from "mongodb";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";

export const runtime = "nodejs";
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const bucket = async () => new GridFSBucket(await getDb(), { bucketName: "training_videos" });

function chunkBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (value && typeof value === "object") {
    const binary = value as {
      value?: (asRaw?: boolean) => Uint8Array | Buffer;
      buffer?: Uint8Array;
      position?: number;
    };
    if (typeof binary.value === "function") return Buffer.from(binary.value(true));
    if (binary.buffer instanceof Uint8Array) {
      return Buffer.from(binary.buffer.subarray(0, Number(binary.position ?? binary.buffer.length)));
    }
  }
  return Buffer.alloc(0);
}

export async function GET(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  try {
    const files = await (await bucket()).find({}).sort({ uploadDate: -1 }).toArray();
    return NextResponse.json({ videos: files.map(file => ({
      id: String(file._id), title: String(file.metadata?.title || file.filename),
      filename: file.filename, size: file.length, createdAt: file.uploadDate?.toISOString() || ""
    })) });
  } catch { return NextResponse.json({ error: "تعذر تحميل قائمة الفيديوهات." }, { status: 503 }); }
}

export async function POST(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  try {
    const form = await request.formData();
    const title = String(form.get("title") || "").trim().slice(0, 120);
    const uploadId = String(form.get("uploadId") || "").slice(0, 80);
    const filename = String(form.get("filename") || "").slice(0, 180);
    const contentType = String(form.get("contentType") || "");
    const totalBytes = Number(form.get("totalBytes"));
    const chunkIndex = Number(form.get("chunkIndex"));
    const totalChunks = Number(form.get("totalChunks"));
    const chunk = form.get("chunk");
    if (!title || !/^[a-zA-Z0-9-]{12,80}$/.test(uploadId) || !filename || !contentType.startsWith("video/") ||
        !Number.isSafeInteger(totalBytes) || totalBytes < 1 || totalBytes > MAX_VIDEO_BYTES ||
        !Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 400 ||
        chunkIndex < 0 || chunkIndex >= totalChunks || !(chunk instanceof File)) {
      return NextResponse.json({ error: "بيانات رفع الفيديو غير مكتملة أو غير صحيحة." }, { status: 400 });
    }
    const expectedChunks = Math.ceil(totalBytes / (3 * 1024 * 1024));
    const expectedChunkBytes = chunkIndex === totalChunks - 1
      ? totalBytes - (3 * 1024 * 1024 * (totalChunks - 1))
      : 3 * 1024 * 1024;
    if (totalChunks !== expectedChunks || chunk.size !== expectedChunkBytes) {
      return NextResponse.json({ error: "حجم أجزاء الفيديو لا يطابق حجم الملف المعلن." }, { status: 400 });
    }
    const db = await getDb();
    const chunks = db.collection("training_video_upload_chunks");
    await chunks.updateOne({ uploadId, index: chunkIndex }, { $set: {
      index: chunkIndex, title, filename, contentType, totalBytes, totalChunks,
      data: Buffer.from(await chunk.arrayBuffer()), createdAt: new Date()
    } }, { upsert: true });
    if (chunkIndex !== totalChunks - 1) return NextResponse.json({ ok: true, received: chunkIndex + 1, total: totalChunks });
    const received = await chunks.countDocuments({ uploadId });
    if (received !== totalChunks) return NextResponse.json({ error: "بعض أجزاء الفيديو لم تصل بعد. أعد المحاولة." }, { status: 409 });
    const uploadParts = await chunks.find({ uploadId }).sort({ index: 1 }).toArray();
    const partBuffers = uploadParts.map(part => chunkBuffer(part.data));
    const actualBytes = partBuffers.reduce((sum, part) => sum + part.length, 0);
    const metadataMatches = uploadParts.every((part, index) =>
      Number(part.index) === index &&
      Number(part.totalChunks) === totalChunks &&
      Number(part.totalBytes) === totalBytes &&
      String(part.filename) === filename &&
      String(part.contentType) === contentType &&
      String(part.title) === title
    );
    if (!metadataMatches || actualBytes !== totalBytes) {
      return NextResponse.json({ error: "أجزاء الفيديو غير مكتملة أو لا تتطابق مع بيانات الملف." }, { status: 409 });
    }
    const grid = await bucket();
    const upload = grid.openUploadStream(filename, { contentType, metadata: { title, contentType, uploadedAt: new Date() } });
    const source = Readable.from((async function* () {
      for (const part of partBuffers) yield part;
    })());
    try {
      await pipeline(source, upload);
      await chunks.deleteMany({ uploadId });
    } catch (error) {
      await chunks.deleteMany({ uploadId }).catch(() => undefined);
      throw error;
    }
    return NextResponse.json({ video: { id: String(upload.id), title, filename, size: totalBytes, createdAt: new Date().toISOString() } }, { status: 201 });
  } catch { return NextResponse.json({ error: "تعذر رفع الفيديو إلى قاعدة البيانات. تحقق من اتصال MongoDB ومساحة التخزين." }, { status: 503 }); }
}

export async function DELETE(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  const { ObjectId } = await import("mongodb");
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "معرّف الدرس غير صحيح." }, { status: 400 });
  try { await (await bucket()).delete(new ObjectId(id)); return NextResponse.json({ ok: true }); }
  catch { return NextResponse.json({ error: "تعذر حذف الفيديو." }, { status: 503 }); }
}
