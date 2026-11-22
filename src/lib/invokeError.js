/**
 * Extract the human-readable reason from a failed backend-function invocation.
 *
 * `base44.functions.invoke` rejects on any non-2xx response, so the useful
 * message ("Quote not found", "No valid recipient email address", "Unauthorized",
 * a Resend/provider rejection, ...) lives in the error payload — never in the
 * generic label the calling dialog shows. Callers use this so a failed send tells
 * the user why instead of only that it failed.
 */
export function invokeErrorMessage(error, fallback = 'unknown error') {
  const data = error?.response?.data;
  const candidates = [
    data?.error,
    data?.message,
    data?.detail,
    data?.error?.message,
    error?.message,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  return fallback;
}