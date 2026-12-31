import SchemaBuilder from "@pothos/core";
import type { Database } from "@/db/client";
import { orderAnalytics } from "@/services/analytics/aggregate";
import { interpretSearch } from "@/services/ai/search";
import { processBatch } from "@/services/imports/process-batch";
import { orderFiltersSchema } from "@/services/orders/filters";
import { queryOrders } from "@/services/orders/query";

type BusinessContext = {
  db: Database;
  ai?: { apiKey: string; model: string };
};

type OrderResult = Awaited<ReturnType<typeof queryOrders>>["items"][number];
type Analytics = Awaited<ReturnType<typeof orderAnalytics>>;
type BatchResult = Awaited<ReturnType<typeof processBatch>>;

const builder = new SchemaBuilder<{ Context: BusinessContext }>({});

const order = builder.objectRef<OrderResult>("Order").implement({
  fields: (field) => ({
    orderId: field.exposeString("orderId"),
    customerName: field.exposeString("customerName"),
    product: field.exposeString("product"),
    category: field.exposeString("category"),
    quantity: field.exposeInt("quantity"),
    amount: field.exposeString("amount"),
    orderDate: field.exposeString("orderDate"),
    status: field.exposeString("status"),
  }),
});

const orderPage = builder.objectRef<Awaited<ReturnType<typeof queryOrders>>>("OrderPage").implement({
  fields: (field) => ({
    items: field.expose("items", { type: [order] }),
    total: field.exposeInt("total"),
  }),
});

const filterInput = builder.inputType("OrderFilters", {
  fields: (field) => ({
    page: field.int(), pageSize: field.int(), sort: field.string(), direction: field.string(),
    search: field.string(), category: field.string(), status: field.string(),
    from: field.string(), to: field.string(), minAmount: field.string(), maxAmount: field.string(),
  }),
});

const month = builder.objectRef<Analytics["monthly"][number]>("MonthlyRevenue").implement({
  fields: (field) => ({ month: field.exposeString("month"), revenue: field.exposeString("revenue") }),
});
const category = builder.objectRef<Analytics["categories"][number]>("CategoryRevenue").implement({
  fields: (field) => ({ category: field.exposeString("category"), revenue: field.exposeString("revenue") }),
});
const status = builder.objectRef<Analytics["statuses"][number]>("StatusCount").implement({
  fields: (field) => ({ status: field.exposeString("status"), count: field.exposeInt("count") }),
});
const analytics = builder.objectRef<Analytics>("OrderAnalytics").implement({
  fields: (field) => ({
    monthly: field.expose("monthly", { type: [month] }),
    categories: field.expose("categories", { type: [category] }),
    statuses: field.expose("statuses", { type: [status] }),
  }),
});

const csvRow = builder.inputType("CsvRow", {
  fields: (field) => ({
    rowNumber: field.int({ required: true }),
    values: field.stringList({ required: true }),
  }),
});
const batch = builder.objectRef<BatchResult>("BatchResult").implement({
  fields: (field) => ({
    skipped: field.exposeBoolean("skipped"),
    imported: field.exposeInt("imported"),
    rejected: field.exposeInt("rejected"),
  }),
});

builder.queryType({
  fields: (field) => ({
    orders: field.field({
      type: orderPage,
      args: { filters: field.arg({ type: filterInput }) },
      resolve: (_root, args, context) => queryOrders(context.db, orderFiltersSchema.parse(args.filters ?? {})),
    }),
    analytics: field.field({ type: analytics, resolve: (_root, _args, context) => orderAnalytics(context.db) }),
  }),
});

builder.mutationType({
  fields: (field) => ({
    processBatch: field.field({
      type: batch,
      args: {
        importId: field.arg.string({ required: true }),
        batchNumber: field.arg.int({ required: true }),
        rows: field.arg({ type: [csvRow], required: true }),
      },
      resolve: (_root, args, context) => processBatch(context.db, args.importId, args.batchNumber, args.rows),
    }),
    interpretSearch: field.field({
      type: "String",
      args: { question: field.arg.string({ required: true }) },
      resolve: async (_root, args, context) => {
        if (!context.ai) throw new Error("Search is unavailable");
        return JSON.stringify(await interpretSearch(args.question, context.ai.apiKey, context.ai.model));
      },
    }),
  }),
});

export const businessSchema = builder.toSchema();
export type { BusinessContext };
