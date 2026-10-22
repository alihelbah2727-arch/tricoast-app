import { describe, it, expect } from 'vitest';
import { retryAfterMs, backoffDelayMs } from '@/lib/entityReadRetry';

/**
 * The platform can advertise how long to wait in a Retry-After header, a field
 * on the error, or plain words inside the message. All three mean the same
 * thing: the window is closed until then, and a retry before that re-enters it.
 * These tests pin every shape we have actually seen — the message shape is the
 * one that was silently ignored, so the app retried ~2s into a 48s window.
 */
describe('retryAfterMs: every shape the wait arrives in', () => {
  it('reads a numeric Retry-After header', () => {
    expect(retryAfterMs({ response: { headers: { 'retry-after': '48' } } })).toBe(48000);
  });

  it('reads a header object with a get() accessor', () => {
    const headers = { get: (n) => (n === 'retry-after' ? '12' : null) };
    expect(retryAfterMs({ headers })).toBe(12000);
  });

  it('reads an HTTP-date Retry-After', () => {
    const when = new Date(Date.now() + 30000).toUTCString();
    const ms = retryAfterMs({ headers: { 'retry-after': when } });
    expect(ms).toBeGreaterThan(25000);
    expect(ms).toBeLessThanOrEqual(30000);
  });

  it('reads the wait out of the message when no header is sent', () => {
    expect(
      retryAfterMs({ message: 'App entity read traffic volume limit exceeded — retry after 48 seconds' })
    ).toBe(48000);
    expect(retryAfterMs({ message: 'Rate limit exceeded, please retry after 35s' })).toBe(35000);
    expect(retryAfterMs({ message: 'Too many reads. Retry-After: 9 seconds' })).toBe(9000);
  });

  it('returns null when nothing advertises a wait', () => {
    expect(retryAfterMs({ message: 'Quote not found' })).toBeNull();
    expect(retryAfterMs({})).toBeNull();
    expect(retryAfterMs(undefined)).toBeNull();
  });

  it('never backs off shorter than the advertised wait', () => {
    const err = { message: 'traffic volume limit exceeded — retry after 9 seconds' };
    expect(retryAfterMs(err)).toBe(9000);
    expect(backoffDelayMs(0, { baseDelayMs: 500, maxDelayMs: 5000 }, err)).toBeGreaterThanOrEqual(9000);
  });
});