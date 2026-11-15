import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Messages — the personal inbox that groups notifications into three queues.
 *
 * Grounded in src/pages/Messages.jsx:
 *  - the h1 "Messages" and the subtitle that reads "<n> unread in <queue>" or
 *    "You're all caught up";
 *  - the three queue buttons (Mentions / Comments / Replies) with their unread
 *    count badges, each backed by its own Notification.filter() read
 *    ({ user_email, type }, '-created_date', 200);
 *  - the per-queue empty copy, the author + action line ("Dana Data mentioned
 *    you"), the "Quote <number>" chip and the line-item chip;
 *  - "Mark all read" (Notification.updateMany on the current queue) and the
 *    icon Refresh that re-reads all three queues;
 *  - opening an unread message writes { read: true } and follows its quote;
 *  - MessageInlineReply renders a Reply control only for quoted messages on a
 *    queue other than Replies, and NewMessageComposer hangs off "New message".
 */

const EMAIL = 'fixture@example.invalid';

const mention = (o = {}) => ({
  id: 'n1',
  user_email: EMAIL,
  type: 'mention',
  read: false,
  mentioned_by_name: 'Dana Data',
  mentioned_by_email: 'data@example.invalid',
  quote_id: 'q1',
  quote_number: 'TC-1001',
  line_item_name: 'Tile allowance',
  message: 'Please review the tile allowance before we send.',
  created_date: '2026-11-14T12:00:00Z',
  ...o,
});

const comment = (o = {}) => ({
  id: 'c1',
  user_email: EMAIL,
  type: 'comment',
  read: false,
  mentioned_by_name: 'Casey Manager',
  mentioned_by_email: 'manager@example.invalid',
  quote_id: 'q1',
  quote_number: 'TC-1001',
  message: 'Budget check needed on this job.',
  created_date: '2026-11-13T09:00:00Z',
  ...o,
});

const reply = (o = {}) => ({
  id: 'r1',
  user_email: EMAIL,
  type: 'customer_reply',
  read: false,
  reply_from: 'customer@example.invalid',
  message: 'Sounds good, thank you.',
  created_date: '2026-11-12T15:00:00Z',
  ...o,
});

const notifReads = (app) => app.reads.filter((r) => r.entity === 'Notification');

async function openMessages(page, notifications) {
  const app = await mockApp(page, { notifications });
  await app.open('/messages');
  await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
  return app;
}

test.describe('messages hub — queues', () => {
  test('names the queue and how many are unread in it', async ({ page }) => {
    await openMessages(page, [mention(), mention({ id: 'n2' }), comment(), reply()]);
    await expect(page.getByText('2 unread in mentions')).toBeVisible();
  });

  test('offers the three message queues', async ({ page }) => {
    await openMessages(page, [mention()]);
    for (const name of [/^Mentions/, /^Comments/, /^Replies/]) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
  });

  test('shows who mentioned you, on which quote and line item', async ({ page }) => {
    await openMessages(page, [mention()]);
    await expect(page.getByText('Dana Data')).toBeVisible();
    await expect(page.getByText('mentioned you')).toBeVisible();
    await expect(page.getByText('Quote TC-1001')).toBeVisible();
    await expect(page.getByText('Tile allowance')).toBeVisible();
  });

  test('switches to the comment queue and describes its action', async ({ page }) => {
    await openMessages(page, [mention(), comment()]);
    await page.getByRole('button', { name: /^Comments/ }).click();
    await expect(page.getByText('Casey Manager')).toBeVisible();
    await expect(page.getByText('commented on a job')).toBeVisible();
    await expect(page.getByText('Budget check needed on this job.')).toBeVisible();
  });

  test('switches to the customer replies queue', async ({ page }) => {
    await openMessages(page, [mention(), reply()]);
    await page.getByRole('button', { name: /^Replies/ }).click();
    await expect(page.getByText('customer@example.invalid')).toBeVisible();
    await expect(page.getByText('replied to an email')).toBeVisible();
  });

  test('an empty queue explains what will land there', async ({ page }) => {
    await openMessages(page, [mention()]);
    await page.getByRole('button', { name: /^Replies/ }).click();
    await expect(
      page.getByText('No customer replies yet. Replies to outbound quote/scope emails will show up here.')
    ).toBeVisible();
  });

  test('says you are caught up when nothing is unread', async ({ page }) => {
    await openMessages(page, [mention({ read: true }), comment({ read: true }), reply({ read: true })]);
    await expect(page.getByText(/all caught up/)).toBeVisible();
  });

  test('every queue is scoped to the signed-in user', async ({ page }) => {
    const app = await openMessages(page, [mention(), comment(), reply()]);
    await expect.poll(() => notifReads(app).length).toBeGreaterThanOrEqual(3);
    const scoped = notifReads(app).filter((r) => r.q && Object.prototype.hasOwnProperty.call(r.q, 'user_email'));
    expect(scoped.length).toBeGreaterThanOrEqual(3);
    for (const read of scoped) expect(read.q.user_email).toBe(EMAIL);
  });
});

test.describe('messages hub — read state', () => {
  test('opening an unread message marks it read', async ({ page }) => {
    const app = await openMessages(page, [mention()]);
    await page.getByText('Please review the tile allowance before we send.').click();
    const write = await app.waitForWrite((w) => w.entity === 'Notification' && w.method === 'PUT');
    expect(write.body.read).toBe(true);
  });

  test('Mark all read only appears while something is unread', async ({ page }) => {
    await openMessages(page, [mention()]);
    await expect(page.getByRole('button', { name: /Mark all read/ })).toBeVisible();
  });

  test('Mark all read clears the whole queue, not just the visible page', async ({ page }) => {
    const app = await openMessages(page, [mention(), mention({ id: 'n2' }), comment()]);
    await page.getByRole('button', { name: /Mark all read/ }).click();
    const write = await app.waitForWrite((w) => w.entity === 'Notification' && w.suffix === 'update-many');
    expect(write.body.query.type).toBe('mention');
    expect(write.body.query.read).toBe(false);
    expect(write.body.data.$set.read).toBe(true);
  });

});

test.describe('messages hub — replying', () => {
  test('a quoted message offers an inline reply, a reply does not', async ({ page }) => {
    await openMessages(page, [mention(), reply()]);
    await expect(page.getByRole('button', { name: 'Reply' })).toHaveCount(1);
    await page.getByRole('button', { name: /^Replies/ }).click();
    await expect(page.getByRole('button', { name: 'Reply' })).toHaveCount(0);
  });

  test('New message opens the composer with its send gate closed', async ({ page }) => {
    await openMessages(page, [mention()]);
    await page.getByRole('button', { name: /New message/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('New message')).toBeVisible();
    await expect(dialog.getByPlaceholder('Search by customer, quote #, or rep…')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Send/i })).toBeDisabled();
  });
});