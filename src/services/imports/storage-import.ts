import { createHash, randomUUID } from "node:crypto";
import { asc, count, desc, eq } from "drizzle-orm";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import type { Database } from "@/db/client";
import { importBatches, importRejections, imports, profiles } from "@/db/schema";
import {
  AppError,
  assertCanManageImport,
  requireImporter,
  type Actor,
} from "@/lib/auth/roles";
import { indexCatalogEmbeddings, type EmbeddingConfig } from "@/services/ai/search";
import {
  CSV_IMPORTS_BUCKET,
  DEFAULT_MAX_BATCHES_PER_CHUNK,
  IMPORT_BATCH_SIZE,
  MAX_CSV_UPLOAD_BYTES,
} from "./constants";
import { processBatch } from "./process-batch";
import { csvColumns } from "./validation";

export { CSV_IMPORTS_BUCKET, DEFAULT_MAX_BATCHES_PER_CHUNK, IMPORT_BATCH_SIZE, MAX_CSV_UPLOAD_BYTES };

export type StorageAdapter = {
  createSignedUploadUrl: (path: string) => Promise<{ signedUrl: string; token: string; path: string }>;
  downloadBytes: (path: string) => Promise<Uint8Array>;
};

const createUploadInputSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, "File name is required")
    .max(200)
    .refine((name) => name.toLowerCase().endsWith(".csv"), "Only .csv files are supported"),
  fileSize: z
    .number()
    .int()
    .min(1, "File cannot be empty")
    .max(MAX_CSV_UPLOAD_BYTES, "CSV must be 50 MB or smaller"),
  fileDigest: z.string().regex(/^[0-9a-f]{64}$/i, "SHA-256 hex digest is required"),
});

const processChunkInputSchema = z.object({
  importId: z.uuid(),
  maxBatches: z.number().int().min(1).max(50).default(DEFAULT_MAX_BATCHES_PER_CHUNK),
});

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "orders.csv";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return cleaned.toLowerCase().endsWith(".csv") ? cleaned : `${cleaned}.csv`;
}

export type ImportSummary = {
  id: string;
  uploadedBy: string;
  uploadedByEmail: string;
  fileName: string;
  fileSize: number;
  storagePath: string;
  status: string;
  totalRows: number;
  processedRows: number;
  importedCount: number;
  rejectedCount: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type ImportRejectionItem = {
  id: string;
  rowNumber: number;
  rawRow: string[];
  reasons: string[];
};

function mapImportSummary(
  row: typeof imports.$inferSelect,
  email: string,
): ImportSummary {
  return {
    id: row.id,
    uploadedBy: row.uploadedBy,
    uploadedByEmail: email,
    fileName: row.fileName,
    fileSize: row.fileSize,
    storagePath: row.storagePath,
    status: row.status,
    totalRows: row.totalRows,
    processedRows: row.processedRows,
    importedCount: row.importedCount,
    rejectedCount: row.rejectedCount,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

export async function createImportUploadRecord(
  db: Database,
  actor: Actor | null,
  storage: StorageAdapter,
  rawInput: { fileName: string; fileSize: number; fileDigest: string },
) {
  const user = requireImporter(actor);
  const parsed = createUploadInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_REQUEST", parsed.error.issues[0]?.message ?? "Invalid upload metadata");
  }

  const fileName = sanitizeFileName(parsed.data.fileName);
  const importId = randomUUID();
  const storagePath = `imports/${user.id}/${importId}.csv`;
  const fileDigest = parsed.data.fileDigest.toLowerCase();

  const signed = await storage.createSignedUploadUrl(storagePath);

  const [created] = await db
    .insert(imports)
    .values({
      id: importId,
      uploadedBy: user.id,
      storagePath,
      fileName,
      fileSize: parsed.data.fileSize,
      fileDigest,
      status: "awaiting_upload",
    })
    .returning();

  return {
    importId: created.id,
    storagePath: signed.path || storagePath,
    signedUrl: signed.signedUrl,
    token: signed.token,
  };
}

function parseCsvRecords(bytes: Uint8Array): string[][] {
  const text = new TextDecoder("utf-8").decode(bytes);
  const parsed: unknown = parse(text, { bom: true, relax_column_count: true, skip_empty_lines: true });
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new AppError("BAD_REQUEST", "CSV file is empty");
  }
  const records = parsed.map((row) => {
    if (!Array.isArray(row)) throw new AppError("BAD_REQUEST", "Malformed CSV row");
    return row.map((cell) => (typeof cell === "string" ? cell : String(cell ?? "")));
  });
  const [header, ...dataRows] = records;
  if (
    !header ||
    header.length !== csvColumns.length ||
    header.some((cell, idx) => cell.trim() !== csvColumns[idx])
  ) {
    throw new AppError(
      "BAD_REQUEST",
      `CSV header must match: ${csvColumns.join(", ")}`,
    );
  }
  return dataRows;
}

export async function processImportChunk(
  db: Database,
  actor: Actor | null,
  storage: StorageAdapter,
  rawInput: { importId: string; maxBatches?: number },
  embeddings?: EmbeddingConfig,
) {
  const user = requireImporter(actor);
  const parsed = processChunkInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_REQUEST", "Invalid import processing request");
  }

  const [job] = await db.select().from(imports).where(eq(imports.id, parsed.data.importId)).limit(1);
  if (!job) {
    throw new AppError("NOT_FOUND", "Import not found");
  }
  assertCanManageImport(user, job.uploadedBy);

  if (job.status === "completed") {
    const summary = await getImportById(db, user, job.id);
    return { importRecord: summary, done: true, processedInChunk: 0 };
  }

  if (job.storagePath.startsWith("local:")) {
    throw new AppError("BAD_REQUEST", "Local CLI imports cannot be processed from Storage");
  }

  try {
    const bytes = await storage.downloadBytes(job.storagePath);
    if (bytes.byteLength > MAX_CSV_UPLOAD_BYTES) {
      throw new AppError("BAD_REQUEST", "Uploaded file exceeds maximum allowed size");
    }
    if (job.fileDigest) {
      const actualDigest = createHash("sha256").update(bytes).digest("hex").toLowerCase();
      if (actualDigest !== job.fileDigest.toLowerCase()) {
        throw new AppError("BAD_REQUEST", "Uploaded file checksum does not match");
      }
    }

    const dataRows = parseCsvRecords(bytes);
    const totalRows = dataRows.length;

    if (totalRows === 0) {
      await db
        .update(imports)
        .set({ status: "completed", totalRows: 0, errorMessage: null, completedAt: new Date() })
        .where(eq(imports.id, job.id));
      const summary = await getImportById(db, user, job.id);
      return { importRecord: summary, done: true, processedInChunk: 0 };
    }

    await db
      .update(imports)
      .set({ status: "processing", totalRows, errorMessage: null })
      .where(eq(imports.id, job.id));

    const completedBatches = await db
      .select({ batchNumber: importBatches.batchNumber })
      .from(importBatches)
      .where(eq(importBatches.importId, job.id));
    const completedSet = new Set(completedBatches.map((item) => item.batchNumber));

    const totalBatches = Math.ceil(totalRows / IMPORT_BATCH_SIZE);
    let processedInChunk = 0;

    for (let batchNumber = 0; batchNumber < totalBatches; batchNumber += 1) {
      if (completedSet.has(batchNumber)) continue;
      if (processedInChunk >= parsed.data.maxBatches) break;

      const startIndex = batchNumber * IMPORT_BATCH_SIZE;
      const slice = dataRows.slice(startIndex, startIndex + IMPORT_BATCH_SIZE);
      const batch = slice.map((values, offset) => ({
        rowNumber: startIndex + offset + 2,
        values,
      }));
      await processBatch(db, job.id, batchNumber, batch);
      completedSet.add(batchNumber);
      processedInChunk += 1;
    }

    const done = completedSet.size >= totalBatches;
    if (done) {
      await db
        .update(imports)
        .set({ status: "completed", totalRows, errorMessage: null, completedAt: new Date() })
        .where(eq(imports.id, job.id));

      if (embeddings) {
        try {
          await indexCatalogEmbeddings(db, embeddings);
        } catch (indexError) {
          console.error(
            "Auto-indexing product embeddings failed:",
            indexError instanceof Error ? indexError.message : "Unknown error",
          );
        }
      }
    }

    const summary = await getImportById(db, user, job.id);
    return { importRecord: summary, done, processedInChunk };
  } catch (error) {
    const message = error instanceof AppError ? error.message : "Failed to process uploaded CSV";
    await db
      .update(imports)
      .set({ status: "failed", errorMessage: message })
      .where(eq(imports.id, job.id));
    if (error instanceof AppError) throw error;
    throw new AppError("BAD_REQUEST", message);
  }
}

export async function listImports(db: Database, actor: Actor | null): Promise<ImportSummary[]> {
  requireImporter(actor);
  const rows = await db
    .select({ job: imports, email: profiles.email })
    .from(imports)
    .innerJoin(profiles, eq(imports.uploadedBy, profiles.id))
    .orderBy(desc(imports.createdAt))
    .limit(100);
  return rows.map(({ job, email }) => mapImportSummary(job, email));
}

function parseUuid(value: string, label: string): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) {
    throw new AppError("BAD_REQUEST", `Invalid ${label}`);
  }
  return parsed.data;
}

export async function getImportById(
  db: Database,
  actor: Actor | null,
  importId: string,
): Promise<ImportSummary> {
  requireImporter(actor);
  const id = parseUuid(importId, "import ID");
  const [row] = await db
    .select({ job: imports, email: profiles.email })
    .from(imports)
    .innerJoin(profiles, eq(imports.uploadedBy, profiles.id))
    .where(eq(imports.id, id))
    .limit(1);
  if (!row) {
    throw new AppError("NOT_FOUND", "Import not found");
  }
  return mapImportSummary(row.job, row.email);
}

export async function listImportRejections(
  db: Database,
  actor: Actor | null,
  importId: string,
  pageInput = 1,
  pageSizeInput = 50,
): Promise<{ items: ImportRejectionItem[]; total: number }> {
  requireImporter(actor);
  const id = parseUuid(importId, "import ID");
  const pageParsed = z.number().int().min(1).max(100000).safeParse(pageInput);
  const pageSizeParsed = z.number().int().min(1).max(100).safeParse(pageSizeInput);
  if (!pageParsed.success || !pageSizeParsed.success) {
    throw new AppError("BAD_REQUEST", "Invalid pagination parameters");
  }
  const page = pageParsed.data;
  const pageSize = pageSizeParsed.data;

  const [items, totals] = await Promise.all([
    db
      .select()
      .from(importRejections)
      .where(eq(importRejections.importId, id))
      .orderBy(asc(importRejections.rowNumber))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(importRejections).where(eq(importRejections.importId, id)),
  ]);

  return {
    items: items.map((row) => ({
      id: row.id,
      rowNumber: row.rowNumber,
      rawRow: Array.isArray(row.rawRow) ? row.rawRow.map(String) : [],
      reasons: Array.isArray(row.reasons) ? row.reasons.map(String) : [],
    })),
    total: totals[0]?.total ?? 0,
  };
}
