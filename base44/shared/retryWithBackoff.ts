/**
 * Wraps an async operation with retry-on-rate-limit backoff.
 *
 * The platform enforces a per-minute entity read/write budget. When that budget
 * is exceeded, entity calls reject with a 429 ("App entity ... traffic volume
 * limit exceeded") and a "Retry after N seconds" hint. Inside backend
 * functions, an unhandled 429 bubbles up as a generic 500 to the frontend,
 * which surfaces as "Request failed with status code 500" — hiding the real
 * cause and giving the user no chance to recover.
 *
 * This helper retries the operation a few times with increasing delay, so a
 * transient rate-limit window clears and the operation succeeds instead of
 * failing the whole function.
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  opts: { maxRetries?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const maxRetries = opts.maxRetries ?? 4;
  const baseDelayMs = opts.baseDelayMs ?? 2000;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const msg = (err?.message || String(err || '')).toLowerCase();
      const isRateLimit =
        msg.includes('rate limit') ||
        msg.includes('limit exceeded') ||
        msg.includes('traffic volume') ||
        msg.includes('too many requests') ||
        msg.includes('429');
      if (!isRateLimit || attempt === maxRetries) throw err;
      // Respect the server's "Retry after N seconds" hint when present.
      const hint = err?.response?.data?.detail || err?.detail || '';
      const match = String(hint).match(/retry after (\d+) second/i);
      const delayMs = match ? parseInt(match[1], 10) * 1000 : Math.min(baseDelayMs * (attempt + 1), 10000);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}