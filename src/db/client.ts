import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "./schema";

const databaseUrlSchema = z
  .url("DATABASE_URL must be a valid postgres:// or postgresql:// connection string")
  .refine(
    (url) => /^postgres(ql)?:\/\//.test(url),
    "DATABASE_URL must start with postgres:// or postgresql://",
  );

export function createDatabase() {
  const url = databaseUrlSchema.parse(process.env.DATABASE_URL);
  const client = postgres(url, { max: 1, prepare: false });
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 2 }) };
}

type DbInstance = ReturnType<typeof createDatabase>["db"];

const globalForDb = globalThis as typeof globalThis & { __salesOrderDb?: DbInstance };

export function getDatabase(): DbInstance {
  if (!globalForDb.__salesOrderDb) {
    const url = databaseUrlSchema.parse(process.env.DATABASE_URL);
    const client = postgres(url, { max: 5, prepare: false, idle_timeout: 20 });
    globalForDb.__salesOrderDb = drizzle(client, { schema });
  }
  return globalForDb.__salesOrderDb;
}

export type Database = DbInstance;
