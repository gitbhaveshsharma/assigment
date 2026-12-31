import { orderStatuses } from "@/services/imports/validation";
import { extractOrderFilters } from "@/services/orders/natural-filters";

function extractCustomerName(question: string): string | undefined {
  const leading = question.match(/^\s*([\p{L}][\p{L}\s.'-]+?)\s+(?:is\s+(?:the|a|this)\s+customer|this\s+is\s+(?:the\s+)?customer)/iu)?.[1]?.trim();
  if (leading) return leading;
  const quoted = question.match(/(?:customer(?: name)?|customerName)\s*(?:is|=|:|named)?\s*["']([^"']+)["']/i)?.[1];
  if (quoted) return quoted.trim();
  const afterCustomer = question.match(/(?:customer(?: name)?|customerName)\s*(?:is\s+|named\s+|[:=]\s*|\s+)([\p{L}][\p{L}\s.'-]*?)(?=\s+(?:with|and|where|for|show|please)\b|[!?;,]|$)/iu)?.[1]?.trim();
  if (afterCustomer && !/^(this|orders?|name)$/i.test(afterCustomer)) return afterCustomer;
  return undefined;
}

export function planWorkspaceQuestion(question: string) {
  const { filters, productText } = extractOrderFilters(question);
  const orderId = question.match(/\bORD-\d+\b/i)?.[0]?.toUpperCase();
  const customerName = extractCustomerName(question);
  const product = question.match(/product\s*(?:is|=|:|named)?\s*["']([^"']+)["']/i)?.[1];
  const quantity = question.match(/quantity\s*(?:is|=|:|of)?\s*(\d+)/i)?.[1];
  const dates = [...question.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map((match) => match[0]);
  const category = ["Electronics", "Office Supplies", "Home & Kitchen", "Sports & Outdoors", "Furniture", "Books & Media"]
    .find((value) => question.toLowerCase().includes(value.toLowerCase()));
  const chart = /\b(chart|chat|graph|plot|visuali[sz]e|breakdown|distribution|trend|pie|donut|doughnut)\b/i.test(question);
  const deliveryGrouping = chart && /\bcategory\b/i.test(question) && /\b(delivery|deliveries|status)\b/i.test(question);
  const status = orderStatuses.find((value) => question.toLowerCase().includes(value))
    ?? (!deliveryGrouping && /\b(delivery|deliveries)\b/i.test(question) ? "delivered" : undefined);
  const grouping = question.match(/\bby\s+(customer(?: name)?|order ids?|quantit(?:y|ies)|amounts?|statuses|status|products?|months?|dates?|time|category)\b/i)?.[1] ?? question;
  const groupBy = /\b(customer|customers)\b/i.test(grouping) ? "customerName"
    : /\b(order id|order ids)\b/i.test(grouping) ? "orderId"
    : /\b(quantity|quantities)\b/i.test(grouping) ? "quantity"
    : /\b(amount|amounts)\b/i.test(grouping) ? "amount"
    : /\b(status|statuses)\b/i.test(grouping) ? "status"
    : /\b(product|products)\b/i.test(grouping) ? "product"
    : /\b(month|months|monthly|date|dates|time|trend)\b/i.test(grouping) ? "month" : "category";
  const chartStyle: "pie" | "line" | "bar" = /\b(pie|donut|doughnut)\b/i.test(question) ? "pie" : /\b(line|trend)\b/i.test(question) ? "line" : "bar";
  const metric: "count" | "revenue" = /\b(count|number of|how many)\b/i.test(question) ? "count" : "revenue";
  return {
    filters: {
      ...filters, ...(orderId ? { orderId } : {}), ...(customerName ? { customerName } : {}),
      ...(product ? { product } : {}), ...(quantity ? { quantity: Number(quantity) } : {}),
      ...(category ? { category } : {}), ...(status ? { status } : {}),
      ...(dates[0] ? { from: dates[0] } : {}), ...(dates[1] ? { to: dates[1] } : {}),
    },
    chart: chart ? deliveryGrouping ? "categoryStatus" : groupBy : undefined,
    chartStyle,
    metric,
    semanticText: !chart && !orderId && !customerName && !product && !quantity && !category ? productText : "",
  };
}
