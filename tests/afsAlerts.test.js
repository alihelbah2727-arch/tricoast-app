import { describe, it, expect } from 'vitest';
import { notifyAfsChange } from '../base44/shared/afsAlerts.ts';

const users = [
  { email: 'pm@x.com', role: 'project_manager' },
  { email: 'sched@x.com', role: 'scheduling' },
  { email: 'sub@x.com', role: 'subcontractor' },
  { email: 'other-sub@x.com', role: 'subcontractor' },
  { email: 'rep@x.com', role: 'user' },
  { email: 'actor@x.com', role: 'project_manager' },
];

function fakeBase44() {
  const created = [];
  return {
    created,
    asServiceRole: {
      entities: {
        User: { list: async () => users },
        Subcontractor: {
          list: async () => [
            { name: 'ACME Plumbing', email: 'sub@x.com' },
            { name: 'Other Trade', email: 'other-sub@x.com' },
          ],
        },
        Notification: { bulkCreate: async (rows) => { created.push(...rows); return rows; } },
      },
    },
  };
}

const parentQuote = {
  id: 'parent-1',
  quote_number: 'TC-1',
  customer_name: 'Jane Doe',
  trade_contractors: { Plumbing: 'ACME Plumbing' },
};

describe('notifyAfsChange', () => {
  it('alerts PM, scheduling and only the assigned subcontractor, never the actor', async () => {
    const base44 = fakeBase44();
    const count = await notifyAfsChange(base44, {
      action: 'created',
      addonQuote: { id: 'addon-1', quote_number: 'TC-AFS-1', total: 1250 },
      parentQuote,
      actorEmail: 'actor@x.com',
    });
    expect(count).toBe(3);
    const emails = base44.created.map(r => r.user_email).sort();
    expect(emails).toEqual(['pm@x.com', 'sched@x.com', 'sub@x.com']);
    expect(base44.created[0]).toMatchObject({
      type: 'afs_change',
      afs_action: 'created',
      afs_addon_id: 'addon-1',
      quote_id: 'parent-1',
    });
    expect(base44.created[0].message).toContain('New AFS added');
    expect(base44.created[0].message).toContain('$1,250.00');
  });

  it('labels updates and cancellations', async () => {
    for (const [action, text] of [['updated', 'AFS updated'], ['cancelled', 'AFS cancelled']]) {
      const base44 = fakeBase44();
      await notifyAfsChange(base44, { action, addonQuote: { id: 'a', total: 0 }, parentQuote });
      expect(base44.created[0].message).toContain(text);
      expect(base44.created[0].afs_action).toBe(action);
    }
  });

  it('ignores unknown actions and missing parents', async () => {
    const base44 = fakeBase44();
    expect(await notifyAfsChange(base44, { action: 'cleared', parentQuote })).toBe(0);
    expect(await notifyAfsChange(base44, { action: 'created', parentQuote: null })).toBe(0);
    expect(base44.created).toHaveLength(0);
  });
});