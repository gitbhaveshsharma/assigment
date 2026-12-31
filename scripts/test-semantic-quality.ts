import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { embedTexts, formatPgVector, GEMINI_DEFAULT_EMBEDDING_MODEL, getEmbeddingStats, semanticProductSearch } from "../src/services/ai/search";
import { orderFiltersSchema, type OrderFilters } from "../src/services/orders/filters";
import { queryOrders } from "../src/services/orders/query";

const envSchema = z.object({
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default(GEMINI_DEFAULT_EMBEDDING_MODEL),
});

type SearchCase = {
  question: string;
  expected: RegExp;
  filters?: Partial<OrderFilters>;
};

const cases: SearchCase[] = [
  { question: "wireless audio", expected: /headphones|speaker/i },
  { question: "portable solid state storage", expected: /portable ssd/i },
  { question: "computer display monitor", expected: /monitor/i },
  { question: "wireless mouse for a laptop", expected: /wireless mouse/i },
  { question: "camera for video calls", expected: /webcam/i },
  { question: "adapter hub for USB C ports", expected: /usb.c hub/i },
  { question: "noise cancelling headphones", expected: /headphones/i },
  { question: "weights for a home gym", expected: /dumbbell/i },
  { question: "mat for yoga exercises", expected: /yoga mat/i },
  { question: "shelter for two people camping", expected: /camping tent/i },
  { question: "furniture for storing books", expected: /bookshelf/i },
  { question: "organize a cluttered desk", expected: /desk organizer/i },
  { question: "small notes that stick to paper", expected: /sticky notes/i },
  { question: "paper for an office printer", expected: /a4 paper/i },
  { question: "electric device to boil water", expected: /electric kettle/i },
  { question: "device that cleans indoor air", expected: /air purifier/i },
  { question: "गाने सुनने के लिए हेडफोन या स्पीकर", expected: /headphones|speaker/i },
  { question: "mueble para guardar libros", expected: /bookshelf/i },
  { question: "bouteille d'eau pour le sport", expected: /water bottle/i },
  {
    question: "computer storage and screens",
    expected: /ssd|monitor/i,
    filters: { category: "Electronics", status: "delivered", minAmount: "200.00", sort: "amount", direction: "desc" },
  },
];

async function main() {
  const env = envSchema.parse(process.env);
  const config = { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_EMBEDDING_MODEL };
  const { db, close } = createDatabase();
  let passed = 0;
  try {
    const stats = await getEmbeddingStats(db, true);
    console.log(`Catalog: ${stats.indexedCount}/${stats.catalogCount} indexed`);
    console.log("Checking Gemini response...");
    const [vector] = await embedTexts(["wireless audio"], "query", config);
    console.log("Gemini responded. Checking vector lookup...");
    const literal = formatPgVector(vector);
    const probe = await Promise.race([
      db.execute(sql`SELECT product FROM public.product_embeddings WHERE model = ${config.model}
        ORDER BY embedding <=> ${literal}::extensions.vector LIMIT 5`),
      delay(20_000, undefined, { ref: false }).then(() => { throw new Error("Vector lookup timed out"); }),
    ]);
    console.log(`Vector lookup returned ${probe.length} products. Running search cases.`);
    for (const [index, test] of cases.entries()) {
      const start = Date.now();
      console.log(`Testing ${index + 1}/${cases.length}: ${test.question}`);
      try {
        const matches = await semanticProductSearch(db, test.question, config, 5, index === 0 ? console.log : undefined);
        assert.ok(matches.some((match) => test.expected.test(match.product)),
          `Expected a match for ${test.expected}; got ${matches.map((match) => match.product).join(", ")}`);
        const products = [...new Set(matches.map((match) => match.product))];
        const filters = orderFiltersSchema.parse({ ...test.filters, products, pageSize: 5 });
        if (index === 0) console.log("Loading matching orders...");
        const result = await queryOrders(db, filters);
        assert.ok(result.total > 0, "No orders for matching products and filters");
        assert.ok(result.items.every((item) => products.includes(item.product)), "Unexpected product in orders");
        if (filters.category) assert.ok(result.items.every((item) => item.category === filters.category));
        if (filters.status) assert.ok(result.items.every((item) => item.status === filters.status));
        if (filters.minAmount) assert.ok(result.items.every((item) => Number(item.amount) >= Number(filters.minAmount)));
        passed += 1;
        const top = matches.slice(0, 3).map((match) => `${match.product} (${match.similarity.toFixed(3)})`).join(", ");
        console.log(`PASS ${index + 1}/${cases.length} | ${test.question} | ${Date.now() - start} ms`);
        console.log(`  ${result.total} orders | ${top}`);
      } catch (error) {
        console.error(`FAIL ${index + 1}/${cases.length} | ${test.question} | ${error instanceof Error ? error.message : "Unknown error"}`);
      }
      if (index < cases.length - 1) await delay(1200);
    }
  } finally {
    await close();
  }
  console.log(`Summary: ${passed}/${cases.length} passed`);
  if (passed !== cases.length) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const metadata = z.object({ code: z.string().regex(/^[A-Z0-9_]{2,30}$/).optional(), cause: z.unknown().optional() });
  const outer = metadata.safeParse(error);
  const inner = outer.success ? metadata.safeParse(outer.data.cause) : null;
  console.error("Live semantic testing could not start.", inner?.success ? inner.data.code ?? "Unknown error" : outer.success ? outer.data.code ?? "Unknown error" : "Unknown error");
  process.exitCode = 1;
});
