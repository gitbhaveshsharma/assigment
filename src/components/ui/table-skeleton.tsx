import { Skeleton } from "./skeleton";

export function TableSkeletonRows({ columns, rows = 5 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} aria-hidden="true" className="border-t border-border">
          {Array.from({ length: columns }, (_, column) => (
            <td key={column} className="p-3">
              <Skeleton className={`h-4 ${column === 0 ? "w-28" : "w-20"}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function TableLoadingCaption({ label }: { label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-4 w-36" />
    </div>
  );
}
