"use client";

import { TableLoadingCaption, TableSkeletonRows } from "@/components/ui/table-skeleton";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { executeGraphQL } from "@/lib/graphql/client";
import { createClient } from "@/lib/supabase/client";
import { CSV_IMPORTS_BUCKET, IMPORT_BATCH_SIZE, MAX_CSV_UPLOAD_BYTES } from "@/services/imports/constants";
import { ImportProgress } from "./import-progress";

type ImportRecord = {
  id: string;
  uploadedBy: string;
  uploadedByEmail: string;
  fileName: string;
  fileSize: number;
  status: string;
  totalRows: number;
  processedRows: number;
  importedCount: number;
  rejectedCount: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

type RejectionItem = {
  id: string;
  rowNumber: number;
  rawRow: string[];
  reasons: string[];
};

const LIST_IMPORTS_QUERY = `
  query ListImports {
    imports {
      id
      uploadedBy
      uploadedByEmail
      fileName
      fileSize
      status
      totalRows
      processedRows
      importedCount
      rejectedCount
      errorMessage
      createdAt
      completedAt
    }
  }
`;

const CREATE_UPLOAD_MUTATION = `
  mutation CreateImportUpload($fileName: String!, $fileSize: Int!, $fileDigest: String!) {
    createImportUpload(fileName: $fileName, fileSize: $fileSize, fileDigest: $fileDigest) {
      importId
      storagePath
      signedUrl
      token
    }
  }
`;

const PROCESS_CHUNK_MUTATION = `
  mutation ProcessImportChunk($importId: String!, $maxBatches: Int) {
    processImportChunk(importId: $importId, maxBatches: $maxBatches) {
      done
      processedInChunk
      importRecord {
        id
        status
        totalRows
        processedRows
        importedCount
        rejectedCount
        errorMessage
      }
    }
  }
`;

const LIST_REJECTIONS_QUERY = `
  query ImportRejections($importId: String!, $page: Int, $pageSize: Int) {
    importRejections(importId: $importId, page: $page, pageSize: $pageSize) {
      total
      items {
        id
        rowNumber
        rawRow
        reasons
      }
    }
  }
`;

const EMBEDDING_STATS_QUERY = `
  query EmbeddingStats {
    embeddingStats {
      catalogCount
      indexedCount
      configured
    }
  }
`;

const INDEX_EMBEDDINGS_MUTATION = `
  mutation IndexProductEmbeddings {
    indexProductEmbeddings {
      indexed
      total
    }
  }
`;

async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function ImportsManager() {
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [activeProgress, setActiveProgress] = useState<string>("");
  const [processingProgress, setProcessingProgress] = useState<{
    processed: number;
    total: number;
    imported: number;
    rejected: number;
  } | null>(null);
  const [error, setError] = useState("");

  const [selectedImportId, setSelectedImportId] = useState<string | null>(null);
  const [rejections, setRejections] = useState<{ items: RejectionItem[]; total: number }>({
    items: [],
    total: 0,
  });
  const [rejectionPage, setRejectionPage] = useState(1);
  const [embeddingStats, setEmbeddingStats] = useState<{
    catalogCount: number;
    indexedCount: number;
    configured: boolean;
  } | null>(null);
  const [indexingAi, setIndexingAi] = useState(false);

  const loadEmbeddingStats = useCallback(async () => {
    try {
      const result = await executeGraphQL<{
        embeddingStats: { catalogCount: number; indexedCount: number; configured: boolean };
      }>(EMBEDDING_STATS_QUERY);
      setEmbeddingStats(result.embeddingStats);
    } catch {
      // Non-critical status panel
    }
  }, []);

  const loadImports = useCallback(async () => {
    setLoadingList(true);
    try {
      const result = await executeGraphQL<{ imports: ImportRecord[] }>(LIST_IMPORTS_QUERY);
      setImports(result.imports);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load imports");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadImports();
    void loadEmbeddingStats();
  }, [loadImports, loadEmbeddingStats]);

  async function handleIndexEmbeddings() {
    setIndexingAi(true);
    try {
      const result = await executeGraphQL<{
        indexProductEmbeddings: { indexed: number; total: number };
      }>(INDEX_EMBEDDINGS_MUTATION);
      toast.success(
        `Indexed ${result.indexProductEmbeddings.indexed} new product(s) (${result.indexProductEmbeddings.total} total)`,
      );
      await loadEmbeddingStats();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not index product embeddings");
    } finally {
      setIndexingAi(false);
    }
  }

  const loadRejections = useCallback(async (importId: string, page: number) => {
    try {
      const result = await executeGraphQL<{
        importRejections: { items: RejectionItem[]; total: number };
      }>(LIST_REJECTIONS_QUERY, { importId, page, pageSize: 25 });
      setRejections(result.importRejections);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load rejected rows");
    }
  }, []);

  useEffect(() => {
    if (selectedImportId) {
      void loadRejections(selectedImportId, rejectionPage);
    }
  }, [selectedImportId, rejectionPage, loadRejections]);

  async function processUntilDone(importId: string) {
    let done = false;
    let maxBatches = 1;
    setProcessingProgress({ processed: 0, total: 0, imported: 0, rejected: 0 });
    while (!done) {
      const result = await executeGraphQL<{
        processImportChunk: {
          done: boolean;
          processedInChunk: number;
          importRecord: ImportRecord;
        };
      }>(PROCESS_CHUNK_MUTATION, { importId, maxBatches });

      const rec = result.processImportChunk.importRecord;
      setActiveProgress("");
      setProcessingProgress({
        processed: rec.processedRows,
        total: rec.totalRows,
        imported: rec.importedCount,
        rejected: rec.rejectedCount,
      });
      setImports((previous) => previous.map((job) => job.id === importId ? {
        ...job,
        status: rec.status,
        totalRows: rec.totalRows,
        processedRows: rec.processedRows,
        importedCount: rec.importedCount,
        rejectedCount: rec.rejectedCount,
        errorMessage: rec.errorMessage,
      } : job));
      maxBatches = Math.min(20, Math.max(1, Math.floor(rec.totalRows / 100 / IMPORT_BATCH_SIZE)));
      done = result.processImportChunk.done;
      if (!done && result.processImportChunk.processedInChunk === 0) {
        throw new Error("Import made no progress. Please resume the import.");
      }
    }
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError("");
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please select a .csv file.");
      return;
    }
    if (file.size === 0 || file.size > MAX_CSV_UPLOAD_BYTES) {
      setError("CSV file must be between 1 byte and 50 MB.");
      return;
    }

    setUploading(true);
    setActiveProgress("Computing file checksum...");
    try {
      const fileDigest = await sha256Hex(file);
      setActiveProgress("Requesting signed upload URL...");
      const upload = await executeGraphQL<{
        createImportUpload: {
          importId: string;
          storagePath: string;
          signedUrl: string;
          token: string;
        };
      }>(CREATE_UPLOAD_MUTATION, {
        fileName: file.name,
        fileSize: file.size,
        fileDigest,
      });

      setActiveProgress("Uploading CSV to private Supabase Storage...");
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from(CSV_IMPORTS_BUCKET)
        .uploadToSignedUrl(upload.createImportUpload.storagePath, upload.createImportUpload.token, file, {
          contentType: "text/csv",
        });

      if (uploadError) {
        throw new Error(`Storage upload failed: ${uploadError.message}`);
      }

      setActiveProgress("Starting server-side import...");
      await processUntilDone(upload.createImportUpload.importId);
      toast.success("CSV import completed");
      setSelectedImportId(upload.createImportUpload.importId);
      setRejectionPage(1);
      await loadImports();
      await loadEmbeddingStats();
    } catch (err) {
      const message = err instanceof Error ? err.message : "CSV import failed";
      setError(message);
      toast.error(message);
      await loadImports();
    } finally {
      setUploading(false);
      setActiveProgress("");
      setProcessingProgress(null);
    }
  }

  async function resumeImport(importId: string) {
    setError("");
    setUploading(true);
    setActiveProgress("Resuming import...");
    try {
      await processUntilDone(importId);
      toast.success("Import resumed and completed");
      await loadImports();
      if (selectedImportId === importId) {
        await loadRejections(importId, rejectionPage);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not resume import";
      setError(message);
      toast.error(message);
    } finally {
      setUploading(false);
      setActiveProgress("");
      setProcessingProgress(null);
    }
  }

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-xl border border-border bg-surface p-6">
        <h2 className="text-xl font-semibold">Upload CSV to PostgreSQL</h2>
        <p className="mt-2 text-sm leading-6">
          Files are uploaded via a short-lived signed URL into a private Supabase Storage bucket, verified by
          SHA-256 checksum, and imported server-side in idempotent 250-row batches.
        </p>
        <label className="mt-4 block text-sm font-medium" htmlFor="durable-csv-file">
          Choose sales orders CSV (max 50 MB)
        </label>
        <input
          id="durable-csv-file"
          type="file"
          accept=".csv,text/csv"
          disabled={uploading}
          onChange={handleFileSelect}
          className="mt-2 block w-full rounded-lg border border-border bg-background p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-tint file:px-3 file:py-2 file:text-primary"
        />
        {activeProgress && (
          <p role="status" className="mt-3 rounded-lg bg-tint px-3 py-2 text-sm font-medium text-primary">
            {activeProgress}
          </p>
        )}
        {processingProgress && <ImportProgress {...processingProgress} />}
        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">
            {error}
          </p>
        )}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-6">
        <div>
          <h2 className="text-lg font-semibold">Gemini Semantic Search Index</h2>
          <p className="mt-1 text-sm leading-6">
            {embeddingStats
              ? `${embeddingStats.indexedCount.toLocaleString()} / ${embeddingStats.catalogCount.toLocaleString()} unique product(s) embedded in pgvector using gemini-embedding-001 (768-dim).`
              : "Loading embedding index status..."}
            {embeddingStats && !embeddingStats.configured && " Set GEMINI_API_KEY in .env to enable indexing."}
          </p>
        </div>
        <button
          type="button"
          disabled={indexingAi || !embeddingStats?.configured}
          onClick={handleIndexEmbeddings}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-surface disabled:opacity-60"
        >
          {indexingAi ? "Indexing..." : "Index catalog for AI search"}
        </button>
      </section>

      <section className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <caption className="p-4 text-left font-medium">
            {loadingList ? <TableLoadingCaption label="Loading import history" /> : `${imports.length} import job(s)`}
          </caption>
          <thead className="bg-tint">
            <tr>
              {["File", "Uploaded by", "Status", "Progress", "Imported", "Rejected", "Created", "Actions"].map(
                (label) => (
                  <th key={label} scope="col" className="whitespace-nowrap p-3">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {loadingList && imports.length === 0 && <TableSkeletonRows columns={8} />}
            {imports.map((job) => (
              <tr key={job.id} className="border-t border-border">
                <td className="whitespace-nowrap p-3 font-medium">{job.fileName}</td>
                <td className="whitespace-nowrap p-3 text-xs">{job.uploadedByEmail}</td>
                <td className="whitespace-nowrap p-3 capitalize">
                  {job.status.replace("_", " ")}
                  {job.errorMessage && (
                    <span className="block max-w-48 truncate text-xs text-error" title={job.errorMessage}>
                      {job.errorMessage}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap p-3">
                  {job.processedRows.toLocaleString()} / {job.totalRows.toLocaleString()}
                </td>
                <td className="whitespace-nowrap p-3 text-primary">{job.importedCount.toLocaleString()}</td>
                <td className="whitespace-nowrap p-3">{job.rejectedCount.toLocaleString()}</td>
                <td className="whitespace-nowrap p-3 text-xs">
                  {new Date(job.createdAt).toLocaleString()}
                </td>
                <td className="whitespace-nowrap p-3">
                  <div className="flex gap-2">
                    {job.rejectedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedImportId(job.id);
                          setRejectionPage(1);
                        }}
                        className="text-primary underline"
                      >
                        Rejections
                      </button>
                    )}
                    {(job.status === "processing" || job.status === "failed") && (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => resumeImport(job.id)}
                        className="text-primary underline disabled:opacity-60"
                      >
                        Resume
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loadingList && imports.length === 0 && (
          <p className="p-4 text-sm">No imports have been run yet.</p>
        )}
      </section>

      {selectedImportId && (
        <section className="rounded-xl border border-border bg-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">
              Rejected rows ({rejections.total.toLocaleString()})
            </h2>
            <button
              type="button"
              onClick={() => setSelectedImportId(null)}
              className="text-sm text-primary underline"
            >
              Close
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-tint">
                <tr>
                  <th scope="col" className="p-2">Row</th>
                  <th scope="col" className="p-2">Reasons</th>
                  <th scope="col" className="p-2">Raw values</th>
                </tr>
              </thead>
              <tbody>
                {rejections.items.map((item) => (
                  <tr key={item.id} className="border-t border-border">
                    <td className="whitespace-nowrap p-2 font-mono text-xs">{item.rowNumber}</td>
                    <td className="p-2 text-error">{item.reasons.join("; ")}</td>
                    <td className="p-2 font-mono text-xs">{item.rawRow.join(" | ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center gap-4 text-sm">
            {rejectionPage > 1 && (
              <button
                type="button"
                onClick={() => setRejectionPage((p) => p - 1)}
                className="text-primary underline"
              >
                Previous
              </button>
            )}
            <span>
              Page {rejectionPage} of {Math.max(1, Math.ceil(rejections.total / 25))}
            </span>
            {rejectionPage * 25 < rejections.total && (
              <button
                type="button"
                onClick={() => setRejectionPage((p) => p + 1)}
                className="text-primary underline"
              >
                Next
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
