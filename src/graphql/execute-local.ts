import { graphql } from "graphql";
import { z } from "zod";
import { businessSchema, type BusinessContext } from "./business-schema";

export async function executeLocal<T>(
  source: string,
  variables: Record<string, unknown>,
  context: BusinessContext,
  resultSchema: z.ZodType<T>,
): Promise<T> {
  const result = await graphql({ schema: businessSchema, source, variableValues: variables, contextValue: context });
  if (result.errors?.length) throw new Error("GraphQL operation failed");
  return resultSchema.parse(result.data);
}
