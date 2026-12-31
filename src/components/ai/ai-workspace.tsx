"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { z } from "zod";
import { executeGraphQL } from "@/lib/graphql/client";
import { planWorkspaceQuestion } from "@/services/ai/plan";
import { analyticsFiltersSchema } from "@/services/analytics/filters";

const rowSchema = z.object({
  orderId: z.string(), customerName: z.string(), product: z.string(), category: z.string(),
  quantity: z.number(), amount: z.string(), orderDate: z.string(), status: z.string(),
});
const resultSchema = z.object({ orders: z.object({ total: z.number(), items: z.array(rowSchema) }) });
const chartSchema = z.object({ analytics: z.object({
  breakdown: z.array(z.object({ label: z.string(), count: z.number(), revenue: z.string().transform(Number) })),
}) });
const searchSchema = z.object({ semanticSearch: z.array(z.object({ product: z.string() })) });

const ordersQuery = `query WorkspaceOrders($filters: OrderFilters) {
  orders(filters: $filters) { total items { orderId customerName product category quantity amount orderDate status } }
}`;
const chartQuery = `query WorkspaceChart($filters: AnalyticsFilters) {
  analytics(filters: $filters) { breakdown { label count revenue } }
}`;
const searchQuery = `query WorkspaceSearch($question: String!) {
  semanticSearch(question: $question, limit: 5) { product }
}`;
const columns = ["Order ID", "Customer", "Product", "Category", "Quantity", "Amount", "Date", "Status"];
const historySchema = z.array(z.object({
  question: z.string(),
  total: z.number().optional(),
  items: z.array(rowSchema).optional(),
  chart: z.array(z.object({ label: z.string(), count: z.number(), revenue: z.number() })).optional(),
  dimension: z.string().optional(),
  chartStyle: z.enum(["pie", "line", "bar"]).optional(),
  metric: z.enum(["count", "revenue"]).optional(),
}));
type ChatEntry = z.infer<typeof historySchema>[number];

function HistoryChart({ entry }: { entry: ChatEntry }) {
  const data = entry.chart ?? [];
  const style = entry.chartStyle ?? (/\b(pie|donut)\b/i.test(entry.question) ? "pie" : /\bline\b/i.test(entry.question) ? "line" : "bar");
  const metric = entry.metric ?? "revenue";
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        {style === "pie" ? (
          <PieChart><Pie data={data} dataKey={metric} nameKey="label" outerRadius={90}>
            {data.map((group, index) => <Cell key={group.label} fill={index % 2 ? "var(--color-accent)" : "var(--color-primary)"} />)}
          </Pie><Tooltip /></PieChart>
        ) : style === "line" ? (
          <LineChart data={data}><CartesianGrid stroke="var(--color-border)" /><XAxis dataKey="label" /><YAxis /><Tooltip /><Line dataKey={metric} stroke="var(--color-primary)" /></LineChart>
        ) : (
          <BarChart data={data}><CartesianGrid stroke="var(--color-border)" /><XAxis dataKey="label" /><YAxis /><Tooltip /><Bar dataKey={metric} fill="var(--color-primary)" /></BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
const suggestions = [
  "Show delivered orders with amount 100", "Graph revenue by category",
  "Find wireless headphones", "Pie chart by status", "Line chart revenue by month",
  "Graph order count by product", 'Show orders for customer "Fatima Costa"',
  "Graph revenue by quantity", "Find order ORD-049797", "Pie chart by category for delivered orders",
  "Show Electronics orders above 200", "Graph revenue by customer",
];

function SuggestionBadge({ index, onSelect }: { index: number; onSelect: (prompt: string) => void }) {
  const [position, setPosition] = useState(index);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let timer: number;
    let fadeTimer: number;
    function schedule() {
      timer = window.setTimeout(() => {
        setVisible(false);
        fadeTimer = window.setTimeout(() => {
          setPosition((previous) => (previous + 4 + Math.floor(Math.random() * 2) * 4) % suggestions.length);
          setVisible(true);
          schedule();
        }, 350);
      }, 7000 + Math.random() * 8000);
    }
    schedule();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(fadeTimer);
    };
  }, []);
  const prompt = suggestions[position];
  return (
    <button type="button" onClick={() => onSelect(prompt)}
      className={`rounded-full border border-border bg-surface px-4 py-2 text-sm transition-opacity duration-300 motion-reduce:transition-none hover:bg-tint ${visible ? "opacity-100" : "opacity-0"}`}>
      {prompt}
    </button>
  );
}

function ScrollControls() {
  const [position, setPosition] = useState({ up: false, down: false });
  useEffect(() => {
    function update() {
      const height = document.documentElement.scrollHeight;
      setPosition({ up: window.scrollY > 100, down: window.scrollY + window.innerHeight < height - 100 });
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);
  function scroll(top: number) {
    window.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  if (!position.up && !position.down) return null;
  return (
    <div className="fixed right-4 top-1/2 z-20 flex flex-col gap-2">
      {position.up && <button type="button" onClick={() => scroll(0)} className="rounded-full border border-border bg-surface px-3 py-2 text-sm text-primary shadow-sm">Up</button>}
      {position.down && <button type="button" onClick={() => scroll(document.documentElement.scrollHeight)} className="rounded-full border border-border bg-surface px-3 py-2 text-sm text-primary shadow-sm">Down</button>}
    </div>
  );
}

export function AiWorkspace() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<z.infer<typeof resultSchema> | null>(null);
  const [chart, setChart] = useState<z.infer<typeof chartSchema>["analytics"]["breakdown"]>([]);
  const [dimension, setDimension] = useState<string>();
  const [chartStyle, setChartStyle] = useState("bar");
  const [metric, setMetric] = useState("revenue");
  const [explanation, setExplanation] = useState("");
  const [link, setLink] = useState("/orders");
  const [history, setHistory] = useState<ChatEntry[]>([]);
  const [historyReady, setHistoryReady] = useState(false);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("ai-workspace-history");
      if (stored) {
        const parsed = historySchema.safeParse(JSON.parse(stored));
        if (parsed.success) setHistory(parsed.data);
      }
    } catch {
      sessionStorage.removeItem("ai-workspace-history");
    }
    setHistoryReady(true);
  }, []);

  useEffect(() => {
    if (historyReady) {
      try {
        sessionStorage.setItem("ai-workspace-history", JSON.stringify(history));
      } catch {
        // Keep the in-memory session if browser storage is unavailable.
      }
    }
  }, [history, historyReady]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || loading) return;
    const submitted = question.trim();
    setQuestion("");
    if (result && /\b(explain|interpret|summarize|summary)\b/i.test(submitted)) {
      explainResults();
      return;
    }
    setHistory((previous) => [...previous.slice(-19), { question: submitted }]);
    setExplanation("");
    setLoading(true);
    setError("");
    setResult(null);
    setChart([]);
    try {
      const plan = planWorkspaceQuestion(submitted);
      const filters = analyticsFiltersSchema.parse(plan.filters);
      if (plan.semanticText || (!Object.keys(filters).length && !plan.chart)) {
        const matches = searchSchema.parse(await executeGraphQL(searchQuery, { question: plan.semanticText || submitted }));
        filters.products = [...new Set(matches.semanticSearch.map((item) => item.product))];
        if (!filters.products.length) throw new Error("No matching products found.");
      }
      const orders = resultSchema.parse(await executeGraphQL(ordersQuery, {
        filters: { ...filters, pageSize: 20 },
      }));
      let savedChart: z.infer<typeof chartSchema>["analytics"]["breakdown"] = [];
      if (plan.chart) {
        const groups = chartSchema.parse(await executeGraphQL(chartQuery, {
          filters: { ...filters, groupBy: plan.chart },
        }));
        setChart(groups.analytics.breakdown);
        savedChart = groups.analytics.breakdown;
      }
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
        else if (value !== undefined) params.set(key, String(value));
      }
      setLink(`/orders?${params}`);
      setDimension(plan.chart);
      setChartStyle(plan.chartStyle);
      setMetric(plan.metric);
      setResult(orders);
      setHistory((previous) => previous.map((entry, index) => index === previous.length - 1
        ? { ...entry, total: orders.orders.total, items: orders.orders.items, chart: savedChart, dimension: plan.chart, chartStyle: plan.chartStyle, metric: plan.metric }
        : entry));
    } catch {
      setError("Could not complete this question. Try a product name or a filter such as status delivered.");
    } finally {
      setLoading(false);
    }
  }

  function explainResults() {
    if (!result) return;
    if (dimension && chart.length) {
      const ranked = [...chart].sort((a, b) => metric === "count" ? b.count - a.count : b.revenue - a.revenue);
      const first = ranked[0];
      const total = ranked.reduce((sum, group) => sum + (metric === "count" ? group.count : group.revenue), 0);
      const value = metric === "count" ? first.count : first.revenue;
      setExplanation(`${first.label} has the highest ${metric} among the displayed groups, at ${value.toLocaleString()}. ${total > 0 ? `That is approximately ${Math.round(value / total * 100)}% of the displayed total.` : "The displayed total is zero."} The chart contains up to 30 groups.`);
    } else {
      const items = result.orders.items;
      const categories = new Set(items.map((item) => item.category));
      setExplanation(`The filters matched ${result.orders.total.toLocaleString()} orders. This table shows the first ${items.length.toLocaleString()} across ${categories.size} categories. Use View all to browse the complete matching set.`);
    }
  }

  return (
    <div className="mt-6 flex min-h-[calc(100dvh-13rem)] flex-col gap-5">
      {!result && !loading && !error && history.length === 0 && (
        <section className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
        
          <h2 className="mt-4 text-2xl font-semibold">What would you like to discover?</h2>
          <div className="mt-5 flex max-w-2xl flex-wrap justify-center gap-2">
            {[0, 1, 2, 3].map((index) => <SuggestionBadge key={index} index={index} onSelect={setQuestion} />)}
          </div>
        </section>
      )}
      {history.length > 0 && (
        <section aria-label="Chat history" className="space-y-3">
          {history.filter((entry) => !/^(explain results|explain this chart|summarize results)$/i.test(entry.question.trim())).map((entry, index, entries) => (
            <div key={index} className="space-y-2">
              <div className="ml-auto w-fit max-w-[85%] rounded-xl bg-tint px-4 py-3 text-sm">{entry.question}</div>
              {planWorkspaceQuestion(entry.question).chart && !entry.dimension && entry.items && (
                <button type="button" onClick={() => setQuestion(entry.question)} className="text-sm text-primary underline">
                  Run this chart request again
                </button>
              )}
              {(index < entries.length - 1 || !result) && entry.items && (!planWorkspaceQuestion(entry.question).chart || entry.dimension) && (
                <details className="rounded-lg border border-border bg-surface p-3 text-sm">
                  <summary className="cursor-pointer text-primary">{entry.dimension ? `Chart by ${entry.dimension}` : `${entry.total?.toLocaleString()} matching orders`}</summary>
                  <div className="mt-2 space-y-1">
                    <div className="overflow-x-auto">
                      {entry.dimension ? (
                        <HistoryChart entry={entry} />
                      ) : (
                        <table className="w-full text-left">
                          <thead className="bg-tint"><tr>{columns.map((column) => <th key={column} className="whitespace-nowrap p-2">{column}</th>)}</tr></thead>
                          <tbody>{entry.items.map((item) => <tr key={item.orderId} className="border-t border-border">
                            {[item.orderId, item.customerName, item.product, item.category, item.quantity, item.amount, item.orderDate, item.status]
                              .map((value, cell) => <td key={cell} className="whitespace-nowrap p-2">{value}</td>)}
                          </tr>)}</tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </details>
              )}
            </div>
          ))}
        </section>
      )}
      {loading && (
        <div role="status" aria-busy="true" className="ai-loading rounded-xl border border-border p-5">
          <span className="sr-only">Preparing AI results</span>
          <div className="h-5 w-48 rounded bg-tint" />
          <div className="mt-5 space-y-3">{[0, 1, 2, 3, 4].map((row) => <div key={row} className="h-10 rounded bg-tint/70" />)}</div>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-error/5 p-4 text-error">{error}</p>}
      {result && !loading && (
        <>
          <div className="rounded-xl border border-border bg-surface p-4 text-sm leading-6">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">Result summary</p>
            <p>{dimension
              ? `Here is the ${metric} breakdown by ${dimension} for your matching orders.`
              : `I found ${result.orders.total.toLocaleString()} matching orders. The first ${result.orders.items.length} are shown below.`}</p>
            <button type="button" onClick={explainResults} className="mt-2 text-primary underline">Explain results</button>
            {explanation && <p role="status" className="mt-3 rounded-lg border border-border bg-tint p-3">{explanation}</p>}
          </div>
          {dimension && chart.length > 0 && (
            <section className="rounded-xl border border-border bg-surface p-5">
              <h2 className="text-xl font-semibold">Breakdown by {dimension}</h2>
              <p className="mt-1 text-sm">Top 30 groups by order count for your filters.</p>
              <div className="mt-4 h-72" role="img" aria-label={`Revenue by ${dimension}`}>
                <ResponsiveContainer width="100%" height="100%">
                  {chartStyle === "pie" ? (
                    <PieChart><Pie data={chart} dataKey={metric} nameKey="label" outerRadius={105}>
                      {chart.map((group, index) => <Cell key={group.label} fill={index % 2 ? "var(--color-accent)" : "var(--color-primary)"} />)}
                    </Pie><Tooltip /></PieChart>
                  ) : dimension === "month" || chartStyle === "line" ? (
                    <LineChart data={[...chart].sort((a, b) => a.label.localeCompare(b.label))}>
                      <CartesianGrid stroke="var(--color-border)" /><XAxis dataKey="label" /><YAxis /><Tooltip />
                      <Line dataKey={metric} stroke="var(--color-primary)" />
                    </LineChart>
                  ) : (
                    <BarChart data={chart}>
                      <CartesianGrid stroke="var(--color-border)" /><XAxis dataKey="label" /><YAxis /><Tooltip />
                      <Bar dataKey={metric} fill="var(--color-primary)" />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
              <Link href={link} className="mt-3 inline-block text-sm text-primary underline">View matching orders</Link>
            </section>
          )}
          {!dimension && (
          <section className="overflow-x-auto rounded-xl border border-border bg-surface">
            <div className="flex items-center justify-between gap-3 p-4">
              <h2 className="font-semibold">{result.orders.total.toLocaleString()} matching orders</h2>
              <Link href={link} className="rounded-lg border border-border px-3 py-2 text-primary">View all</Link>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-tint"><tr>{columns.map((column) => <th key={column} className="whitespace-nowrap p-3">{column}</th>)}</tr></thead>
              <tbody>{result.orders.items.map((row) => (
                <tr key={row.orderId} className="border-t border-border">
                  {[row.orderId, row.customerName, row.product, row.category, row.quantity, row.amount, row.orderDate, row.status]
                    .map((value, index) => <td key={index} className="whitespace-nowrap p-3">{value}</td>)}
                </tr>
              ))}</tbody>
            </table>
            {!result.orders.total && <p className="p-4">No matching orders.</p>}
          </section>
          )}
        </>
      )}
      <form onSubmit={submit} className="sticky bottom-4 mt-auto rounded-xl border border-border bg-surface p-4 shadow-sm">
        <label htmlFor="ai-question" className="sr-only">Ask about your orders</label>
        <div className="flex items-end gap-3">
          <textarea id="ai-question" value={question} onChange={(event) => setQuestion(event.target.value)}
            maxLength={1000} rows={2} placeholder="Ask about your orders"
            className="block min-w-0 flex-1 rounded-lg border border-border bg-background p-3" />
          <button disabled={loading || !question.trim()} className="rounded-lg bg-primary px-5 py-2 text-surface disabled:opacity-60">
            {loading ? "Searching" : "Send"}
          </button>
        </div>
      </form>
      <div className="-mt-3 flex flex-wrap justify-between gap-2 px-1 text-[11px] text-text/60">
          <a href="https://ai.google.dev/gemini-api/docs/embeddings" target="_blank" rel="noreferrer" className="underline">
            Powered by Gemini
          </a>
          <a href="https://linkedin.com/in/bhavesh-sharma-v01" target="_blank" rel="noreferrer" className="underline">
            Integrated by Bhavesh Sharma
          </a>
          <span>AI can make mistakes. Verify important results.</span>
      </div>
      <ScrollControls />
    </div>
  );
}
