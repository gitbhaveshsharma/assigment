import type { ValidOrder } from "@/services/imports/validation";
import { cents } from "@/services/orders/filters";

function addRevenue(map: Map<string, bigint>, key: string, amount: string) {
  map.set(key, (map.get(key) ?? BigInt(0)) + cents(amount));
}

export function previewAnalytics(orders: ValidOrder[]) {
  const months = new Map<string, bigint>();
  const categories = new Map<string, bigint>();
  const statuses = new Map<string, number>();
  for (const order of orders) {
    addRevenue(months, order.orderDate.slice(0, 7), order.amount);
    addRevenue(categories, order.category, order.amount);
    statuses.set(order.status, (statuses.get(order.status) ?? 0) + 1);
  }
  return {
    monthly: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount]) => ({ month, revenue: Number(amount) / 100 })),
    categories: [...categories].sort(([a], [b]) => a.localeCompare(b)).map(([category, amount]) => ({ category, revenue: Number(amount) / 100 })),
    statuses: [...statuses].map(([status, count]) => ({ status, count })),
  };
}
