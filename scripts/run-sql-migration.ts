import { readFileSync } from "node:fs";
import postgres from "postgres";
import { z } from "zod";

const databaseUrl = z
  .url("DATABASE_URL must be a valid postgres:// or postgresql:// connection string")
  .refine((url) => /^postgres(ql)?:\/\//.test(url))
  .parse(process.env.DATABASE_URL);

const filePath = z.string().min(1).parse(process.argv[2]);

async function main() {
  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    const content = readFileSync(filePath, "utf8");
    await sql.unsafe(content);
    const ext = await sql.unsafe(
      "SELECT extname, extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'vector'",
    );
    const rls = await sql.unsafe(
      "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'product_embeddings'",
    );
    const grants = await sql.unsafe(
      "SELECT grantee, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'product_embeddings' AND grantee IN ('anon', 'authenticated', 'PUBLIC')",
    );
    console.log("Applied migration:", filePath);
    console.log(JSON.stringify({ ext, rls, grants }, null, 2));
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
