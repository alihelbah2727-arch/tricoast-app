// Shared helpers for the read-only Data Integrity investigation and the safe
// Customer->Lead remediation. Plain module: exports only, no Deno.serve.
export const nowIso = () => new Date().toISOString();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const PAGE_SIZE = 500;
export const PAGE_SLEEP_MS = 80;
export const RETRY_ATTEMPTS = 5;
export const RETRY_BASE_MS = 4000;
export const RETRY_CAP_MS = 30000;

export const ACTIVE_QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full'];

export function isThrottle(message: string): boolean {
  return /traffic volume limit|rate ?limit|too many requests|429|temporarily unavailable|timed ?out/i.test(message);
}

export function normalize(s: any): string {
  return String(s || '').trim().toLowerCase();
}

export function activeQuote(q: any): boolean {
  return !!q && q.is_active !== false && !q.is_deleted && ACTIVE_QUOTE_STATUSES.includes(q.status);
}

// Reads an entity completely with paged cursor + throttle retry. Returns the records and
// whether the read was complete (false if rate-limited before the end).
export async function readEntityComplete(base44: any, name: string): Promise<{ records: any[]; complete: boolean }> {
  const api = base44.asServiceRole.entities[name];
  if (!api) return { records: [], complete: false };
  const records: any[] = [];
  let cursor: string | undefined;
  let complete = true;
  while (true) {
    let page: any;
    let wait = RETRY_BASE_MS;
    for (let attempt = 1; ; attempt++) {
      try {
        page = cursor ? await api.list({ limit: PAGE_SIZE, cursor }) : await api.list({ limit: PAGE_SIZE });
        break;
      } catch (err: any) {
        const message = String((err && err.message) || err);
        if (attempt >= RETRY_ATTEMPTS) { complete = false; throw err; }
        await sleep(isThrottle(message) ? Math.max(wait, 1500) : wait);
        wait = Math.min(wait * 2, RETRY_CAP_MS);
      }
    }
    const items = Array.isArray(page) ? page : (page.items || []);
    records.push(...items);
    if (Array.isArray(page)) break;
    if (!page.has_more || !page.next_cursor) break;
    cursor = page.next_cursor;
    await sleep(PAGE_SLEEP_MS);
  }
  return { records, complete };
}