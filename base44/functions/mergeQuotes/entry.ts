import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';

// Reads and writes that a merge depends on must never be silently partial.
// listLines always returns every line for a quote (whatever shape the SDK puts
// them in), and createRows retries any row that failed so the merged quote can
// not come out with fewer lines than its sources had.
const asArray = (res) => (Array.isArray(res) ? res : (res?.items || []));

async function listLines(base44, entityName, quoteId) {
  const res = await retryWithBackoff(() =>
    base44.asServiceRole.entities[entityName].filter({ quote_id: quoteId }, '-created_date', 500));
  return asArray(res);
}

async function createRows(base44, entityName, rows) {
  const created = [];
  for (let i = 0; i < rows.length; i += 20) {
    const batch = rows.slice(i, i + 20);
    const done = await Promise.all(batch.map((r) =>
      retryWithBackoff(() => base44.asServiceRole.entities[entityName].create(r)).catch(() => null)));
    created.push(...done);
  }
  // One backfill pass for any row that failed to land — a dropped line here is a
  // silent scope loss on the merged contract.
  const missingIdx = created.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
  for (const i of missingIdx) {
    const again = await retryWithBackoff(() => base44.asServiceRole.entities[entityName].create(rows[i])).catch(() => null);
    if (again) created[i] = again;
  }
  const stillMissing = created.filter((c) => !c).length;
  if (stillMissing) console.error(`merge: ${stillMissing} ${entityName} row(s) could not be created`);
  return created.filter(Boolean);
}

function generateQuoteNumber() {
  const now = new Date();
  const year = now.getFullYear().toString().slice(-2);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `Q${year}${month}${day}-${rand}`;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteIds } = await req.json();

    if (!quoteIds || quoteIds.length < 2) {
      return Response.json({ error: 'At least 2 quotes are required to merge' }, { status: 400 });
    }

    // Fetch all quotes
    const quotes = await Promise.all(
      quoteIds.map(id => base44.entities.Quote.filter({ id }).then(r => r[0]))
    );

    if (quotes.some(q => !q)) {
      return Response.json({ error: 'One or more quotes not found' }, { status: 404 });
    }

    // A source quote that already belongs to another merged contract must never be
    // merged again: its scope would be copied into a second quote and the same work
    // would be counted twice. Repeated merges of the same sources are what created
    // the duplicate contract clusters this system had to clean up.
    const alreadyMerged = quotes.filter(q => q.status === 'Merged');
    if (alreadyMerged.length) {
      return Response.json({
        error: `Already merged into another quote: ${alreadyMerged.map(q => q.quote_number).join(', ')}. Open that merged contract instead of merging again.`,
      }, { status: 400 });
    }

    const primary = quotes[0];

    // Fetch all service and material line items — use high limit to ensure all items are fetched.
    // Also fetch each source quote's QuoteReport (site visit date) and Lead (booking ID) so the
    // merged quote preserves them — without this, the merged quote starts with no report row and
    // the site visit date reads blank, and a child lead without a booking ID would hide the parent's.
    const [allServices, allMaterials, allReports, allLeads, allAttachments] = await Promise.all([
      Promise.all(quoteIds.map(id => listLines(base44, 'ServiceLineItem', id))),
      Promise.all(quoteIds.map(id => listLines(base44, 'MaterialLineItem', id))),
      Promise.all(quoteIds.map(id => base44.asServiceRole.entities.QuoteReport.filter({ quote_id: id }, null, 50).then(r => r[0] || null).catch(() => null))),
      Promise.all(quotes.map(q => base44.asServiceRole.entities.Lead.filter({ id: q.lead_id }).then(r => r[0] || null).catch(() => null))),
      Promise.all(quoteIds.map(id => base44.asServiceRole.entities.QuoteAttachment.filter({ quote_id: id }, null, 500).catch(() => []))),
    ]);

    // Prefer the source lead that carries a Home Depot booking ID (typically the parent lead);
    // fall back to the primary quote's lead.
    const leadWithBooking = allLeads.find(l => l && l.booking_id);
    const chosenLead = leadWithBooking || allLeads[0] || null;
    const effectiveLeadId = (chosenLead && chosenLead.id) || primary.lead_id;

    // Site visit date + time window: prefer the primary quote's report, then the chosen lead.
    const primaryReport = allReports[0];
    const siteVisitDate = (primaryReport && primaryReport.site_visit_date) || primary.site_visit_date || (chosenLead && chosenLead.site_visit_date) || '';
    const siteVisitWindow = (primaryReport && primaryReport.site_visit_time_window) || (chosenLead && chosenLead.site_visit_time_window) || '';
    const siteVisitStart = (primaryReport && primaryReport.site_visit_start_time) || (chosenLead && chosenLead.site_visit_start_time) || '';
    const siteVisitEnd = (primaryReport && primaryReport.site_visit_end_time) || (chosenLead && chosenLead.site_visit_end_time) || '';

    console.log('Services per quote:', allServices.map((s, i) => `${quoteIds[i]}: ${s.length} items`).join(', '));
    console.log('Materials per quote:', allMaterials.map((m, i) => `${quoteIds[i]}: ${m.length} items`).join(', '));

    // ── Build service line items to copy ───────────────────────────────────────────
    // EVERY source row is copied, tagged with the quote it came from. Collapsing
    // look-alike rows across sources made the merged quote show less work than it
    // was paid for; the merged contract must list the full scope of every job.
    const serviceItemsToCreate = [];
    for (let qi = 0; qi < quoteIds.length; qi++) {
      const sourceRenovationType = quotes[qi].renovation_type || '';
      for (const s of allServices[qi]) {
        const { id, created_date, updated_date, created_by, ...sData } = s;

        // Sanitize scope_description
        if (sData.scope_description) {
          try {
            const parsed = typeof sData.scope_description === 'string'
              ? JSON.parse(sData.scope_description)
              : sData.scope_description;
            const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
            const cat = sData.service_type || sData.category || '';
            let itemTrade = 'Labour';
            if (sData.assigned_scopes?.length > 0) {
              itemTrade = sData.assigned_scopes[0];
            } else {
              const prices = sData.scope_labour_prices || {};
              const byPrice = TRADES.filter(t => (prices[t] || 0) > 0)
                .sort((a, b) => (prices[b] || 0) - (prices[a] || 0));
              if (byPrice.length > 0) itemTrade = byPrice[0];
              else if (TRADES.includes(cat)) itemTrade = cat;
            }
            if (parsed[itemTrade]) {
              sData.scope_description = JSON.stringify({ [itemTrade]: parsed[itemTrade] });
            }
          } catch (e) {
            // leave as-is
          }
        }

        serviceItemsToCreate.push({ ...sData, source_renovation_type: sourceRenovationType, source_quote_id: quoteIds[qi] });
      }
    }

    // ── Build material line items to copy ──────────────────────────────────────────
    // Every source row, same reasoning as above. AFS Archive snapshots are
    // record-keeping owned by the AFS configurator (the Quote Builder hides them),
    // so they are never copied into a merged quote.
    const materialItemsToCreate = [];
    for (let qi = 0; qi < quoteIds.length; qi++) {
      const sourceRenovationType = quotes[qi].renovation_type || '';
      for (const m of allMaterials[qi]) {
        const { id, created_date, updated_date, created_by, ...mData } = m;
        if (mData.source === 'AFS Archive') continue;
        materialItemsToCreate.push({ ...mData, source_renovation_type: sourceRenovationType, source_quote_id: quoteIds[qi] });
      }
    }

    // ── Totals from the rows actually copied ───────────────────────────────────────
    // The merged quote's value is what it now contains: the sum of every copied
    // line, plus the money the source jobs carried outside their line items
    // (permit / contingency), which the lines cannot reproduce. Storing the sum of
    // the source quotes' old figures instead left merged quotes whose subtotal did
    // not add up to the lines printed on them.
    const service_total = serviceItemsToCreate
      .filter(s => !s.is_optional)
      .reduce((sum, s) => sum + num(s.total_price), 0);

    const material_total = materialItemsToCreate
      .filter(m => !m.is_optional)
      .reduce((sum, m) => {
        const qty = num(m.quantity) || 1;
        const up = num(m.unit_price);
        // Tile Install renovation type excludes the 55% markup (billed at raw cost).
        const multiplier = m.source_renovation_type === 'Tile Install' ? 1 : 1.55;
        if (up < 0) return sum + up * qty; // credit — no markup
        const unitVal = up > 0 ? up : num(m.material_allowance);
        if (unitVal < 0) return sum + unitVal * qty; // credit (negative allowance) — no markup
        return sum + unitVal * qty * multiplier;
      }, 0);

    const management_fee = quotes.some(q => q.management_fee_enabled)
      ? quotes.reduce((s, q) => s + num(q.management_fee), 0)
      : 0;
    const condo_charge = quotes.some(q => q.condo_charge_enabled)
      ? quotes.reduce((s, q) => s + num(q.condo_charge), 0)
      : 0;
    const contingency_amount = quotes.reduce((s, q) => s + (q.contingency_enabled ? num(q.contingency_amount) : 0), 0);
    const permit_amount = quotes.reduce((s, q) => s + (q.permit_enabled ? num(q.permit_amount) : 0), 0);

    const tax_rate = primary.tax_rate || 13;
    const subtotal = service_total + material_total + condo_charge + contingency_amount + permit_amount;
    const tax_amount = subtotal * (tax_rate / 100);
    const total = subtotal + tax_amount;

    const notes = quotes
      .filter(q => q.notes)
      .map(q => `[${q.quote_number}]: ${q.notes}`)
      .join('\n\n');

    // Create the merged quote
    const mergedQuote = await base44.entities.Quote.create({
      quote_number: generateQuoteNumber(),
      lead_id: effectiveLeadId,
      site_visit_date: siteVisitDate,
      customer_id: primary.customer_id,
      customer_name: primary.customer_name,
      customer_email: primary.customer_email,
      customer_phone: primary.customer_phone,
      customer_address: primary.customer_address,
      store_number: primary.store_number,
      store_name: primary.store_name,
      district: primary.district,
      region: primary.region,
      renovation_type: primary.renovation_type,
      sales_rep_name: primary.sales_rep_name,
      sales_rep_email: primary.sales_rep_email,
      sales_rep_phone: primary.sales_rep_phone,
      quote_date: new Date().toISOString().split('T')[0],
      status: 'New',
      notes,
      management_fee_enabled: quotes.some(q => q.management_fee_enabled),
      condo_charge_enabled: quotes.some(q => q.condo_charge_enabled),
      materials_markup_pct: primary.materials_markup_pct || 0,
      tax_rate,
      service_total,
      material_total,
      management_fee,
      condo_charge,
      contingency_enabled: contingency_amount > 0,
      contingency_amount,
      permit_enabled: permit_amount > 0,
      permit_amount,
      materials_markup: 0,
      subtotal,
      tax_amount,
      total,
      commission_amount: 0,
      merged_from_quote_ids: quoteIds,
    });

    console.log('Created merged quote:', mergedQuote.id, mergedQuote.quote_number, { service_total, material_total, subtotal, total });

    // Create a QuoteReport for the merged quote so the site visit date + time window are preserved
    // in the Quote Builder (the report row is what the builder reads site_visit_date from).
    await base44.entities.QuoteReport.create({
      quote_id: mergedQuote.id,
      lead_id: effectiveLeadId,
      site_visit_date: siteVisitDate,
      site_visit_time_window: siteVisitWindow || null,
      site_visit_start_time: siteVisitStart || null,
      site_visit_end_time: siteVisitEnd || null,
    });

    console.log(`Copying ${serviceItemsToCreate.length} service items and ${materialItemsToCreate.length} material items`);

    // Rows are written one at a time (in small parallel batches) rather than with
    // bulkCreate: a bulk write returns before its rows are readable by quote_id,
    // so the Quote Builder opened right after the merge loaded an incomplete
    // quote — the merged job showed fewer services/materials than it had.
    await createRows(base44, 'ServiceLineItem', serviceItemsToCreate.map(r => ({ ...r, quote_id: mergedQuote.id })));
    await createRows(base44, 'MaterialLineItem', materialItemsToCreate.map(r => ({ ...r, quote_id: mergedQuote.id })));

    // Confirm the merged quote really holds every copied line before returning.
    // A short count here means part of the scope never landed — the merge reports
    // it instead of handing back a quote that is quietly missing line items.
    const waitReadable = async (entityName, expected) => {
      let count = 0;
      for (let attempt = 0; attempt < 6; attempt++) {
        const rows = await listLines(base44, entityName, mergedQuote.id);
        count = rows.length;
        if (count >= expected) return count;
        await new Promise((r) => setTimeout(r, 400));
      }
      return count;
    };
    const svcCopied = await waitReadable('ServiceLineItem', serviceItemsToCreate.length);
    const matCopied = await waitReadable('MaterialLineItem', materialItemsToCreate.length);
    if (svcCopied < serviceItemsToCreate.length || matCopied < materialItemsToCreate.length) {
      console.error(`merge incomplete: ${svcCopied}/${serviceItemsToCreate.length} services, ${matCopied}/${materialItemsToCreate.length} materials`);
      return Response.json({
        error: `The merge copied ${svcCopied} of ${serviceItemsToCreate.length} service lines and ${matCopied} of ${materialItemsToCreate.length} materials. The merged quote ${mergedQuote.quote_number} is incomplete — please open it and re-run the merge.`,
        mergedQuoteId: mergedQuote.id,
        mergedQuoteNumber: mergedQuote.quote_number,
      }, { status: 500 });
    }

    const chunkSize = 100;

    // Copy photos, drawings, and other attachments from each source quote into the merged quote
    // so they all surface on the merged quote's Attachments panel.
    const attachmentItemsToCreate = [];
    for (let qi = 0; qi < quoteIds.length; qi++) {
      for (const a of allAttachments[qi]) {
        const { id, created_date, updated_date, created_by, ...aData } = a;
        attachmentItemsToCreate.push({ ...aData, quote_id: mergedQuote.id });
      }
    }
    for (let i = 0; i < attachmentItemsToCreate.length; i += chunkSize) {
      await base44.entities.QuoteAttachment.bulkCreate(attachmentItemsToCreate.slice(i, i + chunkSize));
    }

    // Mark original quotes as Merged. This runs with the service role and is
    // confirmed before returning: a source left active because the caller lacked
    // update permission on it could be merged a second time, which is how a job
    // ended up in two contracts at once.
    const markResults = await Promise.all(
      quoteIds.map(id => base44.asServiceRole.entities.Quote.update(id, { status: 'Merged' })
        .then(() => true)
        .catch(() => false))
    );
    if (markResults.some(ok => !ok)) {
      const missed = quoteIds.filter((_, i) => !markResults[i]);
      console.error(`merge: could not mark merged source quotes ${missed.join(', ')}`);
    }

    console.log('Merge complete');

    return Response.json({ success: true, mergedQuoteId: mergedQuote.id, mergedQuoteNumber: mergedQuote.quote_number });
  } catch (error) {
    console.error('mergeQuotes error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});