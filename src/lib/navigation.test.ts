import { describe, expect, it } from "vitest";
import { isCurrentPage, navigation } from "./navigation";

describe("workspace navigation", () => {
  it("keeps the overview active only on the root page", () => {
    expect(isCurrentPage("/", "/")).toBe(true);
    expect(isCurrentPage("/orders", "/")).toBe(false);
  });

  it("matches nested pages without matching unrelated prefixes", () => {
    expect(isCurrentPage("/imports/123", "/imports")).toBe(true);
    expect(isCurrentPage("/imports-old", "/imports")).toBe(false);
  });

  it("uses unique destinations", () => {
    expect(new Set(navigation.map((item) => item.href)).size).toBe(navigation.length);
  });
});
