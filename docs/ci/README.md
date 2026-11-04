# Automated regression for TriCoast OS (no deploy gate)

> **There is no deploy gate.** `deploy-ec2.yml` has no `needs:` on the regression
> workflow, so a push to `main` deploys without waiting for Vitest or Playwright.
> The suites still run on their own via `regression.yml` (pull_request, push to
> main) and a failure shows up there as a red check. The earlier Phase 2 gate was
> removed deliberately; do not reintroduce it.

Two fully-isolated suites run in CI and report independently:

- **Playwright** — **129 mocked browser tests across 21 files**, confirmed by
  `npx playwright test --config playwright.traffic.config.js --list`.
- **Vitest** — 353 unit tests (count as reported by the CI results file).

A separate **live-backend integration suite** exists (`tests/integration`, 4 tests
in 1 file, `playwright.integration.config.js`). It is operator-run only, is not
collected by CI, and is described in `tests/integration/README.md`.

> **Verification status: GREEN.** GitHub Actions run `41872254338` (commit
> `a87095a`, 2026-11-04) finished both jobs successfully — Playwright
> **129 passed / 0 failed** in a real browser, and the imported Vitest results
> **353 passed / 0 failed**. The QA Dashboard import accepted both.
> The builder sandbox still cannot run the browser suite at all (Chromium cannot
> be installed), so a **local** run remains an environment failure, not a signal.

### Why no regression run exists yet (verified 2026-11-04 against GitHub)

Checked through the app's GitHub connection against `tritech647/Tricoast-Os`
(private, default branch `main`):

- `.github/workflows/` in the repo contains **only `deploy-ec2.yml`**. There is no
  `regression.yml` in the repository at all.
- GitHub Actions has **4 runs in total**, every one of them
  "Deploy TriCoast OS to AWS EC2" (3 success, 1 failure on 2026-10-19). The
  `regression` workflow is not registered, so it has **never run** — its correct
  status is **NOT RUN**, not passing and not failing.
- Cause: the app's GitHub connection carries the `repo` scope only, and GitHub
  refuses OAuth-app writes under `.github/workflows/` without the `workflow`
  scope. Verified on a throwaway branch: a `PUT` to a normal path returned
  **201**, whereas a `PUT` to `.github/workflows/regression.yml` was refused
  (404); the throwaway branch was then deleted, so the repository is unchanged.

**The single action that unblocks CI:** commit this file to the repo as
`.github/workflows/regression.yml` — its content is exactly this mirror,
`docs/ci/regression.workflow.yml`, which already has every correction listed
below. Adding it to `main` triggers the workflow via `push`, and that push is the
run whose result decides whether the suite can be called green. Renaming the job
inside it also renames the status check, so update branch protection if it
references the old label.

## Pending manual edits in `.github/workflows/regression.yml`

Base44 cannot write under `.github/workflows/`, so the live file must be edited
in the repo by hand. The editable mirror `docs/ci/regression.workflow.yml`
already contains all of the corrections below.

**Required for the tests to be collected and run: NOTHING.** Collection is
defined by `playwright.traffic.config.js` `testMatch`, and the workflow's test
step (`npx playwright test --config playwright.traffic.config.js`, after
`npx playwright install --with-deps chromium`) already runs that config. The
129 mocked tests need no workflow change.

**Cosmetic only — labels and comments that currently state the opposite of what
the workflow does:**

| Line(s) | Current | Change to |
|---------|---------|-----------|
| 5–10 | "BOTH must pass before an EC2 deploy can start" and "124 tests across 20 spec files" | "They report on their own and gate NOTHING" + "129 tests across 21 spec files"; note the gate was removed on purpose |
| 18–19 | `workflow_call` "reused by deploy-ec2.yml so a deploy can only start after this gate passes" | "kept for optional manual reuse only. Nothing calls it today" |
| 30 | "only an actual test failure blocks a deploy" | "a reporting problem never fails a job — and neither does anything here block a deploy" |
| 36–38 | quote-load "intentionally NOT run here … would risk touching production data" | quote-load **is** collected (fully mocked); the live `tests/integration` suite is the separate, operator-run one; add that CI is verified green (run `41872254338`) |
| 56 | `name: Playwright regression (128 tests)` | `name: Playwright regression (129 tests, not a deploy gate)` |
| 80 | "so a test failure always blocks deploy" | "this job is not a deploy gate: deploy-ec2.yml does not depend on it" |
| 174 | "so a unit-test failure always blocks deploy" | "like the Playwright job, it gates no deployment" |

Renaming the job (line 56) also changes the status-check name, so update any
branch-protection required check that references the old label.

**Still live today:** the labels read `Playwright regression (128 tests)` and
`Vitest unit suite (339 tests)`, while the suites now run **129** and **353**
tests. The mirror carries the corrected labels (`… (129 tests, not a deploy
gate)` and `Vitest unit suite (353 tests)`); apply them in the same manual commit.

**Never do:** add `needs: regression` (or a `workflow_call` of this file) to
`deploy-ec2.yml`. That would reintroduce the gate.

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

## What the workflows do

`regression.yml` runs on **pull_request** and **push to main**. It also declares
`workflow_call`, kept only for optional manual reuse — nothing calls it, which is
why it gates no deployment. It has two parallel jobs:

### 1. `regression` — Playwright (129 tests)
- Checks out the commit, `npm ci`, `npm run build`, installs Playwright
  Chromium, and runs `npx playwright test --config playwright.traffic.config.js`.
- The config's `testMatch` allow-list runs all 21 spec files (129 tests), including
  `quote-load.e2e.js`, which is now fully mocked. Collection is defined by that
  allow-list, so adding a spec needs no workflow edit.
- The suite serves the real build from `http://127.0.0.1:4174` via
  `tests/e2e/serveTrafficBuild.mjs` and mocks every `/api/` call with
  `page.route`, aborting any non-localhost host. It can never reach a
  production Base44 record.
- On failure it uploads the Playwright HTML report and the `test-results`
  folder (screenshots + traces) as build artifacts for 14 days.

### 2. `unit-tests` — Vitest (353 tests)
- Checks out the commit, `npm ci`, and runs `npx vitest run`.
- Pure logic tests (commission calc, contract lock, lifecycle, KPI
  consistency, retry/backoff, undo-send, backup plan, etc.) with no network
  access. They never touch the Base44 database.

`deploy-ec2.yml` does **not** call `regression.yml`. Its `deploy` job has no
`needs:` and no `workflow_call`, so it starts as soon as a push to `main` lands.

## Deployment is independent of the tests

- **Push to main**: `deploy` runs immediately; the regression run starts in
  parallel and never holds it up.
- **Manual `workflow_dispatch`**: deploys immediately, with no test step.
- **A failing test run** therefore shows a red check after the deploy has
  already shipped. The suites are a signal, not a gate — by design, so a slow or
  flaky suite cannot freeze delivery.
- If a release needs a hard stop, use the QA Dashboard Release Gate (below),
  which reads the same imported results. Do not wire `needs: regression` back
  into `deploy-ec2.yml`.

## Why the tests cannot write to production

- **Playwright**: `tests/e2e/lib/mockApp.mjs` installs a `page.route('**/*')`
  handler that `route.abort()`s any request whose hostname is not `127.0.0.1`
  or `localhost`, and fulfills every `/api/` call from in-memory fixtures. No
  request can leave the test runner, so no production record is read or
  written. No signed-in session or secret is required.
- **Vitest**: the unit suite imports shared modules directly and runs them
  against synthetic inputs. There is no SDK client and no network call, so it
  has no path to the Base44 database.

## What is NOT covered in CI

- **Base44 production publishing** (the platform's own publish) is a separate,
  platform-controlled path, unrelated to these GitHub workflows.
- The **live-backend integration suite** (`tests/integration`, 4 tests) is not
  collected in CI. It needs an approved non-production environment plus a stored
  session, and it refuses production hosts — including
  `mirror.tricoast-os.com`, which runs on the production Base44 backend. See
  `tests/integration/README.md`.
- The mocked `quote-load` spec **is** in the CI suite now; it needs no session
  and no backend.

## Branch protection (requires GitHub repo settings)

Nothing gates deployment, so the only way a red regression check can stop
anything is GitHub-side branch protection. To block **merging a PR** while the
suites are failing, optionally add them as required status checks:

- Repo → Settings → Branches → branch protection rule for `main` (or a
  ruleset) → **Require status checks to pass before merging** → add both:
  - `Playwright regression (129 tests, not a deploy gate)` (job name in `regression.yml`)
  - `Vitest unit suite (339 tests)` today, `Vitest unit suite (353 tests)` once the mirror's label is committed (job name in `regression.yml`)
- Optional by design: without it a failing PR check shows red but an admin can
  still merge, and a deploy still proceeds. Branch protection is the intended
  place to add friction, not the deploy workflow.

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
that commit, so the gate status updates without a manual refresh. Note this
**Release Gate** is a QA Dashboard concept, not a deployment gate:
`deploy-ec2.yml` has no `needs:` on the regression workflow, so importing
results never changes whether a deploy is allowed to ship.

### Separate pass rates

The QA Dashboard Regression and Overview tabs show Playwright and Vitest pass
rates separately, each with its own run timestamp and commit. The Release Gate
evidence panel shows both suites.

### Manual configuration required (GitHub side)

1. Add the repository secret `QA_REGRESSION_IMPORT_TOKEN` with the same value as
   the app secret (Settings → Secrets and variables → Actions → New repository
   secret). The standalone regression workflow (pull_request / push triggers)
   reads it where repo secrets are auto-available. No caller passes it today:
   `deploy-ec2.yml` does not invoke this workflow.
2. Copy the regression workflow into the repo. The deploy workflow needs no change
   for reporting, because it no longer calls the reusable workflow:
   ```bash
   cp docs/ci/regression.workflow.yml .github/workflows/regression.yml
   cp docs/ci/deploy-ec2.workflow.yml   .github/workflows/deploy-ec2.yml
   git add .github/workflows/regression.yml .github/workflows/deploy-ec2.yml
   git commit -m "ci: report regression results to QA Dashboard; deploy stays ungated"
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
decide each job's conclusion. Neither job gates a deployment. The
**reporting** (POST) steps are `continue-on-error` and always exit 0, so a
reporting failure never fails a job — but it is never silent either:
it prints the HTTP status code, the curl exit code, and the first 20 lines of
the response body, and emits a `::warning::` annotation, plus a per-job
"reporting status" step that prints both the test outcome and the import
status.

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

## Verifying the suites locally

```bash
# Playwright (129 tests) — requires the build first
npm run build
npx playwright test --config playwright.traffic.config.js

# Vitest (353 tests) — no build needed
npx vitest run
```

A non-zero exit from either suite makes that `regression` job red. It does not
stop a deploy. In this builder sandbox the Playwright suites cannot run at all
(Chromium cannot be installed), so a local result is only available on a machine
with browsers — CI (run `41872254338`) is the verified green result.