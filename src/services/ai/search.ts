import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { AppError } from "@/lib/auth/roles";

export const GEMINI_DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 768;
export const EMBEDDING_BATCH_SIZE = 50;

export type EmbeddingConfig = {
  apiKey: string;
  model: string;
};

export type SemanticProductMatch = {
  product: string;
  category: string;
  similarity: number;
};

const geminiBatchResponseSchema = z.object({
  embeddings: z.array(
    z.object({
      values: z.array(z.number().finite()),
    }),
  ),
});

export function normalizeVector(vector: number[], expectedDims = EMBEDDING_DIMENSIONS): number[] {
  if (vector.length !== expectedDims) {
    throw new AppError(
      "BAD_REQUEST",
      `Expected ${expectedDims}-dimension embedding vector, received ${vector.length}`,
    );
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!Number.isFinite(norm) || norm === 0) {
    throw new AppError("BAD_REQUEST", "Received zero-length embedding vector");
  }
  return vector.map((value) => value / norm);
}

export function formatPgVector(vector: number[]): string {
  const normalized = normalizeVector(vector);
  return `[${normalized.join(",")}]`;
}

export function parseGeminiEmbeddingsResponse(payload: unknown, expectedCount: number): number[][] {
  const parsed = geminiBatchResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError("BAD_REQUEST", "Unexpected embedding response format from Gemini");
  }
  if (parsed.data.embeddings.length !== expectedCount) {
    throw new AppError("BAD_REQUEST", "Embedding response count mismatch");
  }
  return parsed.data.embeddings.map((item) => normalizeVector(item.values));
}

export function buildGeminiBatchRequest(
  texts: string[],
  mode: "query" | "document",
  model: string,
) {
  const cleanModel = z
    .string()
    .trim()
    .min(1)
    .max(200)
    .transform((value) => value.replace(/^models\//, ""))
    .parse(model || GEMINI_DEFAULT_EMBEDDING_MODEL);

  const taskType = mode === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT";

  return {
    model: cleanModel,
    body: {
      requests: texts.map((text) => {
        const cleaned = z.string().trim().min(1).max(1000).parse(text);
        return {
          model: `models/${cleanModel}`,
          content: { parts: [{ text: cleaned }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMENSIONS,
        };
      }),
    },
  };
}

export async function embedTexts(
  texts: string[],
  mode: "query" | "document",
  config: EmbeddingConfig,
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const { model, body } = buildGeminiBatchRequest(texts, mode, config.model);

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents`,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": config.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    },
  );

  if (!response.ok) {
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new AppError(
        "BAD_REQUEST",
        "Gemini rejected GEMINI_API_KEY. Set a valid key from https://aistudio.google.com/apikey in .env.",
      );
    }
    if (response.status === 429) {
      throw new AppError("BAD_REQUEST", "Gemini free-tier rate limit reached. Try again shortly.");
    }
    throw new AppError("BAD_REQUEST", `Gemini embedding service unavailable (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  return parseGeminiEmbeddingsResponse(payload, texts.length);
}

export async function getEmbeddingStats(db: Database, configured: boolean) {
  const rows = await db.execute<{ catalog_count: string; indexed_count: string }>(sql`
    SELECT
      (SELECT count(*)::text FROM (SELECT DISTINCT product, category FROM public.orders) AS catalog) AS catalog_count,
      (SELECT count(*)::text FROM public.product_embeddings) AS indexed_count
  `);

  return {
    catalogCount: Number(rows[0]?.catalog_count ?? 0),
    indexedCount: Number(rows[0]?.indexed_count ?? 0),
    configured,
  };
}

export async function indexCatalogEmbeddings(
  db: Database,
  config: EmbeddingConfig,
): Promise<{ indexed: number; total: number }> {
  const missing = await db.execute<{ product: string; category: string }>(sql`
    SELECT DISTINCT o.product, o.category
    FROM public.orders o
    LEFT JOIN public.product_embeddings pe
      ON pe.product = o.product AND pe.category = o.category AND pe.model = ${config.model}
    WHERE pe.id IS NULL
    ORDER BY o.category, o.product
  `);

  let indexed = 0;
  for (let i = 0; i < missing.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = missing.slice(i, i + EMBEDDING_BATCH_SIZE);
    const texts = batch.map((row) => `${row.product} (${row.category})`);
    const vectors = await embedTexts(texts, "document", config);

    for (let j = 0; j < batch.length; j += 1) {
      const row = batch[j];
      const vec = formatPgVector(vectors[j]);
      await db.execute(sql`
        INSERT INTO public.product_embeddings (product, category, embedding, model, updated_at)
        VALUES (${row.product}, ${row.category}, ${vec}::extensions.vector, ${config.model}, now())
        ON CONFLICT (product, category) DO UPDATE
        SET embedding = excluded.embedding,
            model = excluded.model,
            updated_at = now()
      `);
      indexed += 1;
    }
  }

  const stats = await getEmbeddingStats(db, true);
  return { indexed, total: stats.catalogCount };
}

export async function semanticProductSearch(
  db: Database,
  question: string,
  config: EmbeddingConfig,
  limit = 10,
  trace?: (stage: string) => void,
): Promise<SemanticProductMatch[]> {
  const queryText = z.string().trim().min(1, "Enter a search query").max(500).safeParse(question);
  if (!queryText.success) {
    throw new AppError("BAD_REQUEST", queryText.error.issues[0]?.message ?? "Invalid search query");
  }
  const safeLimit = z.number().int().min(1).max(25).parse(limit);

  const indexed = await db.execute<{ present: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM public.product_embeddings WHERE model = ${config.model}) AS present
  `);
  trace?.("Index availability checked");
  if (!indexed[0]?.present) {
    throw new AppError(
      "BAD_REQUEST",
      "No products are indexed yet. An admin or member can index the catalog from the Imports page.",
    );
  }

  const [vector] = await embedTexts([queryText.data], "query", config);
  trace?.("Query embedding received");
  const pgVector = formatPgVector(vector);

  const rows = await db.execute<{ product: string; category: string; similarity: string }>(sql`
    SELECT
      product,
      category,
      (1 - (embedding <=> ${pgVector}::extensions.vector))::text AS similarity
    FROM public.product_embeddings
    WHERE model = ${config.model}
    ORDER BY embedding <=> ${pgVector}::extensions.vector
    LIMIT ${safeLimit}
  `);
  trace?.("Vector matches received");

  return rows.map((row) => ({
    product: row.product,
    category: row.category,
    similarity: Number(row.similarity),
  }));
}
