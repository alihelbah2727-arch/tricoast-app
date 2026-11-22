/**
 * Modules covered: base44/shared/aiCalling.ts (eligibility, calling hours, time
 * zones, settings defaults, Vapi payload/call/webhook helpers, qualification
 * score, outcome bands, retry spacing, opt-out and voicemail detection,
 * consultant booked dates and next free site-visit day).
 * Findings: A1 (empty/unanswered call scored as qualified; "unknown" counts as
 * ownership), A6 (only full province names map to a time zone; no holidays),
 * A3 (retries land on weekends), NEW-G1-1 (budget ranges concatenate digits).
 *
 * Plain English: these are the rules the AI phone agent uses to decide whether
 * it may call a lead now, how it scores the answers, and when it gives up.
 * A lead with full contact details who said nothing on the call still scores
 * 64/100 ("Qualified"). Saying "unknown" to the ownership question earns full
 * ownership points. A budget answer of "between $1,000 and $2,000" is read as
 * $10,002,000. A lead whose region is stored as "BC" is called on Toronto time,
 * three hours early. Statutory holidays are ordinary calling days.
 *
 * Synthetic data only (example.test addresses, 555 numbers).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  ELIGIBLE_STATUSES, regionTimezone, withinCallingHours, isLeadEligible, getSettings,
  resolveConsultant, normalizePhone, splitName, buildVapiCallPayload, createVapiCall,
  extractVapiToolCall, verifyVapiWebhook, computeQualificationScore, outcomeFromScore,
  nextAttemptTime, detectOptOut, detectVoicemailOrNoAnswer, detectionLabel,
  consultantBookedDates, findNextAvailableSlot,
} from '../../base44/shared/aiCalling.ts';

afterEach(() => deactivate());

const settings = (o = {}) => ({
  calling_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  calling_hours_start: '09:00',
  calling_hours_end: '20:00',
  default_timezone: 'America/Toronto',
  ...o,
});
const lead = (o = {}) => ({
  id: 'L1', phone: '416-555-0101', status: 'New', region: 'Ontario',
  customer_name: 'Pat Example', email: 'pat@example.test', address: '1 Test St',
  renovation_type: 'Bathroom', ...o,
});
// Monday 23 Nov 2026 (EST, UTC-5).
const MON_0830_TORONTO = '2026-11-23T13:30:00Z';
const MON_0900_TORONTO = '2026-11-23T14:00:00Z';

function env(opts = {}) {
  const e = createFakeBase44(opts);
  activate(e);
  return e;
}

describe('regionTimezone', () => {
  it('maps the full province / city names', () => {
    expect(regionTimezone('Ontario')).toBe('America/Toronto');
    expect(regionTimezone('British Columbia')).toBe('America/Vancouver');
    expect(regionTimezone('Alberta')).toBe('America/Edmonton');
    expect(regionTimezone('Calgary')).toBe('America/Edmonton');
    expect(regionTimezone('Edmonton')).toBe('America/Edmonton');
    expect(regionTimezone('National')).toBe('America/Toronto');
  });
  it('uses the fallback for missing regions', () => {
    expect(regionTimezone(null)).toBe('America/Toronto');
    expect(regionTimezone(undefined, 'America/Winnipeg')).toBe('America/Winnipeg');
    expect(regionTimezone('', 'America/Halifax')).toBe('America/Halifax');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A6: the abbreviation "BC" resolves to Vancouver time', () => {
    expect(regionTimezone('BC')).toBe('America/Vancouver');
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: which region spellings exist / map to which zone', () => {
    it('abbreviations and unlisted provinces all fall back to Toronto', () => {
      for (const r of ['BC', 'AB', 'ON', 'Manitoba', 'Saskatchewan', 'Quebec', 'british columbia']) {
        expect(regionTimezone(r)).toBe('America/Toronto');
      }
    });
  });
});

describe('withinCallingHours', () => {
  it('opens at 09:00 Toronto time on a weekday (08:30 is closed)', () => {
    expect(withinCallingHours(settings(), 'Ontario', MON_0830_TORONTO)).toBe(false);
    expect(withinCallingHours(settings(), 'Ontario', MON_0900_TORONTO)).toBe(true);
  });
  it('end time is inclusive to the minute (20:00 open, 20:01 closed)', () => {
    expect(withinCallingHours(settings(), 'Ontario', '2026-11-24T01:00:00Z')).toBe(true); // Mon 20:00 EST
    expect(withinCallingHours(settings(), 'Ontario', '2026-11-24T01:00:59Z')).toBe(true);
    expect(withinCallingHours(settings(), 'Ontario', '2026-11-24T01:01:00Z')).toBe(false);
  });
  it('follows daylight time: 13:00Z is 09:00 in July but 08:00 in November', () => {
    expect(withinCallingHours(settings(), 'Ontario', '2026-07-06T13:00:00Z')).toBe(true);
    expect(withinCallingHours(settings(), 'Ontario', '2026-11-23T13:00:00Z')).toBe(false);
  });
  it('uses the lead region time zone: 09:00 Toronto is 06:00 Vancouver', () => {
    expect(withinCallingHours(settings(), 'British Columbia', MON_0900_TORONTO)).toBe(false);
    expect(withinCallingHours(settings(), 'British Columbia', '2026-11-23T17:00:00Z')).toBe(true); // 09:00 PST
    // 19:30 Toronto is 17:30 Edmonton.
    expect(withinCallingHours(settings({ calling_hours_end: '18:00' }), 'Alberta', '2026-11-24T00:30:00Z')).toBe(true);
    expect(withinCallingHours(settings({ calling_hours_end: '18:00' }), 'Ontario', '2026-11-24T00:30:00Z')).toBe(false);
  });
  it('uses the local weekday, not the UTC one (Fri 21:00 Vancouver = Sat 05:00Z)', () => {
    const s = settings({ calling_hours_end: '21:30' });
    expect(withinCallingHours(s, 'British Columbia', '2026-11-28T05:00:00Z')).toBe(true);
  });
  it('weekends are closed unless listed in calling_days', () => {
    const sat = '2026-11-21T15:00:00Z'; // Sat 10:00
    expect(withinCallingHours(settings(), 'Ontario', sat)).toBe(false);
    expect(withinCallingHours(settings({ calling_days: ['sat'] }), 'Ontario', sat)).toBe(true);
    // Missing calling_days falls back to Mon–Fri.
    expect(withinCallingHours(settings({ calling_days: undefined }), 'Ontario', sat)).toBe(false);
  });
  it('invalid / missing hour strings fall back to 09:00–20:00', () => {
    const s = settings({ calling_hours_start: '9am', calling_hours_end: '24:00' });
    expect(withinCallingHours(s, 'Ontario', MON_0830_TORONTO)).toBe(false);
    expect(withinCallingHours(s, 'Ontario', MON_0900_TORONTO)).toBe(true);
    expect(withinCallingHours(s, 'Ontario', '2026-11-24T01:30:00Z')).toBe(false);
    expect(withinCallingHours(settings({ calling_hours_start: '12:75' }), 'Ontario', MON_0900_TORONTO)).toBe(true);
  });
  it('unknown region uses settings.default_timezone', () => {
    const s = settings({ default_timezone: 'America/Vancouver' });
    expect(withinCallingHours(s, 'Nowhere', MON_0900_TORONTO)).toBe(false);
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A6: a "BC" lead is not called at 06:00 Pacific', () => {
    expect(withinCallingHours(settings(), 'BC', MON_0900_TORONTO)).toBe(false);
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: statutory holidays', () => {
    it('Christmas Day (Fri 25 Dec 2026) 10:00 is an ordinary calling slot', () => {
      expect(withinCallingHours(settings(), 'Ontario', '2026-12-25T15:00:00Z')).toBe(true);
    });
    it('Canada Day (Wed 1 Jul 2026) 10:00 is an ordinary calling slot', () => {
      expect(withinCallingHours(settings(), 'Ontario', '2026-07-01T14:00:00Z')).toBe(true);
    });
  });
});

describe('isLeadEligible', () => {
  const s = settings();
  it('exposes the eligible statuses', () => {
    expect(ELIGIBLE_STATUSES).toEqual(['New', 'Pending']);
  });
  it('checks each gate in order with a clear reason', () => {
    expect(isLeadEligible(null, s, MON_0900_TORONTO)).toEqual({ eligible: false, reason: 'Lead not found' });
    expect(isLeadEligible(lead({ phone: '' }), s, MON_0900_TORONTO).reason).toBe('No phone number');
    expect(isLeadEligible(lead({ ai_do_not_call: true }), s, MON_0900_TORONTO).reason).toBe('Lead marked Do Not Call');
    expect(isLeadEligible(lead({ status: 'Sold' }), s, MON_0900_TORONTO).reason).toBe('Status Sold not eligible');
    expect(isLeadEligible(lead({ ai_qualified_at: '2026-11-01' }), s, MON_0900_TORONTO).reason).toBe('Lead already qualified');
    expect(isLeadEligible(lead(), s, MON_0830_TORONTO).reason).toBe('Outside calling hours');
    expect(isLeadEligible(lead({ status: 'Pending' }), s, MON_0900_TORONTO)).toEqual({ eligible: true });
  });
  it('skipCallingHours lets an after-hours lead be queued', () => {
    expect(isLeadEligible(lead(), s, MON_0830_TORONTO, { skipCallingHours: true })).toEqual({ eligible: true });
  });
  it('store allow-list: only listed stores, trimmed; empty list allows none', () => {
    const f = settings({ store_filter_enabled: true, allowed_store_numbers: ['7001'] });
    expect(isLeadEligible(lead({ store_number: ' 7001 ' }), f, MON_0900_TORONTO).eligible).toBe(true);
    expect(isLeadEligible(lead({ store_number: 7001 }), f, MON_0900_TORONTO).eligible).toBe(true);
    expect(isLeadEligible(lead({ store_number: '7002' }), f, MON_0900_TORONTO).reason).toBe('Store not enabled for AI calling');
    expect(isLeadEligible(lead({ store_number: null }), f, MON_0900_TORONTO).reason).toBe('Store not enabled for AI calling');
    const none = settings({ store_filter_enabled: true, allowed_store_numbers: undefined });
    expect(isLeadEligible(lead({ store_number: '7001' }), none, MON_0900_TORONTO).eligible).toBe(false);
  });
});

describe('getSettings', () => {
  it('returns the documented defaults when no settings row exists (Vapi ids from secrets)', async () => {
    const e = env({ secrets: { VAPI_ASSISTANT_ID: 'asst-secret', VAPI_PHONE_NUMBER_ID: 'ph-secret' } });
    const s = await getSettings(e.client);
    expect(s).toMatchObject({
      automatic_calling_enabled: false,
      calling_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      calling_hours_start: '09:00', calling_hours_end: '20:00',
      default_timezone: 'America/Toronto', max_attempts: 3, retry_interval_hours: 24,
      voicemail_on_attempts: [2], live_transfer_enabled: false,
      qualification_thresholds: { hot: 80, qualified: 60, nurture: 40 },
      recording_enabled: true, auto_book_appointments: false, escalation_contact_emails: [],
      vapi_assistant_id: 'asst-secret', vapi_phone_number_id: 'ph-secret',
      consultation_duration_minutes: 60, travel_buffer_minutes: 15, max_drive_minutes: 60,
      consultant_working_hours_start: '08:00', consultant_working_hours_end: '18:00',
      max_appointments_per_day: 5, geo_optimization_enabled: true, geo_weight: 0.5,
      service_territories: [], store_filter_enabled: false, allowed_store_numbers: [],
    });
  });
  it('keeps explicit zero / false values, ignores empty arrays and non-numeric geo_weight', async () => {
    const e = env({
      data: {
        AICallingSettings: [{
          automatic_calling_enabled: true, calling_days: [], max_attempts: 0, retry_interval_hours: 0,
          voicemail_on_attempts: [], recording_enabled: false, geo_weight: '0.7',
          allowed_store_numbers: [7001, ' 7002 '], vapi_assistant_id: 'asst-row', store_filter_enabled: true,
        }],
      },
      secrets: { VAPI_ASSISTANT_ID: 'asst-secret' },
    });
    const s = await getSettings(e.client);
    expect(s.automatic_calling_enabled).toBe(true);
    expect(s.calling_days).toEqual(['mon', 'tue', 'wed', 'thu', 'fri']);
    expect(s.max_attempts).toBe(0);
    expect(s.retry_interval_hours).toBe(0);
    expect(s.voicemail_on_attempts).toEqual([2]);
    expect(s.recording_enabled).toBe(false);
    expect(s.geo_weight).toBe(0.5);
    expect(s.allowed_store_numbers).toEqual(['7001', '7002']);
    expect(s.vapi_assistant_id).toBe('asst-row');
    expect(s.vapi_phone_number_id).toBe('');
  });
});

describe('resolveConsultant', () => {
  it('keeps an existing assignment without calling the router', async () => {
    const e = env();
    const r = await resolveConsultant(e.client, { assigned_to_email: 'rep@example.test' });
    expect(r).toEqual({ email: 'rep@example.test', name: '', reason: 'existing_assignment', previous: null, score: 0 });
    expect(e.calls((c) => c.entity === 'StoreCatalog')).toHaveLength(0);
  });
  it('routes through autoAssignRep (store match) and reports none when nobody fits', async () => {
    const e = env({
      users: [{ email: 'rep@example.test', full_name: 'Test Rep', role: 'user' }],
      data: { StoreCatalog: [{ store_number: '7001', status: 'Active', representative_emails: ['rep@example.test'] }] },
    });
    expect(await resolveConsultant(e.client, { store_number: '7001' }))
      .toEqual({ email: 'rep@example.test', name: 'Test Rep', reason: 'store', previous: null, score: 0 });
    expect(await resolveConsultant(e.client, { store_number: '9999' }))
      .toEqual({ email: null, name: null, reason: 'none', previous: null, score: 0 });
  });
});

describe('normalizePhone / splitName', () => {
  it('normalizes North American numbers to E.164', () => {
    expect(normalizePhone('(416) 555-0199')).toBe('+14165550199');
    expect(normalizePhone('1-416-555-0199')).toBe('+14165550199');
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone('call me')).toBeNull();
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: malformed numbers are still dialled', () => {
    it('a 7-digit local number becomes "+5550199" instead of being rejected', () => {
      expect(normalizePhone('555-0199')).toBe('+5550199');
    });
  });
  it('splitName splits on runs of whitespace', () => {
    expect(splitName('  Pat  Q  Example ')).toEqual({ first: 'Pat', last: 'Q Example' });
    expect(splitName('Cher')).toEqual({ first: 'Cher', last: '' });
    expect(splitName(null)).toEqual({ first: '', last: '' });
  });
});

describe('buildVapiCallPayload', () => {
  const base = (o = {}) => ({
    lead: lead({ project_type: 'Bathroom Renovation', store_number: '7001', store_name: 'Test Store', city: 'Testville', notes: '', ...o.lead }),
    consultant: o.consultant ?? { name: 'Sam Consultant', phone: '555-0102', email: 'sam@example.test' },
    assistantId: 'asst-1', phoneNumberId: 'ph-1', customerVars: o.customerVars ?? { queue_id: 'Q9' },
  });
  it('builds the greeting, webhook URL (secret in query) and variables', async () => {
    const e = env({
      secrets: { VAPI_API_KEY: 'k', VAPI_WEBHOOK_SECRET: 's e/cret' },
      fetch: [{ match: /api\.vapi\.ai\/assistant\/asst-1/, respond: () => ({ json: { model: { provider: 'x', messages: [{ role: 'system', content: 'PERSONA' }] } } }) }],
    });
    const p = await buildVapiCallPayload(base());
    expect(p.assistantId).toBe('asst-1');
    expect(p.customer).toEqual({ number: '+14165550101', name: 'Pat Example' });
    expect(p.metadata).toEqual({ lead_id: 'L1', queue_id: 'Q9' });
    expect(p.assistantOverrides.serverUrl).toBe('https://tricoast-os.base44.app/functions/receiveVapiCallWebhook?secret=s%20e%2Fcret');
    expect(p.assistantOverrides.firstMessage).toBe(
      'Hi Pat, this is Alex with TriCoast Renovations, following up about your Bathroom Renovation project. '
      + "I'm calling about the renovation inquiry you submitted through Home Depot. Is now a good time to talk for just a couple of minutes?");
    expect(p.assistantOverrides.silenceTimeoutSeconds).toBe(10);
    const v = p.assistantOverrides.variableValues;
    expect(v).toMatchObject({
      customer_first_name: 'Pat', customer_last_name: 'Example', lead_type: 'Bathroom Renovation',
      renovation: 'Bathroom Renovation', store: '7001', location: 'Testville, Ontario',
      assigned_consultant_name: 'Sam Consultant', consultant_availability: 'business hours', queue_id: 'Q9',
    });
    // Assistant prompt is extended, not replaced: original message first, then policy + consultant.
    const msgs = p.assistantOverrides.model.messages;
    expect(p.assistantOverrides.model.provider).toBe('x');
    expect(msgs[0].content).toBe('PERSONA');
    expect(msgs).toHaveLength(3);
    expect(msgs[1].content).toMatch(/^BUSINESS POLICY/);
    expect(msgs[2].content).toContain('Sam Consultant, their assigned TriCoast consultant');
    expect(e.fetchCalls(/assistant/)[0].headers.authorization).toBe('Bearer k');
  });
  it('private leads get a generic reason; no name/service gives "Hi there" and no project clause', async () => {
    env({ secrets: { VAPI_API_KEY: 'k' }, fetch: [{ match: /assistant/, respond: () => ({ json: { model: { systemPrompt: 'SP' } } }) }] });
    const p = await buildVapiCallPayload(base({ lead: { is_private: true, customer_name: '', project_type: '', renovation_type: '' }, consultant: null }));
    expect(p.assistantOverrides.firstMessage).toBe(
      "Hi there, this is Alex with TriCoast Renovations. I'm calling about your recent renovation inquiry. Is now a good time to talk for just a couple of minutes?");
    expect(p.assistantOverrides.serverUrl).toBe('https://tricoast-os.base44.app/functions/receiveVapiCallWebhook');
    expect(p.customer.name).toBeUndefined();
    // systemPrompt shape: blocks appended to the prompt text (policy only; no consultant, no notes).
    expect(p.assistantOverrides.model.systemPrompt.startsWith('SP\n\nBUSINESS POLICY')).toBe(true);
    expect(p.assistantOverrides.model.messages).toBeUndefined();
  });
  it('lead notes are injected (truncated to 1,500 chars in the prompt) and sent whole as variables', async () => {
    env({ secrets: { VAPI_API_KEY: 'k' }, fetch: [{ match: /assistant/, respond: () => ({ json: {} }) }] });
    const notes = 'Lockbox 1234. ' + 'x'.repeat(2000);
    const p = await buildVapiCallPayload(base({ lead: { notes } }));
    const msgs = p.assistantOverrides.model.messages;
    expect(msgs).toHaveLength(3); // no original messages: blocks only
    const notesMsg = msgs[2].content;
    expect(notesMsg).toContain('- Notes: Lockbox 1234. ');
    expect(notesMsg.split('- Notes: ')[1].split('\n')[0]).toHaveLength(1500);
    expect(p.assistantOverrides.variableValues.customer_notes).toHaveLength(notes.length);
  });
  it('a failed assistant fetch (or missing API key) still produces a payload with no model override', async () => {
    env({ secrets: { VAPI_API_KEY: 'k' }, fetch: [{ match: /assistant/, respond: () => ({ status: 500, body: 'down' }) }] });
    const p = await buildVapiCallPayload(base());
    expect(p.assistantOverrides.model).toBeUndefined();
    deactivate();
    env({});
    const p2 = await buildVapiCallPayload(base());
    expect(p2.assistantOverrides.model).toBeUndefined();
  });
  it('customerVars override the built-in variables', async () => {
    env({});
    const p = await buildVapiCallPayload(base({ customerVars: { store: 'OVERRIDE' } }));
    expect(p.assistantOverrides.variableValues.store).toBe('OVERRIDE');
    expect(p.metadata.queue_id).toBe('');
  });
});

describe('createVapiCall', () => {
  it('refuses without an API key', async () => {
    env({});
    await expect(createVapiCall({})).rejects.toThrow('VAPI_API_KEY secret is not set');
  });
  it('posts the payload and returns the call id (id / callId / call_id)', async () => {
    const e = env({ secrets: { VAPI_API_KEY: 'k' } });
    expect((await createVapiCall({ a: 1 })).callId).toBe('fake-vapi-call-id');
    const req = e.fetchCalls(/api\.vapi\.ai\/call/)[0];
    expect(req.method).toBe('POST');
    expect(req.json).toEqual({ a: 1 });
    e.fetch.on(/vapi/, () => ({ json: { call_id: 'c3' } }));
    expect((await createVapiCall({})).callId).toBe('c3');
    e.fetch.on(/vapi/, () => ({ body: 'not json' }));
    expect(await createVapiCall({})).toEqual({ callId: '', raw: { raw: 'not json' } });
  });
  it('throws with the status and body on an error response', async () => {
    const e = env({ secrets: { VAPI_API_KEY: 'k' } });
    e.fetch.on(/vapi/, () => ({ status: 400, body: 'bad number' }));
    await expect(createVapiCall({})).rejects.toThrow('Vapi call failed (400): bad number');
  });
});

describe('extractVapiToolCall', () => {
  it('reads the v3 toolCallList with string arguments', () => {
    const r = extractVapiToolCall({ call: { id: 'c1' }, toolCallList: [{ id: 't1', function: { arguments: '{"date":"2026-11-24"}' } }] });
    expect(r).toEqual({ call: { id: 'c1' }, toolCallId: 't1', args: { date: '2026-11-24' } });
  });
  it('reads the legacy message.toolCalls with object arguments', () => {
    const r = extractVapiToolCall({ message: { call: { id: 'c2' }, toolCalls: [{ id: 't2', function: { arguments: { x: 1 } } }] } });
    expect(r).toEqual({ call: { id: 'c2' }, toolCallId: 't2', args: { x: 1 } });
  });
  it('tolerates bad JSON, missing parts and fallback ids', () => {
    expect(extractVapiToolCall({ toolCallList: [{ function: { arguments: '{bad' } }], toolCallId: 't3', data: { call: { id: 'c3' } } }))
      .toEqual({ call: { id: 'c3' }, toolCallId: 't3', args: {} });
    expect(extractVapiToolCall(undefined)).toEqual({ call: {}, toolCallId: '', args: {} });
    expect(extractVapiToolCall({ message: { toolCallId: 't4' } }).toolCallId).toBe('t4');
  });
});

describe('verifyVapiWebhook', () => {
  it('refuses everything when no secret is configured', () => {
    env({});
    expect(verifyVapiWebhook(new Request('https://x.test/fn?secret=', { headers: { 'x-vapi-secret': '' } }))).toBe(false);
  });
  it('accepts the secret by either header or ?secret=, rejects a wrong one', () => {
    env({ secrets: { VAPI_WEBHOOK_SECRET: 'abc' } });
    expect(verifyVapiWebhook(new Request('https://x.test/fn', { headers: { 'x-vapi-secret': 'abc' } }))).toBe(true);
    expect(verifyVapiWebhook(new Request('https://x.test/fn', { headers: { 'x-vapi-webhook-secret': 'abc' } }))).toBe(true);
    expect(verifyVapiWebhook(new Request('https://x.test/fn?secret=abc'))).toBe(true);
    expect(verifyVapiWebhook(new Request('https://x.test/fn?secret=abd', { headers: { 'x-vapi-secret': 'nope' } }))).toBe(false);
    expect(verifyVapiWebhook({ headers: new Headers(), url: 'not a url' })).toBe(false);
  });
});

describe('computeQualificationScore', () => {
  const full = { region: 'Ontario', renovation_type: 'Bathroom', phone: '555-0101', email: 'a@example.test', address: '1 Test St' };
  it('a strong call scores the maximum 100 with an itemised explanation', () => {
    const { score, explanation } = computeQualificationScore({
      lead: full, settings: {},
      answers: { ownership: 'I own the house', timeline: 'ASAP', budget: '$15,000', availability: 'Tuesday morning', interest_level: 'High' },
    });
    expect(score).toBe(100);
    expect(explanation.split('\n')).toHaveLength(9);
    expect(explanation).toContain('• Budget suitability: $15,000 (+12/12)');
    expect(explanation).toContain('• Contact completeness: 12/12 (+12/12)');
  });
  it('worked example of the middle bands scores 73', () => {
    const { score } = computeQualificationScore({
      lead: { region: 'Ontario', renovation_type: 'Kitchen', phone: '1', postal_code: 'A1A 1A1' }, settings: {},
      answers: { authority: 'need to ask my wife', timeline: 'in a couple of months', budget: 'financing approved', best_time: 'not sure', interest_level: 'maybe' },
    });
    // area 12, type 12, own 4, timeline 10, budget 10, sched 5, contact 8, offered 8, interest 4
    expect(score).toBe(73);
  });
  it('thinking/planning timeline earns 6; a $4,999 budget earns the low 4', () => {
    const r = computeQualificationScore({ lead: {}, settings: {}, answers: { timeline: 'just thinking', budget: '$4,999' } });
    // 0+0+4+6+4+5+0+0+3
    expect(r.score).toBe(22);
  });
  it('an empty lead and no answers scores 20 ("Not Qualified")', () => {
    const r = computeQualificationScore({ lead: {}, settings: {}, answers: undefined });
    expect(r.score).toBe(20);
    expect(outcomeFromScore(r.score, {})).toBe('Not Qualified');
  });
  it('pins today: a call where the customer answered nothing scores 64 = "Qualified" (A1)', () => {
    const r = computeQualificationScore({ lead: full, settings: {}, answers: {} });
    expect(r.score).toBe(64);
    expect(outcomeFromScore(r.score, {})).toBe('Qualified');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A1: a call with no answers is not rated Qualified', () => {
    const r = computeQualificationScore({ lead: full, settings: {}, answers: {} });
    expect(outcomeFromScore(r.score, {})).not.toBe('Qualified');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A1: ownership answer "unknown" is not counted as confirmed ownership', () => {
    const r = computeQualificationScore({ lead: {}, settings: {}, answers: { ownership: 'unknown' } });
    expect(r.explanation).toContain('Ownership/authority: unclear (+4/14)');
  });
  it('pins today: "unknown" and "I rent, I\'m not the owner" both earn the full 14 ownership points', () => {
    for (const ownership of ['unknown', "I rent, I'm not the owner"]) {
      const r = computeQualificationScore({ lead: {}, settings: {}, answers: { ownership } });
      expect(r.explanation).toContain('Ownership/authority: confirmed (+14/14)');
    }
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G1-1: a budget of "between $1,000 and $2,000" is not scored as $5,000+', () => {
    const r = computeQualificationScore({ lead: {}, settings: {}, answers: { budget: 'between $1,000 and $2,000' } });
    expect(r.explanation).toContain('Budget suitability: between $1,000 and $2,000 (+4/12)');
  });
  it('pins today: digits of a budget range are concatenated ("1000"+"2000" = 10,002,000 → +12)', () => {
    const r = computeQualificationScore({ lead: {}, settings: {}, answers: { budget: 'between $1,000 and $2,000' } });
    expect(r.explanation).toContain('Budget suitability: between $1,000 and $2,000 (+12/12)');
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: keyword scoring ignores negation', () => {
    it('"not soon" earns the ASAP 12 points; "not ready" earns high interest 6; "$5k" earns the low 4', () => {
      const r = computeQualificationScore({ lead: {}, settings: {}, answers: { timeline: 'not soon', interest_level: 'not ready', budget: '$5k' } });
      expect(r.explanation).toContain('Timeline readiness: not soon (+12/12)');
      expect(r.explanation).toContain('Interest level: not ready (+6/6)');
      expect(r.explanation).toContain('Budget suitability: $5k (+4/12)');
    });
    it('"later" or "not sure" availability counts as not ready (5)', () => {
      const r = computeQualificationScore({ lead: {}, settings: {}, answers: { availability: 'call me later' } });
      expect(r.explanation).toContain('Readiness to schedule: not yet (+5/12)');
    });
  });
});

describe('outcomeFromScore', () => {
  it('uses the default 80 / 60 / 40 bands (inclusive lower bounds)', () => {
    expect([100, 80, 79, 60, 59, 40, 39, 0].map((s) => outcomeFromScore(s, {}))).toEqual(
      ['Hot Lead', 'Hot Lead', 'Qualified', 'Qualified', 'Nurture', 'Nurture', 'Not Qualified', 'Not Qualified']);
  });
  it('honours configured thresholds', () => {
    const s = { qualification_thresholds: { hot: 90, qualified: 70, nurture: 50 } };
    expect([90, 89, 70, 69, 50, 49].map((x) => outcomeFromScore(x, s))).toEqual(
      ['Hot Lead', 'Qualified', 'Qualified', 'Nurture', 'Nurture', 'Not Qualified']);
  });
});

describe('nextAttemptTime', () => {
  it('adds retry_interval_hours (default 24, and 0 also means 24)', () => {
    expect(nextAttemptTime({ retry_interval_hours: 4 }, '2026-11-23T15:00:00.000Z')).toBe('2026-11-23T19:00:00.000Z');
    expect(nextAttemptTime({}, '2026-11-23T15:00:00.000Z')).toBe('2026-11-24T15:00:00.000Z');
    expect(nextAttemptTime({ retry_interval_hours: 0 }, '2026-11-23T15:00:00.000Z')).toBe('2026-11-24T15:00:00.000Z');
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: retries ignore calling days (A3)', () => {
    it('a Friday 10:00 retry lands on Saturday 10:00', () => {
      expect(nextAttemptTime({ retry_interval_hours: 24 }, '2026-11-27T15:00:00.000Z')).toBe('2026-11-28T15:00:00.000Z');
    });
  });
});

describe('detectOptOut', () => {
  it('detects the listed phrases case-insensitively', () => {
    expect(detectOptOut('Please STOP CALLING me')).toBe(true);
    expect(detectOptOut('take me off your list')).toBe(true);
    expect(detectOptOut('I want to opt out')).toBe(true);
    expect(detectOptOut('Sounds good, Tuesday works')).toBe(false);
    expect(detectOptOut('')).toBe(false);
    expect(detectOptOut(null)).toBe(false);
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: plain substring matching', () => {
    it('"don\'t call before 10am" is treated as an opt-out', () => {
      expect(detectOptOut("Sure, just don't call before 10am")).toBe(true);
    });
    it('"do-not-call list", "unsubscribe" and "STOP" are not detected', () => {
      expect(detectOptOut('put me on your do-not-call list')).toBe(false);
      expect(detectOptOut('unsubscribe')).toBe(false);
      expect(detectOptOut('STOP')).toBe(false);
    });
  });
});

describe('detectVoicemailOrNoAnswer / detectionLabel', () => {
  it('provider signals win, with labels', () => {
    const v = detectVoicemailOrNoAnswer({ vapiStatus: 'Voicemail', transcript: 'User: hello hello I am here talking' });
    expect(v).toEqual({ kind: 'voicemail', confidence: 'high', reason: 'provider:voicemail' });
    expect(detectionLabel(v)).toBe('Voicemail detected by provider');
    expect(detectVoicemailOrNoAnswer({ endedReason: 'voicemail' }).kind).toBe('voicemail');
    for (const o of [{ vapiStatus: 'no-answer' }, { endedReason: 'customer-did-not-answer' }, { endedReason: 'no-answer' }]) {
      const n = detectVoicemailOrNoAnswer(o);
      expect(n.reason).toBe('provider:no-answer');
      expect(detectionLabel(n)).toBe('No answer (provider)');
    }
  });
  it('short machine greeting in the transcript is voicemail', () => {
    const d = detectVoicemailOrNoAnswer({ transcript: "AI: Hi there\nUser: You've reached Pat, leave a message after the beep" });
    expect(d).toEqual({ kind: 'voicemail', confidence: 'high', reason: 'transcript:voicemail-greeting' });
    expect(detectionLabel(d)).toBe('Voicemail greeting detected');
  });
  it('IVR menu is an answering machine', () => {
    const d = detectVoicemailOrNoAnswer({ transcript: 'User: press 1' });
    expect(d.reason).toBe('transcript:answering-machine');
    expect(detectionLabel(d)).toBe('Answering machine / IVR detected');
  });
  it('no callee speech: short call is no-answer; zero or 30s+ duration is "none"', () => {
    const t = 'Assistant: Hi, this is Alex\nAI: Hello?';
    const d = detectVoicemailOrNoAnswer({ transcript: t, durationSeconds: 12 });
    expect(d).toEqual({ kind: 'no_answer', confidence: 'high', reason: 'no-user-speech:short-duration' });
    expect(detectionLabel(d)).toBe('No answer — no response within call');
    expect(detectVoicemailOrNoAnswer({ transcript: t, durationSeconds: 30 }).kind).toBe('none');
    expect(detectVoicemailOrNoAnswer({ transcript: '', durationSeconds: 0 }).kind).toBe('none');
  });
  it('a real conversation is never reclassified, even if it contains a cue', () => {
    const t = 'AI: Is now a good time?\nUser: yes it is, but please leave a message with my wife about the tiles';
    expect(detectVoicemailOrNoAnswer({ transcript: t, durationSeconds: 15 })).toEqual({ kind: 'none', confidence: 'low', reason: '' });
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: longer voicemail greetings count as a live person', () => {
    it('"You\'ve reached the Example family, we can\'t come to the phone right now, please leave a message" → none', () => {
      const t = "User: You've reached the Example family, we can't come to the phone right now, please leave a message";
      expect(detectVoicemailOrNoAnswer({ transcript: t, durationSeconds: 20 }).kind).toBe('none');
    });
  });
  it('labels fall back for unknown reasons and empty for none', () => {
    expect(detectionLabel({ kind: 'voicemail', reason: 'x' })).toBe('Voicemail detected');
    expect(detectionLabel({ kind: 'no_answer', reason: 'x' })).toBe('No answer');
    expect(detectionLabel({ kind: 'none', reason: '' })).toBe('');
  });
});

describe('consultantBookedDates / findNextAvailableSlot', () => {
  const data = () => ({
    Lead: [
      { id: 'LA', assigned_to_email: 'rep@example.test', site_visit_date: '2026-11-23T10:00:00' },
      { id: 'LB', assigned_to_email: 'rep@example.test' },
      { id: 'LX', assigned_to_email: 'other@example.test', site_visit_date: '2026-11-30' },
    ],
    Quote: [
      { sales_rep_email: 'rep@example.test', job_start_date: '2026-11-24', trade_start_dates: { Plumbing: { date: '2026-11-25' }, Electrical: '2026-11-26', HVAC: null } },
    ],
    LeadActivity: [
      { type: 'follow_up', lead_id: 'LB', follow_up_date: '2026-11-27' },
      { type: 'follow_up', lead_id: 'LX', follow_up_date: '2026-12-01' },
    ],
  });
  it('collects site visits, job + trade starts and follow-ups on the rep\'s own leads only', async () => {
    const e = env({ data: data() });
    const set = await consultantBookedDates(e.client, 'rep@example.test');
    expect([...set].sort()).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']);
    expect((await consultantBookedDates(e.client, null)).size).toBe(0);
  });
  it('skips booked days and the weekend: Mon 23 Nov fully booked through Fri → Mon 30 Nov', async () => {
    const e = env({ data: data() });
    expect(await findNextAvailableSlot(e.client, 'rep@example.test', '2026-11-23', settings()))
      .toEqual({ date: '2026-11-30', shifted: true });
    expect(await findNextAvailableSlot(e.client, 'rep@example.test', '2026-12-01', settings()))
      .toEqual({ date: '2026-12-01', shifted: false });
    // Saturday preferred → Monday
    expect(await findNextAvailableSlot(e.client, 'nobody@example.test', '2026-11-21', settings()))
      .toEqual({ date: '2026-11-23', shifted: true });
  });
  it('respects calling_days and falls back to the preferred date when nothing is free in 60 days', async () => {
    const e = env({ data: data() });
    expect(await findNextAvailableSlot(e.client, null, '2026-11-23', settings({ calling_days: ['wed'] })))
      .toEqual({ date: '2026-11-25', shifted: true });
    expect(await findNextAvailableSlot(e.client, null, '2026-11-23', settings({ calling_days: ['sat', 'sun'] })))
      .toEqual({ date: '2026-11-23', shifted: false });
  });
});
