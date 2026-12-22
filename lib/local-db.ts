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
let database: RrrDatabase | undefined;
export function localDb() {
  if (typeof window === "undefined") throw new Error("Local database is available only in the browser.");
  if (!database) database = new RrrDatabase();
  return database;
}
export const EMPTY_SNAPSHOT: ShopSnapshot = createDefaultSnapshot();
