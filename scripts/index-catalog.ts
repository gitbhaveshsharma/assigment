import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { GEMINI_DEFAULT_EMBEDDING_MODEL, indexCatalogEmbeddings } from "../src/services/ai/search";

const envSchema = z.object({
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required in .env"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default(GEMINI_DEFAULT_EMBEDDING_MODEL),
});

async function main() {
  const env = envSchema.parse(process.env);
  const { db, close } = createDatabase();
  try {
    const result = await indexCatalogEmbeddings(db, {
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_EMBEDDING_MODEL,
    });
    console.log(`Indexed ${result.indexed} new product(s). Total catalog: ${result.total}.`);
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error("Catalog indexing failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
