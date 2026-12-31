import type { ReactNode } from "react";
import type { Actor } from "@/lib/auth/roles";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { WorkspaceNavigation } from "./navigation";
import { WorkspaceBrand } from "./brand";

export function Workspace({ actor, children }: { actor: Actor | null; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <WorkspaceBrand />
          <div className="flex flex-wrap items-center gap-4">
            <WorkspaceNavigation />
            {actor && (
              <div className="flex items-center gap-3 border-l border-border pl-4">
                <div className="text-right text-xs leading-tight">
                  <p className="font-medium text-text">{actor.email}</p>
                  <p className="mt-0.5 inline-block rounded bg-tint px-1.5 py-0.5 font-semibold uppercase tracking-wide text-primary">
                    {actor.role}
                  </p>
                </div>
                <SignOutButton />
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">{children}</main>
    </div>
  );
}
