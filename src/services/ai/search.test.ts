import { describe, expect, it } from "vitest";
import { parseModelFilters } from "./search";

const empty = { category: null, status: null, from: null, to: null, minAmount: null, maxAmount: null };

describe("AI filter parsing", () => {
  it("validates and normalizes model output", () => {
    expect(parseModelFilters(JSON.stringify({ ...empty, status: "delivered" }))).toMatchObject({ status: "delivered", page: 1 });
  });

  it("rejects invalid dates, statuses and extra fields", () => {
    for (const value of [
      { ...empty, from: "04/08/2024" },
      { ...empty, status: "done" },
      { ...empty, sql: "unexpected" },
    ]) {
      expect(() => parseModelFilters(JSON.stringify(value))).toThrow();
    }
  });
});
