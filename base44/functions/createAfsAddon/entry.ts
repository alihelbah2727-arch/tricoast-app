import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendAddonPoAlert } from '../../shared/poOrdererAlert.ts';

// Roles that may create/update an AFS add-on. Mirrors the Quote entity's
// update RLS for the sales/finance/contract-management roles that genuinely
// edit quotes — keeps the backend authorization consistent with who the app
// already permits to edit the parent quote, while operational roles
// (scheduling, po_orderer, subcontractor) remain blocked from price changes.
const AFS_AUTH_ROLES = ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin'];
const AFS_BYPASS_ROLES = ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin'];

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { quoteId, taxRate, afsItems, parentQuote, mode, addonId: targetAddonId, materialLines, removedItems, serviceAfsItems, removedServiceItems, pricingVisible } = body || {};
    if (!quoteId || quoteId === 'new') return Response.json({ error: 'quoteId required' }, { status: 400 });

    // Authorize: caller must be the parent quote's sales rep or an authorized role.
    const parents = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const parent = parents && parents[0];
    if (!parent) return Response.json({ error: 'Parent quote not found' }, { status: 404 });
    const authorized = user.email === parent.sales_rep_email || AFS_AUTH_ROLES.includes(user.role);
    if (!authorized) return Response.json({ error: 'Not authorized for this quote' }, { status: 403 });

    // Whether the acting user may bypass custom-line-item approval. Mirrors
    // the Quote Builder rule: authorized roles bypass, otherwise the user's
    // profile flag (can_bypass_custom_approval) decides. Custom AFS service
    // items from a non-bypassing user are saved as 'Pending' so the existing
    // ServiceLineItem-create automation notifies admins for approval.
    let canBypassApproval = AFS_BYPASS_ROLES.includes(user.role);
    if (!canBypassApproval) {
      try {
        const actorUsers = await base44.asServiceRole.entities.User.filter({ email: user.email });
        const actorUser = actorUsers && actorUsers[0];
        canBypassApproval = !!actorUser?.can_bypass_custom_approval;
      } catch (e) { /* default to requiring approval */ }
    }

    const items = Array.isArray(afsItems) ? afsItems : [];
    const removed = Array.isArray(removedItems) ? removedItems : [];
    const sItems = Array.isArray(serviceAfsItems) ? serviceAfsItems : [];
    const sRemoved = Array.isArray(removedServiceItems) ? removedServiceItems : [];
    // Use an explicit presence check so a legitimately zero tax rate is honored
    // instead of being silently replaced by the parent/default rate.
    const parsedRate = parseFloat(taxRate);
    const rate = (taxRate != null && taxRate !== '' && !isNaN(parsedRate)) ? parsedRate : (parent.tax_rate || 13);
    const num = (v) => parseFloat(v) || 0;
    const materialLinesArr = Array.isArray(materialLines) ? materialLines : [];

    // Re-derive the original (baseline) values for parent-scope material and
    // service lines from the parent quote's stored records, so the add-on's
    // credits/adjustments are based on what the sold contract actually carries
    // — not on client-supplied figures that could be inflated to over-credit.
    const matKey = (m, s) => `${String(m || '').trim().toLowerCase()}|${String(s || '').trim().toLowerCase()}`;
    const parentMats = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId });
    const parentMatByKey = new Map();
    parentMats.forEach((m) => { parentMatByKey.set(matKey(m.material, m.sku), m); });
    const findParentMat = (it) => parentMatByKey.get(matKey(it.orig_material, it.orig_sku)) || parentMatByKey.get(matKey(it.material, it.sku)) || null;
    const storedMatBaseline = (pm) => {
      const retail = num(pm.retail) > 0 ? num(pm.retail) : (num(pm.total_allowance) > 0 ? num(pm.total_allowance) : num(pm.unit_price) * (num(pm.quantity) || 1));
      const allowance = num(pm.total_allowance) > 0 ? num(pm.total_allowance) : (num(pm.material_allowance) * (num(pm.quantity) || 1));
      return { retail, allowance };
    };
    const rederiveMat = (it) => {
      const pm = findParentMat(it);
      if (pm) { const b = storedMatBaseline(pm); it.retail = b.retail; it.total_allowance = b.allowance; }
    };
    items.forEach((it) => { if ((it.origin || 'parent') !== 'added') rederiveMat(it); });
    removed.forEach(rederiveMat);
    materialLinesArr.forEach(rederiveMat);

    let parentSvcByKey = new Map();
    try {
      const parentSvc = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId });
      parentSvc.forEach((s) => { parentSvcByKey.set(String(s.line_item_name || '').trim().toLowerCase(), s); });
    } catch (e) { /* services optional */ }
    sRemoved.forEach((it) => {
      const ps = parentSvcByKey.get(String(it.line_item_name || '').trim().toLowerCase());
      if (ps) {
        it.total_price = num(ps.total_price) > 0 ? num(ps.total_price) : (num(ps.unit_price) * (num(ps.quantity) || 1));
        it.unit_price = num(ps.unit_price) || 0;
        it.quantity = num(ps.quantity) || num(it.quantity) || 1;
      }
    });

    // Validate quantities: every submitted material and service adjustment
    // (price changes, additions, removals, and archived copies) must carry a
    // finite quantity greater than zero. The compute helpers coerce a blank
    // or zero quantity to 1 (`num(qty) || 1`), which would bill a phantom unit,
    // and a negative quantity is never valid. Checking every array — not just
    // priced rows — means a bad quantity on an archived or removed line is
    // rejected before any record is modified.
    const qtyErrors = [];
    const checkQty = (q, label) => {
      const n = num(q);
      if (!Number.isFinite(n) || n <= 0) qtyErrors.push(`${label}: quantity must be greater than 0`);
    };
    items.forEach((it, i) => checkQty(it.quantity, `Item ${i + 1} (${it.material || '—'})`));
    removed.forEach((it, i) => checkQty(it.quantity, `Removed item ${i + 1} (${it.material || '—'})`));
    sItems.forEach((it, i) => checkQty(it.quantity, `Service ${i + 1} (${it.line_item_name || '—'})`));
    sRemoved.forEach((it, i) => checkQty(it.quantity, `Removed service ${i + 1} (${it.line_item_name || '—'})`));
    materialLinesArr.forEach((it, i) => checkQty(it.quantity, `Archived material ${i + 1} (${it.material || '—'})`));
    if (qtyErrors.length) return Response.json({ error: 'Invalid quantity', details: qtyErrors.join('; ') }, { status: 400 });

    const compute = (it) => {
      const qty = num(it.quantity) || 1;
      const originalVal = num(it.retail) > 0 ? num(it.retail) : num(it.total_allowance);
      const afsTotal = num(it.price_per_unit_sold) * qty;
      const isAdded = (it.origin || 'parent') === 'added';
      // A parent row with no AFS sold price carries no price adjustment — its
      // quantity/SKU/description changes are detail-only (captured in the
      // contract notes), so the diff is 0 to avoid inventing a price delta
      // in the add-on totals.
      const diff = (isAdded || num(it.price_per_unit_sold) > 0) ? (afsTotal - originalVal) : 0;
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

    const itemsDiff = items.reduce((sum, it) => sum + compute(it).diff, 0);
    const removedDiffTotal = removed.reduce((sum, it) => sum + computeRemoved(it).diff, 0);
    const sItemsDiff = sItems.reduce((sum, it) => sum + computeService(it).diff, 0);
    const sRemovedDiffTotal = sRemoved.reduce((sum, it) => sum + computeServiceRemoved(it).diff, 0);
    const totalDiff = itemsDiff + removedDiffTotal + sItemsDiff + sRemovedDiffTotal;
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
      const fieldAdj = [];
      if (it.orig_material && it.orig_material !== (it.material || '')) fieldAdj.push(`Material name: "${it.orig_material}" → "${it.material || ''}"`);
      if (it.orig_sku && it.orig_sku !== (it.sku || '')) fieldAdj.push(`SKU: "${it.orig_sku}" → "${it.sku || ''}"`);
      if (it.orig_description && it.orig_description !== (it.description || '')) fieldAdj.push(`Description: "${it.orig_description}" → "${it.description || ''}"`);
      if (it.orig_quantity != null && Math.abs((num(it.orig_quantity) || 0) - (num(it.quantity) || 0)) > 0.0001) fieldAdj.push(`Quantity: ${num(it.orig_quantity) || 0} → ${num(it.quantity) || 0}`);
      const lines = [];
      if (hasPriceChange) {
        // Represent a material change as a full credit for the old material
        // and a full charge for the replacement, so the contract notes show
        // both line items rather than a single net-difference line.
        lines.push(`REMOVED ${it.orig_material || it.material} (${it.orig_sku || it.sku || ''}): Credit -$${originalVal.toFixed(2)}`);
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
    const addons = await base44.asServiceRole.entities.Quote.filter({ parent_quote_id: quoteId });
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
          const direct = await base44.asServiceRole.entities.Quote.filter({ id: targetAddonId });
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
    if (existing) {
      const [oldSvc, oldMats] = await Promise.all([
        base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: existing.id }),
        base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: existing.id }),
      ]);
      await Promise.all([
        ...oldSvc.map((s) => base44.asServiceRole.entities.ServiceLineItem.delete(s.id).catch(() => {})),
        ...oldMats.map((m) => base44.asServiceRole.entities.MaterialLineItem.delete(m.id).catch(() => {})),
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
          quote_date: today,
        });
        action = 'cleared';
        returnedTotal = 0;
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
      const created = await base44.asServiceRole.entities.Quote.create({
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
      });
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
    const pricedItems = items.filter((it) => num(it.price_per_unit_sold) > 0 && Math.abs(compute(it).diff) > 0);
    if (pricedItems.length > 0) {
      await Promise.all(pricedItems.flatMap((it) => {
        const { originalVal, afsTotal } = compute(it);
        const isAdded = it.origin === 'added';
        const basisLabel = Number(it.retail || 0) > 0 ? 'Unit Price' : 'Allowance';
        // Added materials have no old value to credit — a single full charge
        // line. A parent material that is repriced or replaced is recorded as
        // TWO lines: a full credit for the old material and a full charge for
        // the new one, so the contract shows both the credit-back and the new
        // charge separately. Net = afsTotal - originalVal (unchanged).
        if (isAdded) {
          return [base44.asServiceRole.entities.ServiceLineItem.create({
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
          })];
        }
        return [
          base44.asServiceRole.entities.ServiceLineItem.create({
            quote_id: addonId,
            category: 'AFS Adjustment',
            service_type: 'AFS Adjustment',
            line_item_name: `Removed after signing — ${it.orig_material || it.material}`,
            description: `Credit — ${it.orig_material || it.material} (SKU: ${it.orig_sku || it.sku || 'N/A'}) · ${basisLabel} || ${it.orig_description || it.description || ''}`,
            quantity: 1,
            unit_price: -originalVal,
            total_price: -originalVal,
            approved_unit_price: 0,
            is_custom: false,
            is_optional: false,
            approval_status: 'N/A',
          }),
          base44.asServiceRole.entities.ServiceLineItem.create({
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
          }),
        ];
      }));
    }

    // Removed material lines → credited back to the customer as negative adjustments.
    if (removed.length > 0) {
      await Promise.all(removed.map((it) => {
        const { diff } = computeRemoved(it);
        return base44.asServiceRole.entities.ServiceLineItem.create({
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
      }));
    }

    // Service AFS adjustments (price-after-signing changes to existing services, or added services).
    if (sItems.length > 0) {
      await Promise.all(sItems.map((it) => {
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
          return base44.asServiceRole.entities.ServiceLineItem.create({
            quote_id: addonId,
            category: 'Custom',
            service_type: 'Custom',
            line_item_name: it.line_item_name || 'Custom item',
            description: it.description || '',
            quantity: num(it.quantity) || 1,
            unit_price: diff,
            total_price: diff,
            approved_unit_price: afsTotal,
            is_custom: true,
            is_optional: false,
            approval_status: canBypassApproval ? 'Approved' : 'Pending',
          });
        }
        return base44.asServiceRole.entities.ServiceLineItem.create({
          quote_id: addonId,
          category: 'AFS Service Adjustment',
          service_type: 'AFS Service Adjustment',
          line_item_name: isAdded ? `Added service — ${it.line_item_name}` : `Service adjustment — ${it.line_item_name}`,
          description: isAdded ? `Added service — ${it.line_item_name}` : `Service adjustment — ${it.line_item_name}`,
          quantity: 1,
          unit_price: diff,
          total_price: diff,
          approved_unit_price: afsTotal,
          is_custom: false,
          is_optional: false,
          approval_status: 'N/A',
        });
      }));
    }

    // Removed service lines → credited back to the customer.
    if (sRemoved.length > 0) {
      await Promise.all(sRemoved.map((it) => {
        const { diff } = computeServiceRemoved(it);
        return base44.asServiceRole.entities.ServiceLineItem.create({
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
      }));
    }

    // Archive the AFS-configured material-line copy onto the add-on quote so the
    // configurator can round-trip prior AFS prices on reopen. Tagged with
    // source 'AFS Archive' so the Quote Builder's Materials tab hides them
    // (they are record-keeping only — adjustments live in ServiceLineItems).
    // Old archives were already cleared in the cleanup phase.
    if (Array.isArray(materialLines) && materialLines.length > 0) {
      await Promise.all(materialLines.map((ml) => base44.asServiceRole.entities.MaterialLineItem.create({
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
      })));
    }

    // ---- Totals phase (create + update) ----
    // Persist the computed totals + notes now that every line has been
    // written, so a failed line write never leaves the add-on with totals but
    // missing lines. Create mode created the quote with placeholder zeros;
    // this update finalizes them — identical to the update path.
    await base44.asServiceRole.entities.Quote.update(addonId, {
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
      quote_date: today,
    });
    // Sync the createdQuote snapshot used by the PO alert so it reflects the
    // finalized totals (the create call stored placeholder zeros).
    if (action === 'created' && createdQuote) {
      createdQuote.service_total = totalDiff;
      createdQuote.subtotal = totalDiff;
      createdQuote.tax_amount = taxAmount;
      createdQuote.total = total;
      createdQuote.notes = `AFS Add-on:\n${notesLines.join('\n')}`;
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

    return Response.json({ success: true, action, addonId, total: returnedTotal });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}