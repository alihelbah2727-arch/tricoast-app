# Phase 2 — Playwright + Vitest Regression Gate

> **Current state: the deploy gate has been removed.** `docs/ci/deploy-ec2.workflow.yml`
> no longer contains a `regression` job or a `needs: regression` dependency, so pushes
> to `main` deploy without waiting for Vitest or Playwright. The suites still run
> independently via `regression.yml` (pull_request, push to main) so failures stay
> visible. The gate description below documents the earlier Phase 2 behaviour and is
> kept for history. Remember to copy the updated `deploy-ec2.workflow.yml` into
> `.github/workflows/` in the repo, since Base44 cannot write those files.

Automated regression protection for TriCoast OS. Two fully-isolated suites run
in CI and gate every EC2 deployment:

- **Playwright** — 18 mocked browser tests across 5 spec files.
- **Vitest** — 236 unit tests across 18 files.

Both suites must pass (254 tests total) before any deploy starts.

## Why these files live here

Base44's GitHub sync app does **not** have permission to write under
`.github/workflows/`. Those workflow files are maintained directly in the
GitHub repository. This folder holds the exact, ready-to-copy workflow YAML so
it stays version-controlled with the app source.

## One-time setup (commit directly to GitHub, outside Base44 sync)

1. Copy the two workflow files into `.github/workflows/` in the repo:
   ```bash
   git checkout main
   git pull
   cp docs/ci/regression.workflow.yml      .github/workflows/regression.yml
   cp docs/ci/deploy-ec2.workflow.yml      .github/workflows/deploy-ec2.yml
   git add .github/workflows/regression.yml .github/workflows/deploy-ec2.yml
   git commit -m "ci: gate EC2 deploy on Playwright + Vitest regression (Phase 2)"
   git push origin main
   ```
2. Keep `docs/ci/` in sync whenever the workflows change — these are the source
   of truth that gets copied into `.github/workflows/`.

## What the gate does

`regression.yml` runs on **pull_request**, **push to main**, and as a
**reusable workflow** (`workflow_call`). It has two parallel jobs:

### 1. `regression` — Playwright (18 tests)
- Checks out the commit, `npm ci`, `npm run build`, installs Playwright
  Chromium, and runs `npx playwright test --config playwright.traffic.config.js`.
- The config's `testMatch` allow-list runs all 5 spec files:
  `traffic-resilience.e2e.js`, `quote-builder-persistence.e2e.js`,
  `role-access.e2e.js`, `lifecycle-ui.e2e.js`, `subcontractor-portal.e2e.js`
  (18 tests total).
- The suite serves the real build from `http://127.0.0.1:4174` via
  `tests/e2e/serveTrafficBuild.mjs` and mocks every `/api/` call with
  `page.route`, aborting any non-localhost host. It can never reach a
  production Base44 record.
- On failure it uploads the Playwright HTML report and the `test-results`
  folder (screenshots + traces) as build artifacts for 14 days.

### 2. `unit-tests` — Vitest (236 tests)
- Checks out the commit, `npm ci`, and runs `npx vitest run`.
- Pure logic tests (commission calc, contract lock, lifecycle, KPI
  consistency, retry/backoff, undo-send, backup plan, etc.) with no network
  access. They never touch the Base44 database.

`deploy-ec2.yml` calls `regression.yml` as a reusable workflow
(`needs: regression`). A reusable workflow only reports success when **every**
job in it passes, so the deploy is gated on both suites with no extra wiring.

## Why no deploy path can bypass the gate

- **Push to main**: `deploy` has `needs: regression`. GitHub will not start the
  deploy job until the called regression workflow succeeds for that same
  commit — meaning both the Playwright and Vitest jobs passed. The regression
  run is pinned to the exact SHA by the reusable workflow call.
- **Manual `workflow_dispatch`**: the same `needs: regression` runs first for
  the dispatched SHA, so a manual trigger cannot skip the tests.
- **No other workflow** deploys to EC2, so there is no alternative path.

## Why the tests cannot write to production

- **Playwright**: `tests/e2e/lib/mockApp.mjs` installs a `page.route('**/*')`
  handler that `route.abort()`s any request whose hostname is not `127.0.0.1`
  or `localhost`, and fulfills every `/api/` call from in-memory fixtures. No
  request can leave the test runner, so no production record is read or
  written. No signed-in session or secret is required.
- **Vitest**: the unit suite imports shared modules directly and runs them
  against synthetic inputs. There is no SDK client and no network call, so it
  has no path to the Base44 database.

## What is NOT gated by this change

- **Base44 production publishing** (the platform's own publish) is a separate,
  platform-controlled path. It is **not** gated by these GitHub workflows. Do
  not assume it is — it would need independent verification on the Base44 side.
- The **authenticated `quote-load` suite** is intentionally not run in CI. It
  needs a signed-in session and there is no isolated staging backend, so
  running it would risk writing to production data. It stays a local/manual
  suite until a true staging backend exists.

## Branch protection (requires GitHub repo settings)

The `needs: regression` dependency already blocks a *failed* run from
deploying. To also block **merging a PR** while regression is failing, add the
checks as required status checks:

- Repo → Settings → Branches → branch protection rule for `main` (or a
  ruleset) → **Require status checks to pass before merging** → add both:
  - `Playwright regression (18 tests)` (the job name in `regression.yml`)
  - `Vitest unit suite (236 tests)` (the job name in `regression.yml`)
- This is a GitHub-side configuration step; it cannot be applied from the app
  source. Without it, a failing PR regression shows red but can still be
  merged by an admin (the deploy gate still catches it afterwards).

## Phase 3 — GitHub Actions results auto-imported into the QA Dashboard

After each regression run, the workflow POSTs the Playwright and Vitest JSON
reports to a backend function, so individual test results (not just pass/fail)
land beside manual runs in the QA Dashboard and the Release Gate re-evaluates
automatically.

### The import endpoint

`POST https://tricoast-os.base44.app/functions/importRegressionResults`

- Auth: `Authorization: Bearer <QA_REGRESSION_IMPORT_TOKEN>` — a shared secret.
  Set it once as an app secret (Dashboard → Secrets) and mirror the identical
  value as a GitHub Actions **repository secret** named
  `QA_REGRESSION_IMPORT_TOKEN`. No GitHub token and no Base44 API key are sent
  or exposed; the function never reads or writes production customer records.
- Body: the raw JSON report (`--data @playwright-results.json` /
  `--data @vitest-results.json`), with the run context in query params
  (`source`, `run_id`, `run_number`, `commit_sha`, `branch`, `trigger_event`,
  `run_url`). A JSON-envelope body `{source, run_id, …, report}` is also accepted.

### What it stores

Each row in `QARegressionResult` carries: test name, suite, spec file, pass/fail
status, duration, the commit SHA it ran on, the GitHub Actions run id/number/url,
and the first line of any failure. Rows are linked to a `QATestCase` when its
`automation_spec` matches the spec file.

### Idempotency (retries and reruns)

The batch id is `<source>-<github_run_id>`. A retry or rerun of the same workflow
run reuses it, so the import deletes the previous rows for that batch and writes
the fresh ones — never a duplicate. Different runs get their own batch.

### Stale-result prevention

Regression rows are tagged with `commit_sha`. The Release Gate only counts
Playwright/Vitest results whose `commit_sha` equals the release's linked commit,
so a newer release can never be approved by results from an older commit. If no
run exists for the current commit, the criterion blocks.

### Release Gate criteria

The gate now has **two** blocking regression criteria, shown separately:

- `playwright_regression` — all required Playwright tests pass for the release's commit.
- `vitest_regression` — all required Vitest unit tests pass for the release's commit.

After a successful import, the function re-evaluates every `QARelease` linked to
that commit, so the gate status updates without a manual refresh. The existing
deploy gate (`deploy-ec2.yml` → `needs: regression`) is unchanged — Phase 3 only
adds reporting steps, it does not alter what blocks a deploy.

### Separate pass rates

The QA Dashboard Regression and Overview tabs show Playwright and Vitest pass
rates separately, each with its own run timestamp and commit. The Release Gate
evidence panel shows both suites.

### Manual configuration required (GitHub side)

1. Add the repository secret `QA_REGRESSION_IMPORT_TOKEN` with the same value as
   the app secret (Settings → Secrets and variables → Actions → New repository
   secret). This single secret is read by both the standalone regression
   workflow (pull_request / push triggers, where repo secrets are auto-available)
   and the reusable call from `deploy-ec2.yml`.
2. Copy **both** updated workflows into the repo — the regression workflow AND the
   deploy workflow, because `deploy-ec2.yml` must now pass the secret to the
   reusable call:
   ```bash
   cp docs/ci/regression.workflow.yml .github/workflows/regression.yml
   cp docs/ci/deploy-ec2.workflow.yml   .github/workflows/deploy-ec2.yml
   git add .github/workflows/regression.yml .github/workflows/deploy-ec2.yml
   git commit -m "ci: pass QA import token to reusable regression; non-blocking reporting (Phase 3)"
   git push
   ```
3. No additional GitHub permissions are needed — the workflow only needs the
   default `contents: read` (already set) and the one secret. It does not use
   the GitHub connector; the connector stays available for the Release Gate's
   commit lookup.

### Why the reusable workflow needs the secret passed explicitly

A workflow invoked with `workflow_call` does **not** inherit the caller's
secrets. Before this fix, `deploy-ec2.yml` called `regression.yml` without
passing `QA_REGRESSION_IMPORT_TOKEN`, so the token was empty inside the reusable
run and both "Post results to QA Dashboard" steps failed with HTTP 401 — even
though every test passed. The standalone regression workflow (run directly on
`push`) had the secret and reported fine for the same commit.

The fix has two parts:
- `regression.yml` declares `QA_REGRESSION_IMPORT_TOKEN` as a **required
  `workflow_call` secret**.
- `deploy-ec2.yml` passes it explicitly with `secrets:` on the reusable call.

If the token is ever empty in any context, the reporting step emits a
`no_token` warning instead of sending an empty Authorization header, so the
cause is obvious rather than a generic 401.

### Reporting failures vs test failures

Only the **test** steps (`Run Playwright regression`, `Run Vitest unit suite`)
decide each job's conclusion, so an actual test failure always blocks the
deploy (the reusable workflow only reports success when both jobs pass). The
**reporting** (POST) steps are `continue-on-error` and always exit 0, so a
reporting failure never blocks a green deploy — but it is never silent either:
it prints the HTTP status code, the curl exit code, and the first 20 lines of
the response body, and emits a `::warning::` annotation, plus a per-job
"reporting status" step that prints both the test outcome and the import
status. This keeps strict regression enforcement (test failures block) while
distinguishing reporting failures clearly.

### Pull requests cannot deploy

`deploy-ec2.yml` only triggers on `push: branches: [main]` and manual
`workflow_dispatch` — it has no `pull_request` trigger, so a PR can never start
the EC2 deploy job. The regression workflow still runs on `pull_request` for
status feedback, but that path has no deploy step.

### Tokens are never exposed in logs

The import token is referenced only inside the `Authorization` header via the
`$QA_TOKEN` env var; it is never echoed, and the curl calls avoid `-v`/`-i` (and
`set -x`) so request headers never appear in the logs. Only the HTTP status,
curl exit code and the JSON response body (which contains no secrets) are
printed.

### Verifying the integration

After the next regression run, open the QA Dashboard → Regression tab: the
Playwright and Vitest latest-run panels populate with individual test rows,
each showing the commit and a link to the GitHub Actions run. The Overview tab
shows both pass rates, and the Release Gate criteria reflect the fresh results.
A real GitHub Actions run is the end-to-end confirmation; locally you can
exercise the same code path with `npm run build && npx playwright test` /
`npx vitest run` and the manual paste importer.

## Verifying the gate locally

```bash
# Playwright (18 tests) — requires the build first
npm run build
npx playwright test --config playwright.traffic.config.js

# Vitest (236 tests) — no build needed
npx vitest run
```

A non-zero exit from either suite makes the `regression` workflow fail, which
skips the `deploy` job.