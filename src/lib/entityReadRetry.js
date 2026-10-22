// Entity READS that come back with the platform's per-minute traffic-limit
// response are retried. A read that gives up leaves the screen rendering its
// empty state, which is what users see as "the data came up empty" the moment
// they open a screen.
//
// The retry deliberately waits long enough to leave the limit window — an
// instant retry would only add another request to the same window and make the
// limit worse. Writes are never retried: repeating a write is not safe.

const RATE_LIMIT_PATTERN = /rate limit|limit exceeded|traffic volume|too many requests|\b429\b/i;

export function isRateLimitReadError(err) {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status;
  if (Number(status) === 429) return true;
  return RATE_LIMIT_PATTERN.test(String(err?.message ?? err ?? ''));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `read()` and retries it while it fails with a rate-limit response.
 *
 * @param {() => Promise<any>} read - the entity read to run
 * @param {{attempts?: number, baseDelayMs?: number, maxDelayMs?: number}} [options]
 *        attempts = total tries (first try + retries), default 3 (~2s, ~4s apart)
 * @returns the read's result, or throws the last error
 *
 * Any error that is NOT a rate-limit response is thrown straight away, so
 * genuine failures still surface instead of being retried silently.
 */
export async function withRateLimitRetry(read, { attempts = 3, baseDelayMs = 2000, maxDelayMs = 8000 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await read();
    } catch (err) {
      lastError = err;
      if (attempt === attempts - 1 || !isRateLimitReadError(err)) throw err;
      const delay = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
      await sleep(delay + Math.floor(Math.random() * 400));
    }
  }
  throw lastError;
}