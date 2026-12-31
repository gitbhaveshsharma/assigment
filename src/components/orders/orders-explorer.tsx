"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { executeGraphQL } from "@/lib/graphql/client";
import { orderStatuses } from "@/services/imports/validation";
import { orderFiltersSchema } from "@/services/orders/filters";
import { extractOrderFilters } from "@/services/orders/natural-filters";
import { TableLoadingCaption, TableSkeletonRows } from "@/components/ui/table-skeleton";

type OrderItem = {
  orderId: string;
  customerName: string;
  product: string;
  category: string;
  quantity: number;
  amount: string;
  orderDate: string;
  status: string;
};

type SemanticMatch = {
  product: string;
  category: string;
  similarity: number;
};

type OrdersQueryResult = {
  orders: { items: OrderItem[]; total: number };
  categories: string[];
};

const ORDERS_QUERY = `
  query OrdersView($filters: OrderFilters) {
    orders(filters: $filters) {
      total
      items {
        orderId
        customerName
        product
        category
        quantity
        amount
        orderDate
        status
      }
    }
    categories
  }
`;

const SEMANTIC_SEARCH_QUERY = `
  query SemanticSearch($question: String!, $limit: Int) {
    semanticSearch(question: $question, limit: $limit) {
      product
      category
      similarity
    }
  }
`;

const inputClass = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";

function parseOrderParams(params: URLSearchParams) {
  const raw: Record<string, unknown> = Object.fromEntries(params);
  const products = params.getAll("products").filter((value) => value.trim().length > 0);
  if (products.length > 0) {
    raw.products = products;
  } else {
    delete raw.products;
  }
  return orderFiltersSchema.safeParse(raw);
}

export function OrdersExplorer() {
  const router = useRouter();
  const params = useSearchParams();
  const paramsKey = params.toString();
  const parsed = parseOrderParams(params);

  const [data, setData] = useState<OrdersQueryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [matches, setMatches] = useState<SemanticMatch[]>([]);
  const [searched, setSearched] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!parsed.success) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await executeGraphQL<OrdersQueryResult>(ORDERS_QUERY, { filters: parsed.data });
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load orders");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  if (!parsed.success) {
    return (
      <p role="alert" className="mt-6 text-error">
        Invalid filter parameters.{" "}
        <Link href="/orders" className="underline">
          Clear filters
        </Link>
      </p>
    );
  }

  const filters = parsed.data;
  const total = data?.orders.total ?? 0;
  const items = data?.orders.items ?? [];
  const categories = data?.categories ?? [];
  const pages = Math.max(1, Math.ceil(total / filters.pageSize));
  const semanticMode = aiLoading || searched || matches.length > 0 || Boolean(filters.products?.length);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    values.forEach((value, key) => {
      if (typeof value === "string" && value.trim()) next.set(key, value.trim());
    });
    next.set("page", "1");
    setMatches([]);
    router.push(`/orders?${next}`);
  }

  async function submitSemanticSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim()) return;
    setAiLoading(true);
    setSearched(true);
    setMatches([]);
    try {
      const { filters: extracted, productText } = extractOrderFilters(question);
      if (!productText && Object.keys(extracted).length > 0) {
        const next = new URLSearchParams();
        Object.entries(extracted).forEach(([key, value]) => next.set(key, value));
        next.set("page", "1");
        router.push(`/orders?${next}`);
        toast.success("Order filters applied");
        return;
      }
      const result = await executeGraphQL<{ semanticSearch: SemanticMatch[] }>(SEMANTIC_SEARCH_QUERY, {
        question: productText || question.trim(),
        limit: 8,
      });
      const found = result.semanticSearch;
      setMatches(found);
      if (found.length === 0) {
        toast.info("No similar products found");
        return;
      }
      const next = new URLSearchParams();
      Object.entries(extracted).forEach(([key, value]) => next.set(key, value));
      const uniqueProducts = [...new Set(found.map((item) => item.product))];
      for (const product of uniqueProducts) {
        next.append("products", product);
      }
      next.set("page", "1");
      router.push(`/orders?${next}`);
      toast.success(`Matched ${uniqueProducts.length} product(s) using Gemini semantic search`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Semantic search failed");
    } finally {
      setAiLoading(false);
    }
  }

  function clearSemanticSearch() {
    setQuestion("");
    setMatches([]);
    setSearched(false);
    router.push("/orders");
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Filtered view link copied");
    } catch {
      toast.error("Could not copy link");
    }
  }

  function pageLink(page: number) {
    const next = new URLSearchParams(paramsKey);
    next.set("page", String(page));
    return `/orders?${next}`;
  }

  return (
    <div className="mt-6 space-y-5">
      <section aria-busy={aiLoading} className="space-y-3 rounded-xl border border-border bg-tint p-4">
        <form onSubmit={submitSemanticSearch} className="flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1 text-sm font-medium">
            Semantic product search (Gemini Embeddings + pgvector)
            <input
              type="text"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder='Search in any language, e.g. "wireless audio" or "ऑडियो"'
              className={`mt-1 ${inputClass}`}
            />
          </label>
          <button
            type="submit"
            disabled={aiLoading || !question.trim()}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-surface disabled:opacity-60"
          >
            {aiLoading ? "Searching..." : "Semantic search"}
          </button>
        </form>

        {aiLoading && (
          <div role="status" className="rounded-lg border border-border bg-surface p-3">
            <p className="text-sm font-medium text-primary">Finding related products...</p>
            <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-tint">
              <div className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse" />
            </div>
          </div>
        )}

        {matches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-primary">Closest products:</span>
            {matches.map((item) => (
              <span
                key={`${item.category}-${item.product}`}
                className="rounded-md border border-border bg-surface px-2 py-1"
              >
                {item.product} ({item.category}) · {Math.round(item.similarity * 100)}%
              </span>
            ))}
          </div>
        )}

        {!aiLoading && filters.products && filters.products.length > 0 && matches.length === 0 && (
          <p className="text-xs text-primary">
            Filtered to {filters.products.length} semantic product match(es).{" "}
            <Link href="/orders" className="underline">
              Clear
            </Link>
          </p>
        )}
        {!aiLoading && semanticMode && (filters.status || filters.minAmount || filters.maxAmount) && (
          <p className="text-sm text-primary">
            Applied filters
            {filters.status && ` · Status: ${filters.status}`}
            {filters.minAmount && filters.minAmount === filters.maxAmount
              ? ` · Amount: ${filters.minAmount}`
              : `${filters.minAmount ? ` · Minimum: ${filters.minAmount}` : ""}${filters.maxAmount ? ` · Maximum: ${filters.maxAmount}` : ""}`}
          </p>
        )}
        {semanticMode && !aiLoading && (
          <button type="button" onClick={clearSemanticSearch} className="text-sm font-medium text-primary underline">
            Clear search and show filters
          </button>
        )}
      </section>

      {!semanticMode && (
      <form
        key={paramsKey}
        onSubmit={submitFilters}
        className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="text-sm">
          Search
          <input name="search" defaultValue={filters.search ?? ""} className={`mt-1 ${inputClass}`} />
        </label>
        <label className="text-sm">
          Category
          <select name="category" defaultValue={filters.category ?? ""} className={`mt-1 ${inputClass}`}>
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Status
          <select name="status" defaultValue={filters.status ?? ""} className={`mt-1 ${inputClass}`}>
            <option value="">All statuses</option>
            {orderStatuses.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Sort by
          <select name="sort" defaultValue={filters.sort} className={`mt-1 ${inputClass}`}>
            {[
              ["orderDate", "Order date"],
              ["orderId", "Order ID"],
              ["customerName", "Customer"],
              ["product", "Product"],
              ["category", "Category"],
              ["quantity", "Quantity"],
              ["amount", "Amount"],
              ["status", "Status"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          From date
          <input type="date" name="from" defaultValue={filters.from ?? ""} className={`mt-1 ${inputClass}`} />
        </label>
        <label className="text-sm">
          To date
          <input type="date" name="to" defaultValue={filters.to ?? ""} className={`mt-1 ${inputClass}`} />
        </label>
        <label className="text-sm">
          Min amount
          <input
            type="text"
            inputMode="decimal"
            name="minAmount"
            placeholder="0.00"
            defaultValue={filters.minAmount ?? ""}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="text-sm">
          Max amount
          <input
            type="text"
            inputMode="decimal"
            name="maxAmount"
            placeholder="10000.00"
            defaultValue={filters.maxAmount ?? ""}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="text-sm">
          Direction
          <select name="direction" defaultValue={filters.direction} className={`mt-1 ${inputClass}`}>
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-3">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-surface">
            Apply filters
          </button>
          <button
            type="button"
            onClick={copyShareLink}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-tint"
          >
            Copy share link
          </button>
          <Link
            href="/orders"
            onClick={() => setMatches([])}
            className="px-2 py-2 text-sm text-primary underline"
          >
            Clear
          </Link>
        </div>
      </form>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">
          {error}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <caption className="p-4 text-left font-medium">
            {loading || aiLoading ? <TableLoadingCaption label="Loading matching orders" /> : `${total.toLocaleString()} matching orders`}
          </caption>
          <thead className="bg-tint">
            <tr>
              {["Order ID", "Customer", "Product", "Category", "Quantity", "Amount", "Date", "Status"].map((name) => (
                <th key={name} scope="col" className="whitespace-nowrap p-3">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(loading || aiLoading) && <TableSkeletonRows columns={8} />}
            {!loading && !aiLoading &&
              items.map((order) => (
                <tr key={order.orderId} className="border-t border-border">
                  <td className="whitespace-nowrap p-3 font-mono text-xs">{order.orderId}</td>
                  <td className="whitespace-nowrap p-3">{order.customerName}</td>
                  <td className="whitespace-nowrap p-3">{order.product}</td>
                  <td className="whitespace-nowrap p-3">{order.category}</td>
                  <td className="whitespace-nowrap p-3">{order.quantity}</td>
                  <td className="whitespace-nowrap p-3 font-medium">{order.amount}</td>
                  <td className="whitespace-nowrap p-3">{order.orderDate}</td>
                  <td className="whitespace-nowrap p-3 capitalize">{order.status}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {!loading && !aiLoading && items.length === 0 && !error && (
          <p className="p-4 text-sm">No orders match this view. Import a CSV or adjust your filters.</p>
        )}
      </div>

      <nav aria-label="Order pages" className="flex items-center gap-4 text-sm">
        {filters.page > 1 && (
          <Link href={pageLink(filters.page - 1)} className="text-primary underline">
            Previous
          </Link>
        )}
        <span>
          Page {filters.page} of {pages}
        </span>
        {filters.page < pages && (
          <Link href={pageLink(filters.page + 1)} className="text-primary underline">
            Next
          </Link>
        )}
      </nav>
    </div>
  );
}
