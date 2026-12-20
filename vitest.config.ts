import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Picks up DATABASE_URL from .env.local when it exists (CI sets it directly).
try {
  process.loadEnvFile(".env.local");
} catch {
  // no local env file
}

// Tests use their own database next to the real one: same server, name + "_test".
if (process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL);
  if (!url.pathname.endsWith("_test")) url.pathname += "_test";
  process.env.DATABASE_URL = url.toString();
}

// The tests send requests from http://localhost:3000, so the site address is fixed to it whatever .env.local says.
process.env.BETTER_AUTH_URL = "http://localhost:3000";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    globalSetup: ["./tests/global-setup.ts"],
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    // Database tests share one database, so test files run one at a time.
    fileParallelism: false,
  },
});
