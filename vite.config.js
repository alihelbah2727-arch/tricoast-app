import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    // xlsx ships a ~900KB ESM build; pre-bundle it at startup instead of
    // optimizing on demand, which intermittently 500s the leads Excel export.
    include: ['xlsx'],
  },
  build: {
    rollupOptions: {
      external: (id) => id.startsWith('core-js/'),
    },
  },
  test: {
    // Browser specs (Playwright) live in tests/e2e and must never run in the unit
    // runner: they import @playwright/test, which the unit environment has no
    // business installing, and one stray copy failed the whole unit run. Every
    // path here is excluded, so `npx vitest run` reports unit tests only and
    // `npx playwright test` is the one place browser specs run.
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/cypress/**',
      '**/.{idea,git,cache,output,temp}/**',
      'tests/e2e/**',
      // The live-backend integration suite is Playwright too (it calls
      // test.describe.configure at module load), so the unit runner must skip it
      // as well: collected here it failed with "Playwright Test did not expect
      // test.describe.configure() to be called here" and reported 0 assertions.
      'tests/integration/**',
    ],
  },
  plugins: [
    base44({
      // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
      // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
      legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
      hmrNotifier: true,
      navigationNotifier: true,
      analyticsTracker: true,
      visualEditAgent: true
    }),
    react(),
  ]
});