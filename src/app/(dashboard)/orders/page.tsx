import { Suspense } from "react";
import { OrdersExplorer } from "@/components/orders/orders-explorer";
import { PreviewOrders } from "@/components/orders/preview-orders";
import { Skeleton } from "@/components/ui/skeleton";

export const dynamic = "force-dynamic";

function isBackendConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

export default function OrdersPage() {
  const configured = isBackendConfigured();
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Orders</h1>
      <p className="mt-2">Browse, sort, filter, and share imported sales orders.</p>
      <Suspense fallback={<Skeleton className="mt-6 h-48" />}>
        {configured ? <OrdersExplorer /> : <PreviewOrders />}
      </Suspense>
    </>
  );
}
