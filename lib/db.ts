import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const globalForDb = globalThis as typeof globalThis & { villageKitchenPool?: Pool };

function getPool() {
  if (globalForDb.villageKitchenPool) return globalForDb.villageKitchenPool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured. Connect Neon to the Vercel Preview environment.");
  }
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: connectionString.includes("localhost") ? undefined : { rejectUnauthorized: true },
  });
  attachDatabasePool(pool);
  if (process.env.NODE_ENV !== "production") globalForDb.villageKitchenPool = pool;
  return pool;
}

// Lazy initialization allows Next.js to build previews before Neon is connected.
export const db = new Proxy({} as Pool, {
  get(_target, property) {
    const pool = getPool();
    const value = Reflect.get(pool, property, pool);
    return typeof value === "function" ? value.bind(pool) : value;
  },
});

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
) {
  return getPool().query<T>(text, values);
}
