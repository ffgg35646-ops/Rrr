import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { username?: string; email?: string; password?: string; accountId?: string; storeId?: string };
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const accountId = String(body.accountId || randomUUID());
    const proposedStoreId = String(body.storeId || randomUUID());
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 256) {
      return NextResponse.json({ error: "أدخل اسم مستخدم من 3 إلى 40 حرفًا، وبريدًا صحيحًا، وكلمة مرور من 8 أحرف على الأقل." }, { status: 400 });
    }
    const db = await getDb();
    const users = db.collection("users");
    await users.createIndex({ username: 1 }, { unique: true });
    await users.createIndex({ email: 1 }, { unique: true, sparse: true });
    let user = await users.findOne({ $or: [{ username }, { email }] });
    if (user) {
      if (user.username !== username || String(user.email || "").toLowerCase() !== email || !user.salt || !user.passwordHash) {
        return NextResponse.json({ error: "اسم المستخدم أو البريد مستخدم بالفعل بحساب مختلف. لم يتم ربط أي بيانات." }, { status: 409 });
      }
      const candidate = await makePasswordHash(password, user.salt);
      if (candidate !== user.passwordHash) return NextResponse.json({ error: "هذا الحساب موجود بالفعل، لكن كلمة المرور لا تطابقه." }, { status: 409 });
    } else {
      const salt = newPasswordSalt();
      const passwordHash = await makePasswordHash(password, salt);
      const created = { username, email, salt, passwordHash, accountId, storeId: proposedStoreId, role: "owner", createdAt: new Date() };
      const result = await users.insertOne(created);
      user = { ...created, _id: result.insertedId };
    }
    if (!user.accountId || !user.storeId) {
      return NextResponse.json({ error: "الحساب القديم يحتاج تسجيل دخول أولًا لتهيئة هوية المحل." }, { status: 409 });
    }
    const id = String(user._id);
    const token = createSession({ id, username: user.username, accountId: user.accountId, storeId: user.storeId, legacyOwner: user.legacyOwner });
    return NextResponse.json({ token, user: { id, username: user.username, email: user.email, role: user.role || "owner", accountId: user.accountId, storeId: user.storeId }, offlineCredential: { salt: user.salt, hash: user.passwordHash } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر إنشاء الحساب.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
