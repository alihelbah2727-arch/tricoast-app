// AI qualification calling: starting calls, the queue processor and queue maintenance.
//
// Functions covered: startLeadQualificationCall, processAICallQueue, enqueueLeadForAICall,
//   cancelQueuedLeadCall, clearAICallQueue, bulkDeleteAICallQueueRows
//   (plus base44/shared/aiCalling.ts: eligibility, calling hours, Vapi payload, retry time).
// Finding IDs: S7 (no caller check), A3 (double dial; "paused" rows never resumed),
//   A6 (sub-region time zones fall back to Toronto), D8-style $in risk on queue bulk ops.
//
// Plain English: these tests check who gets phoned, when, with what script data, and what
// happens to the call-queue row afterwards (locked while calling, retried later, cancelled,
// marked Do-Not-Call). Calling hours, holidays and retry counts are business/legal rules the
// owner still has to confirm (brief section 6 #16), so those are recorded as CURRENT
// BEHAVIOUR rather than asserted as right or wrong.
//
// Time is frozen with fake Date only (timers stay real). The test machine and the expected
// business time zone are both America/Toronto. All people, phones and addresses are synthetic.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFunction, setup, useHarness } from './_helpers.js';

useHarness();
afterEach(() => vi.useRealTimers());

// Mon 2026-11-16 10:00 Toronto (EST, UTC-5)
const MON_10AM = '2026-11-16T15:00:00.000Z';
const MON_10PM = '2026-11-17T03:00:00.000Z'; // Mon 22:00 Toronto
const TUE_10AM = '2026-11-17T15:00:00.000Z';
const freeze = (iso) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); };

const SECRETS = { VAPI_API_KEY: 'vapi_test_key', VAPI_WEBHOOK_SECRET: 'hook s3cret', VAPI_ASSISTANT_ID: 'asst_env', VAPI_PHONE_NUMBER_ID: 'phone_env' };
const settings = (o = {}) => ({
  automatic_calling_enabled: true,
  calling_hours_start: '09:00',
  calling_hours_end: '20:00',
  retry_interval_hours: 6,
  max_attempts: 3,
  escalation_contact_emails: ['escalation@example.test'],
  vapi_assistant_id: 'asst_test',
  vapi_phone_number_id: 'phone_test',
  ...o,
});
const consultant = { id: 'u-cons', email: 'consultant@example.test', full_name: 'Casey Consultant', role: 'user', phone: '+15555550111', region: 'Ontario' };
const lead = (o = {}) => ({
  id: 'lead1',
  lead_number: 'L-1001',
  customer_name: 'Pat Example',
  phone: '(555) 555-0100',
  email: 'pat@example.test',
  status: 'New',
  region: 'Ontario',
  city: 'Testville',
  project_type: 'Bathroom Renovation',
  renovation_type: '3PC Bathroom',
  store_number: '7001',
  store_name: 'Test Store',
  notes: 'Side door, lockbox code on file',
  assigned_to_email: consultant.email,
  assigned_to_name: consultant.full_name,
  ...o,
});
const queueRow = (o = {}) => ({
  id: 'aq1', lead_id: 'lead1', status: 'queued', attempts: 0, max_attempts: 3,
  assigned_to_email: consultant.email, assigned_to_name: consultant.full_name, store_number: '7001', ...o,
});
const vapiCalls = (env) => env.fetchCalls('https://api.vapi.ai/call').filter((c) => c.method === 'POST');

async function startEnv({ leadOver = {}, queueOver = {}, settingsOver = {}, extra = {} } = {}) {
  return setup('startLeadQualificationCall', {
    secrets: SECRETS,
    users: [consultant],
    data: {
      AICallingSettings: [settings(settingsOver)],
      Lead: [lead(leadOver)],
      AICallQueue: [queueRow(queueOver)],
      ...extra,
    },
  });
}

describe('startLeadQualificationCall', () => {
  it('places the Vapi call with the lead, consultant and webhook details, then locks the queue row and logs the attempt', async () => {
    freeze(MON_10AM);
    const { env, fn } = await startEnv();
    env.onFetch(/api\.vapi\.ai\/assistant\/asst_test/, () => ({ json: { id: 'asst_test', model: { provider: 'openai', messages: [{ role: 'system', content: 'BASE PROMPT' }] } } }));
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json).toMatchObject({ ok: true, queue_id: 'aq1', call_id: 'fake-vapi-call-id', attempt: 1 });

    const [call] = vapiCalls(env);
    expect(call.headers.authorization).toBe('Bearer vapi_test_key');
    const p = call.json;
    expect(p.assistantId).toBe('asst_test'); // settings record wins over the env secret
    expect(p.phoneNumberId).toBe('phone_test');
    expect(p.customer).toEqual({ number: '+15555550100', name: 'Pat Example' });
    expect(p.metadata).toEqual({ lead_id: 'lead1', queue_id: 'aq1' });
    const o = p.assistantOverrides;
    expect(o.serverUrl).toBe('https://tricoast-os.com/functions/receiveVapiCallWebhook?secret=hook%20s3cret'); // L17: the old base44.app address is dead
    expect(o.firstMessage).toBe('Hi Pat, this is Alex with TriCoast Renovations, following up about your Bathroom Renovation project. I\'m calling about the renovation inquiry you submitted through Home Depot. Is now a good time to talk for just a couple of minutes?');
    expect(o.variableValues).toMatchObject({
      customer_first_name: 'Pat', customer_last_name: 'Example', store: '7001', renovation: 'Bathroom Renovation',
      assigned_consultant_name: 'Casey Consultant', consultant_phone: '+15555550111', location: 'Testville, Ontario', queue_id: 'aq1',
    });
    // The dashboard prompt is kept; policy, consultant and notes blocks are appended after it.
    expect(o.model.provider).toBe('openai');
    expect(o.model.messages[0]).toEqual({ role: 'system', content: 'BASE PROMPT' });
    expect(o.model.messages.slice(1).map((m) => m.content)).toEqual([
      expect.stringContaining('does NOT quote or take on single line-item'),
      expect.stringContaining('Casey Consultant, their assigned TriCoast consultant'),
      expect.stringContaining('Side door, lockbox code on file'),
    ]);

    const q = env.records('AICallQueue')[0];
    const [log] = env.records('AICallLog');
    expect(q).toMatchObject({ status: 'calling', attempts: 1, locked_by_call_id: 'fake-vapi-call-id', last_call_id: log.id });
    expect(q.locked_at).toBe(MON_10AM);
    expect(log).toMatchObject({ lead_id: 'lead1', queue_id: 'aq1', vapi_call_id: 'fake-vapi-call-id', call_status: 'ringing', attempt_number: 1, direction: 'outbound', consultant_email: consultant.email });
  });

  it('private leads are not told they came through Home Depot; a failed assistant fetch still places the call without prompt changes', async () => {
    freeze(MON_10AM);
    const { env, fn } = await startEnv({ leadOver: { is_private: true, project_type: '', renovation_type: '', notes: '' } });
    env.onFetch(/api\.vapi\.ai\/assistant/, () => ({ status: 500, body: 'down' }));
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json.ok).toBe(true);
    const o = vapiCalls(env)[0].json.assistantOverrides;
    expect(o.firstMessage).toBe('Hi Pat, this is Alex with TriCoast Renovations. I\'m calling about your recent renovation inquiry. Is now a good time to talk for just a couple of minutes?');
    expect(o.model).toBeUndefined();
  });

  it.each([
    ['already calling', { status: 'calling' }, 'already_calling'],
    ['queue row marked do-not-call', { do_not_call: true }, 'do_not_call'],
    ['routing exception', { status: 'routing_exception' }, 'routing_exception'],
    ['attempts used up', { attempts: 3, max_attempts: 3 }, 'max_attempts_reached'],
  ])('refuses to dial when %s (even with force) and changes nothing', async (_label, queueOver, reason) => {
    freeze(MON_10AM);
    const { env, fn } = await startEnv({ queueOver });
    const res = await fn.call({ queue_id: 'aq1', force: true });
    expect(res.json).toMatchObject({ ok: false, reason });
    expect(vapiCalls(env)).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  it('a lead that has opted out (lead-level DNC) is paused, not called, when not forced', async () => {
    freeze(MON_10AM);
    const { env, fn } = await startEnv({ leadOver: { ai_do_not_call: true } });
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json).toMatchObject({ ok: false, reason: 'Lead marked Do Not Call' });
    expect(vapiCalls(env)).toEqual([]);
    expect(env.records('AICallQueue')[0].status).toBe('paused');
  });

  it('a Vapi error marks the row failed with a retry time, logs the failure and does not count an attempt', async () => {
    freeze(MON_10AM);
    const { env, fn } = await startEnv();
    env.onFetch((r) => r.url === 'https://api.vapi.ai/call', () => ({ status: 400, json: { message: 'bad number' } }));
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json).toMatchObject({ ok: false, reason: 'vapi_error' });
    expect(res.json.error).toContain('Vapi call failed (400)');
    const q = env.records('AICallQueue')[0];
    expect(q).toMatchObject({ status: 'failed', last_outcome: 'failed', attempts: 0 });
    expect(q.next_attempt_after).toBe('2026-11-16T21:00:00.000Z'); // now + retry_interval_hours (6)
    expect(env.records('AICallLog')[0]).toMatchObject({ call_status: 'failed', attempt_number: 1, failure_reason: expect.stringContaining('bad number') });
  });

  it('with no VAPI_API_KEY the call fails cleanly (vapi_error) and nothing is dialled', async () => {
    freeze(MON_10AM);
    const { env, fn } = await setup('startLeadQualificationCall', {
      users: [consultant],
      data: { AICallingSettings: [settings()], Lead: [lead()], AICallQueue: [queueRow()] },
    });
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json).toMatchObject({ ok: false, reason: 'vapi_error', error: 'VAPI_API_KEY secret is not set' });
    expect(vapiCalls(env)).toEqual([]);
  });

  it('given only a lead_id it enqueues first (real enqueueLeadForAICall) and then dials', async () => {
    freeze(MON_10AM);
    const { env, fn } = await setup('startLeadQualificationCall', {
      secrets: SECRETS,
      users: [consultant],
      data: { AICallingSettings: [settings()], Lead: [lead()] },
      functions: { enqueueLeadForAICall: 'real' },
    });
    const res = await fn.call({ lead_id: 'lead1', created_by_email: 'manager@example.test' });
    expect(res.json.ok).toBe(true);
    const [q] = env.records('AICallQueue');
    expect(q).toMatchObject({ lead_id: 'lead1', source: 'manual_call_now', status: 'calling', attempts: 1, created_by_email: 'manager@example.test' });
    expect(vapiCalls(env)).toHaveLength(1);
  });

  it('an enqueue refusal is passed back and nothing is dialled', async () => {
    freeze(MON_10AM);
    const { env, fn } = await setup('startLeadQualificationCall', {
      secrets: SECRETS,
      data: { AICallingSettings: [settings()], Lead: [lead({ ai_do_not_call: true })] },
      functions: { enqueueLeadForAICall: 'real' },
    });
    const res = await fn.call({ lead_id: 'lead1', force: true });
    expect(res.json).toEqual({ ok: false, reason: 'do_not_call' });
    expect(vapiCalls(env)).toEqual([]);
  });

  it('requires a lead_id or queue_id', async () => {
    const { fn } = await startEnv();
    expect((await fn.call({})).status).toBe(400);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A3: two simultaneous "Call now" requests for the same row dial the customer only once', async () => {
    freeze(MON_10AM);
    const { env, fn } = await startEnv();
    await Promise.all([fn.call({ queue_id: 'aq1' }), fn.call({ queue_id: 'aq1' })]);
    expect(vapiCalls(env)).toHaveLength(1);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A3: a lead skipped for being outside calling hours is called in the next calling window', async () => {
    freeze(MON_10PM);
    const { env, fn } = await startEnv();
    const first = await fn.call({ queue_id: 'aq1' });
    expect(first.json.reason).toBe('Outside calling hours');
    // Next morning the scheduled processor runs.
    vi.setSystemTime(new Date(TUE_10AM));
    env.onInvoke('startLeadQualificationCall', 'real');
    const proc = await loadFunction('processAICallQueue', env);
    await proc.call({});
    expect(vapiCalls(env)).toHaveLength(1);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A6: a Victoria (BC) lead is not called at 06:30 Pacific time', async () => {
    freeze('2026-11-16T14:30:00.000Z'); // 09:30 Toronto = 06:30 Vancouver
    const { env, fn } = await startEnv({ leadOver: { region: 'Victoria' } });
    await fn.call({ queue_id: 'aq1' });
    expect(vapiCalls(env)).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S7: cancelQueuedLeadCall refuses an anonymous caller (no opt-out written, no Vapi hang-up)', async () => {
    const { env, fn } = await setup('cancelQueuedLeadCall', {
      secrets: SECRETS,
      data: { Lead: [lead()], AICallQueue: [queueRow({ status: 'calling', locked_by_call_id: 'call-9' })] },
    });
    const res = await fn.call({ queue_id: 'aq1', reason: 'do_not_call' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S7: bulkDeleteAICallQueueRows refuses an anonymous caller and deletes nothing', async () => {
    const { env, fn } = await setup('bulkDeleteAICallQueueRows', { data: { AICallQueue: [queueRow()] } });
    const res = await fn.call({ queue_ids: ['aq1'] }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.records('AICallQueue')).toHaveLength(1);
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: AI calling hours, holidays and forced calls (brief #16)', () => {
  it('the calling window is inclusive of the end minute: 20:00 Toronto is called, 20:01 is not', async () => {
    freeze('2026-11-17T01:00:00.000Z'); // Mon 20:00 Toronto
    let { env, fn } = await startEnv();
    await fn.call({ queue_id: 'aq1' });
    expect(vapiCalls(env)).toHaveLength(1);

    vi.setSystemTime(new Date('2026-11-17T01:01:00.000Z'));
    ({ env, fn } = await startEnv());
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json.reason).toBe('Outside calling hours');
    expect(vapiCalls(env)).toEqual([]);
  });

  it('weekends are skipped by default (no calling_days set)', async () => {
    freeze('2026-11-21T16:00:00.000Z'); // Sat 11:00 Toronto
    const { env, fn } = await startEnv();
    const res = await fn.call({ queue_id: 'aq1' });
    expect(res.json.reason).toBe('Outside calling hours');
    expect(vapiCalls(env)).toEqual([]);
  });

  it('statutory holidays are not excluded: a lead is called at 11:00 on Christmas Day (Friday)', async () => {
    freeze('2026-12-25T16:00:00.000Z');
    const { env, fn } = await startEnv();
    await fn.call({ queue_id: 'aq1' });
    expect(vapiCalls(env)).toHaveLength(1);
  });

  it('a forced manual call skips calling hours entirely: a customer can be phoned at 03:00', async () => {
    freeze('2026-11-17T08:00:00.000Z'); // Tue 03:00 Toronto
    const { env, fn } = await startEnv();
    const res = await fn.call({ queue_id: 'aq1', force: true });
    expect(res.json.ok).toBe(true);
    expect(vapiCalls(env)).toHaveLength(1);
  });

  it('Alberta leads use Edmonton time (12:00 Toronto = 10:00 Edmonton, called)', async () => {
    freeze('2026-11-16T17:00:00.000Z');
    const { env, fn } = await startEnv({ leadOver: { region: 'Alberta' } });
    await fn.call({ queue_id: 'aq1' });
    expect(vapiCalls(env)).toHaveLength(1);
  });
});

describe('processAICallQueue', () => {
  const procEnv = (rows, settingsOver = {}, extra = {}) => setup('processAICallQueue', {
    data: { AICallingSettings: [settings(settingsOver)], AICallQueue: rows, ...extra },
    functions: { startLeadQualificationCall: (payload) => ({ ok: true, queue_id: payload.queue_id }) },
  });
  const minsAgo = (m) => new Date(Date.parse(MON_10AM) - m * 60_000).toISOString();

  it('recovers calls stuck in "calling" for over 15 minutes: retry scheduled, or failed when attempts are used up; the live call is left alone', async () => {
    freeze(MON_10AM);
    const { env, fn } = await procEnv([
      queueRow({ id: 'stuck', status: 'calling', attempts: 1, locked_at: minsAgo(20), locked_by_call_id: 'c1', last_call_id: 'log1' }),
      queueRow({ id: 'spent', status: 'calling', attempts: 3, locked_at: minsAgo(60), locked_by_call_id: 'c2' }),
      queueRow({ id: 'live', status: 'calling', attempts: 1, locked_at: minsAgo(5), locked_by_call_id: 'c3' }),
    ], { automatic_calling_enabled: false }, {
      AICallLog: [{ id: 'log1', call_status: 'ringing', queue_id: 'stuck' }],
    });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ ok: true, processed: 0, recovered: 2, reason: 'automatic_calling_disabled' });
    const byId = Object.fromEntries(env.records('AICallQueue').map((q) => [q.id, q]));
    expect(byId.stuck).toMatchObject({ status: 'queued', locked_by_call_id: null, locked_at: null, last_outcome: 'no_answer', scheduled_call_at: '2026-11-16T21:00:00.000Z' });
    expect(byId.spent).toMatchObject({ status: 'failed', last_outcome: 'no_answer', locked_by_call_id: null });
    expect(byId.live).toMatchObject({ status: 'calling', locked_by_call_id: 'c3' });
    expect(env.records('AICallLog')[0]).toMatchObject({ call_status: 'no_answer', end_time: MON_10AM });
    expect(env.functionCalls()).toEqual([]); // automatic calling off: nothing dialled
  });

  it('starts only due, callable rows, capped by max_per_run, and reports failures per row', async () => {
    freeze(MON_10AM);
    const { env, fn } = await procEnv([
      queueRow({ id: 'due1', scheduled_call_at: minsAgo(30) }),
      queueRow({ id: 'due2' }), // no schedule = due now
      queueRow({ id: 'future', scheduled_call_at: '2026-11-16T18:00:00.000Z' }),
      queueRow({ id: 'dnc', do_not_call: true }),
      queueRow({ id: 'spent', attempts: 3 }),
      queueRow({ id: 'paused', status: 'paused' }),
    ]);
    const res = await fn.call({ max_per_run: 1 });
    expect(res.json).toMatchObject({ ok: true, processed: 1, considered: 2, errors: [] });
    expect(env.functionCalls('startLeadQualificationCall').map((c) => c.args)).toEqual([{ queue_id: expect.any(String), source: 'automatic' }]);
    expect(['due1', 'due2']).toContain(env.functionCalls('startLeadQualificationCall')[0].args.queue_id);
  });

  it('a refused or crashing start is not counted as processed; crashes are reported', async () => {
    freeze(MON_10AM);
    const { env, fn } = await procEnv([queueRow({ id: 'a' }), queueRow({ id: 'b' })]);
    env.onInvoke('startLeadQualificationCall', (p) => {
      if (p.queue_id === 'a') return { ok: false, reason: 'Outside calling hours' };
      throw new Error('boom');
    });
    const res = await fn.call({});
    expect(res.json.processed).toBe(0);
    expect(res.json.errors).toEqual([{ queue_id: 'b', error: 'boom' }]);
  });
});

describe('enqueueLeadForAICall', () => {
  const enqEnv = ({ leads = [lead()], settingsOver = {}, extra = {}, users = [consultant] } = {}) => setup('enqueueLeadForAICall', {
    users,
    data: { AICallingSettings: [settings(settingsOver)], Lead: leads, ...extra },
  });

  it('creates a queued row carrying the lead details, the settings max attempts and an assignment audit', async () => {
    freeze(MON_10AM);
    const { env, fn } = await enqEnv({ settingsOver: { max_attempts: 5 } });
    const res = await fn.call({ lead_id: 'lead1', source: 'manual_queue', created_by_email: 'manager@example.test', priority: 'high' });
    expect(res.json).toMatchObject({ ok: true, consultant_email: consultant.email });
    const [q] = env.records('AICallQueue');
    expect(q).toMatchObject({
      lead_id: 'lead1', lead_number: 'L-1001', customer_name: 'Pat Example', phone: '(555) 555-0100', status: 'queued',
      attempts: 0, max_attempts: 5, priority: 'high', scheduled_call_at: MON_10AM, consent_to_call: true, assigned_to_email: consultant.email,
    });
    expect(env.records('AICallAssignmentAudit')[0]).toMatchObject({
      queue_id: q.id, consultant_email: consultant.email, assignment_reason: 'existing_assignment', previous_consultant_email: consultant.email,
      is_automatic: false, performed_by_email: 'manager@example.test',
    });
    expect(env.writes('Lead')).toEqual([]); // already assigned: lead untouched
  });

  it('routes an unassigned lead to an in-region rep and records the assignment on the lead', async () => {
    freeze(MON_10AM);
    const { env, fn } = await enqEnv({
      leads: [lead({ assigned_to_email: null, assigned_to_name: null })],
      extra: { RepCapacityConfig: [{ rep_email: consultant.email, is_active: true }] },
    });
    const res = await fn.call({ lead_id: 'lead1', source: 'automatic' });
    expect(res.json).toMatchObject({ ok: true, consultant_email: consultant.email, consultant_name: 'Casey Consultant' });
    expect(env.records('Lead')[0]).toMatchObject({ assigned_to_email: consultant.email, assigned_to_name: 'Casey Consultant', assigned_at: MON_10AM });
    expect(env.records('AICallAssignmentAudit')[0]).toMatchObject({ assignment_reason: 'capacity_region', previous_consultant_email: null, is_automatic: true });
  });

  it('with no rep available it parks the lead as a routing exception and alerts the escalation contacts', async () => {
    freeze(MON_10AM);
    const { env, fn } = await enqEnv({ leads: [lead({ assigned_to_email: null })], users: [] });
    const res = await fn.call({ lead_id: 'lead1' });
    expect(res.json).toMatchObject({ ok: false, reason: 'routing_exception' });
    expect(env.records('AICallQueue')[0]).toMatchObject({ status: 'routing_exception', assigned_to_email: null });
    expect(env.records('Notification')).toEqual([expect.objectContaining({ user_email: 'escalation@example.test', type: 'ai_call', message: expect.stringContaining('Pat Example') })]);
  });

  it('reuses an open queue row instead of creating a second one; a completed row does not block a new one', async () => {
    freeze(MON_10AM);
    let { env, fn } = await enqEnv({ extra: { AICallQueue: [queueRow({ id: 'open', status: 'paused' })] } });
    let res = await fn.call({ lead_id: 'lead1' });
    expect(res.json).toEqual({ ok: true, queue_id: 'open', status: 'paused', reused: true });
    expect(env.records('AICallQueue')).toHaveLength(1);

    ({ env, fn } = await enqEnv({ extra: { AICallQueue: [queueRow({ id: 'done', status: 'completed' })] } }));
    res = await fn.call({ lead_id: 'lead1' });
    expect(res.json.queue_id).not.toBe('done');
    expect(env.records('AICallQueue')).toHaveLength(2);
  });

  it('automatic enqueue respects the global switch; Do-Not-Call blocks even a forced manual enqueue', async () => {
    freeze(MON_10AM);
    let { env, fn } = await enqEnv({ settingsOver: { automatic_calling_enabled: false } });
    expect((await fn.call({ lead_id: 'lead1', source: 'automatic' })).json).toEqual({ ok: false, reason: 'automatic_calling_disabled' });
    ({ env, fn } = await enqEnv({ leads: [lead({ ai_do_not_call: true })] }));
    expect((await fn.call({ lead_id: 'lead1', force: true })).json).toEqual({ ok: false, reason: 'do_not_call' });
    expect(env.writes()).toEqual([]);
  });

  it('eligibility: wrong status, already qualified, no phone and store allow-list block a manual enqueue; force overrides status', async () => {
    freeze(MON_10AM);
    const reasonFor = async (leadOver, settingsOver = {}, body = {}) => {
      const { env, fn } = await enqEnv({ leads: [lead(leadOver)], settingsOver });
      const r = (await fn.call({ lead_id: 'lead1', ...body })).json;
      return { r, rows: env.records('AICallQueue').length };
    };
    expect((await reasonFor({ status: 'Sold' })).r.reason).toBe('Status Sold not eligible');
    expect((await reasonFor({ ai_qualified_at: '2026-11-01T00:00:00Z' })).r.reason).toBe('Lead already qualified');
    expect((await reasonFor({ phone: '' })).r.reason).toBe('No phone number');
    expect((await reasonFor({ store_number: '9999' }, { store_filter_enabled: true, allowed_store_numbers: [' 7001 '] })).r.reason).toBe('Store not enabled for AI calling');
    expect((await reasonFor({}, { store_filter_enabled: true, allowed_store_numbers: [7001] })).r.ok).toBe(true);
    const forced = await reasonFor({ status: 'Sold' }, {}, { force: true });
    expect(forced.r.ok).toBe(true);
    expect(forced.rows).toBe(1);
  });

  it('after hours: an automatic enqueue is deferred (queued), a manual one is refused', async () => {
    freeze(MON_10PM);
    let { env, fn } = await enqEnv();
    expect((await fn.call({ lead_id: 'lead1', source: 'automatic' })).json.ok).toBe(true);
    expect(env.records('AICallQueue')[0].status).toBe('queued');
    ({ env, fn } = await enqEnv());
    expect((await fn.call({ lead_id: 'lead1', source: 'manual_queue' })).json).toEqual({ ok: false, reason: 'Outside calling hours' });
  });

  it('requires lead_id', async () => {
    const { fn } = await enqEnv();
    expect((await fn.call({})).status).toBe(400);
  });
});

describe('cancelQueuedLeadCall', () => {
  const cancelEnv = (queueOver = {}, secrets = SECRETS) => setup('cancelQueuedLeadCall', {
    secrets,
    data: { Lead: [lead()], AICallQueue: [queueRow(queueOver)] },
  });

  it('hangs up an in-flight Vapi call, then cancels and unlocks the row without touching the lead', async () => {
    freeze(MON_10AM);
    const { env, fn } = await cancelEnv({ status: 'calling', locked_by_call_id: 'call-9', locked_at: MON_10AM });
    const res = await fn.call({ queue_id: 'aq1', reason: 'customer asked' });
    expect(res.json).toEqual({ ok: true, queue_id: 'aq1', reason: 'customer asked' });
    const del = env.fetchCalls('https://api.vapi.ai/call/call-9');
    expect(del).toEqual([expect.objectContaining({ method: 'DELETE', headers: expect.objectContaining({ authorization: 'Bearer vapi_test_key' }) })]);
    expect(env.records('AICallQueue')[0]).toMatchObject({ status: 'cancelled', locked_by_call_id: null, locked_at: null });
    expect(env.writes('Lead')).toEqual([]);
  });

  it('reason do_not_call records the opt-out on both the queue row and the lead', async () => {
    freeze(MON_10AM);
    const { env, fn } = await cancelEnv();
    await fn.call({ queue_id: 'aq1', reason: 'do_not_call' });
    expect(env.records('AICallQueue')[0]).toMatchObject({ status: 'do_not_call', do_not_call: true, opt_out_at: MON_10AM });
    expect(env.records('Lead')[0]).toMatchObject({ ai_do_not_call: true, ai_opt_out_at: MON_10AM });
    expect(env.fetchCalls('https://api.vapi.ai')).toEqual([]); // nothing in flight
  });

  it('without a Vapi key it still cancels the row (best-effort hang-up skipped); needs a queue_id', async () => {
    const { env, fn } = await cancelEnv({ locked_by_call_id: 'call-9' }, {});
    await fn.call({ queue_id: 'aq1' });
    expect(env.fetchCalls()).toEqual([]);
    expect(env.records('AICallQueue')[0].status).toBe('cancelled');
    expect((await fn.call({})).status).toBe(400);
  });
});

describe('clearAICallQueue / bulkDeleteAICallQueueRows', () => {
  const rows = () => [
    queueRow({ id: 'q-a', status: 'queued', store_number: '7001' }),
    queueRow({ id: 'q-b', status: 'paused', store_number: '7001' }),
    queueRow({ id: 'q-c', status: 'failed', store_number: '7002' }),
    queueRow({ id: 'q-live', status: 'calling', store_number: '7001', locked_by_call_id: 'c1' }),
    queueRow({ id: 'q-done', status: 'completed', store_number: '7001' }),
  ];
  const status = (env) => Object.fromEntries(env.records('AICallQueue').map((q) => [q.id, q.status]));

  it('clear cancels only waiting rows matching the filter; live and finished rows are untouched', async () => {
    const { env, fn } = await setup('clearAICallQueue', { data: { AICallQueue: rows() } });
    const res = await fn.call({ filters: { store_number: '7001' } });
    expect(res.json).toEqual({ ok: true, cleared: 2 });
    expect(status(env)).toEqual({ 'q-a': 'cancelled', 'q-b': 'cancelled', 'q-c': 'failed', 'q-live': 'calling', 'q-done': 'completed' });
    expect((await fn.call({ filters: { region: 'Nowhere' } })).json).toEqual({ ok: true, cleared: 0 });
  });

  it('clear with a consultant/region/type filter only touches that consultant\'s rows', async () => {
    const { env, fn } = await setup('clearAICallQueue', {
      data: { AICallQueue: [queueRow({ id: 'mine', region: 'Ontario', renovation_type: 'Kitchen' }), queueRow({ id: 'other', assigned_to_email: 'rep2@example.test', region: 'Ontario', renovation_type: 'Kitchen' })] },
    });
    await fn.call({ filters: { consultant_email: consultant.email, region: 'Ontario', renovation_type: 'Kitchen' } });
    expect(status(env)).toEqual({ mine: 'cancelled', other: 'queued' });
  });

  it('bulk delete removes the selected rows but never one that is mid-call; unselected rows stay', async () => {
    const { env, fn } = await setup('bulkDeleteAICallQueueRows', { data: { AICallQueue: rows() } });
    const res = await fn.call({ queue_ids: ['q-a', 'q-live', 'q-done'] });
    expect(res.json).toEqual({ ok: true, deleted: 2, skipped: 1 });
    expect(Object.keys(status(env)).sort()).toEqual(['q-b', 'q-c', 'q-live']);
    expect((await fn.call({ queue_ids: [] })).json).toEqual({ ok: true, deleted: 0, skipped: 0 });
  });

  // Characterization of the $in risk (brief section 8): IF the runtime ignored $in, these
  // one-click tools would hit every row. Passing documents the blast radius only.
  it('risk (needs live test): if $in were ignored, "clear" would also cancel a live call and bulk delete would wipe the whole queue, live call included', async () => {
    const c = await setup('clearAICallQueue', { data: { AICallQueue: rows() }, quirks: { ignoreOperators: ['$in'] } });
    await c.fn.call({});
    expect(status(c.env)['q-live']).toBe('cancelled');
    const d = await setup('bulkDeleteAICallQueueRows', { data: { AICallQueue: rows() }, quirks: { ignoreOperators: ['$in'] } });
    await d.fn.call({ queue_ids: ['q-a'] });
    expect(d.env.records('AICallQueue')).toEqual([]);
  });
});
