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
