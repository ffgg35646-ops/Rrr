import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import type { Document } from "mongodb";

type OwnerSettingsRecord = Document & { _id: string; whatsapp?: string; facebookUrl?: string };

export const runtime = "nodejs";

export async function GET() {
  try {
    const record = await (await getDb()).collection<OwnerSettingsRecord>("owner_admin_settings").findOne({ _id: "owner-global" });
    return NextResponse.json({ whatsapp: String(record?.whatsapp || ""), facebookUrl: String(record?.facebookUrl || "") });
  } catch {
    return NextResponse.json({ whatsapp: "", facebookUrl: "" });
  }
}
