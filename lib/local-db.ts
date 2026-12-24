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
  constructor(name = "REE_Local_Store") {
    super(name);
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

async function tenantDatabaseName(accountId: string, storeId: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(accountId + ":" + storeId)
  ));
  const hash = Array.from(bytes).map(value => value.toString(16).padStart(2, "0")).join("");
  return "REE_Local_Store_" + hash;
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
  const targetName = await tenantDatabaseName(account, store);
  const target = databaseFor(targetName);
  await Promise.all([legacy.open(), target.open()]);

  const migrationMarker = await target.kv.get("legacySessionMigrationComplete");
  if (!migrationMarker) {
    const saved = await legacy.kv.get("auth");
    const savedSession = saved?.value as AuthSession | undefined;
    const legacyMatches = String(savedSession?.user?.accountId || "") === account &&
      String(savedSession?.user?.storeId || "") === store;
    if (legacyMatches && !(await target.kv.get("auth"))) {
      // Only migrate the credential whose tenant identity is verified. Legacy
      // snapshots and queued operations had no tenant marker and may contain
      // another signed-in account's data, so keep them untouched in the legacy DB.
      await target.kv.put({ key: "auth", value: savedSession });
    }
    // This marker also preserves an intentional logout; otherwise the retained
    // legacy credential would be copied back on the next application start.
    await target.kv.put({ key: "legacySessionMigrationComplete", value: true });
  }

  const scopeValue = JSON.stringify({ accountId: account, storeId: store });
  try {
    // sessionStorage isolates simultaneous tabs; localStorage is only the
    // last-account fallback when the browser starts a fresh session.
    window.sessionStorage.setItem("rrr.activeTenantScope.v1", scopeValue);
    window.localStorage.setItem("rrr.lastTenantScope.v1", scopeValue);
  } catch { /* IndexedDB isolation still works for the current page session. */ }
  activeDatabaseName = targetName;
  return target;
}
export const EMPTY_SNAPSHOT: ShopSnapshot = createDefaultSnapshot();
