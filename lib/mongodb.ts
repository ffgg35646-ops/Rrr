import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "rrr_shop";

if (!uri) {
  // Keep the error explicit: no silent in-memory fallback for the online source of truth.
  console.warn("MONGODB_URI is not configured. Online login and sync are unavailable.");
}

declare global {
  // eslint-disable-next-line no-var
  var _rrrMongoClientPromise: Promise<MongoClient> | undefined;
}

let clientPromise: Promise<MongoClient> | undefined;

function getClientPromise() {
  if (!uri) throw new Error("MONGODB_URI is missing. Configure MongoDB Atlas before online use.");
  if (process.env.NODE_ENV === "development") {
    if (!global._rrrMongoClientPromise) {
      const client = new MongoClient(uri);
      global._rrrMongoClientPromise = client.connect();
    }
    return global._rrrMongoClientPromise;
  }
  if (!clientPromise) {
    const client = new MongoClient(uri);
    clientPromise = client.connect();
  }
  return clientPromise;
}

export async function getMongoClient() {
  return getClientPromise();
}

export async function getDb(): Promise<Db> {
  const client = await getClientPromise();
  return client.db(dbName);
}