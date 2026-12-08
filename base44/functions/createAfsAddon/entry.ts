import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendAddonPoAlert } from '../../shared/poOrdererAlert.ts';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import { notifyAfsChange } from '../../shared/afsAlerts.ts';
import { reconcileAfsMissingSku } from '../../shared/afsMissingSkuReconcile.ts';
import { canBypassCustomApproval } from '../../shared/customLineItemApproval.ts';

// Roles that may create/update an AFS add-on. Mirrors the Quote entity's
// update RLS for the sales/finance/contract-management roles that genuinely
// edit quotes — keeps the backend authorization consistent with who the app
// already permits to edit the parent quote, while operational roles
// (scheduling, po_orderer, subcontractor) remain blocked from price changes.
const AFS_AUTH_ROLES = ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin'];

// Reads get more patience than the default backoff: the budget they trip is an
// app-wide per-minute window, so a short wait often is not enough for it to clear.
const readWithRetry = (fn) => retryWithBackoff(fn, { maxRetries: 5, baseDelayMs: 3000 });

// Identity of a custom line for approval carry-forward: its wording and its
// agreed amount. Changing either is a new agreement, so it needs approval again.
const approvalKey = (name, description, total) =>
  `${String(name || '').trim()}|${String(description || '').trim()}|${(Number(total) || 0).toFixed(2)}`;

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { quoteId, taxRate, afsItems, parentQuote, mode, addonId: targetAddonId, materialLines, removedItems, serviceAfsItems, removedServiceItems, pricingVisible, contingencyEnabled, contingencyAmount } = body || {};
    if (!quoteId || quoteId === 'new') return Response.json({ error: 'quoteId required' }, { status: 400 });

    // Authorize: caller must be the parent quote's sales rep or an authorized role.
    // Reads are wrapped in the backoff helper too: the platform enforces a
    // per-minute entity read budget across the whole app, and a read that lands
    // in an exhausted window rejects with a 429 ("... traffic volume limit
    // exceeded") that would otherwise bubble up as a bare "status code 500" and
    // fail the save for a rep who did nothing wrong.
    const parents = await readWithRetry(() => base44.asServiceRole.entities.Quote.filter({ id: quoteId }));
    const parent = parents && parents[0];
    if (!parent) return Response.json({ error: 'Parent quote not found' }, { status: 404 });
    const authorized = user.email === parent.sales_rep_email || AFS_AUTH_ROLES.includes(user.role);
    if (!authorized) return Response.json({ error: 'Not authorized for this quote' }, { status: 403 });

    // Whether the acting user may bypass custom-line-item approval. Mirrors the
    // Quote Builder rule exactly: admins, or a user whose profile carries
    // can_bypass_custom_approval. The AFS edit roles must NOT bypass: AFS change
    // orders are edited mostly by sales managers, finance and contract admins, so
    // treating those roles as bypassers auto-approved every custom item placed on
    // an AFS record and none of them ever reached the Approvals queue. Custom AFS
    // service items from anyone else are saved as 'Pending' so they show up in
    // Approvals (and block sending the AFS contract until decided).
    let canBypassApproval = canBypassCustomApproval({ role: user.role });
    if (!canBypassApproval) {
      try {
        const actorUsers = await readWithRetry(() => base44.asServiceRole.entities.User.filter({ email: user.email }));
        const actorUser = actorUsers && actorUsers[0];
        canBypassApproval = canBypassCustomApproval({
          role: user.role,
          canBypassFlag: actorUser?.can_bypass_custom_approval,
        });
      } catch (e) { /* default to requiring approval */ }
    }

    const items = Array.isArray(afsItems) ? afsItems : [];
    const removed = Array.isArray(removedItems) ? removedItems : [];
    const sItems = Array.isArray(serviceAfsItems) ? serviceAfsItems : [];
    const sRemoved = Array.isArray(removedServiceItems) ? removedServiceItems : [];
    const rate = parseFloat(taxRate) || parent.tax_rate || 13;
    const num = (v) => parseFloat(v) || 0;
    // Internal-only AFS contingency. Stored on its own fields and deliberately
    // kept out of totalDiff / tax / total, line items and contract notes so it
    // never appears on the AFS quote or contract.
    const afsContingencyEnabled = contingencyEnabled === true && num(contingencyAmount) > 0;
    const afsContingencyAmount = afsContingencyEnabled ? Math.round(num(contingencyAmount) * 100) / 100 : 0;
    const compute = (it) => {
      const qty = num(it.quantity) || 1;
      const originalVal = num(it.retail) > 0 ? num(it.retail) : num(it.total_allowance);
      const afsTotal = num(it.price_per_unit_sold) * qty;
      const isAdded = (it.origin || 'parent') === 'added';
      // A replacement (SKU or material-name change) records a full credit for
      // the original material and a $0 charge for the new SKU when no AFS price
      // is set, so the net adjustment is the negative original value. Other
      // parent rows with no AFS sold price carry no price adjustment — their
      // quantity/description changes are detail-only (captured in the contract
      // notes), so the diff is 0 to avoid inventing a price delta.
      const isRepl = isReplacement(it);
      const diff = (isAdded || num(it.price_per_unit_sold) > 0 || isRepl) ? (afsTotal - originalVal) : 0;
      return { qty, originalVal, afsTotal, diff };
    };
    const computeRemoved = (it) => {
      const originalVal = num(it.retail) > 0 ? num(it.retail) : num(it.total_allowance);
      return { originalVal, diff: -originalVal };
    };
    const computeService = (it) => {
      const qty = num(it.quantity) || 1;
      // Added services didn't exist on the original contract, so their full
      // catalog price is the adjustment (original = 0). Parent services are no
      // longer repriced via an AFS field — only removals reach here.
      const originalVal = (it.origin === 'added') ? 0 : (num(it.total_price) > 0 ? num(it.total_price) : num(it.unit_price) * qty);
      const afsTotal = num(it.price_per_unit_sold) * qty;
      const diff = afsTotal - originalVal;
      return { qty, originalVal, afsTotal, diff };
    };
    const computeServiceRemoved = (it) => {
      const originalVal = num(it.total_price) > 0 ? num(it.total_price) : num(it.unit_price) * (num(it.quantity) || 1);
      return { originalVal, diff: -originalVal };
    };

    // A parent row whose SKU or material name changed is a *replacement* — the
    // original material is credited back in full and the new SKU is charged in
    // full, even when the AFS sold price is unchanged (diff == 0). Without this,
    // a SKU-only change produces a detail-adjustment note and no priced lines,
    // so the contract hides the replacement instead of showing both items.
    const isReplacement = (it) => {
      if ((it.origin || 'parent') === 'added') return false;
      // Nothing recorded as the original means this row is a new item, not a
      // replacement. Writing the credit-back for it would credit the customer
      // for a material the sold job never carried (the phantom credits that
      // inflated an AFS contract on a re-save).
      if (!it.orig_material && !it.orig_sku) return false;
      return (String(it.orig_sku || '') !== String(it.sku || '')) ||
             !!(it.orig_material && it.orig_material !== (it.material || ''));
    };

    const itemsDiff = items.reduce((sum, it) => sum + compute(it).diff, 0);
    const removedDiffTotal = removed.reduce((sum, it) => sum + computeRemoved(it).diff, 0);
    const sItemsDiff = sItems.reduce((sum, it) => sum + computeService(it).diff, 0);
    const sRemovedDiffTotal = sRemoved.reduce((sum, it) => sum + computeServiceRemoved(it).diff, 0);
    // The AFS contingency fee contributes to the add-on's subtotal/tax/total
    // so the saved contract total reflects the configured amount.
    const totalDiff = itemsDiff + removedDiffTotal + sItemsDiff + sRemovedDiffTotal + afsContingencyAmount;
    const taxAmount = totalDiff * (rate / 100);
    const total = totalDiff + taxAmount;
    // Price change lines, each followed by any material-name / SKU /
    // description adjustment sub-lines (indented with ·) so the contract
    // notes show detail adjustments alongside the price adjustment. A parent
    // row with only a name/SKU/description edit (no price change) still
    // produces an "adjustment" header line with its sub-lines.
    const changeLines = items.filter((it) => (it.origin || 'parent') !== 'added').flatMap((it) => {
      const { originalVal, afsTotal, diff } = compute(it);
      const hasPriceChange = num(it.price_per_unit_sold) > 0 && Math.abs(diff) > 0;
      // A replacement (SKU or material-name change) produces a full credit for
      // the original and a full charge for the new SKU, even when the AFS price
      // is unchanged or blank (the charge is then $0).
      const isRepl = isReplacement(it);
      const fieldAdj = [];
      if (it.orig_material && it.orig_material !== (it.material || '')) fieldAdj.push(`Material name: "${it.orig_material}" → "${it.material || ''}"`);
      if (it.orig_sku && it.orig_sku !== (it.sku || '')) fieldAdj.push(`SKU: "${it.orig_sku}" → "${it.sku || ''}"`);
      if (it.orig_description && it.orig_description !== (it.description || '')) fieldAdj.push(`Description: "${it.orig_description}" → "${it.description || ''}"`);
      if (it.orig_quantity != null && Math.abs((num(it.orig_quantity) || 0) - (num(it.quantity) || 0)) > 0.0001) fieldAdj.push(`Quantity: ${num(it.orig_quantity) || 0} → ${num(it.quantity) || 0}`);
      const lines = [];
      if (hasPriceChange || isRepl) {
        // Represent a material change as a full credit for the old material
        // and a full charge for the replacement, so the contract notes show
        // both line items rather than a single net-difference line.
        lines.push(`REMOVED ${it.orig_material || it.material} (${it.orig_sku || ''}): Credit -$${originalVal.toFixed(2)}`);
        lines.push(`ADDED ${it.material} (${it.sku || ''}): Charge +$${afsTotal.toFixed(2)}`);
      } else if (fieldAdj.length) {
        lines.push(`${it.material} (${it.sku || ''}) — detail adjustment:`);
      }
      for (const a of fieldAdj) lines.push(`  · ${a}`);
      return lines;
    });
    const addedLines = items.filter((it) => it.origin === 'added').map((it) => {
      const { afsTotal } = compute(it);
      return `ADDED ${it.material} (${it.sku || ''}): $${afsTotal.toFixed(2)}`;
    });
    const removedLines = removed.map((it) => {
      const { originalVal } = computeRemoved(it);
      return `REMOVED ${it.material} (${it.sku || ''}): Credit -$${originalVal.toFixed(2)}`;
    });
    const svcChangeLines = sItems.filter((it) => (it.origin || 'parent') !== 'added').map((it) => {
      const { originalVal, afsTotal, diff } = computeService(it);
      const sign = diff >= 0 ? '+' : '-';
      return `${it.line_item_name}: Original $${originalVal.toFixed(2)}, AFS $${afsTotal.toFixed(2)}, Diff ${sign}$${Math.abs(diff).toFixed(2)}`;
    });
    const svcAddedLines = sItems.filter((it) => it.origin === 'added').map((it) => {
      const { afsTotal } = computeService(it);
      return `ADDED SERVICE ${it.line_item_name}: $${afsTotal.toFixed(2)}`;
    });
    const svcRemovedLines = sRemoved.map((it) => {
      const { originalVal } = computeServiceRemoved(it);
      return `REMOVED SERVICE ${it.line_item_name}: Credit -$${originalVal.toFixed(2)}`;
    });
    const notesLines = [...changeLines, ...addedLines, ...removedLines, ...svcChangeLines, ...svcAddedLines, ...svcRemovedLines];

    // Resolve the target add-on:
    //   mode === 'create'                 → always create a brand-new add-on (allows multiple)
    //   mode === 'update' + targetAddonId  → update the specified add-on in place
    //   mode === 'update' / default        → update the single existing add-on (legacy dedup)
    // Ask the server for the AFS add-ons only: reading every child quote of the
    // parent (material add-ons included) spends far more of the app's read
    // budget than this step needs.
    const addons = await readWithRetry(() => base44.asServiceRole.entities.Quote.filter({
      parent_quote_id: quoteId,
      renovation_type: 'AFS Add-on',
    }));
    const allAfsAddons = addons.filter((a) => a.renovation_type === 'AFS Add-on');
    let existing = null;
    if (mode !== 'create') {
      if (targetAddonId) {
        existing = allAfsAddons.find((a) => a.id === targetAddonId) || null;
        if (!existing) {
          // A direct ID lookup is only safe when the add-on actually belongs to
          // the requested parent quote. Without this check, a caller with read
          // access to their own quote could target and overwrite an AFS add-on
          // attached to someone else's quote. Treat a mismatch as not found so
          // no records are modified.
          const direct = await readWithRetry(() => base44.asServiceRole.entities.Quote.filter({ id: targetAddonId }));
          const directAddon = direct && direct[0];
          if (!directAddon || directAddon.renovation_type !== 'AFS Add-on' || directAddon.parent_quote_id !== quoteId) {
            return Response.json({ error: 'AFS add-on not found for this quote' }, { status: 404 });
          }
          existing = directAddon;
        }
      } else {
        existing = allAfsAddons[0] || null;
      }
    }

    // Sold-lock: once an AFS add-on contract is Sold or Sold Paid in Full it can
    // no longer be updated. Only admins may override the lock. Create mode is
    // never blocked here (a brand-new add-on has no prior sold state).
    if (existing && mode !== 'create') {
      const soldStatuses = ['Sold', 'Sold Paid in Full'];
      if (soldStatuses.includes(existing.status) && user.role !== 'admin') {
        return Response.json(
          { error: 'AFS contract is sold and locked' },
          { status: 423 }
        );
      }
    }

    const today = new Date().toISOString().split('T')[0];

    const isClearing = items.length === 0 && removed.length === 0 && sItems.length === 0 && sRemoved.length === 0
      && !(Array.isArray(materialLines) && materialLines.length > 0);

    // ---- Cleanup phase (existing only) ----
    // Wipe the add-on's previous ServiceLineItem adjustments AND MaterialLineItem
    // AFS Archive records together, up front, so the new set reflects the latest
    // AFS prices (adds, edits, and removals all converge to truth). Archives are
    // cleared even when the new save carries no materialLines (e.g. a clear, or a
    // service-only adjustment) so stale archived rows don't resurface on reopen.
    // Approvals already granted on this add-on's custom lines, keyed by line
    // identity. Read before the cleanup below deletes those lines.
    const priorApprovals = new Map();
    if (existing) {
      const priorLines = await readWithRetry(() => base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: existing.id }));
      for (const l of priorLines || []) {
        if (!l || !l.is_custom) continue;
        priorApprovals.set(approvalKey(l.line_item_name, l.description, l.total_price), l);
      }
      // One deleteMany per entity instead of a request per row: a large contract
      // can carry hundreds of adjustment/archive lines, and firing a call for each
      // one burns the platform's per-minute entity write budget — the 429 that
      // comes back surfaces to the browser as a bare "status code 500".
      await Promise.all([
        retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.deleteMany({ quote_id: existing.id })),
        retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.deleteMany({ quote_id: existing.id })),
      ]);
    }

    // ---- Resolve / create the add-on quote record ----
    let addonId;
    let action;
    let returnedTotal;
    let createdQuote = null;

    if (existing) {
      addonId = existing.id;
      if (isClearing) {
        // User cleared every AFS adjustment — reflect that on the existing add-on.
        await base44.asServiceRole.entities.Quote.update(existing.id, {
          tax_rate: rate,
          service_total: 0,
          material_total: 0,
          subtotal: 0,
          tax_amount: 0,
          total: 0,
          notes: 'AFS Add-on cleared — no adjustments remaining.',
          afs_contingency_enabled: afsContingencyEnabled,
          afs_contingency_amount: afsContingencyAmount,
          quote_date: today,
        });
        action = 'cleared';
        returnedTotal = 0;
        // The change order no longer exists — tell the field teams it was pulled.
        try {
          await notifyAfsChange(base44, {
            action: 'cancelled',
            addonQuote: existing,
            parentQuote: parent,
            actorEmail: user.email,
          });
        } catch (e) {
          console.error('notifyAfsChange (cancelled) failed:', e?.message || e);
        }
        return Response.json({ success: true, action, addonId, total: returnedTotal });
      }
      action = 'updated';
      returnedTotal = total;
    } else {
      // Creating for the first time requires at least something to record: a
      // priced adjustment, a removal, or archived line items to carry forward.
      // AFS unit prices may be left blank — the add-on still archives the
      // configured material/service lines with a $0 adjustment total.
      if (isClearing) {
        return Response.json({ error: 'No AFS items provided' }, { status: 400 });
      }
      const pq = parentQuote || {};
      const created = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.create({
        quote_number: `TC-${today.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`,
        parent_quote_id: quoteId,
        customer_id: pq.customer_id || parent.customer_id || '',
        customer_name: pq.customer_name || parent.customer_name || '',
        customer_email: pq.customer_email || parent.customer_email || '',
        customer_phone: pq.customer_phone || parent.customer_phone || '',
        customer_address: pq.customer_address || parent.customer_address || '',
        // Inherit the parent quote's lead so the AFS add-on reflects the same
        // Booking ID as the sold parent contract.
        lead_id: parent.lead_id || '',
        store_number: pq.store_number || parent.store_number || '',
        store_name: pq.store_name || parent.store_name || '',
        district: pq.district || parent.district || '',
        region: pq.region || parent.region || '',
        // Carry over condo access info + condo charge from the parent contract
        // so the AFS add-on reflects the same building. Contingency is
        // intentionally NOT inherited — an AFS add-on never carries the
        // original contract's contingency over.
        condo_charge_enabled: parent.condo_charge_enabled || false,
        condo_charge: parent.condo_charge || 0,
        buzz_code: parent.buzz_code || '',
        has_concierge: parent.has_concierge || false,
        concierge_info: parent.concierge_info || '',
        sales_rep_name: parent.sales_rep_name || '',
        sales_rep_email: parent.sales_rep_email || '',
        renovation_type: 'AFS Add-on',
        quote_date: today,
        status: 'Pending',
        tax_rate: rate,
        // Placeholder zeros — finalized in the shared totals phase after all
        // line items are written, mirroring the update path so a failed line
        // write never leaves the add-on with totals but missing lines.
        service_total: 0,
        material_total: 0,
        subtotal: 0,
        tax_amount: 0,
        total: 0,
        notes: '',
        afs_pricing_visible: pricingVisible !== false,
      }));
      addonId = created.id;
      action = 'created';
      returnedTotal = total;
      createdQuote = created;
    }

    // ---- Write phase: create all line items before persisting totals ----
    // Lines are written first (throwing on failure aborts before the quote
    // totals are touched), so a failed save never leaves the add-on with new
    // totals but missing adjustment/archive rows. For an update, the quote
    // totals are only updated after every line succeeds.

    // Only priced adjustments become ServiceLineItems — a name/SKU/description-
    // only change carries no price impact, so it lives in the contract notes
    // (see changeLines above) rather than as a $0 line item.
    // Include replacement rows (SKU/material-name change) even when the AFS
    // price is blank or the net diff is 0, so the credit + charge
    // ServiceLineItems are created and the replacement shows up as two entries
    // on the contract. With a blank AFS price the charge line is $0.
    // Every adjustment and archive line is collected here and written in batches
    // at the end of this phase. A big change order produces one record per
    // adjustment plus one per archived material line; writing them one request at
    // a time is what exhausts the platform's per-minute entity budget (429), which
    // reaches the browser as a bare "status code 500".
    const adjustmentLines = [];
    const customServiceLines = [];
    const archiveRecords = [];

    const pricedItems = items.filter((it) => Math.abs(compute(it).diff) > 0 || isReplacement(it));
    if (pricedItems.length > 0) {
      for (const it of pricedItems) {
        const { originalVal, afsTotal } = compute(it);
        const isAdded = it.origin === 'added';
        const basisLabel = Number(it.retail || 0) > 0 ? 'Unit Price' : 'Allowance';
        // Added materials have no old value to credit — a single full charge
        // line. A parent material that is repriced or replaced is recorded as
        // TWO lines: a full credit for the old material and a full charge for
        // the new one, so the contract shows both the credit-back and the new
        // charge separately. Net = afsTotal - originalVal (unchanged).
        if (isAdded) {
          adjustmentLines.push({
            quote_id: addonId,
            category: 'AFS Adjustment',
            service_type: 'AFS Adjustment',
            line_item_name: `Added after signing — ${it.material}`,
            description: `Added after signing — ${it.material} (SKU: ${it.sku || 'N/A'}) || ${it.description || ''}`,
            quantity: 1,
            unit_price: afsTotal,
            total_price: afsTotal,
            approved_unit_price: afsTotal,
            is_custom: false,
            is_optional: false,
            approval_status: 'N/A',
          });
          continue;
        }
        adjustmentLines.push({
          quote_id: addonId,
          category: 'AFS Adjustment',
          service_type: 'AFS Adjustment',
          line_item_name: `Removed after signing — ${it.orig_material || it.material}`,
          description: `Credit — ${it.orig_material || it.material} (SKU: ${it.orig_sku || 'N/A'}) · ${basisLabel} || ${it.orig_description || ''}`,
          quantity: 1,
          unit_price: -originalVal,
          total_price: -originalVal,
          approved_unit_price: 0,
          is_custom: false,
          is_optional: false,
          approval_status: 'N/A',
        });
        adjustmentLines.push({
          quote_id: addonId,
          category: 'AFS Adjustment',
          service_type: 'AFS Adjustment',
          line_item_name: `Added after signing — ${it.material}`,
          description: `Charge — ${it.material} (SKU: ${it.sku || 'N/A'}) · ${basisLabel} || ${it.description || ''}`,
          quantity: 1,
          unit_price: afsTotal,
          total_price: afsTotal,
          approved_unit_price: afsTotal,
          is_custom: false,
          is_optional: false,
          approval_status: 'N/A',
        });
      }
    }

    // Removed material lines → credited back to the customer as negative adjustments.
    if (removed.length > 0) {
      for (const it of removed) {
        const { diff } = computeRemoved(it);
        adjustmentLines.push({
          quote_id: addonId,
          category: 'AFS Adjustment',
          service_type: 'AFS Adjustment',
          line_item_name: `Removed after signing — ${it.material}`,
          description: `Removed after signing — ${it.material} (SKU: ${it.sku || 'N/A'}) · ${Number(it.retail || 0) > 0 ? 'Unit Price' : 'Allowance'} || ${it.description || ''}`,
          quantity: 1,
          unit_price: diff,
          total_price: diff,
          approved_unit_price: 0,
          is_custom: false,
          is_optional: false,
          approval_status: 'N/A',
        });
      }
    }

    // Service AFS adjustments (price-after-signing changes to existing services, or added services).
    if (sItems.length > 0) {
      for (const it of sItems) {
        const { afsTotal, diff } = computeService(it);
        const isAdded = it.origin === 'added';
        const isCustom = !!it.is_custom;
        // Custom line items go through the same approval flow as the Quote
        // Builder: saved with is_custom=true and approval_status 'Pending'
        // (or 'Approved' for bypass users), so the ServiceLineItem-create
        // automation notifies admins. Custom items keep their raw name and
        // description so the approval notification shows exactly what the
        // rep entered.
        if (isCustom) {
          const qty = num(it.quantity) || 1;
          // Custom lines follow the Quote Builder convention (quantity × unit
          // price = total_price, approved_unit_price = the agreed unit price).
          // An added custom service therefore stores its per-unit price plus the
          // full line total, so the configurator, contract and approval views all
          // read back the same amount for the configured quantity. A repriced
          // parent custom service keeps its adjustment in unit_price/total_price
          // — that pair is what the configurator rebuilds its original-vs-AFS
          // comparison from on reopen.
          const perUnit = qty > 0 ? Math.round((afsTotal / qty) * 100) / 100 : afsTotal;
          const customName = isAdded
            ? (it.line_item_name || 'Custom item')
            : `Service adjustment — ${it.line_item_name || 'Custom item'}`;
          // An unchanged custom line keeps the approval already granted on it. The
          // cleanup above wiped the add-on's lines, so without carrying the approval
          // forward an admin's approval would be undone by the rep's next save and
          // the contract would go back to "approval still pending". A change to the
          // wording or the agreed amount is a new agreement, so it goes back to
          // Pending for approval.
          const prev = priorApprovals.get(approvalKey(customName, it.description || '', isAdded ? afsTotal : diff));
          const carriedApproval = prev?.approval_status === 'Approved';
          // An unchanged line that is still awaiting a decision stays Pending, so
          // a routine re-save of the change order neither drops the request from
          // the Approvals queue nor quietly approves it on the rep's behalf.
          const carriedPending = !carriedApproval && prev?.approval_status === 'Pending';
          // Queued for the batched write below: creating the row by returning here
          // ended the whole request early, so the add-on's totals were never written
          // and the platform reported the save as a failure.
          customServiceLines.push({
            quote_id: addonId,
            category: 'Custom',
            service_type: 'Custom',
            line_item_name: customName,
            description: it.description || '',
            quantity: qty,
            unit_price: isAdded ? perUnit : diff,
            total_price: isAdded ? afsTotal : diff,
            approved_unit_price: isAdded ? perUnit : afsTotal,
            is_custom: true,
            is_optional: false,
            approval_status: carriedApproval ? 'Approved' : carriedPending ? 'Pending' : (canBypassApproval ? 'Approved' : 'Pending'),
            approved_by: carriedApproval ? (prev.approved_by || '') : undefined,
            approved_at: carriedApproval ? (prev.approved_at || '') : undefined,
          });
          continue;
        }
        // The AFS contract prints a change line's description as its wording;
        // the catalog line-item name is only the fallback when no description
        // was entered. Writing the name into the description made every added
        // service show its line-item name on the contract.
        adjustmentLines.push({
          quote_id: addonId,
          category: 'AFS Service Adjustment',
          service_type: 'AFS Service Adjustment',
          line_item_name: isAdded ? `Added service — ${it.line_item_name}` : `Service adjustment — ${it.line_item_name}`,
          description: String(it.description || '').trim() || it.line_item_name || '',
          quantity: 1,
          unit_price: diff,
          total_price: diff,
          approved_unit_price: afsTotal,
          is_custom: false,
          is_optional: false,
          approval_status: 'N/A',
        });
      }
    }

    // Removed service lines → credited back to the customer.
    if (sRemoved.length > 0) {
      for (const it of sRemoved) {
        const { diff } = computeServiceRemoved(it);
        adjustmentLines.push({
          quote_id: addonId,
          category: 'AFS Service Adjustment',
          service_type: 'AFS Service Adjustment',
          line_item_name: `Removed service — ${it.line_item_name}`,
          description: `Removed service — ${it.line_item_name}`,
          quantity: 1,
          unit_price: diff,
          total_price: diff,
          approved_unit_price: 0,
          is_custom: false,
          is_optional: false,
          approval_status: 'N/A',
        });
      }
    }

    // Archive the AFS-configured material-line copy onto the add-on quote so the
    // configurator can round-trip prior AFS prices on reopen. Tagged with
    // source 'AFS Archive' so the Quote Builder's Materials tab hides them
    // (they are record-keeping only — adjustments live in ServiceLineItems).
    // Old archives were already cleared in the cleanup phase.
    if (Array.isArray(materialLines) && materialLines.length > 0) {
      for (const ml of materialLines) {
        archiveRecords.push({
          quote_id: addonId,
          material: ml.material || '',
          sku: ml.sku || '',
          description: ml.description || '',
          orig_material: ml.orig_material || '',
          orig_sku: ml.orig_sku || '',
          orig_description: ml.orig_description || '',
          orig_quantity: num(ml.orig_quantity) || 0,
          quantity: num(ml.quantity) || 1,
          qty_unit: ml.qty_unit || 'Each',
          material_allowance: num(ml.material_allowance) || 0,
          unit_price: num(ml.unit_price) || 0,
          retail: num(ml.retail) || 0,
          price_per_unit_sold: num(ml.price_per_unit_sold) || 0,
          total_allowance: num(ml.total_allowance) || 0,
          store: ml.store || '',
          source: 'AFS Archive',
        });
      }
    }

    // Batched line writes — chunked so the request count stays in single digits
    // however large the change order is, with the app's backoff helper absorbing a
    // transient rate-limit window instead of failing the save. Custom service
    // lines are written one at a time because their admin approval notification
    // fires off the individual create event, which a batch would skip.
    for (let i = 0; i < adjustmentLines.length; i += 100) {
      const chunk = adjustmentLines.slice(i, i + 100);
      await retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.bulkCreate(chunk));
    }
    for (const rec of customServiceLines) {
      await retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.create(rec));
    }
    for (let i = 0; i < archiveRecords.length; i += 100) {
      const chunk = archiveRecords.slice(i, i + 100);
      await retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.bulkCreate(chunk));
    }

    // ---- Totals phase (create + update) ----
    // Persist the computed totals + notes now that every line has been
    // written, so a failed line write never leaves the add-on with totals but
    // missing lines. Create mode created the quote with placeholder zeros;
    // this update finalizes them — identical to the update path.
    await retryWithBackoff(() => base44.asServiceRole.entities.Quote.update(addonId, {
      tax_rate: rate,
      service_total: totalDiff,
      material_total: 0,
      subtotal: totalDiff,
      tax_amount: taxAmount,
      total,
      notes: `AFS Add-on:\n${notesLines.join('\n')}`,
      sales_rep_email: parent.sales_rep_email || '',
      sales_rep_name: parent.sales_rep_name || '',
      afs_pricing_visible: pricingVisible !== false,
      afs_contingency_enabled: afsContingencyEnabled,
      afs_contingency_amount: afsContingencyAmount,
      quote_date: today,
    }));
    // Sync the createdQuote snapshot used by the PO alert so it reflects the
    // finalized totals (the create call stored placeholder zeros).
    if (action === 'created' && createdQuote) {
      createdQuote.service_total = totalDiff;
      createdQuote.subtotal = totalDiff;
      createdQuote.tax_amount = taxAmount;
      createdQuote.total = total;
      createdQuote.notes = `AFS Add-on:\n${notesLines.join('\n')}`;
    }

    // ---- Missing-SKU reconciliation ----
    // If this AFS supplied the SKU for a material the parent job still carries
    // without one, write it onto the parent line: the weekly "missing SKU"
    // report and the documentation flag stop re-raising a job that this AFS
    // already fixed. Best effort — an AFS save must never fail over it.
    try {
      const reconciled = await reconcileAfsMissingSku(base44, {
        parentQuote: parent,
        addonId,
        addonNumber: existing?.quote_number || createdQuote?.quote_number || '',
      });
      if (reconciled?.resolved?.length) {
        console.log(`AFS reconciled ${reconciled.resolved.length} missing SKU(s) on ${parent.quote_number || parent.id}`);
      }
    } catch (e) {
      console.error('reconcileAfsMissingSku failed:', e?.message || e);
    }

    // Alert PO orderers the first time an AFS Add-on is created (updates are
    // silent here — material-line events handle their own notifications).
    if (action === 'created' && createdQuote) {
      try {
        await sendAddonPoAlert(base44, {
          addonQuote: createdQuote,
          parentQuote: parent,
          kind: 'afs',
          summary: `AFS changes applied:\n${notesLines.join('\n')}`,
        });
      } catch (e) {
        console.error('sendAddonPoAlert (AFS) failed:', e?.message || e);
      }
    }

    // Persistent AFS alert for project management, scheduling and the assigned
    // subcontractors — reaches their dashboard alert card and notification bell.
    try {
      await notifyAfsChange(base44, {
        action: action === 'created' ? 'created' : 'updated',
        addonQuote: {
          id: addonId,
          quote_number: existing?.quote_number || createdQuote?.quote_number || '',
          total,
        },
        parentQuote: parent,
        actorEmail: user.email,
      });
    } catch (e) {
      console.error('notifyAfsChange failed:', e?.message || e);
    }

    return Response.json({ success: true, action, addonId, total: returnedTotal });
  } catch (error) {
    // A rate-limited save is not a broken save: report it as temporarily
    // unavailable with a plain message the rep can act on, instead of the bare
    // "status code 500" that made this look like a crash.
    const msg = String(error?.message || '');
    if (/limit exceeded|traffic volume|too many requests|\b429\b/i.test(msg)) {
      return Response.json(
        { error: 'TriCoast OS is busy right now and could not load the quote data. Please try again in a moment.' },
        { status: 503 }
      );
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
}