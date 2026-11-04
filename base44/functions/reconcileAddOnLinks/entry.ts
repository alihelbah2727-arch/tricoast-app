import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { isCommittedAddOn, money } from '../../shared/addOnRollup.ts';
import { raiseAddOnReviewFlag } from '../../shared/addOnReviewFlags.ts';

/**
 * Link existing add-on / AFS change-order contracts to their main job.
 *
 * Only records with no parent (or a parent that no longer resolves) are
 * examined. A record is linked ONLY when exactly one main job matches on a
 * strong, business-meaningful key (the lead it came from, else the customer's
 * email + site address). Anything else is left untouched and reported as
 * ambiguous for a human to resolve.
 *
 * What it changes: the add-on's `parent_quote_id`, nothing else. Money, status,
 * signatures, line items, orders, schedules and history are never modified, so
 * every figure and document the customer received stays exactly as it was.
 * Idempotent: once linked, a record is never examined again.
 */

const PAGE = 200;
const MAX_PAGES = 12;

const normEmail = (v: string) => String(v || '').trim().toLowerCase();
const normText = (v: string) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.,]/g, '');

async function pageThrough(base44: any, filter: any) {
  const out: any[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const res = await base44.asServiceRole.entities.Quote.filter(filter, {
      sort: 'created_date',
      limit: PAGE,
      ...(cursor ? { cursor } : {}),
    });
    out.push(...(res?.items || []));
    if (!res?.has_more || !res?.next_cursor) return { items: out, complete: true };
    cursor = res.next_cursor;
  }
  return { items: out, complete: false };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = body?.dry_run === true;

    // 1. Every add-on-like contract: created by the AFS configurator, or whose
    //    contract notes carry the AFS change log. One targeted read each.
    const [byType, byNotes] = await Promise.all([
      pageThrough(base44, { renovation_type: 'AFS Add-on', is_deleted: { $ne: true } }),
      pageThrough(base44, { notes: { $regex: '^AFS Add-on' }, is_deleted: { $ne: true } }),
    ]);
    const seen = new Set<string>();
    const addOnLikes: any[] = [];
    for (const q of [...byType.items, ...byNotes.items]) {
      if (!q?.id || seen.has(q.id)) continue;
      seen.add(q.id);
      addOnLikes.push(q);
    }
    const complete = byType.complete && byNotes.complete;

    // 2. Which parents actually exist.
    const parentIds = [...new Set(addOnLikes.map((q) => q.parent_quote_id).filter(Boolean))];
    const existingParents = new Map<string, any>();
    for (let i = 0; i < parentIds.length; i += PAGE) {
      const chunk = parentIds.slice(i, i + PAGE);
      const res = await base44.asServiceRole.entities.Quote.filter({ id: { $in: chunk } }, { limit: PAGE });
      for (const p of res?.items || []) existingParents.set(p.id, p);
    }

    const alreadyLinked = addOnLikes.filter((q) => q.parent_quote_id && existingParents.has(q.parent_quote_id));
    const unlinked = addOnLikes.filter((q) => !q.parent_quote_id || !existingParents.has(q.parent_quote_id));

    // 3. Candidate main jobs for the unlinked ones (one read per key set).
    const emails = [...new Set(unlinked.map((q) => normEmail(q.customer_email)).filter(Boolean))];
    const leadIds = [...new Set(unlinked.map((q) => q.lead_id).filter(Boolean))];
    const candidates: any[] = [];
    for (let i = 0; i < emails.length; i += PAGE) {
      const res = await base44.asServiceRole.entities.Quote.filter(
        { customer_email: { $in: emails.slice(i, i + PAGE) }, is_deleted: { $ne: true } },
        { limit: PAGE },
      );
      candidates.push(...(res?.items || []));
    }
    for (let i = 0; i < leadIds.length; i += PAGE) {
      const res = await base44.asServiceRole.entities.Quote.filter(
        { lead_id: { $in: leadIds.slice(i, i + PAGE) }, is_deleted: { $ne: true } },
        { limit: PAGE },
      );
      candidates.push(...(res?.items || []));
    }

    // A main job is a top-level quote that is not itself an add-on and not closed.
    const mainJobs = [...new Map(candidates.map((c) => [c.id, c])).values()]
      .filter((c) => !c.parent_quote_id && !['Cancelled', 'Merged'].includes(c.status));

    const linked: any[] = [];
    const ambiguous: any[] = [];

    for (const addon of unlinked) {
      const email = normEmail(addon.customer_email);
      const address = normText(addon.customer_address);

      const byLead = addon.lead_id ? mainJobs.filter((p) => p.lead_id && p.lead_id === addon.lead_id) : [];
      const byCustomer = mainJobs.filter((p) => email && normEmail(p.customer_email) === email
        && (!address || !normText(p.customer_address) || normText(p.customer_address) === address));

      let match: any = null;
      let matchedOn = '';
      if (byLead.length === 1) {
        match = byLead[0];
        matchedOn = 'lead_id';
      } else if (byLead.length === 0 && byCustomer.length === 1) {
        match = byCustomer[0];
        matchedOn = 'customer_email+address';
      }

      if (!match) {
        const pool = byLead.length > 1 ? byLead : byCustomer;
        ambiguous.push({
          addon_id: addon.id,
          addon_number: addon.quote_number || '',
          customer_name: addon.customer_name || '',
          customer_email: addon.customer_email || '',
          total: money(addon.total),
          status: addon.status || '',
          reason: pool.length > 1
            ? `${pool.length} possible main jobs match this add-on — a human must choose.`
            : 'No main job matches this add-on on lead, customer email or address.',
          candidate_parents: pool.slice(0, 10).map((p) => ({
            id: p.id,
            quote_number: p.quote_number || '',
            customer_name: p.customer_name || '',
            total: money(p.total),
          })),
        });
        continue;
      }

      if (!dryRun) {
        // The ONLY write: point the add-on at its main job.
        await base44.asServiceRole.entities.Quote.update(addon.id, { parent_quote_id: match.id });
        if (isCommittedAddOn({ ...addon, parent_quote_id: match.id })) {
          try {
            await raiseAddOnReviewFlag(base44, { ...addon, parent_quote_id: match.id }, match);
          } catch (e) {
            console.error('review flag failed for', addon.id, (e as any)?.message || e);
          }
        }
      }

      linked.push({
        addon_id: addon.id,
        addon_number: addon.quote_number || '',
        customer_name: addon.customer_name || '',
        total: money(addon.total),
        status: addon.status || '',
        parent_id: match.id,
        parent_number: match.quote_number || '',
        matched_on: matchedOn,
      });
    }

    const summary = `${addOnLikes.length} add-on contract(s) examined · ${alreadyLinked.length} already linked · `
      + `${linked.length} ${dryRun ? 'would be linked' : 'linked'} · ${ambiguous.length} flagged for review`
      + (complete ? '' : ' · READ CEILING REACHED, run again to continue');

    const record = await base44.entities.AddOnLinkReview.create({
      run_at: new Date().toISOString(),
      run_by_email: user.email || '',
      run_by_name: user.full_name || '',
      dry_run: dryRun,
      status: complete ? 'completed' : 'partial',
      scanned: addOnLikes.length,
      unlinked_found: unlinked.length,
      linked_count: dryRun ? 0 : linked.length,
      ambiguous_count: ambiguous.length,
      already_linked_count: alreadyLinked.length,
      linked: dryRun ? [] : linked,
      ambiguous,
      summary,
      recommendations: [
        ambiguous.length > 0
          ? 'Resolve the flagged add-ons by opening the add-on and setting its main job — nothing was changed for them.'
          : 'No add-on links need attention.',
        'No money, status, signature, order, schedule or history was modified by this run.',
      ],
    });

    return Response.json({
      success: true,
      review_id: record?.id,
      dry_run: dryRun,
      scanned: addOnLikes.length,
      already_linked: alreadyLinked.length,
      linked,
      ambiguous,
      complete,
      summary,
    });
  } catch (error: any) {
    const msg = String(error?.message || '');
    if (/limit exceeded|traffic volume|too many requests|\b429\b/i.test(msg)) {
      return Response.json({ error: 'TriCoast OS is busy right now. Please run the reconciliation again in a moment.' }, { status: 503 });
    }
    return Response.json({ error: msg }, { status: 500 });
  }
}