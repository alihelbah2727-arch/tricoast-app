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
  for (let skip = 0; ; skip += pageSize) {
    const page = fields ? await entity.filter(query, sort, pageSize, skip, fields) : await entity.filter(query, sort, pageSize, skip);
    const batch = Array.isArray(page) ? page : (page?.items || []);
    items.push(...batch);
    if (items.length >= max) return { items: items.slice(0, max), truncated: true };
    if (batch.length < pageSize) return { items, truncated: false };
  }
}
