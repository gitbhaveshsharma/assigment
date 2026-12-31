import { z } from "zod";
import { orderStatuses } from "@/services/imports/validation";

export const analyticsFiltersSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  category: z.string().trim().min(1).max(200).optional(),
  status: z.enum(orderStatuses).optional(),
  orderId: z.string().min(1).max(200).optional(),
  customerName: z.string().min(1).max(500).optional(),
  product: z.string().min(1).max(500).optional(),
  products: z.array(z.string().min(1).max(500)).max(25).optional(),
  quantity: z.number().int().positive().optional(),
  minAmount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).optional(),
  maxAmount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).optional(),
  groupBy: z.enum(["month", "category", "status", "categoryStatus", "product", "customerName", "orderId", "quantity", "amount"]).optional(),
}).refine((filters) => !filters.from || !filters.to || filters.from <= filters.to, {
  message: "Start date must be on or before end date.",
});

export type AnalyticsFilters = z.output<typeof analyticsFiltersSchema>;
