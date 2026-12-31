import { z } from "zod";
import { orderStatuses } from "@/services/imports/validation";
import { orderFiltersSchema } from "@/services/orders/filters";

const modelFilters = z.object({
  category: z.string().nullable(),
  status: z.enum(orderStatuses).nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  minAmount: z.string().nullable(),
  maxAmount: z.string().nullable(),
}).strict();

const responseSchema = z.object({
  status: z.string(),
  output: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

const outputFormat = {
  type: "object",
  additionalProperties: false,
  properties: {
    category: { type: ["string", "null"] },
    status: { type: ["string", "null"], enum: [...orderStatuses, null] },
    from: { type: ["string", "null"] },
    to: { type: ["string", "null"] },
    minAmount: { type: ["string", "null"] },
    maxAmount: { type: ["string", "null"] },
  },
  required: ["category", "status", "from", "to", "minAmount", "maxAmount"],
};

export function parseModelFilters(text: string) {
  const parsed = modelFilters.parse(JSON.parse(text));
  return orderFiltersSchema.parse(Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => value !== null),
  ));
}

export async function interpretSearch(question: string, apiKey: string, model: string) {
  const input = z.string().trim().min(1).max(1000).parse(question);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      instructions: "Convert the user's request to order filters. Use null for unspecified fields. Dates must be YYYY-MM-DD and amounts decimal strings. Use only the provided status values.",
      input,
      text: { format: { type: "json_schema", name: "order_filters", strict: true, schema: outputFormat } },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("Search service unavailable");
  const payload = responseSchema.parse(await response.json());
  if (payload.status !== "completed") throw new Error("Search response incomplete");
  const text = payload.output.flatMap((item) => item.content ?? [])
    .find((item) => item.type === "output_text")?.text;
  if (!text) throw new Error("Search response unavailable");
  return parseModelFilters(text);
}
