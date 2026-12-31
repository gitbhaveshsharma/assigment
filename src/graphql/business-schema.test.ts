import { validateSchema } from "graphql";
import { describe, expect, it } from "vitest";
import { businessSchema } from "./business-schema";

describe("business GraphQL schema", () => {
  it("has a valid schema with order and import operations", () => {
    expect(validateSchema(businessSchema)).toEqual([]);
    expect(Object.keys(businessSchema.getQueryType()?.getFields() ?? {})).toContain("orders");
    expect(Object.keys(businessSchema.getMutationType()?.getFields() ?? {})).toContain("processBatch");
  });
});
