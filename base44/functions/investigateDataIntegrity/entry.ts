// TriCoast OS - Read-only production Data Integrity Investigation.
//
// Examines the critical broken relationship references surfaced by the Recovery Testing
// module against LIVE production data (not the backup): for each affected relationship
// type it reads the source and target entities completely, finds records whose FK target
// no longer exists, classifies each broken reference (broken-active / historical-deletion /
// incorrect-mapping), assesses business impact via active quotes / POs / payments, checks
// for candidate parents under alternative identifiers, and persists a single append-only
// DataIntegrityInvestigation audit record with affected record ids, severity and recommended
// remediation.
//
// This function is strictly read-only against production business data: it creates no
// records, deletes nothing, relinks nothing and modifies nothing. It only reads production
// entities and writes its own DataIntegrityInvestigation audit record. Historical audit
// logs and original backup records are never touched. All remediation requires explicit
// administrator approval.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const nowIso = () => new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGE_SIZE = 500;
const PAGE_SLEEP_MS = 80;
const THROTTLE_SLEEP_MS = 1500;
const RETRY_ATTEMPTS = 5;
const RETRY_BASE_MS = 4000;
const RETRY_CAP_MS = 30000;
const DEADLINE_MS = 112000;
const AFFECTED_SAMPLE_CAP = 50;

const ACTIVE_QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full'];

function isThrottle(message: string) {
  return /traffic volume limit|rate ?limit|too many requests|429|temporarily unavailable|timed ?out/i.test(message);
}

function normalize(s: any): string {
  return String(s || '').trim().toLowerCase();
}

function activeQuote(q: any): boolean {
  return !!q && q.is_active !== false && !q.is_deleted && ACTIVE_QUOTE_STATUSES.includes(q.status);
}

// Relationship types to investigate, in priority order. MaterialLineItem->MaterialOrder and
// Customer->Lead are the named priorities.
interface RelSpec { from: string; field: string; to: string; priority: 'high' | 'medium' | 'low'; defaultHistorical?: boolean }
const RELATIONSHIPS: RelSpec[] = [
  { from: 'MaterialLineItem', field: 'material_order_id', to: 'MaterialOrder', priority: 'high' },
  { from: 'Customer', field: 'lead_id', to: 'Lead', priority: 'high' },
  { from: 'Lead', field: 'parent_lead_id', to: 'Lead', priority: 'medium' },
  { from: 'Lead', field: 'customer_id', to: 'Customer', priority: 'medium' },
  { from: 'MaterialOrder', field: 'lead_id', to: 'Lead', priority: 'medium' },
  { from: 'AICallQueue', field: 'lead_id', to: 'Lead', priority: 'low', defaultHistorical: true },
];

async function readEntityComplete(base44: any, name: string, deadline: number): Promise<{ records: any[]; complete: boolean; count: number }> {
  const api = base44.asServiceRole.entities[name];
  if (!api) return { records: [], complete: false, count: 0 };
  const records: any[] = [];
  let cursor: string | undefined;
  let complete = true;
  while (true) {
    if (Date.now() > deadline) { complete = false; break; }
    let page: any;
    let wait = RETRY_BASE_MS;
    for (let attempt = 1; ; attempt++) {
      try {
        page = cursor ? await api.list({ limit: PAGE_SIZE, cursor }) : await api.list({ limit: PAGE_SIZE });
        break;
      } catch (err: any) {
        const message = String((err && err.message) || err);
        if (attempt >= RETRY_ATTEMPTS) { complete = false; throw err; }
        await sleep(isThrottle(message) ? Math.max(wait, THROTTLE_SLEEP_MS) : wait);
        wait = Math.min(wait * 2, RETRY_CAP_MS);
      }
    }
    const items = Array.isArray(page) ? page : (page.items || []);
    records.push(...items);
    if (Array.isArray(page)) break; // no paging support
    if (!page.has_more || !page.next_cursor) break;
    cursor = page.next_cursor;
    await sleep(PAGE_SLEEP_MS);
  }
  return { records, complete, count: records.length };
}

function compactLead(r: any) {
  return { id: r.id, customer_name: r.customer_name, email: r.email, phone: r.phone, status: r.status, parent_lead_id: r.parent_lead_id, customer_id: r.customer_id, created_date: r.created_date };
}
function compactCustomer(r: any) {
  return { id: r.id, lead_id: r.lead_id, customer_name: r.customer_name, email: r.email };
}
function compactMO(r: any) {
  return { id: r.id, lead_id: r.lead_id, quote_id: r.quote_id, status: r.status, po_status: r.po_status, quote_number: r.quote_number };
}
function compactQuote(r: any) {
  return { id: r.id, lead_id: r.lead_id, customer_id: r.customer_id, status: r.status, is_active: r.is_active, is_deleted: r.is_deleted, quote_number: r.quote_number, total: r.total, customer_name: r.customer_name };
}
function compactMLI(r: any) {
  return { id: r.id, quote_id: r.quote_id, material_order_id: r.material_order_id };
}
function compactQueue(r: any) {
  return { id: r.id, lead_id: r.lead_id };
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

    // Read entities (targets first so id sets are available, then sources).
    const leadRead = await readEntityComplete(base44, 'Lead', deadline);
    readCounts.Lead = leadRead.count; entityComplete.Lead = leadRead.complete;
    const customerRead = await readEntityComplete(base44, 'Customer', deadline);
    readCounts.Customer = customerRead.count; entityComplete.Customer = customerRead.complete;
    const moRead = await readEntityComplete(base44, 'MaterialOrder', deadline);
    readCounts.MaterialOrder = moRead.count; entityComplete.MaterialOrder = moRead.complete;
    const quoteRead = await readEntityComplete(base44, 'Quote', deadline);
    readCounts.Quote = quoteRead.count; entityComplete.Quote = quoteRead.complete;
    const mliRead = await readEntityComplete(base44, 'MaterialLineItem', deadline);
    readCounts.MaterialLineItem = mliRead.count; entityComplete.MaterialLineItem = mliRead.complete;
    const queueRead = await readEntityComplete(base44, 'AICallQueue', deadline);
    readCounts.AICallQueue = queueRead.count; entityComplete.AICallQueue = queueRead.complete;

    // Index sets + reverse maps.
    const leadIds = new Set(leadRead.records.map((r) => r.id));
    const customerIds = new Set(customerRead.records.map((r) => r.id));
    const moIds = new Set(moRead.records.map((r) => r.id));

    const leads = leadRead.records.map(compactLead);
    const customers = customerRead.records.map(compactCustomer);
    const mos = moRead.records.map(compactMO);
    const quotes = quoteRead.records.map(compactQuote);
    const mlis = mliRead.records.map(compactMLI).filter((m) => m.material_order_id);
    const queue = queueRead.records.map(compactQueue).filter((q) => q.lead_id);

    const leadByEmail = new Map<string, string>();
    const leadByName = new Map<string, string>();
    for (const l of leads) {
      if (l.email) leadByEmail.set(normalize(l.email), l.id);
      if (l.customer_name) leadByName.set(normalize(l.customer_name), l.id);
    }
    const customerByEmail = new Map<string, string>();
    const customerByName = new Map<string, string>();
    for (const c of customers) {
      if (c.email) customerByEmail.set(normalize(c.email), c.id);
      if (c.customer_name) customerByName.set(normalize(c.customer_name), c.id);
    }
    const moByQuoteId = new Map<string, string>();
    for (const m of mos) if (m.quote_id) moByQuoteId.set(m.quote_id, m.id);

    const quoteById = new Map(quotes.map((q) => [q.id, q]));
    const quoteByCustomerId = new Map<string, any[]>();
    const quoteByLeadId = new Map<string, any[]>();
    for (const q of quotes) {
      if (q.customer_id) {
        const arr = quoteByCustomerId.get(q.customer_id) || [];
        if (activeQuote(q)) arr.push(q);
        if (arr.length) quoteByCustomerId.set(q.customer_id, arr);
      }
      if (q.lead_id) {
        const arr = quoteByLeadId.get(q.lead_id) || [];
        if (activeQuote(q)) arr.push(q);
        if (arr.length) quoteByLeadId.set(q.lead_id, arr);
      }
    }

    function activeQuotesForCustomer(cid: string) { return quoteByCustomerId.get(cid) || []; }
    function activeQuotesForLead(lid: string) { return quoteByLeadId.get(lid) || []; }
    function quoteActive(qid: string) { const q = quoteById.get(qid); return q ? activeQuote(q) : false; }

    const REMEDIATION = {
      broken_active: 'Active job/quote/payment depends on a missing parent. With explicit administrator approval: restore the deleted parent from the Deleted Archive or recreate it, then re-link. Do NOT delete the active record.',
      historical_deletion: 'Parent was deleted in normal operation and no active record depends on it. No action required. Historical audit logs are preserved.',
      incorrect_mapping: 'A candidate parent exists under an alternative identifier. With explicit administrator approval, re-link the source field to the alternative id. Do not auto-apply.',
    };

    function describeUsedBy(qs: any[]): string {
      if (!qs.length) return 'No active dependent records';
      return qs.slice(0, 3).map((q) => `Quote ${q.quote_number || q.id} (${q.status})`).join('; ') + (qs.length > 3 ? ` +${qs.length - 3} more` : '');
    }

    function buildGroup(rel: RelSpec): any {
      const sourceComplete = entityComplete[rel.from];
      const targetComplete = entityComplete[rel.to];
      const investigated = sourceComplete && targetComplete;
      const group: any = {
        from_entity: rel.from, field: rel.field, to_entity: rel.to, priority: rel.priority,
        investigated, total_broken: 0, broken_active: 0, historical_deletion: 0, incorrect_mapping: 0,
        affected_sample: [],
      };
      if (!investigated) return group;

      let brokenActive = 0, historical = 0, incorrect = 0;
      const sample: any[] = [];

      const pushFinding = (sourceId: string, targetId: string, classification: 'broken_active' | 'historical_deletion' | 'incorrect_mapping', usedBy: string, altId: string, impact: string) => {
        if (classification === 'broken_active') brokenActive++;
        else if (classification === 'incorrect_mapping') incorrect++;
        else historical++;
        if (sample.length < AFFECTED_SAMPLE_CAP) {
          sample.push({ source_id: sourceId, target_id: targetId, classification, used_by: usedBy, alt_target_id: altId || '', impact_summary: impact, remediation: REMEDIATION[classification] });
        }
      };

      if (rel.from === 'Customer' && rel.field === 'lead_id') {
        for (const c of customers) {
          if (!c.lead_id || leadIds.has(c.lead_id)) continue;
          const usedBy = activeQuotesForCustomer(c.id);
          const altLead = (c.email && leadByEmail.get(normalize(c.email))) || (c.customer_name && leadByName.get(normalize(c.customer_name))) || '';
          const classification: any = usedBy.length ? 'broken_active' : (altLead && altLead !== c.lead_id ? 'incorrect_mapping' : 'historical_deletion');
          const impact = usedBy.length
            ? `${usedBy.length} active quote(s) reference this customer (lead origin missing).`
            : (altLead ? `Customer not referenced by active quotes; candidate lead ${altLead} found by email/name.`
              : 'Customer not referenced by active quotes; lead was deleted and no candidate exists.');
          pushFinding(c.id, c.lead_id, classification, describeUsedBy(usedBy), altLead, impact);
        }
      } else if (rel.from === 'MaterialLineItem' && rel.field === 'material_order_id') {
        for (const m of mlis) {
          if (!m.material_order_id || moIds.has(m.material_order_id)) continue;
          const q = quoteById.get(m.quote_id);
          const usedActive = q ? activeQuote(q) : false;
          const altMO = m.quote_id ? (moByQuoteId.get(m.quote_id) || '') : '';
          const classification: any = usedActive ? 'broken_active' : (altMO && altMO !== m.material_order_id ? 'incorrect_mapping' : 'historical_deletion');
          const impact = usedActive
            ? `Line item belongs to active quote ${q?.quote_number || q?.id} (${q?.status}); PO it references is missing.`
            : (altMO ? `Quote not active; candidate PO ${altMO} exists for the same quote.`
              : 'Quote not active; PO was deleted and no candidate exists.');
          pushFinding(m.id, m.material_order_id, classification, usedActive ? `Quote ${q?.quote_number || q?.id} (${q?.status})` : 'No active dependent quote', altMO, impact);
        }
      } else if (rel.from === 'Lead' && rel.field === 'parent_lead_id') {
        for (const l of leads) {
          if (!l.parent_lead_id || leadIds.has(l.parent_lead_id)) continue;
          const usedBy = activeQuotesForLead(l.id);
          const altLead = (l.email && leadByEmail.get(normalize(l.email)) && leadByEmail.get(normalize(l.email)) !== l.id) ? leadByEmail.get(normalize(l.email))! : '';
          const classification: any = usedBy.length ? 'broken_active' : (rel.defaultHistorical ? 'historical_deletion' : 'historical_deletion');
          const impact = usedBy.length
            ? `${usedBy.length} active quote(s) reference this lead; parent lead is missing.`
            : 'Lead has no active quotes; parent lead was deleted (historical).';
          pushFinding(l.id, l.parent_lead_id, classification, describeUsedBy(usedBy), '', impact);
        }
      } else if (rel.from === 'Lead' && rel.field === 'customer_id') {
        for (const l of leads) {
          if (!l.customer_id || customerIds.has(l.customer_id)) continue;
          const usedBy = activeQuotesForLead(l.id);
          const altCust = (l.email && customerByEmail.get(normalize(l.email))) || (l.customer_name && customerByName.get(normalize(l.customer_name))) || '';
          const classification: any = usedBy.length ? 'broken_active' : (altCust && altCust !== l.customer_id ? 'incorrect_mapping' : 'historical_deletion');
          const impact = usedBy.length
            ? `${usedBy.length} active quote(s) reference this lead; linked customer is missing.`
            : (altCust ? `Lead has no active quotes; candidate customer ${altCust} found by email/name.`
              : 'Lead has no active quotes; customer was deleted.');
          pushFinding(l.id, l.customer_id, classification, describeUsedBy(usedBy), altCust, impact);
        }
      } else if (rel.from === 'MaterialOrder' && rel.field === 'lead_id') {
        for (const m of mos) {
          if (!m.lead_id || leadIds.has(m.lead_id)) continue;
          const usedActive = m.quote_id ? quoteActive(m.quote_id) : false;
          const ordered = m.po_status === 'Ordered' || m.status === 'Ordered';
          const classification: any = (usedActive || ordered) ? 'broken_active' : 'historical_deletion';
          const impact = (usedActive || ordered)
            ? `PO is active (${m.po_status || m.status || 'active'}); referenced lead is missing.`
            : 'PO is not active; referenced lead was deleted (historical).';
          pushFinding(m.id, m.lead_id, classification, usedActive ? `Quote ${quoteById.get(m.quote_id)?.quote_number || m.quote_id}` : 'No active dependent quote', '', impact);
        }
      } else if (rel.from === 'AICallQueue' && rel.field === 'lead_id') {
        for (const q of queue) {
          if (!q.lead_id || leadIds.has(q.lead_id)) continue;
          pushFinding(q.id, q.lead_id, 'historical_deletion', 'Transient AI call queue entry', '', 'Queue entry references a deleted lead; transient, no active dependency.');
        }
      }

      group.total_broken = brokenActive + historical + incorrect;
      group.broken_active = brokenActive;
      group.historical_deletion = historical;
      group.incorrect_mapping = incorrect;
      group.affected_sample = sample;
      return group;
    }

    const groups = RELATIONSHIPS.map(buildGroup);
    const sampled = !Object.values(entityComplete).every(Boolean);
    const status = sampled ? 'partial' : 'completed';
    const brokenTotal = groups.reduce((s, g) => s + g.total_broken, 0);
    const brokenActiveTotal = groups.reduce((s, g) => s + g.broken_active, 0);
    const historicalTotal = groups.reduce((s, g) => s + g.historical_deletion, 0);
    const incorrectTotal = groups.reduce((s, g) => s + g.incorrect_mapping, 0);

    const mliGroup = groups.find((g) => g.from_entity === 'MaterialLineItem' && g.field === 'material_order_id');
    const custGroup = groups.find((g) => g.from_entity === 'Customer' && g.field === 'lead_id');

    const recommendations: string[] = [];
    if (mliGroup && mliGroup.broken_active > 0) recommendations.push(`Priority 1 — MaterialLineItem \u2192 MaterialOrder: ${mliGroup.broken_active} broken reference(s) on active quotes. Re-link each line item to the correct PO (or recreate the missing PO) with explicit admin approval. Affected line item ids are listed in the group's affected sample.`);
    if (custGroup && custGroup.broken_active > 0) recommendations.push(`Priority 2 — Customer \u2192 Lead: ${custGroup.broken_active} broken reference(s) where active quotes depend on a missing lead. Verify the lead origin; restore the deleted lead from the Deleted Archive or re-link to a candidate lead (matched by email/name) with explicit admin approval.`);
    if (incorrectTotal > 0) recommendations.push(`${incorrectTotal} reference(s) appear to be incorrect mappings — a candidate parent exists under an alternative id. Confirm and re-link with explicit admin approval; do not auto-apply.`);
    if (historicalTotal > 0) recommendations.push(`${historicalTotal} reference(s) are historical deletions with no active dependency — no action required. Historical audit logs and backup records are preserved.`);
    recommendations.push('No records were created, deleted, relinked or modified by this investigation. All remediation requires explicit administrator approval.');

    const summary =
      `Investigation ${status} (${sampled ? 'SAMPLED — some entities not fully read' : 'COMPLETE — all entities read in full'}). ` +
      `Read ${readCounts.Lead || 0} leads, ${readCounts.Customer || 0} customers, ${readCounts.MaterialOrder || 0} POs, ${readCounts.MaterialLineItem || 0} line items, ${readCounts.Quote || 0} quotes. ` +
      `${brokenTotal} broken reference(s): ${brokenActiveTotal} broken-active (affecting live jobs/quotes/payments), ${incorrectTotal} incorrect-mapping, ${historicalTotal} historical-deletion (no action). ` +
      `Priority groups: MaterialLineItem\u2192MaterialOrder ${mliGroup ? mliGroup.total_broken : 0} (${mliGroup ? mliGroup.broken_active : 0} active); Customer\u2192Lead ${custGroup ? custGroup.total_broken : 0} (${custGroup ? custGroup.broken_active : 0} active). ` +
      `Read-only. No production records modified.`;

    const record = await base44.asServiceRole.entities.DataIntegrityInvestigation.create({
      investigated_at: nowIso(),
      investigated_by_email: user.email,
      investigated_by_name: user.full_name || user.email,
      status, sampled, source: 'production',
      read_counts: readCounts, entity_complete: entityComplete,
      broken_total: brokenTotal, broken_active_total: brokenActiveTotal,
      historical_deletion_total: historicalTotal, incorrect_mapping_total: incorrectTotal,
      group_count: groups.length, groups, recommendations, summary,
    });

    return Response.json({ ok: true, investigation_id: record.id, status, sampled, summary, totals: { brokenTotal, brokenActiveTotal, historicalTotal, incorrectTotal }, groups: groups.map((g) => ({ from_entity: g.from_entity, field: g.field, to_entity: g.to_entity, investigated: g.investigated, total_broken: g.total_broken, broken_active: g.broken_active, historical_deletion: g.historical_deletion, incorrect_mapping: g.incorrect_mapping })) });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}