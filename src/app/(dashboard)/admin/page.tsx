import { UsersManager } from "@/components/admin/users-manager";
import { getDatabase } from "@/db/client";
import { getServerActor } from "@/lib/auth/context";
import { canManageUsers } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

function isBackendConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

export default async function UsersPage() {
  if (!isBackendConfigured()) {
    return (
      <section className="rounded-xl border border-border bg-surface p-6">
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="mt-2 text-sm leading-6">
          Configure <code>DATABASE_URL</code> and Supabase environment variables to manage workspace users and roles.
        </p>
      </section>
    );
  }

  const actor = await getServerActor(getDatabase());
  if (!actor || !actor.isActive || !canManageUsers(actor.role)) {
    return (
      <section className="rounded-xl border border-border bg-surface p-6">
        <h1 className="text-2xl font-semibold">Access restricted</h1>
        <p className="mt-2 text-sm leading-6">
          Only active admins can view users, change roles, or deactivate accounts. Your current role is{" "}
          <span className="font-semibold">{actor?.role ?? "unknown"}</span>.
        </p>
      </section>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
      <p className="mt-2">Review accounts, assign roles, and deactivate or reactivate access.</p>
      <UsersManager />
    </>
  );
}
