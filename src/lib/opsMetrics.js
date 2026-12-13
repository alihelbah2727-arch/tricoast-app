// New UI: "what needs attention" figures, worked out from the records in one place so the
// dashboard block, the Metrics page and the AI briefing all show the same numbers.
//
// The rules (agreed with the owner, 2026-12-12):
//   Late lead           still "New" more than LATE_LEAD_DAYS days after it came in, with no activity logged on it
//   Job past its start  sold, start date before today, and no scheduled task In progress or Completed
//   Delayed job         work has started, and a task is marked Delayed or is not Completed after its planned end date
//   Early / late finish every task Completed: the last planned end date against the day the last task was
//                       marked Completed. The app keeps no "finished on" date, so that day is the task's
//                       last change: an approximation.
import { format } from 'date-fns';

export const LATE_LEAD_DAYS = 2;
export const QUOTE_WAITING_DAYS = 14;

const DAY = 24 * 60 * 60 * 1000;
const dayOf = (v) => (v ? String(v).slice(0, 10) : '');
const num = (v) => Number(v) || 0;
const daysBetween = (fromDay, toDay) => Math.round((new Date(toDay + 'T00:00:00') - new Date(fromDay + 'T00:00:00')) / DAY);
export const todayStr = () => format(new Date(), 'yyyy-MM-dd');

/** Leads still New after LATE_LEAD_DAYS days with nothing logged on them, longest wait first. */
export function lateLeads(leads = [], activities = [], today = todayStr()) {
  const touched = new Set(activities.map((a) => a.lead_id).filter(Boolean));
  const rows = leads
    .filter((l) => l.status === 'New' && !touched.has(l.id))
    .map((l) => ({ id: l.id, name: l.customer_name || l.name || '', number: l.lead_number || '', type: l.lead_type || '', rep: l.assigned_to_name || l.assigned_to_email || '', region: l.region || '', since: dayOf(l.date_lead_captured || l.created_date) }))
    .filter((l) => l.since)
    .map((l) => ({ ...l, days: daysBetween(l.since, today) }))
    .filter((l) => l.days > LATE_LEAD_DAYS)
    .sort((a, b) => b.days - a.days);
  return { rows, count: rows.length, oldest: rows[0]?.days || 0, newLeads: leads.filter((l) => l.status === 'New').length };
}

const jobRow = (q) => ({ id: q.id, number: q.quote_number || '', name: q.customer_name || '', type: q.renovation_type || '', rep: q.sales_rep_name || '', region: q.region || '' });

/** Start dates, delays and finishes of sold jobs, from the jobs and their scheduled tasks. */
export function jobTiming(soldQuotes = [], tasks = [], alerts = [], issues = [], today = todayStr()) {
  const byQuote = new Map();
  tasks.forEach((t) => { if (!t.quote_id) return; (byQuote.get(t.quote_id) || byQuote.set(t.quote_id, []).get(t.quote_id)).push(t); });
  const pastStart = [], delayed = [], finishes = [];
  soldQuotes.forEach((q) => {
    const ts = byQuote.get(q.id) || [];
    const start = dayOf(q.job_start_date);
    const moving = ts.some((t) => t.status === 'In Progress' || t.status === 'Completed');
    const notStarted = q.status === 'Sold' && start && start < today && !moving;
    if (notStarted) pastStart.push({ ...jobRow(q), start, days: daysBetween(start, today) });

    const marked = ts.filter((t) => t.status === 'Delayed');
    const overrun = ts.filter((t) => t.status !== 'Completed' && t.status !== 'Delayed' && dayOf(t.end_date) && dayOf(t.end_date) < today);
    // a job that has not started at all is listed once, under past start, not again as delayed
    if (!notStarted && (marked.length || overrun.length)) {
      const worst = Math.max(0, ...[...marked, ...overrun].map((t) => (dayOf(t.end_date) ? daysBetween(dayOf(t.end_date), today) : 0)));
      delayed.push({ ...jobRow(q), tasks: [...marked, ...overrun].map((t) => t.name || t.trade || 'task').slice(0, 3).join(', '), why: marked.length ? 'marked Delayed' : 'past its planned end', days: worst });
    }

    if (ts.length && ts.every((t) => t.status === 'Completed')) {
      const planned = ts.map((t) => dayOf(t.baseline_end_date || t.end_date)).filter(Boolean).sort().pop();
      const done = ts.map((t) => dayOf(t.updated_date)).filter(Boolean).sort().pop();
      if (planned && done) finishes.push({ ...jobRow(q), planned, done, days: daysBetween(planned, done) });
    }
  });
  pastStart.sort((a, b) => b.days - a.days); delayed.sort((a, b) => b.days - a.days); finishes.sort((a, b) => b.days - a.days);
  const soldIds = new Set(soldQuotes.map((q) => q.id));
  const since = format(new Date(Date.now() - 30 * DAY), 'yyyy-MM-dd');
  const recentMoves = alerts.filter((a) => soldIds.has(a.quote_id) && dayOf(a.created_date) >= since);
  const openIssues = issues.filter((i) => i.status !== 'Resolved' && soldIds.has(i.quote_id));
  return {
    pastStart, delayed, finishes,
    early: finishes.filter((f) => f.days < 0).length, onTime: finishes.filter((f) => f.days === 0).length, late: finishes.filter((f) => f.days > 0).length,
    scheduledJobs: soldQuotes.filter((q) => dayOf(q.job_start_date)).length,
    reschedules: recentMoves.length, daysMoved: recentMoves.reduce((s, a) => s + Math.abs(num(a.days_moved)), 0),
    openIssues: openIssues.length, highIssues: openIssues.filter((i) => i.priority === 'High').length,
  };
}

/** Open quotes: how many, how much, and which have been with the customer the longest. */
export function quoteFigures(openQuotes = [], today = todayStr()) {
  const by = (s) => openQuotes.filter((q) => q.status === s);
  const value = (list) => list.reduce((sum, q) => sum + num(q.total), 0);
  const sent = by('Sent');
  const waiting = sent
    .map((q) => ({ ...jobRow(q), total: num(q.total), sent: dayOf(q.last_sent_at || q.contract_sent_date || q.quote_date || q.created_date) }))
    .filter((q) => q.sent)
    .map((q) => ({ ...q, days: daysBetween(q.sent, today) }))
    .filter((q) => q.days > QUOTE_WAITING_DAYS)
    .sort((a, b) => b.days - a.days);
  return {
    open: openQuotes.length, openValue: value(openQuotes),
    statuses: ['New', 'Pending', 'Sent'].map((s) => ({ name: s, count: by(s).length, value: value(by(s)) })),
    needApproval: openQuotes.filter((q) => q.approval_status === 'pending_approval').length,
    waiting, waitingValue: waiting.reduce((s, q) => s + q.total, 0),
  };
}

/** Payments and commission of sold jobs, from each job's payment record. */
export function moneyFigures(soldQuotes = [], reports = []) {
  const reportOf = new Map();
  reports.forEach((r) => { if (r.quote_id && !reportOf.has(r.quote_id)) reportOf.set(r.quote_id, r); });
  const pay = { verified: 0, verifiedCount: 0, toVerify: 0, toVerifyCount: 0, notReceived: 0, declined: 0, byStage: [1, 2, 3].map((n) => ({ n, verified: 0, toVerify: 0, notReceived: 0 })), toVerifyRows: [] };
  const com = { total: 0, paid: 0, billedNotPaid: 0, billedNotPaidCount: 0, jobsUnpaid: 0, rows: [] };
  soldQuotes.forEach((q) => {
    const r = reportOf.get(q.id);
    const commission = num(q.commission_amount);
    let paid = 0;
    [1, 2, 3].forEach((n) => {
      if (!r) return;
      const amount = num(r[`payment_${n}_amount`]);
      const stage = pay.byStage[n - 1];
      if (r[`payment_${n}_status`] === 'Declined') pay.declined += 1;
      if (r[`payment_${n}_verified`] === true) { pay.verified += amount; pay.verifiedCount += 1; stage.verified += amount; }
      else if (r[`payment_${n}_date`]) { pay.toVerify += amount; pay.toVerifyCount += 1; stage.toVerify += amount; pay.toVerifyRows.push({ ...jobRow(q), stage: `P${n}`, amount, received: dayOf(r[`payment_${n}_date`]) }); }
      else { pay.notReceived += amount; stage.notReceived += amount; }
      const paidN = num(r[`commission_paid_${n}`]);
      paid += paidN;
      if (r[`commission_billed_${n}`] === true && !paidN) { com.billedNotPaidCount += 1; }
    });
    com.total += commission; com.paid += paid;
    const owing = Math.max(0, commission - paid);
    if (commission > 0 && owing > 0.5 && q.consultant_paid !== true) { com.jobsUnpaid += 1; com.rows.push({ ...jobRow(q), commission, paid, owing }); }
  });
  pay.toVerifyRows.sort((a, b) => (a.received < b.received ? -1 : 1));
  com.rows.sort((a, b) => b.owing - a.owing);
  com.unpaid = Math.max(0, com.total - com.paid);
  return { pay, com };
}
