/**
 * Automation findings A4 / TC5 — workflow jq conditions and function wiring.
 *
 * A4: Workflow trigger conditions are jq expressions inside "${ ... }". In jq
 *     the pipe `|` binds LOOSER than `and` / `or`, so
 *        .trigger.changed_fields | index("a") != null or .trigger.changed_fields | index("b") != null
 *     parses as
 *        .trigger.changed_fields | ((index("a") != null) or .trigger.changed_fields | ...)
 *     i.e. the right-hand side is evaluated against the changed_fields ARRAY,
 *     not the trigger, so `.trigger...` there is null / an error and the
 *     condition does not mean what it reads as. Any expression where an
 *     unparenthesised `|` sits at the same nesting depth as `and` / `or` is
 *     flagged. The fix is to wrap each piped comparison in parentheses.
 *     The review cites three workflows:
 *       "Re-check Scheduling Readiness on Payment Verification",
 *       "Regenerate Rough Materials on Scope Change",
 *       "Notify Site Visit Date to Consultant".
 *
 * TC5: every invoke_backend_function step must name an existing
 *      base44/functions/<name>/entry.ts.
 *
 * Convention: it.fails = confirmed defect, assertion states the CORRECT
 * behaviour. When fixed, change it.fails to it.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { listJsonc, repoPath } from './lib/securitySource.js';

/**
 * Tokenize a jq expression just enough to see, per parenthesis/bracket depth,
 * whether a pipe and a boolean operator share a level. String literals
 * (with \( interpolation treated as opaque) are skipped; `//` (jq's
 * alternative operator) and `|=` are not pipes.
 * Returns the list of offending segments (source text of the level).
 */
function findPipeBoolMix(expr) {
  const levels = [{ pipe: false, bool: false, start: 0 }];
  const offenders = [];
  const close = (end) => {
    const l = levels.pop();
    if (l.pipe && l.bool) offenders.push(expr.slice(l.start, end).trim());
  };
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c === '"') {
      i++;
      while (i < expr.length && expr[i] !== '"') { if (expr[i] === '\\') i++; i++; }
      continue;
    }
    if (c === '(' || c === '[' || c === '{') { levels.push({ pipe: false, bool: false, start: i + 1 }); continue; }
    if (c === ')' || c === ']' || c === '}') { if (levels.length > 1) close(i); continue; }
    if (c === '|' && expr[i + 1] !== '=') { levels[levels.length - 1].pipe = true; continue; }
    if (/[a-z]/i.test(c) && !/[\w.$]/.test(expr[i - 1] ?? '')) {
      const word = /^[A-Za-z_]\w*/.exec(expr.slice(i))[0];
      if (word === 'and' || word === 'or') levels[levels.length - 1].bool = true;
      i += word.length - 1;
    }
  }
  while (levels.length) close(expr.length);
  return offenders;
}

const workflows = listJsonc('workflows');

/** Every "${ ... }" jq string in a workflow, with a readable location. */
function jqStrings(wf) {
  const out = [];
  const walk = (n, trail) => {
    if (typeof n === 'string') {
      const m = /^\s*\$\{([\s\S]*)\}\s*$/.exec(n);
      if (m) out.push({ where: trail, expr: m[1] });
      return;
    }
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${trail}[${i}]`));
    for (const [k, v] of Object.entries(n)) walk(v, trail ? `${trail}.${k}` : k);
  };
  walk(wf.json, '');
  return out;
}

describe('A4 jq precedence detector (unit)', () => {
  it('flags pipe mixed with and/or at the same depth', () => {
    expect(findPipeBoolMix(' .a | index("x") != null or .b | index("y") != null ')).toHaveLength(1);
    expect(findPipeBoolMix(' (.a | index("x") != null or .b | index("y") != null) ')).toHaveLength(1);
    expect(findPipeBoolMix(' (.a // []) | index("x") != null and .b != null ')).toHaveLength(1);
  });

  it('accepts correctly parenthesised expressions and plain pipes', () => {
    expect(findPipeBoolMix(' ((.a | index("x") != null) or (.b | index("y") != null)) ')).toEqual([]);
    expect(findPipeBoolMix(' .a | index("x") != null ')).toEqual([]);
    expect(findPipeBoolMix(' .a == "x or y | z" and .b == 1 ')).toEqual([]);
    expect(findPipeBoolMix(' (.a // "") | test("x") ')).toEqual([]);
    expect(findPipeBoolMix(' .orders and .android ')).toEqual([]);
  });
});

describe('A4 workflow conditions', () => {
  const all = workflows.flatMap((wf) => jqStrings(wf).map((j) => ({ name: wf.json.name || wf.name, ...j })));
  const offenders = all
    .filter((j) => findPipeBoolMix(j.expr).length > 0)
    .map((j) => `${j.name} @ ${j.where}: ${j.expr.trim()}`);

  it('sweep sees the conditions (sanity)', () => {
    expect(all.filter((j) => j.where === 'trigger.condition').length).toBeGreaterThan(20);
  });

  it('characterization: workflows with the precedence bug today', () => {
    expect(offenders.map((o) => o.split(' @ ')[0]).sort()).toEqual([
      'Notify Site Visit Date to Consultant',
      'Re-check Scheduling Readiness on Payment Verification',
      'Regenerate Rough Materials on Scope Change',
    ]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A4: no workflow condition mixes an unparenthesised | with and/or', () => {
    expect(offenders, `jq precedence bug in:\n${offenders.join('\n')}`).toEqual([]);
  });
});

describe('TC5 workflow wiring', () => {
  it('every workflow file parses and has a name', () => {
    expect(workflows.length).toBeGreaterThan(50);
    expect(workflows.filter((w) => !w.json.name).map((w) => w.name)).toEqual([]);
  });

  it('every function_name a workflow invokes exists as base44/functions/<name>/entry.ts', () => {
    const refs = [];
    const walk = (n, wf) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach((x) => walk(x, wf));
      if (typeof n.function_name === 'string') refs.push({ wf, fn: n.function_name });
      Object.values(n).forEach((v) => walk(v, wf));
    };
    workflows.forEach((w) => walk(w.json, w.json.name));
    expect(refs.length).toBeGreaterThan(50);
    const missing = refs.filter((r) => !fs.existsSync(repoPath('base44', 'functions', r.fn, 'entry.ts'))).map((r) => `${r.wf} -> ${r.fn}`);
    expect(missing, `Workflows calling functions that do not exist:\n${missing.join('\n')}`).toEqual([]);
  });
});
