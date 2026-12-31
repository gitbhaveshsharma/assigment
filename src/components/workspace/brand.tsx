import Link from "next/link";

export function WorkspaceBrand() {
  return (
    <Link href="/" className="flex items-center gap-3 font-semibold">
      <span>Sales Order Workspace</span>
    </Link>
  );
}
