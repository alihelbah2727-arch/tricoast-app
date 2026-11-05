/**
 * AFS change orders on a main job, rendered as prompt context for the Rough
 * Materials Advisor.
 *
 * A main job can carry post-signing AFS change orders (child quotes with
 * `renovation_type = 'AFS Add-on'`). Each one changes what gets built, so the
 * rough materials for the job have to reflect the job AS IT NOW STANDS — the
 * original sold scope plus every active AFS change — instead of the base scope
 * alone. Those changes are never generated as their own separate list.
 *
 * This module reads the change orders and their scope lines and builds the
 * "AFS CHANGE ORDERS" block that is appended to the advisor's kickoff message.
 * Nothing about pricing, calculation or saving changes here.
 */

const AFS_RENOVATION_TYPE = 'AFS Add-on';

/** A change order that still counts towards the job: raised, not cancelled, not deleted. */
const isActiveAfs = (q: any) =>
  !!q
  && !!q.parent_quote_id
  && q.renovation_type === AFS_RENOVATION_TYPE
  && q.is_active !== false
  && q.is_deleted !== true
  && q.status !== 'Cancelled';

const lineTotal = (line: any): number => {
  const total = Number(line?.total_price);
  if (!Number.isNaN(total) && line?.total_price !== null && line?.total_price !== undefined) return total;
  return (Number(line?.unit_price) || 0) * (Number(line?.quantity) || 1);
};

const lineDescription = (line: any): string =>
  String(line?.description || line?.scope_description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);

function describeLine(line: any): string {
  const name = String(line?.line_item_name || line?.service_type || 'Change').trim();
  const qty = Number(line?.quantity) || 1;
  const removal = lineTotal(line) < 0;
  const desc = lineDescription(line);
  return `  • ${removal ? '[REMOVAL] ' : ''}${name} — qty ${qty}${desc ? ` — ${desc}` : ''}`;
}

/**
 * Build the AFS prompt block for a main job. Returns an empty block for a
 * change order itself or a job with no active AFS changes, so callers can
 * append it unconditionally.
 */
export async function buildAfsScopeBlock(base44: any, quote: any): Promise<{ count: number; text: string }> {
  if (!quote?.id || quote.parent_quote_id) return { count: 0, text: '' };

  const children = await base44.asServiceRole.entities.Quote
    .filter({ parent_quote_id: quote.id }, '-created_date', 50)
    .catch(() => []);
  const afsQuotes = (children || []).filter(isActiveAfs);
  if (!afsQuotes.length) return { count: 0, text: '' };

  const sections: string[] = [];
  for (const child of afsQuotes) {
    const lines = await base44.asServiceRole.entities.ServiceLineItem
      .filter({ quote_id: child.id }, 'sort_order', 200)
      .catch(() => []);
    const heading = `--- AFS change order ${child.quote_number || child.id}${child.quote_date ? ` (${child.quote_date})` : ''}`;
    const body = (lines || []).length
      ? (lines || []).map(describeLine).join('\n')
      : '  • (no scope lines recorded on this change order)';
    sections.push(`${heading}\n${body}`);
  }

  const text = [
    '## AFS CHANGE ORDERS ON THIS JOB',
    `This main job has ${afsQuotes.length} AFS change order(s) raised after signing. Generate the rough materials for the job AS IT NOW STANDS: the original sold scope PLUS every AFS change listed below.`,
    '',
    'Rules for AFS scope:',
    '- Work out the added construction work in each AFS change and include its rough materials in the SAME list as the base scope, combined with the base quantities — one row per product with the total quantity, never a second row for the same SKU.',
    '- [REMOVAL] lines reduce the scope: work out what the removed work would have needed and reduce or drop that quantity from the list.',
    '- The AFS block only adds to (or subtracts from) the base scope. Do not re-list or re-price base-scope work because of it.',
    '- If an AFS line\'s material impact is genuinely unclear, record it in Assumptions & Flags instead of guessing.',
    '',
    ...sections,
  ].join('\n');

  return { count: afsQuotes.length, text };
}