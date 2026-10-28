# Playwright Regression Coverage Tracker

## Status: Batch 1 verified statically; execution blocked locally (no Chromium)

The Playwright suite is **fully mocked** (intercepts all `/api/` traffic, aborts
non-localhost hosts). It cannot run in this builder sandbox because Chromium
browser binaries cannot be installed here. The CI workflow
(`.github/workflows/regression.yml`) installs Chromium via
`npx playwright install --with-deps chromium` and runs the suite on every PR,
push to main, and as a reusable gate before EC2 deploys. **No CI run has been
observed from here**, so results are reported as **blocked** until a real run
confirms them.

## Counts (as of this baseline)

| Metric    | Count |
|-----------|-------|
| Spec files implemented | 13 |
| Tests implemented      | 66 |
| Tests collected (Playwright `--list`) | 66 |
| Tests passed   | 0 (not run — browser blocked) |
| Tests failed   | 0 (no real run; earlier 45 "failures" were all the missing-Chromium error, not logic) |
| Tests skipped  | 0 |
| Tests blocked  | 66 (Chromium binary absent in this sandbox) |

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
| 5 | Material orders | PO create, merge, ETA change, approval flow | planned |
| 6 | Permissions (deep) | per-role create/update/delete action gating, not just sidebar visibility | planned |
| 7 | AI Calling | queue enqueue, outcome processing, opt-out, scheduling constraints | planned |
| 8 | Lead automation | intake parsing, duplicate detection, auto-assignment routing | planned |
| 9 | Failure handling | 429 on writes, network errors, partial saves, concurrency | planned |
| 10 | Customer portal / public quote / contract signing | public-facing flows | planned |

**Principle:** every batch is statically verified against real source selectors
before being marked done. Count is a side effect of covering real workflows, not
the goal.