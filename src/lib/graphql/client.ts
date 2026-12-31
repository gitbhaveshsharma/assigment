import { cacheExchange, Client, fetchExchange } from "urql";

export function createGraphQLClient() {
  return new Client({
    url: "/api/graphql",
    exchanges: [cacheExchange, fetchExchange],
    requestPolicy: "network-only",
    fetchOptions: {
      credentials: "same-origin",
    },
  });
}

export type GraphQLResponse<T> = {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
};

export async function executeGraphQL<T>(
  query: string,
  variables?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/graphql", {
    method: "POST",
    credentials: "same-origin",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });

  const payload = (await response.json()) as GraphQLResponse<T>;
  if (!response.ok || payload.errors?.length) {
    const first = payload.errors?.[0];
    const error = new Error(first?.message ?? "Request failed");
    if (first?.extensions?.code) {
      (error as Error & { code?: string }).code = first.extensions.code;
    }
    throw error;
  }
  if (!payload.data) {
    throw new Error("Empty response from server");
  }
  return payload.data;
}
