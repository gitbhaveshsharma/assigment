import { count, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { orders } from "@/db/schema";

export async function orderAnalytics(db: Database) {
  const [monthly, categories, statuses] = await Promise.all([
    db.select({
      month: sql<string>`to_char(${orders.orderDate}, 'YYYY-MM')`,
      revenue: sql<string>`sum(${orders.amount})::text`,
    }).from(orders).groupBy(sql`to_char(${orders.orderDate}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${orders.orderDate}, 'YYYY-MM')`),
    db.select({ category: orders.category, revenue: sql<string>`sum(${orders.amount})::text` })
      .from(orders).groupBy(orders.category).orderBy(orders.category),
    db.select({ status: orders.status, count: count() })
      .from(orders).groupBy(orders.status).orderBy(orders.status),
  ]);
  return { monthly, categories, statuses };
}
