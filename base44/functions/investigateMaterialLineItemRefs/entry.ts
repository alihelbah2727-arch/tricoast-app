// TriCoast OS - Read-only, complete production audit of MaterialLineItem -> MaterialOrder
// broken references.
//
// The Recovery Testing module surfaced ~154 MaterialLineItem.material_order_id references
// whose target MaterialOrder no longer exists. This function re-derives that set from LIVE
// production data (not the sampled backup): it reads every MaterialLineItem, MaterialOrder
// and Quote completely, finds each line item whose material_order_id does not resolve to a
// live MaterialOrder, classifies it, and writes a single append-only
// MaterialLineItemRefInvestigation record holding the full remediation proposal (every
// affected line item id, its quote, purchasing/financial context, classification, surviving
// candidate PO ids, recommended action and business impact).
//
// Classification (one per broken ref):
//   - active-critical    : quote is ACTIVE, NO surviving candidate PO for the quote, and the
//                          line is required (not optional). Belongs to an active job's
//                          purchasing/costing. Recommend CLEAR material_order_id so purchasing
//                          can re-source. No totals change.
//   - optional           : quote is ACTIVE, no surviving candidate PO, and the line is optional
//                          (excluded from totals, held back from purchasing). Low impact;
//                          recommend CLEAR.
//   - incorrectly-mapped : quote is ACTIVE and one or more surviving POs exist for the same
//                          quote_id (a verifiable parent under the stable quote_id). Relinking
//                          would change the candidate PO's total_amount, so these require
//                          MANUAL REVIEW and are never auto-applied.
//   - historical         : quote is INACTIVE (Merged/Cancelled/deleted). Historical artifact on
//                          a closed job. Recommend NO ACTION to preserve historical data.
//
// This function is strictly read-only against production business data: it creates no
// records (other than its own audit record), deletes nothing, relinks nothing and modifies
// nothing. Historical audit logs and backup records are never touched. All remediation
// requires explicit administrator approval.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  nowIso, sleep, PAGE_SIZE, isThrottle, normalize, activeQuote, readEntityComplete,
} from '../../shared/dataIntegrity.ts';

const DEADLINE_MS = 112000;

const ACTIVE_QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full'];

async function readWithDeadline(base44: any, name: string, deadline: number) {
  if (Date.now() > deadline) return { records: [], complete: false, count: 0 };
  const result = await readEntityComplete(base44, name);
  return { records: result.records, complete: result.complete && Date.now() <= deadline, count: result.records.length };
}

function lineTotal(m: any): number {
  const qty = Number(m.quantity || 0);
  const price = Number(m.unit_price || 0);
  return Math.round(qty * price * 100) / 100;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const deadline = Date.now() + DEADLINE_MS;
    const readCounts: Record<string, number> = {};
    const entityComplete: Record<string, boolean> = {};

    // Targets first so id sets are available, then sources. Only the three entities that
    // govern this relationship are read, so the audit is complete and focused.
    const moRead = await readWithDeadline(base44, 'MaterialOrder', deadline);
    readCounts.MaterialOrder = moRead.count; entityComplete.MaterialOrder = moRead.complete;
    const quoteRead = await readWithDeadline(base44, 'Quote', deadline);
    readCounts.Quote = quoteRead.count; entityComplete.Quote = quoteRead.complete;
    const mliRead = await readWithDeadline(base44, 'MaterialLineItem', deadline);
    readCounts.MaterialLineItem = mliRead.count; entityComplete.MaterialLineItem = mliRead.complete;

    const moIds = new Set(moRead.records.map((r: any) => r.id));
    const quoteById = new Map(quoteRead.records.map((q: any) => [q.id, q]));

    // Surviving POs grouped by quote_id — the stable identifier used to search for a
    // verifiable parent. A deleted PO never appears here (it is not in moIds).
    const mosByQuoteId = new Map<string, any[]>();
    for (const mo of moRead.records) {
      if (!mo.quote_id) continue;
      const arr = mosByQuoteId.get(mo.quote_id) || [];
      arr.push(mo);
      mosByQuoteId.set(mo.quote_id, arr);
    }

    const findings: any[] = [];
    let activeCritical = 0, optionalCount = 0, historical = 0, incorrectlyMapped = 0;
    let clearRecommended = 0, reviewRequired = 0, noAction = 0;

    for (const m of mliRead.records) {
      const moId = m.material_order_id;
      if (!moId || moIds.has(moId)) continue; // not broken

      const q = m.quote_id ? quoteById.get(m.quote_id) : null;
      const quoteActive = q ? activeQuote(q) : false;
      const candidates = m.quote_id ? (mosByQuoteId.get(m.quote_id) || []) : [];
      const isOptional = m.is_optional === true;

      let classification: 'active-critical' | 'optional' | 'historical' | 'incorrectly-mapped';
      let recommendedAction: 'clear' | 'review' | 'no_action';
      let impact = '';

      if (!quoteActive) {
        classification = 'historical';
        recommendedAction = 'no_action';
        historical++;
        noAction++;
        impact = q
          ? `Quote ${q.quote_number || q.id} is ${q.status || 'inactive'} (not an active job). The referenced PO was deleted in normal operation; no active purchasing/costing depends on this line. No action — preserve historical data.`
          : 'Line item has no linked quote (or the quote is gone). No active job depends on it; treat as historical. No action.';
      } else if (candidates.length > 0) {
        // A verifiable parent exists under the stable quote_id, but relinking the line onto it
        // would change that PO's total_amount (the line is not currently counted there). That
        // would violate the no-totals-change requirement, so this is never auto-applied.
        classification = 'incorrectly-mapped';
        recommendedAction = 'review';
        incorrectlyMapped++;
        reviewRequired++;
        const candList = candidates.slice(0, 3).map((c) => c.order_number || c.id).join(', ');
        impact = `Active quote ${q?.quote_number || q?.id} (${q?.status}). ${candidates.length} surviving PO(s) exist for the same quote (${candList}${candidates.length > 3 ? ' …' : ''}). Relinking would change the candidate PO's total_amount, so manual review is required — do not auto-apply. Clearing the dead pointer is the total-preserving alternative if relink is rejected.`;
      } else if (isOptional) {
        classification = 'optional';
        recommendedAction = 'clear';
        optionalCount++;
        clearRecommended++;
        impact = `Active quote ${q?.quote_number || q?.id} (${q?.status}), but this is an OPTIONAL line (excluded from totals and held back from purchasing). The referenced PO is deleted with no surviving candidate. Recommend clearing material_order_id; no quote/contract/PO total changes.`;
      } else {
        classification = 'active-critical';
        recommendedAction = 'clear';
        activeCritical++;
        clearRecommended++;
        const purchasing = [];
        if (m.po_sent_date) purchasing.push('line was sent on a PO');
        if (m.source === 'Online' || m.online_order_status === 'Ordered') purchasing.push('online order');
        if (m.is_required) purchasing.push('required for job start');
        if (m.received_on_site) purchasing.push('received on site');
        const pDesc = purchasing.length ? ` Purchasing context: ${purchasing.join('; ')}.` : '';
        const finDesc = (q?.status === 'Sold' || q?.status === 'Sold Paid in Full')
          ? ` Sold job${q?.contract_value_locked ? ' (contract value locked)' : ''}; clearing does not change quote total, contract value or job costing — the line item itself is unchanged.`
          : '';
        impact = `Active quote ${q?.quote_number || q?.id} (${q?.status}); required line with no surviving candidate PO.${pDesc}${finDesc} Recommend clearing material_order_id so purchasing can re-source; no totals change.`;
      }

      findings.push({
        line_item_id: m.id,
        material_order_id: moId,
        material: m.material || '',
        sku: m.sku || '',
        quote_id: m.quote_id || '',
        quote_number: q?.quote_number || '',
        quote_status: q?.status || '',
        quote_active: quoteActive,
        customer_name: q?.customer_name || '',
        is_optional: isOptional,
        is_required: m.is_required === true,
        received_on_site: m.received_on_site === true,
        source: m.source || '',
        online_order_status: m.online_order_status || '',
        po_sent_date: m.po_sent_date || '',
        po_sent_to: m.po_sent_to || '',
        vendor_name: m.vendor_name || '',
        line_total: lineTotal(m),
        quote_total: Number(q?.total || 0),
        contract_value_locked: q?.contract_value_locked === true,
        classification,
        candidate_po_ids: candidates.map((c) => c.id),
        recommended_action: recommendedAction,
        business_impact: impact,
      });
    }

    const sampled = !Object.values(entityComplete).every(Boolean);
    const status: 'completed' | 'partial' = sampled ? 'partial' : 'completed';

    const recommendations: string[] = [];
    if (activeCritical > 0) recommendations.push(`Priority 1 — ${activeCritical} active-critical reference(s): required line items on active jobs whose PO is gone with no surviving candidate. Recommend clearing material_order_id so purchasing can re-source. No quote, contract, PO total or job-costing value changes. Requires explicit admin approval.`);
    if (optionalCount > 0) recommendations.push(`Priority 2 — ${optionalCount} optional reference(s): optional lines on active quotes. Recommend clearing material_order_id (low impact). Requires explicit admin approval.`);
    if (incorrectlyMapped > 0) recommendations.push(`Review only — ${incorrectlyMapped} incorrectly-mapped reference(s): a surviving PO exists for the same quote. Relinking would change that PO's total_amount, so these are flagged for manual review and are NEVER auto-applied. Clearing is the total-preserving alternative.`);
    if (historical > 0) recommendations.push(`No action — ${historical} historical reference(s) on inactive/cancelled jobs. Preserve as-is; historical audit logs and backup records are untouched.`);
    recommendations.push('No records were created, deleted, relinked or modified by this audit. No quotation, contract, material order total, purchasing workflow or job costing value would change from the recommended clear actions. All remediation requires explicit administrator approval.');

    const summary =
      `Audit ${status} (${sampled ? 'SAMPLED — an entity was not fully read' : 'COMPLETE — MaterialLineItem, MaterialOrder and Quote all read in full'}). ` +
      `Read ${readCounts.MaterialLineItem || 0} line items, ${readCounts.MaterialOrder || 0} POs, ${readCounts.Quote || 0} quotes. ` +
      `${findings.length} broken MaterialLineItem->MaterialOrder reference(s): ${activeCritical} active-critical, ${optionalCount} optional, ${incorrectlyMapped} incorrectly-mapped (review), ${historical} historical (no action). ` +
      `Recommended: ${clearRecommended} clear, ${reviewRequired} review, ${noAction} no-action. ` +
      `Read-only. No production records modified. No totals would change from clear actions.`;

    const record = await base44.asServiceRole.entities.MaterialLineItemRefInvestigation.create({
      investigated_at: nowIso(),
      investigated_by_email: user.email,
      investigated_by_name: user.full_name || user.email,
      status, sampled,
      read_counts: readCounts, entity_complete: entityComplete,
      total_broken: findings.length,
      active_critical_count: activeCritical,
      optional_count: optionalCount,
      historical_count: historical,
      incorrectly_mapped_count: incorrectlyMapped,
      clear_recommended: clearRecommended,
      review_required: reviewRequired,
      no_action_count: noAction,
      findings,
      recommendations,
      summary,
    });

    return Response.json({
      ok: true,
      investigation_id: record.id,
      status, sampled,
      summary,
      totals: {
        total_broken: findings.length,
        active_critical: activeCritical,
        optional: optionalCount,
        incorrectly_mapped: incorrectlyMapped,
        historical,
        clear_recommended: clearRecommended,
        review_required: reviewRequired,
        no_action: noAction,
      },
      sample: findings.slice(0, 25),
    });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}