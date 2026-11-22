/**
 * Modules covered: base44/shared/roughMaterialRun.ts (the run driver:
 * tickRoughMaterialRun / sweepRoughMaterialRuns / findRunSavedList — the pure
 * verdict functions are in tests/roughMaterialRun.test.js),
 * base44/shared/roughMaterialRules.ts (PM-chat guidance notes),
 * base44/shared/roughTemplateOrder.ts (sort to the Google Sheet template),
 * base44/shared/pmRoughMaterialsNotify.ts ("list is ready" email).
 *
 * Findings: D21 context (rough materials feed the PO). NEW-G3-6:
 * pmRoughMaterialsNotify.ts interpolates customer name / quote fields into the
 * email HTML unescaped (S20 pattern, pinned as current behaviour).
 *
 * Plain English: the AI rough-materials advisor can stop mid-job; the driver
 * notices, nudges it to continue (at most 6 times, never twice within a
 * minute), marks the run complete only when a saved list exists, and fails it
 * after 2 hours. The PM is emailed when a list is saved, or the admins and the
 * district's schedulers when no PM is assigned. Generated rows are ordered like
 * the purchasing template.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  tickRoughMaterialRun, sweepRoughMaterialRuns, findRunSavedList, RUN_LIMITS,
} from '../../base44/shared/roughMaterialRun.ts';
import { ROUGH_MATERIAL_RULE_REFERENCE, isInstructionNote, rankGuidanceNotes } from '../../base44/shared/roughMaterialRules.ts';
import { loadTemplateCatalog, sortByTemplateOrder } from '../../base44/shared/roughTemplateOrder.ts';
import { notifyPmRoughMaterialsSaved } from '../../base44/shared/pmRoughMaterialsNotify.ts';

afterEach(() => { deactivate(); vi.useRealTimers(); vi.restoreAllMocks(); });

const T0 = Date.parse('2026-11-21T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();

// A fake client whose agents module holds one conversation we control.
function runEnv({ run, lists = [], conversation, convError } = {}) {
  const env = createFakeBase44({ data: { RoughMaterialRun: run ? [run] : [], RoughMaterialList: lists } });
  const added = [];
  const client = {
    asServiceRole: {
      entities: env.client.asServiceRole.entities,
      agents: {
        getConversation: async () => { if (convError) throw new Error(convError); return conversation ?? null; },
        addMessage: async (conv, msg) => { if (conversation?.failAdd) throw new Error('agent offline'); added.push([conv.id, msg]); return msg; },
      },
    },
  };
  return { env, client, added, runRow: () => env.records('RoughMaterialRun')[0] };
}

describe('roughMaterialRun — findRunSavedList', () => {
  it('finds a list for the run quote saved after the run started (10 s grace), newest first', async () => {
    const { client } = runEnv({ lists: [
      { id: 'old', quote_id: 'q1', created_date: iso(T0 - 60_000) },
      { id: 'grace', quote_id: 'q1', created_date: iso(T0 - 5_000) },
      { id: 'new', quote_id: 'q1', created_date: iso(T0 + 600_000) },
      { id: 'other', quote_id: 'q2', created_date: iso(T0 + 900_000) },
    ] });
    expect((await findRunSavedList(client, { quote_id: 'q1', started_at: iso(T0) })).id).toBe('new');
    expect((await findRunSavedList(client, { quote_number: 'none', started_at: iso(T0) }))).toBeNull();
    expect(await findRunSavedList(client, {})).toBeNull();
    expect(await findRunSavedList(client, null)).toBeNull();
  });

  it('falls back to quote_number when the run has no quote_id', async () => {
    const { client } = runEnv({ lists: [{ id: 'byNum', quote_number: 'Q-5', created_date: iso(T0 + 1000) }] });
    expect((await findRunSavedList(client, { quote_number: 'Q-5', started_at: iso(T0) })).id).toBe('byNum');
  });
});

describe('roughMaterialRun — tickRoughMaterialRun', () => {
  const baseRun = (over = {}) => ({ id: 'r1', status: 'running', quote_id: 'q1', quote_number: 'Q-1', started_at: iso(T0), conversation_id: 'c1', continuations: 0, progress_pct: 10, ...over });

  it('missing or finished runs are left alone', async () => {
    const { client } = runEnv({});
    expect(await tickRoughMaterialRun(client, 'nope')).toEqual({ state: 'missing' });
    const done = runEnv({ run: baseRun({ status: 'completed' }) });
    expect(await tickRoughMaterialRun(done.client, 'r1')).toEqual({ state: 'completed' });
  });

  it('a saved list completes the run: 100 %, list id/count, duration from run start to list save', async () => {
    const { client, env, runRow } = runEnv({ run: baseRun(), lists: [{ id: 'L1', quote_id: 'q1', item_count: 42, created_date: iso(T0 + 754_400) }] });
    const r = await tickRoughMaterialRun(client, 'r1', { nowMs: T0 + 800_000 });
    expect(r).toEqual({ state: 'completed', list_id: 'L1' });
    expect(runRow()).toMatchObject({ status: 'completed', stage: 'completed', progress_pct: 100, list_id: 'L1', list_item_count: 42, duration_seconds: 754, error: '' });
    expect(env.records('RoughMaterialList')[0].generation_duration_seconds).toBe(754);
  });

  it('cannot read the conversation (app-driven run): records only the whitelisted, monotonic progress', async () => {
    const { client, runRow } = runEnv({ run: baseRun({ progress_pct: 40 }), convError: 'forbidden' });
    const r = await tickRoughMaterialRun(client, 'r1', { progress: { stage: 'pricing', stage_label: 'Pricing', progress_pct: 99, tools_completed: '7', price_lookups: -3, continuations: 'x', evil: 'drop table' } });
    expect(r).toEqual({ state: 'client_driven', reported: true });
    const row = runRow();
    expect(row).toMatchObject({ stage: 'pricing', stage_label: 'Pricing', progress_pct: 95, tools_completed: 7, price_lookups: 0, continuations: 0 });
    expect(row.evil).toBeUndefined();
    const lower = runEnv({ run: baseRun({ progress_pct: 60 }), convError: 'x' });
    await tickRoughMaterialRun(lower.client, 'r1', { progress: { progress_pct: 20, stage: 5 } });
    expect(lower.runRow().progress_pct).toBe(60);
    expect(lower.runRow().stage).toBeUndefined();
    const none = runEnv({ run: baseRun({ conversation_id: '' }) });
    expect(await tickRoughMaterialRun(none.client, 'r1')).toEqual({ state: 'client_driven', reported: false });
  });

  it('a busy advisor (tool in flight) is not nudged; progress is stored', async () => {
    const conversation = { id: 'c1', messages: [{ role: 'assistant', tool_calls: [{ name: 'lookupHomeDepotUnitPrice', status: 'completed' }, { name: 'lookupHomeDepotUnitPrice', status: 'running' }] }] };
    const { client, added, runRow } = runEnv({ run: baseRun(), conversation });
    const r = await tickRoughMaterialRun(client, 'r1', { nowMs: T0 + 30 * 60_000 });
    expect(r).toMatchObject({ state: 'waiting', reason: 'tool_in_flight', progress_pct: 59 }); // 55 + 2 per lookup (the running one counts too)
    expect(added).toHaveLength(0);
    expect(runRow()).toMatchObject({ stage: 'pricing', progress_pct: 59, price_lookups: 2, elapsed_seconds: 1800 });
  });

  it('a stalled turn gets continuation 1 of 6 quoting the quote number; a second tick within a minute does not repeat it', async () => {
    const conversation = { id: 'c1', messages: [{ role: 'assistant', content: 'Working…', tool_calls: [{ name: 'interpretQuoteAttachments', status: 'completed' }] }], updated_date: iso(T0 + 60_000) };
    const ctx = runEnv({ run: baseRun(), conversation });
    const now = T0 + 10 * 60_000;
    expect(await tickRoughMaterialRun(ctx.client, 'r1', { nowMs: now })).toEqual({ state: 'continued', attempt: 1 });
    expect(ctx.added).toHaveLength(1);
    expect(ctx.added[0][0]).toBe('c1');
    expect(ctx.added[0][1].role).toBe('user');
    expect(ctx.added[0][1].content).toContain('Automatic continuation 1 of 6 for quote Q-1.');
    expect(ctx.runRow()).toMatchObject({ continuations: 1, last_nudge_at: iso(now) });
    expect(await tickRoughMaterialRun(ctx.client, 'r1', { nowMs: now + 30_000 })).toEqual({ state: 'waiting', reason: 'continuation_recently_sent' });
    expect(ctx.added).toHaveLength(1);
  });

  it('force:true nudges at once (no quiet window)', async () => {
    const conversation = { id: 'c1', messages: [], updated_date: iso(T0 + 1000) };
    const ctx = runEnv({ run: baseRun(), conversation });
    expect(await tickRoughMaterialRun(ctx.client, 'r1', { nowMs: T0 + 2000 })).toMatchObject({ state: 'waiting', reason: 'starting' });
    expect(await tickRoughMaterialRun(ctx.client, 'r1', { nowMs: T0 + 2000, force: true })).toEqual({ state: 'continued', attempt: 1 });
  });

  it('past the 60-minute budget the nudge is a wrap-up "save now" prompt', async () => {
    const conversation = { id: 'c1', messages: [{ role: 'assistant' }], updated_date: iso(T0) };
    const ctx = runEnv({ run: baseRun({ continuations: 2 }), conversation });
    expect(await tickRoughMaterialRun(ctx.client, 'r1', { nowMs: T0 + 61 * 60_000 })).toEqual({ state: 'continued', attempt: 3 });
    expect(ctx.added[0][1].content).toContain('the run is out of time, so finish it now');
  });

  it('six continuations used -> failed with a plain message; past 2 hours -> timed out', async () => {
    const conversation = { id: 'c1', messages: [{ role: 'assistant' }], updated_date: iso(T0) };
    const ex = runEnv({ run: baseRun({ continuations: RUN_LIMITS.maxContinuations }), conversation });
    expect(await tickRoughMaterialRun(ex.client, 'r1', { nowMs: T0 + 20 * 60_000 })).toEqual({ state: 'exhausted', reason: 'continuation_limit_reached' });
    expect(ex.runRow()).toMatchObject({ status: 'failed', elapsed_seconds: 1200 });
    expect(ex.runRow().error).toContain('did not finish after 6 automatic continuations');
    const to = runEnv({ run: baseRun(), conversation });
    expect(await tickRoughMaterialRun(to.client, 'r1', { nowMs: T0 + 121 * 60_000 })).toEqual({ state: 'timed_out', reason: 'run_time_exceeded' });
    expect(to.runRow().error).toContain('ran past its time limit');
  });

  it('a nudge that cannot be delivered is recorded on the run', async () => {
    const conversation = { id: 'c1', failAdd: true, messages: [], updated_date: iso(T0) };
    const ctx = runEnv({ run: baseRun(), conversation });
    expect(await tickRoughMaterialRun(ctx.client, 'r1', { nowMs: T0 + 5 * 60_000 })).toEqual({ state: 'continuation_failed', reason: 'agent offline' });
    expect(ctx.runRow().error).toBe('Could not continue the run: agent offline');
  });

  it('sweep ticks only running runs, up to the limit', async () => {
    const env = createFakeBase44({ data: { RoughMaterialRun: [
      { id: 'a', status: 'running', quote_id: 'qa', started_at: iso(T0) },
      { id: 'b', status: 'running', quote_id: 'qb', started_at: iso(T0) },
      { id: 'c', status: 'completed', quote_id: 'qc' },
    ] } });
    const client = { asServiceRole: { entities: env.client.asServiceRole.entities, agents: { getConversation: async () => null } } };
    const res = await sweepRoughMaterialRuns(client, { nowMs: T0 + 1000 });
    expect(res.map((r) => r.run_id).sort()).toEqual(['a', 'b']);
    expect(res.every((r) => r.state === 'client_driven')).toBe(true);
    expect(await sweepRoughMaterialRuns(client, { limit: 1 })).toHaveLength(1);
    const failing = { asServiceRole: { entities: { RoughMaterialRun: { filter: async () => { throw new Error('x'); } } } } };
    expect(await sweepRoughMaterialRuns(failing)).toEqual([]);
  });
});

describe('roughMaterialRules', () => {
  it('the rule reference carries the key bathroom and grout rules the PM chat quotes', () => {
    expect(ROUGH_MATERIAL_RULE_REFERENCE).toContain('Tiled base: include sand mix, 2x4 curb framing, construction screws — NO spray foam.');
    expect(ROUGH_MATERIAL_RULE_REFERENCE).toContain('Walls: unsanded grout. Floors: sanded grout.');
    expect(ROUGH_MATERIAL_RULE_REFERENCE).toContain('Never invent or substitute a SKU, and never guess a unit price.');
  });

  it('isInstructionNote rejects questions and recall prompts, accepts statements', () => {
    expect(isInstructionNote('Always add 2 tubes of white silicone for condos.')).toBe(true);
    expect(isInstructionNote('why did you add spray foam?')).toBe(false);
    expect(isInstructionNote('What were you asked to do')).toBe(false);
    expect(isInstructionNote('do you remember the grout rule')).toBe(false);
    expect(isInstructionNote('   ')).toBe(false);
    expect(isInstructionNote(null)).toBe(false);
  });

  it('rankGuidanceNotes puts matching notes first, then newest, within the character budget', () => {
    const notes = [
      { note: 'Use DensShield on shower walls', created_date: '2026-01-01' },
      { note: 'Paint ceilings flat white', created_date: '2026-03-01' },
      { note: 'Bagster never for condos', created_date: '2026-02-01' },
      { note: '', created_date: '2026-04-01' },
    ];
    const r = rankGuidanceNotes(notes, 'What about the DensShield screws for the shower?');
    expect(r.text.split('\n')).toEqual(['- Use DensShield on shower walls', '- Paint ceilings flat white', '- Bagster never for condos']);
    expect(r.used).toBe(3);
    const tight = rankGuidanceNotes(notes, 'bagster', 30);
    // 24 chars used; the next notes (25 and 30 chars) would pass the 30-char budget.
    expect(tight).toEqual({ text: '- Bagster never for condos', used: 1 });
    expect(rankGuidanceNotes(null, 'x')).toEqual({ text: '', used: 0 });
  });
});

describe('roughTemplateOrder', () => {
  const sheet = { values: [
    ['', '', 'UNIT', 'ITEM', '', 'SKU'],
    ['', '', '', 'DEMO'], // section header
    ['', '', 'ea', 'Garbage Bags', '', '1000123'],
    ['', '', 'roll', 'Painter Tape', '', '1000456'],
    ['', '', '', 'TILE', '', 'SKU'],
    ['', '', 'bag', 'Sanded Grout', '', '1000789'],
    ['', '', 'ea', 'Garbage Bags', '', '1000123'],
    ['', '', '', ''],
  ] };
  const wire = (env, { ok = true, body = sheet } = {}) => {
    activate(env);
    env.onFetch(/sheets\.googleapis\.com/, () => (ok ? { json: body } : { status: 500, json: {} }));
  };

  it('loadTemplateCatalog lists items once, in sheet order, reading the sheet id from a full URL', async () => {
    const env = createFakeBase44({ env: { ROUGH_MATERIAL_TEMPLATE_SHEET_ID: 'https://docs.google.com/spreadsheets/d/AbC_123-x/edit#gid=0' } });
    wire(env);
    expect(await loadTemplateCatalog(env.client)).toEqual([
      { name: 'Garbage Bags', sku: '1000123' }, { name: 'Painter Tape', sku: '1000456' }, { name: 'Sanded Grout', sku: '1000789' },
    ]);
    const [call] = env.fetchCalls(/sheets/);
    expect(call.url).toBe('https://sheets.googleapis.com/v4/spreadsheets/AbC_123-x/values/Rough%20Material%20List!A1:H500');
    expect(call.headers.authorization).toBe('Bearer fake-googlesheets-token');
  });

  it('sorts by SKU, then exact name, then loose name match; unmatched rows go last in their original order', async () => {
    const env = createFakeBase44({ env: { ROUGH_MATERIAL_TEMPLATE_SHEET_ID: 'SHEET1' } });
    wire(env);
    const rows = [
      { description: 'Unknown widget' },
      { sku: '1000789', description: 'grout' },
      { description: 'painter-tape' },
      { description: 'Garbage bags heavy duty 50 pack' },
      { description: 'Another unknown' },
    ];
    const out = await sortByTemplateOrder(env.client, rows);
    expect(out.map((r) => r.description)).toEqual(['Garbage bags heavy duty 50 pack', 'painter-tape', 'grout', 'Unknown widget', 'Another unknown']);
  });

  it('returns the input unchanged when the sheet id is missing, the sheet fails, or the connector throws', async () => {
    const rows = [{ sku: '1000789' }, { sku: '1000123' }];
    let env = createFakeBase44();
    wire(env);
    expect(await sortByTemplateOrder(env.client, rows)).toBe(rows);
    expect(await loadTemplateCatalog(env.client)).toEqual([]);
    deactivate();
    env = createFakeBase44({ env: { ROUGH_MATERIAL_TEMPLATE_SHEET_ID: 'S' } });
    wire(env, { ok: false });
    expect(await sortByTemplateOrder(env.client, rows)).toBe(rows);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = { asServiceRole: { connectors: { getConnection: async () => { throw new Error('not connected'); } } } };
    expect(await sortByTemplateOrder(broken, rows)).toBe(rows);
  });
});

describe('pmRoughMaterialsNotify', () => {
  const quote = { id: 'q1', quote_number: 'Q-300', customer_name: 'Test Customer', renovation_type: 'Bathroom', district: 'North' };
  const env0 = (opts = {}) => {
    const env = createFakeBase44({ secrets: { RESEND_API_KEY: 're_test' }, ...opts });
    activate(env);
    return env;
  };

  it('skips without a Resend key or a quote', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = createFakeBase44();
    activate(env);
    expect(await notifyPmRoughMaterialsSaved({ base44: env.client, quote })).toEqual({ skipped: 'No RESEND_API_KEY' });
    deactivate();
    const env2 = env0();
    expect(await notifyPmRoughMaterialsSaved({ base44: env2.client, quote: {} })).toEqual({ skipped: 'No quote linked' });
  });

  it('emails the assigned PM with the item count, and logs the email', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const env = env0();
    const r = await notifyPmRoughMaterialsSaved({ base44: env.client, quote: { ...quote, project_manager_email: ' pm@example.test ', project_manager_name: 'Test PM' }, listId: 'L9', itemCount: 37 });
    expect(r).toEqual({ pm_notified: 'pm@example.test', subject: 'Action Required: Rough Materials Ready for Review — Q-300 (Test Customer)' });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['pm@example.test']);
    expect(mail.body).toContain('Hi Test PM,');
    expect(mail.body).toContain('<strong>Items on list:</strong>');
    expect(mail.body).toContain('>37</td>');
    expect(mail.body).toContain('(Q-300 — Bathroom)');
    expect(env.fetchCalls(/resend/)[0].headers.authorization).toBe('Bearer re_test');
    expect(env.records('EmailLog')[0]).toMatchObject({ quote_id: 'q1', recipient_email: 'pm@example.test', status: 'success', details: 'Rough materials list L9 saved — PM notified for review' });
  });

  it('no PM: alerts admins and only the schedulers who cover the quote district', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const env = env0({ users: [
      { email: 'admin@example.test', role: 'admin' },
      { email: 'sched-north@example.test', role: 'scheduling', assigned_districts: [' north '] },
      { email: 'sched-south@example.test', role: 'scheduling', assigned_districts: ['South'] },
      { email: 'rep@example.test', role: 'user' },
    ] });
    const r = await notifyPmRoughMaterialsSaved({ base44: env.client, quote, listId: 'L1' });
    expect(r).toEqual({ admins_alerted: 2 });
    const [mail] = env.emails();
    expect(mail.to.sort()).toEqual(['admin@example.test', 'sched-north@example.test']);
    expect(mail.subject).toBe('⚠️ Action Required: Assign PM for Q-300 (Test Customer) — Rough Materials Ready');
    expect(mail.body).toContain('https://tricoast-os.com/quote/q1');
    expect(env.records('EmailLog')[0].recipient_email).toBe('admin@example.test, sched-north@example.test');
  });

  it('no PM and nobody to tell -> skipped; a Resend failure is reported, not logged as success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const env = env0({ users: [{ email: 'rep@example.test', role: 'user' }] });
    expect(await notifyPmRoughMaterialsSaved({ base44: env.client, quote })).toEqual({ skipped: 'No PM assigned and no admins to notify' });
    env.onFetch(/resend/, () => ({ status: 422, body: 'invalid to' }));
    expect(await notifyPmRoughMaterialsSaved({ base44: env.client, quote: { ...quote, project_manager_email: 'pm@example.test' } }))
      .toEqual({ error: 'PM email failed', details: 'invalid to' });
    env.addUser({ email: 'admin@example.test', role: 'admin' });
    env.onFetch(/resend/, () => new TypeError('socket hang up'));
    expect(await notifyPmRoughMaterialsSaved({ base44: env.client, quote })).toEqual({ error: 'Admin alert failed', details: 'socket hang up' });
    expect(env.records('EmailLog')).toHaveLength(0);
  });

  it('CURRENT BEHAVIOUR (NEW-G3-6, S20 pattern): the customer name goes into the email HTML unescaped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const env = env0();
    await notifyPmRoughMaterialsSaved({ base44: env.client, quote: { ...quote, customer_name: '<img src=x onerror=alert(1)>', project_manager_email: 'pm@example.test' } });
    expect(env.emails()[0].body).toContain('<strong><img src=x onerror=alert(1)></strong>');
  });
});
