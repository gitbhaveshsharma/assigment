import { describe, expect, it } from "vitest";
import { planWorkspaceQuestion } from "./plan";

describe("AI workspace planning", () => {
  it.each([
    "Show me orders of this customer Ethan Petrov",
    "Fatima Costa this is the customer name show me orders",
    "Show orders for customer name Fatima Costa",
  ])("recognizes unquoted customer names in %s", (question) => {
    expect(planWorkspaceQuestion(question).filters.customerName)
      .toBe(question.includes("Ethan") ? "Ethan Petrov" : "Fatima Costa");
  });
  it("groups category and delivery status even when chart is typed as chat", () => {
    expect(planWorkspaceQuestion("also i want chat against category and delivery"))
      .toMatchObject({ chart: "categoryStatus", filters: {} });
  });
  it("plans a filtered category chart", () => {
    expect(planWorkspaceQuestion("Graph revenue by category for delivered orders"))
      .toMatchObject({ chart: "category", filters: { status: "delivered" } });
  });

  it("recognizes order IDs and quoted customer names", () => {
    expect(planWorkspaceQuestion('Show order ORD-049797 customer "Fatima Costa"'))
      .toMatchObject({ filters: { orderId: "ORD-049797", customerName: "Fatima Costa" } });
  });

  it("recognizes quantity and chart style", () => {
    expect(planWorkspaceQuestion("Pie chart by status for quantity 3"))
      .toMatchObject({ chart: "status", chartStyle: "pie", filters: { quantity: 3 } });
  });
});
