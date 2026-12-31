import { describe, expect, it } from "vitest";
import { orderFiltersSchema } from "./filters";

describe("order filters", () => {
  it("applies pagination and sort defaults", () => {
    expect(orderFiltersSchema.parse({})).toMatchObject({ page: 1, pageSize: 25, sort: "orderDate", direction: "desc" });
  });

  it("accepts URL parameters and exact decimal ranges", () => {
    expect(orderFiltersSchema.safeParse({ page: "2", minAmount: "0.01", maxAmount: "100.00", from: "2024-02-29" }).success).toBe(true);
  });

  it.each([
    { page: "0" }, { pageSize: "101" }, { sort: "arbitrary" }, { status: "unknown" },
    { from: "2024-02-30" }, { from: "2025-01-01", to: "2024-01-01" },
    { minAmount: "10.01", maxAmount: "10.00" }, { minAmount: "1.234" },
  ])("rejects invalid input %j", (input) => {
    expect(orderFiltersSchema.safeParse(input).success).toBe(false);
  });
});
