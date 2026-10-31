import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * AI Calling dashboard — queue enqueue, per-row actions, opt-out, bulk
 * delete, clear queue, outcome display, and live-call controls (Batch 7).
 *
 * Fully mocked against the real build. No production record is read or
 * written — the dashboard payload, call-log details, and every action
 * function response are served from in-memory fixtures by mockApp.
 *
 * Coverage:
 *  - Queue renders seeded rows (status badges, attempts/max, priority) and
 *    the empty state ("No calls in queue").
 *  - "Call Now" enqueues a manual call (startLeadQualificationCall,
 *    source 'manual_call_now').
 *  - "Retry" overrides eligibility (retryFailedLeadCall, force:true).
 *  - "Cancel" drops a queued call (cancelQueuedLeadCall, no reason).
 *  - "Do Not Call" opts the lead out (cancelQueuedLeadCall, reason
 *    'do_not_call') — the opt-out path.
 *  - Bulk select + "Delete selected" invokes bulkDeleteAICallQueueRows with
 *    the selected queue_ids and toasts the deleted count.
 *  - "Clear Queue" invokes clearAICallQueue with the active filters.
 *  - The call-details drawer renders a non-contact outcome (voicemail) as
 *    "Voicemail" — never the stale "Qualified" — and hides the score.
 *  - A failed action surfaces a friendly error toast.
 *  - A live call's "Send to voicemail" invokes cancelQueuedLeadCall with
 *    reason 'voicemail'.
 */

const queueRow = (id, name, extra = {}) => ({
  id,
  lead_id: 'lead-' + id,
  lead_number: 'L-' + id,
  customer_name: name,
  phone: '4165550' + id.slice(-1),
  store_number: '7001',
  store_name: 'Test Store #7001',
  region: 'Ontario',
  renovation_type: '3PC Bathroom',
  assigned_to_email: 'rep@example.invalid',
  assigned_to_name: 'Jordan Rep',
  priority: 'normal',
  status: 'queued',
  attempts: 1,
  max_attempts: 3,
  last_outcome: '',
  last_duration_seconds: 0,
  scheduled_call_at: null,
  site_visit_date: null,
  ...extra,
});

const dashboard = (queue = [], extra = {}) => ({
  summary: { waiting_to_call: queue.length, calls_today: 0, answered: 0, qualified: 0 },
  queue,
  live_calls: [],
  ...extra,
});

test.describe('AI Calling — queue rendering', () => {
  test('renders seeded queue rows with status, attempts, and priority', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([
        queueRow('q1', 'Alice Queue', { status: 'queued', attempts: 1, priority: 'normal' }),
        queueRow('q2', 'Bob Queue', { status: 'failed', attempts: 3, priority: 'high', last_outcome: 'failed' }),
      ]),
    });
    await f.open('/ai-calling');

    await expect(page.getByRole('heading', { name: 'Queue' })).toBeVisible();
    await expect(page.getByText('Alice Queue')).toBeVisible();
    await expect(page.getByText('Bob Queue')).toBeVisible();
    // status badge text + attempts/max display
    await expect(page.getByText('queued').first()).toBeVisible();
    await expect(page.getByText('3/3')).toBeVisible();
    await expect(page.getByText('high')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows the empty state when the queue is empty', async ({ page }) => {
    const f = await mockApp(page, { aiCallingDashboard: dashboard([]) });
    await f.open('/ai-calling');

    await expect(page.getByText('No calls in queue')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('AI Calling — per-row queue actions', () => {
  test('Call Now enqueues a manual call (source manual_call_now)', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue')]),
    });
    await f.open('/ai-calling');

    await page.locator('button[title="Call Now"]').click();

    const call = await f.waitForWrite((w) => w.fn === 'startLeadQualificationCall');
    expect(call.body).toEqual({ queue_id: 'q1', source: 'manual_call_now' });
    expect(f.errors).toEqual([]);
  });

  test('Retry overrides eligibility (force:true)', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue', { status: 'failed', attempts: 3 })]),
    });
    await f.open('/ai-calling');

    await page.locator('button[title="Retry (override eligibility)"]').click();

    const retry = await f.waitForWrite((w) => w.fn === 'retryFailedLeadCall');
    expect(retry.body).toEqual({ queue_id: 'q1', force: true });
    expect(f.errors).toEqual([]);
  });

  test('Cancel drops the queued call (no reason)', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue')]),
    });
    await f.open('/ai-calling');

    await page.locator('button[title="Cancel"]').click();

    const cancel = await f.waitForWrite((w) => w.fn === 'cancelQueuedLeadCall');
    expect(cancel.body).toEqual({ queue_id: 'q1' });
    expect(f.errors).toEqual([]);
  });

  test('Do Not Call opts the lead out (reason do_not_call)', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue')]),
    });
    await f.open('/ai-calling');

    await page.locator('button[title="Mark Do Not Call"]').click();

    const dnc = await f.waitForWrite((w) => w.fn === 'cancelQueuedLeadCall' && w.body?.reason === 'do_not_call');
    expect(dnc.body).toEqual({ queue_id: 'q1', reason: 'do_not_call' });
    expect(f.errors).toEqual([]);
  });
});

test.describe('AI Calling — bulk delete & clear queue', () => {
  test('bulk select + Delete selected invokes bulkDeleteAICallQueueRows', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([
        queueRow('q1', 'Alice Queue'),
        queueRow('q2', 'Bob Queue'),
      ]),
    });
    page.on('dialog', (d) => d.accept());
    await f.open('/ai-calling');

    await page.getByRole('checkbox', { name: 'Select Alice Queue' }).check();
    await page.getByRole('checkbox', { name: 'Select Bob Queue' }).check();
    await expect(page.getByText('2 selected')).toBeVisible();
    await page.getByRole('button', { name: 'Delete selected' }).click();

    const bulk = await f.waitForWrite((w) => w.fn === 'bulkDeleteAICallQueueRows');
    expect(bulk.body.queue_ids.sort()).toEqual(['q1', 'q2']);
    await expect(page.getByText(/Deleted 2 rows/)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Clear Queue invokes clearAICallQueue with the active filters', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue')]),
    });
    page.on('dialog', (d) => d.accept());
    await f.open('/ai-calling');

    await page.getByRole('button', { name: 'Clear Queue' }).click();

    const clear = await f.waitForWrite((w) => w.fn === 'clearAICallQueue');
    // The function is called with the screen's active filter object (empty when
    // no store/region/consultant filter is applied).
    expect(clear.body).toEqual({ filters: {} });
    expect(f.errors).toEqual([]);
  });
});

test.describe('AI Calling — call details drawer outcome display', () => {
  test('a voicemail call renders as Voicemail and hides the score (never Qualified)', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue', { last_call_id: 'cl1' })]),
      aiCallDetails: {
        log: {
          call_status: 'voicemail',
          qualification_outcome: 'Qualified',
          qualification_score: 85,
          duration_seconds: 30,
          summary: 'Left a voicemail message.',
          consultant_name: 'Jordan Rep',
          attempt_number: 2,
        },
        lead: { customer_name: 'Alice Queue' },
        can_view_recording: false,
        assignments: [],
      },
    });
    await f.open('/ai-calling');

    await page.locator('button[title="View Details"]').click();

    await expect(page.getByRole('heading', { name: 'Call Details' })).toBeVisible();
    // Non-contact outcome overrides the stale "Qualified". The details drawer is
    // a custom panel (not a dialog role), so anchor on its Outcome row — the
    // queue row behind it renders the same label.
    const outcomeRow = page.getByText('Outcome:', { exact: true }).locator('xpath=..');
    await expect(outcomeRow).toContainText('Voicemail');
    await expect(page.getByText('Left a voicemail message.')).toBeVisible();
    // Score is hidden for non-contact calls — "/100" must not render.
    await expect(page.getByText('/100')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('AI Calling — action failures & live calls', () => {
  test('a failed action surfaces a friendly error toast', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([queueRow('q1', 'Alice Queue')]),
      aiCallActionFail: { fn: 'startLeadQualificationCall', reason: 'do_not_call' },
    });
    await f.open('/ai-calling');

    await page.locator('button[title="Call Now"]').click();

    await expect(page.getByText('Call Now failed: This lead is marked Do Not Call')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Send to voicemail on a live call invokes cancelQueuedLeadCall reason voicemail', async ({ page }) => {
    const f = await mockApp(page, {
      aiCallingDashboard: dashboard([], {
        live_calls: [
          {
            id: 'lc1',
            queue_id: 'q1',
            customer_name: 'Live Caller',
            customer_sentiment: 'positive',
            start_time: new Date().toISOString(),
            transcript_lines: [],
            consultant_name: 'Jordan Rep',
            recording_url: '',
          },
        ],
      }),
    });
    await f.open('/ai-calling');

    await expect(page.getByText('Live Caller')).toBeVisible();
    await page.getByRole('button', { name: 'Send to voicemail' }).click();

    const vm = await f.waitForWrite((w) => w.fn === 'cancelQueuedLeadCall' && w.body?.reason === 'voicemail');
    expect(vm.body).toEqual({ queue_id: 'q1', reason: 'voicemail' });
    expect(f.errors).toEqual([]);
  });
});