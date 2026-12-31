import { createDatabase } from "../src/db/client";
import { extractOrderFilters } from "../src/services/orders/natural-filters";
import { orderFiltersSchema } from "../src/services/orders/filters";
import { queryOrders } from "../src/services/orders/query";

async function main() {
  const { filters } = extractOrderFilters("get me product that has amount 100 and delivered");
  const { db, close } = createDatabase();
  try {
    const result = await queryOrders(db, orderFiltersSchema.parse({ ...filters, pageSize: 5 }));
    console.log(JSON.stringify({ filters, total: result.total, items: result.items.map(({ product, amount, status }) => ({ product, amount, status })) }, null, 2));
  } finally {
    await close();
  }
}

main().catch(() => {
  console.error("Order check failed.");
  process.exitCode = 1;
});
