/**
 * Merge the per-shard Playwright JSON reports into one report.
 *
 * The CI regression job runs the mocked suite in shards (each shard writes its
 * own playwright-results-<n>.json). The QA Dashboard import expects ONE report
 * for the run, so this script concatenates the shard suites and sums the stats
 * before a single POST happens. Without it, every shard would import a partial
 * run and overwrite the previous shard's results.
 *
 * Usage:
 *   node scripts/mergePlaywrightReports.mjs <out.json> <in1.json> [in2.json ...]
 *
 * Only Node built-ins are used: it runs in the merge job without npm ci.
 */

import fs from 'node:fs';
import path from 'node:path';

const [, , outPath, ...inPaths] = process.argv;

if (!outPath || inPaths.length === 0) {
  console.error('usage: node scripts/mergePlaywrightReports.mjs <out.json> <in1.json> [in2.json ...]');
  process.exit(2);
}

const reports = [];
for (const p of inPaths) {
  if (!fs.existsSync(p)) {
    console.error(`skip (missing): ${p}`);
    continue;
  }
  try {
    reports.push({ path: p, report: JSON.parse(fs.readFileSync(p, 'utf8')) });
  } catch (err) {
    console.error(`skip (unreadable): ${p} — ${err.message}`);
  }
}

if (reports.length === 0) {
  console.error('No readable shard reports — nothing to merge.');
  process.exit(1);
}

const stats = { expected: 0, unexpected: 0, skipped: 0, flaky: 0, duration: 0 };
let startTime = null;
let endTime = null;
const suites = [];
const errors = [];

for (const { report } of reports) {
  const s = report.stats || {};
  stats.expected += Number(s.expected || 0);
  stats.unexpected += Number(s.unexpected || 0);
  stats.skipped += Number(s.skipped || 0);
  stats.flaky += Number(s.flaky || 0);
  stats.duration += Number(s.duration || 0);

  if (s.startTime) {
    const start = new Date(s.startTime);
    const end = new Date(start.getTime() + Number(s.duration || 0));
    if (!startTime || start < startTime) startTime = start;
    if (!endTime || end > endTime) endTime = end;
  }

  for (const suite of report.suites || []) suites.push(suite);
  for (const err of report.errors || []) errors.push(err);
}

const merged = {
  config: reports[0].report.config,
  suites,
  errors,
  stats: {
    startTime: (startTime || new Date()).toISOString(),
    duration: stats.duration,
    expected: stats.expected,
    skipped: stats.skipped,
    unexpected: stats.unexpected,
    flaky: stats.flaky,
  },
};

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(merged, null, 2));

console.log(
  `Merged ${reports.length} shard report(s) → ${outPath}\n` +
    `  expected=${stats.expected} unexpected=${stats.unexpected} skipped=${stats.skipped} flaky=${stats.flaky}\n` +
    `  suites=${suites.length} errors=${errors.length}`,
);