import { QueryClient } from '@tanstack/react-query';


export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
			// Keep fetched data "fresh" for this long so navigating away
			// and returning to a page (or re-rendering a tab) does not
			// immediately re-fire every heavy entity query and trip the
			// platform's per-minute API rate limit.
			staleTime: 60_000,
			// Keep unused data in the cache so a quick back-and-forth
			// doesn't refetch at all.
			gcTime: 5 * 60_000,
		},
	},
});