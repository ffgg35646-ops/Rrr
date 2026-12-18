import { NextResponse } from "next/server";
import { GridFSBucket } from "mongodb";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";
export async function GET() {
  try {
    const files = await new GridFSBucket(await getDb(), { bucketName: "training_videos" }).find({}).sort({ uploadDate: -1 }).toArray();
    return NextResponse.json({ videos: files.map(file => ({ id: String(file._id), title: String(file.metadata?.title || file.filename), size: file.length, createdAt: file.uploadDate?.toISOString() || "" })) });
  } catch { return NextResponse.json({ videos: [] }); }
}
