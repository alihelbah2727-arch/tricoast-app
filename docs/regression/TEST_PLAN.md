# Regression Test Plan — Leads & Intake, Finance & Reporting, AFS & Quotes

Status: **new unit suites green** (62 tests in 6 files). Two pre-existing red
tests elsewhere in the unit suite are listed at the bottom; neither is in these
three areas and neither was touched by this work.

## What runs where

| Layer | Command | Scope |
|-------|---------|-------|
| Unit (Vitest) | `npx vitest run` | Pure logic, shared modules, calculations |
| Unit, one area | `npx vitest run tests/<file>.test.js` | Fast feedback while changing one module |
| Browser (Playwright) | `npx playwright test --config playwright.traffic.config.js` | Mocked UI flows — see `tests/e2e/COVERAGE.md` |
| Live integration | `npx playwright test --config playwright.integration.config.js` | Operator-run only, never in CI |

Unit tests import the same modules the app imports, so they cost nothing at
runtime and never touch a record, an entity, or an external service.

## Coverage map — AFS & Quotes

| Scenario | Test file | What it pins |
|----------|-----------|--------------|
| An AFS change order is classified as AFS, not as a plain add-on or credit | `tests/jobAfsRollup.test.js` | `getAddOnType` / `isAfsQuote` — the classification every hub and count depends on |
| AFS changes group under the job they were raised against | `tests/jobAfsRollup.test.js` | An AFS quote with no parent, or a non-AFS add-on, is never filed under a parent |
| A job's contract value carries its AFS changes | `tests/jobAfsRollup.test.js` | `afsRollup` count, AFS total, contract total; empty and missing-amount cases |
| Commission on a change order is reported on the parent job, once | `tests/commissionRollup.test.js` | Parent = own commission + add-on commission; add-on row = 0; no double count |
| A nested add-on resolves to the root job; an orphan add-on still earns | `tests/commissionRollup.test.js` | Parent-chain walk, cycle guard, orphan kept standing |
| Commission rate: stored amount, rate fallback, Tub-to-Shower flat floor | `tests/commissionRollup.test.js` | `resolveOwnCommission` rules |
| AFS contract shows removals, then additions, then adjustments | `tests/afsChangeRows.test.js` | `afsSortChangeRows`, row colours, stable order, input not mutated |
| Customer-facing AFS wording never says "after signing" | `tests/afsChangeRows.test.js` | `stripAfterSigning` |
| AFS change description splits into note, SKU and material | `tests/afsChangeRows.test.js` | `splitAfsLineDescription`, `n/a` SKU treated as empty |
| A merged quote is worth its own lines, plus source-only fees once | `tests/mergedQuoteTotals.test.js` | `pickMergedTotals` fallback, carry-over, no double count, no NaN |

Related existing AFS coverage: `tests/afsTradePricing.test.js` (trade deltas),
`tests/afsScope.test.js` (trade scope documents), `tests/roughMaterialsAfs.test.js`
(AFS changes in rough materials), `tests/afsAlerts.test.js` (AFS notifications),
`tests/contractLock.test.js` + `tests/contractLockReconciliation.test.js`
(contract value lock), `tests/kpiConsistency.test.js` (which now also pins
`foldAfsAddOnsIntoParents` — a sold AFS add-on is folded into its parent, never
counted as its own job).

## Coverage map — Finance & Reporting

| Scenario | Test file | What it pins |
|----------|-----------|--------------|
| Payments report matches the rows on screen | `tests/financeReporting.test.js` | Row mapping, status/aging labels, "—" placeholders blanked |
| Totals line adds up across every money column | `tests/financeReporting.test.js` | Sums, money rounded to cents, no totals line for an empty report |
| Reports are self-describing after export | `tests/financeReporting.test.js` | `buildPaymentFilterSummary` labels and recorded filters |
| Sold-job KPIs agree on every dashboard | `tests/kpiConsistency.test.js` | Sold statuses, period date chain, archived/deleted exclusion, dedupe, AFS folding |
| Commission calculation and slab rules | `tests/commissionCalcShared.test.js`, `tests/commissionRule.test.js` | Backend commission maths |
| Material cost and markup | `tests/materialCostCalc.test.js` | Allowance vs retail cost |

## Coverage map — Leads & Intake

| Scenario | Test file | What it pins |
|----------|-----------|--------------|
| A renovation type maps to exactly one canonical Lead Type | `tests/leadTypeIntake.test.js` | `deriveLeadTypeFromRenovation`, unknown → null |
| The Lead Type is recognised from either payload field | `tests/leadTypeIntake.test.js` | `deriveCanonicalLeadType`, "Renos for Realtors", renovation type in `lead_type` |
| Only enabled Lead Types enter intake | `tests/leadTypeIntake.test.js` | Global allow-list |
| A store override wins for that store only | `tests/leadTypeIntake.test.js` | Override enables a paused type; override pauses an enabled type; other stores unaffected |
| Intake fails open when controls cannot be read | `tests/leadTypeIntake.test.js` | No lead is lost to an unreadable control table |
| Duplicate client detection, address variants, nearest store routing | `tests/duplicateClientMatch.test.js`, `tests/addressVariants.test.js`, `tests/metaNearestStoreAssign.test.js` | Assignment and duplicate rules |
| Lead type mapping and Meta lead import shape | `tests/leadTypeMapper.test.js`, `tests/metaLeadImport.test.mjs` | See known red tests below |

## Deliberately not covered by unit tests (needs staging or manual run)

These paths call live services or a live database, so they stay out of the unit
suite by design:

1. **Parsed Outlook lead email → lead created** — requires a real mailbox
   message; verify on staging with one real forwarded lead, confirming the lead
   number, store, rep assignment and the intake log row.
2. **Home Depot lead intake (JSON and XML)** and `hdSfiStatus` / `hdSfiOrderOutbound`
   callbacks — operator-run only; verify a paused Lead Type is held out and an
   enabled one creates a lead.
3. **AFS contract PDF and scope PDF rendering** — browser-rendered documents;
   covered by the mocked Playwright specs `afs-contract-preview.e2e.js`,
   `afs-configurator.e2e.js`; final sign-off is a visual check of one contract
   with pricing visible and one with `afs_pricing_visible` off.
4. **Subcontractor payables statement / payout email** — needs a real send;
   verify on staging that totals match `getSubcontractorPayables` and the emailed
   statement agrees with the Finance Hub balance.
5. **Stripe payment verification** — verify one test-mode payment marks P1 and
   populates commission.

## Known red tests in the unit suite (pre-existing, outside these three areas)

- `tests/backupPlan.test.js` — fails because the backup plan has no entry for
  newer entities (`AppSessionVersion`, `RestoreDrill`). The fix is to add them to
  the plan or the exclusion list in `base44/shared/backupPlan.ts`; it was left
  alone here because it changes backup behaviour, not test coverage.
- `tests/metaLeadImport.test.mjs` — reports "No test suite found": the file holds
  no `describe`/`it` block (it was written as a script). Either give it real
  cases or rename it out of the unit glob.

## Adding a scenario

1. Prefer testing a **pure module** (`src/lib/*`, `base44/shared/*`) — no mocks,
   no network.
2. Name the test after the behaviour a user would notice, not the function.
3. Mock `base44` with a plain object (`{ asServiceRole: { entities: { …: { list: async () => rows } } } }`)
   exactly as `tests/leadTypeIntake.test.js` does — never the SDK, never a URL.
4. Run `npx vitest run tests/<file>.test.js` before committing.