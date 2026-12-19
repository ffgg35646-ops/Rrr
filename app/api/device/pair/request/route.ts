import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Pairing codes are retired: Windows and Web are linked only by activating
// the same lifetime license code on both platforms. Existing active legacy
// device links remain supported for compatibility.
export async function POST() {
  return NextResponse.json(
    { error: "تم إيقاف أكواد ربط الأجهزة المنفصلة. أدخل نفس كود التفعيل مدى الحياة على Windows والموقع." },
    { status: 410 }
  );
}
