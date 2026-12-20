import { defineConfig } from "@playwright/test";

// Browser tests run the real site on its own port against the development database, with the Chrome already on the machine.
// Run with: npm run e2e   (the sample data must be loaded: npm run db:seed)
const port = 3195;
try {
  process.loadEnvFile(".env.local");
} catch {
  // no local env file
}

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${port}`, channel: "chrome", trace: "retain-on-failure", viewport: { width: 1280, height: 800 } },
  webServer: {
    command: `npm run dev -- -p ${port}`,
    url: `http://localhost:${port}/en/sign-in`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { BETTER_AUTH_URL: `http://localhost:${port}` },
  },
});
