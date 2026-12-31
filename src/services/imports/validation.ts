import { z } from "zod";

export const orderStatuses = ["delivered", "cancelled", "returned", "shipped", "processing", "pending"] as const;

export const csvColumns = ["order_id", "customer_name", "product", "category", "quantity", "amount", "order_date", "status"] as const;

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= "0001-01-01";
}

const orderRowSchema = z.object({
  orderId: z.string().min(1, "Order ID is required").max(200),
  customerName: z.string().min(1, "Customer name is required").max(500),
  product: z.string().min(1, "Product is required").max(500),
  category: z.string().min(1, "Category is required").max(200),
  quantity: z.string().regex(/^[1-9]\d*$/, "Quantity must be a positive integer")
    .transform(Number).pipe(z.number().int().max(2147483647)),
  amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Amount must be a nonnegative decimal with at most two decimal places"),
  orderDate: z.string().refine(isCalendarDate, "Date must be a valid YYYY-MM-DD calendar date"),
  status: z.enum(orderStatuses, { error: "Unrecognized order status" }),
});

export function validateOrderRow(raw: string[]) {
  if (raw.length !== csvColumns.length) {
    return { success: false as const, reasons: ["Expected eight columns"] };
  }
  const [orderId, customerName, product, category, quantity, amount, orderDate, status] = raw.map((value) => value.trim());
  const result = orderRowSchema.safeParse({ orderId, customerName, product, category, quantity, amount, orderDate, status });
  if (!result.success) {
    return { success: false as const, reasons: result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) };
  }
  return { success: true as const, order: result.data };
}

export type ValidOrder = z.output<typeof orderRowSchema>;
