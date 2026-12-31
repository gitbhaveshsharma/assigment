import { Skeleton } from "@/components/ui/skeleton";

function ChartSkeleton({ wide = false }: { wide?: boolean }) {
  return (
    <div className={`rounded-xl border border-border bg-surface p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <Skeleton className="h-6 w-44 max-w-full" />
      <Skeleton className="mt-2 h-4 w-64 max-w-full" />
      <div className="relative mt-4 flex h-72 gap-3" aria-hidden="true">
        <div className="flex w-10 shrink-0 flex-col justify-between py-2">
          {[0, 1, 2, 3, 4].map((tick) => <Skeleton key={tick} className="h-3 w-9" />)}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-1 flex-col justify-between border-b border-border py-2">
            {[0, 1, 2, 3, 4].map((line) => (
              <div key={line} className="border-t border-dashed border-border" />
            ))}
          </div>
          <div className="flex justify-between gap-2 pt-3">
            {[0, 1, 2, 3, 4].map((tick) => <Skeleton key={tick} className="h-3 w-8 max-w-[15%]" />)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="mt-6 space-y-4" role="status" aria-busy="true">
      <span className="sr-only">Loading analytics</span>
      <div className="grid gap-4 lg:grid-cols-2" aria-hidden="true">
        <ChartSkeleton wide />
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
    </div>
  );
}
