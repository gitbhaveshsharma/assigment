import SchemaBuilder from "@pothos/core";
import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { imports } from "@/db/schema";
import {
  AppError,
  assertCanManageImport,
  requireActiveUser,
  requireAdmin,
  requireImporter,
  type Actor,
} from "@/lib/auth/roles";
import { orderAnalytics } from "@/services/analytics/aggregate";
import { analyticsFiltersSchema } from "@/services/analytics/filters";
import {
  getEmbeddingStats,
  indexCatalogEmbeddings,
  semanticProductSearch,
  type EmbeddingConfig,
  type SemanticProductMatch,
} from "@/services/ai/search";
import { processBatch } from "@/services/imports/process-batch";
import {
  createImportUploadRecord,
  getImportById,
  listImportRejections,
  listImports,
  processImportChunk,
  type ImportRejectionItem,
  type ImportSummary,
  type StorageAdapter,
} from "@/services/imports/storage-import";
import { orderFiltersSchema } from "@/services/orders/filters";
import { listOrderCategories, queryOrders } from "@/services/orders/query";
import {
  listUsers,
  setUserActiveStatus,
  updateUserRole,
  type AuthAdminAdapter,
  type ManagedUser,
} from "@/services/users/admin";

type BusinessContext = {
  db: Database;
  actor: Actor | null;
  storage?: StorageAdapter;
  authAdmin?: AuthAdminAdapter;
  embeddings?: EmbeddingConfig;
};

type OrderResult = Awaited<ReturnType<typeof queryOrders>>["items"][number];
type Analytics = Awaited<ReturnType<typeof orderAnalytics>>;
type BatchResult = Awaited<ReturnType<typeof processBatch>>;
type UploadTarget = Awaited<ReturnType<typeof createImportUploadRecord>>;
type ChunkResult = Awaited<ReturnType<typeof processImportChunk>>;

const builder = new SchemaBuilder<{ Context: BusinessContext }>({});

const actorType = builder.objectRef<Actor>("CurrentUser").implement({
  fields: (field) => ({
    id: field.exposeString("id"),
    email: field.exposeString("email"),
    fullName: field.exposeString("fullName", { nullable: true }),
    role: field.exposeString("role"),
    isActive: field.exposeBoolean("isActive"),
  }),
});

const managedUserType = builder.objectRef<ManagedUser>("UserProfile").implement({
  fields: (field) => ({
    id: field.exposeString("id"),
    email: field.exposeString("email"),
    fullName: field.exposeString("fullName", { nullable: true }),
    role: field.exposeString("role"),
    isActive: field.exposeBoolean("isActive"),
    deactivatedAt: field.exposeString("deactivatedAt", { nullable: true }),
    createdAt: field.exposeString("createdAt"),
    updatedAt: field.exposeString("updatedAt"),
  }),
});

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
    orderId: field.string(), customerName: field.string(), product: field.string(), quantity: field.int(),
    search: field.string(), products: field.stringList(), category: field.string(), status: field.string(),
    from: field.string(), to: field.string(), minAmount: field.string(), maxAmount: field.string(),
  }),
});

const semanticMatchType = builder.objectRef<SemanticProductMatch>("SemanticProductMatch").implement({
  fields: (field) => ({
    product: field.exposeString("product"),
    category: field.exposeString("category"),
    similarity: field.exposeFloat("similarity"),
  }),
});

const embeddingStatsType = builder.objectRef<{
  catalogCount: number;
  indexedCount: number;
  configured: boolean;
}>("EmbeddingStats").implement({
  fields: (field) => ({
    catalogCount: field.exposeInt("catalogCount"),
    indexedCount: field.exposeInt("indexedCount"),
    configured: field.exposeBoolean("configured"),
  }),
});

const indexResultType = builder.objectRef<{ indexed: number; total: number }>("IndexEmbeddingsResult").implement({
  fields: (field) => ({
    indexed: field.exposeInt("indexed"),
    total: field.exposeInt("total"),
  }),
});

const analyticsFilterInput = builder.inputType("AnalyticsFilters", {
  fields: (field) => ({
    from: field.string(), to: field.string(), category: field.string(), status: field.string(),
    orderId: field.string(), customerName: field.string(), product: field.string(), quantity: field.int(),
    minAmount: field.string(), maxAmount: field.string(), groupBy: field.string(),
    products: field.stringList(),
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
    breakdown: field.expose("breakdown", { type: [builder.objectRef<Analytics["breakdown"][number]>("AnalyticsGroup").implement({
      fields: (groupField) => ({
        label: groupField.exposeString("label"),
        count: groupField.exposeInt("count"),
        revenue: groupField.exposeString("revenue"),
      }),
    })] }),
    monthly: field.expose("monthly", { type: [month] }),
    categories: field.expose("categories", { type: [category] }),
    statuses: field.expose("statuses", { type: [status] }),
  }),
});

const importRecord = builder.objectRef<ImportSummary>("ImportRecord").implement({
  fields: (field) => ({
    id: field.exposeString("id"),
    uploadedBy: field.exposeString("uploadedBy"),
    uploadedByEmail: field.exposeString("uploadedByEmail"),
    fileName: field.exposeString("fileName"),
    fileSize: field.exposeInt("fileSize"),
    storagePath: field.exposeString("storagePath"),
    status: field.exposeString("status"),
    totalRows: field.exposeInt("totalRows"),
    processedRows: field.exposeInt("processedRows"),
    importedCount: field.exposeInt("importedCount"),
    rejectedCount: field.exposeInt("rejectedCount"),
    errorMessage: field.exposeString("errorMessage", { nullable: true }),
    createdAt: field.exposeString("createdAt"),
    completedAt: field.exposeString("completedAt", { nullable: true }),
  }),
});

const importRejection = builder.objectRef<ImportRejectionItem>("ImportRejection").implement({
  fields: (field) => ({
    id: field.exposeString("id"),
    rowNumber: field.exposeInt("rowNumber"),
    rawRow: field.exposeStringList("rawRow"),
    reasons: field.exposeStringList("reasons"),
  }),
});

const importRejectionPage = builder.objectRef<{ items: ImportRejectionItem[]; total: number }>(
  "ImportRejectionPage",
).implement({
  fields: (field) => ({
    items: field.expose("items", { type: [importRejection] }),
    total: field.exposeInt("total"),
  }),
});

const importUploadTarget = builder.objectRef<UploadTarget>("ImportUploadTarget").implement({
  fields: (field) => ({
    importId: field.exposeString("importId"),
    storagePath: field.exposeString("storagePath"),
    signedUrl: field.exposeString("signedUrl"),
    token: field.exposeString("token"),
  }),
});

const importChunkResult = builder.objectRef<ChunkResult>("ImportChunkResult").implement({
  fields: (field) => ({
    importRecord: field.expose("importRecord", { type: importRecord }),
    done: field.exposeBoolean("done"),
    processedInChunk: field.exposeInt("processedInChunk"),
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
    me: field.field({
      type: actorType,
      resolve: (_root, _args, context) => requireActiveUser(context.actor),
    }),
    orders: field.field({
      type: orderPage,
      args: { filters: field.arg({ type: filterInput }) },
      resolve: (_root, args, context) => {
        requireActiveUser(context.actor);
        const parsed = orderFiltersSchema.safeParse(args.filters ?? {});
        if (!parsed.success) {
          throw new AppError("BAD_REQUEST", parsed.error.issues[0]?.message ?? "Invalid order filters");
        }
        return queryOrders(context.db, parsed.data);
      },
    }),
    categories: field.field({
      type: ["String"],
      resolve: (_root, _args, context) => {
        requireActiveUser(context.actor);
        return listOrderCategories(context.db);
      },
    }),
    analytics: field.field({
      type: analytics,
      args: { filters: field.arg({ type: analyticsFilterInput }) },
      resolve: (_root, args, context) => {
        requireActiveUser(context.actor);
        const filters = analyticsFiltersSchema.safeParse(args.filters ?? {});
        if (!filters.success) throw new AppError("BAD_REQUEST", "Invalid analytics filters");
        return orderAnalytics(context.db, filters.data);
      },
    }),
    imports: field.field({
      type: [importRecord],
      resolve: (_root, _args, context) => listImports(context.db, context.actor),
    }),
    importJob: field.field({
      type: importRecord,
      args: { id: field.arg.string({ required: true }) },
      resolve: (_root, args, context) => getImportById(context.db, context.actor, args.id),
    }),
    importRejections: field.field({
      type: importRejectionPage,
      args: {
        importId: field.arg.string({ required: true }),
        page: field.arg.int(),
        pageSize: field.arg.int(),
      },
      resolve: (_root, args, context) =>
        listImportRejections(context.db, context.actor, args.importId, args.page ?? 1, args.pageSize ?? 50),
    }),
    users: field.field({
      type: [managedUserType],
      resolve: (_root, _args, context) => listUsers(context.db, context.actor),
    }),
    embeddingStats: field.field({
      type: embeddingStatsType,
      resolve: (_root, _args, context) => {
        requireActiveUser(context.actor);
        return getEmbeddingStats(context.db, Boolean(context.embeddings));
      },
    }),
    semanticSearch: field.field({
      type: [semanticMatchType],
      args: {
        question: field.arg.string({ required: true }),
        limit: field.arg.int(),
      },
      resolve: (_root, args, context) => {
        requireActiveUser(context.actor);
        if (!context.embeddings) {
          throw new AppError("BAD_REQUEST", "Semantic search is unavailable. Set GEMINI_API_KEY.");
        }
        return semanticProductSearch(context.db, args.question, context.embeddings, args.limit ?? 8);
      },
    }),
  }),
});

builder.mutationType({
  fields: (field) => ({
    createImportUpload: field.field({
      type: importUploadTarget,
      args: {
        fileName: field.arg.string({ required: true }),
        fileSize: field.arg.int({ required: true }),
        fileDigest: field.arg.string({ required: true }),
      },
      resolve: (_root, args, context) => {
        requireImporter(context.actor);
        if (!context.storage) {
          throw new AppError("BAD_REQUEST", "Storage uploads are not configured");
        }
        return createImportUploadRecord(context.db, context.actor, context.storage, args);
      },
    }),
    processImportChunk: field.field({
      type: importChunkResult,
      args: {
        importId: field.arg.string({ required: true }),
        maxBatches: field.arg.int(),
      },
      resolve: (_root, args, context) => {
        requireImporter(context.actor);
        if (!context.storage) {
          throw new AppError("BAD_REQUEST", "Storage uploads are not configured");
        }
        return processImportChunk(
          context.db,
          context.actor,
          context.storage,
          {
            importId: args.importId,
            maxBatches: args.maxBatches ?? undefined,
          },
          context.embeddings,
        );
      },
    }),
    processBatch: field.field({
      type: batch,
      args: {
        importId: field.arg.string({ required: true }),
        batchNumber: field.arg.int({ required: true }),
        rows: field.arg({ type: [csvRow], required: true }),
      },
      resolve: async (_root, args, context) => {
        const importer = requireImporter(context.actor);
        const [job] = await context.db
          .select({ uploadedBy: imports.uploadedBy })
          .from(imports)
          .where(eq(imports.id, args.importId))
          .limit(1);
        if (!job) {
          throw new AppError("NOT_FOUND", "Import not found");
        }
        assertCanManageImport(importer, job.uploadedBy);
        return processBatch(context.db, args.importId, args.batchNumber, args.rows);
      },
    }),
    indexProductEmbeddings: field.field({
      type: indexResultType,
      resolve: (_root, _args, context) => {
        requireImporter(context.actor);
        if (!context.embeddings) {
          throw new AppError("BAD_REQUEST", "Embedding service is unavailable. Set GEMINI_API_KEY.");
        }
        return indexCatalogEmbeddings(context.db, context.embeddings);
      },
    }),
    updateUserRole: field.field({
      type: managedUserType,
      args: {
        userId: field.arg.string({ required: true }),
        role: field.arg.string({ required: true }),
      },
      resolve: (_root, args, context) => {
        requireAdmin(context.actor);
        return updateUserRole(context.db, context.actor, args.userId, args.role, context.authAdmin);
      },
    }),
    setUserActive: field.field({
      type: managedUserType,
      args: {
        userId: field.arg.string({ required: true }),
        isActive: field.arg.boolean({ required: true }),
      },
      resolve: (_root, args, context) => {
        requireAdmin(context.actor);
        return setUserActiveStatus(context.db, context.actor, args.userId, args.isActive, context.authAdmin);
      },
    }),
  }),
});

export const businessSchema = builder.toSchema();
export type { BusinessContext };
