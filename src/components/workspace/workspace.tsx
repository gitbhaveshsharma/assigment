import Link from "next/link";
import type { ReactNode } from "react";
import { WorkspaceNavigation } from "./navigation";

export function Workspace({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" className="flex items-center gap-3 font-semibold">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-primary text-surface">S</span>
            <span>Sales Order Workspace</span>
          </Link>
          <WorkspaceNavigation />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">{children}</main>
    </div>
  );
}
