import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { POST as graphqlPost } from "../src/app/api/graphql/route";
import { getPublicSupabaseEnv } from "../src/lib/supabase/env";

const envSchema = z.object({
  TEST_ADMIN_EMAIL: z.email(),
  TEST_ADMIN_PASSWORD: z.string().min(1),
  TEST_VIEWER_EMAIL: z.email(),
  TEST_VIEWER_PASSWORD: z.string().min(1),
});

type GqlResponse<T> = {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
};

type OrderRow = {
  orderId: string;
  customerName: string;
  product: string;
  category: string;
  quantity: number;
  amount: string;
  orderDate: string;
  status: string;
};

type MatchRow = {
  product: string;
  category: string;
  similarity: number;
};

type CaseReport = {
  id: number;
  level: string;
  name: string;
  status: "PASS" | "FAIL";
  ms: number;
  detail: string;
};

const reports: CaseReport[] = [];

async function runCase(
  id: number,
  level: string,
  name: string,
  fn: () => Promise<string>,
) {
  const start = Date.now();
  try {
    const detail = await fn();
    reports.push({ id, level, name, status: "PASS", ms: Date.now() - start, detail });
    console.log(`PASS [#${String(id).padStart(2, "0")}] (${level}) ${name}\n     -> ${detail}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    reports.push({ id, level, name, status: "FAIL", ms: Date.now() - start, detail });
    console.error(`FAIL [#${String(id).padStart(2, "0")}] (${level}) ${name}\n     -> ${detail}`);
  }
}

async function gql<T>(
  query: string,
  variables: Record<string, unknown> | undefined,
  token: string,
): Promise<GqlResponse<T>> {
  const req = new Request("http://localhost:3000/api/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const res = await graphqlPost(req);
  return (await res.json()) as GqlResponse<T>;
}

async function signIn(email: string, password: string): Promise<string> {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicSupabaseEnv();
  const client = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Sign-in failed for ${email}: ${error?.message}`);
  return data.session.access_token;
}

const ORDERS_QUERY = `
  query Orders($filters: OrderFilters) {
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
  }
`;

const SEMANTIC_QUERY = `
  query Semantic($question: String!, $limit: Int) {
    semanticSearch(question: $question, limit: $limit) {
      product
      category
      similarity
    }
  }
`;

async function main() {
  const env = envSchema.parse(process.env);
  const adminToken = await signIn(env.TEST_ADMIN_EMAIL, env.TEST_ADMIN_PASSWORD);
  const viewerToken = await signIn(env.TEST_VIEWER_EMAIL, env.TEST_VIEWER_PASSWORD);

  // 1. Exact order ID lookup
  await runCase(1, "Basic", "Exact order ID lookup (ORD-049797)", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { search: "ORD-049797" } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.equal(res.data?.orders.total, 1);
    const row = res.data!.orders.items[0]!;
    assert.equal(row.customerName, "Fatima Costa");
    assert.equal(row.product, "Camping Tent, 2-person");
    assert.equal(row.amount, "129.00");
    return `1 row: ${row.orderId} | ${row.customerName} | ${row.product} | ${row.amount}`;
  });

  // 2. Default listing & count
  await runCase(2, "Basic", "Default page 1 listing (49,002 orders, date desc)", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { page: 1, pageSize: 25, sort: "orderDate", direction: "desc" } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.equal(res.data?.orders.total, 49002);
    assert.equal(res.data?.orders.items.length, 25);
    const dates = res.data!.orders.items.map((r) => r.orderDate);
    for (let i = 1; i < dates.length; i += 1) {
      assert.ok(dates[i - 1]! >= dates[i]!, `Dates out of order: ${dates[i - 1]} < ${dates[i]}`);
    }
    return `total=${res.data!.orders.total}, page1=${res.data!.orders.items.length}, topDate=${dates[0]}`;
  });

  // 3. Single status filter
  await runCase(3, "Basic", "Filter by status = delivered", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { status: "delivered", pageSize: 50 } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total > 0);
    assert.ok(res.data!.orders.items.every((r) => r.status === "delivered"));
    return `total=${res.data!.orders.total}, checked ${res.data!.orders.items.length} rows all 'delivered'`;
  });

  // 4. Single category filter
  await runCase(4, "Basic", "Filter by category = Electronics", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { category: "Electronics", pageSize: 50 } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total > 0);
    assert.ok(res.data!.orders.items.every((r) => r.category === "Electronics"));
    return `total=${res.data!.orders.total}, checked ${res.data!.orders.items.length} rows all 'Electronics'`;
  });

  // 5. Unicode customer name search
  await runCase(5, "Basic", "Unicode customer search (Layla Müller)", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { search: "Layla Müller" } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total >= 1);
    assert.ok(res.data!.orders.items.some((r) => r.orderId === "ORD-049836"));
    return `total=${res.data!.orders.total}, matched ORD-049836 (Layla Müller)`;
  });

  // 6. SQL LIKE wildcard escaping
  await runCase(6, "Basic", "SQL wildcard escaping (search = '%')", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { search: "%" } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total < 49002, "Wildcard '%' should NOT match all rows");
    return `total=${res.data!.orders.total} (escaped literal '%')`;
  });

  // 7. Numeric amount sort (not string sort!)
  await runCase(7, "Basic", "Numeric sort by amount DESC", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { sort: "amount", direction: "desc", pageSize: 20 } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const amounts = res.data!.orders.items.map((r) => Number(r.amount));
    for (let i = 1; i < amounts.length; i += 1) {
      assert.ok(amounts[i - 1]! >= amounts[i]!, `Amounts out of numeric order: ${amounts[i - 1]} < ${amounts[i]}`);
    }
    return `highest=${amounts[0]?.toFixed(2)}, 20th=${amounts[amounts.length - 1]?.toFixed(2)}`;
  });

  // 8. Date range boundary
  await runCase(8, "Intermediate", "Exact date range (2026-11-30 to 2026-11-30)", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { from: "2026-11-30", to: "2026-11-30", pageSize: 100 } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total >= 25);
    assert.ok(res.data!.orders.items.every((r) => r.orderDate === "2026-11-30"));
    return `total=${res.data!.orders.total}, all rows strictly 2026-11-30`;
  });

  // 9. Amount range boundary
  await runCase(9, "Intermediate", "Amount range (500.00 to 1000.00)", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      { filters: { minAmount: "500.00", maxAmount: "1000.00", pageSize: 100 } },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total > 0);
    assert.ok(
      res.data!.orders.items.every((r) => {
        const val = Number(r.amount);
        return val >= 500 && val <= 1000;
      }),
    );
    return `total=${res.data!.orders.total}, checked ${res.data!.orders.items.length} rows within [500, 1000]`;
  });

  // 10. Multi-field combined structured filter
  await runCase(10, "Intermediate", "Combined: Office Supplies + cancelled + >= 100.00", async () => {
    const res = await gql<{ orders: { total: number; items: OrderRow[] } }>(
      ORDERS_QUERY,
      {
        filters: {
          category: "Office Supplies",
          status: "cancelled",
          minAmount: "100.00",
          pageSize: 50,
          sort: "orderDate",
          direction: "desc",
        },
      },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    assert.ok(res.data!.orders.total >= 1);
    assert.ok(
      res.data!.orders.items.every(
        (r) => r.category === "Office Supplies" && r.status === "cancelled" && Number(r.amount) >= 100,
      ),
    );
    return `total=${res.data!.orders.total}, sample=${res.data!.orders.items[0]?.orderId} (${res.data!.orders.items[0]?.product}, ${res.data!.orders.items[0]?.amount})`;
  });

  // 11. Deterministic pagination across page 1 & page 2
  await runCase(11, "Intermediate", "Pagination stability (no duplicates page 1 vs page 2)", async () => {
    const [p1, p2] = await Promise.all([
      gql<{ orders: { items: OrderRow[] } }>(
        ORDERS_QUERY,
        { filters: { page: 1, pageSize: 25, sort: "orderDate", direction: "desc" } },
        viewerToken,
      ),
      gql<{ orders: { items: OrderRow[] } }>(
        ORDERS_QUERY,
        { filters: { page: 2, pageSize: 25, sort: "orderDate", direction: "desc" } },
        viewerToken,
      ),
    ]);
    const ids1 = new Set(p1.data!.orders.items.map((r) => r.orderId));
    const overlap = p2.data!.orders.items.filter((r) => ids1.has(r.orderId));
    assert.equal(overlap.length, 0);
    return `page1=25, page2=25, overlap=0`;
  });

  // 12. Invalid filter boundaries rejected cleanly
  await runCase(12, "Intermediate", "Invalid date & amount ranges rejected (BAD_REQUEST)", async () => {
    const badDate = await gql(
      ORDERS_QUERY,
      { filters: { from: "2026-12-01", to: "2026-01-01" } },
      viewerToken,
    );
    assert.equal(badDate.errors?.[0]?.extensions?.code, "BAD_REQUEST");

    const badAmount = await gql(
      ORDERS_QUERY,
      { filters: { minAmount: "500.00", maxAmount: "100.00" } },
      viewerToken,
    );
    assert.equal(badAmount.errors?.[0]?.extensions?.code, "BAD_REQUEST");
    return `date='${badDate.errors?.[0]?.message}', amount='${badAmount.errors?.[0]?.message}'`;
  });

  // 13. AI Semantic (Basic) — synonym match
  await runCase(13, "AI Basic", "Semantic synonym: 'wireless audio'", async () => {
    const res = await gql<{ semanticSearch: MatchRow[] }>(
      SEMANTIC_QUERY,
      { question: "wireless audio", limit: 5 },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const top = res.data!.semanticSearch;
    const names = top.map((m) => m.product);
    assert.ok(
      names.some((n) => /Speaker|Headphones/i.test(n)),
      `Expected audio product in top 5, got: ${names.join(", ")}`,
    );
    return top.slice(0, 3).map((m) => `${m.product} (${Math.round(m.similarity * 100)}%)`).join(", ");
  });

  // 14. AI Semantic (Basic) — natural phrase
  await runCase(14, "AI Basic", "Semantic phrase: 'outdoor sleep gear for camping'", async () => {
    const res = await gql<{ semanticSearch: MatchRow[] }>(
      SEMANTIC_QUERY,
      { question: "outdoor sleep gear for camping", limit: 5 },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const top = res.data!.semanticSearch;
    assert.equal(top[0]?.product, "Camping Tent, 2-person");
    return top.slice(0, 3).map((m) => `${m.product} (${Math.round(m.similarity * 100)}%)`).join(", ");
  });

  // 15. AI Semantic (Intermediate) — typo & casual phrasing
  await runCase(15, "AI Intermediate", "Semantic typo: 'exersize weights gym'", async () => {
    const res = await gql<{ semanticSearch: MatchRow[] }>(
      SEMANTIC_QUERY,
      { question: "exersize weights gym", limit: 5 },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const top = res.data!.semanticSearch;
    assert.ok(
      top.slice(0, 3).some((m) => /Dumbbell/i.test(m.product)),
      `Expected Dumbbell Set in top 3, got: ${top.map((m) => m.product).join(", ")}`,
    );
    return top.slice(0, 3).map((m) => `${m.product} (${Math.round(m.similarity * 100)}%)`).join(", ");
  });

  // 16. AI Semantic (Multilingual — Hindi)
  await runCase(16, "AI Multilingual", "Hindi query: 'गाने सुनने के लिए हेडफोन या स्पीकर'", async () => {
    const res = await gql<{ semanticSearch: MatchRow[] }>(
      SEMANTIC_QUERY,
      { question: "गाने सुनने के लिए हेडफोन या स्पीकर", limit: 5 },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const top = res.data!.semanticSearch;
    assert.ok(
      top.slice(0, 3).some((m) => /Headphones|Speaker/i.test(m.product)),
      `Expected Headphones/Speaker in top 3, got: ${top.map((m) => m.product).join(", ")}`,
    );
    return top.slice(0, 3).map((m) => `${m.product} (${Math.round(m.similarity * 100)}%)`).join(", ");
  });

  // 17. AI Semantic (Multilingual — Spanish)
  await runCase(17, "AI Multilingual", "Spanish query: 'mueble para guardar libros'", async () => {
    const res = await gql<{ semanticSearch: MatchRow[] }>(
      SEMANTIC_QUERY,
      { question: "mueble para guardar libros", limit: 5 },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const top = res.data!.semanticSearch;
    assert.ok(
      top.slice(0, 3).some((m) => /Bookshelf/i.test(m.product)),
      `Expected Bookshelf in top 3, got: ${top.map((m) => m.product).join(", ")}`,
    );
    return top.slice(0, 3).map((m) => `${m.product} (${Math.round(m.similarity * 100)}%)`).join(", ");
  });

  // 18. AI Semantic (Multilingual — French)
  await runCase(18, "AI Multilingual", "French query: \"bouteille d'eau pour le sport\"", async () => {
    const res = await gql<{ semanticSearch: MatchRow[] }>(
      SEMANTIC_QUERY,
      { question: "bouteille d'eau pour le sport", limit: 5 },
      viewerToken,
    );
    assert.equal(res.errors, undefined);
    const top = res.data!.semanticSearch;
    assert.ok(
      top.slice(0, 3).some((m) => /Water Bottle/i.test(m.product)),
      `Expected Water Bottle in top 3, got: ${top.map((m) => m.product).join(", ")}`,
    );
    return top.slice(0, 3).map((m) => `${m.product} (${Math.round(m.similarity * 100)}%)`).join(", ");
  });

  // 19. Complex Hybrid — Semantic + Structured Filters + Sort
  await runCase(
    19,
    "Complex Hybrid",
    "Semantic 'computer storage and screen' + delivered + 2026 + >= $200 + amount DESC",
    async () => {
      const sem = await gql<{ semanticSearch: MatchRow[] }>(
        SEMANTIC_QUERY,
        { question: "computer storage and screen", limit: 3 },
        viewerToken,
      );
      assert.equal(sem.errors, undefined);
      const products = [...new Set(sem.data!.semanticSearch.map((m) => m.product))];
      const productSet = new Set(products);

      const ordersRes = await gql<{ orders: { total: number; items: OrderRow[] } }>(
        ORDERS_QUERY,
        {
          filters: {
            products,
            status: "delivered",
            from: "2026-01-01",
            to: "2026-11-30",
            minAmount: "200.00",
            sort: "amount",
            direction: "desc",
            pageSize: 25,
          },
        },
        viewerToken,
      );
      assert.equal(ordersRes.errors, undefined);
      assert.ok(ordersRes.data!.orders.total > 0);
      const items = ordersRes.data!.orders.items;
      for (let i = 0; i < items.length; i += 1) {
        const r = items[i]!;
        assert.ok(productSet.has(r.product), `Unexpected product ${r.product}`);
        assert.equal(r.status, "delivered");
        assert.ok(r.orderDate >= "2026-01-01" && r.orderDate <= "2026-11-30");
        assert.ok(Number(r.amount) >= 200);
        if (i > 0) assert.ok(Number(items[i - 1]!.amount) >= Number(r.amount));
      }
      return `products=[${products.join(", ")}] -> ${ordersRes.data!.orders.total} orders; top=${items[0]?.orderId} ($${items[0]?.amount}, ${items[0]?.product})`;
    },
  );

  // 20. Complex — Index completeness + RBAC + SQL Analytics cross-check
  await runCase(20, "Complex System", "40/40 indexed + viewer blocked from re-index + analytics sum == 49,002", async () => {
    const statsRes = await gql<{
      embeddingStats: { catalogCount: number; indexedCount: number; configured: boolean };
    }>("{ embeddingStats { catalogCount indexedCount configured } }", undefined, adminToken);
    assert.equal(statsRes.errors, undefined);
    assert.equal(statsRes.data?.embeddingStats.configured, true);
    assert.equal(statsRes.data?.embeddingStats.catalogCount, 40);
    assert.equal(statsRes.data?.embeddingStats.indexedCount, 40);

    const viewerReindex = await gql("mutation { indexProductEmbeddings { indexed total } }", undefined, viewerToken);
    assert.equal(viewerReindex.errors?.[0]?.extensions?.code, "FORBIDDEN");

    const analyticsRes = await gql<{
      analytics: { statuses: { status: string; count: number }[] };
    }>("{ analytics { statuses { status count } } }", undefined, viewerToken);
    assert.equal(analyticsRes.errors, undefined);
    const totalFromAnalytics = analyticsRes.data!.analytics.statuses.reduce((sum, s) => sum + s.count, 0);
    assert.equal(totalFromAnalytics, 49002);

    return `indexed=40/40, viewer re-index=FORBIDDEN, analyticsSum=${totalFromAnalytics}`;
  });

  const passed = reports.filter((r) => r.status === "PASS").length;
  const failed = reports.filter((r) => r.status === "FAIL").length;
  console.log(`\n=== SUMMARY: ${passed}/20 PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("Test runner failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
