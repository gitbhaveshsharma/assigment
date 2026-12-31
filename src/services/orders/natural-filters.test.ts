import { describe, expect, it } from "vitest";
import { extractOrderFilters } from "./natural-filters";

describe("natural order filters", () => {
  it("extracts the example without searching for unrelated products", () => {
    expect(extractOrderFilters("get me product that has amount 100 and delivered"))
      .toEqual({ filters: { status: "delivered", minAmount: "100", maxAmount: "100" }, productText: "" });
  });

  it("keeps product descriptions alongside filters", () => {
    expect(extractOrderFilters("wireless headphones above 100 shipped"))
      .toEqual({ filters: { status: "shipped", minAmount: "100" }, productText: "wireless headphones" });
  });
});
