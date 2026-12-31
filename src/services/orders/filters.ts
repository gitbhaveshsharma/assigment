import { z } from "zod";
import { orderStatuses } from "@/services/imports/validation";

const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);

export const orderFiltersSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(["orderId", "customerName", "product", "category", "quantity", "amount", "orderDate", "status"]).default("orderDate"),
  direction: z.enum(["asc", "desc"]).default("desc"),
  search: z.string().trim().max(200).optional(),
  orderId: z.string().trim().min(1).max(200).optional(),
  customerName: z.string().trim().min(1).max(500).optional(),
  product: z.string().trim().min(1).max(500).optional(),
  quantity: z.coerce.number().int().positive().optional(),
  products: z.array(z.string().trim().min(1).max(500)).max(25).optional(),
  category: z.string().trim().min(1).max(200).optional(),
  status: z.enum(orderStatuses).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  minAmount: money.optional(),
  maxAmount: money.optional(),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: "Start date must precede end date",
}).refine((value) => !value.minAmount || !value.maxAmount || cents(value.minAmount) <= cents(value.maxAmount), {
  message: "Minimum amount must not exceed maximum amount",
});

export function cents(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}

export type OrderFilters = z.output<typeof orderFiltersSchema>;
