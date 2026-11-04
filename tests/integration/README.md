# Live-backend integration suite

The four checks in `quote-load.live.spec.js` are the **live-backend counterpart**
of the hermetic `tests/e2e/quote-load.e2e.js` spec. They drive the real app, a
real signed-in session and a real saved quote.

They are **not** part of the mocked regression gate:

| Suite | Config | Scope | Runs in CI? |
|-------|--------|-------|-------------|
| Mocked regression (125+ gate tests) | `playwright.traffic.config.js` | `tests/e2e/*.e2e.js`, every `/api/` call answered in memory | Yes — every PR, every push to `main`, and as the deploy gate |
| Live integration (4 tests) | `playwright.integration.config.js` | `tests/integration/*.live.spec.js`, real network | **No** — opt-in, operator-run only |

`playwright.config.js` (the default) collects `tests/e2e/**/*.e2e.js` only, and the
traffic config uses an explicit allow-list, so the integration suite can never be
pulled into a mocked run.

## Required environment variables

| Variable | Required | What it must be |
|----------|----------|-----------------|
| `PLAYWRIGHT_BASE_URL` | yes | URL of a **non-production** environment of the app (a staging clone, a preview deployment, or a dedicated QA environment). The suite refuses to run against `tricoast-os.base44.app`, `tricoast-os.com` or `www.tricoast-os.com`. |
| `PLAYWRIGHT_STORAGE_STATE` | yes | Path to a Playwright storage-state JSON containing a **signed-in session** for that environment. |
| `QUOTE_ID` | yes | Id of a **dedicated test quote** that already exists in that environment — saved, with a customer name/email and at least one service line item. Never a real customer's live job. |

When any of them is missing the suite **skips every test** and prints why. A skip
is reported as a skip — never as a pass. It also refuses to run against a
production host even if one is supplied.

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
npm run test:integration
```

Reports are written to `playwright-report-integration/` and
`playwright-integration-results.json`.

## What it proves that the mocked suite cannot

The mocked suite proves the client-side load/re-read logic deterministically.
Only this suite proves it against the real entity gateway, the real session
middleware and the real record shape — i.e. that a quote cached as an empty
result by another screen really does recover on the live platform.

## If you want it in CI later

It needs a non-production environment plus a stored session secret, so it is kept
out of the deploy gate on purpose: a missing session must never block a release,
and a live suite must never be able to point at production by accident. If it is
added, run it as a separate, non-blocking job that is skipped unless the
environment secrets exist.