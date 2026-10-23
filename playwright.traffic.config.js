import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', testMatch: 'traffic-resilience.e2e.js',
  workers: 1, timeout: 45000, expect: { timeout: 15000 },
  use: { baseURL: 'http://127.0.0.1:4174', headless: true },
  webServer: { command: 'node tests/e2e/serveTrafficBuild.mjs', url: 'http://127.0.0.1:4174', reuseExistingServer: true, timeout: 60000 },
});
