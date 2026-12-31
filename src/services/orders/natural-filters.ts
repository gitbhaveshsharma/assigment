import { orderStatuses } from "@/services/imports/validation";

export function extractOrderFilters(question: string) {
  let remaining = question.trim();
  const filters: { status?: typeof orderStatuses[number]; minAmount?: string; maxAmount?: string } = {};
  for (const status of orderStatuses) {
    const pattern = new RegExp(`\\b${status}\\b`, "i");
    if (pattern.test(remaining)) {
      filters.status = status;
      remaining = remaining.replace(pattern, " ");
      break;
    }
  }
  const amount = remaining.match(/\b(?:(at least|over|above|under|below|at most|exactly|equal to)\s+|(?:amount|price)(?:\s+(?:of|is))?\s*[:=]?\s*)(\d{1,12}(?:\.\d{1,2})?)\b/i);
  if (amount) {
    const value = amount[2];
    const comparison = amount[1]?.toLowerCase();
    if (comparison === "under" || comparison === "below" || comparison === "at most") filters.maxAmount = value;
    else if (comparison === "over" || comparison === "above" || comparison === "at least") filters.minAmount = value;
    else {
      filters.minAmount = value;
      filters.maxAmount = value;
    }
    remaining = remaining.replace(amount[0], " ");
  }
  const productText = remaining
    .replace(/\b(get|me|show|find|list|all|the|a|an|products?|orders?|that|have|has|with|and|is|where|whose|are|for)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ").trim();
  return { filters, productText };
}
