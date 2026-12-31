"use client";

import { useId, type ReactNode } from "react";

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      <button type="button" aria-describedby={id} className="rounded px-1 text-primary">
        {children}
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-10 mb-2 hidden w-56 rounded-md border border-border bg-surface p-2 text-xs text-text shadow-sm group-hover:block group-focus-within:block"
      >
        {label}
      </span>
    </span>
  );
}
