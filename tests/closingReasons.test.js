// Owner, 2026-12-14 (O29): On Hold and Pending need a reason, like Lost and No Opportunity.
import { describe, it, expect } from 'vitest';
import { requiresClosingReason, closingReasonsFor, HOLD_REASONS, LOST_REASONS, NO_OPPORTUNITY_REASONS } from '../src/lib/closingReasons.js';

describe('lead status reasons', () => {
  it('Lost, No Opportunity, On Hold and Pending need a reason; open and sold statuses do not', () => {
    for (const s of ['Lost', 'No Opportunity', 'On Hold', 'Pending']) expect(requiresClosingReason(s)).toBe(true);
    for (const s of ['New', 'In Progress', 'Sold']) expect(requiresClosingReason(s)).toBe(false);
  });
  it('each status offers its own list, each ending with Other', () => {
    expect(closingReasonsFor('On Hold')).toBe(HOLD_REASONS);
    expect(closingReasonsFor('Pending')).toBe(HOLD_REASONS);
    expect(closingReasonsFor('Lost')).toBe(LOST_REASONS);
    expect(closingReasonsFor('No Opportunity')).toBe(NO_OPPORTUNITY_REASONS);
    for (const list of [HOLD_REASONS, LOST_REASONS, NO_OPPORTUNITY_REASONS]) expect(list[list.length - 1]).toBe('Other');
  });
  it('a hold reason is not a valid Lost reason (it must not carry over)', () => {
    expect(HOLD_REASONS.filter((r) => r !== 'Other' && LOST_REASONS.includes(r))).toEqual([]);
  });
});

describe('check-back answer for On Hold / Pending', async () => {
  const { needsCheckBack, checkBackAnswered, checkBackLater } = await import('../src/lib/closingReasons.js');
  it('only On Hold and Pending ask for it', () => {
    expect(['On Hold', 'Pending'].every(needsCheckBack)).toBe(true);
    expect(['New', 'In Progress', 'Lost', 'No Opportunity', 'Sold'].some(needsCheckBack)).toBe(false);
  });
  it('a date or "not sure" answers it; nothing does not', () => {
    expect(checkBackAnswered({ hold_check_back_date: '2027-01-05' })).toBe(true);
    expect(checkBackAnswered({ hold_check_back_unsure: true })).toBe(true);
    expect(checkBackAnswered({})).toBe(false);
    expect(checkBackAnswered({ hold_check_back_date: '  ', hold_check_back_unsure: false })).toBe(false);
  });
  it('checkBackLater gives the date only while it is ahead and the lead is on hold', () => {
    expect(checkBackLater({ status: 'On Hold', hold_check_back_date: '2027-01-05' }, '2026-12-14')).toBe('2027-01-05');
    expect(checkBackLater({ status: 'On Hold', hold_check_back_date: '2026-12-14' }, '2026-12-14')).toBe('');
    expect(checkBackLater({ status: 'Lost', hold_check_back_date: '2027-01-05' }, '2026-12-14')).toBe('');
  });
});
