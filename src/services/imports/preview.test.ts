import { describe, expect, it } from "vitest";
import { createPreview } from "./preview";
import { queryPreview } from "@/services/orders/preview-query";
import { orderFiltersSchema } from "@/services/orders/filters";
import { previewAnalytics } from "@/services/analytics/preview";

const first = ["A", "Ada", "Desk", "Furniture", "2", "12.50", "2024-02-29", "delivered"];
const second = ["B", "Sam", "Book", "Books", "1", "0.10", "2024-03-01", "pending"];

describe("local preview", () => {
  it("keeps the first valid occurrence and records rejected row numbers", () => {
    const preview = createPreview("orders.csv", [first, first, ["broken"], second]);
    expect(preview.orders).toHaveLength(2);
    expect(preview.rejected.map((row) => row.rowNumber)).toEqual([3, 4]);
  });

  it("filters, sorts and paginates without rounding money", () => {
    const preview = createPreview("orders.csv", [first, second]);
    const filters = orderFiltersSchema.parse({ sort: "amount", direction: "asc", pageSize: 1 });
    expect(queryPreview(preview.orders, filters).items[0]?.orderId).toBe("B");
    expect(queryPreview(preview.orders, { ...filters, status: "delivered" }).total).toBe(1);
  });

  it("groups revenue and counts for charts", () => {
    const preview = createPreview("orders.csv", [first, second]);
    expect(previewAnalytics(preview.orders)).toMatchObject({
      monthly: [{ month: "2024-02", revenue: 12.5 }, { month: "2024-03", revenue: 0.1 }],
      statuses: [{ status: "delivered", count: 1 }, { status: "pending", count: 1 }],
    });
  });
});
