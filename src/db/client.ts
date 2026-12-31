import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "./schema";

const databaseUrlSchema = z.url().refine((url) => /^postgres(ql)?:\/\//.test(url));

export function createDatabase() {
  const url = databaseUrlSchema.parse(process.env.DATABASE_URL);
  const client = postgres(url, { max: 1, prepare: false });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

export type Database = ReturnType<typeof createDatabase>["db"];
