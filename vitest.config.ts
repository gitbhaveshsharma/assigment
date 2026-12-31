import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export default defineConfig({
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      { find: /^graphql$/, replacement: require.resolve("graphql") },
    ],
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
