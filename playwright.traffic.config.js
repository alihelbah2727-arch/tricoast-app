import { defineConfig } from '@playwright/test';

// Fully mocked regression suite. testMatch is an explicit allow-list so a spec
// that needs a real signed-in session and a live backend is never pulled into
// the mocked gate. Add new *.e2e.js mocked specs here when they are written.
//
// The live-backend suite (tests/integration/*.live.spec.js) is deliberately NOT
// listed and lives outside this testDir; it runs only via
// playwright.integration.config.js. See tests/integration/README.md.
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: [
    'traffic-resilience.e2e.js',
    'quote-builder-persistence.e2e.js',
    'role-access.e2e.js',
    'lifecycle-ui.e2e.js',
    'subcontractor-portal.e2e.js',
    'leads-crm.e2e.js',
    'quotes-dashboard.e2e.js',
    'sales-dashboard.e2e.js',
    'master-calendar.e2e.js',
    'customers.e2e.js',
    'quote-builder-workflows.e2e.js',
    'quote-builder-save-gate.e2e.js',
    'quote-lifecycle.e2e.js',
    'material-orders.e2e.js',
    'permissions-deep.e2e.js',
    'ai-calling.e2e.js',
    'lead-automation.e2e.js',
    'failure-handling.e2e.js',
    'public-flows.e2e.js',
    'admin-dashboard.e2e.js',
    'quote-load.e2e.js',
    'afs-configurator.e2e.js',
    'afs-contract-preview.e2e.js',
    'contract-value-lock.e2e.js',
    // Batch P1/P2 — quote pricing, calculations and duplication.
    'quote-pricing.e2e.js',
    'quote-duplicate.e2e.js',
    // Batch P3 — line-item persistence and quote merging.
    'quote-line-save.e2e.js',
    'quote-merge.e2e.js',
    // Multiple renovation types on one quote — sections stay distinct, the quote
    // stays single.
    'quote-builder-multi-renovation.e2e.js',
    // Batch P4 — AFS adjustment math and credits.
    'afs-adjustments.e2e.js',
    // Batch P4b — AFS trade-scope credits routed to the original trade price.
    'afs-trade-credits.e2e.js',
    // Batch P4c — AFS cancellation and the persistent AFS change alerts.
    'afs-cancellation-alerts.e2e.js',
    // Batch F1/F2 — Finance Hub tabs, contract list maths, credits applied and
    // the subcontractor payables view.
    'finance-hub-tabs.e2e.js',
    'finance-credits-payables.e2e.js',
    // Batch P5/P6 — Purchasing Hub worklists, scheduling templates and the
    // reporting dashboard.
    'purchasing-hub.e2e.js',
    'scheduling-templates.e2e.js',
    'reporting-dashboard.e2e.js',
    // Batch P7 — the customer portal and the ownership/role permission matrix.
    'portal-customer.e2e.js',
    'permissions-matrix.e2e.js',
    // Batch P8 — the approvals queues (KPIs, role-gated tabs, reactivation decisions).
    'approvals-queue.e2e.js',
    // Batch P9 — HR portal (headcount, leave, compliance triage) and the QA
    // dashboard shell, overview KPIs and queues.
    'hr-portal.e2e.js',
    'qa-dashboard.e2e.js',
    // Batch R1–R4 — the personal message queues, the HR document-template
    // library, payroll, stale-quote cleanup, tax rates, installer matching and
    // the escalations register.
    'messages-hub.e2e.js',
    'document-templates.e2e.js',
    'payroll-hub.e2e.js',
    'stale-quotes.e2e.js',
    'tax-rate-settings.e2e.js',
    'installer-matching.e2e.js',
    'escalations-hub.e2e.js',
    // Batch F3 — the overdue-payment register and the payment-hold list.
    'finance-collections.e2e.js',
    // Batch M1 — the mobile bottom tab bar (phone vs desktop viewport).
    'mobile-layouts.e2e.js',
    // Batch S1 — purchase-order tracking and invoice reconciliation: the PO
    // lifecycle derived from MaterialOrder fields, and the invoice-vs-PO maths.
    'po-tracking.e2e.js',
    'invoice-reconciliation.e2e.js',
    // Batch S2 — subcontractor invoicing (KPIs, trade reconciliation, history)
    // and the warranty register with its create/edit form.
    'subcontractor-invoicing.e2e.js',
    'warranties.e2e.js',
    // Batch S3 — the scheduling view of sold-job material readiness, including
    // the ETA-change register and its per-quote missing-field drill-down.
    'materials-status.e2e.js',
    // Batch L1 — store-to-rep routing on Lead Automation: the store table,
    // its search, and the add/edit/delete writes it issues.
    'leads-routing.e2e.js',
    // Batch S4 — the scheduling hub header, quick views, search and the
    // district scoping a scheduler gets.
    'scheduling-hub.e2e.js',
    // Batch P10 — page-level role gates (Lead Automation) and the admin-only
    // maintenance control on the purchasing hub.
    'permissions-write-gates.e2e.js',
    // Batch C1 — the signed-contracts register: KPIs, table, search, the
    // per-renovation drill-down, upload history and the admin override.
    'signed-contracts.e2e.js',
    // Batch C2 — the customer signing page's read gate, signature modes,
    // payment split and submit payload (public-flows covers only the happy path).
    'contract-signing.e2e.js',
  ],
  // Specs are fully hermetic (every /api/ call is answered in-memory and any
  // non-localhost request is aborted), so they can run in parallel across
  // files. More than one worker keeps a run — including one with genuine
  // failures, each burning its own timeout — comfortably inside the CI job's
  // time budget.
  workers: 3,
  timeout: 45000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    // Machine-readable report consumed by the QA Dashboard (Phase 3): the
    // regression workflow POSTs this file to the importRegressionResults backend
    // function so individual test results land beside manual runs.
    ['json', { outputFile: 'playwright-results.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: 'node tests/e2e/serveTrafficBuild.mjs',
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: true,
    timeout: 60000,
  },
});