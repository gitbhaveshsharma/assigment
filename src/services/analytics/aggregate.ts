import { and, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { orders } from "@/db/schema";
import { analyticsFiltersSchema, type AnalyticsFilters } from "./filters";
import { orderConditions } from "@/services/orders/query";
import { orderFiltersSchema } from "@/services/orders/filters";

const aggregateRows = z.array(z.object({
  kind: z.enum(["month", "category", "status"]),
  label: z.string(),
  revenue: z.string(),
  count: z.number().int().nonnegative(),
}));

async function readAnalytics(db: Database, filters: AnalyticsFilters) {
  const month = sql`to_char(${orders.orderDate}, 'YYYY-MM')`;
  const where = and(...orderConditions(orderFiltersSchema.parse(filters))) ?? sql`true`;
  const rows = aggregateRows.parse(await db.execute(sql`
    select
      case
        when grouping(${month}) = 0 then 'month'
        when grouping(${orders.category}) = 0 then 'category'
        else 'status'
      end as kind,
      coalesce(${month}, ${orders.category}, ${orders.status}) as label,
      sum(${orders.amount})::text as revenue,
      count(*)::int as count
    from ${orders}
    where ${where}
    group by grouping sets ((${month}), (${orders.category}), (${orders.status}))
  `));

  const monthly: { month: string; revenue: string }[] = [];
  const categories: { category: string; revenue: string }[] = [];
  const statuses: { status: string; count: number }[] = [];
  for (const row of rows) {
    if (row.kind === "month") monthly.push({ month: row.label, revenue: row.revenue });
    if (row.kind === "category") categories.push({ category: row.label, revenue: row.revenue });
    if (row.kind === "status") statuses.push({ status: row.label, count: row.count });
  }
  monthly.sort((a, b) => a.month.localeCompare(b.month));
  categories.sort((a, b) => a.category.localeCompare(b.category));
  statuses.sort((a, b) => a.status.localeCompare(b.status));
  const dimensions = {
    month, category: orders.category, status: orders.status, product: orders.product,
    customerName: orders.customerName, orderId: orders.orderId, quantity: orders.quantity, amount: orders.amount,
    categoryStatus: sql`concat(${orders.category}, ' / ', ${orders.status})`,
  };
  const dimension = filters.groupBy ? dimensions[filters.groupBy] : month;
  const breakdown = filters.groupBy ? await db.execute(sql`
    select ${dimension}::text as label, count(*)::int as count, sum(${orders.amount})::text as revenue
    from ${orders} where ${where}
    group by ${dimension} order by count(*) desc limit 30
  `).then((result) => z.array(z.object({ label: z.string(), count: z.number(), revenue: z.string() })).parse(result)) : [];
  return { monthly, categories, statuses, breakdown };
}

type AnalyticsResult = Awaited<ReturnType<typeof readAnalytics>>;
type CacheEntry = { expiresAt: number; result: Promise<AnalyticsResult> };
const cache = new WeakMap<Database, Map<string, CacheEntry>>();
const CACHE_MS = 30_000;

export function invalidateOrderAnalytics(db: Database) {
  cache.delete(db);
}

export function orderAnalytics(db: Database, input: AnalyticsFilters = {}): Promise<AnalyticsResult> {
  const filters = analyticsFiltersSchema.parse(input);
  const key = JSON.stringify(filters);
  const entries = cache.get(db) ?? new Map<string, CacheEntry>();
  cache.set(db, entries);
  const existing = entries.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.result;

  for (const [entryKey, value] of entries) {
    if (value.expiresAt <= Date.now()) entries.delete(entryKey);
  }
  if (entries.size >= 100) entries.delete(entries.keys().next().value ?? "");
  const entry: CacheEntry = { expiresAt: Date.now() + CACHE_MS, result: readAnalytics(db, filters) };
  entries.set(key, entry);
  void entry.result.catch(() => {
    if (entries.get(key) === entry) entries.delete(key);
  });
  return entry.result;
}
