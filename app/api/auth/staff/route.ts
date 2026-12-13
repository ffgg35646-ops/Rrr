import { NextResponse } from "next/server";
import { ObjectId, type Document } from "mongodb";
import { bearerToken, makePasswordHash, newPasswordSalt, verifySession } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { normaliseSnapshot } from "@/lib/shop-data";
import { rateLimitExceeded, requestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

async function ownerContext(request: Request) {
  const session = verifySession(bearerToken(request));
  if (!session?.sub || !session.accountId || !session.storeId) return null;
  if (session.role && !["owner", "admin"].includes(session.role.toLowerCase())) return null;
  let userId: ObjectId;
  try { userId = new ObjectId(session.sub); } catch { return null; }
  const db = await getDb();
  const actor = await db.collection<Document & { _id: ObjectId; accountId: string; storeId: string; role?: string; active?: boolean }>("users").findOne({
    _id: userId, accountId: session.accountId, storeId: session.storeId, active: { $ne: false }
  });
  if (!actor || !["owner", "admin"].includes(String(actor.role || "owner").toLowerCase())) return null;
  const state = await db.collection<Document & { _id: string; snapshot?: unknown }>("shop_state").findOne({ _id: session.storeId });
  const snapshot = normaliseSnapshot(state?.snapshot || state);
  return { db, session, actor, snapshot };
}

function validRole(snapshot: ReturnType<typeof normaliseSnapshot>, role: string) {
  return snapshot.systemSettings.roles.some(item => item.name === role) &&
    !["owner", "admin"].includes(role.trim().toLowerCase());
}

export async function POST(request: Request) {
  try {
    const context = await ownerContext(request);
    if (!context) return NextResponse.json({ error: "هذه العملية متاحة لمالك المؤسسة فقط." }, { status: 403 });

    const body = await request.json() as {
      username?: string; email?: string; password?: string; name?: string;
      role?: string; branchId?: string; phone?: string;
    };
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = String(body.role || "").trim();
    const branchId = String(body.branchId || "");
    if (!/^[A-Za-z0-9@._-]{3,40}$/.test(username) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        password.length < 10 || password.length > 256) {
      return NextResponse.json({ error: "أدخل اسم مستخدم صالحًا وبريدًا صحيحًا وكلمة مرور لا تقل عن 10 أحرف." }, { status: 400 });
    }
    if (!validRole(context.snapshot, role)) return NextResponse.json({ error: "اختر دورًا وظيفيًا موجودًا وغير إداري." }, { status: 400 });
    if (branchId !== "*" && !context.snapshot.branches.some(branch => branch.id === branchId && !branch.off)) {
      return NextResponse.json({ error: "الفرع المحدد غير متاح." }, { status: 400 });
    }

    const retryAfter = await rateLimitExceeded([
      { scope: "staff-create-owner", identity: String(context.session.accountId), limit: 20, windowMs: 60 * 60 * 1000 },
      { scope: "staff-create-ip", identity: requestIp(request), limit: 30, windowMs: 60 * 60 * 1000 }
    ]);
    if (retryAfter) return NextResponse.json({ error: "تجاوزت عدد محاولات إنشاء المستخدمين. حاول لاحقًا." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

    const users = context.db.collection("users");
    await users.createIndex({ username: 1 }, { unique: true });
    await users.createIndex({ email: 1 }, { unique: true, sparse: true });
    if (await users.findOne({ $or: [{ username }, { email }] })) {
      return NextResponse.json({ error: "اسم المستخدم أو البريد مستخدم بالفعل." }, { status: 409 });
    }
    const salt = newPasswordSalt();
    const passwordHash = await makePasswordHash(password, salt);
    const now = new Date();
    const result = await users.insertOne({
      username, email, salt, passwordHash, accountId: context.session.accountId,
      storeId: context.session.storeId, role, branchId, name: String(body.name || username).trim().slice(0, 120),
      phone: String(body.phone || "").trim().slice(0, 40), active: true, emailVerified: true,
      createdBy: String(context.session.sub), createdAt: now, updatedAt: now
    });
    return NextResponse.json({
      ok: true,
      user: { id: String(result.insertedId), username, email, role, branchId, active: true }
    }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && Number((error as { code?: unknown }).code) === 11000) {
      return NextResponse.json({ error: "اسم المستخدم أو البريد مستخدم بالفعل." }, { status: 409 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء المستخدم." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  try {
    const context = await ownerContext(request);
    if (!context) return NextResponse.json({ error: "هذه العملية متاحة لمالك المؤسسة فقط." }, { status: 403 });
    const body = await request.json() as {
      userId?: string; username?: string; email?: string; password?: string;
      name?: string; role?: string; branchId?: string; phone?: string; active?: boolean;
    };
    let targetId: ObjectId;
    try { targetId = new ObjectId(String(body.userId || "")); } catch {
      return NextResponse.json({ error: "معرّف المستخدم غير صحيح." }, { status: 400 });
    }
    const users = context.db.collection("users");
    const target = await users.findOne({
      _id: targetId, accountId: context.session.accountId, storeId: context.session.storeId
    });
    if (!target || ["owner", "admin"].includes(String(target.role || "").toLowerCase())) {
      return NextResponse.json({ error: "المستخدم غير موجود أو لا يمكن تعديل حساب إداري." }, { status: 404 });
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (body.username !== undefined) {
      const username = String(body.username).trim();
      if (!/^[A-Za-z0-9@._-]{3,40}$/.test(username)) return NextResponse.json({ error: "اسم المستخدم غير صالح." }, { status: 400 });
      update.username = username;
    }
    if (body.email !== undefined) {
      const email = String(body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "البريد الإلكتروني غير صالح." }, { status: 400 });
      update.email = email;
    }
    if (body.role !== undefined) {
      const role = String(body.role).trim();
      if (!validRole(context.snapshot, role)) return NextResponse.json({ error: "الدور الوظيفي غير صالح." }, { status: 400 });
      update.role = role;
    }
    if (body.branchId !== undefined) {
      const branchId = String(body.branchId);
      if (branchId !== "*" && !context.snapshot.branches.some(branch => branch.id === branchId && !branch.off)) {
        return NextResponse.json({ error: "الفرع المحدد غير متاح." }, { status: 400 });
      }
      update.branchId = branchId;
    }
    if (body.name !== undefined) update.name = String(body.name).trim().slice(0, 120);
    if (body.phone !== undefined) update.phone = String(body.phone).trim().slice(0, 40);
    if (body.active !== undefined) update.active = Boolean(body.active);
    if (body.password !== undefined && String(body.password).length) {
      const password = String(body.password);
      if (password.length < 10 || password.length > 256) return NextResponse.json({ error: "كلمة المرور يجب ألا تقل عن 10 أحرف." }, { status: 400 });
      const salt = newPasswordSalt();
      update.salt = salt;
      update.passwordHash = await makePasswordHash(password, salt);
    }
    try {
      await users.updateOne({ _id: targetId }, { $set: update });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && Number((error as { code?: unknown }).code) === 11000) {
        return NextResponse.json({ error: "اسم المستخدم أو البريد مستخدم بالفعل." }, { status: 409 });
      }
      throw error;
    }
    const refreshed = await users.findOne({ _id: targetId });
    return NextResponse.json({
      ok: true,
      user: {
        id: String(targetId), username: refreshed?.username, email: refreshed?.email,
        role: refreshed?.role, branchId: refreshed?.branchId, active: refreshed?.active !== false
      }
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر تعديل المستخدم." }, { status: 503 });
  }
}
