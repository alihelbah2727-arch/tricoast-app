# TriCoast OS — Playwright Regression Coverage Matrix

Audit date: 2026-11-07 · Baseline: **142 mocked tests / 24 spec files** (verified with
`npx playwright test --config playwright.traffic.config.js --list`).
Target: **≥ 500 meaningful mocked tests**, reached through batches P1–P14.

## Execution reality (read this before trusting any count)

| Fact | Detail |
|------|--------|
| Collection | Works. `--list` parses every spec in the CI allow-list. |
| Local execution | **BLOCKED.** `npx playwright install chromium` is refused by the sandbox ("Installing browser binaries is not allowed"), so every run dies at `browserType.launch: Executable doesn't exist`. |
| CI execution | The GitHub regression workflow is the only place a browser exists. A green CI run is the only proof a spec passes. |
| Consequence | New tests in this programme are reported as **collected, NOT RUN** until CI executes them. Nothing in this document claims a pass without a browser verdict. |
| Hermeticity | `tests/e2e/lib/mockApp.mjs` answers every `/api/` call in memory and aborts any non-localhost host, so no spec can read or write a production record. Payments, signatures, email and calls are mocked responses only — this is **mocked UI coverage, not backend/security integration coverage**. The separate `tests/integration/*.live.spec.js` suite (operator-run) is what exercises the real backend. |

## What the suite can and cannot prove

- **Can prove:** a screen renders the right computed values from given records; a user action produces exactly the intended write payload; a gate blocks a write; a role sees or does not see a control; a retry/recovery path ends in the correct state.
- **Cannot prove:** RLS enforcement on the server, transaction integrity, real Stripe/Resend/Vapi/Home Depot behaviour, PDF pixel output, or anything requiring the live database. Those are integration-suite or manual items.
- **Therefore** every security-shaped assertion here is about *UI exposure*, never about server authorization. It is labelled as such in the specs.

## Coverage by domain

Legend — Risk: **H** money/legal/persistence, **M** operational workflow, **L** presentation.
Status: **C** covered today, **P** partial, **G** gap.

### Quotes, pricing, persistence

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| Material markup (1.55), Tile Install raw cost, credits, allowances | H | C | `quote-pricing.e2e.js` (P1) |
| Service totals, optional exclusion, AFS difference | H | C | `quote-pricing.e2e.js` (P1) |
| Regional tax labels (HST/GST/PST+GST), zero-rate | H | C | `quote-pricing.e2e.js` (P1) |
| Management fee, condo charge, contingency, permit | H | C | `quote-pricing.e2e.js` (P1) |
| Admin manual total override, read-only on sold | H | C | `quote-pricing.e2e.js` (P1) |
| Totals persisted by the save PUT | H | C | `quote-pricing.e2e.js` (P1) |
| Duplicate: header reset, signatures/approval/linkage dropped | H | C | `quote-duplicate.e2e.js` (P2) |
| Duplicate: service/material/attachment copy + PO reset | H | C | `quote-duplicate.e2e.js` (P2) |
| Line-item save payload: identity, stripping, blank-row filter, managed ids | H | C | `quote-line-save.e2e.js` (P3) |
| Merge dialog: eligibility, two-quote gate, same-customer rule, request, outcome | H | C | `quote-merge.e2e.js` (P3) |
| Line ordering, sort_order, reorder persistence | M | G | **P3b** |
| Locked contract refuses a value-changing line save | H | P (`contract-value-lock` covers the panel) | **P5** |
| Merge arithmetic (source totals carried once) | H | P (unit `mergedQuoteTotals`) | **P3b** |
| Duplicate prevention on new quote for the same lead | H | G | **P3b** |
| Template load / save-template round trip | M | G | **P3b** |
| CSV export contents | M | G | **P3b** |

### AFS / add-ons / contracts / approvals

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| AFS entry points, deep link, configurator open | H | C (`afs-configurator`) | — |
| AFS contract pricing visibility toggle | H | C (`afs-contract-preview`) | — |
| Contract value lock, mismatch review, admin lock | H | C (`contract-value-lock`) | — |
| AFS adjustment direction, original baseline, removals, save payload | H | C | `afs-adjustments.e2e.js` (P4) |
| AFS trade-scope credit routed to the original trade price | H | C | `afs-trade-credits.e2e.js` (P4b) |
| AFS cancellation: role gate, confirmation, payload, refusal, post-cancel state | H | C | `afs-cancellation-alerts.e2e.js` (P4c) |
| AFS alert card: scoping, labels, acknowledge, dismiss, job link, acknowledge-all | M | C | `afs-cancellation-alerts.e2e.js` (P4c) |
| AFS alert is written to PM/scheduling/assigned subcontractor, never the actor | M | P (unit `afsAlerts`) | send side is backend, not UI |
| A cancelled change order excluded from the parent job's rolled-up total | H | G | **P11** (needs `afsRollup`) |
| Contract send gate (unsigned cannot be sent; undo send) | H | G | **P5** |
| Customer signature flow and the sold gate requiring images | H | P (`public-flows`) | **P5** |
| Custom line item approval (submit → approve/reject) | H | P (`permissions-deep`) | **P5** |
| Approvals queue decisions persisting approval_status | H | P | **P5** |

### Leads, allocation, automation, AI calling, calendar

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| Lead list/search/empty state | M | C (`leads-crm`) | — |
| Intake (Outlook poll, parsed-only filter) | H | P (`lead-automation`) | **P6** |
| Lead type mapping and intake controls (enabled/paused/overrides) | H | G (unit only) | **P6** |
| Round-robin/capacity assignment, reassignment, claim | H | G | **P6** |
| Duplicate client detection and merge/link | H | P (`admin-dashboard` duplicates) | **P6** |
| Bulk import mapping and validation | H | G | **P6** |
| Status auto-progress, stale reminders | M | G | **P7** |
| AI call queue: enqueue/cancel/retry/no-call/opt-out | H | C (`ai-calling`) | **P7** (depth: outcomes, attempts, ordering) |
| AI call outcome → lead status, callback booking | H | G | **P7** |
| Site-visit calendar, month/week/day/list | M | C (`master-calendar`) | **P8** |
| Visit rescheduling, conflicts, availability blocks | M | G | **P8** |
| Delivery/start-date capture unlocking job start | M | G | **P8** |

### Purchasing, POs, materials, deliveries, returns

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| Material order edit/save, ETA change | H | P (`material-orders`) | **P9** |
| PO generate/send gate and audit log | H | G | **P9** |
| PO merge (same customer only) | H | P | **P9** |
| Material request → line item creation | M | G | **P9** |
| Received / not-received with reasons and photos | H | G | **P9** |
| Returns and credits applied to the job | H | G | **P9** |
| Rough materials: generate, approve, delta on scope change | H | P (unit) | **P9** |
| Vendor/installer compliance blocks assignment | H | G | **P13** |

### Finance, payments, commissions, reporting

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| Payment milestones and verification | H | P (`payment-*`) | **P10** |
| Commission calculation, slabs, paid state, deductions | H | P (unit) | **P10** |
| Subcontractor payables/payouts and statements | H | G | **P10** |
| Finance job search folding add-ons into parents | H | G | **P10/P11** |
| Reporting overview tiles and drill-downs | H | G | **P11** |
| Parent + add-on consolidation across hubs | H | P (unit `jobAfsRollup`) | **P11** |
| Exports (Excel/CSV) totals | M | G | **P11** |

### Scheduling, PM, portals, HR, compliance

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| Scheduling tree filters, briefing, archive | M | G | **P12** |
| Trade scope send + version chips | H | G | **P12** |
| PM hub jobs, rough materials approval, escalations | M | G | **P12** |
| Contractor portal job accept, work log, invoices | M | P (`subcontractor-portal`) | **P13** |
| Customer public quote/contract/signing | H | P (`public-flows`) | **P13** |
| HR documents, leave coverage, badge/credential expiry | M | G | **P13** |

### Cross-cutting: roles, validation, failures, concurrency, isolation

| Workflow | Risk | Status | Where / planned |
|----------|------|--------|-----------------|
| Role → route/nav exposure matrix (all 10 roles) | H | P (`role-access`, `permissions-deep`) | **P14** |
| Validation gates block writes with no partial save | H | P (`quote-builder-save-gate`) | **P14** |
| 429/409/500 handling, retry, no duplicate write | H | C (`failure-handling`, `traffic-resilience`) | **P14** |
| In-flight mutex, double-click, concurrent edit conflict | H | P | **P14** |
| Data isolation between records/users (mocked) | H | P | **P14** |
| Empty/loading/error states per page | L | P | **P14** |

## Batch plan to ≥ 500

| Batch | Scope | New tests | Running total |
|-------|-------|-----------|---------------|
| P1 ✅ | Quote pricing, tax, fees, override, save payload | 24 | 166 |
| P2 ✅ | Quote duplication and its reset rules | 13 | 179 |
| P3 ✅ | Line save payload, managed ids, merge gating | 25 | 204 |
| P3b | Line ordering, templates, duplicate guard, CSV export | 30 | 234 |
| P4 ✅ | AFS adjustment direction, original baseline, credits, save payload | 17 | 221 |
| P4b ✅ | AFS trade-scope credit routed to the original trade price | 15 | 236 |
| P4c ✅ | AFS cancellation and AFS change alerts | 20 | 256 |
| P5 | Contracts, signature gates, approvals, sends | 30 | 286 |
| P6 | Leads intake, mapping, allocation, dedupe, bulk import | 35 | 321 |
| P7 | Lead automation + AI calling depth | 30 | 351 |
| P8 | Calendar, site visits, delivery/start gates | 30 | 381 |
| P9 | Purchasing, POs, materials, deliveries, returns | 40 | 421 |
| P10 | Finance: payments, commissions, payables, payouts | 40 | 461 |
| P11 | Reporting overview + parent/add-on consolidation | 30 | 491 |
| P12 | Scheduling hub + PM hub | 30 | 521 |
| P13 | Portals, HR, compliance | 30 | 551 |
| P14 | Roles, validation, failures, retries, concurrency, isolation | 35 | 586 |

Batches P3b and P5–P14 are planned, not written. Nothing above is counted until the spec
exists **and** `--list` collects it from the CI config. Every ✅ batch above is
**collected, not yet run in a browser** — the builder sandbox cannot launch Chromium
(its shared libraries need a system package install the sandbox blocks), so the first
real verdict for P1–P4c comes from the CI run on this push.

## Rules every new batch follows

1. **Behaviour, not pixels.** Each test asserts a persisted payload, a computed
   money value, a gate refusal, or a role-visible control. No test asserts only
   that a heading exists.
2. **Deterministic.** Fixtures carry fixed ids and fixed dates; nothing reads
   `Date.now()` for an expected value. Where the app stamps "today", the test
   asserts the ISO shape and that it *changed*, never a literal date.
3. **Isolated.** Each test seeds its own dataset through `mockApp`; no test
   depends on another's writes or ordering.
4. **Hermetic.** All entity traffic is in-memory; every non-localhost host is
   aborted; payments, signatures, email and calls are mocked responses.
5. **Honest status.** A spec that has never run in CI is listed as *collected,
   NOT RUN*. A failure is fixed by correcting code or the test's expectation of
   *real* behaviour — never by loosening an assertion.
6. **Registered.** Every new spec is added to the `playwright.traffic.config.js`
   allow-list in the same batch and verified with `--list`.