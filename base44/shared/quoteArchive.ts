// Shared quote archive (soft-delete) helpers used by archiveQuote / restoreQuote.
//
// Archiving a quote marks it `is_deleted = true` (with a timestamp + actor) so it
// moves to the recoverable Deleted Archive instead of being permanently removed.
// Add-on (child) quotes are archived with their parent so the whole contract tree
// is hidden from active views and restored together. Line-item children
// (services, materials, reports, attachments …) are intentionally NOT flagged —
// they stay attached so an archived quote can still be reviewed in full and
// restored without losing any linked record data.

const ARCHIVE_FIELDS = (email: string) => ({
  is_deleted: true,
  deleted_at: new Date().toISOString(),
  deleted_by: email,
});

const RESTORE_FIELDS = () => ({
  is_deleted: false,
  deleted_at: null,
  deleted_by: null,
});

// Collect a quote + all its descendant add-on quote ids (BFS by parent_quote_id).
// Returns the full set of ids to archive/restore as a unit.
async function collectQuoteTree(base44: any, rootIds: string[]): Promise<string[]> {
  const collected = new Set<string>(rootIds);
  let frontier = [...rootIds];
  // Cap depth to avoid pathological loops; add-on trees are shallow.
  for (let depth = 0; depth < 10 && frontier.length > 0; depth++) {
    const children = await base44.asServiceRole.entities.Quote.filter(
      { parent_quote_id: { $in: frontier } },
      '-created_date',
      500
    );
    const next: string[] = [];
    for (const c of children || []) {
      if (!collected.has(c.id)) {
        collected.add(c.id);
        next.push(c.id);
      }
    }
    frontier = next;
  }
  return Array.from(collected);
}

// Sold quotes are permanent records of a contract — they may never be archived.
export const SOLD_QUOTE_STATUSES = ['Sold', 'Sold Paid in Full'];

// Every sold quote inside a quote tree (the requested quotes plus their add-on
// descendants). Callers use this to refuse a delete before anything is written.
export async function findSoldQuotesInTree(base44: any, rootIds: string[]) {
  const ids = await collectQuoteTree(base44, rootIds);
  if (ids.length === 0) return [];
  const quotes = await base44.asServiceRole.entities.Quote.filter(
    { id: { $in: ids } },
    '-created_date',
    500
  );
  return (quotes || [])
    .filter((q: any) => SOLD_QUOTE_STATUSES.includes(q.status))
    .map((q: any) => ({ id: q.id, quote_number: q.quote_number, customer_name: q.customer_name }));
}

export async function archiveQuoteTree(base44: any, quoteIds: string[], byEmail: string) {
  const ids = await collectQuoteTree(base44, quoteIds);
  const now = new Date().toISOString();
  // Update all quotes in the tree in one pass (per id — service role bypasses RLS).
  let archived = 0;
  for (const id of ids) {
    try {
      await base44.asServiceRole.entities.Quote.update(id, {
        is_deleted: true,
        deleted_at: now,
        deleted_by: byEmail,
      });
      archived++;
    } catch (e) {
      console.warn('archiveQuote: failed to update', id, e?.message || e);
    }
  }
  return { archived, ids };
}

export async function restoreQuoteTree(base44: any, quoteIds: string[]) {
  const ids = await collectQuoteTree(base44, quoteIds);
  let restored = 0;
  for (const id of ids) {
    try {
      await base44.asServiceRole.entities.Quote.update(id, {
        is_deleted: false,
        deleted_at: null,
        deleted_by: null,
      });
      restored++;
    } catch (e) {
      console.warn('restoreQuote: failed to update', id, e?.message || e);
    }
  }
  return { restored, ids };
}

export { ARCHIVE_FIELDS, RESTORE_FIELDS };