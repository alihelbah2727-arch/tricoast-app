# Live-backend integration suite

The four checks in `quote-load.live.spec.js` are the **live-backend counterpart**
of the hermetic `tests/e2e/quote-load.e2e.js` spec. They drive the real app, a
real signed-in session and a real saved quote.

| Suite | Config | Tests | Scope | Runs in CI? |
|-------|--------|-------|-------|-------------|
| Mocked regression | `playwright.traffic.config.js` | **129 in 21 files** | `tests/e2e/*.e2e.js`, every `/api/` call answered in memory | Yes — every PR and every push to `main` (reports separately; deployment is **not** gated on it) |
| Live integration | `playwright.integration.config.js` | **4 in 1 file** | `tests/integration/*.live.spec.js`, real network | **No** — opt-in, operator-run only |

`playwright.config.js` (the default) collects `tests/e2e/**/*.e2e.js` only, and the
traffic config uses an explicit allow-list, so the integration suite can never be
pulled into a mocked run.

## Required environment variables

All four are required. When any is absent the suite skips every test and prints why.

| Variable | What it must be |
|----------|-----------------|
| `PLAYWRIGHT_BASE_URL` | URL of a **non-production** environment backed by non-production data (a staging clone, a preview deployment, or a dedicated QA environment). |
| `PLAYWRIGHT_STORAGE_STATE` | Path to a Playwright storage-state JSON containing a **signed-in session** for that environment. |
| `QUOTE_ID` | Id of a **dedicated test quote** that already exists in that environment — saved, with a customer name/email and at least one service line item. Never a real customer's live job. |
| `PLAYWRIGHT_TEST_ENV_APPROVED` | The **hostname** of that environment, entered by a person who has confirmed it is backed by non-production data. Must equal the host in `PLAYWRIGHT_BASE_URL`. |

## Guards (all three must pass)

1. **Production hosts are refused outright** — `tricoast-os.base44.app`,
   `tricoast-os.com`, `www.tricoast-os.com`, **`mirror.tricoast-os.com`**, plus
   anything under `.tricoast-os.com` or `.base44.app`. The mirror is a different
   hostname but runs on the **same production Base44 backend**, so it is treated
   as production.
2. **Explicit per-run approval** — the host under test must match
   `PLAYWRIGHT_TEST_ENV_APPROVED` exactly. A hostname by itself says nothing
   about which database sits behind it, which is why the check is not
   hostname-only: the operator has to name the approved environment for each run.
3. **A signed-in session and a dedicated test quote** must be supplied. Without
   them the suite skips instead of guessing.

Approval is a human assertion, not something the suite can verify: setting
`PLAYWRIGHT_TEST_ENV_APPROVED` claims "this environment is backed by
non-production data". Do not set it for a mirror, a preview pointed at the
production backend, or any host whose data provenance is unknown.

## Reporting semantics (read this before quoting results)

- A **skip** is only ever reported as skipped when the runner actually prints it
  (`4 skipped`). The skip is raised before any browser is launched, so it is
  observable even without a browser installed.
- If no runner output exists for an environment, the correct status is
  **NOT RUN** — not "passed" and not "failed".
- A browser-launch failure (`Executable doesn't exist`) is an environment problem,
  never a test-body failure and never evidence about the app.

## Creating the session file

```bash
# sign in by hand against the target environment, then save the state
npx playwright codegen --save-storage=integration-auth.json <PLAYWRIGHT_BASE_URL>
```

`integration-auth.json` holds live credentials. `.gitignore` does **not** ignore
it, so save it outside the repository (or add its path to `.gitignore` locally)
and delete it when you're done.

## Running

```bash
PLAYWRIGHT_BASE_URL=https://my-staging-url \
PLAYWRIGHT_STORAGE_STATE=./integration-auth.json \
QUOTE_ID=<test-quote-id> \
PLAYWRIGHT_TEST_ENV_APPROVED=my-staging-url \
npm run test:integration
```

Reports are written to `playwright-report-integration/` and
`playwright-integration-results.json`.

## What it proves that the mocked suite cannot

The mocked suite proves the client-side load/re-read logic deterministically.
Only this suite proves it against the real entity gateway, the real session
middleware and the real record shape — i.e. that a quote cached as an empty
result by another screen really does recover on the live platform.

## Known issue this suite does not settle

On the poisoned-cache path the screen can show **"Quote not found" briefly**
before the re-read lands, because the cached query is already in a "fetched"
state. This is a **suspected, unverified UI issue**: it has not been reproduced
and measured on a running browser. The hermetic spec asserts **eventual
recovery** (a re-read happens in-app and the saved values render), not the
absence of that flash. Treat the flash as open until a browser run confirms or
rules it out.

## Why it is not in CI

It needs a non-production environment plus a stored session secret, so it is kept
out of CI on purpose: a missing session must never block a release, and a live
suite must never be able to point at production by accident. If it is added,
run it as a separate, non-blocking job that is skipped unless the environment
secrets exist — and keep the approval variable out of repository secrets so each
run still names the environment it targets.