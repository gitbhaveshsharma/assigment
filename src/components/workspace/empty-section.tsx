export function EmptySection({ title, description, emptyMessage }: {
  title: string;
  description: string;
  emptyMessage: string;
}) {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 max-w-2xl leading-7">{description}</p>
      <section aria-label={`${title} empty state`} className="mt-8 rounded-xl border border-border bg-surface p-8">
        <p className="text-sm">{emptyMessage}</p>
      </section>
    </>
  );
}
