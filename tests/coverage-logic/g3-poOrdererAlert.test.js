/**
 * Modules covered: base44/shared/poOrdererAlert.ts (add-on created -> tell
 * purchasing), base44/shared/getNotificationCCEmails.ts.
 *
 * Findings: S20 (escape helpers that replace each character with itself) — a
 * further instance at poOrdererAlert.ts:328-332: escapeHtml() maps "&" to "&",
 * "<" to "<", ">" to ">", so the add-on summary reaches the email unescaped.
 *
 * Plain English: when an AFS or material add-on is created, every PO orderer
 * gets an in-app notification and an email, and the global CC list gets a
 * copy. These tests check who is told, what the subject and table say, and
 * that a failure anywhere never breaks the add-on itself.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createFakeBase44 } from '../harness/index.js';
import { sendAddonPoAlert } from '../../base44/shared/poOrdererAlert.ts';
import { getNotificationCCEmails } from '../../base44/shared/getNotificationCCEmails.ts';

afterEach(() => vi.restoreAllMocks());

const users = [
  { email: 'po1@example.test', role: 'po_orderer' },
  { email: 'po2@example.test', role: 'po_orderer' },
  { email: 'rep@example.test', role: 'user' },
];
const parent = { id: 'p1', quote_number: 'Q-500', customer_name: 'Test Customer', renovation_type: 'Bathroom', region: 'Ontario', sales_rep_name: 'Test Rep' };
const addon = { id: 'a1', quote_number: 'Q-500-AFS1', parent_quote_id: 'p1', renovation_type: 'AFS Add-on' };

describe('getNotificationCCEmails', () => {
  it('reads the JSON list from AppSettings; missing or malformed -> []', async () => {
    let env = createFakeBase44({ data: { AppSettings: [{ key: 'notification_cc_emails', value: '["cc1@example.test","cc2@example.test"]' }] } });
    expect(await getNotificationCCEmails(env.client)).toEqual(['cc1@example.test', 'cc2@example.test']);
    env = createFakeBase44();
    expect(await getNotificationCCEmails(env.client)).toEqual([]);
    env = createFakeBase44({ data: { AppSettings: [{ key: 'notification_cc_emails', value: 'not json' }] } });
    expect(await getNotificationCCEmails(env.client)).toEqual([]);
  });
});

describe('sendAddonPoAlert', () => {
  it('AFS add-on: one in-app notification and one email per PO orderer, plus CC copies', async () => {
    const env = createFakeBase44({ users, data: { AppSettings: [{ key: 'notification_cc_emails', value: '["cc@example.test"]' }] } });
    await sendAddonPoAlert(env.client, { addonQuote: addon, parentQuote: parent, kind: 'afs', summary: 'Added heated floor\nRemoved niche' });
    const notes = env.records('Notification');
    expect(notes.map((n) => n.user_email).sort()).toEqual(['po1@example.test', 'po2@example.test']);
    expect(notes[0]).toMatchObject({
      type: 'po_message', quote_id: 'a1', quote_number: 'Q-500-AFS1', read: false,
      message: 'AFS Add-on created on parent Q-500 — Add-on Q-500-AFS1 (Test Customer): Added heated floor',
    });
    const mails = env.emails();
    const direct = mails.filter((m) => !m.subject.startsWith('[CC]'));
    expect(direct.map((m) => m.to[0]).sort()).toEqual(['po1@example.test', 'po2@example.test']);
    expect(direct[0].subject).toBe('[AFS Add-on] Parent Q-500 → Add-on Q-500-AFS1 — review for PO ordering');
    expect(direct[0].body).toContain('AFS Add-on — PO Ordering Action Needed');
    expect(direct[0].body).toContain('>AFS Add-on</td>'); // add-on's own type wins over the parent's
    expect(direct[0].body).toContain('>Test Rep</td>');
    const cc = mails.filter((m) => m.subject.startsWith('[CC]'));
    expect(cc).toHaveLength(1);
    expect(cc[0].to).toEqual(['cc@example.test']);
    expect(cc[0].body.startsWith('<p>Added heated floor</p>')).toBe(true);
  });

  it('material add-on with no parent record falls back to the add-on fields and dashes', async () => {
    const env = createFakeBase44({ users });
    await sendAddonPoAlert(env.client, { addonQuote: { id: 'a2', parent_quote_id: 'p9', customer_name: 'Other Customer' }, parentQuote: null, kind: 'materials', summary: 'Vanity' });
    const [mail] = env.emails();
    expect(mail.subject).toBe('[Material Add-on] Parent p9 → Add-on a2 — review for PO ordering');
    expect(mail.body).toContain('>Other Customer</td>');
    expect(mail.body).toContain('>—</td>');
    expect(env.records('Notification')[0].message).toBe('Material Add-on created on parent p9 — Add-on a2 (Other Customer): Vanity');
  });

  it('does nothing without an add-on, without PO orderers, or when the user read fails', async () => {
    const env = createFakeBase44({ users: [{ email: 'rep@example.test', role: 'user' }] });
    await sendAddonPoAlert(env.client, { addonQuote: null, parentQuote: parent, kind: 'afs', summary: 'x' });
    await sendAddonPoAlert(env.client, { addonQuote: addon, parentQuote: parent, kind: 'afs', summary: 'x' });
    expect(env.emails()).toHaveLength(0);
    expect(env.records('Notification')).toHaveLength(0);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = { asServiceRole: { entities: { User: { filter: async () => { throw new Error('down'); } } } } };
    await expect(sendAddonPoAlert(failing, { addonQuote: addon, parentQuote: parent, kind: 'afs', summary: 'x' })).resolves.toBeUndefined();
  });

  it('notification and email failures are swallowed so the add-on flow never breaks', async () => {
    const client = { asServiceRole: {
      entities: {
        User: { filter: async () => [{ email: 'po@example.test' }] },
        Notification: { create: async () => { throw new Error('n'); } },
        AppSettings: { filter: async () => { throw new Error('s'); } },
      },
      integrations: { Core: { SendEmail: async () => { throw new Error('e'); } } },
    } };
    await expect(sendAddonPoAlert(client, { addonQuote: addon, parentQuote: parent, kind: 'afs', summary: 'x' })).resolves.toBeUndefined();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S20 (poOrdererAlert.ts:328): the summary is HTML-escaped in the email body', async () => {
    const env = createFakeBase44({ users });
    await sendAddonPoAlert(env.client, { addonQuote: addon, parentQuote: parent, kind: 'afs', summary: 'Tile <b>& grout</b>' });
    expect(env.emails()[0].body).toContain('Tile &lt;b&gt;&amp; grout&lt;/b&gt;');
  });
});
