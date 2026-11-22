// Shared vendor list loader for the purchase-order vendor pickers (create + send).
//
// The Vendor collection holds several hundred records, so a single call such as
// `base44.entities.Vendor.list('name', 200)` silently truncated the list: sorted
// by name it stopped around the vendors beginning with "O", and the dropdown only
// showed everything after a refresh re-ran the query. Every PO vendor picker now
// loads through this helper, which pages the whole collection with the cursor API
// and returns one complete, name-sorted array (de-duplicated by id).

import { base44 } from '@/api/base44Client';

const PAGE_SIZE = 200;
const MAX_PAGES = 100;

export async function fetchAllVendors() {
  const byId = new Map();
  let cursor = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await base44.entities.Vendor.list({
      sort: 'name',
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    });
    const items = result?.items ?? [];
    items.forEach((vendor) => {
      if (vendor?.id && !byId.has(vendor.id)) byId.set(vendor.id, vendor);
    });
    cursor = result?.next_cursor;
    if (!cursor || items.length === 0) break;
  }

  return Array.from(byId.values());
}