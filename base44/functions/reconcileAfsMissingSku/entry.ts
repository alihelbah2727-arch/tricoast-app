import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { isMissingSku, planSkuReconciliation, stripSkuReason } from '../../shared/afsMissingSkuReconcile.ts';

// Manual / backfill entry point for AFS missing-SKU reconciliation.
//
// The automatic path runs inside createAfsAddon (every AFS save). This function
// exists for the jobs that were corrected BEFORE that path existed, and for a
// safe dry run: it walks the AFS add-ons on a job (or across all jobs) and
// applies the same matching rules.
//
//   { quote_id: '<parent quote id>' }   one job
//   { all: true }                        every job that has an AFS add-on
//   { dry_run: true }                    report what would change, write nothing
//
// Reads are batched with $in so a whole-workspace run stays inside the app's
// per-minute entity read budget instead of issuing one read per job.
const ALLOWED_ROLES = ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin'];
const MAX_PARENTS = 500;
const READ_CHUNK = 25;

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ALLOWED_ROLES.includes(user.role)) {
      return Response.json({ error: 'Not authorized' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const dryRun = body?.dry_run === true;

    // ---- 1. The AFS add-ons to reconcile against ----
    const addonQuery = body?.quote_id
      ? { parent_quote_id: String(body.quote_id), renovation_type: 'AFS Add-on' }
      : body?.all === true
        ? { renovation_type: 'AFS Add-on' }
        : null;
    if (!addonQuery) return Response.json({ error: 'Pass quote_id or all: true' }, { status: 400 });

    const addons = await base44.asServiceRole.entities.Quote.filter(addonQuery);
    const allParentIds = [...new Set((addons || []).map((a) => a.parent_quote_id).filter(Boolean))];
    const truncated = allParentIds.length > MAX_PARENTS;
    const parentIds = allParentIds.slice(0, MAX_PARENTS);
    if (parentIds.length === 0) {
      return Response.json({ dry_run: dryRun, parents_scanned: 0, resolved_count: 0, resolved: [], ambiguous: [] });
    }
    const addonsByParent = new Map();
    for (const a of addons || []) {
      if (!parentIds.includes(a.parent_quote_id)) continue;
      if (!addonsByParent.has(a.parent_quote_id)) addonsByParent.set(a.parent_quote_id, []);
      addonsByParent.get(a.parent_quote_id).push(a);
    }

    // ---- 2. Parent quotes, their missing-SKU lines, and the AFS archive lines ----
    const parents = [];
    for (const part of chunk(parentIds, READ_CHUNK)) {
      parents.push(...((await base44.asServiceRole.entities.Quote.filter({ id: { $in: part } })) || []));
    }

    // Every parent material line is read (not just the blank-SKU ones): a row can
    // carry no sku field at all, which a `sku: ''` filter silently misses and
    // which would otherwise look like a fully SKU-complete job.
    const missingRows = [];
    for (const part of chunk(parentIds, 10)) {
      const rows = (await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: { $in: part } })) || [];
      missingRows.push(...rows.filter((r) => r.source !== 'AFS Archive' && isMissingSku(r)));
    }

    const archiveRows = [];
    const addonIds = [...addonsByParent.values()].flat().map((a) => a.id);
    for (const part of chunk(addonIds, READ_CHUNK)) {
      const rows = (await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: { $in: part } })) || [];
      archiveRows.push(...rows.filter((r) => r.source === 'AFS Archive'));
    }

    const missingByParent = new Map();
    for (const r of missingRows) {
      if (!String(r?.material || '').trim()) continue;
      if (!missingByParent.has(r.quote_id)) missingByParent.set(r.quote_id, []);
      missingByParent.get(r.quote_id).push(r);
    }
    const archiveByAddon = new Map();
    for (const r of archiveRows) {
      if (!archiveByAddon.has(r.quote_id)) archiveByAddon.set(r.quote_id, []);
      archiveByAddon.get(r.quote_id).push(r);
    }

    // ---- 3. Plan each job (pure, no writes) ----
    const resolved = [];
    const ambiguous = [];
    const parentsCleared = [];

    for (const parent of parents) {
      const rows = missingByParent.get(parent.id) || [];
      if (rows.length === 0) continue;

      const candidates = (addonsByParent.get(parent.id) || []).flatMap((a) =>
        (archiveByAddon.get(a.id) || []).map((r) => ({ ...r, _addonNumber: a.quote_number || '' })),
      );
      const plan = planSkuReconciliation(rows, candidates);
      for (const a of plan.ambiguous) {
        ambiguous.push({ ...a, quote_number: parent.quote_number, customer: parent.customer_name });
      }
      if (plan.resolutions.length === 0) continue;

      const addonNumbers = [...new Set(candidates.map((c) => c._addonNumber).filter(Boolean))];
      const afsLabel = addonNumbers.length ? `AFS ${addonNumbers.join(', ')}` : 'AFS add-on';
      const stillMissing = rows.filter((r) => !plan.resolutions.some((p) => p.id === String(r.id)));
      const docChange = stillMissing.length === 0
        ? stripSkuReason(parent.documentation_status, parent.documentation_notes)
        : null;

      for (const r of plan.resolutions) {
        resolved.push({
          id: r.id,
          material: r.material,
          sku: r.sku,
          via: r.via,
          reason:
            r.via === 'replacement'
              ? `SKU ${r.sku} applied from ${afsLabel} (replacement for this material).`
              : `SKU ${r.sku} applied from ${afsLabel}.`,
          quote_id: parent.id,
          quote_number: parent.quote_number,
          customer: parent.customer_name,
        });
      }
      if (docChange) parentsCleared.push({ quote_id: parent.id, quote_number: parent.quote_number, ...docChange });
    }

    // ---- 4. Apply (batched) ----
    // A job whose documentation flag was already cleared by an earlier run is
    // re-checked against the full row set: if it still carries a material with
    // no SKU, the flag goes back on rather than staying wrongly resolved.
    const reflagged = [];
    if (!dryRun) {
      const touchedLogs = [];
      for (const part of chunk(parentIds, READ_CHUNK)) {
        touchedLogs.push(
          ...((await base44.asServiceRole.entities.MaterialLineItemLog.filter({ quote_id: { $in: part } })) || []),
        );
      }
      const reconciledParents = new Set(
        touchedLogs
          .filter((l) => String(l?.description || '').includes('SKU reconciled from'))
          .map((l) => l.quote_id),
      );
      for (const parent of parents) {
        if (parent.documentation_status !== 'complete' || !reconciledParents.has(parent.id)) continue;
        const stillMissing = (missingByParent.get(parent.id) || []).filter(
          (r) => !resolved.some((x) => x.id === String(r.id)),
        );
        if (stillMissing.length === 0) continue;
        await base44.asServiceRole.entities.Quote.update(parent.id, {
          documentation_status: 'flagged',
          documentation_notes: 'Documentation incomplete: material line item missing SKU.',
        });
        reflagged.push(parent.quote_number);
      }
    }

    if (!dryRun && resolved.length > 0) {
      for (const part of chunk(resolved, 400)) {
        await base44.asServiceRole.entities.MaterialLineItem.bulkUpdate(
          part.map((r) => ({ id: r.id, sku: r.sku, reason: r.reason })),
        );
      }
      for (const part of chunk(resolved, 400)) {
        await base44.asServiceRole.entities.MaterialLineItemLog.bulkCreate(
          part.map((r) => ({
            quote_id: r.quote_id,
            material_line_item_id: r.id,
            material_name: r.material,
            action: 'updated',
            description: `SKU reconciled from ${r.reason.replace(/^SKU .* applied from /, '').replace(/\.$/, '')}: ${r.material} → ${r.sku}. Missing-SKU warning cleared.`,
            email_pending: false,
            email_sent: false,
          })),
        );
      }
      for (const p of parentsCleared) {
        await base44.asServiceRole.entities.Quote.update(p.quote_id, {
          documentation_status: p.documentation_status,
          documentation_notes: p.documentation_notes,
        });
      }
    }

    return Response.json({
      dry_run: dryRun,
      parents_scanned: parents.length,
      truncated,
      resolved_count: resolved.length,
      resolved,
      ambiguous,
      documentation_cleared: parentsCleared.map((p) => p.quote_number),
      documentation_reflagged: reflagged,
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Reconciliation failed' }, { status: 500 });
  }
}