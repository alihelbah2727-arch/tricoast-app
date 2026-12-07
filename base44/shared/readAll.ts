// Read every record that matches a query, page by page, instead of "the newest N" (L27).
// Uses the positional form filter(query, sort, limit, skip[, fields]), which every SDK
// version the functions pin supports. Stops at a safety ceiling and says so (truncated),
// so a caller can refuse to act on incomplete data rather than silently use part of it.

export const READ_PAGE = 500;
export const READ_MAX = 20000;

// deno-lint-ignore no-explicit-any
export async function readAll(entity: any, query: Record<string, unknown> = {}, { sort = '-created_date', pageSize = READ_PAGE, max = READ_MAX, fields }: { sort?: string; pageSize?: number; max?: number; fields?: string[] } = {}) {
  // deno-lint-ignore no-explicit-any
  const items: any[] = [];
  const seen = new Set();
  // Paging by position (skip) over a sort that can tie (records created in the same instant)
  // may return a record on two pages; it is kept once. A record deleted mid-read can still
  // shift one record past a page boundary: callers that must not miss anything should re-check.
  if (fields && !fields.includes('id')) fields = ['id', ...fields];
  for (let skip = 0; ; skip += pageSize) {
    const page = fields ? await entity.filter(query, sort, pageSize, skip, fields) : await entity.filter(query, sort, pageSize, skip);
    const batch = Array.isArray(page) ? page : (page?.items || []);
    for (const r of batch) {
      const key = r?.id ?? r;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(r);
    }
    if (items.length >= max) {
      console.warn(`readAll: stopped at the safety limit of ${max} records; the result is incomplete`);
      return { items: items.slice(0, max), truncated: true };
    }
    if (batch.length < pageSize) return { items, truncated: false };
  }
}
