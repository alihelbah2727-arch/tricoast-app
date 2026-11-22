import { defineConfig } from '@playwright/test';

/**
 * LIVE-BACKEND integration suite — deliberately separate from the mocked
 * regression gate in playwright.traffic.config.js.
 *
 * Nothing here is hermetic: these specs drive the real app, a real session and
 * real records, so they run ONLY when an operator supplies a non-production
 * environment (see tests/integration/README.md). They are never collected by the
 * default config, never collected by the traffic config, and are not run by CI's
 * regression gate.
 *
 * No webServer block on purpose: the app under test is a deployed environment,
 * not a local build — the suite must not silently start a local server and pass
 * against the wrong app.
 */
export default defineConfig({
  testDir: './tests/integration',
  testMatch: ['**/*.live.spec.js'],
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report-integration' }],
    ['json', { outputFile: 'playwright-integration-results.json' }],
  ],
  use: {
    // Both are required; when absent the specs skip themselves with a reason
    // rather than pretending to pass.
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    storageState: process.env.PLAYWRIGHT_STORAGE_STATE || undefined,
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
});