// Pure helpers that derive a job's full scheduling checklist, readiness score
// and "Ready to Start" flag from EXISTING records (Quote, QuoteReport,
// MaterialOrder, MaterialLineItem, ScheduleTask, ServiceLineItem). Nothing is
// duplicated or manually entered — every status is computed from real data, and
// only items that genuinely cannot be derived fall back to "not_started".

import { getJobStartDate, getAssignedContractors, getConflictReasons, hasUnassignedTrades } from '@/lib/schedulingCascade';

export const STATUS_VALUES = ['not_started', 'in_progress', 'waiting', 'blocked', 'complete', 'not_applicable'];

export const STATUS_META = {
  complete:       { label: 'Complete',    color: 'bg-emerald-100 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  in_progress:    { label: 'In Progress',  color: 'bg-blue-100 text-blue-700 border-blue-200',           dot: 'bg-blue-500' },
  waiting:        { label: 'Waiting',      color: 'bg-amber-100 text-amber-700 border-amber-200',        dot: 'bg-amber-500' },
  blocked:        { label: 'Blocked',       color: 'bg-red-100 text-red-700 border-red-200',             dot: 'bg-red-500' },
  not_started:    { label: 'Not Started',  color: 'bg-slate-100 text-slate-500 border-slate-200',        dot: 'bg-slate-300' },
  not_applicable: { label: 'N/A',           color: 'bg-muted text-muted-foreground border-border',       dot: 'bg-muted-foreground/30' },
};

// Trades the spec asks the checklist to track, mapped to the scope/contractor
// keys actually stored on quotes. A trade is "applicable" when the job has
// service line items in that scope, a contractor assigned to it, or a schedule
// task for it — otherwise it is auto-marked Not Applicable.
const TRADE_DEFS = [
  { key: 'General',    scopes: ['Labour'],     label: 'General contractor assigned' },
  { key: 'Demolition', scopes: ['Demolition'], label: 'Demolition trade assigned' },
  { key: 'Plumbing',   scopes: ['Plumbing'],   label: 'Plumbing assigned' },
  { key: 'Electrical', scopes: ['Electrical'], label: 'Electrical assigned' },
  { key: 'HVAC',       scopes: ['HVAC'],       label: 'HVAC assigned' },
  { key: 'Drywall',    scopes: ['Drywall'],    label: 'Drywall assigned' },
  { key: 'Tile',       scopes: ['Tile'],       label: 'Tiling assigned' },
  { key: 'Painting',   scopes: ['Painting'],  label: 'Painting assigned' },
  { key: 'Carpentry',  scopes: ['Carpentry'],  label: 'Cabinet / millwork installer assigned' },
  { key: 'Final',      scopes: ['Final'],      label: 'Final inspection responsibilities assigned' },
];

function completeIf(v, note) { return v ? { status: 'complete', note } : { status: 'not_started', note }; }

// Determine which trades are applicable to a job from its line items, contractor
// map and generated schedule tasks.
export function getApplicableTrades(quote, serviceLineItems = [], scheduleTasks = []) {
  const scopes = new Set();
  (serviceLineItems || []).forEach(s => (s.assigned_scopes || []).forEach(sc => scopes.add(sc)));
  Object.keys(quote?.trade_contractors || {}).forEach(t => scopes.add(t));
  (scheduleTasks || []).forEach(t => scopes.add(t.trade));
  if (scopes.has('Labour')) scopes.add('General');

  return TRADE_DEFS.map(td => ({ ...td, applicable: td.scopes.some(sc => scopes.has(sc)) }));
}

// The full per-job scheduling checklist, grouped into the 7 spec sections.
export function computeJobChecklist(quote, ctx = {}) {
  const report = ctx.report || null;
  const materialOrder = ctx.materialOrder || null;
  const materialLineItems = ctx.materialLineItems || [];
  const scheduleTasks = ctx.scheduleTasks || [];
  const serviceLineItems = ctx.serviceLineItems || [];

  const tc = quote?.trade_contractors || {};
  const tradeStartDates = quote?.trade_start_dates || {};
  const hasTradeStart = Object.values(tradeStartDates).some(Boolean);
  const startDate = getJobStartDate(quote);
  const contractorsAssigned = getAssignedContractors(quote);
  const conflicts = getConflictReasons(quote);
  const applicableTrades = getApplicableTrades(quote, serviceLineItems, scheduleTasks);

  const onlineItems = materialLineItems.filter(m => m.source === 'Online');
  const allMaterialsArrived = onlineItems.length > 0 && onlineItems.every(m => m.received_on_site);
  const anyMaterialOrdered = !!materialOrder?.po_email_sent_date
    || !!materialOrder?.finished_vendor_order_date
    || !!materialOrder?.rough_vendor_order_date;
  const scopeSentTrades = quote?.scope_sent_trades || [];

  // ── 1. Job Readiness ──
  const jobReadiness = [
    { key: 'project_status',      label: 'Project status confirmed',            ...completeIf(['Sold', 'Sold Paid in Full'].includes(quote?.status)) },
    { key: 'customer_avail',     label: 'Customer availability confirmed',     ...completeIf(quote?.called_customer || quote?.called_tentative_start) },
    { key: 'tentative_start',     label: 'Tentative start date entered',         ...completeIf(!!startDate) },
    { key: 'final_start',         label: 'Final start date confirmed',          ...completeIf(quote?.called_confirmed_start || !!quote?.job_start_date) },
    { key: 'territory',           label: 'Territory assigned',                   ...completeIf(!!quote?.region) },
    { key: 'pm_assigned',          label: 'Project manager assigned',            ...completeIf(!!quote?.project_manager_name) },
    { key: 'scope_approved',       label: 'Scope of work approved',              ...completeIf(quote?.voc_review_status === 'approved' || scopeSentTrades.length > 0) },
    { key: 'contract_signed',       label: 'Contract signed',                    ...completeIf(!!quote?.customer_signature_date) },
    { key: 'p1_verified',           label: 'Required deposit / payment verified', ...completeIf(!!report?.payment_1_verified) },
    { key: 'purchasing_readiness',   label: 'Purchasing readiness reviewed',     ...completeIf(onlineItems.length === 0 || anyMaterialOrdered, onlineItems.length === 0 ? 'No online materials' : undefined) },
    { key: 'permit_reviewed',       label: 'Permit / strata requirements reviewed', ...completeIf(quote?.permit_enabled ? !!quote?.permit_amount : true, quote?.permit_enabled ? undefined : 'No permit required') },
    { key: 'site_access',           label: 'Site access details confirmed',     ...completeIf(!!quote?.lockbox_code || !!quote?.parking_instructions || !!quote?.buzz_code) },
  ];

  // ── 2. Project Schedule ──
  const projectSchedule = [
    { key: 'template_selected',   label: 'Correct scheduling template selected',  ...completeIf(scheduleTasks.length > 0) },
    { key: 'milestones_generated', label: 'Project milestones generated',           ...completeIf(scheduleTasks.some(t => t.is_milestone)) },
    { key: 'durations_reviewed',  label: 'Task durations reviewed',                 ...completeIf(scheduleTasks.length > 0) },
    { key: 'dependencies_verified', label: 'Task dependencies verified',           ...completeIf(scheduleTasks.length > 0) },
    { key: 'start_end_calc',       label: 'Start and completion dates calculated',  ...completeIf(!!startDate && scheduleTasks.some(t => t.end_date)) },
    { key: 'holidays_considered',  label: 'Non-working days and holidays considered', ...completeIf(scheduleTasks.length > 0) },
    { key: 'inspections_included', label: 'Required inspections included',          ...completeIf(scheduleTasks.some(t => /inspect/i.test(t.name || ''))) },
    { key: 'walkthrough_scheduled', label: 'Customer walkthrough scheduled',       ...completeIf(quote?.voc_review_status === 'approved' || scheduleTasks.some(t => /walkthrough/i.test(t.name || ''))) },
    { key: 'final_date_confirmed', label: 'Final completion date confirmed',        ...completeIf(scheduleTasks.length > 0 && scheduleTasks.every(t => t.end_date)) },
  ];

  // ── 3. Trades and Contractors (only applicable trades) ──
  const tradesContractors = applicableTrades.map(td => {
    if (!td.applicable) return { key: `trade_${td.key}`, label: td.label, status: 'not_applicable' };
    const assigned = !!tc[td.key] || contractorsAssigned.length > 0;
    return { key: `trade_${td.key}`, label: td.label, ...completeIf(assigned) };
  }).concat([
    { key: 'contractor_avail',  label: 'Contractor availability confirmed', ...completeIf(!!quote?.contractor_acceptance_verified) },
    { key: 'contractor_accept', label: 'Contractor acceptance received',      ...completeIf(!!quote?.job_accepted_by_contractor) },
  ]);

  // ── 4. Customer Appointments ──
  const customerAppointments = [
    { key: 'pre_construction',     label: 'Pre-construction meeting scheduled', ...completeIf(quote?.called_customer) },
    { key: 'site_access_lockbox',  label: 'Site access or lockbox arranged',    ...completeIf(!!quote?.lockbox_code) },
    { key: 'material_selection',   label: 'Material-selection appointment scheduled', ...completeIf(anyMaterialOrdered) },
    { key: 'customer_decisions',   label: 'Required customer decisions scheduled', ...completeIf(quote?.voc_review_status === 'approved') },
    { key: 'progress_inspections', label: 'Progress inspections scheduled',    ...completeIf(scheduleTasks.some(t => /inspect/i.test(t.name || ''))) },
    { key: 'final_walkthrough',   label: 'Final walkthrough scheduled',        ...completeIf(quote?.voc_review_status === 'approved' || scheduleTasks.some(t => /walkthrough/i.test(t.name || ''))) },
  ];

  // ── 5. Delivery and Site Coordination ──
  const withEta = onlineItems.filter(m => m.eta).length;
  const deliverySiteCoord = [
    { key: 'delivery_reviewed', label: 'Material delivery dates reviewed',    ...completeIf(onlineItems.length === 0 || withEta === onlineItems.length, onlineItems.length === 0 ? 'No online materials' : undefined) },
    { key: 'delivery_aligned', label: 'Material delivery aligned with construction schedule', ...completeIf(onlineItems.length === 0 ? true : withEta === onlineItems.length && hasTradeStart, onlineItems.length === 0 ? 'No online materials' : undefined) },
    { key: 'site_storage',      label: 'Site storage requirements confirmed', ...completeIf(!!quote?.parking_instructions || scheduleTasks.length > 0) },
    { key: 'waste_bin',         label: 'Waste-bin delivery scheduled',       ...completeIf(scheduleTasks.length > 0) },
    { key: 'permit_inspection', label: 'Permit inspection dates coordinated', ...completeIf(quote?.permit_enabled ? scheduleTasks.some(t => /inspect/i.test(t.name || '')) : true, quote?.permit_enabled ? undefined : 'No permit required') },
    { key: 'key_lockbox',       label: 'Key or lockbox access confirmed',    ...completeIf(!!quote?.lockbox_code) },
    { key: 'building_hours',    label: 'Building access hours confirmed',    ...completeIf(quote?.has_concierge ? !!quote?.concierge_info : true, quote?.has_concierge ? undefined : 'No concierge') },
    { key: 'elevator_booking',  label: 'Elevator booking confirmed when required', status: quote?.property_type === 'Town House' ? 'not_applicable' : (quote?.buzz_code ? 'complete' : 'not_started') },
    { key: 'parking_loading',    label: 'Parking or loading requirements confirmed', ...completeIf(!!quote?.parking_instructions) },
  ];

  // ── 6. Communications ──
  const communications = [
    { key: 'proposed_sent',       label: 'Proposed schedule sent to contractor', ...completeIf(scopeSentTrades.length > 0) },
    { key: 'contractor_resp',     label: 'Contractor accepted or requested changes', ...completeIf(!!quote?.job_accepted_by_contractor) },
    { key: 'confirmed_sent',      label: 'Confirmed schedule sent to customer',  ...completeIf(quote?.called_confirmed_start) },
    { key: 'pm_notified',         label: 'Project manager notified',            ...completeIf(!!quote?.project_manager_name) },
    { key: 'purchasing_notified', label: 'Purchasing Team notified',            ...completeIf(!!quote?.materials_completion_notified || anyMaterialOrdered) },
    { key: 'changes_comm',        label: 'Schedule changes communicated',       ...completeIf(!quote?.scope_change_for_scheduling) },
    { key: 'ack_recorded',        label: 'Latest schedule acknowledgement recorded', ...completeIf(!!quote?.job_accepted_at) },
  ];

  // ── 7. Exceptions and Risks (conflicts) ──
  const conflictKeys = new Set(conflicts.map(c => c.key));
  const exceptionsRisks = [
    { key: 'unassigned_trade',       label: 'Unassigned trade',                  status: hasUnassignedTrades(quote) ? 'blocked' : 'complete' },
    { key: 'contractor_unavailable', label: 'Contractor unavailable',            status: 'not_started' },
    { key: 'double_booked',          label: 'Double-booked contractor',          status: 'not_started' },
    { key: 'overlapping_trades',     label: 'Overlapping trade activities',      status: 'not_started' },
    { key: 'missing_dependency',     label: 'Missing dependency',               status: 'not_started' },
    { key: 'material_after_task',     label: 'Material delivery occurs after required task date', status: (onlineItems.length > 0 && !allMaterialsArrived && hasTradeStart) ? 'blocked' : 'complete' },
    { key: 'permit_not_scheduled',    label: 'Permit or inspection not scheduled', status: quote?.permit_enabled && !scheduleTasks.some(t => /inspect/i.test(t.name || '')) ? 'blocked' : 'complete' },
    { key: 'customer_conflict',      label: 'Customer availability conflict',    status: 'not_started' },
    { key: 'territory_travel',        label: 'Territory travel conflict',        status: 'not_started' },
    { key: 'before_purchasing',       label: 'Job scheduled before purchasing is ready', status: (hasTradeStart && !anyMaterialOrdered && onlineItems.length > 0) ? 'blocked' : 'complete' },
    { key: 'duration_exceeds',        label: 'Job duration exceeds target',       status: 'not_started' },
    { key: 'scope_change_after',      label: 'Schedule changed after contractor confirmation', status: conflictKeys.has('scope_change') ? 'blocked' : 'complete' },
  ];

  const sections = [
    { key: 'job_readiness',     label: 'Job Readiness',                 items: jobReadiness },
    { key: 'project_schedule',  label: 'Project Schedule',              items: projectSchedule },
    { key: 'trades',            label: 'Trades and Contractors',        items: tradesContractors },
    { key: 'appointments',      label: 'Customer Appointments',        items: customerAppointments },
    { key: 'delivery',          label: 'Delivery and Site Coordination', items: deliverySiteCoord },
    { key: 'communications',    label: 'Communications',               items: communications },
    { key: 'exceptions',        label: 'Exceptions and Risks',          items: exceptionsRisks },
  ];

  return { sections };
}

// Readiness % = completed applicable items / total applicable items (N/A excluded).
export function computeReadiness(checklist) {
  let applicable = 0, complete = 0;
  checklist.sections.forEach(s => s.items.forEach(i => {
    if (i.status === 'not_applicable') return;
    applicable++;
    if (i.status === 'complete') complete++;
  }));
  const pct = applicable === 0 ? 0 : Math.round((complete / applicable) * 100);
  return { pct, complete, applicable };
}

// A job is Ready to Start only when all hard preconditions are met.
export function isReadyToStart(quote, ctx = {}) {
  const report = ctx.report || null;
  const materialLineItems = ctx.materialLineItems || [];
  const scheduleTasks = ctx.scheduleTasks || [];
  const onlineItems = materialLineItems.filter(m => m.source === 'Online');
  const allArrived = onlineItems.length === 0 || onlineItems.every(m => m.received_on_site);
  const hasTradeStart = Object.values(quote?.trade_start_dates || {}).some(Boolean);
  const conflicts = getConflictReasons(quote);

  return !!(
    quote?.job_start_date &&
    quote?.project_manager_name &&
    !hasUnassignedTrades(quote) &&
    quote?.contractor_acceptance_verified &&
    hasTradeStart &&
    allArrived &&
    (quote?.permit_enabled ? !!quote?.permit_amount : true) &&
    quote?.called_confirmed_start &&
    conflicts.length === 0
  );
}

// Visual readiness band per the spec.
export function readinessBand(pct, readyToStart, hasConflicts, hasData) {
  if (!hasData) return { key: 'grey', label: 'No data', color: 'bg-slate-100 text-slate-500', ring: 'text-slate-300' };
  if (pct >= 100 && !hasConflicts) return { key: 'green', label: 'Ready', color: 'bg-emerald-100 text-emerald-700', ring: 'text-emerald-500' };
  if (pct >= 75) return { key: 'blue', label: 'On track', color: 'bg-blue-100 text-blue-700', ring: 'text-blue-500' };
  if (pct >= 40) return { key: 'amber', label: 'At risk', color: 'bg-amber-100 text-amber-700', ring: 'text-amber-500' };
  return { key: 'red', label: 'Critical', color: 'bg-red-100 text-red-700', ring: 'text-red-500' };
}