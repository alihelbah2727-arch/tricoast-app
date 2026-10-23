# Phase 2 — Playwright + Vitest Regression Gate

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