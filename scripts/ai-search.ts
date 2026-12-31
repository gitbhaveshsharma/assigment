import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { executeLocal } from "../src/graphql/execute-local";
import { GEMINI_DEFAULT_EMBEDDING_MODEL } from "../src/services/ai/search";

const envSchema = z.object({
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required in .env"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default(GEMINI_DEFAULT_EMBEDDING_MODEL),
});

const localViewer = {
  id: "00000000-0000-4000-8000-000000000000",
  email: "cli-search@local",
  fullName: "CLI Search",
  role: "viewer" as const,
  isActive: true,
};

async function main() {
  const env = envSchema.parse(process.env);
  const { db, close } = createDatabase();
  try {
    const question = process.argv.slice(2).join(" ");
    const result = await executeLocal(
      `query Search($question: String!, $limit: Int) {
        semanticSearch(question: $question, limit: $limit) {
          product
          category
          similarity
        }
      }`,
      { question, limit: 8 },
      { db, actor: localViewer, embeddings: { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_EMBEDDING_MODEL } },
      z.object({
        semanticSearch: z.array(
          z.object({ product: z.string(), category: z.string(), similarity: z.number() }),
        ),
      }),
    );
    console.log(JSON.stringify(result.semanticSearch, null, 2));
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error("Semantic search failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
