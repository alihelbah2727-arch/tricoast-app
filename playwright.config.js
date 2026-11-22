import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for the Quotation page load-regression suite.
 *
 * Run it where Playwright is available (CI / a local checkout):
 *
 *   npm i -D @playwright/test && npx playwright install chromium
 *   PLAYWRIGHT_BASE_URL=https://tricoast-os.base44.app \
 *   PLAYWRIGHT_STORAGE_STATE=./.auth/quote-user.json \
 *   npx playwright test
 *
 * The app is behind login, so export a signed-in session once and pass it as
 * PLAYWRIGHT_STORAGE_STATE (Playwright: `npx playwright open --save-storage`).
 * QUOTE_ID pins the quote under test; without it the spec uses the first quote
 * in the Quotes list.
 */
export default defineConfig({
  testDir: './tests/e2e',
  // `.e2e.js` keeps these out of the app's vitest (unit) run.
  testMatch: '**/*.e2e.js',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'https://tricoast-os.base44.app',
    storageState: process.env.PLAYWRIGHT_STORAGE_STATE || undefined,
    viewport: { width: 1481, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});