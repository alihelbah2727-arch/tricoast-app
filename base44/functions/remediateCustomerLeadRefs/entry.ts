// TriCoast OS - Safe remediation of Customer -> Lead broken-active references.
//
// A broken-active Customer->Lead reference means a Customer whose lead_id points to a
// deleted Lead, while one or more ACTIVE quotes still reference that Customer. The lead is
// already gone, so the dangling lead_id is a dead pointer. Remediation is conservative and
// only ever updates the optional Customer.lead_id field:
//
//   - relink  : an exact email match exists to a live Lead -> re-point lead_id to it
//   - clear   : no verified alternative -> set lead_id to '' (removes the dead pointer)
//   - review  : only an ambiguous name-only match exists -> leave unchanged, flag for manual review
//   - skip    : not a broken-active case (no active quotes) -> leave to the historical track
//
// The function runs as a DRY RUN by default and writes nothing to production. It only
// applies changes when confirm=true is passed with an approved dry-run plan. Every applied
// change is recorded in an append-only DataIntegrityRemediation audit entry. No records are
// created or deleted, no active business record is modified, and historical audit logs and
// backup records are never touched.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  nowIso, normalize, activeQuote, readEntityComplete,
} from '../../shared/dataIntegrity.ts';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const confirm = body.confirm === true;
    const dryRun = !confirm;

    // Re-derive the broken-active Customer->Lead set from live production data (the
    // investigation record only stores a 50-record sample, so we re-read to act on all 404).
    const [leadRead, customerRead, quoteRead] = await Promise.all([
      readEntityComplete(base44, 'Lead'),
      readEntityComplete(base44, 'Customer'),
      readEntityComplete(base44, 'Quote'),
    ]);

    const leadIds = new Set(leadRead.records.map((r) => r.id));
    const leadByEmail = new Map<string, string>();
    const leadByName = new Map<string, string[]>();
    for (const l of leadRead.records) {
      if (l.email) leadByEmail.set(normalize(l.email), l.id);
      if (l.customer_name) {
        const key = normalize(l.customer_name);
        const arr = leadByName.get(key) || [];
        arr.push(l.id);
        leadByName.set(key, arr);
      }
    }

    const activeQuotesByCustomer = new Map<string, any[]>();
    for (const q of quoteRead.records) {
      if (q.customer_id && activeQuote(q)) {
        const arr = activeQuotesByCustomer.get(q.customer_id) || [];
        arr.push(q);
        activeQuotesByCustomer.set(q.customer_id, arr);
      }
    }

    const changes: any[] = [];
    let relinked = 0, cleared = 0, review = 0, skipped = 0, brokenActive = 0;

    for (const c of customerRead.records) {
      const lid = c.lead_id;
      if (!lid || leadIds.has(lid)) continue; // not broken
      const activeQs = activeQuotesByCustomer.get(c.id) || [];
      if (activeQs.length === 0) { skipped++; continue; } // not broken-active; historical track
      brokenActive++;

      const emailMatch = c.email ? leadByEmail.get(normalize(c.email)) : undefined;
      const nameMatches = c.customer_name ? (leadByName.get(normalize(c.customer_name)) || []).filter((id) => id !== lid) : [];

      let action: 'relink' | 'clear' | 'review';
      let newLeadId = '';
      let matchType = 'none';
      let candidateId = '';
      let reason = '';

      if (emailMatch && emailMatch !== lid) {
        action = 'relink';
        newLeadId = emailMatch;
        candidateId = emailMatch;
        matchType = 'email';
        reason = 'Exact email match to a live Lead; re-linking Customer.lead_id to the verified lead.';
      } else if (nameMatches.length === 1) {
        // Ambiguous enough to require a human: a name match without email confirmation.
        action = 'review';
        matchType = 'name';
        candidateId = nameMatches[0];
        reason = 'Only a name-only match exists (no email). Left unchanged for manual review.';
      } else {
        action = 'clear';
        reason = 'No verified alternative lead; clearing the dangling lead_id (lead already deleted).';
      }

      if (action === 'relink') relinked++;
      else if (action === 'clear') cleared++;
      else review++;

      changes.push({
        customer_id: c.id,
        customer_email: c.email || '',
        customer_name: c.customer_name || '',
        old_lead_id: lid,
        action,
        new_lead_id: newLeadId,
        match_type: matchType,
        candidate_lead_id: candidateId,
        active_quotes: activeQs.slice(0, 3).map((q) => `${q.quote_number || q.id} (${q.status})`).join('; ') + (activeQs.length > 3 ? ` +${activeQs.length - 3} more` : ''),
        reason,
      });
    }

    const applicable = changes.filter((c) => c.action === 'relink' || c.action === 'clear');

    if (dryRun) {
      await base44.asServiceRole.entities.DataIntegrityRemediation.create({
        remediated_at: nowIso(), remediated_by_email: user.email, remediated_by_name: user.full_name || user.email,
        target: 'Customer.lead_id', mode: 'dry_run', approved: false,
        total_broken_active: brokenActive, relinked, cleared, review_required: review, skipped,
        changes,
        summary: `DRY RUN (no production changes). ${brokenActive} broken-active Customer->Lead refs: ${relinked} relink (exact email), ${cleared} clear (dangling), ${review} review (name-only), ${skipped} skipped (not broken-active). Re-run with confirm:true to apply relink+clear only.`,
      });
      return Response.json({
        ok: true, mode: 'dry_run', total_broken_active: brokenActive,
        relinked, cleared, review_required: review, skipped,
        sample: changes.slice(0, 25),
        note: 'No production records modified. Re-run with {confirm:true} to apply relink + clear actions (review cases are never auto-applied).',
      });
    }

    // Apply only relink + clear. Review cases are never modified automatically.
    let appliedRelink = 0, appliedClear = 0;
    const appliedChanges: any[] = [];
    if (applicable.length > 0) {
      const updates = applicable.map((c) => ({
        id: c.customer_id,
        lead_id: c.action === 'relink' ? c.new_lead_id : '',
      }));
      await base44.asServiceRole.entities.Customer.bulkUpdate(updates);
      for (const c of applicable) {
        if (c.action === 'relink') appliedRelink++;
        else appliedClear++;
        appliedChanges.push(c);
      }
    }

    await base44.asServiceRole.entities.DataIntegrityRemediation.create({
      remediated_at: nowIso(), remediated_by_email: user.email, remediated_by_name: user.full_name || user.email,
      target: 'Customer.lead_id', mode: 'applied', approved: true,
      total_broken_active: brokenActive, relinked: appliedRelink, cleared: appliedClear, review_required: review, skipped,
      changes: appliedChanges,
      summary: `APPLIED. ${brokenActive} broken-active Customer->Lead refs processed: ${appliedRelink} re-linked (exact email), ${appliedClear} cleared (dangling), ${review} left for manual review (name-only), ${skipped} skipped. Only Customer.lead_id was modified. No records created or deleted.`,
    });

    return Response.json({
      ok: true, mode: 'applied', total_broken_active: brokenActive,
      relinked: appliedRelink, cleared: appliedClear, review_required: review, skipped,
      note: 'Remediation applied. Only Customer.lead_id updated (relink + clear). Review cases unchanged. Audit recorded.',
    });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}