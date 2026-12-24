import { ObjectId, type Document } from "mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";

export type AccountOwnerContext = {
  session: NonNullable<ReturnType<typeof verifySession>>;
  user: Document & { _id: ObjectId; accountId: string; storeId: string; username: string; role?: string; active?: boolean };
};

export async function getAccountOwner(request: Request): Promise<AccountOwnerContext | null> {
  const session = verifySession(bearerToken(request));
  if (!session?.sub || !session.accountId || !session.storeId) return null;
  let id: ObjectId;
  try { id = new ObjectId(session.sub); } catch { return null; }
  const users = (await getDb()).collection<Document & {
    _id: ObjectId; accountId: string; storeId: string; username: string; role?: string; active?: boolean;
  }>("users");
  const user = await users.findOne({
    _id: id,
    accountId: session.accountId,
    storeId: session.storeId,
    active: { $ne: false },
    accountBlocked: { $ne: true }
  });
  if (!user) return null;
  const role = String(user.role || "").trim().toLowerCase();
  const legacyOwnerWithoutRole = session.legacyOwner === true && !role;
  if (role !== "owner" && role !== "admin" && !legacyOwnerWithoutRole) return null;
  return { session, user };
}
