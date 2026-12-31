import { z } from "zod";
import { orderStatuses } from "@/services/imports/validation";

export const analyticsFiltersSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  category: z.string().trim().min(1).max(200).optional(),
  status: z.enum(orderStatuses).optional(),
}).refine((filters) => !filters.from || !filters.to || filters.from <= filters.to, {
  message: "Start date must be on or before end date.",
});

export type AnalyticsFilters = z.output<typeof analyticsFiltersSchema>;
