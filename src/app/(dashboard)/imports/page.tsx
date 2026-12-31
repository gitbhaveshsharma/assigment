import { ImportsManager } from "@/components/imports/imports-manager";
import { LocalPreview } from "@/components/imports/local-preview";
import { getDatabase } from "@/db/client";
import { getServerActor } from "@/lib/auth/context";
import { canImportOrders } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

function isBackendConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

export default async function ImportsPage() {
  if (!isBackendConfigured()) {
    return (
      <>
        <h1 className="text-3xl font-semibold tracking-tight">Imports</h1>
        <p className="mt-2">Inspect CSV rows and validation results.</p>
        <LocalPreview />
      </>
    );
  }

  const actor = await getServerActor(getDatabase());
  if (!actor || !actor.isActive || !canImportOrders(actor.role)) {
    return (
      <section className="rounded-xl border border-border bg-surface p-6">
        <h1 className="text-2xl font-semibold">Access restricted</h1>
        <p className="mt-2 text-sm leading-6">
          Only active admins and members can upload CSV files or inspect import jobs. Your current role is{" "}
          <span className="font-semibold">{actor?.role ?? "unknown"}</span>.
        </p>
      </section>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Imports</h1>
      <p className="mt-2">Upload CSV files, follow progress, and inspect rejected rows.</p>
      <ImportsManager />
    </>
  );
}
