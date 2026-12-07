import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import { pricedScopeChanged } from '../../shared/contractLock.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    // A lapsed sign-in (a builder left open past the session, a tab signed out
    // elsewhere) makes this call fail outright. That is not a fault in the save,
    // so it is answered as an expired session the rep can act on, instead of
    // bubbling up as a 500 carrying the platform's internal "view users" message.
    const sessionExpired = {
      error: 'Your session has expired. Sign in again and your edits will save — nothing on this quote was changed.',
      session_expired: true,
    };
    let user = null;
    try {
      user = await retryWithBackoff(() => base44.auth.me());
    } catch (authErr) {
      const authMsg = (authErr?.message || String(authErr || '')).toLowerCase();
      const isAuthFailure =
        authMsg.includes('authentication required') ||
        authMsg.includes('unauthorized') ||
        authMsg.includes('not authenticated') ||
        authMsg.includes('invalid token') ||
        authMsg.includes('401');
      if (isAuthFailure) return Response.json(sessionExpired, { status: 401 });
      throw authErr;
    }
    if (!user) return Response.json(sessionExpired, { status: 401 });

    const body = await req.json();
    const { quoteId, services: rawServices, materials: rawMaterials, manageLineIds } = body || {};
    if (!quoteId || quoteId === 'new') return Response.json({ error: 'quoteId required' }, { status: 400 });

    // ── De-duplicate incoming line items by IDENTITY, not by content ─────────────
    // A row can be submitted twice by mistake (a double "Add" click, a template
    // overlapping an existing line). Only the SAME row is collapsed here — matched
    // by its record id, or by the editor's row key for a row not saved yet. Two
    // distinct rows that merely look alike (two identical vanity units, the same
    // fee charged twice on purpose) are real scope and must be kept: collapsing on
    // content silently deleted a legitimate line on every save.
    const rowIdentity = (r, i) => (r?.id ? `id:${r.id}` : r?.client_row_id ? `cid:${r.client_row_id}` : r?._key ? `key:${r._key}` : `idx:${i}`);
    const dedupe = (rows) => {
      const seen = new Set();
      const out = [];
      (Array.isArray(rows) ? rows : []).forEach((r, i) => {
        const k = rowIdentity(r, i);
        if (seen.has(k)) return;
        seen.add(k);
        out.push(r);
      });
      return out;
    };
    const services = dedupe(rawServices);
    const materials = dedupe(rawMaterials);

    // Authorize against the parent quote
    const parents = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ id: quoteId }));
    const parent = parents && parents[0];
    if (!parent) return Response.json({ error: 'Quote not found' }, { status: 404 });
    // The creator is as entitled as the assigned rep — mirrors the Quote read
    // rule (created_by_id OR sales_rep_email). Without this, a quote whose rep
    // email came from an out-of-date rep-directory entry rejected the very rep
    // who built it: the quote fields and attachments saved (separate writes)
    // while every line item was refused with a 403.
    const authorized = user.email === parent.sales_rep_email
      || user.id === parent.created_by_id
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
    const matManaged = oldMaterials.filter((m) => m.source !== 'AFS Archive');

    // Rows present in the payload keep their record id (they are UPDATED in place
    // below, never deleted and re-created); only a managed row the editor no longer
    // lists is removed.
    const oldSvcById = new Map(oldServices.map((s) => [s.id, s]));
    const oldMatById = new Map(oldMaterials.map((m) => [m.id, m]));
    const oldSvcByCid = new Map(oldServices.filter((s) => s.client_row_id).map((s) => [String(s.client_row_id), s]));
    const oldMatByCid = new Map(oldMaterials.filter((m) => m.client_row_id).map((m) => [String(m.client_row_id), m]));

    // A payload row claims the stored row it already is: by record id, or — when
    // its id is missing (a row added earlier in this editing session, a copied
    // row, a retried or overlapping save) — by the stable client_row_id it was
    // written with. Claiming by client_row_id is what stops a save from inserting
    // a second copy of a line it has already stored, which is how lines used to
    // double every time a quote was saved again or one row's service was changed.
    const claimRow = (row, byId, byCid) =>
      (row?.id && byId.get(row.id)) || (row?.client_row_id ? byCid.get(String(row.client_row_id)) : null) || null;
    const svcClaims = new Map();
    services.forEach((s) => svcClaims.set(rowIdentity(s), claimRow(s, oldSvcById, oldSvcByCid)));
    const matClaims = new Map();
    materials.forEach((m) => matClaims.set(rowIdentity(m), claimRow(m, oldMatById, oldMatByCid)));
    const claimedSvcIds = new Set([...svcClaims.values()].filter(Boolean).map((s) => s.id));
    const claimedMatIds = new Set([...matClaims.values()].filter(Boolean).map((m) => m.id));

    const svcToDelete = oldServices.filter((s) =>
      (managedSvcIds ? managedSvcIds.has(s.id) : true) && !claimedSvcIds.has(s.id));
    const matToDelete = matManaged.filter((m) =>
      (managedMatIds ? managedMatIds.has(m.id) : true) && !claimedMatIds.has(m.id));
    const keptServices = oldServices.filter((s) => !svcToDelete.includes(s));
    const keptMaterials = matManaged.filter((m) => !matToDelete.includes(m));

    // ── Multiplied-line guard ────────────────────────────────────────────────────
    // A row list that has multiplied in the browser — the same line repeated, every
    // copy carrying its own row key, so identity de-duplication above cannot see it —
    // used to be committed as N separate records: one save once turned 14 lines into
    // 81 copies of the same 14. Content is compared ONLY here, and only for rows this
    // save would CREATE: a stored line updated in place is never affected, and genuine
    // repeats the quote already holds keep all their records. A save that would
    // multiply is refused outright, so nothing is written and the editor keeps the
    // user's work on screen (the message tells them to use Quantity or reload).
    const serviceSignature = (s) => [
      String(s.line_item_name || s.service || '').trim().toLowerCase(),
      String(s.service_number || ''),
      Number(s.unit_price) || 0,
      Number(s.quantity) || 1,
      s.is_optional ? 'optional' : 'required',
      String(s.source_quote_id || ''),
      // Section identity: the same service legitimately appears once per
      // renovation section (a demo in the main bathroom AND in the ensuite), so a
      // line is only ever a copy of another line in ITS OWN section.
      String(s.section_id || ''),
    ].join('|');
    const materialSignature = (m) => [
      String(m.material || m.name || '').trim().toLowerCase(),
      String(m.sku || ''),
      Number(m.unit_price) || 0,
      Number(m.material_allowance) || 0,
      Number(m.quantity) || 1,
      m.is_optional ? 'optional' : 'required',
      String(m.source_quote_id || ''),
      // Section identity — see serviceSignature.
      String(m.section_id || ''),
    ].join('|');
    // Mirrors the claim made at write time, so the guard judges exactly the rows the
    // writes below will treat as existing.
    const svcMatch = (s) => svcClaims.get(rowIdentity(s))
      || claimRow({ client_row_id: s.client_row_id || (s._key != null ? String(s._key) : undefined) }, oldSvcById, oldSvcByCid);
    const matMatch = (m) => matClaims.get(rowIdentity(m))
      || claimRow({ client_row_id: m.client_row_id || (m._key != null ? String(m._key) : undefined) }, oldMatById, oldMatByCid);
    // Content that will be on the quote once this save is applied: the rows this
    // editor does not manage (untouched) plus the payload rows that claim a record.
    // A creation matching any of it is a copy of an existing line, never new scope.
    const contentCounts = (kept, rows, matches, sigOf) => {
      const counts = new Map();
      const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
      kept.forEach((r) => bump(sigOf(r)));
      rows.forEach((r) => { if (matches(r)) bump(sigOf(r)); });
      return counts;
    };
    const blockedCopies = (rows, matches, counts, sigOf, hasName) => {
      const copies = [];
      rows.forEach((r) => {
        if (!hasName(r) || matches(r)) return;
        const k = sigOf(r);
        if ((counts.get(k) || 0) > 0) { copies.push(r); return; }
        counts.set(k, 1); // the first genuinely new line of this content IS real scope
      });
      return copies;
    };
    const duplicatedServices = blockedCopies(
      services, svcMatch,
      contentCounts(keptServices, services, svcMatch, serviceSignature),
      serviceSignature, (s) => !!(s.line_item_name || s.service),
    );
    const duplicatedMaterials = blockedCopies(
      materials, matMatch,
      contentCounts(keptMaterials, materials, matMatch, materialSignature),
      materialSignature, (m) => !!(m.material || m.name),
    );
    if (duplicatedServices.length || duplicatedMaterials.length) {
      const names = [...new Set([
        ...duplicatedServices.map((s) => s.line_item_name || s.service),
        ...duplicatedMaterials.map((m) => m.material || m.name),
      ].map((n) => String(n || '').trim()).filter(Boolean))];
      const count = duplicatedServices.length + duplicatedMaterials.length;
      const label = names.slice(0, 3).join(', ') + (names.length > 3 ? ', …' : '');
      try {
        await retryWithBackoff(() => base44.asServiceRole.entities.QuoteActivityLog.create({
          quote_id: quoteId,
          quote_number: parent.quote_number || '',
          actor_email: user.email,
          actor_name: user.full_name || user.email,
          action: 'line_items_duplicate_blocked',
          description: `Blocked a save that would have added ${count} duplicate line${count === 1 ? '' : 's'} (${label}). Nothing was written.`,
        }));
      } catch (_) {}
      return Response.json({
        error: `This save would have added ${count} duplicate line${count === 1 ? '' : 's'} (${label}): the same line is already on this quote, so nothing was saved. Use the Quantity field to charge an item twice — or reload the quote if the editor is showing the same rows repeatedly.`,
        duplicated_lines: true,
      }, { status: 409 });
    }

    // Services: delete only the managed rows the editor dropped, UPDATE the ones it
    // still lists in place (ids reused), create only genuinely new rows. Service
    // role bypasses RLS so lines created by another user/admin are actually
    // removed. Updating in place — instead of wipe + recreate — is what makes a
    // save idempotent: an overlapping save can no longer insert a second copy of
    // every line ("duplicated services"), and no line vanishes from the quote for
    // the duration of the save ("items missing"). Retry wraps every write so a
    // transient 429 doesn't drop the user's edit.
    // A service row can be mid-edit when a save runs: a quantity being retyped
    // arrives as '' (or as text, straight from the AFS add-on rows), an amount as
    // a formatted string. ServiceLineItem stores real numbers and rejects the
    // whole write on a string value, which failed every service line in the save.
    // Coerce the numeric fields here so a half-typed field can never block a save;
    // a blank quantity is 1, blank amounts are 0.
    const svcNumber = (v, fallback) => {
      if (v === '' || v === null || v === undefined) return fallback;
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };
    const coerceServiceNumbers = (s) => {
      const out = { ...s };
      ['quantity', 'unit_price', 'total_price', 'approved_unit_price', 'sort_order']
        .forEach((f) => {
          if (out[f] === undefined) return;
          out[f] = svcNumber(out[f], f === 'quantity' ? 1 : 0);
        });
      return out;
    };

    // ── A stale editor copy can never undo an approval decision ─────────────────
    // The Quote Builder holds its rows in memory. An approval or rejection made
    // while that editor is open (in Approvals, or by an admin in the builder) is
    // stored on the record, but the editor's copy still says "Pending" — and this
    // save used to write that stale copy straight back over the decision, so an
    // approved custom item silently returned to the approval queue on the next
    // save, and again on every save after it. A stored decision is now only ever
    // replaced by a deliberate change:
    //   • the payload carries its own decision (Approved/Rejected, or N/A once the
    //     line is no longer a custom item), or
    //   • the row was sent back for approval AFTER the decision — a price change
    //     on an approved item, or an explicit resubmission (approval_reset_at).
    // Anything else keeps the decision, its approver, its timestamp and the
    // approved price, so the quote can't drift away from what was approved.
    const reconcileApprovalDecision = (stored: any, incoming: any) => {
      if (!stored || !incoming) return incoming;
      if (!['Approved', 'Rejected'].includes(stored.approval_status)) return incoming;
      const incomingStatus = incoming.approval_status;
      // The line stopped being a custom item — a deliberate change of kind.
      if (incomingStatus === 'N/A') return incoming;
      const decidedAt = stored.approved_at ? Date.parse(stored.approved_at) : 0;
      const incomingDecidedAt = incoming.approved_at ? Date.parse(incoming.approved_at) : 0;
      const resetAt = incoming.approval_reset_at ? Date.parse(incoming.approval_reset_at) : 0;
      if (resetAt && resetAt >= decidedAt) return incoming;
      // A decision stored without a timestamp (approved straight from the Quote
      // Builder, which recorded the status alone) can't be told apart from a
      // stale copy — and treating the editor's row as stale silently reverted the
      // approver's own scope pricing and wording on the next save. With no
      // decision time to compare against, the payload the approver just saved wins.
      if (!decidedAt) return incoming;
      // A copy carrying the stored decision's own timestamp was loaded AFTER that
      // decision, so its edits (a re-price, a rewording) are deliberate.
      if (incomingStatus && incomingStatus !== 'Pending' && incomingDecidedAt && incomingDecidedAt >= decidedAt) {
        // A re-price always moves the line price and the approved price together.
        // When only the line price moved, the row is a stale copy of the same
        // decision — that is how an approved $750 line dropped back to $550.
        const sameApproval = svcNumber(incoming.approved_unit_price, 0) === svcNumber(stored.approved_unit_price, 0);
        const priceMoved = svcNumber(incoming.unit_price, 0) !== svcNumber(stored.unit_price, 0);
        if (!sameApproval || !priceMoved) return incoming;
      }
      // Anything else is an editor copy that never saw the decision. It keeps the
      // decision AND the price and wording the approver set — the same fields the
      // Approvals page writes — so a 5-second autosave can't undo an approval.
      const unitPrice = svcNumber(stored.unit_price, 0);
      const kept: any = {
        ...incoming,
        approval_status: stored.approval_status,
        approved_unit_price: stored.approved_unit_price ?? incoming.approved_unit_price,
        approved_by: stored.approved_by ?? incoming.approved_by,
        approved_at: stored.approved_at ?? incoming.approved_at,
        unit_price: unitPrice,
        total_price: unitPrice * svcNumber(incoming.quantity, 1),
      };
      ['line_item_name', 'description', 'assigned_scopes', 'scope_labour_prices', 'scope_description'].forEach((f) => {
        if (stored[f] !== undefined) kept[f] = stored[f];
      });
      return kept;
    };

    await Promise.all(svcToDelete.map((s) => retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.delete(s.id)).catch(() => {})));
    const savedServices = await Promise.all((Array.isArray(services) ? services : []).map((s) => {
      const { _key, id, created_date, updated_date, created_by, ...sData } = s;
      const payload = { ...coerceServiceNumbers(sData), quote_id: quoteId, is_optional: s.is_optional ?? false };
      if (!payload.client_row_id && s?._key != null) payload.client_row_id = String(s._key);
      const match = svcClaims.get(rowIdentity(s)) || claimRow(payload, oldSvcById, oldSvcByCid);
      if (match) {
        // When the stored approval decision wins, the editor is told so it can put
        // the approved price and wording back on screen instead of keeping its
        // stale copy (see applySavedLineIds).
        const finalPayload = reconcileApprovalDecision(match, payload);
        const reconciled = finalPayload !== payload;
        return retryWithBackoff(async () => {
          const saved = await base44.asServiceRole.entities.ServiceLineItem.update(match.id, finalPayload);
          return reconciled ? { ...saved, _approval_reconciled: true } : saved;
        });
      }
      return retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.create(payload));
    }));
    savedServices.push(...keptServices);

    // Materials: same rule — delete only managed rows the editor dropped, update the
    // rest in place, create new ones. AFS Archive snapshots are read-only
    // record-keeping owned by the AFS configurator, so they are never touched.
    //
    // A material row can be mid-edit when a save runs: a quantity being retyped
    // arrives as '' (or text), an amount as a formatted string. MaterialLineItem
    // stores real numbers and rejects the whole write on a string value, which
    // failed every material line in the save. Coerce the numeric fields here so a
    // half-typed field can never block a save; a blank quantity is 1, blank
    // amounts are 0.
    const toNumber = (v, fallback) => {
      if (v === '' || v === null || v === undefined) return fallback;
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };
    const coerceMaterialNumbers = (m) => {
      const out = { ...m };
      ['quantity', 'unit_price', 'material_allowance', 'retail', 'price_per_unit_sold', 'total_allowance', 'orig_quantity']
        .forEach((f) => {
          if (out[f] === undefined) return;
          out[f] = toNumber(out[f], f === 'quantity' ? 1 : 0);
        });
      return out;
    };
    await Promise.all(matToDelete.map((m) => retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.delete(m.id)).catch(() => {})));
    const savedMaterials = await Promise.all((Array.isArray(materials) ? materials : []).map((m) => {
      const { _key, id, created_date, updated_date, created_by, ...mData } = m;
      const payload = { ...coerceMaterialNumbers(mData), quote_id: quoteId };
      if (!payload.client_row_id && m?._key != null) payload.client_row_id = String(m._key);
      const match = matClaims.get(rowIdentity(m)) || claimRow(payload, oldMatById, oldMatByCid);
      if (match) {
        return retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.update(match.id, payload));
      }
      return retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.create(payload));
    }));
    savedMaterials.push(...keptMaterials);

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
    // Counted by OCCURRENCE, not by distinct name: comparing names alone reported a
    // save that turned 14 lines into 81 copies of the same 14 as "no net line
    // changes", which is how a multiplied row list got committed without anyone
    // noticing. A save that writes the same service more times than before now says so.
    const tally = (names) => names.reduce((m, n) => { m[n] = (m[n] || 0) + 1; return m; }, {} as Record<string, number>);
    const extraOccurrences = (before, after) => {
      const oldTally = tally(before);
      const newTally = tally(after);
      return Object.keys(newTally).reduce((n, name) => n + Math.max(0, newTally[name] - (oldTally[name] || 0)), 0);
    };
    const addedSvc = new Array(extraOccurrences(oldSvcNames, newSvcNames)).fill('');
    const removedSvc = new Array(extraOccurrences(newSvcNames, oldSvcNames)).fill('');
    const addedMat = new Array(extraOccurrences(oldMatNames, newMatNames)).fill('');
    const removedMat = new Array(extraOccurrences(newMatNames, oldMatNames)).fill('');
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

    // Rows the editor still lists come back once (updated in place) plus the rows
    // it no longer manages, which are unchanged. Dedupe by id so the caller gets
    // one entry per record when it maps ids back onto the on-screen rows.
    const dedupeSaved = (rows) => {
      const byId = new Map();
      rows.forEach((r) => { if (r && r.id) byId.set(r.id, r); });
      return [...byId.values()];
    };
    return Response.json({ success: true, savedServices: dedupeSaved(savedServices), savedMaterials: dedupeSaved(savedMaterials) });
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