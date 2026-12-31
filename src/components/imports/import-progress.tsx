type ImportProgressProps = {
  processed: number;
  total: number;
  imported: number;
  rejected: number;
};

export function ImportProgress({ processed, total, imported, rejected }: ImportProgressProps) {
  const percent = total > 0 ? Math.min(100, Math.max(0, (processed / total) * 100)) : 0;
  const displayPercent = Math.floor(percent * 10) / 10;

  return (
    <div className="mt-4 rounded-lg border border-border bg-tint p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
        <span>Processing CSV</span>
        <span>{total > 0 ? `${displayPercent}%` : "Preparing"}</span>
      </div>
      <div
        role="progressbar"
        aria-label="CSV processing progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={total > 0 ? Number(percent.toFixed(1)) : undefined}
        className="mt-3 h-3 overflow-hidden rounded-full bg-surface"
      >
        <div
          className={`h-full rounded-full bg-primary transition-[width] duration-300 ${total > 0 ? "" : "w-1/3 motion-safe:animate-pulse"}`}
          style={total > 0 ? { width: `${percent}%` } : undefined}
        />
      </div>
      <p className="mt-2 text-sm text-text">
        {processed.toLocaleString()} / {total.toLocaleString()} rows processed
        {" · "}{imported.toLocaleString()} imported
        {" · "}{rejected.toLocaleString()} rejected
      </p>
    </div>
  );
}
