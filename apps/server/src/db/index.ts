import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema";

export { schema };

export function openDb(url: string) {
  const client = postgres(url, { max: 10, onnotice: () => {} });
  const db = drizzle(client, { schema });
  return { db, client, close: () => client.end({ timeout: 5 }) };
}

export type Db = ReturnType<typeof openDb>["db"];
export type Sql = ReturnType<typeof openDb>["client"];

export const MIGRATIONS = resolve(import.meta.dirname, "../../drizzle");

/** Apply migrations; an advisory lock keeps the api and worker from migrating at the same time. */
export async function migrateDb(db: Db, client: Sql) {
  const conn = await client.reserve();
  try {
    await conn`select pg_advisory_lock(7310)`;
    await migrate(db, { migrationsFolder: MIGRATIONS });
  } finally {
    await conn`select pg_advisory_unlock(7310)`;
    conn.release();
  }
}
