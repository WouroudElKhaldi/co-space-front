import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Picks up DATABASE_URL from .env.local when it exists (CI sets it directly).
try {
  process.loadEnvFile(".env.local");
} catch {
  // no local env file
}

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    // Database tests share one database, so test files run one at a time.
    fileParallelism: false,
  },
});
