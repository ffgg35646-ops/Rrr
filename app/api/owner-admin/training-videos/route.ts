import { NextResponse } from "next/server";
import { GridFSBucket, ObjectId } from "mongodb";
import { finished } from "node:stream/promises";
import { getDb } from "@/lib/mongodb";
import { ownerAdminFromRequest } from "@/lib/owner-admin";

export const runtime = "nodejs";
const bucket = async () => new GridFSBucket(await getDb(), { bucketName: "training_videos" });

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
    const file = form.get("file");
    if (!title || !(file instanceof File)) return NextResponse.json({ error: "اكتب اسم الدرس واختر ملف فيديو." }, { status: 400 });
    if (!file.type.startsWith("video/")) return NextResponse.json({ error: "الملف المختار ليس فيديو." }, { status: 400 });
    if (file.size < 1 || file.size > 1024 * 1024 * 1024) return NextResponse.json({ error: "حجم الفيديو يجب ألا يتجاوز 1 جيجابايت." }, { status: 400 });
    const grid = await bucket();
    const upload = grid.openUploadStream(file.name.slice(0, 180), { contentType: file.type, metadata: { title, contentType: file.type, uploadedAt: new Date() } });
    upload.end(Buffer.from(await file.arrayBuffer()));
    await finished(upload);
    return NextResponse.json({ video: { id: String(upload.id), title, filename: file.name, size: file.size, createdAt: new Date().toISOString() } }, { status: 201 });
  } catch { return NextResponse.json({ error: "تعذر رفع الفيديو إلى قاعدة البيانات. تحقق من اتصال MongoDB ومساحة التخزين." }, { status: 503 }); }
}

export async function DELETE(request: Request) {
  if (!ownerAdminFromRequest(request)) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "معرّف الدرس غير صحيح." }, { status: 400 });
  try { await (await bucket()).delete(new ObjectId(id)); return NextResponse.json({ ok: true }); }
  catch { return NextResponse.json({ error: "تعذر حذف الفيديو." }, { status: 503 }); }
}
