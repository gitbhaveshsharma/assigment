"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isCurrentPage, navigation } from "@/lib/navigation";

export function WorkspaceNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Workspace" className="flex flex-wrap gap-1">
      {navigation.map(({ href, label }) => {
        const current = isCurrentPage(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${current ? "bg-tint text-primary" : "text-text hover:bg-tint"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
