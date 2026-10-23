# Phase 1 — Playwright Regression Gate

Automated regression protection for TriCoast OS. The seven fully-mocked
traffic-resilience tests run in CI and gate every EC2 deployment.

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
   git commit -m "ci: gate EC2 deploy on Playwright regression (Phase 1)"
   git push origin main
   ```
2. Keep `docs/ci/` in sync whenever the workflows change — these are the source
   of truth that gets copied into `.github/workflows/`.

## What the gate does

- `regression.yml` runs on **pull_request**, **push to main**, and as a
  **reusable workflow** (`workflow_call`).
  - Checks out the commit, `npm ci`, `npm run build`, installs Playwright
    Chromium, and runs `npx playwright test --config playwright.traffic.config.js`.
  - The traffic suite serves the real build from `http://127.0.0.1:4174` via
    `tests/e2e/serveTrafficBuild.mjs` and mocks every `/api/` call with
    `page.route`, aborting any non-localhost host. It can never reach a
    production Base44 record.
  - On failure it uploads the Playwright HTML report and the `test-results`
    folder (screenshots + traces) as build artifacts for 14 days.

- `deploy-ec2.yml` now has two jobs:
  1. `regression` — calls `./.github/workflows/regression.yml` (reusable).
  2. `deploy` — `needs: regression`, then runs the **unchanged** EC2 SSH +
     `git pull --ff-only` + `npm ci` + `npm run build` + `rsync` + health-check
     steps.

## Why no deploy path can bypass the gate

- **Push to main**: `deploy` has `needs: regression`. GitHub will not start the
  deploy job until the called regression workflow succeeds for that same
  commit. The regression run is pinned to the exact SHA by the reusable
  workflow call — there is no cross-workflow status matching to get wrong.
- **Manual `workflow_dispatch`**: the same `needs: regression` runs first for
  the dispatched SHA, so a manual trigger cannot skip the tests.
- **No other workflow** deploys to EC2, so there is no alternative path.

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
check as a required status check:

- Repo → Settings → Branches → branch protection rule for `main` (or a
  ruleset) → **Require status checks to pass before merging** → add
  `Traffic-resilience regression` (the job name in `regression.yml`).
- This is a GitHub-side configuration step; it cannot be applied from the app
  source. Without it, a failing PR regression shows red but can still be
  merged by an admin (the deploy gate still catches it afterwards).

## Verifying the gate (done locally, see report)

- Passing run: `npx playwright test --config playwright.traffic.config.js` →
  7 passed, exit 0 → deploy proceeds.
- Failing run: a deliberately broken assertion makes the suite exit non-zero
  → `regression` job fails → `deploy` is skipped. Restored after the check.