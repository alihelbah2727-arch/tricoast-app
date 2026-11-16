# Playwright Regression Coverage Tracker

## Status: 900 collected; NO browser verdict on any of them

> **Everything below this block is the previous record — read this first.**
>
> **Counts (2026-11-16):** `npx playwright test --config playwright.traffic.config.js
> --list` collects **900 tests in 61 files** (baseline before the current run of
> batches: 608 in 49 files). Latest batches:
> — `signed-contracts.e2e.js` (38: signed/unsigned register KPIs, table columns,
>   search, per-renovation drill-down, Upload History, admin "Mark Signed"
>   override) and `contract-signing.e2e.js` (24: read gate, Draw/Type/Upload
>   modes, 40-40-20 payment split, rep signature block, submit payload).
> — `finance-collections.e2e.js` (29), `mobile-layouts.e2e.js` (15),
>   `po-tracking.e2e.js` (28), `invoice-reconciliation.e2e.js` (23),
>   `subcontractor-invoicing.e2e.js` (16), `warranties.e2e.js` (18),
>   `materials-status.e2e.js` (33), and this batch:
>   `leads-routing.e2e.js` (29: store-to-rep routing table, search, add/edit/delete),
>   `scheduling-hub.e2e.js` (22: header counter, six quick views, search, district
>   scoping) and `permissions-write-gates.e2e.js` (17: /lead-automation role gate
>   across nine roles, admin-only purchasing backfill).
>
> **Verdict: NONE locally. Do not describe this suite as passing.** The builder
> sandbox cannot install a browser (`npx playwright install` is refused as a
> package installation) and Chromium is absent, so no local browser run is
> possible. CI is live again as of commit `7bf783c` (Vitest job green, Playwright
> job running), but that run's `testMatch` collects only ~128 tests — it is not
> this traffic suite, so it gives no verdict on the 838 above.
>
> **Previous record (superseded):** on commit `5271d1a` both jobs and the deploy
> were annotated *"The job was not started because an Actions budget is
> preventing further use"* — 0 steps ran. Every run since `2026-11-15T18:27Z`
> failed the same way, so **no shard can produce a result until the repo's
> Actions budget/spending limit is raised**.
>
> **Fixed in this batch (unit suite, verified locally):** `backupPlan.ts` did
> not list five live data sets — `InstallerScopeLink`,
> `JobSchedulerAssignment`, `ScheduleRescheduleAlert`, `ScopeReviewAck`,
> `TradeInstallerPricing` — so they would have been silently missing from every
> backup. Added. Full unit suite: **519 passed / 519, 48 files** (was 517/519,
> 2 failing). `npm run build` succeeds.
>
> **CI sharding (ready, not yet in the live workflow):**
> `docs/ci/regression.workflow.yml` now runs the suite in **4 parallel shards**
> (`--shard=n/4`, `fail-fast: false`), keeps one JSON report per shard, and
> merges them in a reporting-only job (`scripts/mergePlaywrightReports.mjs`, 3
> jobs: regression ×4, merge-results, unit-tests) before a **single** QA import —
> so shards can never overwrite each other's results. Deploy stays independent:
> no deploy step lives in that file. `.github/workflows/regression.yml` **cannot
> be edited from the builder** (GitHub app lacks the `workflows` permission), so
> the owner must commit that file from GitHub.
>
> **Remaining to 500:** 456 tests. Planned batches, one file each, all in the
> mocked harness: quotes (detail/versions/attachments), multi-renovation
> sections, contracts/AFS, leads routing/activities, scheduling hub, purchasing
> and POs, subcontractor compliance, permissions writes, and mobile list/card
> layouts. Each needs a browser verdict before it can be called green.

## Historical status (superseded): 603 collected; no verdict for the 347 newest tests

> **Read this before quoting a number.** Three different things are true at once
> and must not be blurred:
>
> 1. **Verified baseline (real browser, green):** run
>    [`41872254338`](https://github.com/tritech647/tri-coast-os/actions/runs/41872254338)
>    on commit `a87095a` — **129 passed / 0 failed / 0 flaky / 0 skipped**, 21 files.
> 2. **Newest tests awaiting a first verdict:** the batches listed below
>    (**247 tests**: P3 tail → P9) have **never produced a browser result**.
> 3. **Last run that reached completion:** run
>    [`42747820005`](https://github.com/tritech647/tri-coast-os/actions/runs/42747820005)
>    on commit `fe8a006` — that commit only carried **256 tests**:
>    **187 passed / 69 failed / 0 flaky / 0 skipped** in 13.6 min.
>
> **Latest run** — [`42825329294`](https://github.com/tritech647/tri-coast-os/actions/runs/42825329294),
> commit `1b38dbb917743cef221b0f8402c9251f7d229d54`, 2026-11-10 13:31Z:
> Playwright logged **`Running 503 tests using 3 workers`** (so the committed CI
> config does collect all 503 across 41 files — confirmed), then the job was
> **CANCELLED at 15m35s by its own `timeout-minutes: 15`**. Result:
> **0 passed / 0 failed / 0 flaky / 0 skipped — 503 blocked (timed out)**.
> The cancelled run's JSON report carries no results, so the QA Dashboard import
> correctly recorded all 503 as `skipped`.
>
> **Blockers (exact, current):**
> - `.github/workflows/regression.yml` **cannot be edited from the builder**:
>   *"Files under .github/workflows/ cannot be created or edited — the GitHub app
>   that syncs this app to a repository does not have permission to modify
>   GitHub Actions workflows."* The 15 → 45 minute timeout fix therefore has to
>   be committed on GitHub. A corrected copy is in
>   `docs/ci/regression.workflow.yml`.
> - The builder sandbox still **cannot execute browsers** (Chromium not
>   installed; `npx playwright install` is unavailable), so no local verdict is
>   possible — `--list` collection is the only local signal.
>
> **Do not describe this suite as passing.** 503 tests are collected, 0 of them
> currently has a browser verdict on the newest code.


> **Read this before quoting a number.** The only browser verdict that exists is
> CI run `41872254338`: **129 passed / 0 failed**, collected from 21 spec files.
> Since then **374 tests were added** across batches P1–P9 (quotes/AFS/contracts
> 13, pricing 24, duplication 13, line-save + merge 25, AFS adjustments 17,
> trade credits 15, AFS cancellation 20, Finance 60, Purchasing 39, scheduling +
> reporting 48, portal + permissions 43, approvals 22, HR + QA 35). All are
> **collected and NOT RUN**. Chromium cannot be installed in the builder sandbox, so the first
> verdict on them comes from the CI regression workflow.
> Collection ≠ passing. See `docs/regression/PLAYWRIGHT_COVERAGE_MATRIX.md` for
> the full domain-by-domain audit and the batch plan to 500+.

### Expansion programme

| Batch | Files | Tests | Status |
|-------|-------|-------|--------|
| P1 — quote pricing, tax, fees, override, save payload | `quote-pricing.e2e.js` | 24 | collected, **not run** |
| P2 — quote duplication and its reset rules | `quote-duplicate.e2e.js` | 13 | collected, **not run** |
| P3 — line-item save payload, managed ids, merge gating | `quote-line-save.e2e.js`, `quote-merge.e2e.js` | 25 | collected, **not run** |
| P4 — AFS adjustment direction, original baseline, credits, save payload | `afs-adjustments.e2e.js` | 17 | collected, **not run** |
| P4b — AFS trade-scope credit routed to the original trade price | `afs-trade-credits.e2e.js` | 15 | collected, **not run** |
| P4c — AFS cancellation gate/payload/refusal + AFS change alert card | `afs-cancellation-alerts.e2e.js` | 20 | collected, **not run** |
| F1 — Finance Hub tabs, contract-list maths, pulse metrics, compliance | `finance-hub-tabs.e2e.js` | 30 | collected, **not run** |
| F2 — credits applied, subcontractor payables, cost balance | `finance-credits-payables.e2e.js` | 30 | collected, **not run** |
| P5 — Purchasing Hub worklists, PM material requests, returns | `purchasing-hub.e2e.js` | 39 | collected, **not run** |
| P6 — scheduling templates + reporting dashboard | `scheduling-templates.e2e.js`, `reporting-dashboard.e2e.js` | 48 | collected, **not run** |
| P7 — customer portal + ownership/role permission matrix | `portal-customer.e2e.js`, `permissions-matrix.e2e.js` | 43 | collected, **not run** |
| P8 — approvals queues, KPIs, role-gated tabs, reactivation decisions | `approvals-queue.e2e.js` | 22 | collected, **not run** |
| P9 — HR portal (headcount, leave, compliance triage) + QA dashboard (shell, KPIs, queues) | `hr-portal.e2e.js`, `qa-dashboard.e2e.js` | 35 | collected, **not run** |
| R1 — messages queues (mention/comment/reply, read state, composer) | `messages-hub.e2e.js` | 13 | collected, **not run** |
| R2 — installer badge-list upload, match report, import | `installer-matching.e2e.js` | 14 | collected, **not run** |
| R3 — payroll ledger (KPIs, table, approve/paid flow, record dialog) | `payroll-hub.e2e.js` | 19 | collected, **not run** |
| R3 — stale-quote cleanup (buckets, selection, cascade delete) | `stale-quotes.e2e.js` | 16 | collected, **not run** |
| R3 — tax rate table (role gate, defaults, save/reset) | `tax-rate-settings.e2e.js` | 14 | collected, **not run** |
| R4 — HR document template library (search, filters, authoring) | `document-templates.e2e.js` | 14 | collected, **not run** |
| R4 — escalations register (filters, linked lead, form gate) | `escalations-hub.e2e.js` | 10 | collected, **not run** |

Baseline before the programme: 142 tests / 24 files (129 verified + 13 unrun).
Now: **503 tests / 41 files** (`--list`) — the 500-test target is met. Next
candidates, in business-risk order: profile & settings (updateMyProfile,
notification rules, signature editor), the HR staff directory + onboarding
tracker, and the QA release gate decisions.

- **Mocked regression suite:** **503 tests across 41 spec files**, confirmed by
  discovery (`npx playwright test --config playwright.traffic.config.js --list`).
  The default config collects the same tests in 41 files.
- **Live integration suite:** **4 tests in 1 file** (`tests/integration`,
  `playwright.integration.config.js`). Operator-run only; not collected by CI.
- **Browser execution: green only for the 129-test baseline.** GitHub Actions run
  `41872254338` (commit `a87095a`, 2026-11-04) completed with **129 passed /
  0 failed / 0 skipped** in a real browser, and the QA Dashboard import accepted
  all 129. That is the last green verdict; it covers 129 of today's 503 tests.
- **Unit suite (local, 2026-11-10):** `npx vitest run` → **472 passed / 0 failed**
  in 44 files. **Build (local, 2026-11-10):** `npx vite build` → clean.
- Before that run the builder sandbox could not execute the suite at all
  (Chromium cannot be installed there; tests start and fail with
  `Executable doesn't exist`). That limitation is environmental and still
  applies **locally** — it has nothing to do with the suite's correctness.
- The suite is **fully mocked** (every `/api/` call answered in memory, any
  non-localhost host aborted), so it can never read or write a production record.

## Validation pass — 2026-11-10 (pause expansion)

Actual counts, each with the evidence behind it. Nothing in this table is an
estimate.

| Suite | Collected | Passed | Failed | Flaky | Skipped | Blocked | Evidence |
|-------|-----------|--------|--------|-------|---------|---------|----------|
| Playwright (mocked), latest run `42825329294` @ `1b38dbb` | 503 / 41 files | 0 | 0 | 0 | 0 | **503** | job cancelled by its own 15-minute timeout at 15m35s; no verdicts written |
| Playwright (mocked), last completed run `42747820005` @ `fe8a006` | 256 (that commit) | 187 | 69 | 0 | 0 | 0 | 13.6 min, real browsers |
| Vitest unit suite (local) | 472 / 44 files | **472** | 0 | 0 | 0 | 0 | `npx vitest run`, 2026-11-10 |
| Production build (local) | — | **pass** | 0 | — | — | 0 | `npx vite build`, clean |

Triage of the 69 failures in `42747820005` (from the job log):

- **Largest cluster — AFS (`afs-adjustments`, `afs-trade-credits`,
  `afs-cancellation-alerts`, `afs-configurator`).** Every one timed out waiting
  for `AFS Summary`, `Current AFS`, or a `Cancel` control. Root cause is in the
  application, not the specs: `MaterialAfsSidePanel` mounted with
  `afsConfigOpen = true`, so the panel opened *inside* the inline configurator
  and the AFS Summary, the Current AFS total, the add-on quote-number link and
  the Add-Ons list (which carries the cancel action) were unreachable from a
  parent quote — dead UI contradicting the panel's own documented layout and the
  `QuoteBuilder` comment that the configurator auto-opens only for
  `?afs=1&addonId=…`. Fixed: the panel now lands on the summary/Add-Ons view and
  the configurator opens directly only when an add-on id is supplied
  (`AfsUpdateFromAddon` now passes it, so "Update AFS" keeps its behaviour).
- **Finance (`finance-credits-payables`, `finance-hub-tabs`)** — 47s timeouts,
  not yet diagnosed. They need a run on the fixed commit: that run predates 247
  of today's tests, so its failure set is not the current one.
- No assertion was relaxed, no test skipped, no known bug recorded as correct.

Status of the fix: **unverified.** It changes app code, so it is only proven by
a browser run of the 503-test suite — which needs the job timeout raised on
GitHub first (builder cannot write `.github/workflows/`). See the blockers at
the top of this file.

## How to describe a result (do not blur these)

| Term | Means |
|------|-------|
| Collected | `--list` counted it; the file parsed and imported cleanly |
| Started, not executed | The test began and hit an environment error before the body ran (e.g. missing browser) |
| Executed — passed / failed | A real browser ran the body and reached an assertion outcome |
| Skipped | The runner printed `N skipped` (e.g. the integration guard) |
| NOT RUN | No runner output exists for that environment |

## Counts (current baseline — discovery, not execution)

Both numbers come from `--list`; neither implies anything about pass/fail.

| Suite | Config | Files | Tests | In CI? |
|-------|--------|-------|-------|--------|
| Mocked regression | `playwright.traffic.config.js` | 41 | **503** | Yes (reports separately; deployment is **not** gated on it) |
| Mocked regression (default config) | `playwright.config.js` | 41 | 503 | — same set |
| Live integration | `playwright.integration.config.js` | 1 | **4** | **No** — operator-run only |

| Metric | Count |
|--------|-------|
| Tests collected (mocked) | 503 in 41 files |
| Tests executed to a pass/fail verdict | **129 — all passed** (CI run `41872254338`); the other 374 are collected only |
| Tests failed on a test-body assertion | **0** |
| Tests started then blocked by the environment | 0 in CI; the 129 are still blocked **locally** only (`Executable doesn't exist`) |
| Integration suite | 4 — **skipped** when guarded (runner printed `4 skipped`), **NOT RUN** otherwise |

There are no `test.skip` / `describe.skip` markers in the mocked suite. The
integration suite's skip is the environment guard, which is why it is reported as
skipped only when the runner actually prints it.

### Historical: earlier 125-vs-128 reconciliation (superseded)

Before `quote-load.e2e.js` was made hermetic it drove a real session and could not
join the mocked gate, so the gate ran 125 of 129 and the job label lagged at 128.
That spec is now fully mocked and is in the allow-list, so the gate runs all 129
and there is no longer a gap to reconcile.

### Deployment relationship (corrected)

- `deploy-ec2.yml` has **no `needs:`** on the regression workflow and does not
  call it, so a regression run never blocks an EC2 deploy. Regression runs
  separately on `pull_request` / `push to main` and reports a red check.
- An earlier revision of this file described the suite as "a reusable gate
  before EC2 deploys". That was the Phase 2 design and it has been removed on
  purpose. Do not reintroduce it.
- The live `.github/workflows/regression.yml` header still contains the old
  gate wording (it is read-only to the app); the editable mirror
  `docs/ci/regression.workflow.yml` is corrected. See the manual-change list in
  `docs/ci/README.md`.

### Known issue — suspected, UNVERIFIED: brief "Quote not found" flash

- On the poisoned-cache path (a `['quote', id]` entry cached as an empty
  success by another screen) the Builder can render **"Quote not found"** for a
  frame or two before the re-read lands. The recovered query is already in a
  "fetched" state, so the recovery runs in an effect after that render.
- **Status: suspected, unverified.** It has never been reproduced or measured in
  a running browser. It is not a confirmed defect and no fix has been applied.
- What the hermetic test actually proves: **eventual recovery** — a re-read
  happens in-app (no reload) and the saved values render. It does **not** assert
  that the flash is absent, and the live integration spec asserts the same
  eventual-recovery shape.
- To settle it, a browser run must observe the first painted frame. Until then,
  treat it as open and do not describe it as fixed.

### Historical local checks (superseded)

- `npm run build` — exit 0; `npx vitest run` — 339 tests passing at that time.
- `--list` then collected 124 tests across 20 files; the current suite is 129
  across 21.
- GitHub Actions is not triggerable or inspectable from this sandbox (no `gh`
  CLI / auth), so no browser result has ever been observed from here.
- CI runs observed earlier (`7987938` — 120 passed / 5 failed; `5b2fff4` —
  124 passed / 1 failed) predate the current 129-test suite. The second failure
  was a test-side assumption about a freshly added service line's remove-control
  count; the assertion now requires the row count to grow.
- Artifact uploads use `if: always()` in the editable mirror; the live workflow
  file remains read-only to the app.

> The batch sections below are **historical snapshots**. Counts quoted inside
> them describe the suite at the time they were written, not its current size.

## Quotes / AFS / Contracts regression (added after CI run `41872254338`)

3 new mocked files, 13 tests. Status: **collected, NOT RUN** (no browser
available here). Every selector below was read from the real page source.

| File | Tests | What it pins |
|------|-------|--------------|
| `afs-configurator.e2e.js` | 5 | "Material AFS Add-On" appears only on a Sold parent quote; it opens the side panel (`AFS Summary`, no-adjustments copy); `?afs=1` opens the panel without a click; "Configure AFS" opens the `AFS Add-on Configurator`; `/quote/:id` for an AFS add-on child redirects to `/quote-preview/:id` |
| `afs-contract-preview.e2e.js` | 3 | The AFS contract iframe renders `SERVICE LINE CHANGES / ADD-ONS` with `New Price`; `afs_pricing_visible: false` drops the service price columns but keeps the rows; material adjustments keep `New Price` either way |
| `contract-value-lock.e2e.js` | 5 | Locked contract shows `Contract Value Locked` + the frozen `Original contract value`; `mismatch_review` shows `Needs review`; an admin can `Lock now` (asserts the `lockContractValue` call) and sees `Reconcile existing contracts`; a sales rep sees the panel without the admin actions |

## Static verification performed (Batch 1)

Every assertion was checked against real page source so tests pass once a
browser is available:

- `Leads.jsx` — `<h1>Leads</h1>`; search in `LeadsGlobalFilters` (placeholder
  "Search by name, email, phone, lead ID or lead #..."); **client-side**
  filtering (loads via `.list('-created_date', 5000)`, no per-keystroke server
  query). Fixed the leads-crm search test that wrongly asserted a server-side
  `$regex` query — it now correctly asserts client-side narrowing with **no**
  `$regex` server read.
- `QuotesDashboard.jsx` — heading `t('quotes.title')` → "Quotes" (en);
  **server-side** `$regex` search (confirmed in source). Test unchanged.
- `Customers.jsx` — `<h1>Customers</h1>`; loads via `base44.entities.Customer`;
  client-side search. Test asserts narrowing only.
- `SalesDashboard.jsx` — `<h1>Sales</h1>`, `<h2>Daily briefing</h2>`;
  `SalesQuickActions` scope buttons (accessible name from text content, `title`
  attribute does not override); lead search placeholder "Search leads by #,
  name, phone…"; **server-side** `$regex` via `useQuery`. Tests unchanged.
- `MasterCalendar.jsx` — `<h1>Master Calendar</h1>`; filter chips are real
  `<button>`s with `cfg.label`; `CONSULTANT_TYPES = ['site_visit','job_start',
  'ai_block','follow_up']`; rep filter hidden for `role === 'user'` (`role !==
  'user' &&`); view-mode buttons `['month','week','day','list']` render when
  `topTab === 'calendar'` (default).

### One real bug found and fixed
`leads-crm.e2e.js` asserted a server-side `$regex` query on search, but
`Leads.jsx` filters client-side. Replaced with a test asserting the correct
behavior: search narrows the list in place **and** no `$regex` server read is
issued. This strengthens, not weakens, the assertion.

## Batch inventory

### Existing (18 tests, 5 files) — pre-Batch-1
- `traffic-resilience.e2e.js` (7) — quote open/switch, 429 recovery, autosave, comms lazy-load
- `quote-builder-persistence.e2e.js` (2) — customer email/phone save + rehydrate
- `role-access.e2e.js` (5) — sidebar + SalesDashboard tab gating per role
- `lifecycle-ui.e2e.js` (2) — archived tab server filter, reactivate
- `subcontractor-portal.e2e.js` (2) — assigned job + empty state

### Batch 1 (27 tests, 5 files) — list/search/role workflows
- `leads-crm.e2e.js` (6)
- `quotes-dashboard.e2e.js` (5)
- `sales-dashboard.e2e.js` (5)
- `master-calendar.e2e.js` (7)
- `customers.e2e.js` (4)

### Batch 2 (6 tests, 1 file) — Quote Builder core workflows
- `quote-builder-workflows.e2e.js` (6) — services/materials sections, customer
  field population, quote details, quote isolation

### Batch 3 (6 tests, 1 file) — Quote Builder save gate, totals, line-item add
- `quote-builder-save-gate.e2e.js` (6) — no-services / missing-site-visit save
  blocks (no PUT + validation banner), valid save PUT with computed totals,
  Services Total / Subtotal / Total currency rendering, Add Service Line count

### Batch 4 (9 tests, 1 file) — Quote lifecycle, approvals, save failures
- `quote-lifecycle.e2e.js` (9) — New→Sent transition persisted via PUT,
  status survives reload, Sold disabled for non-admin without signed
  contract, admin override enables Sold, Sent disabled while custom item
  pending, failed Quote PUT surfaces error toast (record unchanged), Approvals
  Reject persists approval_status + notifies requester, Approve routes to
  quote preview with approve flag, sales manager managed_regions scoping

### Batch 5 (8 tests, 1 file) — Material orders: list, edit save, ETA change, merge
- `material-orders.e2e.js` (8) — MaterialOrders list renders sold job card
  (customer + quote # + allowance), client-side search narrows by customer,
  empty state; MaterialOrderEdit Save persists via MaterialOrder PUT, Save
  blocked on missing customer name (validation banner, no PUT), Online ETA
  change opens reason dialog and writes MaterialLineItem (eta + reason);
  MergePOs dialog Merge disabled until 2 same-customer POs selected with
  combined total, customer lock disables mismatched PO, merge invokes
  mergePurchaseOrders with the selected poIds

### Batch 6 (5 tests, 1 file) — Deep permissions & role-gated actions
- `permissions-deep.e2e.js` (5) — Leads admin sees per-row delete + bulk-select
  column, rep sees neither; Approvals admin sees select-all header + per-line
  delete on Custom Line Items, rep sees Approve/Reject but no delete/bulk,
  sales_manager has no Scope Reviews tab (admin does)

### Batch 7 (11 tests, 1 file) — AI Calling: queue enqueue, opt-out, outcomes
- `ai-calling.e2e.js` (11) — queue renders rows (status/attempts/priority) +
  empty state; Call Now → startLeadQualificationCall (source manual_call_now);
  Retry → retryFailedLeadCall (force:true); Cancel → cancelQueuedLeadCall (no
  reason); Do Not Call → cancelQueuedLeadCall (reason do_not_call); bulk select
  + Delete selected → bulkDeleteAICallQueueRows (toast "Deleted N rows");
  Clear Queue → clearAICallQueue; call-details drawer renders a voicemail log
  as "Voicemail" (never the stale "Qualified") and hides the score ("/100"
  absent); a failed action toasts "Call Now failed: This lead is marked Do Not
  Call"; a live call's "Send to voicemail" → cancelQueuedLeadCall (reason
  voicemail)

### Batch 8 (11 tests, 1 file) — Lead automation: intake filter, duplicates, stats
- `lead-automation.e2e.js` (11) — admin sees page + tab strip, sales rep sees
  "You do not have access"; Lead Intake tab shows only email-parsed leads
  (intake filter excludes source 'Online' manual leads); intake summary counts
  (N leads · N automated · N manual · N assigned · N unassigned); Fetch new
  leads → pollOutlookInboxForLeads + toast "Fetched N new lead(s)"; intake
  search narrows client-side (no $regex read); Duplicates Review detects a
  same-email group ("Same email address" · 2 leads) and a same-address group
  across unit-number + suffix-spelling differences ("Same service address");
  Link under → Lead PUT with parent_lead_id + toast "Linked as child lead";
  Dismiss hides the group and reveals "No duplicate clients detected"; the
  five automation stat cards (Reps / Stores / Emails Parsed / Leads Assigned /
  Duplicates Caught) render with computed counts

### Batch 9 (6 tests, 1 file) — Failure handling: 429 on writes, network failures, partial saves, concurrency
- `failure-handling.e2e.js` (6) — a 429 on Quote PUT is not retried (mutations
  retry:false): exactly one PUT, "system is busy" toast, no duplicate record
  created, edited email preserved on screen, record not mutated; a 429 then a
  manual retry succeeds and persists the edit (2 PUTs); an aborted
  (network-drop) Quote PUT shows "Save failed — please try again" and a retry
  succeeds; a partial save (Quote PUT 200 then saveQuoteLineItems 500) reports
  the error, leaves the Quote mutated, and a retry completes both steps
  (2 PUTs + 2 line-item saves); repeated synchronous save clicks fire only one
  PUT via the `savingLockRef` mutex and the button is disabled in flight; a
  conflict (409) on write surfaces an error and preserves edits (no silent
  loss to the stale server value)

### Batch 10 (9 tests, 1 file) — Customer portal, public quotes, contract signing
- `public-flows.e2e.js` (9) — public quote renders the QUOTATION card
  (customer, scope, total, quote number); public quote records a view-start
  via recordQuoteView (view_type "quote"); a not-found quote shows the "Quote
  Not Found" card instead of the quotation; public quote hides optional
  services and a parentless dependent service (ServiceDependency rule);
  contract signing with a typed name + read-confirmation checkbox submits
  submitCustomerSignature and shows "Contract Signed!"; an already-signed
  quote shows "Contract Signed!" with no submit call; a failed signature
  submission surfaces an error and not the confirmation; the customer portal
  lists the logged-in customer's quotes by email; the customer portal shows a
  login prompt when there is no session

## Static verification performed (Batch 6)

- `LeadsTable.jsx` — the per-row Trash button (`{isAdmin && (<Button ...
  text-destructive ...>)}` at lines 184 & 344) and the bulk-select column
  (`canBulkDelete = isAdmin && typeof onBulkDelete === 'function'`; the select-all
  `<th><Checkbox/></th>` at line 419, the row checkbox at line 84, and the bulk
  "Delete Selected" bar at line 289) are all gated on `isAdmin`. `Leads.jsx`
  passes `isAdmin={isAdmin || isDataAdmin}` (line 815) where `isAdmin =
  currentUser?.role === 'admin'`. A rep (`role: 'user'`) loads only leads
  `assigned_to_email: currentUser.email` (line 124) and gets `isAdmin=false`,
  so no delete controls render. Tests assert `button.text-destructive` count
  (>0 admin, 0 rep) and `thead button[role="checkbox"]` count (1 admin, 0 rep);
  both views (desktop `hidden lg:block` + mobile `block sm:hidden`) gate trash
  by `isAdmin`, so the counts hold at the config's default 1280px viewport
  where only the desktop table renders.
- `Approvals.jsx` — `isAdmin = role==='admin'`, `isSalesManager =
  role==='sales_manager'`. On the Custom Line Items tab (value="lines";
  Tabs `defaultValue="quotes"` so the test clicks the tab first): the select-all
  header `<th>` (line 619), the per-row checkbox (line 640), and the per-line
  Trash button (`{isAdmin && ...}`) are admin-only. The Approve/Reject buttons
  render for **any** role on a `Pending` line — approval authority is enforced
  server-side, not hidden client-side, so the rep test asserts they remain
  visible. The Scope Reviews tab trigger is wrapped in `{!isSalesManager &&
  (<TabsTrigger .../>)}` (line 550), so it is absent for a sales_manager and
  present for admin/rep. Data: `ServiceLineItem.filter({is_custom: true,
  approval_status: {$ne: 'N/A'}}, {sort,limit,fields})` → `/v2/list` page shape →
  `p.items`; the harness returns matching rows, so the line renders.
- `Users.jsx` — the "Invite User" button (line 275) and the delete buttons
  (lines 583, 611) are **not** role-gated in the UI; the page relies on platform
  enforcement + the sidebar hiding the route. Encoding that as a per-role
  visibility test would just lock in the missing client guard, so Users is
  intentionally excluded from this batch (noted here so a future hardening pass
  that adds a client guard can add a test then).
- `mockApp.mjs` — no changes needed; role is driven by `fixtures.user.role`,
  which overrides `DEFAULT_USER` (admin) per test.

## Static verification performed (Batch 7)

- `AICalling.jsx` — the dashboard loads via `useQuery(['aiCallingDashboard',
  filters], () => base44.functions.invoke('getAICallingDashboard', filters))`
  and reads `data?.data || data || { summary, queue, live_calls }`. The queue
  table maps `dashboard.queue` rows; each row's action buttons are plain
  `<button type="button" title="…">` elements gated only by `busy === '<label>'`
  (initially `''`, so not disabled): Call Now → `act('startLeadQualificationCall',
  { queue_id, source: 'manual_call_now' }, 'Call Now')`; Retry →
  `retryFailedLeadCall` `{ queue_id, force: true }`; Cancel → `cancelQueuedLeadCall`
  `{ queue_id }`; DNC → `cancelQueuedLeadCall` `{ queue_id, reason: 'do_not_call' }`.
  The details button renders only when `q.last_call_id` is set. `act()` reads
  `res?.data || res` and checks `d?.ok` — success toasts + invalidates the
  dashboard query; failure toasts `${label} failed: ${friendlyReason(d.reason)}`
  where `REASON_LABELS.do_not_call = 'This lead is marked Do Not Call'`.
- Bulk bar — selecting rows sets `selected` (array of ids); the "Delete
  selected" button calls `bulkDeleteAICallQueueRows` `{ queue_ids: selected }`
  after a `window.confirm`; success reads `d.deleted` and toasts `Deleted N
  rows`. Tests accept the confirm via `page.on('dialog', d => d.accept())`.
  "Clear Queue" calls `act('clearAICallQueue', { filters }, 'Clear Queue')`
  — with no filters set, `filters === {}` so the body is `{}`.
- `CallDetailsDrawer` — calls `getAICallDetails` then, only when
  `data.can_view_recording && log.vapi_call_id`, `getAICallRecordingUrl`. The
  fixture sets `can_view_recording: false` so the recording fetch is skipped.
  `effectiveCallOutcome(log)` maps `call_status === 'voicemail'` → 'Voicemail'
  via `NON_CONTACT_OUTCOMES`; `isNonContactCall` returns true, so the score
  cell renders `—` (the `${log.qualification_score || 0}/100` branch is NOT
  taken). The test asserts "Voicemail" is visible, the summary text is
  visible, and `/100` has count 0 — pinning the non-contact guard.
- Live call card — `dashboard.live_calls` rows render with a "Send to
  voicemail" `<button>` (accessible name from text content) that calls
  `act('cancelQueuedLeadCall', { queue_id: c.queue_id, reason: 'voicemail' },
  'Send to voicemail')`. The "In Progress" section's `refetchInterval` is
  5000ms when `live_calls.length > 0`, so the live test re-fetches but the
  harness returns the same payload — no flakiness.
- `StoreSelector.jsx` — mounted on the dashboard; queries `StoreCatalog.filter`
  and `AICallingSettings.list` (both empty in the harness → no settings, no
  stores). It renders collapsed by default (`open` state false) so it does
  not issue any writes on mount. No mock changes needed beyond the empty db.
- `mockApp.mjs` — extended the `/functions/` handler: `getAICallingDashboard`
  returns `{ data: fixtures.aiCallingDashboard || {summary,queue,live_calls} }`;
  `getAICallDetails` returns `{ data: fixtures.aiCallDetails || {…} }`;
  `getAICallRecordingUrl` returns `{ data: { url: '' } }`; the five action
  functions return `{ ok: true }` (bulk delete echoes `deleted: ids.length`),
  or `{ ok: false, reason }` when `fixtures.aiCallActionFail.fn` matches. All
  action POSTs are still captured in `writes` (`{ fn, body }`) so tests assert
  the invoked function + payload. Existing tests unaffected (gated, default
  payloads are inert).

### Batch 11 (8 tests, 1 file) — Admin Dashboard & Analytics
- `admin-dashboard.e2e.js` (8) — admin "At a Glance" KPIs reflect the mocked
  sold-quote dataset (Revenue 6,000 from 3 active sold jobs, an archived sold
  job excluded; Sold Quotes = 3; Pending Approvals = 2 via Quote.count; Leads =
  5 from the Lead status aggregate); Executive Pulse renders Lead Conversion
  (30% = 3 sold / 10 valid), Avg Margin, Avg Cycle Time, Contractor Compliance;
  Projected Revenue reflects the pending-pipeline aggregate (1200 × 0.6 = 720);
  the Sold Quotes tile opens a drilldown listing the three sold jobs (and not
  the archived one); the Pending Approvals tile opens its own drilldown; Visual
  Insights renders for admin; a regular consultant does not see admin KPI
  sections but sees the consultant Sold Jobs tile; a finance user sees Finance
  at a Glance (Sold Revenue / Outstanding Payments) and not the admin tiles

## Static verification performed (Batch 11)

- `Dashboard.jsx` — Executive Pulse section is gated `isAdmin && !isEstimator`
  (4 tiles: Lead Conversion, Avg Margin, Avg Cycle Time, Contractor Compliance).
  "At a Glance" is gated `isAdmin || isSalesManager` (5 tiles: Revenue, Leads,
  Sold Quotes, Pending Approvals, Projected Revenue). FinanceAtAGlance renders
  `isFinanceLike && !isAdmin`. Consultant (role 'user') gets its own "At a
  Glance" with Sold Jobs. Subcontractor/PM return early dedicated dashboards.
- KPI sources — sold jobs via `useKpiSoldQuotes` → `Quote.filter({status:$in
  SOLD_STATUSES, is_active:{$ne:false}, is_deleted:{$ne:true}})` + `dedupeById` +
  `isSoldJob`; Revenue = `sum(subtotal||total)`; Sold Quotes count =
  `filteredSold.length`; Pending Approvals = `Quote.count({approval_status:
  'pending_approval'})`; activeLeadsCount/newLeadsCount from
  `Lead.aggregate({groupBy:'status'})`; conversionRate = sold/(total −
  noOpportunity); pendingPipelineCount/Value from `Quote.aggregate({groupBy:
  'status', sum:'total'})`; projectedRevenue = pendingPipelineValue ×
  (soldCount/(soldCount+pendingPipelineCount)). The mock now computes real
  groupBy/sum/avg rows from the in-memory db, so these figures are data-driven.
- Drilldowns — the Sold Quotes StatCard uses `onClick={() =>
  setSoldDrilldownOpen(true)}` opening a right `Sheet` titled "Sold Quotes ({n})"
  listing `soldDrilldownList` (admin → filteredSold); the Pending Approvals tile
  opens a Sheet titled "Pending Approvals ({n})". Both navigate to /quote/:id
  on row click.
- `formatCurrency` (`quoteUtils`) uses `en-CA`/CAD then strips the leading `$`,
  so 6000 renders as "6,000.00" — assertions use `toContainText('6,000')`.
- `mockApp.mjs` — the POST `aggregate` handler now reads the body's `query`,
  `groupBy` and `sum` and returns real grouped count/sum rows (was always
  `{rows:[]}`); existing tests that asserted empty aggregates are unaffected
  (none did — they only used list/count reads). All new fixtures are additive.
- Counts — `--list` reports 8 tests in `admin-dashboard.e2e.js`; the suite
  total is now 128 tests in 21 files. All 8 fail in-sandbox with the
  missing-Chromium error (confirmed by running the suite), so they are marked
  **blocked**.

## Static verification performed (Batch 10)

- `PublicQuoteView.jsx` — calls `getPublicQuoteData({quote_id})` and reads
  `res.data`; on `data.error` or `!data.quote` it renders the "Quote Not
  Found" card. A `recordQuoteView` start fires on mount (action `start`,
  view_type `quote`). `ServiceDependency.list(null, 5000)` builds
  `dependencyParentMap`; `isDependentHidden(s)` hides a child whose required
  parent service_number is not on the quote. `validServices` filters out
  optional + hidden; the scope renders `formatDescription(getDesc(s))`. The
  TOTAL row renders `formatCurrency(quote.subtotal)`.
- `SignContract.jsx` — calls `getPublicQuoteData`; if `quote.customer_signature`
  is set, `submitted=true` on load → "Contract Signed!" with no submit. The
  signature panel is locked (`pointer-events-none`) until `hasReadContract`;
  the read-confirm checkbox toggles it. `sigMode` defaults to `draw`; the
  "⌨️ Type" button switches to type mode (placeholder "Type your full name
  here..."). Submit is disabled until a signature/name is present; on click it
  calls `submitCustomerSignature({quote_id, customer_signature,
  customer_signature_date, customer_printed_name})` and checks
  `resultData.success`; on success shows "Contract Signed!". A non-2xx throws
  to the catch which sets "Something went wrong while submitting. Please try
  again." The test uses a 403 to exercise the live error path.
- `CustomerPortal.jsx` — inside AuthProvider, outside ProtectedRoute. Uses
  `useCurrentUser`; with a session it filters `Quote.filter({customer_email:
  user.email})` and renders a card per active quote. With no session
  (`/User/me` 401 → AuthProvider sets user=null, no redirect) it shows the
  login prompt + "Log In" button.
- `mockApp.mjs` — added `noUser` (returns 401 for /User/me) and function
  handlers for `getPublicQuoteData` (`{ data: fixtures.publicQuoteData }`),
  `recordQuoteView` (`{ data: {} }`), `submitCustomerSignature` (success
  `{ data: { success: true, quote } }` or `fixtures.signatureFail` non-2xx),
  `sendEmail`, `getQuotePdfUrl`/`getContractPdfUrl`. All gated and off by
  default; existing tests unaffected.
- Counts — `--list` reports 9 tests in `public-flows.e2e.js`; the suite total
  is now 120 tests in 20 files. All 9 fail in-sandbox with the
  missing-Chromium error (confirmed by running the suite), so they are marked
  **blocked**.

## Static verification performed (Batch 9)

- `QuoteBuilder.jsx` `saveQuote` (line 497) — the synchronous mutex
  `savingLockRef.current` (checked line 498, set line 539 before the first
  await) prevents a second save from the same session overlapping the first.
  The Save button is `disabled={saving}` (line 1656). On a thrown write the
  catch (line 744) shows `"The system is busy…"` for a rate-limit error
  (`isRateLimitError`, line 749) or `"Save failed — please try again"`
  otherwise, and `finally` (line 754) releases the mutex. Edits stay on
  screen — `hasUnsavedChanges` is only cleared on success (line 736), so a
  failed save never silently reverts the form. No auto-retry of writes:
  `query-client.js` sets `mutations: { retry: false }`.
- Partial save — the Quote `await …update` (line 647) runs before
  `base44.functions.invoke('saveQuoteLineItems', …)` (line 663). If the
  line-item call throws, the catch fires after the Quote was already mutated,
  so the record is partially saved; a manual retry re-runs both steps. The
  harness models this with `saveLineItemsFailCount` (returns 500 for the
  first N `saveQuoteLineItems` calls).
- `mockApp.mjs` — extended with count-based write-failure injection:
  `quotePutFailCount` + `quotePutErrorStatus` fail the first N Quote PUTs with
  a chosen status (429 / 409 / 500) then succeed; `quotePutDelayMs` stalls a
  PUT so the mutex test can fire two clicks before re-render; `quotePutAbortCount`
  aborts the request to simulate a network drop; `saveLineItemsFailCount` fails
  the first N line-item saves. All gated and off by default; the permanent
  `quotePutError` fixture (Batch 4) still works afterwards. Existing tests
  unaffected.
- Toasts — the app uses `SonnerToaster`; `getByText` with `{ exact: false }`
  locates the substrings ("system is busy", "Save failed — please try again",
  "Quote saved successfully").
- Counts — `--list` reports 6 tests in `failure-handling.e2e.js`; the suite
  total is now 111 tests in 19 files. All 6 fail in-sandbox with the
  missing-Chromium error (confirmed by running the suite), so they are
  marked **blocked**, not passed.
- Remaining gap (not a defect): a partial save reports the same generic
  "Save failed" toast regardless of which step failed — the message is not
  step-specific. The guarantee tested is that a failure is surfaced (never
  silent) and recovery via retry is possible; step-specific partial-save
  messaging is left as a future enhancement.

## Static verification performed (Batch 8)

- `LeadAutomation.jsx` — role gate: `currentUser.role !== 'admin' && !==
  'data_admin'` → "You do not have access to this page." (a `<div>` with that
  exact text, no `h1`). An admin sees the `<h1>Lead Automation</h1>`, the "Go to
  Leads Dashboard" `<Link to="/leads">` (role link, name from text), and 7
  `TabsTrigger` tabs (Rep Capacity / Routing Rules / Lead Intake / Intake
  Controls / AI Call Gaps / Duplicates Review / AI Calling) with `defaultValue=
  "capacity"`. Radix Tabs unmount inactive content, so only the active tab's
  component issues reads/writes; switching tabs mounts the target component.
- `LeadIntakeTab.jsx` — loads via `Lead.list('-created_date', 500)` (positional
  → array) then `filterIntakeLeads(leads)` (from `leadIntakeScope.js`): a lead
  is intake iff `source ∈ {Home Depot, Outlook Email, Repeat Customer}` AND
  (`created_by` starts with `service+` OR (`booking_id` && source==='Home
  Depot')). Seeded intake leads use `source: 'Home Depot'` + `created_by:
  'service+…'`; the manual lead uses `source: 'Online'` → excluded. The
  summary `<p>` renders `{filtered.length} leads · {automatedCount} automated
  · {manualCount} manual · {assignedCount} assigned · {unassigned} unassigned`
  — tests assert fragments (`/3 leads/`, `/2 assigned/`, `/1 unassigned/`) that
  are unique to that `<p>`. "Fetch new leads" `<Button>` calls
  `base44.functions.invoke('pollOutlookInboxForLeads', {})` then reads
  `res.data || {}` and `result.results[].parse.results[]` for `{created:true}`;
  `created=1` → sonner toast "Fetched 1 new lead.". Search is client-side
  (`byOrigin.filter(...includes(q))`), no `$regex` server read — confirmed.
  The search input placeholder is "Search leads, stores, reps…".
- `DuplicatesReview.jsx` — `findDuplicateGroups` (exported, mirrors
  `shared/duplicateClientMatch.ts`) groups leads by union-find: email
  (priority 0), phone (1), address fingerprint (2, unit-insensitive + suffix
  canonicalization so "10 Main St Unit 5" == "10 Main Street"), and same-name
  + different-contact anchored by region/city/postal/weak-address (3). The
  group card renders `<Badge>… {g.reason} · {g.leads.length} leads</Badge>`,
  so "Same email address" + "/2 leads/" pin the email test; "Same service
  address" pins the address test. Same-email fixtures use distinct phones +
  distinct addresses so email is the sole match (priority 0); the address
  fixtures use distinct emails + distinct phones so address is the sole match.
  "Link under" (`<Button>` accessible name from "Link under {parent}") calls
  `linkMutation.mutate` → `Lead.update(child.id, { parent_lead_id: parent.id })`
  → PUT /Lead/{child}, captured in `writes` with `body.parent_lead_id`; the
  `useToast` toast "Linked as child lead" renders in the Radix `<Toaster />`.
  "Dismiss" sets `dismissed[g.id]` in localStorage + state; `allGroups` filters
  it out → the all-clear "No duplicate clients detected. Nice work!" `<div>`
  renders and the group card count drops to 0.
- `LeadAutomationStats.jsx` — runs on mount (above the tabs) via 3 queries:
  `User.list('role', 500)`, `StoreCatalog.list('-created_date', 500)`,
  `Lead.list('-created_date', 1000)`, all positional → arrays. The 5 cards
  (Reps / Stores / Emails Parsed / Leads Assigned / Duplicates Caught) render
  labels in `<div className="text-xs…">{c.label}</div>`; tests assert each
  label text is visible. `repCount` counts `role==='user'||'consultant'` only,
  so the admin in the fixture is excluded.
- `mockApp.mjs` — added a `pollOutlookInboxForLeads` handler returning
  `{ data: fixtures.pollInboxResult || { success: true, results: [] } }` so
  the page's `res.data` reads the payload; `fixtures.pollInboxResult.results`
  with a `parse.results[{created:true}]` entry yields `created=1`. The handler
  is gated to that fn only; existing tests unaffected.

## Static verification performed (Batch 5)

- `MaterialOrders.jsx` — sold jobs render as `QuoteMaterialCard` rows filtered
  to `groupedMaterials[q.id]?.length > 0` and (default) P1-verified; the card
  shows `{quote.customer_name}` (span), `{quote.quote_number}` (Link), and
  `${totalAllowance.toFixed(2)}` (e.g. "$500.00"). Empty state text is exactly
  "No material orders found". Search input placeholder is "Search by quote,
  customer, store, or rep..." and filters **client-side** (no per-keystroke
  server read). MaterialOrder/Vendor/QuoteComment aren't pre-mapped in the
  harness db, so they're supplied via `fixtures.db`.
- `MaterialOrderEdit.jsx` — loads PO via `MaterialOrder.filter({id})` and
  materials via `MaterialLineItem.filter({material_order_id: id})` (both
  positional → array). "Save Changes" runs `handleSave`: validates
  `!po.customer_name` → "Customer name is required" in `ValidationErrorBanner`,
  then `MaterialOrder.update(id, poData)` PUT. ETA: `updateMaterial('eta', v)`
  opens `ETAChangeDialog` only when an existing eta differs; `confirmEtaChange`
  calls `MaterialLineItem.update(item.id, {eta, eta_change_reason, reason})`.
  The ETA date input renders only for `source === 'Online'` and only inside the
  "Materials" tab (Radix Tabs unmount inactive content), so the test switches
  tabs before locating `input[type="date"][value="2026-11-01"]`.
- `MergePOsDialog.jsx` (mounted on `/purchasing`) — "Merge POs" button (admin)
  opens the dialog; `purchaseOrders` from `usePurchasingMaterialOrders` =
  `MaterialOrder.list(...)`. Merge button `disabled={selectedIds.length < 2}`.
  Selecting a PO sets `lockedCustomerName`; other-customer rows get
  `disabled` on their Checkbox (`isDisabled`). Merge calls
  `base44.functions.invoke('mergePurchaseOrders', { poIds: selectedIds })` and
  reads `res.data.childCount` — the SDK's response interceptor returns the HTTP
  body, so the harness handler returns `{ data: { childCount, mergedPONumber,
  mergedPOId } }`. `formatCurrency` strips the leading `$` (en-CA CAD), so the
  combined total reads "300.00".
- `mockApp.mjs` — added a `mergePurchaseOrders` function handler returning the
  `{data:{...}}` shape the dialog reads (gated to that fn only; other functions
  unchanged).
- Excluded: `MaterialOrderCreate` "Create PO" — the button is wall-clock
  gated (`disabled` outside Mon–Fri 08–17 browser-local), so its save/validation
  flows are unreachable on a CI run outside that window; covering it would be
  flaky.

## Static verification performed (Batch 4)

- `QuoteStatusSelect.jsx` — STATUSES list; `SOLD_STATUSES=['Sold','Sold Paid in
  Full']`; `soldAllowed = isAdmin || contractSigned`; `disabled` on SelectItem =
  `(s==='Sent' && hasPendingCustomItems) || (SOLD_STATUSES.includes(s) && !soldAllowed)`.
  Tests assert the disabled `data-disabled` attribute on the option element.
- `QuoteBuilder.jsx` — status select wired in `QuoteDetailsFields` (line 114)
  via `onChange={v => setQuote(p => ({...p, status: v}))}`; persisted by
  `saveQuote` → `base44.entities.Quote.update(id, quoteData)` (line 624). The
  Quote Details Collapsible defaults open (`detailsOpen` initial `true`, line
  152) so the combobox is in the DOM without a click. `saveQuote` catch (line
  721) shows `'Save failed — please try again'` on a non-rate-limit error.
- `QuoteApprovalsTab.jsx` — Reject calls `updateQuote.mutate({id, data})` (Quote
  PUT `approval_status='rejected'`) + `notifyApprovalDecision`; Approve calls
  `navigate('/quote-preview/${id}?approve=true')`. Sales managers filtered
  client-side by `managed_regions.includes(q.region)`.
- `mockApp.mjs` — extended with an optional `fixtures.quotePutError` HTTP
  status: when set, Quote PUTs return that status and skip the in-memory
  mutation (gated, off by default; existing tests unaffected).

## Static verification performed (P4c, F1–F2, P5–P8)

Each spec below was written against the real page/function source; no selector was
guessed. Nothing here has been executed in a browser — the sandbox still cannot
install Chromium (`Executable doesn't exist`), so every one of them is
**collected and NOT RUN**.

| File | Tests | Pinned behaviour |
|------|-------|------------------|
| `afs-cancellation-alerts.e2e.js` | 20 | Cancel gate and payload, refusal for a disallowed role, the AFS change alert card (created / updated / cancelled) |
| `finance-hub-tabs.e2e.js` | 30 | Role tab gating, contract filter counts, unsigned/signed/add-on/archived views, search, pulse revenue and at-risk maths, compliance badge |
| `finance-credits-payables.e2e.js` | 30 | CREDIT— detection, absolute amounts, unit × qty, excluded inactive/parentless add-ons, payables summary + row detail |
| `purchasing-hub.e2e.js` | 39 | Hub shell, admin / po_orderer write gating, sold-quote P1 filters and footer counts, PM request status pills + `updateMaterialRequestStatus` payloads, returns COGS maths |
| `scheduling-templates.e2e.js` | 23 | Admin-only gate, task add / move / delete, day grouping, create-vs-update payloads with renumbered sequences |
| `reporting-dashboard.e2e.js` | 25 | Access resolution (incl. manager with/without regions), eight tabs, per-tab panels, export gate |
| `portal-customer.e2e.js` | 25 | Only the signed-in customer's active quotes, `recordQuoteView` start/end pairing, deferred attachment reads, payment schedule, document requests |
| `permissions-matrix.e2e.js` | 18 | Customer read scope per role, admin-only column/filter/reassign, delete limited to admin or creator |
| `approvals-queue.e2e.js` | 22 | Queue summary counts, pending/approved value and rejection-rate maths, per-role tab visibility, `decideQuoteReactivation` approve/decline payloads + requester notification |
| `hr-portal.e2e.js` | 17 | Hub cards and onboarding routes, signature builder swap-in, headcount/compliance stat maths (active only, restricted, root subcontractors, 30-day credential window), leave widget states, compliance tile filters and search empty state |
| `qa-dashboard.e2e.js` | 18 | Environment/release banner from QASettings, six tabs, admin-only Settings, Refresh re-invoking `getQAOverview`, overview KPI hints and run summaries, open-bug list + all-clear, Test Manager / Bug Tracker lists, dialogs and empty states, regression import panel, release-gate sign-off note |

**Harness additions in P9.** `getQAOverview` now serves `fixtures.qaOverview`
instead of an empty body, so the QA overview renders real counts; without a
fixture it still returns `{}` and the page keeps its zero/empty states.

**Harness fix carried by this batch.** `tests/e2e/lib/mockApp.mjs` now resolves
`$and` and Mongo-style `$in: [null]` correctly (a missing field matches `null`).
Before that, finance counts silently disagreed with the fixtures. The change is
additive — no existing assertion depended on the old behaviour.

## Roadmap (priority by business risk, not count)

| Batch | Module | Focus | Status |
|-------|--------|-------|--------|
| 1 | Leads/Quotes/Customers/Calendar/Sales | list, search, role-gating | done (static) |
| 2 | Quote Builder | sections, fields, isolation | done (static) |
| 3 | Quote Builder | line-item add, totals calc, save gate validation | done (static) |
| 4 | Quote lifecycle | status transitions, role gating, approval/rejection, save failures, persistence | done (static) |
| 5 | Material orders | list/search/empty, PO edit save + validation, ETA change reason, merge POs | done (static) |
| 6 | Permissions (deep) | per-role create/update/delete action gating (Leads delete/bulk, Approvals bulk/delete + Scope Reviews tab) | done (static) |
| 7 | AI Calling | queue enqueue, outcome processing, opt-out, scheduling constraints | done (static) |
| 8 | Lead automation | intake parsing, duplicate detection, auto-assignment routing | done (static) |
| 9 | Failure handling | 429 on writes, network errors, partial saves, concurrency | done (static) |
| 10 | Customer portal / public quote / contract signing | public-facing flows | done (static) |
| 11 | Admin Dashboard & Analytics | KPI tiles, charts, role-gated admin controls | done (static) |
| 12 | AFS adjustments / trade credits / cancellation | delta credits against original prices, cancel gate + alerts | done (static) |
| 13 | Finance Hub + subcontractor payables | credits applied, payables, cost balance, compliance badge | done (static) |
| 14 | Purchasing Hub | sold-quote worklists, PM requests, material returns, PO actions | done (static) |
| 15 | Scheduling templates + Reporting | template editor, tab/panel gating, export gate | done (static) |
| 16 | Customer portal + permissions matrix | own-quote scope, engagement records, per-role customer actions | done (static) |
| 17 | Approvals queues | KPI maths, role-gated tabs, reactivation approve/decline | done (static) |
| 18 | HR portal | hub cards, headcount/compliance stats, who's out, compliance triage | done (static) |
| 19 | QA dashboard | shell + environment banner, overview KPIs, queue lists and empty states | done (static) |
| 20 | Quote Builder | multiple renovation types on one quote: per-section types, add section, section persistence, line grouping, editor scoping | done (static) |

**Principle:** every batch is statically verified against real source selectors
before being marked done. Count is a side effect of covering real workflows, not
the goal.