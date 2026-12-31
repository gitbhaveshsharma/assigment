import { performance } from "node:perf_hooks";
import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { invalidateOrderAnalytics, orderAnalytics } from "../src/services/analytics/aggregate";

async function main() {
  const { db, close } = createDatabase();
  try {
    invalidateOrderAnalytics(db);
    const start = performance.now();
    const result = await orderAnalytics(db);
    const cold = performance.now();
    await orderAnalytics(db);
    const warm = performance.now();
    if (result.categories[0]) {
      const category = result.categories[0].category;
      const filtered = await orderAnalytics(db, { category });
      if (filtered.categories.some((item) => item.category !== category)) {
        throw new Error("Filtered analytics returned an unexpected category");
      }
      console.log("Category filter verified.");
    }
    console.log(`Cold query: ${Math.round(cold - start)} ms`);
    console.log(`Cached query: ${Math.round(warm - cold)} ms`);
    console.log(`Groups: ${result.monthly.length} months, ${result.categories.length} categories, ${result.statuses.length} statuses`);
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  const details = z.object({ code: z.string().regex(/^[A-Z0-9_]{2,30}$/).optional(), cause: z.unknown().optional() });
  const outer = details.safeParse(error);
  const inner = outer.success ? details.safeParse(outer.data.cause) : null;
  console.error("Analytics benchmark failed.", inner?.success ? inner.data.code ?? "Unknown error" : outer.success ? outer.data.code ?? "Unknown error" : "Unknown error");
  process.exitCode = 1;
});
