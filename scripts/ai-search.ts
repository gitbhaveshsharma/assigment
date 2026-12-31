import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { executeLocal } from "../src/graphql/execute-local";

const envSchema = z.object({
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_MODEL: z.string().min(1).default("gpt-4.1-mini"),
});

async function main() {
  const env = envSchema.parse(process.env);
  const { db, close } = createDatabase();
  try {
    const result = await executeLocal(
      "mutation Search($question: String!) { interpretSearch(question: $question) }",
      { question: process.argv.slice(2).join(" ") },
      { db, ai: { apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL } },
      z.object({ interpretSearch: z.string() }),
    );
    console.log(result.interpretSearch);
  } finally {
    await close();
  }
}

main().catch(() => {
  console.error("Search failed. Check the request and AI configuration.");
  process.exitCode = 1;
});
