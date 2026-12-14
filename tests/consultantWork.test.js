import { describe, it, expect } from 'vitest';
import { doNowItems, describeItem, visitsOn, DAY_MS } from '../src/lib/consultantWork.js';

const NOW = new Date('2026-12-13T15:00:00Z').getTime();
const daysAgo = (n) => new Date(NOW - n * DAY_MS).toISOString();
const dateAgo = (n) => daysAgo(n).slice(0, 10);

describe('doNowItems', () => {
  it('lists an overdue follow-up once, not also as a no-contact lead', () => {
    const lead = { id: 'L1', status: 'In Progress', created_date: daysAgo(10) };
    const items = doNowItems({
      leads: [lead],
      followUps: [{ id: 'F1', type: 'follow_up', lead_id: 'L1', follow_up_date: dateAgo(3) }],
      now: NOW,
    });
    expect(items.map((i) => i.kind)).toEqual(['follow_up']);
  });

  it('a follow-up marked done is not listed', () => {
    const items = doNowItems({
      leads: [{ id: 'L1', status: 'In Progress', created_date: daysAgo(1) }],
      followUps: [{ id: 'F1', type: 'follow_up', lead_id: 'L1', follow_up_date: dateAgo(3), completed_at: daysAgo(1) }],
      now: NOW,
    });
    expect(items).toEqual([]);
  });

  it('a new lead never contacted for over 48 hours is a new lead; a contacted one is no contact', () => {
    const items = doNowItems({
      leads: [
        { id: 'N', status: 'New', created_date: daysAgo(3) },
        { id: 'C', status: 'In Progress', created_date: daysAgo(9) },
        { id: 'fresh', status: 'New', created_date: daysAgo(1) },
      ],
      contacts: [{ lead_id: 'C', type: 'phone_call', created_date: daysAgo(4) }],
      now: NOW,
    });
    const kinds = Object.fromEntries(items.map((i) => [i.lead.id, i.kind]));
    expect(kinds).toEqual({ N: 'new_lead', C: 'no_contact' });
  });

  it('visit done more than a day ago with no quote is listed; with a quote it is not', () => {
    const visited = { id: 'V', status: 'In Progress', created_date: daysAgo(1), site_visit_date: dateAgo(2) };
    const quoted = { id: 'Q', status: 'In Progress', created_date: daysAgo(1), site_visit_date: dateAgo(2) };
    const items = doNowItems({
      leads: [visited, quoted],
      contacts: [{ lead_id: 'V', type: 'phone_call', created_date: daysAgo(0.5) }, { lead_id: 'Q', type: 'phone_call', created_date: daysAgo(0.5) }],
      quotes: [{ id: 'q1', lead_id: 'Q', status: 'Pending', last_sent_at: daysAgo(0.2) }],
      now: NOW,
    });
    expect(items.map((i) => `${i.kind}:${i.lead.id}`)).toEqual(['visit_no_quote:V']);
  });

  it('a quote sent 3+ days ago with no views is listed; opened or recent ones are not', () => {
    const items = doNowItems({
      quotes: [
        { id: 'a', status: 'Sent', last_sent_at: daysAgo(5) },
        { id: 'b', status: 'Sent', last_sent_at: daysAgo(5) },
        { id: 'c', status: 'Sent', last_sent_at: daysAgo(1) },
        { id: 'd', status: 'Sent', last_sent_at: daysAgo(5), is_deleted: true },
      ],
      views: { b: { quoteViews: 2, contractOpens: 0 } },
      now: NOW,
    });
    expect(items.map((i) => i.quote.id)).toEqual(['a']);
  });

  it('unread customer replies are listed, read ones are not, oldest item first', () => {
    const items = doNowItems({
      replies: [
        { id: 'r1', read: false, created_date: daysAgo(1), quote_id: 'x' },
        { id: 'r2', read: true, created_date: daysAgo(2) },
      ],
      quotes: [{ id: 'a', status: 'Sent', last_sent_at: daysAgo(6) }],
      now: NOW,
    });
    expect(items.map((i) => i.kind)).toEqual(['not_opened', 'customer_reply']);
  });
});

describe('describeItem and visitsOn', () => {
  it('words the wait in days', () => {
    expect(describeItem({ kind: 'not_opened', at: NOW - 5 * DAY_MS }, NOW).detail).toBe('sent 5 days ago');
  });
  it('lists the day\'s visits by start time, skipping lost leads', () => {
    const d = '2026-12-13';
    const out = visitsOn([
      { id: 'b', site_visit_date: d, site_visit_start_time: '14:30', status: 'In Progress' },
      { id: 'a', site_visit_date: d, site_visit_start_time: '10:00', status: 'New' },
      { id: 'x', site_visit_date: d, status: 'Lost' },
      { id: 'y', site_visit_date: '2026-12-14', status: 'New' },
    ], d);
    expect(out.map((l) => l.id)).toEqual(['a', 'b']);
  });
});

import { nextStepByLead } from '../src/lib/consultantWork.js';

describe('nextStepByLead', () => {
  it('a Do now item wins, otherwise the stage decides', () => {
    const leads = [
      { id: 'a', status: 'In Progress' },
      { id: 'b', status: 'In Progress', site_visit_date: '2026-12-15' },
      { id: 'c', status: 'In Progress', site_visit_date: '2026-12-01' },
      { id: 'd', status: 'In Progress', site_visit_date: '2026-12-01' },
      { id: 'e', status: 'New' },
      { id: 'f', status: 'Lost' },
    ];
    const quotes = [
      { id: 'q1', lead_id: 'c', status: 'Sent' },
      { id: 'q2', lead_id: 'd', status: 'Pending' },
    ];
    const items = [{ kind: 'new_lead', lead: leads[4] }];
    const out = nextStepByLead(leads, quotes, items, NOW);
    expect(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.text]))).toEqual({
      a: 'Book a site visit', b: 'Visit 12/15', c: 'Waiting on customer', d: 'Send the quote', e: 'Call: new lead', f: 'Closed',
    });
    expect(out.e.urgent).toBe(true);
  });
});
