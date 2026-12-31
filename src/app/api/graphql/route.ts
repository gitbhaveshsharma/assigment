import { createYoga } from "graphql-yoga";
import { schema } from "@/graphql/schema";

const yoga = createYoga({
  schema,
  graphqlEndpoint: "/api/graphql",
  fetchAPI: { Response },
});

export function GET(request: Request) {
  return yoga.fetch(request);
}

export function POST(request: Request) {
  return yoga.fetch(request);
}
