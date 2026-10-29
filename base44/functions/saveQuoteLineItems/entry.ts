import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import { pricedScopeChanged } from '../../shared/contractLock.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await retryWithBackoff(() => base44.auth.me());
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { quoteId, services: rawServices, materials: rawMaterials, manageLineIds } = body || {};
    if (!quoteId || quoteId === 'new') return Response.json({ error: 'quoteId required' }, { status: 400 });

    // ── De-duplicate incoming line items ─────────────────────────────────────────
    // The Quote Builder's frontend state can hold the same line twice (double "Add"
    // click, a template that overlaps existing lines, or a realtime-sync echo
    // re-inserting a row). Because saveQuoteLineItems wipes & recreates from this
    // array, any duplicate here is persisted to the database. Collapse rows that are
    // identical across all meaningful fields into a single row (keeping the first),
    // so a quote never stores two copies of the same line. Rows that differ in price,
    // quantity, type, or optionality are intentionally kept apart.
    const svcKey = (s) =>
      [s.line_item_name || s.service || '', s.service_type || s.category || '',
       s.unit_price ?? 0, s.quantity ?? 0, s.is_optional ? 'opt' : 'req'].join('|');
    const matKey = (m) =>
      [m.material || m.name || '', m.sku || '', m.unit_price ?? 0,
       m.quantity ?? 0, m.source || ''].join('|');
    const dedupe = (rows, keyFn) => {
      const seen = new Set();
      const out = [];
      for (const r of (Array.isArray(rows) ? rows : [])) {
        const k = keyFn(r);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(r);
      }
      return out;
    };
    const services = dedupe(rawServices, svcKey);
    const materials = dedupe(rawMaterials, matKey);

    // Authorize against the parent quote
    const parents = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ id: quoteId }));
    const parent = parents && parents[0];
    if (!parent) return Response.json({ error: 'Quote not found' }, { status: 404 });
    const authorized = user.email === parent.sales_rep_email
      || ['admin', 'sales_manager', 'data_admin', 'finance', 'scheduling', 'project_manager', 'po_orderer'].includes(user.role);
    if (!authorized) return Response.json({ error: 'Not authorized for this quote' }, { status: 403 });

    // ── Sold-quote guard ─────────────────────────────────────────────────────────
    // Once a quote is Sold, editing scope shifts the financials away from the signed
    // contract. Block everyone except admin/finance (override). The override is always
    // logged with the real caller so unattributed post-sold drift can't recur.
    const soldStatuses = ['Sold', 'Sold Paid in Full'];
    const isSold = soldStatuses.includes(parent.status);
    const soldOverride = ['admin', 'finance'].includes(user.role);
    if (isSold && !soldOverride) {
      return Response.json({
        error: `This quote is marked ${parent.status} and can no longer be edited. Ask Finance or an Admin to make any scope changes.`,
        sold: true,
      }, { status: 403 });
    }

    // Capture existing lines once — reused for the diff and the wipe.
    const oldServices = await retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }));
    const oldMaterials = await retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }));
    const oldSvcNames = oldServices.map((s) => s.line_item_name || s.service || '').filter(Boolean);
    const oldMatNames = oldMaterials.filter((m) => m.source !== 'AFS Archive').map((m) => m.material || m.name || '').filter(Boolean);

    // ── Contract value lock ──────────────────────────────────────────────────────
    // Once the agreed value is frozen (Sold/signed), priced line items may only
    // change through an approved change order / add-on (a separate child quote)
    // or an authorized correction (correctContractValue). Wording, notes and
    // other non-priced edits still save normally.
    if (parent.contract_value_locked) {
      const lockRows = await retryWithBackoff(() => base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: quoteId }));
      const lock = (lockRows && lockRows[0]) || null;
      const hasSnapshot = !!lock && ((lock.scope?.service_lines?.length || 0) > 0 || (lock.scope?.material_lines?.length || 0) > 0);
      const baseline = hasSnapshot ? lock.scope : { service_lines: oldServices, material_lines: oldMaterials };
      if (pricedScopeChanged(baseline, services, materials)) {
        try {
          await retryWithBackoff(() => base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id: quoteId,
            quote_number: parent.quote_number || '',
            actor_email: user.email,
            actor_name: user.full_name || user.email,
            action: 'contract_value_lock_blocked',
            description: `Blocked a value-changing line-item save on a locked contract (locked total $${lock?.original?.total ?? parent.total ?? 0}). Approved change orders/add-ons or an authorized correction are required.`,
          }));
        } catch (_) {}
        return Response.json({
          error: 'This contract value is locked (Sold/signed). Priced line items can only change through an approved change order, an add-on or an authorized correction — wording and other non-priced edits save normally.',
          contract_locked: true,
        }, { status: 403 });
      }
    }

    // ── Delete only the rows this editor actually loaded ─────────────────────────
    // Wipe-and-recreate is only safe for rows the caller knew about. Rows written
    // after the editor opened — the merge pipeline still copying line items onto a
    // freshly merged quote, the rough-materials advisor, another session — are not
    // in the payload because they were never on screen, so deleting them destroyed
    // work silently (a merged quote lost 10 of its materials that way). Those rows
    // are kept untouched; the editor's next load shows them.
    const managedSvcIds = Array.isArray(manageLineIds?.services) ? new Set(manageLineIds.services) : null;
    const managedMatIds = Array.isArray(manageLineIds?.materials) ? new Set(manageLineIds.materials) : null;
    const svcToDelete = managedSvcIds ? oldServices.filter((s) => managedSvcIds.has(s.id)) : oldServices;
    const matManaged = oldMaterials.filter((m) => m.source !== 'AFS Archive');
    const matToDelete = managedMatIds ? matManaged.filter((m) => managedMatIds.has(m.id)) : matManaged;
    const keptServices = oldServices.filter((s) => !svcToDelete.includes(s));
    const keptMaterials = matManaged.filter((m) => !matToDelete.includes(m));

    // Services: wipe the caller's old lines, then recreate (service role bypasses RLS
    // so lines created by another user/admin actually get deleted — no accumulation).
    // Each delete/create is wrapped with retry so a transient rate-limit doesn't
    // fail the whole save — the user's edit is too important to drop on a 429.
    await Promise.all(svcToDelete.map((s) => retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.delete(s.id)).catch(() => {})));
    const createdServices = await Promise.all((Array.isArray(services) ? services : []).map((s) => {
      const { _key, id, created_date, updated_date, created_by, ...sData } = s;
      return retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.create({
        ...sData, quote_id: quoteId, is_optional: s.is_optional ?? false,
      }));
    }));

    const savedServices = [...createdServices, ...keptServices];

    // Materials: wipe + recreate — but preserve AFS Archive snapshots (they are
    // read-only record-keeping owned by the AFS configurator, not editable
    // material lines for this quote) and any row this save does not manage.
    await Promise.all(matToDelete.map((m) => retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.delete(m.id)).catch(() => {})));
    const createdMaterials = await Promise.all((Array.isArray(materials) ? materials : []).map((m) => {
      const { _key, id, created_date, updated_date, created_by, ...mData } = m;
      return retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.create({ ...mData, quote_id: quoteId }));
    }));
    const savedMaterials = [...createdMaterials, ...keptMaterials];

    // ── Explicit audit log with the REAL caller ─────────────────────────────────
    // The entity-event webhook (logQuoteActivity) logs under the service role because
    // we write via asServiceRole, so this is the only record of who actually edited.
    // Kept (unmanaged) rows still exist after the save, so they count as present —
    // otherwise the log would report them as removed.
    const newSvcNames = [
      ...(Array.isArray(services) ? services : []).map((s) => s.line_item_name || s.service || ''),
      ...keptServices.map((s) => s.line_item_name || s.service || ''),
    ].filter(Boolean);
    const newMatNames = [
      ...(Array.isArray(materials) ? materials : []).map((m) => m.material || m.name || ''),
      ...keptMaterials.map((m) => m.material || m.name || ''),
    ].filter(Boolean);
    const removedSvc = oldSvcNames.filter((n) => !newSvcNames.includes(n));
    const addedSvc = newSvcNames.filter((n) => !oldSvcNames.includes(n));
    const removedMat = oldMatNames.filter((n) => !newMatNames.includes(n));
    const addedMat = newMatNames.filter((n) => !oldMatNames.includes(n));
    const parts = [];
    if (addedSvc.length) parts.push(`+${addedSvc.length} service line${addedSvc.length > 1 ? 's' : ''}`);
    if (removedSvc.length) parts.push(`-${removedSvc.length} service line${removedSvc.length > 1 ? 's' : ''}`);
    if (addedMat.length) parts.push(`+${addedMat.length} material${addedMat.length > 1 ? 's' : ''}`);
    if (removedMat.length) parts.push(`-${removedMat.length} material${removedMat.length > 1 ? 's' : ''}`);
    const summary = parts.length ? parts.join(', ') : 'no net line changes';
    try {
      await retryWithBackoff(() => base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId,
        quote_number: parent.quote_number || '',
        actor_email: user.email,
        actor_name: user.full_name || user.email,
        action: isSold ? 'sold_quote_edited' : 'line_items_saved',
        description: `${isSold ? 'Sold-quote override edit' : 'Line items saved'} by ${user.full_name || user.email} — ${summary}.`,
      }));
    } catch (_) {}

    return Response.json({ success: true, savedServices, savedMaterials });
  } catch (error) {
    // Distinguish a rate-limit from a real server error so the frontend can
    // show a useful message and retry instead of a generic "Save failed".
    const msg = (error?.message || String(error || '')).toLowerCase();
    const isRateLimit =
      msg.includes('rate limit') ||
      msg.includes('limit exceeded') ||
      msg.includes('traffic volume') ||
      msg.includes('too many requests') ||
      msg.includes('429');
    const status = isRateLimit ? 429 : 500;
    return Response.json({ error: error.message, rate_limited: isRateLimit }, { status });
  }
}