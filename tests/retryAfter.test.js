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

  it('reads a capitalized Retry-After header on a plain object', () => {
    expect(retryAfterMs({ headers: { 'Retry-After': '7' } })).toBe(7000);
  });
});

/**
 * The shape the SDK actually hands the gateway — captured from the running app
 * with a mocked 429. `message` is only "Request failed with status code 429";
 * the platform's advisory is on `data.error`. Reading `message` alone returned
 * null, so the retry used its own ~1.5s backoff inside a still-closed window.
 */
describe('retryAfterMs: the Base44Error the SDK hands the gateway', () => {
  const base44Error = {
    name: 'Base44Error',
    message: 'Request failed with status code 429',
    status: 429,
    code: null,
    data: { status: 429, error: 'App entity read traffic volume limit exceeded — retry after 5 seconds' },
    originalError: {
      response: { status: 429, headers: { 'retry-after': '5' } },
    },
  };

  it('reads the advertised wait out of data.error', () => {
    expect(retryAfterMs(base44Error)).toBe(5000);
  });

  it('still reads it when only the body carries the words', () => {
    expect(retryAfterMs({ status: 429, message: 'Request failed with status code 429', data: { error: 'traffic volume limit exceeded — retry after 48 seconds' } })).toBe(48000);
  });

  it('reads the real header off the wrapped transport error', () => {
    const noBody = { status: 429, message: 'Request failed with status code 429', originalError: { response: { headers: { 'Retry-After': '11' } } } };
    expect(retryAfterMs(noBody)).toBe(11000);
  });

  it('gives the observed error the full advertised backoff', () => {
    expect(backoffDelayMs(0, { baseDelayMs: 2000, maxDelayMs: 8000 }, base44Error)).toBeGreaterThanOrEqual(5000);
  });

  it('still returns null for an error with no advisory anywhere', () => {
    expect(retryAfterMs({ status: 429, message: 'Request failed with status code 429', data: { status: 429 } })).toBeNull();
  });
});