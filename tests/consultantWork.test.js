import { describe, it, expect } from 'vitest';
import { doNowItems, describeItem, visitsOn, waitingDays, DAY_MS } from '../src/lib/consultantWork.js';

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

  it('a new lead never contacted for over 48 hours is a new lead; a contacted one with no visit is "book a site visit"', () => {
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
    expect(kinds).toEqual({ N: 'new_lead', C: 'book_visit' });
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

describe('book a site visit, quote not sent, one item per lead', () => {
  it('contacted today with no visit is not listed yet; a day later it is', () => {
    const lead = { id: 'B', status: 'In Progress', created_date: daysAgo(5) };
    const today = doNowItems({ leads: [lead], contacts: [{ lead_id: 'B', type: 'phone_call', call_outcome: 'spoke', created_date: daysAgo(0.2) }], now: NOW });
    expect(today).toEqual([]);
    const later = doNowItems({ leads: [lead], contacts: [{ lead_id: 'B', type: 'phone_call', call_outcome: 'spoke', created_date: daysAgo(1.5) }], now: NOW });
    expect(later.map((i) => i.kind)).toEqual(['book_visit']);
    expect(describeItem(later[0], NOW).detail).toBe('no visit booked · last: Called · Spoke to them, yesterday');
  });

  it('a lead with a visit booked or a quote is never "book a site visit"', () => {
    const items = doNowItems({
      leads: [
        { id: 'V', status: 'In Progress', created_date: daysAgo(9), site_visit_date: dateAgo(-3) },
        { id: 'Q', status: 'In Progress', created_date: daysAgo(9) },
      ],
      contacts: [{ lead_id: 'V', type: 'text', created_date: daysAgo(4) }, { lead_id: 'Q', type: 'text', created_date: daysAgo(4) }],
      quotes: [{ id: 'q', lead_id: 'Q', status: 'Sent', last_sent_at: daysAgo(4) }],
      now: NOW,
    });
    expect(items.some((i) => i.kind === 'book_visit')).toBe(false);
  });

  it('drafts not sent 2+ days after writing: one "quote written, not sent" item, not also "no contact"', () => {
    const lead = { id: 'D', status: 'In Progress', created_date: daysAgo(20), site_visit_date: dateAgo(12) };
    const items = doNowItems({
      leads: [lead],
      quotes: [
        { id: 'd1', lead_id: 'D', status: 'Pending', created_date: daysAgo(10) },
        { id: 'd2', lead_id: 'D', status: 'New', created_date: daysAgo(9) },
      ],
      now: NOW,
    });
    expect(items.map((i) => i.kind)).toEqual(['quote_not_sent']);
    expect(items[0].quote.id).toBe('d2');
    expect(describeItem(items[0], NOW).detail).toMatch(/^visited Dec 1 · 2 drafts, none sent · no call, text or email logged in 30 days$/);
  });

  it('a draft written yesterday is not listed yet; a sent quote stops the item', () => {
    const lead = { id: 'D', status: 'In Progress', created_date: daysAgo(3), site_visit_date: dateAgo(2) };
    expect(doNowItems({ leads: [lead], quotes: [{ id: 'd', lead_id: 'D', status: 'Pending', created_date: daysAgo(1) }], now: NOW }).map((i) => i.kind)).toEqual(['no_contact']);
    expect(doNowItems({ leads: [lead], quotes: [{ id: 'd', lead_id: 'D', status: 'Pending', created_date: daysAgo(5) }, { id: 's', lead_id: 'D', status: 'Sent', created_date: daysAgo(5), last_sent_at: daysAgo(1) }], now: NOW })).toEqual([]);
  });

  it('no-contact detail says what happened last and how many tries', () => {
    const lead = { id: 'C', status: 'In Progress', created_date: daysAgo(20), site_visit_date: dateAgo(15) };
    const items = doNowItems({
      leads: [lead],
      contacts: [
        { lead_id: 'C', type: 'phone_call', call_outcome: 'no_answer', created_date: daysAgo(6) },
        { lead_id: 'C', type: 'phone_call', notes: 'left message', created_date: daysAgo(4) },
      ],
      quotes: [{ id: 'q', lead_id: 'C', status: 'Sent', created_date: daysAgo(14), last_sent_at: daysAgo(13) }],
      views: { q: { quoteViews: 1, contractOpens: 0 } },
      now: NOW,
    });
    expect(items.map((i) => i.kind)).toEqual(['no_contact']);
    expect(describeItem(items[0], NOW).detail).toBe('last worked Dec 9 · quote sent Nov 30 · last: Called · Left a message, 4 days ago (2 tries in 30 days)');
  });
});

describe('old drafts', () => {
  it('drafts older than 30 days leave the lead as "no contact", and the detail says so', () => {
    const lead = { id: 'O', status: 'In Progress', created_date: daysAgo(40), site_visit_date: dateAgo(28) };
    const items = doNowItems({ leads: [lead], quotes: [{ id: 'o', lead_id: 'O', status: 'Pending', created_date: daysAgo(35) }], now: NOW });
    expect(items.map((i) => i.kind)).toEqual(['no_contact']);
    expect(describeItem(items[0], NOW).detail).toBe('last worked Nov 15 · visited Nov 15 · 1 draft never sent · no call, text or email logged in 30 days');
  });
});

describe('sent and unopened', () => {
  it('a lead whose quote is sent and unopened is listed once, as the quote', () => {
    const items = doNowItems({
      leads: [{ id: 'C', status: 'In Progress', created_date: daysAgo(20) }],
      quotes: [{ id: 'q', lead_id: 'C', status: 'Sent', created_date: daysAgo(14), last_sent_at: daysAgo(13) }],
      now: NOW,
    });
    expect(items.map((i) => i.kind)).toEqual(['not_opened']);
  });
});

describe('waitingDays', () => {
  it('counts whole days since the item came up, with a level for colour', () => {
    expect(waitingDays({ kind: 'not_opened', at: NOW - 30 * DAY_MS }, NOW)).toEqual({ days: 30, label: '30 days', title: '30 days since the quote was sent', level: 'old' });
    expect(waitingDays({ kind: 'book_visit', at: NOW - 8 * DAY_MS }, NOW).level).toBe('week');
    expect(waitingDays({ kind: 'new_lead', at: NOW - 1 * DAY_MS }, NOW).label).toBe('1 day');
    expect(waitingDays({ kind: 'customer_reply', at: NOW - 3600 * 1000 }, NOW).label).toBe('today');
  });
});

describe('describeItem and visitsOn', () => {
  it('words the wait in days', () => {
    expect(describeItem({ kind: 'not_opened', at: NOW - 5 * DAY_MS }, NOW).detail).toBe('sent Dec 8');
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
