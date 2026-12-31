import { describe, expect, it } from "vitest";
import { analyticsFiltersSchema } from "./filters";

describe("analytics filters", () => {
  it("accepts a valid date range and category", () => {
    expect(analyticsFiltersSchema.parse({ from: "2024-01-01", to: "2024-12-31", category: "Electronics" }))
      .toMatchObject({ category: "Electronics" });
  });

  it("rejects reversed dates and unknown statuses", () => {
    expect(analyticsFiltersSchema.safeParse({ from: "2025-01-01", to: "2024-01-01" }).success).toBe(false);
    expect(analyticsFiltersSchema.safeParse({ status: "unknown" }).success).toBe(false);
  });
});
