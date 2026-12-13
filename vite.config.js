import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import http from 'node:http'

// Backend test harness (tests/harness, core in server/platform): under vitest only, the Deno-style imports in
// base44/functions and base44/shared resolve to in-process fakes. `test.alias` is
// read by vitest alone, so the app build and dev server never see these.
// The same mapping is used by the local server's Node module hooks (server/runtime/hooks.mjs).
const harness = (file) => fileURLToPath(new URL(`./server/platform/${file}`, import.meta.url))
const backendTestAliases = [
  { find: /^npm:@base44\/sdk(@.*)?$/, replacement: harness('sdkStub.js') },
  { find: /^base44:runtime$/, replacement: harness('runtimeStub.js') },
  // npm: packages that are not installed in this repo get small stubs.
  { find: /^npm:resend(@.*)?$/, replacement: harness('stubs/resend.js') },
  { find: /^npm:stripe(@.*)?$/, replacement: harness('stubs/stripe.js') },
  { find: /^npm:qrcode(@.*)?$/, replacement: harness('stubs/qrcode.js') },
  { find: /^npm:cheerio(@.*)?$/, replacement: harness('stubs/cheerio.js') },
  { find: /^npm:aws4fetch(@.*)?$/, replacement: harness('stubs/aws4fetch.js') },
  { find: /^npm:spark-md5(@.*)?$/, replacement: harness('stubs/spark-md5.js') },
  // Any other npm:<pkg>@<version> uses the installed package (e.g. xlsx).
  { find: /^npm:((?:@[^/@]+\/)?[^@]+)(@.*)?$/, replacement: '$1' },
]

// Stage 1 local backend (`npm run dev:local` sets VITE_BASE44_APP_ID=local): the
// @base44/vite-plugin already proxies /api/apps to VITE_BASE44_APP_BASE_URL; the
// realtime socket (/ws-user-apps) needs its own WebSocket proxy. Dev server only,
// and only for the local app id, so `npm run dev`, builds and Base44 deploys are
// unaffected.
const localBackendProxy = process.env.VITE_BASE44_APP_ID === 'local' && process.env.VITE_BASE44_APP_BASE_URL
  ? {
      '/ws-user-apps': { target: process.env.VITE_BASE44_APP_BASE_URL, ws: true, changeOrigin: true },
      // Same key the plugin registers for /api/apps; Vite merges the two. Without a kept-open
      // connection to the local API, large answers (thousands of leads or quotes) stalled about
      // half the time with their last few KB never delivered (Node 24 on Windows).
      '^/api/(apps|app-logs)([/?]|$)': { agent: new http.Agent({ keepAlive: true, maxSockets: 64 }) },
    }
  : undefined

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  ...(localBackendProxy ? { server: { proxy: localBackendProxy } } : {}),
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
    alias: backendTestAliases,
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