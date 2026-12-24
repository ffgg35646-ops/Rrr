import Dexie, { type Table } from "dexie";
import { createDefaultSnapshot, type ShopOperation, type ShopSnapshot } from "@/lib/shop-data";

export type { ShopSnapshot } from "@/lib/shop-data";
export type OfflineCredential = { salt: string; hash: string };
export type LocalUser = { id: string; username: string; fullName?: string; phone?: string; role: string; email?: string; accountId?: string; storeId?: string; branchId?: string; branchIds?: string[]; employeeId?: string; employeeStatusDisabled?: boolean; businessDomainKey?: string; businessDomainName?: string; businessStoreName?: string; businessSpecialization?: string; pages?: Record<string, boolean> };
export type LocalUserRecord = { id: string; username: string; role: string; branchId?: string; branchIds?: string[]; employeeId?: string; employeeStatusDisabled?: boolean; remoteUsername?: string; fullName?: string; email?: string; emailVerified?: boolean; phone?: string; pages?: Record<string, boolean>; businessDomainKey?: string; businessDomainName?: string; businessStoreName?: string; businessSpecialization?: string; salt: string; passwordHash: string; active: boolean; mustChangePassword?: boolean; createdAt: string; updatedAt: string };
export type AuthSession = {
  token: string;
  deviceToken?: string;
  user: LocalUser;
  offlineCredential: OfflineCredential;
  offline?: boolean;
  pendingRegistration?: boolean;
  localUser?: boolean;
  remoteStaff?: boolean;
  remoteUsername?: string;
  deviceOwner?: boolean;
};
export type LocalTransaction = ShopSnapshot["transactions"][number];
export type LocalOperation = ShopOperation;
type StoredValue = { key: string; value: unknown };

class RrrDatabase extends Dexie {
  kv!: Table<StoredValue, string>;
  pending!: Table<LocalOperation, string>;
  localUsers!: Table<LocalUserRecord, string>;
  constructor() {
    super("REE_Local_Store");
    this.version(1).stores({ kv: "key", pending: "id, createdAt" });
    this.version(2).stores({ kv: "key", pending: "id, createdAt", localUsers: "id, username, role, active" });
  }
}
const databases = new Map<string, RrrDatabase>();
let activeDatabaseName = "REE_Local_Store";

function databaseFor(name: string) {
  let value = databases.get(name);
  if (!value) {
    value = new RrrDatabase(name);
    databases.set(name, value);
  }
  return value;
}

export function localDb() {
  if (typeof window === "undefined") throw new Error("Local database is available only in the browser.");
  return databaseFor(activeDatabaseName);
}

function tenantDatabaseName(accountId: string, storeId: string) {
  // Stable, non-reversible scope name; the actual tenant identifiers stay in the session.
  const value = accountId + ":" + storeId;
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return "REE_Local_Store_" + (hash >>> 0).toString(16);
}

/**
 * Switches browser storage to an isolated tenant database. The legacy database
 * is retained permanently; its data is copied only when its saved session
 * proves that it belongs to this exact account and store.
 */
export async function switchLocalDbScope(accountId: string, storeId: string) {
  if (typeof window === "undefined") throw new Error("Local database is available only in the browser.");
  const account = String(accountId || "").trim();
  const store = String(storeId || "").trim();
  if (!account || !store) throw new Error("لا يمكن فصل بيانات الحساب دون هوية الحساب والمنشأة.");
  const legacy = databaseFor("REE_Local_Store");
  const targetName = tenantDatabaseName(account, store);
  const target = databaseFor(targetName);
  await Promise.all([legacy.open(), target.open()]);

  const saved = await legacy.kv.get("auth");
  const savedSession = saved?.value as AuthSession | undefined;
  const legacyMatches = String(savedSession?.user?.accountId || "") === account &&
    String(savedSession?.user?.storeId || "") === store;
  if (legacyMatches) {
    const [legacyKvCount, legacyPendingCount, legacyUsersCount, targetKvCount, targetPendingCount, targetUsersCount] = await Promise.all([
      legacy.kv.count(), legacy.pending.count(), legacy.localUsers.count(),
      target.kv.count(), target.pending.count(), target.localUsers.count()
    ]);
    // Copy once into an empty tenant database. Never merge ambiguous legacy data
    // into an already-used account database and never delete the source.
    if (targetKvCount === 0 && targetPendingCount === 0 && targetUsersCount === 0) {
      const [kvRows, pendingRows, userRows] = await Promise.all([
        legacy.kv.toArray(), legacy.pending.toArray(), legacy.localUsers.toArray()
      ]);
      await target.transaction("rw", target.kv, target.pending, target.localUsers, async () => {
        if (kvRows.length) await target.kv.bulkPut(kvRows);
        if (pendingRows.length) await target.pending.bulkPut(pendingRows);
        if (userRows.length) await target.localUsers.bulkPut(userRows);
      });
    }
  }

  await legacy.kv.put({ key: "activeTenantScope", value: { accountId: account, storeId: store, databaseName: targetName } });
  activeDatabaseName = targetName;
  return target;
}
export const EMPTY_SNAPSHOT: ShopSnapshot = createDefaultSnapshot();
