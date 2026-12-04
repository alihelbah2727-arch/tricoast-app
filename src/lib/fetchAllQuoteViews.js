import { base44 } from '@/api/base44Client';

/**
 * Every stored QuoteView record, read page by page.
 *
 * The engagement list used to read only the newest 1000 views. Once the app had more
 * than that, a job whose views were older than the newest page lost its metrics (views,
 * time spent, last viewed, signal all showed "—"). Paging with the cursor keeps the whole
 * history, so an older job keeps its engagement for as long as its views are stored.
 */
export const QUOTE_VIEW_PAGE_SIZE = 500;

const MAX_PAGES = 400;

export default async function fetchAllQuoteViews() {
  const all = [];
  let cursor = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await base44.entities.QuoteView.filter(
      {},
      { sort: '-created_date', limit: QUOTE_VIEW_PAGE_SIZE, ...(cursor ? { cursor } : {}) },
    );
    const items = res?.items || (Array.isArray(res) ? res : []);
    all.push(...items);
    if (!res?.has_more || !res?.next_cursor) break;
    cursor = res.next_cursor;
  }

  return all;
}