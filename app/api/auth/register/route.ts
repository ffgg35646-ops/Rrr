import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Public self-registration is intentionally disabled. Owner/admin accounts
// create staff accounts through the authenticated staff-users API.
export async function POST() {
  return NextResponse.json(
    { error: "إنشاء الحسابات متاح للمالك أو المدير فقط. اطلب من مدير المنشأة إنشاء حسابك." },
    { status: 403 }
  );
}
