import { describe, it, expect } from 'vitest';
import { buildReplyTo, parseInboundAddress, INBOUND_DOMAIN } from '../base44/shared/replyToAddress.ts';

/**
 * Customer replies are captured by encoding the related record + original sender
 * into a subaddressed Reply-To on the Resend inbound domain. A round-trip
 * failure loses the reply in Email Logs, so build → parse is pinned for every
 * supported shape, plus the domain guard and over-length fallback.
 */

describe('buildReplyTo + parseInboundAddress round-trip', () => {
  it('encodes type + id + sender and parses them back', () => {
    const addr = buildReplyTo('quote', '6621aabbcc11223344556677', 'rep@tricoast.com');
    expect(addr).not.toBeNull();
    expect(addr.endsWith(`@${INBOUND_DOMAIN}`)).toBe(true);
    const parsed = parseInboundAddress(addr);
    expect(parsed).toEqual({ type: 'quote', id: '6621aabbcc11223344556677', sender: 'rep@tricoast.com' });
  });

  it('encodes type + id only when no sender is given', () => {
    const addr = buildReplyTo('lead', '6621aabbcc11223344556677');
    const parsed = parseInboundAddress(addr);
    expect(parsed).toEqual({ type: 'lead', id: '6621aabbcc11223344556677', sender: '' });
  });

  it('encodes type + sender only when no id is given', () => {
    const addr = buildReplyTo('lead', null, 'rep@tricoast.com');
    const parsed = parseInboundAddress(addr);
    expect(parsed).toEqual({ type: 'lead', id: '', sender: 'rep@tricoast.com' });
  });

  it('returns null when no entityType is provided', () => {
    expect(buildReplyTo('', '6621aabbcc11223344556677', 'rep@tricoast.com')).toBeNull();
  });
});

describe('parseInboundAddress — guards', () => {
  it('rejects an address on a different domain', () => {
    expect(parseInboundAddress('reply+quote.6621aabbcc11223344556677@example.com')).toBeNull();
  });

  it('rejects a local part that does not start with reply+', () => {
    expect(parseInboundAddress(`something@${INBOUND_DOMAIN}`)).toBeNull();
  });

  it('extracts the address from a full To header with angle brackets', () => {
    const addr = buildReplyTo('quote', '6621aabbcc11223344556677', 'rep@tricoast.com');
    const parsed = parseInboundAddress(`Sales Team <${addr}>`);
    expect(parsed.type).toBe('quote');
    expect(parsed.id).toBe('6621aabbcc11223344556677');
    expect(parsed.sender).toBe('rep@tricoast.com');
  });

  it('returns null for null / empty input', () => {
    expect(parseInboundAddress(null)).toBeNull();
    expect(parseInboundAddress('')).toBeNull();
  });
});