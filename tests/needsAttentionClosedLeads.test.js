// L50 (Live System Log), open question O29 part 3. Owner, 2026-12-14: Lost and No
// Opportunity leads are left out of Needs attention, and can be seen behind a
// "Closed leads (ignored)" filter on the Leads page (doNowItems includeClosed).
import { describe, it, expect } from 'vitest';
import { doNowItems, isClosedItem, DAY_MS } from '../src/lib/consultantWork.js';

const NOW = new Date('2026-12-13T15:00:00Z').getTime();
const daysAgo = (n) => new Date(NOW - n * DAY_MS).toISOString();
const dateAgo = (n) => daysAgo(n).slice(0, 10);

describe('L50 Needs attention leaves closed leads out', () => {
  for (const status of ['Lost', 'No Opportunity']) {
    const lead = { id: 'L1', status, created_date: daysAgo(20), closing_reason_category: 'Other' };
    const sentQuote = { id: 'Q1', lead_id: 'L1', status: 'Sent', last_sent_at: daysAgo(6), created_date: daysAgo(7) };
    const followUp = { id: 'F1', type: 'follow_up', lead_id: 'L1', follow_up_date: dateAgo(2) };

    it(`a ${status} lead's unopened quote and overdue follow-up are not listed`, () => {
      expect(doNowItems({ leads: [lead], quotes: [sentQuote], now: NOW })).toEqual([]);
      expect(doNowItems({ leads: [lead], followUps: [followUp], now: NOW })).toEqual([]);
    });

    it(`with includeClosed they are returned, marked as closed (the "ignored" filter)`, () => {
      const items = doNowItems({ leads: [lead], quotes: [sentQuote], followUps: [followUp], now: NOW, includeClosed: true });
      expect(items.map((i) => i.kind).sort()).toEqual(['follow_up', 'not_opened']);
      expect(items.every(isClosedItem)).toBe(true);
    });
  }

  it('open leads are unchanged, and a quote with no lead is still listed', () => {
    const items = doNowItems({
      leads: [{ id: 'L2', status: 'In Progress', created_date: daysAgo(20) }],
      quotes: [
        { id: 'Q2', lead_id: 'L2', status: 'Sent', last_sent_at: daysAgo(6), created_date: daysAgo(7) },
        { id: 'Q3', status: 'Sent', last_sent_at: daysAgo(6), created_date: daysAgo(7) },
      ],
      now: NOW,
    });
    expect(items.map((i) => i.key).sort()).toEqual(['q:Q2', 'q:Q3']);
    expect(items.some(isClosedItem)).toBe(false);
  });
});
