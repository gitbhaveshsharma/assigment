import Link from "next/link";

export function WorkspaceBrand() {
  return (
    <Link href="/" className="flex items-center gap-3 font-semibold">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-primary text-surface">S</span>
      <span>Sales Order Workspace</span>
    </Link>
  );
}
