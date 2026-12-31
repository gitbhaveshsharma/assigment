import { createDatabase } from "../src/db/client";
import { z } from "zod";
import { executeLocal } from "../src/graphql/execute-local";
import { orderFiltersSchema } from "../src/services/orders/filters";

async function main() {
  const filters = orderFiltersSchema.parse(Object.fromEntries(new URLSearchParams(process.argv[2] ?? "")));
  const { db, close } = createDatabase();
  try {
    const result = await executeLocal(
      `query Report($filters: OrderFilters) {
        orders(filters: $filters) { total items { orderId customerName product category quantity amount orderDate status } }
        analytics { monthly { month revenue } categories { category revenue } statuses { status count } }
      }`,
      { filters }, { db }, z.record(z.string(), z.unknown()),
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await close();
  }
}

main().catch(() => {
  console.error("Report failed. Check the database connection and filter parameters.");
  process.exitCode = 1;
});
