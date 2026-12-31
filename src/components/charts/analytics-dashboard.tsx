"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Tooltip } from "@/components/ui/tooltip";
import { AnalyticsSkeleton } from "./analytics-skeleton";
import { executeGraphQL } from "@/lib/graphql/client";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/services/analytics/filters";
import { orderStatuses } from "@/services/imports/validation";

type AnalyticsPayload = {
  analytics: {
    monthly: { month: string; revenue: string }[];
    categories: { category: string; revenue: string }[];
    statuses: { status: string; count: number }[];
  };
};

const ANALYTICS_QUERY = `
  query OrderAnalyticsView($filters: AnalyticsFilters) {
    analytics(filters: $filters) {
      monthly { month revenue }
      categories { category revenue }
      statuses { status count }
    }
  }
`;

const primary = "var(--color-primary)";
const border = "var(--color-border)";
const chartStyle = { background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: 8 };

export function AnalyticsDashboard() {
  const [data, setData] = useState<AnalyticsPayload["analytics"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [filterError, setFilterError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    executeGraphQL<AnalyticsPayload>(ANALYTICS_QUERY, { filters }, controller.signal)
      .then((result) => {
        if (active) {
          setData(result.analytics);
          if (Object.keys(filters).length === 0) {
            setCategoryOptions(result.analytics.categories.map((item) => item.category));
          }
        }
      })
      .catch(() => {
        if (active) setError(controller.signal.aborted
          ? "Analytics took too long to load. Please try again."
          : "Could not load analytics. Please try again.");
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt, filters]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const input = Object.fromEntries([...values.entries()].filter(([, value]) => typeof value === "string" && value !== ""));
    const parsed = analyticsFiltersSchema.safeParse(input);
    if (!parsed.success) {
      setFilterError(parsed.error.issues[0]?.message ?? "Invalid filters.");
      return;
    }
    setFilterError("");
    setError("");
    setLoading(true);
    setFilters(parsed.data);
  }

  function resetFilters() {
    formRef.current?.reset();
    setFilterError("");
    setError("");
    setLoading(true);
    setFilters({});
  }

  const filterBar = (
    <form ref={formRef} key={JSON.stringify(filters)} onSubmit={applyFilters}
      className="mt-6 grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-sm font-medium">From date
        <input type="date" name="from" defaultValue={filters.from ?? ""} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" />
      </label>
      <label className="text-sm font-medium">To date
        <input type="date" name="to" defaultValue={filters.to ?? ""} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" />
      </label>
      <label className="text-sm font-medium">Category
        <select name="category" defaultValue={filters.category ?? ""} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2">
          <option value="">All categories</option>
          {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">Status
        <select name="status" defaultValue={filters.status ?? ""} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2">
          <option value="">All statuses</option>
          {orderStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-surface">Apply</button>
        <button type="button" onClick={resetFilters} className="rounded-lg border border-border px-3 py-2 text-sm">Reset</button>
      </div>
      {filterError && <p role="alert" className="text-sm text-error sm:col-span-2 lg:col-span-5">{filterError}</p>}
    </form>
  );

  if (loading) {
    return <>{filterBar}<AnalyticsSkeleton /></>;
  }
  if (error) {
    return (
      <>{filterBar}<div role="alert" className="mt-6 rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">
        <p>{error}</p>
        <button type="button" className="mt-2 font-medium underline" onClick={() => {
          setError("");
          setLoading(true);
          setAttempt((previous) => previous + 1);
        }}>Try again</button>
      </div></>
    );
  }
  if (!data || data.statuses.length === 0) {
    return (
      <>{filterBar}<div className="mt-6 rounded-xl border border-border bg-surface p-6 text-sm">
        {Object.keys(filters).length ? "No orders match these filters." : "No imported orders yet."}
      </div></>
    );
  }

  const monthly = data.monthly.map((item) => ({ month: item.month, revenue: Number(item.revenue) }));
  const categories = data.categories.map((item) => ({ category: item.category, revenue: Number(item.revenue) }));

  return (
    <>
    {filterBar}
    <div className="mt-6 space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-5 lg:col-span-2">
          <h2 className="text-xl font-semibold">Revenue over time</h2>
          <p className="mt-1 text-sm">
            Sum of order amounts by month.{" "}
            <Tooltip label="Uses order amounts for the current filters.">Metric details</Tooltip>
          </p>
          <div className="mt-4 h-72" role="img" aria-label="Monthly revenue line chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthly} margin={{ left: 10, right: 20, top: 10, bottom: 10 }}>
                <CartesianGrid stroke={border} strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis width={75} tick={{ fontSize: 11 }} />
                <ChartTooltip contentStyle={chartStyle} />
                <Line type="monotone" dataKey="revenue" stroke={primary} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-xl font-semibold">Revenue by category</h2>
          <p className="mt-1 text-sm">Sum of order amounts in each category.</p>
          <div className="mt-4 h-72" role="img" aria-label="Revenue by category bar chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categories} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid stroke={border} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="category" width={115} tick={{ fontSize: 11 }} />
                <ChartTooltip contentStyle={chartStyle} />
                <Bar dataKey="revenue" fill={primary} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-xl font-semibold">Orders by status</h2>
          <p className="mt-1 text-sm">Number of orders in each status.</p>
          <div className="mt-4 h-72" role="img" aria-label="Order status bar chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.statuses}>
                <CartesianGrid stroke={border} strokeDasharray="3 3" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <ChartTooltip contentStyle={chartStyle} />
                <Bar dataKey="count" fill="var(--color-accent)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
    </>
  );
}
