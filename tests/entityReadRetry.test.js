import { describe, it, expect } from 'vitest';
import { withRateLimitRetry, isRateLimitReadError } from '@/lib/entityReadRetry';

/**
 * Cover for the "data comes up empty when opening a screen" defect.
 *
 * The platform rate limits entity reads per endpoint, app and caller (429 /
 * "app entity traffic volume limit exceeded"). A read that gave up on that
 * response left the page rendering its empty state, so a screen opened during a
 * busy minute looked like it had no data at all. These tests pin the behaviour
 * that fixes it: rate-limited READS are retried after a waiting delay, other
 * errors are not retried, and the retries are bounded.
 */

const RATE_LIMIT_MESSAGE = 'app entity traffic volume limit exceeded';

// Delays are shrunk so the suite runs instantly.
const fast = { attempts: 3, baseDelayMs: 1, maxDelayMs: 2 };

describe('isRateLimitReadError', () => {
  it('recognizes the platform rate-limit message', () => {
    expect(isRateLimitReadError(new Error(RATE_LIMIT_MESSAGE))).toBe(true);
    expect(isRateLimitReadError(new Error('Too Many Requests'))).toBe(true);
  });

  it('recognizes a 429 status even without the message', () => {
    const err = new Error('Request failed');
    err.status = 429;
    expect(isRateLimitReadError(err)).toBe(true);
  });

  it('does not treat a genuine failure as a rate limit', () => {
    expect(isRateLimitReadError(new Error('Record not found'))).toBe(false);
    expect(isRateLimitReadError(new Error('Unauthorized'))).toBe(false);
  });
});

describe('withRateLimitRetry', () => {
  it('returns the result straight away when the read succeeds', async () => {
    let calls = 0;
    const result = await withRateLimitRetry(async () => {
      calls += 1;
      return ['row'];
    }, fast);
    expect(result).toEqual(['row']);
    expect(calls).toBe(1);
  });

  it('retries a rate-limited read and returns the data once the limit clears', async () => {
    let calls = 0;
    const result = await withRateLimitRetry(async () => {
      calls += 1;
      if (calls < 3) throw new Error(RATE_LIMIT_MESSAGE);
      return ['data after the wait'];
    }, fast);
    expect(calls).toBe(3);
    expect(result).toEqual(['data after the wait']);
  });

  it('does not retry an error that is not a rate limit', async () => {
    let calls = 0;
    await expect(
      withRateLimitRetry(async () => {
        calls += 1;
        throw new Error('Unauthorized');
      }, fast)
    ).rejects.toThrow('Unauthorized');
    expect(calls).toBe(1);
  });

  it('gives up after the attempt budget instead of retrying forever', async () => {
    let calls = 0;
    await expect(
      withRateLimitRetry(async () => {
        calls += 1;
        throw new Error(RATE_LIMIT_MESSAGE);
      }, fast)
    ).rejects.toThrow(RATE_LIMIT_MESSAGE);
    expect(calls).toBe(3);
  });
});