import { defineConfig, devices } from "@playwright/test";

const ci = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  retries: ci ? 2 : 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure" },
  // Test the production build (what users ship), not the dev server.
  webServer: {
    command: "pnpm build && pnpm preview --port 4173 --strictPort",
    port: 4173,
    reuseExistingServer: !ci,
    timeout: 180_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /perf\.spec/ },
    ...(ci
      ? [
          { name: "firefox", use: { ...devices["Desktop Firefox"] }, testIgnore: /perf\.spec/ },
          { name: "webkit", use: { ...devices["Desktop Safari"] }, testIgnore: /perf\.spec/ },
        ]
      : []),
    // Timing-sensitive: runs alone after everything else, so parallel tests can't skew it.
    {
      name: "perf",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /perf\.spec/,
      dependencies: ci ? ["chromium", "firefox", "webkit"] : ["chromium"],
    },
  ],
});
