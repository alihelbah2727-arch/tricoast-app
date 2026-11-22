/**
 * Load decisions for the Quote Builder's single-quote read.
 *
 * The quote lives in the shared React Query key ['quote', id], which several
 * screens read. Quote Preview and Material Order resolve it with
 * `Quote.filter({ id })` — and a filter that returns no rows caches an EMPTY
 * array as a successful result against that key. The app's default freshness
 * (3 minutes) then suppresses React Query's own refetch, so anyone opening the
 * Quote Builder in that window got a cached, empty "quote".
 *
 * The Builder used to skip that empty array in its load effect but still render,
 * so the page fell back to its blank initial state: Quote Details and Customer
 * Information emptied out and only a hard refresh (which drops the in-memory
 * cache) brought the saved data back. These helpers make an empty read explicit
 * instead of silently treating it as "no quote".
 */

/** The usable quote record from a cached read — an empty or absent read is not a quote. */
export function usableQuoteRecord(data) {
  if (!Array.isArray(data) || data.length === 0) return null;
  return data[0] || null;
}

/**
 * Whether an empty quote read should be re-read once.
 *
 * Only while nothing has been loaded onto the screen yet, so a working screen
 * is never disturbed and unsaved edits are never touched; only once per quote
 * (never a loop); and never on an error, where the query's own retry policy and
 * the connection screen take over.
 */
export function shouldRetryEmptyQuote({ data, isNew, isError, hasLoaded, alreadyRetried }) {
  if (isNew || isError || hasLoaded || alreadyRetried) return false;
  return Array.isArray(data) && data.length === 0;
}