// Pure derivation for the job-centred Purchasing Hub tree.
// Reuses schedulingCascade for stage / start-week / territory / contractor derivation.
// Derives a 5-section purchasing checklist from existing records (Quote, QuoteReport,
// MaterialOrder, MaterialLineItem, RoughMaterialList, MaterialReturn) and layers manual
// overrides stored on MaterialOrder.purchasing_checklist on top. No duplicate entities.

import {
  getProjectStage as schedStage,
  getStartWeekCategory,
  getJobStartDate,
  getAssignedContractors,
} from '@/lib/schedulingCascade';

export const PURCHASING_STAGES = [
  'Tentative',
  'Confirmed',
  'Purchasing Complete',
  'New',
];

// Hover-help text for each purchasing stage. Shown on hover / keyboard focus
// over the stage node in the Purchasing tree so users can see what a stage
// means without opening another view.
export const PURCHASING_STAGE_INFO = {
  'Tentative': 'Sold jobs that are not yet confirmed — no start date and no booked trade dates. These need scheduling attention before purchasing can proceed.',
  'Confirmed': 'Jobs with a confirmed schedule — start date set, trades booked, or work already in progress. Purchasing is active for these jobs.',
  'Purchasing Complete': 'All purchasing checklist items are done — materials ordered, received, and ready for install. The job is ready to start.',
  'New': 'P1-verified jobs that have not been actioned yet — no start date and no booked trades. Held until scheduling picks them up.',
};

export function getPurchasingStageInfo(stage) {
  return PURCHASING_STAGE_INFO[stage] || '';
}

// Start-week buckets, ordered most-urgent → least-urgent (matches the tree order).
export const START_WEEK_TREE = [
  { value: 'this_week', label: 'Starting This Week' },
  { value: 'week_1', label: 'Starting in 1 Week' },
  { value: 'week_2', label: 'Starting in 2 Weeks' },
  { value: 'week_3', label: 'Starting in 3 Weeks' },
  { value: 'week_4', label: 'Starting in 4 Weeks' },
  { value: 'week_5', label: 'Starting in 5 Weeks' },
  { value: 'week_6', label: 'Starting in 6 Weeks' },
  { value: 'more_6', label: 'More Than 6 Weeks Out' },
  { value: 'none', label: 'No Start Date' },
];

// Jobs starting within the next six weeks (default tree scope).
export const NEXT_6_WEEKS = ['overdue', 'this_week', 'week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'week_6'];

export const ITEM_STATUSES = ['not_started', 'in_progress', 'waiting', 'blocked', 'complete', 'n_a'];

export const CHECKLIST_SECTIONS = [
  {
    key: 'readiness',
    label: 'Job Readiness',
    items: [
      { key: 'start_date_confirmed', label: 'Start date confirmed', auto: true },
      { key: 'territory_assigned', label: 'Territory assigned', auto: true },
      { key: 'pm_assigned', label: 'Project manager assigned', auto: true },
      { key: 'contractor_assigned', label: 'Contractor assigned', auto: true },
      { key: 'final_quote_approved', label: 'Final quote approved', auto: true },
      { key: 'contract_signed', label: 'Contract signed', auto: true },
      { key: 'measurements_received', label: 'Required measurements received', auto: false },
      { key: 'selections_confirmed', label: 'Required selections confirmed', auto: false },
    ],
  },
  {
    key: 'materials',
    label: 'Materials',
    items: [
      { key: 'materials_list_generated', label: 'Materials list generated', auto: true },
      { key: 'rough_materials_reviewed', label: 'Rough materials reviewed', auto: true },
      { key: 'finish_materials_reviewed', label: 'Finish materials reviewed', auto: true },
      { key: 'quantities_confirmed', label: 'Quantities confirmed', auto: false },
      { key: 'cost_variance_reviewed', label: 'Cost variance reviewed', auto: true },
      { key: 'customer_supplied_identified', label: 'Customer-supplied materials identified', auto: true },
      { key: 'backordered_identified', label: 'Backordered items identified', auto: true },
      { key: 'substitutions_approved', label: 'Substitutions approved', auto: false },
    ],
  },
  {
    key: 'vendors',
    label: 'Vendors and Purchase Orders',
    items: [
      { key: 'vendor_assigned', label: 'Vendor assigned', auto: true },
      { key: 'po_drafted', label: 'Purchase order drafted', auto: true },
      { key: 'po_submitted', label: 'Purchase order submitted', auto: true },
      { key: 'approval_received', label: 'Required approval received', auto: true },
      { key: 'po_sent_to_vendor', label: 'Purchase order sent to vendor', auto: true },
      { key: 'vendor_confirmation_received', label: 'Vendor confirmation received', auto: true },
      { key: 'delivery_date_recorded', label: 'Expected delivery date recorded', auto: true },
      { key: 'invoice_receipt_attached', label: 'Invoice or receipt attached', auto: true },
    ],
  },
  {
    key: 'delivery',
    label: 'Delivery and Receiving',
    items: [
      { key: 'delivery_address_confirmed', label: 'Delivery address confirmed', auto: true },
      { key: 'delivery_window_scheduled', label: 'Delivery window scheduled', auto: true },
      { key: 'site_contact_confirmed', label: 'Site contact confirmed', auto: true },
      { key: 'materials_received', label: 'Materials received', auto: true },
      { key: 'shortages_damages_recorded', label: 'Shortages or damages recorded', auto: true },
      { key: 'missing_item_followup', label: 'Missing-item follow-up completed', auto: true },
      { key: 'credits_returns_completed', label: 'Credits or returns completed', auto: true },
    ],
  },
  {
    key: 'exceptions',
    label: 'Exceptions',
    items: [
      { key: 'po_after_start', label: 'PO created after project start', auto: true, exception: true },
      { key: 'po_over_budget', label: 'PO exceeds approved material budget', auto: true, exception: true },
      { key: 'po_over_threshold', label: 'PO exceeds the approval threshold', auto: true, exception: true },
      { key: 'duplicate_po', label: 'Duplicate purchase order suspected', auto: true, exception: true },
      { key: 'materials_not_received_before_start', label: 'Materials not received before start', auto: true, exception: true },
      { key: 'required_info_missing', label: 'Required information missing', auto: true, exception: true },
      { key: 'vendor_confirmation_overdue', label: 'Vendor confirmation overdue', auto: true, exception: true },
    ],
  },
];

const APPROVAL_THRESHOLD = 5000;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// Derive the purchasing project stage for a sold job.
// 'In Progress' (job already started) folds into 'Confirmed' — the two were
// redundant in the scheduling/purchasing trees. 'New' = P1-verified jobs that
// haven't been actioned/touched yet (no start date, no booked trade dates).
export function getPurchasingStage(q, purchasingCompleteSet) {
  if (purchasingCompleteSet?.has(q.id)) return 'Purchasing Complete';
  const s = schedStage(q);
  if (s === 'In Progress' || s === 'Scheduled' || s === 'Confirmed') return 'Confirmed';
  if (s === 'Completed') return 'Purchasing Complete';
  if (s === 'On Hold') return 'New';
  return 'Tentative';
}

export function getStartWeek(q) {
  return getStartWeekCategory(q);
}

export { getJobTerritory } from '@/lib/jobTerritory';

export { getJobStartDate };

export function daysUntilStart(q) {
  const ds = getJobStartDate(q);
  if (!ds) return null;
  const d = new Date(ds + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

// Derive a single checklist item's status from records.
// Returns { status, related } where status is one of ITEM_STATUSES (exceptions use complete=clear / blocked=triggered).
function deriveItem(key, ctx) {
  const { quote: q, report, mo, lineItems, roughLists, returns } = ctx;
  switch (key) {
    // --- Job Readiness ---
    case 'start_date_confirmed':
      return { status: getJobStartDate(q) ? 'complete' : 'not_started' };
    case 'territory_assigned':
      return { status: q.region ? 'complete' : 'not_started' };
    case 'pm_assigned':
      return { status: q.project_manager_name || q.project_manager_email ? 'complete' : 'not_started' };
    case 'contractor_assigned':
      return { status: getAssignedContractors(q).length > 0 ? 'complete' : 'not_started' };
    case 'final_quote_approved':
      return { status: ['Sold', 'Sold Paid in Full'].includes(q.status) ? 'complete' : 'not_started' };
    case 'contract_signed':
      return { status: q.customer_signature_date || q.signed_contract_url ? 'complete' : 'not_started' };

    // --- Materials ---
    case 'materials_list_generated':
      return { status: lineItems.length > 0 ? 'complete' : 'not_started' };
    case 'rough_materials_reviewed': {
      const approved = roughLists.some(r => r.status === 'approved') || !!mo?.rough_materials_approved_date;
      const exists = roughLists.length > 0;
      return { status: approved ? 'complete' : exists ? 'in_progress' : 'not_started' };
    }
    case 'finish_materials_reviewed': {
      const finishItems = lineItems.filter(m => (m.material_type || 'Finished') === 'Finished');
      if (finishItems.length === 0) return { status: 'not_started' };
      const reviewed = finishItems.every(m => m.unit_price > 0 || m.retail > 0 || m.total_allowance > 0);
      return { status: reviewed ? 'complete' : 'in_progress' };
    }
    case 'cost_variance_reviewed': {
      const needsReview = lineItems.some(m => m.needs_review);
      return { status: needsReview ? 'in_progress' : lineItems.length > 0 ? 'complete' : 'not_started' };
    }
    case 'customer_supplied_identified': {
      const has = lineItems.some(m => (m.sku || '').toLowerCase() === 'customer supplied' || (m.material || '').toLowerCase().includes('customer suppl'));
      // If there are materials but none customer-supplied, "identified" is complete (none to identify).
      return { status: lineItems.length > 0 ? (has ? 'complete' : 'complete') : 'not_started' };
    }
    case 'backordered_identified': {
      const hasBackorder = !!mo?.online_order_not_received_reason || lineItems.some(m => m.source === 'Online' && m.online_order_status && m.online_order_status !== 'Delivered' && m.online_order_status !== 'N/A');
      return { status: lineItems.some(m => m.source === 'Online') ? (hasBackorder ? 'in_progress' : 'complete') : 'complete' };
    }

    // --- Vendors and POs ---
    case 'vendor_assigned':
      return { status: mo?.vendor_name || lineItems.some(m => m.vendor_name) ? 'complete' : 'not_started' };
    case 'po_drafted':
      return { status: mo?.id ? 'complete' : 'not_started' };
    case 'po_submitted':
      return { status: (mo?.po_email_sent_date || mo?.final_order_sent_date || mo?.finished_vendor_order_date || mo?.rough_vendor_order_date) ? 'complete' : (mo?.id ? 'in_progress' : 'not_started') };
    case 'approval_received': {
      if (!mo?.id) return { status: 'not_started' };
      if (mo.approval_status === 'approved') return { status: 'complete' };
      if (mo.approval_status === 'pending_approval') return { status: 'waiting' };
      if (mo.approval_status === 'rejected') return { status: 'blocked' };
      // not_required — complete only if under threshold or no total
      return { status: 'complete' };
    }
    case 'po_sent_to_vendor': {
      if (!mo?.id) return { status: 'not_started' };
      const poItems = lineItems.filter(m => m.material);
      const sent = poItems.filter(m => m.po_sent_date).length;
      if (mo.po_email_sent_date) return { status: 'complete' };
      if (poItems.length > 0 && sent === poItems.length) return { status: 'complete' };
      return { status: sent > 0 ? 'in_progress' : 'not_started' };
    }
    case 'vendor_confirmation_received':
      return { status: mo?.order_confirmation_received_date ? 'complete' : (mo?.id ? 'not_started' : 'not_started') };
    case 'delivery_date_recorded':
      return { status: mo?.delivery_date ? 'complete' : (mo?.id ? 'not_started' : 'not_started') };
    case 'invoice_receipt_attached':
      return { status: (mo?.hd_order_attachments?.length > 0) ? 'complete' : (mo?.id ? 'not_started' : 'not_started') };

    // --- Delivery and Receiving ---
    case 'delivery_address_confirmed':
      return { status: (q.customer_address || mo?.customer_address) ? 'complete' : 'not_started' };
    case 'delivery_window_scheduled':
      return { status: (mo?.delivery_date) ? 'complete' : (mo?.id ? 'not_started' : 'not_started') };
    case 'site_contact_confirmed':
      return { status: (q.customer_phone || q.customer_email || mo?.customer_phone) ? 'complete' : 'not_started' };
    case 'materials_received': {
      if (mo?.materials_arrived_date) return { status: 'complete' };
      if (lineItems.length > 0 && lineItems.every(m => m.received_on_site)) return { status: 'complete' };
      return { status: (mo?.id || lineItems.length > 0) ? 'in_progress' : 'not_started' };
    }
    case 'shortages_damages_recorded': {
      const hasIssue = !!mo?.online_order_not_received_reason || returns.length > 0;
      return { status: hasIssue ? 'complete' : (lineItems.length > 0 ? 'complete' : 'not_started') };
    }
    case 'missing_item_followup': {
      if (mo?.credit_claim_status && mo.credit_claim_status !== 'Pending') return { status: 'complete' };
      if (mo?.credit_claim_status === 'Pending') return { status: 'in_progress' };
      return { status: 'not_started' };
    }
    case 'credits_returns_completed': {
      if (returns.length === 0) return { status: 'complete' };
      const allCredited = returns.every(r => r.status === 'Credited');
      return { status: allCredited ? 'complete' : 'in_progress' };
    }

    // --- Exceptions (status = complete means "clear / no exception"; blocked means "triggered") ---
    case 'po_after_start': {
      const ds = getJobStartDate(q);
      if (!mo?.id || !ds) return { status: 'complete' };
      const created = (mo.created_date || mo.order_date || '').slice(0, 10);
      return { status: created && created > ds ? 'blocked' : 'complete' };
    }
    case 'po_over_budget': {
      if (!mo?.id) return { status: 'complete' };
      const budget = Number(q.material_total) || 0;
      if (budget === 0) return { status: 'complete' };
      const over = (Number(mo.total_amount) || 0) > budget * 1.1;
      return { status: over ? 'blocked' : 'complete' };
    }
    case 'po_over_threshold': {
      if (!mo?.id) return { status: 'complete' };
      const total = Number(mo.total_amount) || 0;
      return { status: total >= APPROVAL_THRESHOLD && mo.approval_status !== 'approved' ? 'blocked' : 'complete' };
    }
    case 'duplicate_po':
      return { status: mo?.duplicate_flag ? 'blocked' : 'complete' };
    case 'materials_not_received_before_start': {
      const days = daysUntilStart(q);
      if (days === null || days > 0) return { status: 'complete' };
      const arrived = !!mo?.materials_arrived_date || (lineItems.length > 0 && lineItems.every(m => m.received_on_site));
      return { status: arrived ? 'complete' : 'blocked' };
    }
    case 'required_info_missing': {
      const missing = [];
      if (!q.region) missing.push('territory');
      if (!q.project_manager_name) missing.push('PM');
      if (getAssignedContractors(q).length === 0) missing.push('contractor');
      if (!q.customer_signature_date && !q.signed_contract_url) missing.push('contract');
      return { status: missing.length > 0 ? 'blocked' : 'complete', detail: missing };
    }
    case 'vendor_confirmation_overdue': {
      if (!mo?.id || mo?.order_confirmation_received_date) return { status: 'complete' };
      const dd = mo?.delivery_date;
      if (!dd) return { status: 'complete' };
      return { status: dd <= todayStr() ? 'blocked' : 'complete' };
    }

    default:
      return { status: 'not_started' };
  }
}

// Build the full checklist for a job, layering manual overrides on top of derived state.
export function buildChecklist(ctx) {
  const manual = ctx.mo?.purchasing_checklist || {};
  const sectionResults = CHECKLIST_SECTIONS.map(section => {
    const items = section.items.map(def => {
      const derived = deriveItem(def.key, ctx);
      const m = manual[def.key];
      const status = m?.status || derived.status;
      return {
        key: def.key,
        label: def.label,
        section: section.key,
        auto: def.auto,
        exception: !!def.exception,
        status,
        derivedStatus: derived.status,
        manual: m || null,
        assignee: m?.assignee || '',
        dueDate: m?.due_date || '',
        completionDate: m?.completion_date || (status === 'complete' && def.auto ? (ctx.mo?.[`${def.key}_date`] || '') : ''),
        notes: m?.notes || (derived.detail ? `Missing: ${derived.detail.join(', ')}` : ''),
        lastUpdatedBy: m?.last_updated_by || '',
        lastUpdatedAt: m?.last_updated_at || '',
        autoComplete: def.auto && derived.status === 'complete',
      };
    });
    return { ...section, items };
  });

  // Readiness — exclude n/a and exception items.
  const allItems = sectionResults.flatMap(s => s.items);
  const counted = allItems.filter(i => i.status !== 'n_a' && !i.exception);
  const completed = counted.filter(i => i.status === 'complete').length;
  const total = counted.length || 1;
  const readinessPct = Math.round((completed / total) * 100);

  const blockingExceptions = allItems.filter(i => i.exception && i.status === 'blocked');
  const readyForStart = readinessPct === 100 && blockingExceptions.length === 0;

  const outstandingTaskCount = allItems.filter(i => !i.exception && i.status !== 'complete' && i.status !== 'n_a').length;
  const pendingApprovals = ctx.mo?.approval_status === 'pending_approval' ? 1 : 0;
  const exceptions = blockingExceptions.length;

  return {
    sections: sectionResults,
    items: allItems,
    readinessPct,
    readyForStart,
    outstandingTaskCount,
    pendingApprovals,
    exceptions,
  };
}

export function readinessColor(pct) {
  if (pct === 100) return 'emerald';
  if (pct >= 75) return 'blue';
  if (pct >= 40) return 'amber';
  return 'red';
}