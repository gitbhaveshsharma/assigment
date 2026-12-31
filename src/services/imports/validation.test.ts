import { describe, expect, it } from "vitest";
import { validateOrderRow } from "./validation";
import { batchRows } from "./batches";

const valid = ["ORD-1", "Ada", "Desk", "Furniture", "2", "12.50", "2024-02-29", "delivered"];

describe("CSV validation", () => {
  it("preserves decimal money and trims fields", () => {
    const result = validateOrderRow([" ORD-1 ", ...valid.slice(1)]);
    expect(result).toMatchObject({ success: true, order: { orderId: "ORD-1", quantity: 2, amount: "12.50" } });
  });

  it.each([
    [0, ""], [1, ""], [2, ""], [3, ""], [4, "two"], [4, "2.5"], [4, "0"], [4, "-3"],
    [5, "TBD"], [5, "-12.00"], [5, "$12.00"], [5, "12,50"], [5, "1.234"],
    [6, "04/08/2024"], [6, "2024-02-30"], [6, "2024-13-22"], [6, "yesterday"], [7, "DELIVERD"],
  ])("rejects column %i with value %s", (column, value) => {
    const row = [...valid];
    row[column] = value;
    expect(validateOrderRow(row).success).toBe(false);
  });

  it("rejects malformed column counts", () => {
    expect(validateOrderRow(valid.slice(1)).success).toBe(false);
  });
});

describe("batchRows", () => {
  it("preserves CSV row numbers across batch boundaries", async () => {
    async function* rows() {
      yield valid;
      yield valid;
      yield valid;
    }
    const batches = [];
    for await (const batch of batchRows(rows(), 2)) batches.push(batch.map((row) => row.rowNumber));
    expect(batches).toEqual([[2, 3], [4]]);
  });
});
