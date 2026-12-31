import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { imports, profiles } from "../src/db/schema";
import { isUserRole } from "../src/lib/auth/roles";
import { batchRows } from "../src/services/imports/batches";
import { readCsv } from "../src/services/imports/csv-reader";
import { executeLocal } from "../src/graphql/execute-local";
import { GEMINI_DEFAULT_EMBEDDING_MODEL, indexCatalogEmbeddings } from "../src/services/ai/search";

const argsSchema = z.tuple([z.string().min(1), z.uuid(), z.uuid().optional()]);

async function fileDigest(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function main() {
  const [path, actorId, resumeId] = argsSchema.parse(process.argv.slice(2));
  const digest = await fileDigest(path);
  const storagePath = `local:${digest}`;
  const { db, close } = createDatabase();
  try {
    const [profile] = await db.select().from(profiles).where(eq(profiles.id, actorId)).limit(1);
    if (!profile || !isUserRole(profile.role) || !profile.isActive) {
      throw new Error("Actor must be an active profile in public.profiles");
    }
    const actor = {
      id: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      role: profile.role,
      isActive: profile.isActive,
    };

    const existing = resumeId ? await db.select().from(imports).where(eq(imports.id, resumeId)) : [];
    if (resumeId && (!existing[0] || existing[0].storagePath !== storagePath)) {
      throw new Error("Resume requires the same CSV file and an existing import");
    }
    const created = resumeId
      ? existing
      : await db
          .insert(imports)
          .values({
            uploadedBy: actor.id,
            storagePath,
            fileName: path.split(/[/\\]/).pop() ?? "orders.csv",
            fileDigest: digest,
          })
          .returning();
    const job = created[0];
    if (!job) throw new Error("Import could not be created");
    console.log(`Import ID: ${job.id}`);
    try {
      let batchNumber = 0;
      let totalRows = 0;
      for await (const rows of batchRows(readCsv(path), 250)) {
        await executeLocal(
          "mutation Batch($id: String!, $number: Int!, $rows: [CsvRow!]!) { processBatch(importId: $id, batchNumber: $number, rows: $rows) { skipped imported rejected } }",
          { id: job.id, number: batchNumber, rows },
          { db, actor },
          z.object({ processBatch: z.object({ skipped: z.boolean(), imported: z.number(), rejected: z.number() }) }),
        );
        batchNumber += 1;
        totalRows += rows.length;
        console.log(`Processed ${totalRows} rows`);
      }
      await db.update(imports).set({ status: "completed", totalRows, completedAt: new Date() }).where(eq(imports.id, job.id));
      if (process.env.GEMINI_API_KEY) {
        try {
          const result = await indexCatalogEmbeddings(db, {
            apiKey: process.env.GEMINI_API_KEY,
            model: process.env.GEMINI_EMBEDDING_MODEL ?? GEMINI_DEFAULT_EMBEDDING_MODEL,
          });
          console.log(`Auto-indexed ${result.indexed} new product(s) (${result.total} total)`);
        } catch (indexError) {
          console.error(
            "Auto-indexing warning:",
            indexError instanceof Error ? indexError.message : "Unknown error",
          );
        }
      }
    } catch (error) {
      await db.update(imports).set({ status: "failed" }).where(eq(imports.id, job.id));
      throw error;
    }
  } finally {
    await close();
  }
}

main().catch(() => {
  console.error("Import failed. Check the CSV, database connection, actor profile and import ID.");
  process.exitCode = 1;
});
