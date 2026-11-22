import { QueryClient } from '@tanstack/react-query';
import { retryAfterMs } from '@/lib/entityReadRetry';


// Don't retry on rate-limit responses — the retry would just fire
// another request into the same rate-limit window and make things
// worse. We DO retry genuine transient/network errors once.
export function isRateLimitError(err) {
	const msg = (err?.message || String(err || '')).toLowerCase();
	// Match the platform's actual 429 phrasing ("app entity traffic volume limit
	// exceeded") plus the common variants, so React Query does NOT retry a rate-limit
	// response (a retry fires another request into the same limit window and makes
	// the 429 worse). Only genuine transient/network errors retry once.
	return msg.includes('rate limit') ||
		msg.includes('limit exceeded') ||
		msg.includes('traffic volume') ||
		msg.includes('too many requests') ||
		msg.includes('429');
}

// Backoff for the one retry React Query makes: exponential, capped, and never
// shorter than a Retry-After the platform asked for — plus jitter, so a screen
// full of queries that all failed at once does not retry in lockstep.
export function queryRetryDelay(attemptIndex, err) {
	const backoff = Math.min(1000 * 2 ** attemptIndex, 8000);
	const jitter = Math.floor(Math.random() * 400);
	return Math.max(backoff + jitter, retryAfterMs(err) ?? 0);
}

export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: (failureCount, err) => !isRateLimitError(err) && failureCount < 1,
			retryDelay: queryRetryDelay,
			// Keep fetched data "fresh" for this long so navigating away
			// and returning to a page (or re-rendering a tab) does not
			// immediately re-fire every heavy entity query and trip the
			// platform's per-minute API rate limit.
			// Three-minute freshness keeps a bursty dashboard (e.g.
			// SchedulingDashboard's 5+ heavy entity reads on mount) from
			// refiring the same reads every time the user navigates back
			// and forth inside the app — that burst was tripping the
			// platform's per-minute API rate limit.
			staleTime: 3 * 60_000,
			// Keep unused data in the cache so a quick back-and-forth
			// doesn't refetch at all.
			gcTime: 5 * 60_000,
		},
		mutations: {
			retry: false,
		},
	},
});