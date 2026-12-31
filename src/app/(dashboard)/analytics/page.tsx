import { PreviewCharts } from "@/components/charts/preview-charts";

export default function AnalyticsPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Analytics</h1>
      <p className="mt-2">Explore revenue and order distributions.</p>
      <PreviewCharts />
    </>
  );
}
