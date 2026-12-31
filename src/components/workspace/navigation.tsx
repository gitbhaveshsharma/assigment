"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isCurrentPage, navigation } from "@/lib/navigation";
import { useSessionActor } from "./session-provider";

export function WorkspaceNavigation() {
  const pathname = usePathname();
  const actor = useSessionActor();

  const visibleItems = navigation.filter((item) => {
    if (item.href === "/admin") return actor?.role === "admin";
    if (item.href === "/imports") return !actor || actor.role === "admin" || actor.role === "member";
    return true;
  });

  return (
    <nav aria-label="Workspace" className="flex flex-wrap gap-1">
      {visibleItems.map(({ href, label }) => {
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
