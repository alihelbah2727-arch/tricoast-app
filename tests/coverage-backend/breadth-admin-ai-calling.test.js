// Functions covered: getAICallingAnalytics, getUncalledLeadsReport, getAICallingDashboard,
//   saveAICallingSettings, saveAICallingStores, getAICallListenUrl, getAICallRecordingUrl,
//   getAICallDetails, bookAICallAppointment, vapiCheckAvailability, retryFailedLeadCall,
//   transferQualifiedLead, findBestAppointment, getConsultantRoutes
// Finding IDs: S7 (AI-calling and Vapi tools callable without login), A-P3 (auto-book
//   setting ignored), D6 (dates: "today" is tomorrow in the evening), P2 (call recordings)
// Plain English:
//  - Dashboards/analytics/reports are limited to admin, sales manager and data admin, and
//    compute their numbers from the call logs and queue.
//  - Recordings and transcripts are only shown to those roles; the assigned consultant gets
//    the summary only.
//  - The Vapi tools (book appointment, check availability, retry, transfer) have no caller
//    check. NEW: a manual "force" retry re-queues a lead that is marked Do Not Call on the
//    lead record. Booking also runs regardless of the auto-book setting.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();
afterEach(() => {
  vi.useRealTimers();
  delete process.env.VAPI_API_KEY;
});
const atTime = (iso) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
};

describe('role gates for AI calling read/write screens', () => {
  it.each([
    ['getAICallingAnalytics'], ['getAICallingDashboard'], ['getUncalledLeadsReport'], ['saveAICallingStores'],
  ])('%s refuses a sales rep and allows a data admin', async (name) => {
    const rep = await setup(name, { user: staff.rep() });
    expect((await rep.fn.call({ store_numbers: [] })).status).toBe(403);
    const da = await setup(name, { user: staff.dataAdmin() });
    expect((await da.fn.call({ store_numbers: [] })).status).toBe(200);
  });

  it('saveAICallingSettings is admin-only (data admin refused)', async () => {
    const { env, fn } = await setup('saveAICallingSettings', { user: staff.dataAdmin() });
    expect((await fn.call({ settings: { automatic_calling_enabled: true } })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });
});

describe('getAICallingAnalytics', () => {
  it('aggregates by day, outcome, hour and consultant with filters', async () => {
    const { fn } = await setup('getAICallingAnalytics', {
      user: staff.salesManager(),
      data: {
        AICallQueue: [{ id: 'q1', region: 'Ontario', assigned_to_email: 'c1@example.test', assigned_to_name: 'C One' }, { id: 'q2', region: 'BC' }],
        AICallLog: [
          { queue_id: 'q1', start_time: '2026-11-02T14:05:00Z', call_status: 'answered', qualification_outcome: 'Hot Lead', appointment_requested: true },
          { queue_id: 'q1', start_time: '2026-11-02T14:30:00Z', call_status: 'answered', qualification_outcome: 'Nurture' },
          { queue_id: 'q1', start_time: '2026-11-03T15:00:00Z', call_status: 'no-answer' },
          { queue_id: 'q2', start_time: '2026-11-03T15:00:00Z', call_status: 'answered', consultant_email: 'c2@example.test' },
        ],
      },
    });
    const all = (await fn.call({})).json;
    expect(all.total_calls).toBe(4);
    expect(all.volume_by_day).toEqual([
      { date: '2026-11-02', calls: 2, answered: 2, qualified: 1 },
      { date: '2026-11-03', calls: 2, answered: 1, qualified: 0 },
    ]);
    expect(all.outcome_mix).toEqual(expect.arrayContaining([{ outcome: 'Unclassified', count: 1 }, { outcome: 'no-answer', count: 1 }]));
    expect(all.hourly_volume[14]).toEqual({ hour: 14, calls: 2, answered: 2, rate: 100 });
    const c1 = all.consultant_leaderboard.find((c) => c.email === 'c1@example.test');
    expect(c1).toMatchObject({ calls: 3, answered: 2, qualified: 1, booked: 1, qual_rate: 50, book_rate: 50 });
    const on = (await fn.call({ region: 'Ontario', date_to: '2026-11-02' })).json;
    expect(on.total_calls).toBe(2);
  });
});

describe('getAICallingDashboard', () => {
  it('summary cards, live calls from "calling" queue rows, and lead site-visit join', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const { fn } = await setup('getAICallingDashboard', {
      user: staff.admin(),
      data: {
        Lead: [{ id: 'L1', site_visit_date: '2026-12-01' }],
        AICallQueue: [
          { id: 'q1', lead_id: 'L1', status: 'queued' },
          { id: 'q2', lead_id: 'L2', status: 'calling', locked_by_call_id: 'v2', customer_name: 'Live Test' },
          { id: 'q3', status: 'failed', last_outcome: 'callback_requested', do_not_call: true },
        ],
        AICallLog: [
          { id: 'log1', queue_id: 'q1', start_time: `${today}T10:00:00Z`, call_status: 'answered', qualification_outcome: 'Qualified', duration_seconds: 100 },
          { id: 'log2', vapi_call_id: 'v2', call_status: 'in-progress', transcript_text: 'a\nb\nc', duration_seconds: 300 },
        ],
      },
    });
    const r = (await fn.call({})).json;
    expect(r.summary).toMatchObject({ waiting_to_call: 1, in_progress: 1, failed_calls: 1, callbacks_required: 1, do_not_call: 1, answered: 1, qualified: 1, qualification_rate: 100, average_call_duration: 200, calls_today: 1 });
    expect(r.queue.find((q) => q.id === 'q1').site_visit_date).toBe('2026-12-01');
    expect(r.live_calls).toEqual([expect.objectContaining({ id: 'log2', queue_id: 'q2', call_status: 'in-progress', transcript_lines: ['b', 'c'] })]);
  });
});

describe('getUncalledLeadsReport', () => {
  it('gives each uncalled lead its reason and skips leads already reached', async () => {
    const { fn } = await setup('getUncalledLeadsReport', {
      user: staff.salesManager(),
      data: {
        AICallingSettings: [{ store_filter_enabled: true, allowed_store_numbers: ['7001'] }],
        Lead: [
          { id: 'nophone', status: 'New', store_number: '7001' },
          { id: 'dnc', status: 'New', phone: '5', ai_do_not_call: true },
          { id: 'store', status: 'New', phone: '5', store_number: '9999' },
          { id: 'nocons', status: 'Pending', phone: '5', store_number: '7001' },
          { id: 'failed', status: 'New', phone: '5', store_number: '7001', assigned_to_email: 'c@example.test' },
          { id: 'queued', status: 'New', phone: '5', store_number: '7001', assigned_to_email: 'c@example.test' },
          { id: 'enq', status: 'New', phone: '5', store_number: '7001', assigned_to_email: 'c@example.test' },
          { id: 'reached', status: 'New', phone: '5', store_number: '7001', assigned_to_email: 'c@example.test' },
          { id: 'old', status: 'New', created_date: daysAgo(30) },
          { id: 'sold', status: 'Sold' },
        ],
        AICallLog: [{ lead_id: 'failed', call_status: 'no-answer' }, { lead_id: 'reached', call_status: 'answered' }],
        AICallQueue: [{ lead_id: 'queued', status: 'queued' }],
      },
    });
    const r = (await fn.call({ days: 14 })).json;
    const by = Object.fromEntries(r.report.map((x) => [x.lead_id, x.reason_category]));
    expect(by).toEqual({ nophone: 'no_phone', dnc: 'do_not_call', store: 'store_not_enabled', nocons: 'no_consultant', failed: 'call_attempts_failed', queued: 'queued_waiting', enq: 'enqueue_failed' });
    expect(r.report.find((x) => x.lead_id === 'enq').can_enqueue).toBe(true);
    expect(r.total).toBe(7);
  });
});

describe('saveAICallingSettings / saveAICallingStores', () => {
  it('upserts the single settings row and replaces the question set', async () => {
    const { env, fn } = await setup('saveAICallingSettings', {
      user: staff.admin(),
      data: { AICallingSettings: [{ id: 's1', max_attempts: 3 }], AIQualificationQuestion: [{ question_text: 'old' }] },
    });
    const res = await fn.call({ settings: { max_attempts: 5 }, questions: [{ question_text: 'Budget?', lead_type: 'Bath Remodel' }, { question_text: 'Timeline?', is_active: false }] });
    expect(res.json).toEqual({ ok: true, settings_id: 's1' });
    expect(env.records('AICallingSettings')).toEqual([expect.objectContaining({ id: 's1', max_attempts: 5, updated_by_email: 'admin@example.test' })]);
    const qs = env.records('AIQualificationQuestion');
    expect(qs.map((q) => q.question_text)).toEqual(['Budget?', 'Timeline?']);
    expect(qs[0]).toMatchObject({ question_key: 'q0_bathremodel', required: 'required', sort_order: 0, is_active: true });
    expect(qs[1]).toMatchObject({ question_key: 'q1_all', is_active: false });
  });

  it('store allow-list is trimmed, de-duplicated and turns the filter on', async () => {
    const { env, fn } = await setup('saveAICallingStores', { user: staff.admin() });
    expect((await fn.call({ store_numbers: 'x' })).status).toBe(400);
    expect((await fn.call({ store_numbers: [' 7001', '7001', 7002, ''] })).json).toEqual({ ok: true, count: 2 });
    expect(env.records('AICallingSettings')[0]).toMatchObject({ store_filter_enabled: true, allowed_store_numbers: ['7001', '7002'] });
  });
});

describe('recordings, live listen and call details (P2)', () => {
  const data = {
    AICallLog: [{ id: 'log1', vapi_call_id: 'v1', lead_id: 'L1', consultant_email: 'rep@example.test', recording_url: 'https://r2.example.test/rec', transcript_text: 'full transcript', summary: 'short' }],
    AICallQueue: [{ id: 'q1', locked_by_call_id: 'v-live', last_call_id: 'log1' }],
    Lead: [{ id: 'L1', customer_name: 'Lead Test', phone: '555-0100' }],
  };

  it('getAICallDetails: assigned consultant sees summary but no recording/transcript; other reps refused', async () => {
    const rep = await setup('getAICallDetails', { user: staff.rep(), data });
    const r = (await rep.fn.call({ call_log_id: 'log1' })).json;
    expect(r.log.summary).toBe('short');
    expect(r.log.recording_url).toBeUndefined();
    expect(r.log.transcript_text).toBeUndefined();
    expect(r.can_view_recording).toBe(false);
    const other = await setup('getAICallDetails', { user: staff.rep2(), data });
    expect((await other.fn.call({ call_log_id: 'log1' })).status).toBe(403);
    const mgr = await setup('getAICallDetails', { user: staff.salesManager(), data });
    expect((await mgr.fn.call({ call_log_id: 'log1' })).json.log.transcript_text).toBe('full transcript');
  });

  it('getAICallRecordingUrl returns the Vapi signed redirect URL for managers only', async () => {
    process.env.VAPI_API_KEY = 'vapi_test';
    const rep = await setup('getAICallRecordingUrl', { user: staff.rep(), data });
    expect((await rep.fn.call({ call_log_id: 'log1' })).status).toBe(403);
    const { env, fn } = await setup('getAICallRecordingUrl', { user: staff.dataAdmin(), data });
    env.onFetch(/call\/v1\/mono-recording/, () => ({ status: 302, headers: { location: 'https://signed.example.test/a.wav' } }));
    expect((await fn.call({ call_log_id: 'log1' })).json).toEqual({ url: 'https://signed.example.test/a.wav' });
    expect(env.fetchCalls(/mono-recording/)[0].headers.authorization).toBe('Bearer vapi_test');
  });

  it('getAICallListenUrl prefers the live queue call id and reports monitor state', async () => {
    process.env.VAPI_API_KEY = 'vapi_test';
    const { env, fn } = await setup('getAICallListenUrl', { user: staff.admin(), data });
    env.onFetch(/call\/v-live$/, () => ({ json: { status: 'in-progress', monitor: { listenUrl: 'wss://listen.example.test', controlUrl: 'https://ctl' } } }));
    const r = (await fn.call({ queue_id: 'q1' })).json;
    expect(r).toEqual({ vapi_call_id: 'v-live', call_log_id: 'log1', status: 'in-progress', is_live: true, monitorEnabled: true, listenUrl: 'wss://listen.example.test', controlUrl: 'https://ctl' });
    env.onFetch(/call\/v1$/, () => ({ json: { status: 'ended' } }));
    expect((await fn.call({ call_log_id: 'log1' })).json).toMatchObject({ is_live: false, monitorEnabled: false });
    expect((await fn.call({})).status).toBe(400);
    const rep = await setup('getAICallListenUrl', { user: staff.rep(), data });
    expect((await rep.fn.call({ queue_id: 'q1' })).status).toBe(403);
  });
});

describe('retryFailedLeadCall', () => {
  const data = (lead = {}, queue = {}) => ({
    Lead: [{ id: 'L1', phone: '+15555550100', status: 'New', ...lead }],
    AICallQueue: [{ id: 'q1', lead_id: 'L1', status: 'failed', attempts: 1, max_attempts: 3, last_outcome: 'no_answer', ...queue }],
  });

  it('re-queues an eligible lead within calling hours for the next retry slot', async () => {
    atTime('2026-11-18T16:00:00Z'); // Wed 11:00 Toronto
    const { env, fn } = await setup('retryFailedLeadCall', { user: staff.admin(), data: data() });
    const r = (await fn.call({ queue_id: 'q1' })).json;
    expect(r.ok).toBe(true);
    const q = env.records('AICallQueue')[0];
    expect(q).toMatchObject({ status: 'queued', last_outcome: '' });
    expect(Date.parse(q.next_attempt_after) - Date.parse('2026-11-18T16:00:00Z')).toBe(24 * 3600 * 1000);
  });

  it('respects queue Do-Not-Call, max attempts and calling hours unless forced', async () => {
    atTime('2026-11-19T03:00:00Z'); // 22:00 Toronto
    const dnc = await setup('retryFailedLeadCall', { data: data({}, { do_not_call: true }) });
    expect((await dnc.fn.call({ queue_id: 'q1', force: true })).json.reason).toBe('do_not_call');
    const max = await setup('retryFailedLeadCall', { data: data({}, { attempts: 3 }) });
    expect((await max.fn.call({ queue_id: 'q1' })).json.reason).toBe('max_attempts_reached');
    const late = await setup('retryFailedLeadCall', { data: data() });
    expect((await late.fn.call({ queue_id: 'q1' })).json.reason).toBe('Outside calling hours');
    expect(late.env.writes('AICallQueue')).toEqual([]);
  });

  // When fixed, change it.fails to it
  // retryFailedLeadCall/entry.ts:24-26: force skips isLeadEligible entirely, which is where the
  // Lead-level ai_do_not_call flag is checked; only the queue row's own flag is honoured.
  it.fails('KNOWN BUG NEW-ADM-7: a forced retry never re-queues a lead marked Do Not Call on the lead record', async () => {
    const { env, fn } = await setup('retryFailedLeadCall', { user: staff.admin(), data: data({ ai_do_not_call: true }) });
    await fn.call({ queue_id: 'q1', force: true });
    expect(env.records('AICallQueue')[0].status).not.toBe('queued');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S7: an anonymous caller cannot re-queue AI calls', async () => {
    const { env, fn } = await setup('retryFailedLeadCall', { data: data() });
    const res = await fn.call({ queue_id: 'q1', force: true }, { anonymous: true });
    expect(env.writes('AICallQueue')).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });
});

describe('transferQualifiedLead', () => {
  const data = (over = {}) => ({
    AICallingSettings: [{ live_transfer_enabled: true, ...over }],
    AICallLog: [{ id: 'log1', lead_id: 'L1', vapi_call_id: 'v1', consultant_email: 'rep@example.test' }],
    Lead: [{ id: 'L1', customer_name: 'Transfer Test', region: 'Ontario' }],
  });

  it('disabled setting: nothing happens', async () => {
    const { env, fn } = await setup('transferQualifiedLead', { data: { ...data(), AICallingSettings: [{}] } });
    expect((await fn.call({ call_log_id: 'log1' })).json).toEqual({ ok: false, reason: 'live_transfer_disabled' });
    expect(env.writes()).toEqual([]);
  });

  it('within hours: transfers to the consultant phone and marks the log', async () => {
    atTime('2026-11-18T16:00:00Z'); // Wed 11:00 Toronto
    const { env, fn } = await setup('transferQualifiedLead', { users: [staff.rep({ phone: '+15555550199' })], data: data(), secrets: { VAPI_API_KEY: 'k' } });
    env.onFetch(/call\/v1\/transfer/, () => ({ json: { ok: true } }));
    expect((await fn.call({ call_log_id: 'log1' })).json).toEqual({ ok: true, transferred_to: '+15555550199' });
    expect(env.fetchCalls(/transfer/)[0].json).toEqual({ number: '+15555550199' });
    expect(env.records('AICallLog')[0]).toMatchObject({ transfer_result: 'success', call_status: 'transferred' });
  });

  it('outside transfer hours: urgent callback notification to the consultant instead', async () => {
    atTime('2026-11-18T23:30:00Z'); // 18:30 Toronto
    const { env, fn } = await setup('transferQualifiedLead', { users: [staff.rep({ phone: '1' })], data: data() });
    expect((await fn.call({ call_log_id: 'log1' })).json).toMatchObject({ ok: false, reason: 'outside_transfer_hours', urgent_task_created: true });
    expect(env.records('Notification')[0]).toMatchObject({ user_email: 'rep@example.test', type: 'ai_call' });
    expect(env.records('Notification')[0].message).toMatch(/Transfer Test/);
    expect(env.records('AICallLog')[0].transfer_result).toBe('failed:outside_hours');
    expect(env.fetchCalls(/transfer/)).toEqual([]);
  });

  it('transfer hours use the lead province time zone (BC lead at 15:30 Vancouver is in hours)', async () => {
    atTime('2026-11-18T23:30:00Z');
    const d = data();
    d.Lead[0].region = 'British Columbia';
    const { env, fn } = await setup('transferQualifiedLead', { users: [staff.rep()], data: d });
    expect((await fn.call({ call_log_id: 'log1' })).json.reason).toBe('no_transfer_number');
    expect(env.records('AICallLog')[0].transfer_result).toBe('failed:no_number');
  });

  it('Vapi failure creates an urgent callback', async () => {
    atTime('2026-11-18T16:00:00Z');
    const { env, fn } = await setup('transferQualifiedLead', { users: [staff.rep({ phone: '1' })], data: data() });
    env.onFetch(/transfer/, () => ({ status: 500, json: {} }));
    expect((await fn.call({ call_log_id: 'log1' })).json.reason).toBe('transfer_failed');
    expect(env.records('Notification')[0].message).toMatch(/transfer failed/);
  });
});

describe('bookAICallAppointment', () => {
  const data = () => ({
    Lead: [{ id: 'L1', customer_name: 'Book Test', email: 'lead@example.test', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', latitude: 0, longitude: 0 }],
    AICallLog: [{ id: 'log1', lead_id: 'L1' }],
  });

  it('refuses same-day and past dates', async () => {
    atTime('2026-11-18T16:00:00Z');
    const { env, fn } = await setup('bookAICallAppointment', { data: data() });
    const res = await fn.call({ lead_id: 'L1', date: '2026-11-18' });
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ reason: 'same_day_booking_not_allowed', earliest_date: '2026-11-19' });
    expect(env.writes('Lead')).toEqual([]);
  });

  it('books the visit on the lead, flags the call log and emails lead + consultant', async () => {
    atTime('2026-11-18T16:00:00Z');
    const { env, fn } = await setup('bookAICallAppointment', { data: data() });
    // no coordinates and geocoding answers nothing -> no route revalidation
    const res = await fn.call({ lead_id: 'L1', date: '2026-11-20', start_time: '13:30' });
    expect(res.json).toMatchObject({ ok: true, date: '2026-11-20', start_time: '13:30', end_time: '14:30', shifted: false });
    expect(env.records('Lead')[0]).toMatchObject({ site_visit_date: '2026-11-20', site_visit_start_time: '13:30', site_visit_end_time: '14:30', site_visit_booked_by_ai: true });
    expect(env.records('AICallLog')[0]).toMatchObject({ appointment_requested: true, appointment_id: 'L1' });
    const mails = env.emails();
    expect(mails.map((m) => m.to[0])).toEqual(['lead@example.test', 'rep@example.test']);
    expect(mails[0].body).toContain('2026-11-20 at 13:30');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: at 8pm Toronto, tomorrow (Toronto date) is still bookable', async () => {
    atTime('2026-11-19T01:00:00Z'); // 2026-11-18 20:00 Toronto
    const { fn } = await setup('bookAICallAppointment', { data: data() });
    const res = await fn.call({ lead_id: 'L1', date: '2026-11-19', send_confirm: false });
    expect(res.status).toBe(200);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S7: an anonymous caller cannot overwrite a lead site visit or email the customer', async () => {
    atTime('2026-11-18T16:00:00Z');
    const { env, fn } = await setup('bookAICallAppointment', { data: data() });
    const res = await fn.call({ lead_id: 'L1', date: '2026-11-25' }, { anonymous: true });
    expect(env.writes('Lead')).toEqual([]);
    expect(env.emails()).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: AI auto-booking setting (A-P3)', () => {
    it('books even when auto_book_appointments is off', async () => {
      atTime('2026-11-18T16:00:00Z');
      const { env, fn } = await setup('bookAICallAppointment', { data: { ...data(), AICallingSettings: [{ auto_book_appointments: false }] } });
      await fn.call({ lead_id: 'L1', date: '2026-11-20', send_confirm: false });
      expect(env.records('Lead')[0].site_visit_date).toBe('2026-11-20');
    });
  });
});

describe('vapiCheckAvailability', () => {
  it('answers in Vapi tool shape; with no lead context returns an error result', async () => {
    const { fn } = await setup('vapiCheckAvailability');
    const r = (await fn.call({ message: { toolCalls: [{ id: 'tc1', function: { name: 'checkAvailability', arguments: {} } }] } })).json;
    expect(r.results[0].toolCallId).toBe('tc1');
    expect(JSON.parse(r.results[0].result)).toEqual({ error: 'No lead context available.' });
  });

  it('with no route-validated slots offers general dates starting tomorrow (never today)', async () => {
    atTime('2026-11-18T16:00:00Z'); // Wednesday
    const { fn } = await setup('vapiCheckAvailability', { data: { Lead: [{ id: 'L1', assigned_to_name: 'Test Rep', renovation_type: 'Bath' }] } });
    const r = (await fn.call({ lead_id: 'L1', message: { toolCalls: [{ id: 'tc', function: { arguments: { date: '2026-11-18' } } }] } })).json;
    const payload = JSON.parse(r.results[0].result);
    expect(payload.available_dates).toEqual(['2026-11-19', '2026-11-20', '2026-11-23']);
    expect(payload.consultant).toBe('Test Rep');
    expect(payload.message).toMatch(/general availability/);
  });
});

describe('findBestAppointment / getConsultantRoutes', () => {
  it('validate their required payload', async () => {
    const a = await setup('findBestAppointment', { data: { Lead: [] } });
    expect((await a.fn.call({})).status).toBe(400);
    expect((await a.fn.call({ lead_id: 'nope' })).status).toBe(500); // Lead.get rejects with 404 -> caught as 500
    const b = await setup('getConsultantRoutes');
    expect((await b.fn.call({ start_date: '2026-11-18' })).status).toBe(400);
  });

  it('getConsultantRoutes returns an empty route set when nobody has appointments', async () => {
    const { fn } = await setup('getConsultantRoutes', { user: staff.admin() });
    const r = await fn.call({ start_date: '2026-11-18', end_date: '2026-11-19' });
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
  });
});
