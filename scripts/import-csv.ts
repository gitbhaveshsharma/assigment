import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { imports } from "../src/db/schema";
import { batchRows } from "../src/services/imports/batches";
import { readCsv } from "../src/services/imports/csv-reader";
import { executeLocal } from "../src/graphql/execute-local";

const argsSchema = z.tuple([z.string().min(1), z.uuid(), z.uuid().optional()]);

async function fileDigest(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function main() {
  const [path, actorId, resumeId] = argsSchema.parse(process.argv.slice(2));
  const storagePath = `local:${await fileDigest(path)}`;
  const { db, close } = createDatabase();
  try {
    const existing = resumeId ? await db.select().from(imports).where(eq(imports.id, resumeId)) : [];
    if (resumeId && (!existing[0] || existing[0].storagePath !== storagePath)) {
      throw new Error("Resume requires the same CSV file and an existing import");
    }
    const created = resumeId ? existing : await db.insert(imports).values({ uploadedBy: actorId, storagePath }).returning();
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
          { db },
          z.object({ processBatch: z.object({ skipped: z.boolean(), imported: z.number(), rejected: z.number() }) }),
        );
        batchNumber += 1;
        totalRows += rows.length;
        console.log(`Processed ${totalRows} rows`);
      }
      await db.update(imports).set({ status: "completed", totalRows }).where(eq(imports.id, job.id));
    } catch (error) {
      await db.update(imports).set({ status: "failed" }).where(eq(imports.id, job.id));
      throw error;
    }
  } finally {
    await close();
  }
}

main().catch(() => {
  console.error("Import failed. Check the CSV, database connection and import ID.");
  process.exitCode = 1;
});
