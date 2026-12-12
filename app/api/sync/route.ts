import { NextResponse } from "next/server";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

const DEFAULT_STATE = {
  _id: "main",
  version: 1,
  name: "REE لإدارة المحل",
  balances: [7200, 12500, 3300],
  week: [900, 1400, 1100, 2600, 700, 0, 1250],
  buy: 4300,
  exp: 650,
  receivables: 5400,
  payables: 3100,
  lowStockCount: 6,
  updatedAt: new Date()
};

async function authorized(request: Request) {
  const token = bearerToken(request);
  return verifySession(token);
}

async function readSnapshot() {
  const db = await getDb();
  const states = db.collection("shop_state");
  await states.updateOne({ _id: "main" }, { $setOnInsert: DEFAULT_STATE }, { upsert: true });
  const state = await states.findOne({ _id: "main" });
  const events = await db.collection("shop_events")
    .find({})
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray();

  return {
    version: Number(state?.version || 1),
    name: String(state?.name || "REE لإدارة المحل"),
    balances: Array.isArray(state?.balances) ? state.balances : DEFAULT_STATE.balances,
    week: Array.isArray(state?.week) ? state.week : DEFAULT_STATE.week,
    buy: Number(state?.buy || 0),
    exp: Number(state?.exp || 0),
    receivables: Number(state?.receivables || 0),
    payables: Number(state?.payables || 0),
    lowStockCount: Number(state?.lowStockCount || 0),
    transactions: events.map((event) => ({
      id: String(event._id),
      type: event.type,
      note: event.note,
      account: event.account,
      amount: event.amount,
      createdAt: event.createdAt
    }))
  };
}

export async function GET(request: Request) {
  try {
    if (!(await authorized(request))) {
      return NextResponse.json({ error: "انتهت جلسة الدخول. اتصل بالإنترنت وسجل الدخول مجددًا." }, { status: 401 });
    }
    return NextResponse.json({ snapshot: await readSnapshot(), serverTime: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر قراءة البيانات.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    if (!(await authorized(request))) {
      return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
    }
    const body = await request.json() as { ops?: Array<Record<string, unknown>> };
    const ops = Array.isArray(body.ops) ? body.ops.slice(0, 100) : [];
    const db = await getDb();
    const states = db.collection("shop_state");
    const events = db.collection("shop_events");
    await states.updateOne({ _id: "main" }, { $setOnInsert: DEFAULT_STATE }, { upsert: true });

    const appliedIds: string[] = [];
    const rejected: Array<{ id: string; reason: string }> = [];

    for (const raw of ops) {
      const id = String(raw.id || "");
      if (!id || id.length > 100) continue;

      if (raw.type === "rename") {
        const name = String(raw.name || "").trim().slice(0, 80);
        const baseVersion = Number(raw.baseVersion);
        if (!name) {
          rejected.push({ id, reason: "اسم غير صالح" });
          continue;
        }
        // A settings edit is accepted only against the exact revision it started from.
        // If the online revision changed, the online name wins.
        const updated = await states.updateOne(
          { _id: "main", version: baseVersion },
          { $set: { name, updatedAt: new Date() }, $inc: { version: 1 } }
        );
        if (updated.modifiedCount === 1) appliedIds.push(id);
        else rejected.push({ id, reason: "تعارض: تم الاحتفاظ بآخر إعداد محفوظ على الإنترنت." });
        continue;
      }

      if (raw.type !== "sale" && raw.type !== "purchase" && raw.type !== "expense") {
        rejected.push({ id, reason: "نوع عملية غير مدعوم" });
        continue;
      }

      const note = String(raw.note || "").trim().slice(0, 160);
      const amount = Number(raw.amount);
      const account = Number(raw.account);
      if (!note || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000 ||
          !Number.isInteger(account) || account < 0 || account > 2) {
        rejected.push({ id, reason: "بيانات العملية غير صالحة" });
        continue;
      }

      const client = await getMongoClient();
      const session = client.startSession();
      try {
        await session.withTransaction(async () => {
          const existing = await events.findOne({ _id: id }, { session });
          if (existing) return;

          const createdAt = raw.createdAt ? new Date(String(raw.createdAt)) : new Date();
          const event = { _id: id, type: raw.type, note, amount, account, createdAt, syncedAt: new Date() };
          await events.insertOne(event, { session });

          const increments: Record<string, number> = {
            ["balances." + account]: raw.type === "sale" ? amount : -amount,
            version: 1
          };
          if (raw.type === "sale") increments["week.6"] = amount;
          if (raw.type === "purchase") increments.buy = amount;
          if (raw.type === "expense") increments.exp = amount;

          await states.updateOne(
            { _id: "main" },
            { $inc: increments, $set: { updatedAt: new Date() } },
            { session }
          );
        });
        appliedIds.push(id);
      } catch (error) {
        const message = error instanceof Error ? error.message : "تعذر حفظ العملية على الخادم.";
        rejected.push({ id, reason: message });
      } finally {
        await session.endSession();
      }
    }

    return NextResponse.json({
      snapshot: await readSnapshot(),
      appliedIds,
      rejected,
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذرت المزامنة.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}