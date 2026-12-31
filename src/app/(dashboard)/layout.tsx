import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PreviewProvider } from "@/components/workspace/preview-provider";
import { SessionProvider } from "@/components/workspace/session-provider";
import { Workspace } from "@/components/workspace/workspace";
import { getDatabase } from "@/db/client";
import { getServerActor } from "@/lib/auth/context";
import type { Actor } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  let actor: Actor | null = null;
  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
  const hasDbEnv = Boolean(process.env.DATABASE_URL);

  if (hasSupabaseEnv && hasDbEnv) {
    let loadError = false;
    try {
      actor = await getServerActor(getDatabase());
    } catch (error) {
      console.error(
        "DashboardLayout failed to load actor:",
        error instanceof Error ? error.message : "Unknown error",
      );
      loadError = true;
    }
    if (loadError) {
      return (
        <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
          <div className="rounded-xl border border-border bg-surface p-8">
            <h1 className="text-2xl font-semibold">Unable to load session</h1>
            <p className="mt-3 text-sm leading-6">
              The server could not verify your account against the database. Check your{" "}
              <code>DATABASE_URL</code> and Supabase connection, then refresh the page.
            </p>
            <div className="mt-6">
              <SignOutButton label="Sign out" />
            </div>
          </div>
        </div>
      );
    }
    if (!actor) {
      redirect("/login?reason=session_expired");
    }
    if (!actor.isActive) {
      return (
        <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
          <div className="rounded-xl border border-border bg-surface p-8">
            <h1 className="text-2xl font-semibold">Account deactivated</h1>
            <p className="mt-3 text-sm leading-6">
              Your workspace account ({actor.email}) has been deactivated by an administrator. Contact your
              admin if you believe this is a mistake.
            </p>
            <div className="mt-6">
              <SignOutButton />
            </div>
          </div>
        </div>
      );
    }
  }

  return (
    <SessionProvider actor={actor}>
      <PreviewProvider>
        <Workspace actor={actor}>{children}</Workspace>
      </PreviewProvider>
    </SessionProvider>
  );
}
