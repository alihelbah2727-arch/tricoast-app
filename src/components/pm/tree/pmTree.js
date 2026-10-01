// Pure derivation helpers for the Project Manager job-tree hub.
// Reuses the generic start-week / territory / days-until-start derivations
// from purchasingChecklist so the tree groups jobs consistently with Purchasing.

import {
  getStartWeek, getJobTerritory, daysUntilStart, START_WEEK_TREE, NEXT_6_WEEKS,
} from '@/lib/purchasingChecklist';

// PM stages, ordered earliest → latest in the project lifecycle.
export const PM_STAGES = ['Not Started', 'Upcoming', 'Active', 'Complete'];

const extractDate = (v) => (v && typeof v === 'object' ? v.date : v);

const safeDate = (raw) => {
  const s = extractDate(raw);
  if (!s) return null;
  try {
    const d = new Date(typeof s === 'string' && !s.includes('T') ? s + 'T12:00:00' : s);
    return isNaN(d.getTime()) ? null : d;
  } catch { return null; }
};

export function getEarliestTradeStart(q) {
  const dates = Object.values(q.trade_start_dates || {})
    .map(extractDate).filter(Boolean).map(safeDate).filter(Boolean);
  return dates.length ? dates.sort((a, b) => a - b)[0] : null;
}

export function getPMStage(q, report, materials) {
  const hasContract = !!(q.customer_signature || q.signed_contract_url || q.customer_signature_date);
  const hasSchedule = q.trade_start_dates && Object.keys(q.trade_start_dates).length > 0;
  const earliest = getEarliestTradeStart(q);
  const isComplete = q.status === 'Sold Paid in Full' || !!report?.payment_3_verified;
  if (isComplete) return 'Complete';
  if (earliest && earliest <= new Date()) return 'Active';
  if (hasSchedule) return 'Upcoming';
  return 'Not Started';
}

export function getProgressPct(q, materials, report) {
  const hasContract = !!(q.customer_signature || q.signed_contract_url);
  const onlineMats = (materials || []).filter(m => m.source === 'Online');
  const materialsReady = onlineMats.length === 0
    ? hasContract
    : onlineMats.every(m => m.online_order_status === 'Delivered' || m.received_on_site);
  const hasSchedule = q.trade_start_dates && Object.keys(q.trade_start_dates).length > 0;
  const p2Paid = !!report?.payment_2_verified;
  const complete = q.status === 'Sold Paid in Full' || !!report?.payment_3_verified;
  const stages = [hasContract, materialsReady, hasSchedule, p2Paid, complete];
  return Math.round(stages.filter(Boolean).length / stages.length * 100);
}

// Rolled-up badges for a tree node (matches the shape PurchasingTree expects).
export function countBadge(jobs) {
  return {
    total: jobs.length,
    requiringAction: jobs.filter(j => !j.readyForStart).length,
    overdueTasks: jobs.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart).length,
    pendingApprovals: jobs.reduce((s, j) => s + (j.pendingApprovals || 0), 0),
    unassignedTrades: jobs.reduce((s, j) => s + (j.unassignedTrades || 0), 0),
    complete: jobs.filter(j => j.readyForStart).length,
    // PM: readyForStart === stage 'Complete' (P3-verified / Sold Paid in Full),
    // so every ready job is truly finished — no separate "scheduled" band.
    completed: jobs.filter(j => j.readyForStart).length,
    scheduled: 0,
  };
}

export function parseNodeKey(key) {
  const parts = key.split('|');
  const stage = parts[0].replace(/^s:/, '');
  const week = parts.find(p => p.startsWith('w:'))?.slice(2);
  const terr = parts.find(p => p.startsWith('t:'))?.slice(2);
  return { stage, week, terr };
}

export {
  getStartWeek, getJobTerritory, daysUntilStart, START_WEEK_TREE, NEXT_6_WEEKS,
};