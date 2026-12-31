"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import { usePreview } from "@/components/workspace/preview-provider";
import { Tooltip } from "@/components/ui/tooltip";
import { previewAnalytics } from "@/services/analytics/preview";

const primary = "var(--color-primary)";
const border = "var(--color-border)";
const chartStyle = { background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: 8 };

export function PreviewCharts() {
  const { preview } = usePreview();
  const data = useMemo(() => previewAnalytics(preview?.orders ?? []), [preview]);
  if (!preview) return (
    <div className="mt-6 rounded-xl border border-border bg-surface p-6">
      <p>Choose a CSV in Imports to view a temporary local preview.</p>
      <Link href="/imports" className="mt-3 inline-block text-primary underline">Open imports</Link>
    </div>
  );
  if (preview.orders.length === 0) return <p className="mt-6">There are no valid orders to chart.</p>;
  return (
    <div className="mt-6">
      <p className="mb-4 text-sm text-primary">Temporary local preview</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-5 lg:col-span-2">
          <h2 className="text-xl font-semibold">Revenue over time</h2>
          <p className="mt-1 text-sm">Sum of order amounts by month. <Tooltip label="Includes all order statuses in the preview.">Metric details</Tooltip></p>
          <div className="mt-4 h-72" role="img" aria-label="Monthly revenue line chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthly} margin={{ left: 10, right: 20, top: 10, bottom: 10 }}>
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
              <BarChart data={data.categories} layout="vertical" margin={{ left: 10, right: 20 }}>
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
      <details className="mt-4 rounded-lg border border-border bg-surface p-4">
        <summary className="cursor-pointer font-medium text-primary">Chart data</summary>
        <ul className="mt-3 space-y-1 text-sm">
          {data.monthly.map((item) => <li key={item.month}>{item.month} revenue {item.revenue.toFixed(2)}</li>)}
          {data.categories.map((item) => <li key={item.category}>{item.category} revenue {item.revenue.toFixed(2)}</li>)}
          {data.statuses.map((item) => <li key={item.status}>{item.status} orders {item.count}</li>)}
        </ul>
      </details>
    </div>
  );
}
