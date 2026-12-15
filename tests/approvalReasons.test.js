import { describe, it, expect } from 'vitest';
import { quoteApprovalReasons, quoteReviewFacts, daysWaiting } from '../src/lib/approvalReasons.js';

const keys = (a) => a.map((x) => x.key);

describe('why a quote waits for approval (new UI)', () => {
  it('names the consultant setting when every quote of theirs needs approval', () => {
    const r = quoteApprovalReasons({ quote: { sales_rep_name: 'Rep' }, rep: { full_name: 'Rep A', requires_quote_approval: true } });
    expect(keys(r)).toEqual(['rep_flag']);
    expect(r[0].text).toMatch(/Rep A must get every quote approved/);
  });

  it('lists hand-typed lines still waiting, with their total', () => {
    const r = quoteApprovalReasons({ quote: {}, rep: {}, pendingLines: [{ total_price: 1200 }, { unit_price: 50, quantity: 2 }] });
    expect(keys(r)).toEqual(['custom_lines']);
    expect(r[0].text).toMatch(/2 hand-typed lines waiting \(\$1,300\)/);
  });

  it('flags a quote reopened from the archive', () => {
    const r = quoteApprovalReasons({ quote: { lifecycle_review_required: true, lifecycle_reactivated_at: '2026-12-01T10:00:00Z' }, rep: {} });
    expect(keys(r)).toEqual(['reopened']);
    expect(r[0].text).toMatch(/2026-12-01/);
  });

  it('gives every reason that applies, in a fixed order', () => {
    const r = quoteApprovalReasons({ quote: { lifecycle_review_required: true }, rep: { requires_quote_approval: true }, pendingLines: [{ total_price: 10 }] });
    expect(keys(r)).toEqual(['rep_flag', 'reopened', 'custom_lines']);
  });

  it('says so when no reason can be found', () => {
    expect(keys(quoteApprovalReasons({ quote: {}, rep: { requires_quote_approval: false } }))).toEqual(['unknown']);
    expect(keys(quoteApprovalReasons({ quote: {} }))).toEqual(['unknown']);
  });
});

describe('what a manager checks before approving', () => {
  it('shows the total, and warns when it was typed by hand', () => {
    const f = quoteReviewFacts({ total: 20356.89, manual_total_override: 18000 });
    expect(f[0].text).toBe('Total $18,000');
    expect(f.find((x) => x.key === 'override')).toMatchObject({ warn: true, text: 'Total typed by hand (calculated $20,357)' });
  });

  it('a zero override still counts as typed by hand; an empty one does not', () => {
    expect(keys(quoteReviewFacts({ total: 100, manual_total_override: 0 }))).toContain('override');
    expect(keys(quoteReviewFacts({ total: 100, manual_total_override: null }))).not.toContain('override');
  });

  it('lists fee, condo, contingency and commission only when they apply', () => {
    expect(keys(quoteReviewFacts({ total: 1 }))).toEqual(['total', 'mgmt']);
    const f = quoteReviewFacts({ total: 1, material_total: 500, management_fee_enabled: true, management_fee: 300, condo_charge_enabled: true, condo_charge: 90, contingency_enabled: true, contingency_amount: 200, commission_percent: 9 });
    expect(keys(f)).toEqual(['total', 'materials', 'mgmt', 'condo', 'contingency', 'commission']);
  });

  it('counts whole days waiting', () => {
    expect(daysWaiting({ approval_requested_at: '2026-12-10T00:00:00Z' }, Date.parse('2026-12-14T12:00:00Z'))).toBe(4);
    expect(daysWaiting({})).toBe(null);
  });
});

describe('hand-typed lines with no price (new UI)', () => {
  it('says no price was entered instead of $0', () => {
    const r = quoteApprovalReasons({ quote: {}, rep: {}, pendingLines: [{ quantity: 7 }] });
    expect(r[0].text).toMatch(/1 hand-typed line waiting \(no price entered\)/);
  });
  it('counts the lines with no price when some have one', () => {
    const r = quoteApprovalReasons({ quote: {}, rep: {}, pendingLines: [{ total_price: 870 }, { quantity: 1 }] });
    expect(r[0].text).toMatch(/\(\$870, 1 with no price\)/);
  });
  it('only says "nothing was flagged" when the consultant setting is the only reason', () => {
    const alone = quoteApprovalReasons({ quote: {}, rep: { requires_quote_approval: true } });
    const withLines = quoteApprovalReasons({ quote: {}, rep: { requires_quote_approval: true }, pendingLines: [{ total_price: 1 }] });
    expect(alone[0].text).toMatch(/Nothing on this quote was flagged/);
    expect(withLines[0].text).not.toMatch(/Nothing on this quote was flagged/);
  });
});
