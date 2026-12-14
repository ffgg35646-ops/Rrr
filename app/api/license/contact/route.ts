import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const record = await (await getDb()).collection("owner_admin_settings").findOne({ _id: "owner-global" });
    return NextResponse.json({ whatsapp: String(record?.whatsapp || "") });
  } catch {
    return NextResponse.json({ whatsapp: "" });
  }
}
