// Server-side purchasing readiness scan for the scheduled Purchasing Hub alert
// workflows. Replicates the pure derivation from src/lib/purchasingChecklist.js
// (which uses Vite @/ aliases unavailable in the Deno runtime) so alerts use the
// exact same checklist logic as the Purchasing Hub UI.

import { getNotificationCCEmails } from './getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from './notificationRuleFilter.ts';

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

// ---- Pure derivation (mirror of schedulingCascade.js) ----

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getJobStartDate(q: any): string | null {
  const candidates: string[] = [];
  if (q.job_start_date) candidates.push(q.job_start_date);
  const dates = q.trade_start_dates || {};
  for (const v of Object.values(dates)) {
    if (!v) continue;
    const d = typeof v === 'object' ? (v as any).date : v;
    if (d) candidates.push(d);
  }
  if (!candidates.length) return null;
  candidates.sort();
  return candidates[0];
}

export function daysUntilStart(q: any): number | null {
  const ds = getJobStartDate(q);
  if (!ds) return null;
  const d = new Date(ds + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getAssignedContractors(q: any): string[] {
  const tc = q.trade_contractors || {};
  return Array.from(new Set(Object.values(tc).filter(Boolean) as string[]));
}

// ---- Checklist item definitions (mirror of purchasingChecklist.js) ----

const APPROVAL_THRESHOLD = 5000;

const CHECKLIST_ITEMS: { key: string; label: string; section: string; auto: boolean; exception: boolean }[] = [
  { key: 'start_date_confirmed', label: 'Start date confirmed', section: 'readiness', auto: true, exception: false },
  { key: 'territory_assigned', label: 'Territory assigned', section: 'readiness', auto: true, exception: false },
  { key: 'pm_assigned', label: 'Project manager assigned', section: 'readiness', auto: true, exception: false },
  { key: 'contractor_assigned', label: 'Contractor assigned', section: 'readiness', auto: true, exception: false },
  { key: 'final_quote_approved', label: 'Final quote approved', section: 'readiness', auto: true, exception: false },
  { key: 'contract_signed', label: 'Contract signed', section: 'readiness', auto: true, exception: false },
  { key: 'measurements_received', label: 'Required measurements received', section: 'readiness', auto: false, exception: false },
  { key: 'selections_confirmed', label: 'Required selections confirmed', section: 'readiness', auto: false, exception: false },
  { key: 'materials_list_generated', label: 'Materials list generated', section: 'materials', auto: true, exception: false },
  { key: 'rough_materials_reviewed', label: 'Rough materials reviewed', section: 'materials', auto: true, exception: false },
  { key: 'finish_materials_reviewed', label: 'Finish materials reviewed', section: 'materials', auto: true, exception: false },
  { key: 'quantities_confirmed', label: 'Quantities confirmed', section: 'materials', auto: false, exception: false },
  { key: 'cost_variance_reviewed', label: 'Cost variance reviewed', section: 'materials', auto: true, exception: false },
  { key: 'customer_supplied_identified', label: 'Customer-supplied materials identified', section: 'materials', auto: true, exception: false },
  { key: 'backordered_identified', label: 'Backordered items identified', section: 'materials', auto: true, exception: false },
  { key: 'substitutions_approved', label: 'Substitutions approved', section: 'materials', auto: false, exception: false },
  { key: 'vendor_assigned', label: 'Vendor assigned', section: 'vendors', auto: true, exception: false },
  { key: 'po_drafted', label: 'Purchase order drafted', section: 'vendors', auto: true, exception: false },
  { key: 'po_submitted', label: 'Purchase order submitted', section: 'vendors', auto: true, exception: false },
  { key: 'approval_received', label: 'Required approval received', section: 'vendors', auto: true, exception: false },
  { key: 'po_sent_to_vendor', label: 'Purchase order sent to vendor', section: 'vendors', auto: true, exception: false },
  { key: 'vendor_confirmation_received', label: 'Vendor confirmation received', section: 'vendors', auto: true, exception: false },
  { key: 'delivery_date_recorded', label: 'Expected delivery date recorded', section: 'vendors', auto: true, exception: false },
  { key: 'invoice_receipt_attached', label: 'Invoice or receipt attached', section: 'vendors', auto: true, exception: false },
  { key: 'delivery_address_confirmed', label: 'Delivery address confirmed', section: 'delivery', auto: true, exception: false },
  { key: 'delivery_window_scheduled', label: 'Delivery window scheduled', section: 'delivery', auto: true, exception: false },
  { key: 'site_contact_confirmed', label: 'Site contact confirmed', section: 'delivery', auto: true, exception: false },
  { key: 'materials_received', label: 'Materials received', section: 'delivery', auto: true, exception: false },
  { key: 'shortages_damages_recorded', label: 'Shortages or damages recorded', section: 'delivery', auto: true, exception: false },
  { key: 'missing_item_followup', label: 'Missing-item follow-up completed', section: 'delivery', auto: true, exception: false },
  { key: 'credits_returns_completed', label: 'Credits or returns completed', section: 'delivery', auto: true, exception: false },
  { key: 'po_after_start', label: 'PO created after project start', section: 'exceptions', auto: true, exception: true },
  { key: 'po_over_budget', label: 'PO exceeds approved material budget', section: 'exceptions', auto: true, exception: true },
  { key: 'po_over_threshold', label: 'PO exceeds the approval threshold', section: 'exceptions', auto: true, exception: true },
  { key: 'duplicate_po', label: 'Duplicate purchase order suspected', section: 'exceptions', auto: true, exception: true },
  { key: 'materials_not_received_before_start', label: 'Materials not received before start', section: 'exceptions', auto: true, exception: true },
  { key: 'required_info_missing', label: 'Required information missing', section: 'exceptions', auto: true, exception: true },
  { key: 'vendor_confirmation_overdue', label: 'Vendor confirmation overdue', section: 'exceptions', auto: true, exception: true },
];

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function deriveItemStatus(key: string, ctx: any): string {
  const { quote: q, mo, lineItems, roughLists, returns } = ctx;
  switch (key) {
    case 'start_date_confirmed':
      return getJobStartDate(q) ? 'complete' : 'not_started';
    case 'territory_assigned':
      return q.region ? 'complete' : 'not_started';
    case 'pm_assigned':
      return (q.project_manager_name || q.project_manager_email) ? 'complete' : 'not_started';
    case 'contractor_assigned':
      return getAssignedContractors(q).length > 0 ? 'complete' : 'not_started';
    case 'final_quote_approved':
      return SOLD_STATUSES.includes(q.status) ? 'complete' : 'not_started';
    case 'contract_signed':
      return (q.customer_signature_date || q.signed_contract_url) ? 'complete' : 'not_started';
    case 'materials_list_generated':
      return lineItems.length > 0 ? 'complete' : 'not_started';
    case 'rough_materials_reviewed': {
      const approved = roughLists.some((r: any) => r.status === 'approved') || !!mo?.rough_materials_approved_date;
      const exists = roughLists.length > 0;
      return approved ? 'complete' : exists ? 'in_progress' : 'not_started';
    }
    case 'finish_materials_reviewed': {
      const finishItems = lineItems.filter((m: any) => (m.material_type || 'Finished') === 'Finished');
      if (finishItems.length === 0) return 'not_started';
      const reviewed = finishItems.every((m: any) => m.unit_price > 0 || m.retail > 0 || m.total_allowance > 0);
      return reviewed ? 'complete' : 'in_progress';
    }
    case 'cost_variance_reviewed': {
      const needsReview = lineItems.some((m: any) => m.needs_review);
      return needsReview ? 'in_progress' : lineItems.length > 0 ? 'complete' : 'not_started';
    }
    case 'customer_supplied_identified':
      return lineItems.length > 0 ? 'complete' : 'not_started';
    case 'backordered_identified': {
      const hasBackorder = !!mo?.online_order_not_received_reason || lineItems.some((m: any) => m.source === 'Online' && m.online_order_status && m.online_order_status !== 'Delivered' && m.online_order_status !== 'N/A');
      return lineItems.some((m: any) => m.source === 'Online') ? (hasBackorder ? 'in_progress' : 'complete') : 'complete';
    }
    case 'vendor_assigned':
      return (mo?.vendor_name || lineItems.some((m: any) => m.vendor_name)) ? 'complete' : 'not_started';
    case 'po_drafted':
      return mo?.id ? 'complete' : 'not_started';
    case 'po_submitted':
      return (mo?.po_email_sent_date || mo?.final_order_sent_date || mo?.finished_vendor_order_date || mo?.rough_vendor_order_date) ? 'complete' : (mo?.id ? 'in_progress' : 'not_started');
    case 'approval_received': {
      if (!mo?.id) return 'not_started';
      if (mo.approval_status === 'approved') return 'complete';
      if (mo.approval_status === 'pending_approval') return 'waiting';
      if (mo.approval_status === 'rejected') return 'blocked';
      return 'complete';
    }
    case 'po_sent_to_vendor': {
      if (!mo?.id) return 'not_started';
      const poItems = lineItems.filter((m: any) => m.material);
      const sent = poItems.filter((m: any) => m.po_sent_date).length;
      if (mo.po_email_sent_date) return 'complete';
      if (poItems.length > 0 && sent === poItems.length) return 'complete';
      return sent > 0 ? 'in_progress' : 'not_started';
    }
    case 'vendor_confirmation_received':
      return mo?.order_confirmation_received_date ? 'complete' : 'not_started';
    case 'delivery_date_recorded':
      return mo?.delivery_date ? 'complete' : 'not_started';
    case 'invoice_receipt_attached':
      return (mo?.hd_order_attachments?.length > 0) ? 'complete' : 'not_started';
    case 'delivery_address_confirmed':
      return (q.customer_address || mo?.customer_address) ? 'complete' : 'not_started';
    case 'delivery_window_scheduled':
      return mo?.delivery_date ? 'complete' : 'not_started';
    case 'site_contact_confirmed':
      return (q.customer_phone || q.customer_email || mo?.customer_phone) ? 'complete' : 'not_started';
    case 'materials_received':
      if (mo?.materials_arrived_date) return 'complete';
      if (lineItems.length > 0 && lineItems.every((m: any) => m.received_on_site)) return 'complete';
      return (mo?.id || lineItems.length > 0) ? 'in_progress' : 'not_started';
    case 'shortages_damages_recorded': {
      const hasIssue = !!mo?.online_order_not_received_reason || returns.length > 0;
      return hasIssue ? 'complete' : (lineItems.length > 0 ? 'complete' : 'not_started');
    }
    case 'missing_item_followup': {
      if (mo?.credit_claim_status && mo.credit_claim_status !== 'Pending') return 'complete';
      if (mo?.credit_claim_status === 'Pending') return 'in_progress';
      return 'not_started';
    }
    case 'credits_returns_completed': {
      if (returns.length === 0) return 'complete';
      return returns.every((r: any) => r.status === 'Credited') ? 'complete' : 'in_progress';
    }
    case 'po_after_start': {
      const ds = getJobStartDate(q);
      if (!mo?.id || !ds) return 'complete';
      const created = (mo.created_date || mo.order_date || '').slice(0, 10);
      return created && created > ds ? 'blocked' : 'complete';
    }
    case 'po_over_budget': {
      if (!mo?.id) return 'complete';
      const budget = Number(q.material_total) || 0;
      if (budget === 0) return 'complete';
      return (Number(mo.total_amount) || 0) > budget * 1.1 ? 'blocked' : 'complete';
    }
    case 'po_over_threshold': {
      if (!mo?.id) return 'complete';
      return (Number(mo.total_amount) || 0) >= APPROVAL_THRESHOLD && mo.approval_status !== 'approved' ? 'blocked' : 'complete';
    }
    case 'duplicate_po':
      return mo?.duplicate_flag ? 'blocked' : 'complete';
    case 'materials_not_received_before_start': {
      const days = daysUntilStart(q);
      if (days === null || days > 0) return 'complete';
      const arrived = !!mo?.materials_arrived_date || (lineItems.length > 0 && lineItems.every((m: any) => m.received_on_site));
      return arrived ? 'complete' : 'blocked';
    }
    case 'required_info_missing': {
      const missing: string[] = [];
      if (!q.region) missing.push('territory');
      if (!q.project_manager_name) missing.push('PM');
      if (getAssignedContractors(q).length === 0) missing.push('contractor');
      if (!q.customer_signature_date && !q.signed_contract_url) missing.push('contract');
      return missing.length > 0 ? 'blocked' : 'complete';
    }
    case 'vendor_confirmation_overdue': {
      if (!mo?.id || mo?.order_confirmation_received_date) return 'complete';
      const dd = mo?.delivery_date;
      if (!dd) return 'complete';
      return dd <= todayStr() ? 'blocked' : 'complete';
    }
    default:
      return 'not_started';
  }
}

export interface AlertJob {
  quote: any;
  mo: any;
  startDate: string | null;
  daysUntilStart: number | null;
  readinessPct: number;
  readyForStart: boolean;
  incompleteCritical: { key: string; label: string; section: string }[];
  pendingApproval: boolean;
  materialsReceived: boolean;
  exceptions: number;
}

// Load all sold (non-cancelled) jobs, build per-job purchasing context, and
// return the derived AlertJob records used by the alert workflows.
export async function scanPurchasingJobs(base44: any): Promise<AlertJob[]> {
  const [quotes, orders, lineItems, roughLists, returns] = await Promise.all([
    base44.asServiceRole.entities.Quote.list('-created_date', 2000),
    base44.asServiceRole.entities.MaterialOrder.list('-created_date', 2000),
    base44.asServiceRole.entities.MaterialLineItem.list(null, 5000),
    base44.asServiceRole.entities.RoughMaterialList.list(null, 2000),
    base44.asServiceRole.entities.MaterialReturn.list(null, 2000),
  ]);

  const ordersByQuote: Record<string, any[]> = {};
  for (const o of orders) (ordersByQuote[o.quote_id] ||= []).push(o);
  const itemsByQuote: Record<string, any[]> = {};
  for (const i of lineItems) (itemsByQuote[i.quote_id] ||= []).push(i);
  const roughByQuote: Record<string, any[]> = {};
  for (const r of roughLists) (roughByQuote[r.quote_id] ||= []).push(r);

  const jobs: AlertJob[] = [];
  for (const q of quotes) {
    if (!SOLD_STATUSES.includes(q.status)) continue;
    const ds = getJobStartDate(q);
    if (!ds) continue;
    const orderList = ordersByQuote[q.id] || [];
    const primary = orderList[0];
    const ctx = {
      quote: q,
      mo: primary,
      lineItems: itemsByQuote[q.id] || [],
      roughLists: roughByQuote[q.id] || [],
      returns: returns.filter((r: any) => orderList.some((o: any) => o.id === r.material_order_id)),
    };

    const manual = primary?.purchasing_checklist || {};
    const items = CHECKLIST_ITEMS.map(def => {
      const derived = deriveItemStatus(def.key, ctx);
      const m = manual[def.key];
      return { ...def, status: m?.status || derived, exception: def.exception };
    });

    const counted = items.filter((i: any) => i.status !== 'n_a' && !i.exception);
    const completed = counted.filter((i: any) => i.status === 'complete').length;
    const total = counted.length || 1;
    const readinessPct = Math.round((completed / total) * 100);
    const blockingExceptions = items.filter((i: any) => i.exception && i.status === 'blocked');
    const readyForStart = readinessPct === 100 && blockingExceptions.length === 0;

    const incompleteCritical = items
      .filter((i: any) => !i.exception && i.status !== 'complete' && i.status !== 'n_a')
      .map((i: any) => ({ key: i.key, label: i.label, section: i.section }));

    const materialsReceived = !!primary?.materials_arrived_date ||
      (ctx.lineItems.length > 0 && ctx.lineItems.every((m: any) => m.received_on_site));

    jobs.push({
      quote: q,
      mo: primary,
      startDate: ds,
      daysUntilStart: daysUntilStart(q),
      readinessPct,
      readyForStart,
      incompleteCritical,
      pendingApproval: primary?.approval_status === 'pending_approval',
      materialsReceived,
      exceptions: blockingExceptions.length,
    });
  }
  return jobs;
}

// Resolve alert recipients for the given roles, applying the notification rule
// filter and adding the global CC list. Returns unique email addresses.
export async function getAlertRecipients(base44: any, ruleKey: string, roles: string[]): Promise<string[]> {
  const usersByRole = await Promise.all(roles.map((r) => base44.asServiceRole.entities.User.filter({ role: r })));
  const staff = usersByRole.flat();
  const eligible = await filterRecipientsByNotificationRule(base44, ruleKey, staff);
  const set = new Set<string>();
  for (const u of eligible) if (u.email) set.add(u.email);
  const cc = await getNotificationCCEmails(base44);
  for (const e of cc) set.add(e);
  return [...set];
}

// Send an alert email + in-app notification to each recipient. Returns count sent.
export async function sendAlertEmails(
  base44: any,
  recipients: string[],
  subject: string,
  htmlBody: string,
  notifMsg: string,
  notifType = 'po_message'
): Promise<number> {
  await Promise.all([
    ...recipients.map((u: string) =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u,
        type: notifType,
        message: notifMsg,
        read: false,
      })
    ),
    ...recipients.map((u: string) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: u,
        subject,
        body: htmlBody,
      })
    ),
  ]);
  return recipients.length;
}