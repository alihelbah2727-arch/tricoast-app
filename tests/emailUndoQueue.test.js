import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  MAX_SEND_ATTEMPTS,
  DEFAULT_UNDO_SECONDS,
  MIN_UNDO_SECONDS,
  MAX_UNDO_SECONDS,
  STATUS_CANCELLED,
  STATUS_DELIVERED,
  STATUS_FAILED,
  STATUS_PENDING,
  STATUS_SENT,
  STALE_CLAIM_MS,
  buildResendPayload,
  buildRestoredDraft,
  cancelQueuedEmail,
  claimQueuedEmail,
  clampUndoSeconds,
  createQueuedEmail,
  isCancellable,
  makeClaimToken,
  markDeliveryOutcome,
  processQueuedBatch,
  recallBlockedMessage,
  submitQueuedEmail,
} from '../base44/shared/emailQueue.ts';

/**
 * Regression tests for Undo Send / Email Recall.
 *
 * The behaviour under test is the promise the feature makes to the user: an email
 * waiting out its undo window can really be stopped, a sent or delivered one is
 * honestly reported as impossible to recall, a failed submission is reported as
 * failed (never as cancelled, never as sent), the pending email survives a page
 * refresh or a closed tab, and no path can produce a duplicate send.
 */

const START = Date.parse('2026-10-21T14:00:00.000Z');
const iso = (offsetMs) => new Date(START + offsetMs).toISOString();

// In-memory stand-in for the service-role entity client.
function makeSvc() {
  const store = { ScheduledEmail: new Map(), EmailLog: new Map() };
  const seq = { ScheduledEmail: 0, EmailLog: 0 };
  const clone = (record) => JSON.parse(JSON.stringify(record));

  const matches = (record, query) => Object.entries(query || {}).every(([field, condition]) => {
    if (condition && typeof condition === 'object' && '$lte' in condition) {
      return String(record[field] ?? '') !== '' && String(record[field]) <= String(condition.$lte);
    }
    return record[field] === condition;
  });

  const api = (name) => ({
    create: async (data) => {
      const id = `${name}-${++seq[name]}`;
      const record = { id, ...clone(data) };
      store[name].set(id, record);
      return clone(record);
    },
    get: async (id) => {
      const record = store[name].get(id);
      return record ? clone(record) : null;
    },
    update: async (id, patch) => {
      const record = store[name].get(id);
      if (!record) throw new Error('not found');
      const next = { ...record, ...clone(patch) };
      store[name].set(id, next);
      return clone(next);
    },
    updateMany: async (query, update) => {
      const set = update?.$set || update || {};
      let matched = 0;
      for (const [id, record] of store[name]) {
        if (matches(record, query)) {
          store[name].set(id, { ...record, ...clone(set) });
          matched += 1;
        }
      }
      return { matched, has_more: false };
    },
    filter: async (query = {}, sort, limit) => {
      let rows = [...store[name].values()].filter((r) => matches(r, query)).map(clone);
      if (typeof sort === 'string') {
        const desc = sort.startsWith('-');
        const field = sort.replace(/^-/, '');
        rows.sort((a, b) => String(a[field] ?? '').localeCompare(String(b[field] ?? '')) * (desc ? -1 : 1));
      }
      if (typeof limit === 'number') rows = rows.slice(0, limit);
      return rows;
    },
  });

  return {
    store,
    entities: { ScheduledEmail: api('ScheduledEmail'), EmailLog: api('EmailLog') },
  };
}

const QUEUE_INPUT = {
  kind: 'job_reply',
  toEmails: 'customer@example.com',
  ccEmails: 'sender@tricoast-os.com',
  fromName: 'Dana Rep',
  replyTo: 'reply+quote.q1@inbound.tricoast-os.com',
  subject: 'Re: TC-1001 — Kitchen',
  bodyText: 'Hello,\nWe can start Tuesday.',
  html: 'Hello,<br/>We can start Tuesday.',
  quoteId: 'q1',
  quoteNumber: 'TC-1001',
  customerName: 'Pat Customer',
  sentByEmail: 'sender@tricoast-os.com',
  sentByName: 'Dana Rep',
  sourceFunction: 'queueEmail',
};

async function queue(svc, overrides = {}) {
  return createQueuedEmail(svc, { ...QUEUE_INPUT, delaySeconds: 45, nowMs: START, ...overrides });
}

let fetchMock;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const acceptWith = (id = 'resend-1') => ({ ok: true, json: async () => ({ id }) });

describe('undo window', () => {
  it('is a real delay inside the configured 30-60 second range', () => {
    expect(clampUndoSeconds(5)).toBe(MIN_UNDO_SECONDS);
    expect(clampUndoSeconds(600)).toBe(MAX_UNDO_SECONDS);
    expect(clampUndoSeconds('50')).toBe(50);
    expect(clampUndoSeconds(undefined)).toBe(DEFAULT_UNDO_SECONDS);
    expect(clampUndoSeconds('not-a-number')).toBe(DEFAULT_UNDO_SECONDS);
  });

  it('schedules the send for the end of the window, not for now', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    expect(record.status).toBe(STATUS_PENDING);
    expect(record.scheduled_for).toBe(iso(45_000));
    expect(record.audit_events[0].action).toBe('queued');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('clamps a misconfigured window instead of trusting it', async () => {
    const svc = makeSvc();
    const record = await queue(svc, { delaySeconds: 1 });
    expect(record.delay_seconds).toBe(MIN_UNDO_SECONDS);
    expect(record.scheduled_for).toBe(iso(MIN_UNDO_SECONDS * 1000));
  });
});

describe('cancellation prevents the send', () => {
  it('cancels a waiting email, reports it honestly and never contacts the provider', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    const result = await cancelQueuedEmail(svc, {
      id: record.id,
      actorEmail: 'sender@tricoast-os.com',
      actorName: 'Dana Rep',
      nowMs: START + 10_000,
    });

    expect(result.cancelled).toBe(true);
    expect(result.status).toBe(STATUS_CANCELLED);
    expect(result.message).toMatch(/never submitted/i);

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).toBe(STATUS_CANCELLED);
    expect(stored.cancelled_by).toBe('sender@tricoast-os.com');
    expect(stored.audit_events.map((e) => e.action)).toEqual(['queued', 'cancelled']);

    // The sweep must leave a cancelled email alone…
    const sweep = await processQueuedBatch(svc, { apiKey: 'key', nowMs: START + 10 * 60_000 });
    expect(sweep.sent).toBe(0);
    // …and nothing was ever submitted to Resend.
    expect(fetchMock).not.toHaveBeenCalled();

    // The Email Delivery Log tells the same story.
    const log = await svc.entities.EmailLog.get(stored.email_log_id);
    expect(log.status).toBe(STATUS_CANCELLED);
    expect(log.cancelled_reason).toBe('Undo Send');
  });

  it('survives a page refresh or a closed tab — the pending email is server-side', async () => {
    const svc = makeSvc();
    const queued = await queue(svc);

    // A new session only has what the database holds.
    const reloaded = await svc.entities.ScheduledEmail.get(queued.id);
    expect(reloaded.status).toBe(STATUS_PENDING);
    expect(isCancellable(reloaded)).toBe(true);

    const result = await cancelQueuedEmail(svc, {
      id: reloaded.id,
      actorEmail: 'sender@tricoast-os.com',
      nowMs: START + 20_000,
    });
    expect(result.cancelled).toBe(true);
    expect(result.draft.body).toBe(QUEUE_INPUT.bodyText);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still cancels right up to the deadline, and the queued draft comes back editable', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const justBeforeDeadline = Date.parse(record.scheduled_for) - 1;

    const result = await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com', nowMs: justBeforeDeadline });
    expect(result.cancelled).toBe(true);

    const draft = result.draft;
    expect(draft.subject).toBe(QUEUE_INPUT.subject);
    expect(draft.to).toBe('customer@example.com');
    expect(draft.quote_id).toBe('q1');
    expect(buildRestoredDraft({ ...record, status: STATUS_CANCELLED }).body).toBe(QUEUE_INPUT.bodyText);
  });

  it('refuses to cancel someone else\u2019s email, and lets an admin do it', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    const denied = await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'other@tricoast-os.com' });
    expect(denied.cancelled).toBe(false);
    expect(denied.reason).toBe('forbidden');

    const stillWaiting = await svc.entities.ScheduledEmail.get(record.id);
    expect(stillWaiting.status).toBe(STATUS_PENDING);

    const allowed = await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'admin@tricoast-os.com', isAdmin: true });
    expect(allowed.cancelled).toBe(true);
  });

  it('reports a missing email instead of pretending it cancelled something', async () => {
    const svc = makeSvc();
    const result = await cancelQueuedEmail(svc, { id: 'does-not-exist', actorEmail: 'sender@tricoast-os.com' });
    expect(result.cancelled).toBe(false);
    expect(result.reason).toBe('not_found');
  });
});

describe('cancellation after submission is refused, never faked', () => {
  it('will not cancel an email that has already been submitted', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), Date.parse(record.scheduled_for));
    expect(claimed).not.toBeNull();
    fetchMock.mockResolvedValueOnce(acceptWith('resend-42'));
    const sent = await submitQueuedEmail(svc, claimed, { apiKey: 'key', nowMs: START + 46_000 });
    expect(sent.status).toBe(STATUS_SENT);

    const result = await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com', nowMs: START + 47_000 });
    expect(result.cancelled).toBe(false);
    expect(result.reason).toBe('not_cancellable');
    expect(result.status).toBe(STATUS_SENT);
    expect(result.message).toMatch(/can no longer be recalled/i);

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).toBe(STATUS_SENT);
    expect(stored.audit_events.map((e) => e.action)).toEqual(['queued', 'submitted']);
  });

  it('refuses to cancel a delivered email and says why', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), Date.parse(record.scheduled_for));
    fetchMock.mockResolvedValueOnce(acceptWith('resend-7'));
    await submitQueuedEmail(svc, claimed, { apiKey: 'key', nowMs: START + 46_000 });

    const delivered = await markDeliveryOutcome(svc, { resendEmailId: 'resend-7', outcome: 'delivered', detail: 'email.delivered' });
    expect(delivered.status).toBe(STATUS_DELIVERED);

    const result = await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com' });
    expect(result.cancelled).toBe(false);
    expect(result.message).toMatch(/can no longer be recalled/i);
    expect(recallBlockedMessage(STATUS_DELIVERED)).toMatch(/can no longer be recalled/i);
  });

  it('ignores a delivery event for an email that was cancelled (it was never sent)', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com' });

    const outcome = await markDeliveryOutcome(svc, { resendEmailId: 'resend-ghost', outcome: 'delivered' });
    expect(outcome.matched).toBe(false);

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).toBe(STATUS_CANCELLED);
  });
});

describe('the safety-net sweep submits exactly what is due', () => {
  it('submits a due email once its undo window has closed', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    fetchMock.mockResolvedValueOnce(acceptWith('resend-9'));

    const sweep = await processQueuedBatch(svc, { apiKey: 'key', nowMs: Date.parse(record.scheduled_for) + 1_000 });

    expect(sweep).toMatchObject({ due: 1, sent: 1, failed: 0, skipped: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).toBe(STATUS_SENT);
    expect(stored.resend_email_id).toBe('resend-9');

    const log = await svc.entities.EmailLog.get(stored.email_log_id);
    expect(log.status).toBe(STATUS_SENT);
    expect(log.resend_email_id).toBe('resend-9');
  });

  it('leaves emails whose undo window is still open alone — and cancellable', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    const sweep = await processQueuedBatch(svc, { apiKey: 'key', nowMs: START + 5_000 });
    expect(sweep.due).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).toBe(STATUS_PENDING);
    expect(isCancellable(stored)).toBe(true);
  });

  it('never sends the same email twice', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    fetchMock.mockResolvedValue(acceptWith('resend-11'));
    const dueAt = Date.parse(record.scheduled_for) + 1_000;

    const first = await processQueuedBatch(svc, { apiKey: 'key', nowMs: dueAt });
    const second = await processQueuedBatch(svc, { apiKey: 'key', nowMs: dueAt + 60_000 });

    expect(first.sent).toBe(1);
    expect(second.due).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('lets only one submitter win a claim on the same email', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    const first = await claimQueuedEmail(svc, record, makeClaimToken(), START + 46_000);
    const second = await claimQueuedEmail(svc, record, makeClaimToken(), START + 46_000);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('a cancellation that lands first makes the submitter lose the claim', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com', nowMs: START + 40_000 });
    const claim = await claimQueuedEmail(svc, record, makeClaimToken(), START + 46_000);

    expect(claim).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('failures are reported as failures', () => {
  it('retries a rejected send on the same record and then marks it failed', async () => {
    const svc = makeSvc();
    const record = await queue(svc);

    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), Date.parse(record.scheduled_for));
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, text: async () => 'domain not verified' });
    const first = await submitQueuedEmail(svc, claimed, { apiKey: 'key', nowMs: START + 46_000 });

    expect(first.status).toBe(STATUS_PENDING);
    expect(first.attempts).toBe(1);
    const retrying = await svc.entities.ScheduledEmail.get(record.id);
    expect(retrying.error).toMatch(/domain not verified/);
    expect(retrying.claim_token).toBe('');

    // Reject every further attempt until the cap is reached.
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' });
    let outcome = first;
    let clock = Date.parse(record.scheduled_for);
    while (outcome.status === STATUS_PENDING && outcome.attempts < MAX_SEND_ATTEMPTS) {
      clock += 60_000;
      const due = await svc.entities.ScheduledEmail.filter({ status: STATUS_PENDING });
      const claimedAgain = await claimQueuedEmail(svc, due[0], makeClaimToken(), clock);
      outcome = await submitQueuedEmail(svc, claimedAgain, { apiKey: 'key', nowMs: clock });
    }

    expect(outcome.status).toBe(STATUS_FAILED);
    const failed = await svc.entities.ScheduledEmail.get(record.id);
    expect(failed.status).toBe(STATUS_FAILED);
    expect(failed.attempt_count).toBe(MAX_SEND_ATTEMPTS);
    expect(failed.failed_at).toBeTruthy();
    expect(failed.audit_events.filter((e) => e.action === 'failed')).toHaveLength(1);

    // A failed send is not cancellable — there is nothing left to recall.
    const cancelAttempt = await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com' });
    expect(cancelAttempt.cancelled).toBe(false);
    expect(cancelAttempt.message).toMatch(/nothing to recall/i);
  });

  it('reports a network failure without ever claiming the email was cancelled', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), Date.parse(record.scheduled_for));
    fetchMock.mockRejectedValueOnce(new Error('socket hang up'));

    const outcome = await submitQueuedEmail(svc, claimed, { apiKey: 'key', nowMs: START + 46_000 });
    expect(outcome.status).toBe(STATUS_PENDING);
    expect(outcome.error).toMatch(/socket hang up/);

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).not.toBe(STATUS_CANCELLED);
    expect(stored.status).not.toBe(STATUS_SENT);
  });

  it('halts on the emergency kill switch instead of sending', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), Date.parse(record.scheduled_for));

    const outcome = await submitQueuedEmail(svc, claimed, { apiKey: 'key', killSwitchArmed: true });
    expect(outcome.status).toBe(STATUS_FAILED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes an interrupted claim as failed without resending it (no duplicates)', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const abandoned = await claimQueuedEmail(svc, record, 'lost-token', START + 46_000);
    expect(abandoned.status).toBe('sending');

    // Too soon to conclude anything.
    const early = await processQueuedBatch(svc, { apiKey: 'key', nowMs: START + 47_000 });
    expect(early.stale_claims_closed).toBe(0);

    const late = await processQueuedBatch(svc, { apiKey: 'key', nowMs: START + 46_000 + STALE_CLAIM_MS + 1_000 });
    expect(late.stale_claims_closed).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.status).toBe(STATUS_FAILED);
    expect(stored.error).toMatch(/delivery state is unknown/i);
  });
});

describe('delivery status and the audit trail', () => {
  it('records Delivered from the provider webhook and keeps the whole trail', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), Date.parse(record.scheduled_for));
    fetchMock.mockResolvedValueOnce(acceptWith('resend-21'));
    await submitQueuedEmail(svc, claimed, { apiKey: 'key', nowMs: START + 46_000 });

    const result = await markDeliveryOutcome(svc, { resendEmailId: 'resend-21', outcome: 'delivered', nowMs: START + 90_000 });
    expect(result.status).toBe(STATUS_DELIVERED);

    const stored = await svc.entities.ScheduledEmail.get(record.id);
    expect(stored.delivered_at).toBe(iso(90_000));
    expect(stored.audit_events.map((e) => e.action)).toEqual(['queued', 'submitted', 'delivered']);
    expect(stored.audit_events[1].detail).toMatch(/no longer recallable/i);

    const log = await svc.entities.EmailLog.get(stored.email_log_id);
    expect(log.status).toBe(STATUS_DELIVERED);
    expect(log.delivered_at).toBeTruthy();
  });

  it('mirrors every status change into the Email Delivery Log', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    const pendingLog = await svc.entities.EmailLog.get(record.email_log_id);

    expect(pendingLog.status).toBe(STATUS_PENDING);
    expect(pendingLog.scheduled_email_id).toBe(record.id);
    expect(pendingLog.undo_expires_at).toBe(record.scheduled_for);
    expect(pendingLog.recipients).toBe('customer@example.com');
    expect(pendingLog.body_text).toBe(QUEUE_INPUT.bodyText);
  });

  it('builds a normalized provider payload and a restore-ready draft', async () => {
    const svc = makeSvc();
    const record = await queue(svc, {
      toEmails: 'CUSTOMER@Example.com, second@example.com',
      ccEmails: '',
      attachments: [{ filename: 'quote.html', url: 'https://media.base44.com/quote.html' }],
    });

    const payload = buildResendPayload(record);
    expect(payload.to).toEqual(['customer@example.com', 'second@example.com']);
    expect(payload.cc).toBeUndefined();
    expect(payload.reply_to).toBe(QUEUE_INPUT.replyTo);
    expect(payload.attachments).toEqual([{ filename: 'quote.html', path: 'https://media.base44.com/quote.html' }]);
    expect(payload.html).toContain('We can start Tuesday');

    const draft = buildRestoredDraft(record);
    expect(draft.body).toBe(QUEUE_INPUT.bodyText);
    expect(draft.subject).toBe(QUEUE_INPUT.subject);
  });

  it('never reports a cancelled email as sent, whatever the provider says afterwards', async () => {
    const svc = makeSvc();
    const record = await queue(svc);
    await cancelQueuedEmail(svc, { id: record.id, actorEmail: 'sender@tricoast-os.com' });
    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), START + 60_000);
    expect(claimed).toBeNull();
  });
});