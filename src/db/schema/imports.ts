import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles";

export const imports = pgTable("imports", {
  id: uuid("id").defaultRandom().primaryKey(),
  uploadedBy: uuid("uploaded_by").notNull().references(() => profiles.id, { onDelete: "restrict" }),
  storagePath: text("storage_path").notNull(),
  fileName: text("file_name").notNull().default("legacy.csv"),
  fileSize: integer("file_size").notNull().default(0),
  fileDigest: text("file_digest"),
  status: text("status").notNull().default("pending"),
  totalRows: integer("total_rows").notNull().default(0),
  processedRows: integer("processed_rows").notNull().default(0),
  importedCount: integer("imported_count").notNull().default(0),
  rejectedCount: integer("rejected_count").notNull().default(0),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (table) => [
  index("imports_uploaded_by_idx").on(table.uploadedBy),
  index("imports_created_at_idx").on(table.createdAt),
  index("imports_status_idx").on(table.status),
]);

export const importBatches = pgTable("import_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  importId: uuid("import_id").notNull().references(() => imports.id, { onDelete: "cascade" }),
  batchNumber: integer("batch_number").notNull(),
  status: text("status").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("import_batches_number_unique").on(table.importId, table.batchNumber),
]);

export const importRejections = pgTable("import_rejections", {
  id: uuid("id").defaultRandom().primaryKey(),
  importId: uuid("import_id").notNull().references(() => imports.id, { onDelete: "cascade" }),
  rowNumber: integer("row_number").notNull(),
  rawRow: jsonb("raw_row").notNull(),
  reasons: jsonb("reasons").notNull(),
}, (table) => [
  uniqueIndex("import_rejections_row_unique").on(table.importId, table.rowNumber),
]);
