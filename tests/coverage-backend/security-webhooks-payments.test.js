// Security: the Vapi call webhook (shared verifyVapiWebhook) and Stripe card setup.
//
// Functions covered: receiveVapiCallWebhook (+ shared/aiCalling.ts verifyVapiWebhook,
//   detectOptOut, detectVoicemailOrNoAnswer), saveCardToVault, createSetupIntent.
// Findings: A1 (unanswered calls recorded as answered; missing `secrets` import),
//   S10 (Stripe card setup for any quote without login), S26 (secret in query string).
//
// Plain English: only Vapi (holding the shared secret) may post call results; each
// call gets exactly one AICallLog row linked to its queue row; opt-outs, voicemail
// and no-answer are classified; tool calls are dispatched to the booking functions.
// Card vaulting stores only Stripe's token and card summary, never the card number.
// Stripe is the harness stub (npm:stripe). Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const SECRET = 'vapi-whsec-test';
const vapiEnv = (o = {}) => ({
  secrets: { VAPI_WEBHOOK_SECRET: SECRET, VAPI_API_KEY: 'vapi_test_key', ...(o.secrets || {}) },
  data: {
    AICallQueue: [{ id: 'aq1', lead_id: 'lead1', locked_by_call_id: 'call-1', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', store_number: '7001', attempts: 2 }],
    ...(o.data || {}),
  },
  functions: { processLeadCallOutcome: () => ({ ok: true }), ...(o.functions || {}) },
});
const hdr = { 'x-vapi-secret': SECRET };
const post = (fn, body, headers = hdr, url) => fn.call(body, { anonymous: true, headers, url });

describe('receiveVapiCallWebhook: verifyVapiWebhook', () => {
  it('fails closed when VAPI_WEBHOOK_SECRET is not configured, even with a header', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', { functions: { processLeadCallOutcome: () => ({}) } });
    const res = await post(fn, { type: 'end-of-call-report', call: { id: 'call-1' } }, { 'x-vapi-secret': '' });
    expect(res.status).toBe(401);
    expect(env.writes()).toEqual([]);
  });

  it('rejects a missing or wrong secret with 401 and writes nothing', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    expect((await post(fn, { type: 'end-of-call-report', call: { id: 'call-1' } }, {})).status).toBe(401);
    expect((await post(fn, { type: 'end-of-call-report', call: { id: 'call-1' } }, { 'x-vapi-secret': 'guess' })).status).toBe(401);
    expect(env.writes()).toEqual([]);
    expect(env.functionCalls()).toEqual([]);
  });

  it('accepts the x-vapi-webhook-secret header alias', async () => {
    const { fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    const res = await post(fn, { type: 'status-update', call: { id: 'call-1', status: 'in-progress' } }, { 'x-vapi-webhook-secret': SECRET });
    expect(res.json.ok).toBe(true);
  });

  // Review S26: the secret is also accepted in the URL query string (ends up in access logs).
  it('S26: the secret is also accepted as a ?secret= query parameter', async () => {
    const { fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    const res = await post(fn, { type: 'status-update', call: { id: 'call-1' } }, {}, `https://fake-base44.test/functions/receiveVapiCallWebhook?secret=${SECRET}`);
    expect(res.status).toBe(200);
  });
});

describe('receiveVapiCallWebhook: call events', () => {
  it('creates one AICallLog linked to the locked queue row, with transcript normalised from message objects', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    const res = await post(fn, {
      message: { type: 'status-update', call: { id: 'call-1', status: 'in-progress', startedAt: '2026-05-01T14:00:00.000Z',
        transcript: [{ role: 'assistant', transcript: 'Hi, this is Alex' }, { role: 'user', transcript: 'Hello there friend' }, null] } },
    });
    expect(res.json).toMatchObject({ ok: true, event: 'status-update' });
    const [log] = env.records('AICallLog');
    expect(log).toMatchObject({
      lead_id: 'lead1', queue_id: 'aq1', vapi_call_id: 'call-1', consultant_email: 'rep@example.test', consultant_name: 'Test Rep',
      store_number: '7001', direction: 'outbound', call_status: 'ringing', attempt_number: 2, start_time: '2026-05-01T14:00:00.000Z',
      transcript_text: 'assistant: Hi, this is Alex\nuser: Hello there friend', opt_out_detected: false,
    });
    expect(res.json.call_log_id).toBe(log.id);
    // Not terminal: outcome processing is not triggered.
    expect(env.functionCalls('processLeadCallOutcome')).toEqual([]);
  });

  it('a repeated event for the same call updates the same log instead of creating a second one', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'status-update', call: { id: 'call-1', status: 'in-progress' } });
    await post(fn, { type: 'status-update', call: { id: 'call-1', status: 'in-progress', summary: 'Wants a quote' } });
    expect(env.records('AICallLog')).toHaveLength(1);
    expect(env.records('AICallLog')[0].summary).toBe('Wants a quote');
  });

  it('end-of-call report with a live conversation: answered, structured answers kept, outcome processed with the log id', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, {
      type: 'end-of-call-report',
      call: { id: 'call-1', status: 'ended', durationSeconds: 185, endedAt: '2026-05-01T14:03:05.000Z',
        transcript: 'assistant: Are you the owner?\nuser: Yes I own the house and want the bathroom done',
        analysis: { summary: 'Qualified', structuredData: { ownership: 'owner', timeline: '1-3 months' } } },
    });
    const [log] = env.records('AICallLog');
    expect(log).toMatchObject({ call_status: 'answered', duration_seconds: 185, summary: 'Qualified', structured_answers: { ownership: 'owner', timeline: '1-3 months' }, end_time: '2026-05-01T14:03:05.000Z' });
    expect(env.functionCalls('processLeadCallOutcome').map((c) => c.args)).toEqual([{ call_log_id: log.id }]);
  });

  it('an opt-out phrase in the transcript marks the call opt_out and still processes the outcome', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'status-update', call: { id: 'call-1', transcript: 'user: please stop calling me' } });
    expect(env.records('AICallLog')[0]).toMatchObject({ call_status: 'opt_out', opt_out_detected: true });
    expect(env.functionCalls('processLeadCallOutcome')).toHaveLength(1);
  });

  it('an "ended" call that reached a stock voicemail greeting is reclassified as voicemail with a reason', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'end-of-call-report', call: { id: 'call-1', status: 'ended', durationSeconds: 25, transcript: 'assistant: Hi there\nuser: please leave a message after the tone' } });
    expect(env.records('AICallLog')[0]).toMatchObject({ call_status: 'voicemail', failure_reason: 'Voicemail greeting detected' });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SEC-3: a personal voicemail greeting ("You have reached the Test family, please leave a message...") is classified as voicemail, not answered', async () => {
    // detectVoicemailOrNoAnswer (shared/aiCalling.ts hasLiveUserDialogue) counts any 3 words left
    // after removing cue phrases as a live person, so most real greetings read as "answered".
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'end-of-call-report', call: { id: 'call-1', status: 'ended', durationSeconds: 25, transcript: 'user: You have reached the Test family, please leave a message after the tone' } });
    expect(env.records('AICallLog')[0].call_status).toBe('voicemail');
  });

  it.each([
    [{ status: 'no-answer' }, 'no_answer', 'No answer (provider)'],
    [{ status: 'busy' }, 'busy', undefined],
    [{ status: 'failed' }, 'failed', undefined],
    [{ status: 'voicemail' }, 'voicemail', 'Voicemail detected by provider'],
  ])('provider status %j → call_status %s', async (call, expected, reason) => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'status-update', call: { id: 'call-1', ...call } });
    const [log] = env.records('AICallLog');
    expect(log.call_status).toBe(expected);
    expect(log.failure_reason).toBe(reason);
    expect(env.functionCalls('processLeadCallOutcome')).toHaveLength(1);
  });

  it('an unknown call (no queue row) still gets a log with empty links; missing call id is ignored', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'status-update', callId: 'call-unknown' });
    expect(env.records('AICallLog')[0]).toMatchObject({ vapi_call_id: 'call-unknown', lead_id: '', queue_id: '', attempt_number: 1 });
    const res = await post(fn, { type: 'status-update' });
    expect(res.json).toEqual({ ok: false, reason: 'no_call_id' });
    expect(env.records('AICallLog')).toHaveLength(1);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A1: a terminal event fetches the authoritative call from Vapi (secrets import missing at :136)', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    env.onFetch('https://api.vapi.ai/call/call-1', () => ({ json: { transcript: 'assistant: hi\nuser: yes I am interested in a new kitchen', startedAt: '2026-05-01T14:00:00.000Z', endedAt: '2026-05-01T14:02:00.000Z' } }));
    await post(fn, { type: 'end-of-call-report', call: { id: 'call-1', status: 'ended' } });
    expect(env.fetchCalls('https://api.vapi.ai/call/call-1')).toHaveLength(1);
    expect(env.records('AICallLog')[0].duration_seconds).toBe(120);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A1: an "ended" 10-second call with no customer speech is recorded as no_answer, not answered', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv());
    await post(fn, { type: 'end-of-call-report', call: { id: 'call-1', status: 'ended', durationSeconds: 10, transcript: 'assistant: Hi, this is Alex with TriCoast Renovations' } });
    expect(env.records('AICallLog')[0].call_status).toBe('no_answer');
  });
});

describe('receiveVapiCallWebhook: tool calls', () => {
  it('dispatches bookAppointment / checkAvailability to their functions one tool at a time and returns Vapi results', async () => {
    const { env, fn } = await setup('receiveVapiCallWebhook', vapiEnv({
      functions: {
        vapiBookAppointment: (p) => ({ results: [{ toolCallId: p.toolCallList[0].id, result: '{"booked":true}' }] }),
        vapiCheckAvailability: () => ({ slots: ['2026-05-02T15:00'] }),
      },
    }));
    const res = await post(fn, {
      type: 'tool-calls', call: { id: 'call-1' },
      toolCallList: [
        { id: 'tc1', function: { name: 'bookAppointment', arguments: { time: 'x' } } },
        { id: 'tc2', function: { name: 'checkAvailability' } },
        { id: 'tc3', function: { name: 'deleteEverything' } },
      ],
    });
    expect(res.json.results).toEqual([
      { toolCallId: 'tc1', result: '{"booked":true}' },
      { toolCallId: 'tc2', result: JSON.stringify({ slots: ['2026-05-02T15:00'] }) },
      { toolCallId: 'tc3', result: JSON.stringify({ error: 'Unknown tool: deleteEverything' }) },
    ]);
    const [book] = env.functionCalls('vapiBookAppointment');
    expect(book.args).toEqual({ type: 'tool-calls', call: { id: 'call-1' }, toolCallList: [{ id: 'tc1', function: { name: 'bookAppointment', arguments: { time: 'x' } } }] });
    expect(env.records('AICallLog')).toEqual([]);
  });

  it('a failing tool function becomes an error result instead of failing the webhook', async () => {
    const { fn } = await setup('receiveVapiCallWebhook', vapiEnv({ functions: { vapiBookAppointment: () => { throw new Error('calendar down'); } } }));
    const res = await post(fn, { message: { type: 'tool-calls', call: { id: 'call-1' }, toolCalls: [{ id: 'tc1', function: { name: 'bookAppointment' } }] } });
    expect(res.status).toBe(200);
    expect(res.json.results).toEqual([{ toolCallId: 'tc1', result: JSON.stringify({ error: 'calendar down' }) }]);
  });
});

const stripeStub = async () => (await import('../harness/stubs/stripe.js')).default;
const card = { card: { last4: '4242', brand: 'visa', exp_month: 12, exp_year: 2030, number: '4242424242424242' } };

describe('saveCardToVault', () => {
  it('400 when quote_id or payment_method_id is missing (no Stripe call)', async () => {
    const { env, fn } = await setup('saveCardToVault', { secrets: { STRIPE_SECRET_KEY: 'sk_test' } });
    const Stripe = await stripeStub();
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).status).toBe(400);
    expect(Stripe.calls).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  it('stores only the Stripe token, card summary and quote snapshot — never the card number', async () => {
    const { env, fn } = await setup('saveCardToVault', {
      user: staff.rep(), secrets: { STRIPE_SECRET_KEY: 'sk_test' },
      data: { Quote: [{ id: 'q1', quote_number: 'TC-8001', customer_name: 'Test Customer' }] },
    });
    const Stripe = await stripeStub();
    Stripe.responses['paymentMethods.retrieve'] = () => structuredClone(card);
    const res = await fn.call({ quote_id: 'q1', payment_method_id: 'pm_test_1', cardholder_name: 'Test Customer' });
    expect(res.json).toEqual({ success: true, card_last4: '4242', card_brand: 'visa' });
    expect(Stripe.calls).toEqual([{ method: 'paymentMethods.retrieve', args: ['pm_test_1'] }]);
    const [vault] = env.records('CustomerCardVault');
    expect(vault).toMatchObject({
      quote_id: 'q1', stripe_payment_method_id: 'pm_test_1', card_last4: '4242', card_brand: 'visa', card_exp_month: 12, card_exp_year: 2030,
      cardholder_name: 'Test Customer', quote_number: 'TC-8001', customer_name: 'Test Customer',
    });
    expect(JSON.stringify(vault)).not.toContain('4242424242424242');
  });

  it('a payment method without a card is refused and nothing is stored', async () => {
    const { env, fn } = await setup('saveCardToVault', { user: staff.rep(), secrets: { STRIPE_SECRET_KEY: 'sk_test' } });
    const Stripe = await stripeStub();
    Stripe.responses['paymentMethods.retrieve'] = () => ({ id: 'pm_bank', type: 'acss_debit' });
    const res = await fn.call({ quote_id: 'q1', payment_method_id: 'pm_bank' });
    expect(res.status).toBe(400);
    expect(env.records('CustomerCardVault')).toEqual([]);
  });

  it('a Stripe error returns 500 with no vault row', async () => {
    const { env, fn } = await setup('saveCardToVault', { user: staff.rep(), secrets: { STRIPE_SECRET_KEY: 'sk_test' } });
    const Stripe = await stripeStub();
    Stripe.responses['paymentMethods.retrieve'] = () => Promise.reject(new Error('No such PaymentMethod'));
    const res = await fn.call({ quote_id: 'q1', payment_method_id: 'pm_x' });
    expect(res.status).toBe(500);
    expect(res.json.error).toBe('No such PaymentMethod');
    expect(env.records('CustomerCardVault')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller cannot attach a card to an arbitrary quote', async () => {
    const { env, fn } = await setup('saveCardToVault', { secrets: { STRIPE_SECRET_KEY: 'sk_test' }, data: { Quote: [{ id: 'q1' }] } });
    const Stripe = await stripeStub();
    Stripe.responses['paymentMethods.retrieve'] = () => structuredClone(card);
    const res = await fn.call({ quote_id: 'q1', payment_method_id: 'pm_attacker' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.records('CustomerCardVault')).toEqual([]);
  });
});

describe('createSetupIntent', () => {
  it('creates an off-session SetupIntent with the configured key and returns only its client secret', async () => {
    const { fn } = await setup('createSetupIntent', { secrets: { STRIPE_SECRET_KEY: 'sk_test_abc' } });
    const Stripe = await stripeStub();
    Stripe.responses['setupIntents.create'] = (args) => ({ id: 'seti_1', client_secret: 'seti_1_secret_x', ...args });
    const res = await fn.call({}, { user: staff.rep(), anonymous: false });
    expect(res.json).toEqual({ client_secret: 'seti_1_secret_x' });
    expect(Stripe.calls).toEqual([{ method: 'setupIntents.create', args: [{ usage: 'off_session' }] }]);
  });

  it('a Stripe failure returns 500', async () => {
    const { fn } = await setup('createSetupIntent', { secrets: { STRIPE_SECRET_KEY: 'sk_test_abc' } });
    const Stripe = await stripeStub();
    Stripe.responses['setupIntents.create'] = () => Promise.reject(new Error('Invalid API Key'));
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBe(500);
    expect(res.json.error).toBe('Invalid API Key');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller cannot create Stripe SetupIntents', async () => {
    const { fn } = await setup('createSetupIntent', { secrets: { STRIPE_SECRET_KEY: 'sk_test_abc' } });
    const Stripe = await stripeStub();
    const res = await fn.call({}, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(Stripe.calls).toEqual([]);
  });
});
