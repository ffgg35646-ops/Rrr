import { bearerToken, verifySession } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";

export type WindowsDeviceUser = {
  _id: string;
  accountId: string;
  storeId: string;
  deviceId: string;
  username: string;
  roleName: string;
  branchId: string;
  active: boolean;
  authVersion?: number;
};

export type WindowsUserIdentity = {
  user: WindowsDeviceUser;
  accountId: string;
  storeId: string;
  deviceId: string;
  clientId: string;
};

export async function getWindowsDeviceUser(request: Request): Promise<WindowsUserIdentity | null> {
  const session = verifySession(bearerToken(request));
  if (
    session?.sessionType !== "windows-user" ||
    !session.deviceUserId ||
    session.sub !== session.deviceUserId ||
    !session.accountId ||
    !session.storeId ||
    !session.deviceId
  ) return null;

  const db = await getDb();
  const users = db.collection<WindowsDeviceUser>("windows_device_users");
  const user = await users.findOne({
    _id: session.deviceUserId,
    accountId: session.accountId,
    storeId: session.storeId,
    deviceId: session.deviceId,
    active: true
  });
  if (!user || Number(user.authVersion || 1) !== Number(session.authVersion || 1)) return null;

  const links = db.collection("device_links");
  const link = await links.findOne({
    accountId: session.accountId,
    storeId: session.storeId,
    deviceId: session.deviceId,
    status: "active",
    revokedAt: { $exists: false }
  });
  if (!link) return null;

  await links.updateOne({ _id: link._id, status: "active" }, { $set: { lastSeenAt: new Date() } });
  return {
    user,
    accountId: String(user.accountId),
    storeId: String(user.storeId),
    deviceId: String(user.deviceId),
    clientId: String(user.deviceId).slice(0, 120)
  };
}

export function windowsUserAccess(user: Pick<WindowsDeviceUser, "roleName" | "branchId">) {
  return {
    privileged: user.roleName === "admin",
    roleName: String(user.roleName || "user"),
    branchId: String(user.branchId || "")
  };
}

export function isWindowsUserManager(user: Pick<WindowsDeviceUser, "roleName">) {
  return user.roleName === "admin";
}
