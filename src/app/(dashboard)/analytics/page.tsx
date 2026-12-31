import { AnalyticsDashboard } from "@/components/charts/analytics-dashboard";
import { PreviewCharts } from "@/components/charts/preview-charts";

export const dynamic = "force-dynamic";

function isBackendConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

export default function AnalyticsPage() {
  const configured = isBackendConfigured();
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Analytics</h1>
      <p className="mt-2">Explore revenue and order distributions.</p>
      {configured ? <AnalyticsDashboard /> : <PreviewCharts />}
    </>
  );
}
