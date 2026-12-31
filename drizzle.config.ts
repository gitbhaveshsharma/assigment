import { defineConfig } from "drizzle-kit";
import { z } from "zod";

const databaseUrl = z.url().refine((url) => /^postgres(ql)?:\/\//.test(url)).optional().parse(process.env.DATABASE_URL);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations",
  ...(databaseUrl ? { dbCredentials: { url: databaseUrl } } : {}),
});
