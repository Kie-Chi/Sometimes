import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { loadConfig } from "./config";
import { migrateDb, openDb } from "./db";

/** A fresh, migrated database per test file; dropped on close. Needs `docker compose up -d`. */
export async function testDb() {
  const base = process.env.TEST_DATABASE_URL ?? loadConfig().DATABASE_URL;
  const name = `sometimes_test_${randomBytes(4).toString("hex")}`;
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  const url = new URL(base);
  url.pathname = `/${name}`;
  const handle = openDb(url.toString());
  await migrateDb(handle.db, handle.client);
  return {
    ...handle,
    url: url.toString(),
    async close() {
      await handle.close();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}
