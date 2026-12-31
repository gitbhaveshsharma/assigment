import { Suspense } from "react";
import { PreviewOrders } from "@/components/orders/preview-orders";
import { Skeleton } from "@/components/ui/skeleton";

export default function OrdersPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Orders</h1>
      <p className="mt-2">Browse orders and refine your view.</p>
      <Suspense fallback={<Skeleton className="mt-6 h-48" />}><PreviewOrders /></Suspense>
    </>
  );
}
