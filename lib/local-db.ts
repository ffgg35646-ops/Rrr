import Dexie, { type Table } from "dexie";

export type OfflineCredential = { salt: string; hash: string };
export type LocalUser = { id: string; username: string; role: string };
export type AuthSession = {
  token: string;
  user: LocalUser;
  offlineCredential: OfflineCredential;
  offline?: boolean;
};
export type LocalTransaction = {
  id: string;
  type: "sale" | "purchase" | "expense";
  note: string;
  amount: number;
  account: number;
  createdAt: string;
};
export type LocalOperation =
  | LocalTransaction
  | { id: string; type: "rename"; name: string; baseVersion: number; createdAt: string };

export type ShopSnapshot = {
  version: number;
  name: string;
  balances: number[];
  week: number[];
  buy: number;
  exp: number;
  receivables: number;
  payables: number;
  lowStockCount: number;
  transactions: LocalTransaction[];
};

type StoredValue = { key: string; value: unknown };

class RrrDatabase extends Dexie {
  kv!: Table<StoredValue, string>;
  pending!: Table<LocalOperation, string>;

  constructor() {
    super("REE_Local_Store");
    this.version(1).stores({
      kv: "key",
      pending: "id, createdAt"
    });
  }
}

let database: RrrDatabase | undefined;

export function localDb() {
  if (typeof window === "undefined") throw new Error("Local database is available only in the browser.");
  if (!database) database = new RrrDatabase();
  return database;
}

export const EMPTY_SNAPSHOT: ShopSnapshot = {
  version: 1,
  name: "REE لإدارة المحل",
  balances: [7200, 12500, 3300],
  week: [900, 1400, 1100, 2600, 700, 0, 1250],
  buy: 4300,
  exp: 650,
  receivables: 5400,
  payables: 3100,
  lowStockCount: 6,
  transactions: [
    { id: "demo-first", type: "sale", note: "فاتورة نقدية تجريبية", account: 0, amount: 1250, createdAt: new Date().toISOString() }
  ]
};