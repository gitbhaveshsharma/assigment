import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { importBatches, importRejections, imports, orders } from "@/db/schema";
import { invalidateOrderAnalytics } from "@/services/analytics/aggregate";
import type { CsvRow } from "./batches";
import { validateOrderRow, type ValidOrder } from "./validation";

type Candidate = { row: CsvRow; order: ValidOrder };
type Rejection = { importId: string; rowNumber: number; rawRow: string[]; reasons: string[] };

const batchInput = z.object({
  importId: z.uuid(),
  batchNumber: z.number().int().nonnegative(),
  rows: z.array(z.object({
    rowNumber: z.number().int().min(2),
    values: z.array(z.string().max(10000)).max(100),
  })).min(1).max(250),
});

export async function processBatch(db: Database, importId: string, batchNumber: number, rows: CsvRow[]) {
  batchInput.parse({ importId, batchNumber, rows });
  const result = await db.transaction(async (tx) => {
    const claimed = await tx.insert(importBatches).values({
      importId, batchNumber, status: "completed", processedAt: new Date(),
    }).onConflictDoNothing().returning({ id: importBatches.id });
    if (claimed.length === 0) return { skipped: true, imported: 0, rejected: 0 };

    const candidates: Candidate[] = [];
    const rejected: Rejection[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const result = validateOrderRow(row.values);
      if (!result.success) {
        rejected.push({ importId, rowNumber: row.rowNumber, rawRow: row.values, reasons: result.reasons });
      } else if (seen.has(result.order.orderId)) {
        rejected.push({ importId, rowNumber: row.rowNumber, rawRow: row.values, reasons: ["Duplicate order ID"] });
      } else {
        seen.add(result.order.orderId);
        candidates.push({ row, order: result.order });
      }
    }

    const inserted = candidates.length === 0 ? [] : await tx.insert(orders)
      .values(candidates.map(({ order }) => ({ ...order, importId })))
      .onConflictDoNothing().returning({ orderId: orders.orderId });
    const insertedIds = new Set(inserted.map((order) => order.orderId));
    for (const { row, order } of candidates) {
      if (!insertedIds.has(order.orderId)) {
        rejected.push({ importId, rowNumber: row.rowNumber, rawRow: row.values, reasons: ["Duplicate order ID"] });
      }
    }
    if (rejected.length > 0) await tx.insert(importRejections).values(rejected);
    await tx.update(imports).set({
      processedRows: sql`${imports.processedRows} + ${rows.length}`,
      importedCount: sql`${imports.importedCount} + ${inserted.length}`,
      rejectedCount: sql`${imports.rejectedCount} + ${rejected.length}`,
    }).where(eq(imports.id, importId));
    return { skipped: false, imported: inserted.length, rejected: rejected.length };
  });
  if (result.imported > 0) invalidateOrderAnalytics(db);
  return result;
}
