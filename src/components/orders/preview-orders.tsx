"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { usePreview } from "@/components/workspace/preview-provider";
import { orderFiltersSchema } from "@/services/orders/filters";
import { queryPreview } from "@/services/orders/preview-query";

const inputClass = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";

export function PreviewOrders() {
  const { preview } = usePreview();
  const router = useRouter();
  const params = useSearchParams();
  const parsed = orderFiltersSchema.safeParse(Object.fromEntries(params));
  if (!preview) return (
    <div className="mt-6 rounded-xl border border-border bg-surface p-6">
      <p>Choose a CSV in Imports to explore a temporary local preview.</p>
      <Link href="/imports" className="mt-3 inline-block text-primary underline">Open imports</Link>
    </div>
  );
  if (!parsed.success) return <p role="alert" className="mt-6 text-error">Invalid filter parameters. <Link href="/orders" className="underline">Clear filters</Link></p>;
  const filters = parsed.data;
  const result = queryPreview(preview.orders, filters);
  const pages = Math.max(1, Math.ceil(result.total / filters.pageSize));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    values.forEach((value, key) => { if (typeof value === "string" && value) next.set(key, value); });
    router.push(`/orders?${next}`);
  }

  function pageLink(page: number) {
    const next = new URLSearchParams(params.toString());
    next.set("page", String(page));
    return `/orders?${next}`;
  }

  return (
    <>
      <p className="mt-3 text-sm text-primary">Temporary local preview</p>
      <form key={params.toString()} onSubmit={submit} className="mt-5 grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>Search<input name="search" defaultValue={filters.search} className={inputClass} /></label>
        <label>Category<select name="category" defaultValue={filters.category ?? ""} className={inputClass}>
          <option value="">All categories</option>
          {[...new Set(preview.orders.map((order) => order.category))].sort().map((category) => <option key={category}>{category}</option>)}
        </select></label>
        <label>Status<select name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">All statuses</option>
          {["delivered", "cancelled", "returned", "shipped", "processing", "pending"].map((status) => <option key={status}>{status}</option>)}
        </select></label>
        <label>Sort by<select name="sort" defaultValue={filters.sort} className={inputClass}>
          {["orderDate", "orderId", "customerName", "product", "category", "quantity", "amount", "status"].map((sort) => <option key={sort}>{sort}</option>)}
        </select></label>
        <label>From date<input type="date" name="from" defaultValue={filters.from} className={inputClass} /></label>
        <label>To date<input type="date" name="to" defaultValue={filters.to} className={inputClass} /></label>
        <label>Direction<select name="direction" defaultValue={filters.direction} className={inputClass}>
          <option value="desc">Descending</option><option value="asc">Ascending</option>
        </select></label>
        <div className="flex items-end gap-3">
          <button className="rounded-lg bg-primary px-4 py-2 text-surface">Apply</button>
          <Link href="/orders" className="px-2 py-2 text-primary underline">Clear</Link>
        </div>
      </form>
      <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <caption className="p-4 text-left font-medium">{result.total.toLocaleString()} matching orders</caption>
          <thead className="bg-tint"><tr>{["Order ID", "Customer", "Product", "Category", "Quantity", "Amount", "Date", "Status"].map((name) => <th key={name} scope="col" className="whitespace-nowrap p-3">{name}</th>)}</tr></thead>
          <tbody>{result.items.map((order) => (
            <tr key={order.orderId} className="border-t border-border">
              {[order.orderId, order.customerName, order.product, order.category, order.quantity, order.amount, order.orderDate, order.status].map((value, index) => <td key={index} className="whitespace-nowrap p-3">{value}</td>)}
            </tr>
          ))}</tbody>
        </table>
        {result.items.length === 0 && <p className="p-4">No orders match this view.</p>}
      </div>
      <nav aria-label="Order pages" className="mt-4 flex items-center gap-4">
        {filters.page > 1 && <Link href={pageLink(filters.page - 1)} className="text-primary underline">Previous</Link>}
        <span>Page {filters.page} of {pages}</span>
        {filters.page < pages && <Link href={pageLink(filters.page + 1)} className="text-primary underline">Next</Link>}
      </nav>
    </>
  );
}
