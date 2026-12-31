import Link from "next/link";
import { getDatabase } from "@/db/client";
import { getServerActor } from "@/lib/auth/context";
import { canImportOrders, canManageUsers, type Actor } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

function isBackendConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

export default async function OverviewPage() {
  let actor: Actor | null = null;
  if (isBackendConfigured()) {
    try {
      actor = await getServerActor(getDatabase());
    } catch {
      actor = null;
    }
  }

  const sections = [
    { title: "Orders", href: "/orders", description: "Browse, sort, filter, and share imported sales orders.", show: true },
    {
      title: "Imports",
      href: "/imports",
      description: "Upload CSV files via signed Storage URLs and inspect rejected rows.",
      show: !actor || canImportOrders(actor.role),
    },
    { title: "Analytics", href: "/analytics", description: "Explore revenue and order distributions.", show: true },
    {
      title: "Users",
      href: "/admin",
      description: "Manage accounts, roles, and deactivation status.",
      show: Boolean(actor && canManageUsers(actor.role)),
    },
  ].filter((section) => section.show);

  return (
    <>
      <div className="mb-8 max-w-2xl">
        <p className="mb-2 text-sm font-semibold text-primary">Workspace overview</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Sales orders</h1>
        <p className="mt-3 text-base leading-7">
          {actor
            ? `Signed in as ${actor.email} (${actor.role}).`
            : "Import, explore and understand your sales order data."}
        </p>
      </div>
      <section aria-label="Workspace sections" className="grid gap-4 md:grid-cols-3">
        {sections.map((section) => (
          <article key={section.href} className="rounded-xl border border-border bg-surface p-6">
            <h2 className="text-xl font-semibold">{section.title}</h2>
            <p className="mt-2 min-h-12 text-sm leading-6">{section.description}</p>
            <Link
              href={section.href}
              className="mt-5 inline-block rounded-md font-medium text-primary underline underline-offset-4"
            >
              Open {section.title}
            </Link>
          </article>
        ))}
      </section>
    </>
  );
}
