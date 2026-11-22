/**
 * Coverage: base44/shared/emailQueue.ts (gaps left by tests/emailUndoQueue.test.js:
 * deferred hand-over, delivery-log mirroring, webhook edge cases, payload shape),
 * base44/shared/queuedSender.ts, base44/shared/postSendMarks.ts, base44/shared/senderCopy.ts.
 * Findings: S27 (delayed-send replay) — partly confirmed: resolveDeferredSender never
 * looks at __defer_token; any caller who knows a due queue id is accepted.
 * NEW-G2-2: submitQueuedEmail sends whatever record it is handed without taking the claim
 * itself, and its callers (queueEmail/entry.ts:140, sendQuoteEmail/entry.ts:240,
 * queuedSender.ts:76) pass an unclaimed "pending" copy. An Undo that lands between their
 * read and the submit is reported to the user as "cancelled — never submitted", yet the
 * email is still sent and the record flips from cancelled to sent.
 * NEW-G2-3: processQueuedBatch takes due emails newest-first ('-scheduled_for') with a
 * limit of 20, so under a backlog the oldest overdue emails are the last to go.
 *
 * Plain English: Undo Send keeps each outgoing email in a waiting queue for 30-60 s. These
 * tests check what happens when the window closes (handed to the right sender function,
 * stamps applied only after a confirmed send), what the delivery log shows at each stage,
 * and two holes: an Undo can be ignored by the background sender, and a backlog is served
 * in the wrong order.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  STATUS_LABELS,
  getUndoDelaySeconds,
  isTerminalStatus,
  makeAuditEvent,
  appendAuditEvent,
  buildQueuedEmailRecord,
  buildResendPayload,
  syncLinkedEmailLog,
  createQueuedEmail,
  claimQueuedEmail,
  submitQueuedEmail,
  cancelQueuedEmail,
  markDeliveryOutcome,
  processQueuedBatch,
  makeClaimToken,
  RETRY_BACKOFF_MS,
} from '../../base44/shared/emailQueue.ts';
import { applyPostSendMarks, resolveDeferredSender } from '../../base44/shared/postSendMarks.ts';

const START = Date.parse('2026-11-21T15:00:00.000Z');
const BASE = {
  kind: 'po', toEmails: 'vendor@example.test', subject: 'PO 1001', bodyText: 'See attached', sentByEmail: 'rep@example.test',
  sentByName: 'Test Rep', quoteId: 'q1', quoteNumber: 'TC-1001', customerName: 'Test Customer', delaySeconds: 45, nowMs: START,
};

let env;
function setup(opts = {}) {
  env = createFakeBase44(opts);
  activate(env);
  return env.client.asServiceRole;
}
afterEach(() => { deactivate(); vi.restoreAllMocks(); vi.useRealTimers(); });
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

describe('small helpers', () => {
  it('labels and terminal states', () => {
    expect(STATUS_LABELS).toEqual({ pending: 'Pending', sending: 'Sending', sent: 'Sent', delivered: 'Delivered', cancelled: 'Cancelled', failed: 'Failed' });
    expect(['sent', 'delivered', 'cancelled', 'failed'].every(isTerminalStatus)).toBe(true);
    expect(isTerminalStatus('pending')).toBe(false);
    expect(isTerminalStatus('sending')).toBe(false);
  });

  it('audit events default the actor to system and append without mutating', () => {
    const e = makeAuditEvent({ action: 'x', at: '2026-11-21T00:00:00.000Z' });
    expect(e).toEqual({ at: '2026-11-21T00:00:00.000Z', by: 'system', by_name: '', action: 'x', detail: '' });
    const rec = { audit_events: [e] };
    const next = appendAuditEvent(rec, e);
    expect(next).toHaveLength(2);
    expect(rec.audit_events).toHaveLength(1);
    expect(appendAuditEvent(null, e)).toEqual([e]);
  });

  it('claim token falls back when randomUUID is missing', () => {
    const orig = globalThis.crypto;
    vi.stubGlobal('crypto', {});
    try { expect(makeClaimToken()).toMatch(/^claim-\d+-[a-z0-9]+$/); } finally { vi.stubGlobal('crypto', orig); vi.unstubAllGlobals(); }
  });

  it('buildQueuedEmailRecord: 45 s window from START, defaults filled', () => {
    const r = buildQueuedEmailRecord({ toEmails: 'a@example.test', subject: 's', delaySeconds: 45, nowMs: START });
    expect(r).toMatchObject({ kind: 'raw', status: 'pending', delay_seconds: 45, scheduled_for: '2026-11-21T15:00:45.000Z',
      defer_function: '', defer_payload: null, attempt_count: 0 });
    expect(r.audit_events[0]).toMatchObject({ action: 'queued', at: '2026-11-21T15:00:00.000Z',
      detail: 'Undo window 45s — scheduled to submit at 2026-11-21T15:00:45.000Z' });
  });
});

describe('getUndoDelaySeconds', () => {
  it('reads and clamps the AppSettings value; falls back to 45 when unset or unreadable', async () => {
    let svc = setup({ data: { AppSettings: [{ key: 'email_undo_delay_seconds', value: '90' }] } });
    expect(await getUndoDelaySeconds({ asServiceRole: svc })).toBe(60);
    deactivate();
    svc = setup({});
    expect(await getUndoDelaySeconds({ asServiceRole: svc })).toBe(45);
    const broken = { asServiceRole: { entities: { AppSettings: { filter: async () => { throw new Error('429'); } } } } };
    expect(await getUndoDelaySeconds(broken)).toBe(45);
  });
});

describe('buildResendPayload', () => {
  it('html wins over text; cc/reply_to only when present; attachments by link or content', () => {
    const p = buildResendPayload({
      from_name: 'Test Rep', to_emails: 'A@Example.test, b@example.test', cc_emails: '', subject: 'S', html: '<p>x</p>', body_text: 'x',
      attachments: [{ url: 'https://files.test/po.pdf', filename: 'PO.pdf' }, { content: 'QkFTRTY0', filename: '' }, { filename: 'empty' }],
    });
    expect(p).toEqual({
      from: 'Test Rep <noreply@tricoast-os.com>', to: ['a@example.test', 'b@example.test'], subject: 'S', html: '<p>x</p>',
      attachments: [{ filename: 'PO.pdf', path: 'https://files.test/po.pdf' }, { filename: 'attachment', content: 'QkFTRTY0' }],
    });
    const plain = buildResendPayload({ to_emails: 'a@example.test', body_text: '', cc_emails: 'c@example.test', reply_to: 'r@example.test' });
    expect(plain).toEqual({ from: 'Tri Coast OS <noreply@tricoast-os.com>', to: ['a@example.test'], subject: '', text: '', cc: ['c@example.test'], reply_to: 'r@example.test' });
  });
});

describe('syncLinkedEmailLog mirrors each status into the Email Delivery Log', () => {
  it('no linked log -> nothing written', async () => {
    const svc = setup({});
    expect(await syncLinkedEmailLog(svc, { id: 'x' }, { status: 'sent' })).toBeNull();
  });

  it.each([
    ['sent', { resendId: 're_1' }, { status: 'sent', resend_email_id: 're_1' }],
    ['delivered', { deliveredAt: '2026-11-21T16:00:00.000Z' }, { status: 'delivered', delivered_at: '2026-11-21T16:00:00.000Z', details: 'Delivered — confirmed by the mail provider. Delivered emails cannot be recalled.' }],
    ['cancelled', { cancelledBy: 'rep@example.test' }, { status: 'cancelled', cancelled_by: 'rep@example.test', cancelled_reason: 'Undo Send', details: 'Cancelled before submission — this email never reached the recipient.' }],
    ['failed', {}, { status: 'failed', error_details: 'Send failed', details: 'Submission to the mail provider failed.' }],
    ['pending', { error: 'Resend 500' }, { status: 'pending', details: 'Queued — undo window open until 2026-11-21T15:00:45.000Z (retrying: Resend 500)' }],
  ])('%s', async (status, extra, expected) => {
    const svc = setup({ data: { EmailLog: [{ id: 'log1', status: 'pending' }] } });
    const out = await syncLinkedEmailLog(svc, { email_log_id: 'log1', scheduled_for: '2026-11-21T15:00:45.000Z' }, { status, ...extra });
    expect(out).toMatchObject(expected);
  });

  it('a log write failure is swallowed (returns null)', async () => {
    const svc = setup({});
    expect(await syncLinkedEmailLog(svc, { email_log_id: 'missing' }, { status: 'sent' })).toBeNull();
  });
});

describe('createQueuedEmail writes the queue row and its Pending log row', () => {
  it('links both records and copies the undo deadline', async () => {
    const svc = setup({});
    const rec = await createQueuedEmail(svc, { ...BASE, logType: 'po', pdfUrl: 'https://files.test/po.pdf' });
    const log = await env.store.get('EmailLog', rec.email_log_id);
    expect(log).toMatchObject({ type: 'po', direction: 'outbound', status: 'pending', scheduled_email_id: rec.id, recipient_email: 'vendor@example.test',
      undo_expires_at: '2026-11-21T15:00:45.000Z', pdf_url: 'https://files.test/po.pdf', details: 'Queued — undo window 45s (submits at 2026-11-21T15:00:45.000Z)' });
    expect((await env.store.get('ScheduledEmail', rec.id)).email_log_id).toBe(log.id);
  });
});

describe('claimQueuedEmail', () => {
  it('a failing conditional update means no claim', async () => {
    const svc = { entities: { ScheduledEmail: { updateMany: async () => { throw new Error('boom'); } } } };
    expect(await claimQueuedEmail(svc, { id: 'x' }, 't')).toBeNull();
  });
  it('a zero/NaN write count means no claim', async () => {
    const svc = { entities: { ScheduledEmail: { updateMany: async () => ({}) } } };
    expect(await claimQueuedEmail(svc, { id: 'x' }, 't')).toBeNull();
  });
});

describe('deferred hand-over to the sender function', () => {
  const deferred = { ...BASE, deferFunction: 'sendPOEmail', deferPayload: { quote_id: 'q1', post_send: { order_ids: ['o1'], recipient: 'vendor@example.test' } } };

  it('success with a provider id: marks sent, applies the post-send stamps, mirrors the log', async () => {
    const seen = [];
    const svc = setup({
      data: { MaterialOrder: [{ id: 'o1' }] },
      functions: { sendPOEmail: (payload) => { seen.push(payload); return { success: true, resend_email_id: 're_77' }; } },
    });
    const rec = await createQueuedEmail(svc, deferred);
    const claimed = await claimQueuedEmail(svc, rec, 'tok', START + 46000);
    const out = await submitQueuedEmail(svc, claimed, { nowMs: START + 46000 });
    expect(out).toMatchObject({ status: 'sent', resend_email_id: 're_77' });
    expect(seen[0]).toMatchObject({ quote_id: 'q1', __undo_submit: true, __scheduled_email_id: rec.id, __defer_token: 'tok' });
    expect((await env.store.get('MaterialOrder', 'o1')).po_email_sent_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await env.store.get('EmailLog', rec.email_log_id))).toMatchObject({ status: 'sent', resend_email_id: 're_77' });
    const row = await env.store.get('ScheduledEmail', rec.id);
    expect(row.audit_events.at(-1).detail).toBe('Handed over to sendPOEmail (re_77) — no longer recallable');
  });

  it('a still-pending record is moved to sending first; success:true without id still counts', async () => {
    const svc = setup({ functions: { sendPOEmail: () => ({ success: true }) } });
    const rec = await createQueuedEmail(svc, deferred);
    const pending = await env.store.get('ScheduledEmail', rec.id);
    const out = await submitQueuedEmail(svc, pending, { nowMs: START + 46000 });
    expect(out).toMatchObject({ status: 'sent', resend_email_id: '' });
    expect((await env.store.get('ScheduledEmail', rec.id)).claimed_at).toBe('2026-11-21T15:00:46.000Z');
  });

  it.each([
    ['an error body', () => ({ error: 'Not allowed', details: 'x'.repeat(300) }), /^Deferred send failed: Not allowed — x{200}$/],
    ['an unconfirmed body', () => ({ ok: 1 }), /^Deferred send did not confirm a send: \{"ok":1\}$/],
    ['a thrown invoke', () => { throw new Error('function crashed'); }, /^Deferred send failed: function crashed$/],
  ])('%s is a failure with retry, never "sent"', async (_label, handler, msg) => {
    const svc = setup({ functions: { sendPOEmail: handler } });
    const rec = await createQueuedEmail(svc, deferred);
    const claimed = await claimQueuedEmail(svc, rec, 'tok', START + 46000);
    const out = await submitQueuedEmail(svc, claimed, { nowMs: START + 46000 });
    expect(out.status).toBe('pending');
    expect(out.error).toMatch(msg);
    const row = await env.store.get('ScheduledEmail', rec.id);
    expect(row).toMatchObject({ attempt_count: 1, scheduled_for: new Date(START + 46000 + RETRY_BACKOFF_MS).toISOString() });
  });

  it('a stamp failure does not undo a confirmed send', async () => {
    const svc = setup({ functions: { sendPOEmail: () => ({ success: true }) } });
    const rec = await createQueuedEmail(svc, { ...deferred, deferPayload: { post_send: { scope: { quote_id: 'nope', trade: 'Plumbing' } } } });
    const claimed = await claimQueuedEmail(svc, rec, 'tok');
    expect((await submitQueuedEmail(svc, claimed)).status).toBe('sent');
  });

  it('a missing API key fails permanently (no retry) for a direct send', async () => {
    const svc = setup({});
    const rec = await createQueuedEmail(svc, BASE);
    const claimed = await claimQueuedEmail(svc, rec, 'tok');
    expect(await submitQueuedEmail(svc, claimed, { apiKey: '' })).toMatchObject({ status: 'failed', error: 'RESEND_API_KEY is not configured.', attempts: 1 });
  });

  it('a Resend body that is not JSON still marks sent with an empty id', async () => {
    const svc = setup({ fetch: [{ match: /api\.resend\.com/, respond: () => ({ body: 'OK', headers: { 'content-type': 'text/plain' } }) }] });
    const rec = await createQueuedEmail(svc, BASE);
    const claimed = await claimQueuedEmail(svc, rec, 'tok');
    expect(await submitQueuedEmail(svc, claimed, { apiKey: 're_test' })).toMatchObject({ status: 'sent', resend_email_id: '' });
  });
});

describe('NEW-G2-2: an Undo that lands while the background sender holds a stale copy', () => {
  async function race() {
    const svc = setup({});
    const rec = await createQueuedEmail(svc, BASE);
    // The background submitter (queueEmail/entry.ts:137-140) reads the row while still pending...
    const staleFresh = await env.store.get('ScheduledEmail', rec.id);
    // ...then the sender presses Undo and is told it worked...
    const cancel = await cancelQueuedEmail(svc, { id: rec.id, actorEmail: 'rep@example.test', nowMs: START + 10000 });
    // ...then the submitter carries on with its copy.
    await submitQueuedEmail(svc, staleFresh, { apiKey: 're_test', nowMs: START + 46000 });
    return { cancel, final: await env.store.get('ScheduledEmail', rec.id), resendCalls: env.fetch.calls(/api\.resend\.com/) };
  }

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G2-2: an email the user cancelled is never submitted to Resend', async () => {
    const { cancel, resendCalls, final } = await race();
    expect(cancel.cancelled).toBe(true);
    expect(resendCalls).toHaveLength(0);
    expect(final.status).toBe('cancelled');
  });

  it('pins today: Undo reports success, Resend is called once and the record ends as sent', async () => {
    const { cancel, resendCalls, final } = await race();
    expect(cancel).toMatchObject({ cancelled: true, message: 'Email cancelled — it was never submitted and will not reach the recipient.' });
    expect(resendCalls).toHaveLength(1);
    expect(final.status).toBe('sent');
  });
});

describe('cancelQueuedEmail edge: someone else won the conditional write', () => {
  it('reports too_late with the status it lost to', async () => {
    const svc = setup({});
    const rec = await createQueuedEmail(svc, BASE);
    const realUpdateMany = svc.entities.ScheduledEmail.updateMany;
    const wrapped = {
      entities: new Proxy({}, { get: (_t, name) => (name === 'ScheduledEmail'
        ? { ...svc.entities.ScheduledEmail, get: svc.entities.ScheduledEmail.get, update: svc.entities.ScheduledEmail.update,
          updateMany: async (q) => realUpdateMany(q, { $set: { status: 'sending' } }) }
        : svc.entities[name]) }),
    };
    const out = await cancelQueuedEmail(wrapped, { id: rec.id, actorEmail: 'REP@example.test' });
    expect(out).toMatchObject({ cancelled: false, reason: 'too_late', status: 'sending' });
    expect(out.message).toMatch(/already been submitted/);
  });
});

describe('markDeliveryOutcome edge cases', () => {
  async function sentRecord(svc, status = 'sent') {
    const rec = await createQueuedEmail(svc, BASE);
    await svc.entities.ScheduledEmail.update(rec.id, { status, resend_email_id: 're_9' });
    return rec;
  }
  it('missing id / no matching record', async () => {
    const svc = setup({});
    expect(await markDeliveryOutcome(svc, { resendEmailId: '' })).toEqual({ matched: false, reason: 'missing_id' });
    expect(await markDeliveryOutcome(svc, { resendEmailId: 'nope', outcome: 'delivered' })).toEqual({ matched: false, reason: 'no_record' });
  });
  it('failed outcome records the provider detail on the log', async () => {
    const svc = setup({});
    const rec = await sentRecord(svc);
    const out = await markDeliveryOutcome(svc, { resendEmailId: 're_9', outcome: 'failed', detail: 'Mailbox full', nowMs: START });
    expect(out).toMatchObject({ matched: true, status: 'failed' });
    expect(await env.store.get('EmailLog', rec.email_log_id)).toMatchObject({ status: 'failed', error_details: 'Mailbox full' });
  });
  it('"sent" webhook promotes a sending record; an unknown outcome is ignored', async () => {
    const svc = setup({});
    await sentRecord(svc, 'sending');
    expect(await markDeliveryOutcome(svc, { resendEmailId: 're_9', outcome: 'sent', nowMs: START })).toMatchObject({ status: 'sent' });
    expect(await markDeliveryOutcome(svc, { resendEmailId: 're_9', outcome: 'opened' })).toMatchObject({ matched: true, status: 'sent', ignored: true });
  });
});

describe('processQueuedBatch ordering (NEW-G2-3)', () => {
  async function backlog() {
    const svc = setup({ fetch: [{ match: /api\.resend\.com/, respond: (req) => ({ json: { id: 're_' + req.json.subject } }) }] });
    await createQueuedEmail(svc, { ...BASE, subject: 'oldest', nowMs: START - 3_600_000 });
    await createQueuedEmail(svc, { ...BASE, subject: 'newer', nowMs: START - 60_000 });
    await processQueuedBatch(svc, { apiKey: 're_test', limit: 1, nowMs: START });
    return env.fetch.calls(/api\.resend\.com/).map((c) => c.json.subject);
  }
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G2-3: with a backlog the longest-waiting email goes first', async () => {
    expect(await backlog()).toEqual(['oldest']);
  });
  it('pins today: newest-due first, the hour-old email waits', async () => {
    expect(await backlog()).toEqual(['newer']);
  });
});

describe('applyPostSendMarks', () => {
  it('no marks -> nothing', async () => {
    const svc = setup({});
    expect(await applyPostSendMarks(svc, null)).toEqual({ materials: 0, orders: 0, scopes: 0 });
    expect(await applyPostSendMarks(svc, 'x')).toEqual({ materials: 0, orders: 0, scopes: 0 });
  });

  it('stamps 150 material lines in chunks of 100, orders with a date, and appends a scope version', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => 'm' + i);
    const svc = setup({ data: {
      MaterialLineItem: ids.map((id) => ({ id })),
      MaterialOrder: [{ id: 'o1' }],
      Quote: [{ id: 'q1', scope_sent_trades: ['Electrical'], scope_sent_versions: { Plumbing: { option: 'A', sent_at: 'old' } } }],
    } });
    const out = await applyPostSendMarks(svc, {
      recipient: ' sub@example.test ', material_ids: [...ids, '', null], order_ids: ['o1', 'missing'],
      scope: { quote_id: 'q1', trade: 'Plumbing', option: 'B' },
    });
    expect(out).toEqual({ materials: 150, orders: 1, scopes: 1 });
    const bulk = env.log.filter((e) => e.op === 'bulkUpdate');
    expect(bulk.map((b) => b.args[0].length)).toEqual([100, 50]);
    expect(await env.store.get('MaterialLineItem', 'm149')).toMatchObject({ po_sent_to: 'sub@example.test' });
    const q = await env.store.get('Quote', 'q1');
    expect(q.scope_sent_trades).toEqual(['Electrical', 'Plumbing']);
    expect(q.scope_sent_versions.Plumbing).toHaveLength(2);
    expect(q.scope_sent_versions.Plumbing[0]).toEqual({ option: 'A', sent_at: 'old' });
    expect(q.scope_sent_versions.Plumbing[1]).toMatchObject({ option: 'B', sent_to: 'sub@example.test' });
  });

  it('a failing material chunk is skipped, not fatal', async () => {
    const svc = { entities: { MaterialLineItem: { bulkUpdate: async () => { throw new Error('429'); } } } };
    expect(await applyPostSendMarks(svc, { material_ids: ['a'] })).toEqual({ materials: 0, orders: 0, scopes: 0 });
  });
});

describe('resolveDeferredSender', () => {
  const due = { id: 'se1', defer_function: 'sendPOEmail', scheduled_for: '2020-01-01T00:00:00.000Z', status: 'sending', sent_by_email: 'rep@example.test', sent_by_name: 'Test Rep' };
  const run = async (row, body, fn = 'sendPOEmail') => {
    setup({ data: { ScheduledEmail: row ? [row] : [] }, missingGet: 'null' });
    const r = await resolveDeferredSender(env.client, body, fn);
    deactivate();
    return r;
  };

  it('acts as the person who queued a due job', async () => {
    const r = await run(due, { __undo_submit: true, __scheduled_email_id: 'se1' });
    expect(r).toMatchObject({ email: 'rep@example.test', name: 'Test Rep' });
  });

  it.each([
    ['not a replay', due, {}],
    ['no id', due, { __undo_submit: true }],
    ['unknown id', null, { __undo_submit: true, __scheduled_email_id: 'se1' }],
    ['other function', { ...due, defer_function: 'sendScopePDF' }, { __undo_submit: true, __scheduled_email_id: 'se1' }],
    ['window still open', { ...due, scheduled_for: '2099-01-01T00:00:00.000Z' }, { __undo_submit: true, __scheduled_email_id: 'se1' }],
    ['no schedule', { ...due, scheduled_for: '' }, { __undo_submit: true, __scheduled_email_id: 'se1' }],
    ['cancelled', { ...due, status: 'cancelled' }, { __undo_submit: true, __scheduled_email_id: 'se1' }],
    ['already sent', { ...due, status: 'sent' }, { __undo_submit: true, __scheduled_email_id: 'se1' }],
  ])('refuses: %s', async (_l, row, body) => {
    expect(await run(row, body)).toBeNull();
  });

  it('S27 partly confirmed: a wrong __defer_token is not checked — the replay is accepted', async () => {
    const r = await run(due, { __undo_submit: true, __scheduled_email_id: 'se1', __defer_token: 'forged' });
    expect(r).not.toBeNull();
  });

  it('a read error is refused, not thrown', async () => {
    const base44 = { asServiceRole: { entities: { ScheduledEmail: { get: async () => { throw new Error('down'); } } } } };
    expect(await resolveDeferredSender(base44, { __undo_submit: true, __scheduled_email_id: 'x' }, 'f')).toBeNull();
  });
});

describe('queueDeferredSend (queuedSender.ts)', () => {
  async function load(opts) {
    setup(opts);
    vi.resetModules();
    return import('../../base44/shared/queuedSender.ts');
  }

  it('kill switch armed -> 423, nothing queued', async () => {
    const { queueDeferredSend } = await load({ data: { SecuritySettings: [{ setting_key: 'emergency_kill_switch', setting_value: JSON.stringify({ armed: true }) }] } });
    const out = await queueDeferredSend(env.client, { functionName: 'sendPOEmail', toEmails: 'v@example.test', subject: 'PO' });
    expect(out).toEqual({ status: 423, body: { error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true } });
    expect(await env.store.find('ScheduledEmail', {})).toHaveLength(0);
  });

  it('queues with the user as sender, then hands over to the same function when the window closes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'], now: START });
    const calls = [];
    const { queueDeferredSend } = await load({
      data: { AppSettings: [{ key: 'email_undo_delay_seconds', value: 30 }] },
      functions: { sendPOEmail: (p) => { calls.push(p); return { success: true, resend_email_id: 're_x' }; } },
    });
    const out = await queueDeferredSend(env.client, {
      functionName: 'sendPOEmail', kind: 'po', body: { quote_id: 'q1' }, user: { email: 'rep@example.test', full_name: 'Test Rep' },
      toEmails: 'v@example.test', subject: 'PO 1', logType: 'po',
    });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ success: true, queued: true, status: 'pending', delay_seconds: 30 });
    const row = await env.store.get('ScheduledEmail', out.body.id);
    expect(row).toMatchObject({ from_name: 'Test Rep', sent_by_email: 'rep@example.test', defer_function: 'sendPOEmail', source_function: 'sendPOEmail', defer_payload: { quote_id: 'q1' } });
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_800);
    await env.flush();
    expect(calls).toHaveLength(1);
    expect((await env.store.get('ScheduledEmail', out.body.id)).status).toBe('sent');
  });

  it('the background step does nothing when the user undid the send', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'], now: START });
    const calls = [];
    const { queueDeferredSend } = await load({ functions: { sendPOEmail: (p) => { calls.push(p); return { success: true }; } } });
    const out = await queueDeferredSend(env.client, { functionName: 'sendPOEmail', toEmails: 'v@example.test', subject: 'PO' });
    expect(out.body.delay_seconds).toBe(45);
    await env.store.patch('ScheduledEmail', out.body.id, { status: 'cancelled' });
    await vi.advanceTimersByTimeAsync(46_000);
    await env.flush();
    expect(calls).toHaveLength(0);
  });
});

describe('sendSenderSentCopy (senderCopy.ts)', () => {
  async function load(secrets) {
    setup({ secrets });
    vi.resetModules();
    return import('../../base44/shared/senderCopy.ts');
  }

  it('sends a "[Sent]" copy to the sender with the original-recipient header', async () => {
    const { sendSenderSentCopy } = await load({ RESEND_API_KEY: 're_test' });
    await sendSenderSentCopy({ senderEmail: 'rep@example.test', subject: 'Quote TC-1', html: '<p>Body</p>', sentTo: 'customer@example.test' });
    const [call] = env.fetch.calls(/api\.resend\.com/);
    expect(call.json).toMatchObject({ from: 'Tri Coast Renovations <noreply@tricoast-os.com>', to: ['rep@example.test'], subject: '[Sent] Quote TC-1' });
    expect(call.json.html).toContain('You sent the following email to customer@example.test. A copy is saved here for your records.');
    expect(call.json.html).toContain('<p>Body</p>');
    expect(call.headers.authorization).toBe('Bearer re_test');
  });

  it('generic header without sentTo; a provider error is logged, never thrown', async () => {
    const { sendSenderSentCopy } = await load({ RESEND_API_KEY: 're_test' });
    env.fetch.on(/api\.resend\.com/, () => ({ status: 422, body: 'bad' }));
    await expect(sendSenderSentCopy({ senderEmail: 'rep@example.test', subject: 'S', html: 'h' })).resolves.toBeUndefined();
    expect(env.fetch.calls()[0].json.html).toContain('You sent the following email. A copy');
    expect(console.error).toHaveBeenCalledWith('[senderCopy] failed:', 'bad');
    env.fetch.on(/api\.resend\.com/, () => new Error('offline'));
    await sendSenderSentCopy({ senderEmail: 'rep@example.test', subject: 'S', html: 'h' });
    expect(console.error).toHaveBeenCalledWith('[senderCopy] error:', 'offline');
  });

  it('skips silently without a key, sender, subject or html', async () => {
    const noKey = await load({});
    await noKey.sendSenderSentCopy({ senderEmail: 'a@example.test', subject: 's', html: 'h' });
    expect(env.fetch.calls()).toHaveLength(0);
    deactivate();
    const withKey = await load({ RESEND_API_KEY: 'k' });
    await withKey.sendSenderSentCopy({ senderEmail: '', subject: 's', html: 'h' });
    await withKey.sendSenderSentCopy({ senderEmail: 'a@example.test', subject: '', html: 'h' });
    await withKey.sendSenderSentCopy({ senderEmail: 'a@example.test', subject: 's', html: '' });
    expect(env.fetch.calls()).toHaveLength(0);
  });
});
