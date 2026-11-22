# TriCoast OS entity-read traffic remediation — 23 October 2026

## Delivery status
Implemented directly on main in **Tri Coast OS**, app ID 69ebcaa8425be0da00726f40.
Source changes auto-commit in Base44. Frontend publication to the live domain is not verified; the available connector does not expose a Publish operation. Backend resource files auto-sync according to the Base44 sandbox workflow. No production load test or live production write fixture was run.

## Causes and fixes
- CustomerSection downloaded up to 500 customers on quote open and filtered rep ownership locally. It now reads only when the picker opens, searches names on the server, limits each search to 50 matches, and sends ownership conditions to the server. The selected customer's saved contact details remain available without that list.
- Quote.get failures triggered a broad sales-rep quote fallback, and the query retried on top of the entity gateway. The fallback and stacked retries are removed. The gateway owns deduplication, a shared browser cooldown, advisory-aware jittered retries, a 120-second recovery budget, identity isolation, and priority for queued Quote.get reads.
- Previous-key placeholder data and retained editor state could expose a previous quote during navigation. The builder remounts by quote ID, no longer uses previous-key placeholders, checks record IDs, and scopes linked-lead caching. Auth cache isolation includes role, region and permission scope.
- The service editor fetched a broad catalog plus a second renovation query. It now pages through matching renovation/universal rows and dependency targets. A closed catalog dialog was also fetching up to 10,000 catalog rows; it now waits until opened. Preview catalog reads target the saved services.
- Communication, version history and activity tabs used to fetch before being opened. Heavy content now mounts on demand. The inbound badge uses a server-side count after the viewer's last-seen time, preserving the actual count without reading email bodies. Unread reply polling is removed; realtime invalidation remains available.
- Single-page related-record reads could stop at the SDK default. Required service/material/scope/report/attachment records now use complete cursor paging. A safety ceiling fails visibly rather than returning partial detail data. Saving is blocked until required reads succeed. Shared cache keys store raw rows; preview-only filtering uses query select.
- StoreCatalog reads now share a raw cache, with display normalization confined to select. Linked Lead reads reuse a scoped cache rather than an uncancelled effect on each revisit.
- Finance summary badges now use server counts for unsigned sold contracts, overdue sold jobs and compliance. Embedded pulse/briefing cards share counts and the canonical complete sold-job cache. Finance contract and Sales Manager reports are read for relevant quote IDs rather than a newest-N slice. Home approvals use a count and load drilldown rows only when opened.
- Quotes uses 50-record cursor pages, server search across supported quote fields, server contract/private/date filters and explicit server sorting. It retains the existing report-derived archive presentation and add-on folding.
- Known-ID realtime events target the affected quote's detail query keys instead of refetching another open quote's details. Aggregate/list queries are still invalidated when relevant.
- Scheduled bulk work pauses outside 02:00–07:00 America/Toronto. Backup exports check the window between pages and pace normal pages at 1,000 ms instead of 120 ms. Manual admin exports remain explicit operations.
- Failed autosaves no longer retry a potentially partially executed write automatically. Edits and the error remain on screen. The SDK write path remains outside the read gateway.

## Verified SDK capabilities
Inspected the installed SDK implementation and types: get, filter, cursor list/filter, count, aggregate and field selection exist. Count returns a number; aggregate returns rows and a truncated flag. No invented aggregation endpoint was added.
Field selection alone has **not** been demonstrated to reduce Base44's metered pre-permission database reads. No MB-saving claim is based on response bytes.

## Quote-open trace
The mocked cold app+quote load included 25 entity requests. This includes the app shell, not just the selected quote. Entity reads observed:
- AppSettings (session timeouts; renovation/tax settings), Notification (shell and quote unread state/count), QASettings, WhatsNewFeature and ScheduledEmail.
- ServiceDescriptionPreference, CommissionSlab and Employee (rep configuration).
- Quote.get for the selected ID, ContractValueLock, child Quote records filtered by parent ID and linked Lead.get.
- Complete ServiceLineItem, MaterialLineItem, QuoteReport, ScopeLineItem and QuoteAttachment queries filtered by quote_id.
- One shared StoreCatalog query, active ServiceDependency records, Finished Material choices and a scoped Services catalog.
- The inbound EmailLog badge query (now a count), with full communication content deferred.

Authentication/public settings and backend functions use separate SDK paths. The frontend gateway does not meter or coordinate server-function reads, other browsers, or scheduled jobs. RLS and field security are unchanged.

## Before/after evidence
| Read source | Before, from source inspection | After / evidence |
|---|---|---|
| Customer picker on quote open | list up to 500 customers | 0 customer-list requests in browser fixture |
| Closed service catalog dialog | list up to 10,000 catalog rows | 0 catalog-dialog requests in browser fixture |
| Service editor | broad list plus renovation read | complete targeted renovation/universal/dependency query |
| Quotes page | 200 rows per cursor page | 50 rows per cursor page (configured 75% smaller row bound, not a measured MB reduction) |
| Finance count badges | lists of up to 1,000/500 sold quotes; installer/vendor records | server counts with shared cache keys |
| Failed autosave | scheduled retry after 8 seconds | 1 write attempt observed past that retry boundary |
| Reopen same quote | could refetch/retain wrong placeholder state | 1 primary read across open/reopen in controlled fixture |
| Bulk export pacing | 120 ms between normal pages | 1,000 ms and overnight scheduling guard |

No trustworthy before/after production database MB measurement is available. The production 200 MB/min allowance is shared across all users and jobs. Browser request counts, configured limits and synthetic results do not prove the production budget will never be exceeded.

## Validation
- Production build completed successfully.
- Full Vitest suite: 189 passing tests, including all existing regressions.
- Controlled Playwright suite: seven cases covering open/reopen, fast switching, initial 429 automatic recovery, save once and correct 1,130.00 fixture total, lazy communication, cached data during a background 429, and no failed-autosave retry.
- Added unit cases for cross-entity cooldown, a bounded recovery deadline, quote priority, complete 1,201-row pagination, refusing incomplete data, DST-safe backup windows, canonical finance query definitions and quote-specific realtime invalidation.
- Browser fixtures intercept API traffic and block external requests; they consume no production entity-read allowance.
- Run: npm run test:traffic (install Chromium and its system dependencies first), and npx vitest run.

## Remaining high-volume reads / limits
- Detailed Sales Manager analytics still need complete Lead/Quote rows and scoped reports for joins, tables and commission/cycle calculations. These reads remain a volume hotspot; replacing all those charts with server summaries is a separate remaining optimization.
- Shared sold-job datasets still read complete active sold records where screens need drilldowns, signatures and per-job details.
- Home dashboard operational preview lists, material-order/material status views, explicit merge/catalog/CSV operations, and other hubs retain reads that can be large or capped. This work does not claim every KPI and every screen in the OS has been fully converted or audited.
- Report-derived archived-job filtering and add-on folding still happen after quote pagination. The server match count counts base query matches, not the post-filter displayed groups.
- A full nightly backup remains a full-database read. The new pacing is not a byte-based global quota reservation. Monitor whether it finishes in the overnight window and whether recovery checks pass.
- Browser cooldown coordination is per loaded browser page, not a central limiter for the entire app.
- Live publication, production-user smoke tests and Base44's actual metered MB/min after release remain unverified.

## Files changed
- .gitignore
- base44/functions/backupDatabaseToS3/entry.ts
- base44/functions/runScheduledBackup/entry.ts
- base44/shared/backupTrafficWindow.ts
- package-lock.json
- package.json
- playwright.traffic.config.js
- src/components/finance/FinancePulseMetrics.jsx
- src/components/finance/FinanceSmartSummary.jsx
- src/components/quote/AttachmentsPanel.jsx
- src/components/quote/CustomerSection.jsx
- src/components/quote/MaterialLines.jsx
- src/components/quote/ServiceCatalogDialog.jsx
- src/components/quote/ServiceLines.jsx
- src/components/ui/combobox.jsx
- src/lib/AuthContext.jsx
- src/lib/entityReadRetry.js
- src/lib/financeReadQueries.js
- src/lib/kpiFetch.js
- src/lib/realtime/entityKeyMap.js
- src/lib/realtime/syncManager.js
- src/lib/useAutoSave.js
- src/lib/useKpiQuotes.js
- src/lib/useScopedQuoteReports.js
- src/pages/Dashboard.jsx
- src/pages/FinanceDashboard.jsx
- src/pages/FinanceHub.jsx
- src/pages/QuoteBuilder.jsx
- src/pages/QuotePreview.jsx
- src/pages/QuotesDashboard.jsx
- src/pages/SalesManagerDashboard.jsx
- tests/e2e/serveTrafficBuild.mjs
- tests/e2e/traffic-resilience.e2e.js
- tests/entityTrafficHardening.test.js
- tests/realtimeSyncCoalesce.test.js
- tests/requestThrottle.test.js
