// AI call outcomes and AI site-visit booking.
//
// Functions covered: processLeadCallOutcome, vapiBookAppointment
//   (plus base44/shared/aiCalling.ts scoring/outcome rules and the slot checks in
//   base44/shared/routeScheduling.ts that the booking tool uses).
// Finding IDs: A1 (empty/unanswered calls scored, "unknown" counted as owner), A3 (outcome
//   processed twice duplicates messages), A7 (raw date text stored; books with no free slot),
//   AI-P3 (auto_book_appointments setting ignored), S7 (booking tool has no caller check),
//   D6 (UTC "today" in the evening). NEW-AI-1: a customer who asked for a visit but whose
//   booking did not complete is dropped silently.
//
// Plain English: after each AI call the system decides Qualified / Nurture / Voicemail etc.,
// updates the lead, retries or closes the call-queue row, and tells the consultant. The booking
// tool writes the site visit on the lead and emails the customer and consultant. These tests
// pin down those outcomes with exact values. Whether a "Hot Lead" without a booked visit should
// count as qualified is an owner decision, so it is recorded as CURRENT BEHAVIOUR.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFunction, setup, useHarness } from './_helpers.js';

useHarness();
afterEach(() => vi.useRealTimers());

const NOW = '2026-11-17T15:00:00.000Z'; // Tue 10:00 Toronto
const freeze = (iso = NOW) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); };

const consultantEmail = 'consultant@example.test';
const baseLead = (o = {}) => ({
  id: 'lead1', customer_name: 'Pat Example', phone: '+15555550100', email: 'pat@example.test', address: '1 Test St',
  status: 'New', region: 'Ontario', renovation_type: '3PC Bathroom', conversation: [],
  assigned_to_email: consultantEmail, assigned_to_name: 'Casey Consultant', ...o,
});
const settingsRow = (o = {}) => ({ retry_interval_hours: 6, escalation_contact_emails: ['escalation@example.test'], ...o });
const midAnswers = { ownership: 'renting', timeline: 'in a few months', budget: 'not sure' };
const strongAnswers = { ownership: 'Yes, I own it', timeline: 'ASAP', budget: '$15,000', availability: 'weekday mornings', interest_level: 'high' };

async function outcome({ log = {}, leadOver = {}, queueOver = {}, extra = {}, settingsOver = {}, integrations } = {}) {
  const { env, fn } = await setup('processLeadCallOutcome', {
    integrations,
    data: {
      AICallingSettings: [settingsRow(settingsOver)],
      Lead: [baseLead(leadOver)],
      AICallQueue: [{ id: 'aq1', lead_id: 'lead1', status: 'calling', attempts: 1, max_attempts: 3, locked_by_call_id: 'c1', ...queueOver }],
      AICallLog: [{ id: 'log1', lead_id: 'lead1', queue_id: 'aq1', consultant_email: consultantEmail, attempt_number: 1, ...log }],
      ...extra,
    },
  });
  const res = await fn.call({ call_log_id: 'log1' });
  return {
    env, res,
    lead: env.records('Lead')[0],
    queue: env.records('AICallQueue')[0],
    callLog: env.records('AICallLog')[0],
    notifications: env.records('Notification'),
  };
}

describe('processLeadCallOutcome', () => {
  it('a booked site visit on an answered call is Qualified: lead marked qualified and In Progress, queue closed, consultant notified, pinned and emailed', async () => {
    freeze();
    const r = await outcome({
      log: { call_status: 'answered', appointment_id: 'lead1', structured_answers: strongAnswers, summary: 'Wants a full bath reno.' },
      extra: { Quote: [{ id: 'qt1', lead_id: 'lead1' }] },
    });
    expect(r.res.json).toMatchObject({ ok: true, outcome: 'Qualified', score: 100 });
    expect(r.callLog).toMatchObject({ qualification_outcome: 'Qualified', qualification_score: 100 });
    expect(r.callLog.score_explanation).toContain('Ownership/authority: confirmed (+14/14)');
    expect(r.lead).toMatchObject({ status: 'In Progress', ai_qualified_at: NOW, ai_last_contacted_at: NOW });
    expect(r.lead.conversation).toEqual([expect.objectContaining({ sender: 'AI Assistant', content: 'AI call 1: Qualified (score 100). Wants a full bath reno.' })]);
    expect(r.queue).toMatchObject({ status: 'completed', last_outcome: 'qualified', locked_by_call_id: null, last_contacted_at: NOW });
    expect(r.notifications).toEqual([expect.objectContaining({ user_email: consultantEmail, message: 'AI call with Pat Example — Qualified (score 100). Follow-up required.' })]);
    expect(r.env.records('ActionPin')[0]).toMatchObject({ item_id: 'ai-call-log1', quote_id: 'qt1', is_active: true, message: expect.stringContaining('Qualified, score 100') });
    const [mail] = r.env.emails();
    expect(mail.to).toEqual([consultantEmail]);
    expect(mail.subject).toBe('AI Lead Call — Qualified: Pat Example');
    expect(mail.body).toContain('<strong>Score:</strong> 100/100');
  });

  it('an answered call that scores in the Qualified band but booked nothing is downgraded to Nurture: no notification, queue closed', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', structured_answers: midAnswers } });
    // 12 area + 12 type + 4 renting + 10 months + 4 budget + 5 no times + 12 contact + 8 offered + 3 interest = 70
    expect(r.res.json.score).toBe(70);
    expect(r.res.json.outcome).toBe('Nurture');
    expect(r.lead.ai_qualified_at).toBeUndefined();
    expect(r.lead.status).toBe('New');
    expect(r.queue.status).toBe('completed');
    expect(r.notifications).toEqual([]);
    expect(r.env.emails()).toEqual([]);
  });

  it('voicemail is never scored even with answers, is retried after the retry interval, and nudges the consultant', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'voicemail', structured_answers: strongAnswers } });
    expect(r.res.json).toMatchObject({ outcome: 'Voicemail', score: 0, explanation: '' });
    expect(r.queue).toMatchObject({ status: 'queued', last_outcome: 'voicemail', scheduled_call_at: '2026-11-17T21:00:00.000Z', next_attempt_after: '2026-11-17T21:00:00.000Z' });
    expect(r.lead.ai_last_contacted_at).toBeUndefined();
    expect(r.notifications).toEqual([expect.objectContaining({ user_email: consultantEmail, message: 'AI call to Pat Example — Voicemail. Retry scheduled.' })]);
    expect(r.env.emails()).toEqual([]);
    // No transcript: a minimal summary is written instead of calling the AI.
    expect(r.callLog.summary).toBe('Call ended — Voicemail. Captured: ownership: Yes, I own it; timeline: ASAP; budget: $15,000; availability: weekday mornings; interest_level: high.');
    expect(r.env.integrationCalls('InvokeLLM')).toEqual([]);
  });

  it('no answer on the last attempt fails the queue row and escalates by notification and email', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'busy', attempt_number: 3 }, queueOver: { attempts: 3, max_attempts: 3 } });
    expect(r.res.json.outcome).toBe('No Answer');
    expect(r.queue.status).toBe('failed');
    expect(r.notifications.map((n) => [n.user_email, n.message])).toEqual([
      [consultantEmail, 'AI call to Pat Example — No Answer. Max attempts reached; manual follow-up needed.'],
      ['escalation@example.test', 'AI call queue for Pat Example exhausted (3 attempts, last: No Answer). Manual follow-up recommended.'],
    ]);
    const [mail] = r.env.emails();
    expect(mail).toMatchObject({ to: [consultantEmail], subject: 'AI Lead Call — No Answer: Pat Example (max attempts reached)' });
  });

  it('a customer opt-out stops everything: lead and queue marked Do-Not-Call, nothing sent', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', opt_out_detected: true, structured_answers: strongAnswers } });
    expect(r.res.json).toEqual({ ok: true, outcome: 'Do Not Call' });
    expect(r.lead).toMatchObject({ ai_do_not_call: true, ai_opt_out_at: NOW });
    expect(r.queue).toMatchObject({ status: 'do_not_call', do_not_call: true, last_outcome: 'opt_out', locked_by_call_id: null });
    expect(r.callLog).toMatchObject({ qualification_outcome: 'Do Not Call', call_status: 'opt_out' });
    expect(r.notifications).toEqual([]);
    expect(r.env.emails()).toEqual([]);
  });

  it('wrong number closes the queue row without retry or alert; the lead status is left alone', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'wrong_number' } });
    expect(r.res.json.outcome).toBe('Wrong Number');
    expect(r.queue).toMatchObject({ status: 'completed', last_outcome: 'wrong_number' });
    expect(r.lead.status).toBe('New');
    expect(r.notifications).toEqual([]);
  });

  it('a safety/leak mention forces Human Review Required and alerts the consultant', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', structured_answers: { notes: 'Active LEAK under the tub' } } });
    expect(r.res.json.outcome).toBe('Human Review Required');
    expect(r.queue.status).toBe('completed');
    expect(r.notifications[0].message).toContain('Human Review Required');
    expect(r.env.emails()[0].subject).toBe('AI Lead Call — Human Review Required: Pat Example');
    expect(r.env.records('ActionPin')).toEqual([]);
  });

  it('with a transcript and no Vapi summary, the AI writes the summary from the transcript and it reaches the consultant email', async () => {
    freeze();
    const r = await outcome({
      log: { call_status: 'answered', appointment_id: 'lead1', structured_answers: strongAnswers, transcript_text: 'user: I want my bathroom redone soon' },
      integrations: { InvokeLLM: () => ({ summary: 'Customer wants bathroom redone soon.' }) },
    });
    const [llm] = r.env.integrationCalls('InvokeLLM');
    expect(llm.args.prompt).toContain('user: I want my bathroom redone soon');
    expect(llm.args.prompt).toContain('Call outcome: Qualified (qualification score 100/100)');
    expect(r.callLog.summary).toBe('Customer wants bathroom redone soon.');
    expect(r.env.emails()[0].body).toContain('Customer wants bathroom redone soon.');
  });

  it('a call log with no lead still closes out the queue row (no score, no lead writes)', async () => {
    freeze();
    const { env, fn } = await setup('processLeadCallOutcome', {
      data: {
        AICallQueue: [{ id: 'aq1', status: 'calling', attempts: 1, max_attempts: 3 }],
        AICallLog: [{ id: 'log1', queue_id: 'aq1', call_status: 'answered' }],
      },
    });
    const res = await fn.call({ call_log_id: 'log1' });
    expect(res.json).toMatchObject({ outcome: 'Not Qualified', score: 0 });
    expect(env.records('AICallQueue')[0].status).toBe('completed');
    expect(env.writes('Lead')).toEqual([]);
  });

  it('requires call_log_id', async () => {
    const { fn } = await setup('processLeadCallOutcome');
    expect((await fn.call({})).status).toBe(400);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A1: an ownership answer of "unknown" is not counted as confirmed ownership', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', structured_answers: { ownership: 'unknown' } } });
    expect(r.callLog.score_explanation).toContain('Ownership/authority: unclear');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A1: an "answered" call with no transcript and no answers is not scored and is retried', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered' } });
    expect(r.res.json.score).toBe(0);
    expect(r.queue.status).toBe('queued');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A3: processing the same call outcome twice sends the consultant one email and adds one timeline entry', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', appointment_id: 'lead1', structured_answers: strongAnswers } });
    const again = await loadFunction('processLeadCallOutcome', r.env);
    await again.call({ call_log_id: 'log1' });
    expect(r.env.emails()).toHaveLength(1);
    expect(r.env.records('Lead')[0].conversation).toHaveLength(1);
  });

  // When fixed, change it.fails to it
  it.fails('NEW-AI-1: a customer who asked for a site visit whose booking did not complete is flagged to the consultant (or retried), not silently closed', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', appointment_requested: true, structured_answers: midAnswers } });
    expect(r.res.json.outcome).toBe('Nurture');
    const consultantTold = r.notifications.some((n) => n.user_email === consultantEmail) || r.env.emails().length > 0;
    expect(consultantTold || r.queue.status === 'queued').toBe(true);
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: which AI outcomes count as "qualified" (brief #16)', () => {
  it('a Hot Lead score (>= 80) with no booked visit still marks the lead qualified, moves it to In Progress and stops calling', async () => {
    freeze();
    const r = await outcome({ log: { call_status: 'answered', structured_answers: strongAnswers } });
    expect(r.res.json).toMatchObject({ outcome: 'Hot Lead', score: 100 });
    expect(r.lead).toMatchObject({ status: 'In Progress', ai_qualified_at: NOW });
    expect(r.queue.status).toBe('completed');
    expect(r.notifications[0].message).toContain('Hot Lead');
  });

  it('a transferred call with a low score is Not Qualified and the queue row is closed', async () => {
    freeze();
    const r = await outcome({ leadOver: { region: '', renovation_type: '', email: '', address: '' }, log: { call_status: 'transferred' } });
    expect(r.res.json.outcome).toBe('Not Qualified');
    expect(r.queue.status).toBe('completed');
  });
});

describe('vapiBookAppointment', () => {
  const TOMORROW = '2026-11-18';
  const coords = { latitude: 43.7, longitude: -79.4 };
  const toolBody = (args, call = { id: 'vcall1', metadata: { lead_id: 'lead1' } }) => ({
    type: 'tool-calls', call, toolCallList: [{ id: 'tc-1', function: { name: 'bookAppointment', arguments: JSON.stringify(args) } }],
  });
  const bookEnv = ({ leads = [baseLead(coords)], settingsOver = { auto_book_appointments: true }, extra = {} } = {}) => setup('vapiBookAppointment', {
    data: {
      AICallingSettings: [settingsRow(settingsOver)],
      Lead: leads,
      AICallLog: [{ id: 'log1', lead_id: 'lead1', vapi_call_id: 'vcall1' }],
      ...extra,
    },
  });
  const result = (res) => {
    expect(res.json.results[0].toolCallId).toBe('tc-1');
    return JSON.parse(res.json.results[0].result);
  };

  it('books the requested free slot on the lead, links the call log and emails customer and consultant', async () => {
    freeze();
    const { env, fn } = await bookEnv();
    const out = result(await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T14:00` })));
    expect(out).toMatchObject({ success: true, booked_date: TOMORROW, booked_start: '14:00', booked_end: '15:00', shifted: false, time_window: 'afternoon', consultant: 'Casey Consultant' });
    expect(out.message).toContain('Tell the customer that Casey Consultant');
    expect(env.records('Lead')[0]).toMatchObject({
      site_visit_date: TOMORROW, site_visit_start_time: '14:00', site_visit_end_time: '15:00', site_visit_time_window: 'afternoon', site_visit_booked_by_ai: true,
    });
    expect(env.records('AICallLog')[0]).toMatchObject({ appointment_requested: true, appointment_id: 'lead1' });
    const mails = env.emails().map((m) => [m.to[0], m.subject]);
    expect(mails).toEqual([
      ['pat@example.test', 'Your Site Visit Confirmation'],
      [consultantEmail, 'Site Visit Booked via AI — Pat Example'],
    ]);
    expect(env.emails()[0].body).toContain(`${TOMORROW} at 14:00`);
  });

  it('a slot that clashes with the consultant\'s existing visit is moved to the nearest valid time and the customer is told', async () => {
    freeze();
    const other = baseLead({ id: 'lead2', customer_name: 'Other Customer', email: 'other@example.test', site_visit_date: TOMORROW, site_visit_start_time: '14:00', site_visit_end_time: '15:00', ...coords });
    const { env, fn } = await bookEnv({ leads: [baseLead(coords), other] });
    const out = result(await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T13:30` })));
    // 60-minute buffer either side of 14:00-15:00 blocks 12:30-15:30 starts; 12:00 is nearest to 13:30.
    expect(out).toMatchObject({ success: true, booked_start: '12:00', booked_end: '13:00', shifted: true, requested_date: TOMORROW });
    expect(out.message).toContain('adjusted to the nearest valid time');
    expect(env.records('Lead').find((l) => l.id === 'lead1').site_visit_start_time).toBe('12:00');
    expect(env.emails()[0].body).toContain('(note: adjusted');
  });

  it('refuses a same-day booking and offers the next working-day slots instead, writing nothing', async () => {
    freeze();
    const { env, fn } = await bookEnv();
    const out = result(await fn.call(toolBody({ DateandTimeOfBooking: '2026-11-17T15:00' })));
    expect(out).toMatchObject({ success: false, rejected: true, reason: 'same_day_booking_not_allowed', earliest_date: TOMORROW });
    expect(out.available_slots).toHaveLength(3);
    expect(out.available_slots.every((s) => s.date >= TOMORROW && s.consultant === 'Casey Consultant')).toBe(true);
    expect(env.writes('Lead')).toEqual([]);
    expect(env.emails()).toEqual([]);
  });

  it('finds the lead through the call log when the call metadata has no lead id; with no context it books nothing', async () => {
    freeze();
    let { env, fn } = await bookEnv();
    let out = result(await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T10:00` }, { id: 'vcall1' })));
    expect(out).toMatchObject({ success: true, time_window: 'morning' });
    expect(env.records('Lead')[0].site_visit_date).toBe(TOMORROW);

    ({ env, fn } = await bookEnv());
    out = result(await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T10:00` }, { id: 'unknown-call' })));
    expect(out).toEqual({ error: 'No lead context available.' });
    expect(env.writes('Lead')).toEqual([]);
  });

  it('a date-only request defaults to 09:00 and evening start times are labelled evening (legacy message shape)', async () => {
    freeze();
    let { env, fn } = await bookEnv();
    const legacy = (args) => ({ message: { type: 'tool-calls', call: { metadata: { lead_id: 'lead1' } }, toolCalls: [{ id: 'tc-1', function: { arguments: args } }] } });
    let out = result(await fn.call(legacy({ date: TOMORROW })));
    expect(out).toMatchObject({ booked_start: '09:00', booked_end: '10:00', time_window: 'morning' });
    ({ env, fn } = await bookEnv());
    out = result(await fn.call(legacy({ DateandTimeOfBooking: `${TOMORROW}T17:30` })));
    expect(out.time_window).toBe('evening');
    expect(env.records('Lead')[0].site_visit_time_window).toBe('evening');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG AI-P3: with auto_book_appointments switched off (the default) the AI cannot book a visit', async () => {
    freeze();
    const { env, fn } = await bookEnv({ settingsOver: { auto_book_appointments: false } });
    await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T14:00` }));
    expect(env.records('Lead')[0].site_visit_date).toBeUndefined();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A7: a spoken date like "next Tuesday at 2pm" is never stored as the site-visit date', async () => {
    freeze();
    const { env, fn } = await bookEnv();
    await fn.call(toolBody({ DateandTimeOfBooking: 'next Tuesday at 2pm' }));
    const stored = env.records('Lead')[0].site_visit_date;
    expect(stored === undefined || /^\d{4}-\d{2}-\d{2}$/.test(stored)).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A7: when the consultant has no free slot that day the visit is not booked anyway', async () => {
    freeze();
    const busy = baseLead({ id: 'lead2', site_visit_date: TOMORROW }); // untimed visit fills the 1-per-day cap
    const { env, fn } = await bookEnv({ leads: [baseLead(coords), busy], settingsOver: { auto_book_appointments: true, max_appointments_per_day: 1 } });
    const out = result(await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T14:00` })));
    expect(out.success).not.toBe(true);
    expect(env.records('Lead').find((l) => l.id === 'lead1').site_visit_date).toBeUndefined();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6 (new instance, routeScheduling.ts:481): at 20:30 Toronto a visit for tomorrow (local) is accepted, not rejected as same-day', async () => {
    freeze('2026-11-18T01:30:00.000Z'); // Tue 20:30 Toronto; UTC date is already Wed
    const { fn } = await bookEnv();
    const out = result(await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T14:00` })));
    expect(out.success).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S7: an anonymous request without the Vapi secret books no site visit and sends no emails', async () => {
    freeze();
    const { env, fn } = await bookEnv();
    await fn.call(toolBody({ DateandTimeOfBooking: `${TOMORROW}T14:00` }), { anonymous: true });
    expect(env.writes('Lead')).toEqual([]);
    expect(env.emails()).toEqual([]);
  });
});
