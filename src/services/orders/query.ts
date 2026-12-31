import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, type SQL } from "drizzle-orm";
import type { Database } from "@/db/client";
import { orders } from "@/db/schema";
import type { OrderFilters } from "./filters";

const sortColumns = {
  orderId: orders.orderId,
  customerName: orders.customerName,
  product: orders.product,
  category: orders.category,
  quantity: orders.quantity,
  amount: orders.amount,
  orderDate: orders.orderDate,
  status: orders.status,
};

function literalPattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

export function orderConditions(filters: OrderFilters): SQL[] {
  const clauses: SQL[] = [];
  if (filters.orderId) clauses.push(eq(orders.orderId, filters.orderId));
  if (filters.customerName) clauses.push(ilike(orders.customerName, literalPattern(filters.customerName)));
  if (filters.product) clauses.push(ilike(orders.product, literalPattern(filters.product)));
  if (filters.quantity) clauses.push(eq(orders.quantity, filters.quantity));
  if (filters.search) {
    const pattern = literalPattern(filters.search);
    const search = or(ilike(orders.orderId, pattern), ilike(orders.customerName, pattern), ilike(orders.product, pattern));
    if (search) clauses.push(search);
  }
  if (filters.products && filters.products.length > 0) {
    clauses.push(inArray(orders.product, filters.products));
  }
  if (filters.category) clauses.push(eq(orders.category, filters.category));
  if (filters.status) clauses.push(eq(orders.status, filters.status));
  if (filters.from) clauses.push(gte(orders.orderDate, filters.from));
  if (filters.to) clauses.push(lte(orders.orderDate, filters.to));
  if (filters.minAmount) clauses.push(gte(orders.amount, filters.minAmount));
  if (filters.maxAmount) clauses.push(lte(orders.amount, filters.maxAmount));
  return clauses;
}

export async function queryOrders(db: Database, filters: OrderFilters) {
  const where = and(...orderConditions(filters));
  const sort = filters.direction === "asc" ? asc : desc;
  const items = await db.select().from(orders).where(where)
    .orderBy(sort(sortColumns[filters.sort]), asc(orders.id))
    .limit(filters.pageSize).offset((filters.page - 1) * filters.pageSize);
  const totals = await db.select({ total: count() }).from(orders).where(where);
  return { items, total: totals[0]?.total ?? 0 };
}

export async function listOrderCategories(db: Database): Promise<string[]> {
  const rows = await db
    .selectDistinct({ category: orders.category })
    .from(orders)
    .orderBy(asc(orders.category));
  return rows.map((row) => row.category);
}
