import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const globalForDb = globalThis as typeof globalThis & { villageKitchenPool?: Pool };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured. Connect a PostgreSQL database to this Vercel project.");
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: connectionString.includes("localhost") ? undefined : { rejectUnauthorized: true },
  });
  attachDatabasePool(pool);
  return pool;
}

export const db = globalForDb.villageKitchenPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.villageKitchenPool = db;

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
) {
  return db.query<T>(text, values);
}
