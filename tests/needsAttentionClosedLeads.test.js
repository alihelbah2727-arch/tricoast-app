// L50 (Live System Log), open question O29 part 3. Owner, 2026-12-14: Lost and No
// Opportunity leads are left out of Needs attention, and can be seen behind a
// "Closed leads (ignored)" filter on the Leads page (doNowItems includeSetAside).
import { describe, it, expect } from 'vitest';
import { doNowItems, isClosedItem, setAsideOf, DAY_MS } from '../src/lib/consultantWork.js';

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

    it(`with includeSetAside they are returned, marked as closed (the "ignored" filter)`, () => {
      const items = doNowItems({ leads: [lead], quotes: [sentQuote], followUps: [followUp], now: NOW, includeSetAside: true });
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

describe('Check back later: On Hold / Pending leads before their check-back date (owner, 2026-12-14)', () => {
  const sentQuote = { id: 'Q1', lead_id: 'L1', status: 'Sent', last_sent_at: daysAgo(6), created_date: daysAgo(7) };
  const dayFromNow = (n) => new Date(NOW + n * DAY_MS).toISOString().slice(0, 10);

  it('is left out until the date, set aside as "later", and comes back on the date', () => {
    for (const status of ['On Hold', 'Pending']) {
      const parked = { id: 'L1', status, created_date: daysAgo(20), hold_check_back_date: dayFromNow(5) };
      expect(doNowItems({ leads: [parked], quotes: [sentQuote], now: NOW })).toEqual([]);
      const all = doNowItems({ leads: [parked], quotes: [sentQuote], now: NOW, includeSetAside: true });
      expect(all.map((i) => setAsideOf(i, NOW))).toEqual(['later']);
      const due = { ...parked, hold_check_back_date: dayFromNow(0) };
      expect(doNowItems({ leads: [due], quotes: [sentQuote], now: NOW }).map((i) => i.kind)).toEqual(['not_opened']);
    }
  });

  it('"not sure", a past date, or another status keeps the lead in Needs attention', () => {
    const cases = [
      { status: 'On Hold', hold_check_back_unsure: true },
      { status: 'Pending', hold_check_back_date: dayFromNow(-3) },
      { status: 'In Progress', hold_check_back_date: dayFromNow(5) },
    ];
    for (const c of cases) {
      const items = doNowItems({ leads: [{ id: 'L1', created_date: daysAgo(20), ...c }], quotes: [sentQuote], now: NOW });
      expect(items.map((i) => i.kind)).toEqual(['not_opened']);
    }
  });
});
