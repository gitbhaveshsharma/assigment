import Link from "next/link";

const sections = [
  { title: "Orders", href: "/orders", description: "Browse and filter imported sales orders." },
  { title: "Imports", href: "/imports", description: "Review CSV import progress and rejected rows." },
  { title: "Analytics", href: "/analytics", description: "Explore revenue and order distributions." },
];

export default function OverviewPage() {
  return (
    <>
      <div className="mb-8 max-w-2xl">
        <p className="mb-2 text-sm font-semibold text-primary">Workspace overview</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Sales orders</h1>
        <p className="mt-3 text-base leading-7">Import, explore and understand your sales order data.</p>
      </div>
      <section aria-label="Workspace sections" className="grid gap-4 md:grid-cols-3">
        {sections.map((section) => (
          <article key={section.href} className="rounded-xl border border-border bg-surface p-6">
            <h2 className="text-xl font-semibold">{section.title}</h2>
            <p className="mt-2 min-h-12 text-sm leading-6">{section.description}</p>
            <Link href={section.href} className="mt-5 inline-block rounded-md font-medium text-primary underline underline-offset-4">
              Open {section.title}
            </Link>
          </article>
        ))}
      </section>
    </>
  );
}
