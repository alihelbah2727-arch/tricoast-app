import { describe, it, expect } from 'vitest';
import { quoteSendBlock, isQuoteApprover } from '../src/lib/quoteSendRules.js';

const rep = { role: 'user' };
const manager = { role: 'sales_manager' };
const admin = { role: 'admin' };

describe('quoteSendBlock', () => {
  it('approved quote from a consultant who does not need approval can be sent', () => {
    const r = quoteSendBlock({ quote: { approval_status: 'approved' }, user: rep, repProfile: {} });
    expect(r.blocked).toBe(false);
  });

  it('voluntary review still waiting blocks the consultant, not a manager', () => {
    const quote = { approval_status: 'pending_approval' };
    expect(quoteSendBlock({ quote, user: rep, repProfile: {} }).blocked).toBe(true);
    expect(quoteSendBlock({ quote, user: manager, repProfile: {} }).blocked).toBe(false);
    expect(quoteSendBlock({ quote, user: admin, repProfile: {} }).blocked).toBe(false);
  });

  it('consultant who must get approval is blocked until approved', () => {
    const repProfile = { requires_quote_approval: true };
    expect(quoteSendBlock({ quote: {}, user: rep, repProfile }).blocked).toBe(true);
    expect(quoteSendBlock({ quote: { approval_status: 'rejected' }, user: rep, repProfile }).reason).toMatch(/rejected/);
    expect(quoteSendBlock({ quote: { approval_status: 'approved' }, user: rep, repProfile }).blocked).toBe(false);
  });

  it('a rejected quote from a consultant who does not need approval is not blocked (unchanged rule)', () => {
    expect(quoteSendBlock({ quote: { approval_status: 'rejected' }, user: rep, repProfile: {} }).blocked).toBe(false);
  });

  it('custom lines waiting for approval block everyone, managers included', () => {
    const services = [{ is_custom: true, approval_status: 'Pending' }];
    const r = quoteSendBlock({ quote: { approval_status: 'approved' }, user: admin, repProfile: {}, services });
    expect(r.blocked).toBe(true);
    expect(r.customItemsPending).toBe(true);
    expect(r.approvalBlocked).toBe(false);
  });

  it('missing rep profile or lines is treated as no approval flag and no custom lines', () => {
    expect(quoteSendBlock({ quote: {}, user: rep }).blocked).toBe(false);
  });

  it('approvers are admins and sales managers only', () => {
    expect(isQuoteApprover(admin)).toBe(true);
    expect(isQuoteApprover(manager)).toBe(true);
    expect(isQuoteApprover({ role: 'finance' })).toBe(false);
    expect(isQuoteApprover(null)).toBe(false);
  });
});
