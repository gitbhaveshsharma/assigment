"use client";

import { useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { usePreview } from "@/components/workspace/preview-provider";
import { createPreview } from "@/services/imports/preview";
import { csvColumns } from "@/services/imports/validation";
import { Skeleton } from "@/components/ui/skeleton";

export function LocalPreview() {
  const { preview, setPreview } = usePreview();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (file.size > 20 * 1024 * 1024) {
      setError("Choose a CSV smaller than 20 MB for a local preview.");
      return;
    }
    setLoading(true);
    try {
      const { parse } = await import("csv-parse/browser/esm/sync");
      const records = z.array(z.array(z.string())).parse(parse(await file.text(), { bom: true, relax_column_count: true }));
      const [header, ...rows] = records;
      if (!header || header.length !== csvColumns.length || header.some((cell, index) => cell.trim() !== csvColumns[index])) {
        setError("The CSV header must match the eight expected columns.");
        return;
      }
      setPreview(createPreview(file.name, rows));
      toast.success("Local preview is ready");
    } catch {
      setError("The CSV could not be read. Check its format and try again.");
      toast.error("CSV preview failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-border bg-surface p-6">
      <h2 className="text-xl font-semibold">Local CSV preview</h2>
      <p className="mt-2 text-sm leading-6">Inspect a file in this browser. Preview data is temporary and is not uploaded or saved.</p>
      <label className="mt-4 block text-sm font-medium" htmlFor="csv-file">Choose a CSV file</label>
      <input id="csv-file" type="file" accept=".csv,text/csv" disabled={loading} onChange={selectFile}
        aria-describedby={error ? "csv-error" : undefined}
        className="mt-2 block w-full rounded-lg border border-border bg-background p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-tint file:px-3 file:py-2 file:text-primary" />
      {loading && (
        <div role="status" className="mt-3 grid gap-3 sm:grid-cols-3">
          <span className="sr-only">Reading CSV</span>
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-20" />)}
        </div>
      )}
      {error && <p id="csv-error" role="alert" className="mt-3 text-sm text-error">{error}</p>}
      {preview && (
        <div className="mt-6">
          <h3 className="font-semibold">{preview.name}</h3>
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
            {[["Rows", preview.total], ["Valid", preview.orders.length], ["Rejected", preview.rejected.length]].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-tint p-4">
                <dt className="text-sm">{label}</dt><dd className="mt-1 text-2xl font-semibold">{value.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={() => { setPreview(null); toast.success("Preview cleared"); }}
            className="mt-4 rounded-lg border border-border px-4 py-2 text-sm font-medium">Clear preview</button>
          {preview.rejected.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer font-medium text-primary">Rejected rows and reasons</summary>
              <ul className="mt-3 max-h-80 space-y-2 overflow-auto text-sm">
                {preview.rejected.map((row) => <li key={row.rowNumber}>Row {row.rowNumber}. {row.reasons.join("; ")}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
