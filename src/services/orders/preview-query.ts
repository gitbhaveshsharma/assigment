import type { ValidOrder } from "@/services/imports/validation";
import { cents, type OrderFilters } from "./filters";

export function queryPreview(orders: ValidOrder[], filters: OrderFilters) {
  const search = filters.search?.toLowerCase();
  const matching = orders.filter((order) => {
    if (search && ![order.orderId, order.customerName, order.product].some((value) => value.toLowerCase().includes(search))) return false;
    if (filters.category && order.category !== filters.category) return false;
    if (filters.status && order.status !== filters.status) return false;
    if (filters.from && order.orderDate < filters.from) return false;
    if (filters.to && order.orderDate > filters.to) return false;
    if (filters.minAmount && cents(order.amount) < cents(filters.minAmount)) return false;
    if (filters.maxAmount && cents(order.amount) > cents(filters.maxAmount)) return false;
    return true;
  });
  matching.sort((left, right) => {
    const a = left[filters.sort];
    const b = right[filters.sort];
    const comparison = filters.sort === "amount"
      ? compareCents(left.amount, right.amount)
      : typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    return comparison * (filters.direction === "asc" ? 1 : -1) || left.orderId.localeCompare(right.orderId);
  });
  const start = (filters.page - 1) * filters.pageSize;
  return { total: matching.length, items: matching.slice(start, start + filters.pageSize) };
}

function compareCents(left: string, right: string): number {
  const a = cents(left);
  const b = cents(right);
  return a < b ? -1 : a > b ? 1 : 0;
}
