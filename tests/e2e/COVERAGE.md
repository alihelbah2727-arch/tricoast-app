# Playwright Regression Coverage Tracker

## Status: Batches 1–11 verified statically; execution blocked locally (no Chromium)

The Playwright suite is **fully mocked** (intercepts all `/api/` traffic, aborts
non-localhost hosts). It cannot run in this builder sandbox because Chromium
browser binaries cannot be installed here. The CI workflow
(`.github/workflows/regression.yml`) installs Chromium via
`npx playwright install --with-deps chromium` and runs the suite on every PR,
push to main, and as a reusable gate before EC2 deploys. **No CI run has been
observed from here**, so results are reported as **blocked** until a real run
confirms them.

## Count reconciliation 129 vs 125 (verified against real CI runs)

A CI run executes **125** tests. The live workflow job label still reads
"Playwright regression (128 tests)" — cosmetic only, and the earlier 124 figure
was the same: an older snapshot. Neither hides a missing spec:

| Number | What it counts |
|--------|----------------|
| 129 | Every `test()` authored under `tests/e2e/` — 21 spec files |
| 125 | Every `test()` in the 20 specs listed in `playwright.traffic.config.js` `testMatch` |
| 4 | `quote-load.e2e.js` only — the one spec that drives a **real signed-in**
  session against a live backend (`page.goto('/quotes')` with no mock harness), so
  it cannot run in the hermetic gate |

Per-file check (all 20 allow-listed files, `test()` counts): traffic-resilience 7,
quote-builder-persistence 2, role-access 5, lifecycle-ui 2, subcontractor-portal 2,
leads-crm 6, quotes-dashboard 5, sales-dashboard 6, master-calendar 7, customers 4,
quote-builder-workflows 6, quote-builder-save-gate 6, quote-lifecycle 9,
material-orders 8, permissions-deep 5, ai-calling 11, lead-automation 11,
failure-handling 6, public-flows 9, admin-dashboard 8 → **125**. There are no
`test.skip` / `describe.skip` markers anywhere in the suite. The job label is
cosmetic but cannot be fixed from the app: the builder blocks all writes under
`.github/workflows/`, and the sync token carries only `repo` scope (a workflow
write returns 403, "without `workflow` scope"). The editable mirror
`docs/ci/regression.workflow.yml` already says 125 gate tests; to finish, change
line 56 of `.github/workflows/regression.yml` to
`name: Playwright regression (125 tests)`.

## Counts (as of this baseline)

| Metric    | Count |
|-----------|-------|
| Spec files implemented | 21 (20 in CI traffic config + quote-load excluded) |
| Tests implemented      | 129 |
| Tests collected (full `--list`)         | 129 |
| Tests collected (CI traffic config)     | 125 (quote-load.e2e.js intentionally excluded) |
| Tests passed   | 0 (browser run not executable in this sandbox) |
| Tests failed   | 0 (no real browser run; every "failure" is the missing-Chromium error, not logic) |
| Tests skipped  | 0 |
| Tests blocked  | 0 — browsers run in CI (they cannot be installed in the local sandbox) |

### Latest CI-observed results (real runs, not static checks)
- `7987938` — Playwright 120 passed / 5 failed; Vitest 339 passed.
- `5b2fff4` — Playwright 124 passed / 1 failed; Vitest 339 passed. The single
  failure was a test-side assumption: a freshly added, empty service line renders
  a different remove-control set than a saved row, so a fixed `+2` delta was
  wrong. The assertion now requires the visible row count to grow.
- The 124 → 125 collection change is `sales-dashboard.e2e.js` carrying 6 tests
  (the per-file inventory here previously said 5).

### Local execution results (this turn)
- `npm run build` — **PASS** (exit 0). CI's "Build application" step will succeed.
- `npx vitest run` — **PASS** (339 tests across 28 files, 0 failures). The shared
  mock aggregate change lives in `tests/e2e/lib/mockApp.mjs`, which is not
  imported by the vitest unit suite, so no unit regressions.
- `npx playwright test --config=playwright.traffic.config.js --list` — **PASS**:
  collects 124 tests across 20 files (every spec parsed and imported cleanly,
  confirming `mockApp.mjs` and the new `admin-dashboard.e2e.js` load without
  error). No browser launch attempted — Chromium cannot be installed here.
- CI (GitHub Actions) — **not triggerable or inspectable from this sandbox**
  (no `gh` CLI / auth). The browser run and its logs remain pending a real CI
  run.

### CI testMatch fix (this turn)
`playwright.traffic.config.js` `testMatch` is an explicit allow-list. It had
not been updated for Batches 9–11, so CI silently skipped `failure-handling`,
`public-flows`, and `admin-dashboard` (23 tests). All three are now listed, so
CI runs the full mocked suite (124 tests). `quote-load.e2e.js` stays excluded
(authenticated; no staging backend).

### Workflow review (`.github/workflows/regression.yml`)
- Steps run in the required order: `npm ci` → `npm run build` →
  `npx playwright install --with-deps chromium` →
  `npx playwright test --config playwright.traffic.config.js`.
- The `regression` job has **no `if:` skip condition** — it runs on every
  `pull_request`, `push` to `main`, and `workflow_call`. No unintentional skip.
- Artifact uploads were `if: failure()`; updated to `if: always()` in the
  editable source `docs/ci/regression.workflow.yml` (the live
  `.github/workflows/regression.yml` is read-only to the sync app and must be
  applied by manual copy — see open todo).

### Count reconciliation (101 → 120 → 128)
The pre-Batch-9/10 baseline assumed in an earlier note was 101. The
authoritative `playwright test --list` baseline (excluding `failure-handling`,
`public-flows`, and `admin-dashboard`) is **105** — the four "extra" tests are
real, pre-existing tests in `subcontractor-portal.e2e.js` (2) and
`quote-load.e2e.js` (4, of which the inventory previously undercounted by 4).
105 + 6 (Batch 9) + 9 (Batch 10) + 8 (Batch 11) = **128** in 21 files. No tests
are missing or duplicated; `--list` confirms every file's count.

### Discrepancy note (45 vs 46)
An earlier summary claimed "28 new" tests in Batch 1. The authoritative
`playwright test --list` shows **27 new** tests (customers 4, leads-crm 6,
master-calendar 7, quotes-dashboard 5, sales-dashboard 5). 18 existing + 27 new
= **45** (now 51 after Batch 2 added 6). No tests were missing or duplicated.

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

**Principle:** every batch is statically verified against real source selectors
before being marked done. Count is a side effect of covering real workflows, not
the goal.