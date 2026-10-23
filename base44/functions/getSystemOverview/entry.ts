import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Whole-system operational overview for the Database Backup dashboard briefing.
 * Admin-only. Returns concise counts and recency signals across the key Tri Coast OS
 * areas (sales/leads, quotes/contracts, scheduling, purchasing/materials, finance,
 * QA, backups/recovery, automations/alerts) so an administrator can see at a glance
 * what is healthy and what needs attention. Uses count()/aggregate() server-side —
 * never loads full record sets — and batches reads in groups of 6 to stay within the
 * platform's concurrent-call budget. Every query is individually guarded so one failed
 * read produces a warning instead of failing the whole briefing.
 */
function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

function dayKey(value) {
  if (!value) return '';
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch (e) {
    return '';
  }
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole.entities;
    const warnings = [];
    const notDeleted = { is_deleted: { $ne: true } };

    const counters = [];
    const add = (key, fn) => counters.push({ key, fn });

    // --- Sales & Leads ---
    const LEAD_STATUSES = ['New', 'In Progress', 'Pending', 'On Hold', 'Sold', 'Lost', 'No Opportunity'];
    LEAD_STATUSES.forEach((status) => add('lead_' + status, () => svc.Lead.count({ status })));
    add('lead_total', () => svc.Lead.count({}));

    // --- Quotes & Contracts ---
    const QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];
    QUOTE_STATUSES.forEach((status) =>
      add('quote_' + status, () => svc.Quote.count({ status, ...notDeleted }))
    );
    add('quote_total', () => svc.Quote.count(notDeleted));
    add('quote_pending_approval', () => svc.Quote.count({ approval_status: 'pending_approval', ...notDeleted }));
    add('quote_approval_rejected', () => svc.Quote.count({ approval_status: 'rejected', ...notDeleted }));

    // --- Scheduling ---
    add('sched_missing_start', () =>
      svc.Quote.count({ status: { $in: ['Sold', 'Sold Paid in Full'] }, job_start_date: { $exists: false }, ...notDeleted })
    );
    add('sched_not_ready', () =>
      svc.Quote.count({ status: { $in: ['Sold', 'Sold Paid in Full'] }, scheduling_ready: false, ...notDeleted })
    );
    add('sched_scope_change', () => svc.Quote.count({ scope_change_for_scheduling: true, ...notDeleted }));

    // --- Purchasing & Materials ---
    add('po_incomplete', () => svc.MaterialOrder.count({ status: 'Incomplete' }));
    add('po_complete', () => svc.MaterialOrder.count({ status: 'Complete' }));
    add('po_total', () => svc.MaterialOrder.count({}));
    add('material_request_open', () => svc.MaterialRequest.count({ status: { $in: ['pending', 'submitted', 'in_review'] } }));

    // --- Finance ---
    add('finance_sold_outstanding', () => svc.Quote.count({ status: 'Sold', ...notDeleted }));
    add('finance_paid_in_full', () => svc.Quote.count({ status: 'Sold Paid in Full', ...notDeleted }));
    add('finance_consultant_unpaid', () => svc.Quote.count({ consultant_paid: { $ne: true }, status: { $in: ['Sold', 'Sold Paid in Full'] }, ...notDeleted }));

    // --- QA ---
    const OPEN_BUG_STATUSES = ['Open', 'Triaged', 'In Progress', 'Ready for Retest', 'Reopened', 'Blocked'];
    add('qa_bug_open', () => svc.QABug.count({ status: { $in: OPEN_BUG_STATUSES }, ...notDeleted }));
    add('qa_bug_critical', () => svc.QABug.count({ severity: 'Critical', status: { $in: OPEN_BUG_STATUSES }, ...notDeleted }));
    add('qa_bug_high', () => svc.QABug.count({ severity: 'High', status: { $in: OPEN_BUG_STATUSES }, ...notDeleted }));
    add('qa_bug_ready_retest', () => svc.QABug.count({ status: 'Ready for Retest', ...notDeleted }));
    add('qa_tests_total', () => svc.QATestCase.count({ archived: { $ne: true } }));

    // --- Backups & Recovery ---
    add('backup_runs_total', () => svc.BackupRun.count({}));
    add('backup_runs_partial', () => svc.BackupRun.count({ status: 'partial' }));
    add('backup_runs_failed', () => svc.BackupRun.count({ status: 'failed' }));
    add('recovery_tests_total', () => svc.RecoveryTest.count({}));
    add('recovery_tests_failed', () => svc.RecoveryTest.count({ status: 'failed' }));
    add('restore_drills_total', () => svc.RestoreDrill.count({}));

    // --- Automations & Alerts ---
    add('scheduled_email_pending', () => svc.ScheduledEmail.count({ status: 'pending' }));
    add('scheduled_email_failed', () => svc.ScheduledEmail.count({ status: 'failed' }));
    add('escalation_open', () => svc.Escalation.count({ status: { $in: ['Open', 'In Progress'] } }));
    add('job_issue_open', () => svc.JobIssue.count({ status: { $in: ['Open', 'In Progress'] } }));
    add('support_ticket_open', () => svc.SupportTicket.count({ status: { $in: ['open', 'in_progress'] } }));

    const counts = {};
    for (let i = 0; i < counters.length; i += 6) {
      const slice = counters.slice(i, i + 6);
      const settled = await Promise.all(
        slice.map(async (task) => {
          try {
            return await task.fn();
          } catch (error) {
            warnings.push(task.key + ': ' + (error && error.message ? error.message : 'count failed'));
            return 0;
          }
        })
      );
      slice.forEach((task, index) => {
        counts[task.key] = settled[index] || 0;
      });
    }

    // Recent records for recency signals (small pages).
    const recentPages = await Promise.allSettled([
      svc.BackupRun.filter({}, { sort: '-created_date', limit: 1 }),
      svc.BackupPolicy.filter({}, { sort: '-created_date', limit: 1 }),
      svc.RecoveryTest.filter({}, { sort: '-created_date', limit: 1 }),
      svc.RestoreDrill.filter({}, { sort: '-created_date', limit: 1 }),
      svc.BackupAuditLog.filter({ severity: { $in: ['warning', 'error'] } }, { sort: '-created_date', limit: 5 }),
      svc.EmailLog.filter({ status: 'failed' }, { sort: '-created_date', limit: 5 }),
      svc.QABug.filter({ status: { $in: OPEN_BUG_STATUSES }, ...notDeleted }, { sort: '-created_date', limit: 5 }),
    ]);

    const latestRun = (recentPages[0].status === 'fulfilled' ? pageItems(recentPages[0].value) : [])[0] || null;
    const policy = (recentPages[1].status === 'fulfilled' ? pageItems(recentPages[1].value) : [])[0] || null;
    const latestRecovery = (recentPages[2].status === 'fulfilled' ? pageItems(recentPages[2].value) : [])[0] || null;
    const latestDrill = (recentPages[3].status === 'fulfilled' ? pageItems(recentPages[3].value) : [])[0] || null;
    const recentAuditWarnings = recentPages[4].status === 'fulfilled' ? pageItems(recentPages[4].value) : [];
    const recentFailedEmails = recentPages[5].status === 'fulfilled' ? pageItems(recentPages[5].value) : [];
    const recentOpenBugs = recentPages[6].status === 'fulfilled' ? pageItems(recentPages[6].value) : [];

    const now = Date.now();
    function ageDays(value) {
      if (!value) return null;
      const t = new Date(value).getTime();
      if (!t || isNaN(t)) return null;
      return Math.round((now - t) / 86400000);
    }

    const lastSuccessAt = policy?.last_success_at || '';
    const lastSuccessAgeDays = ageDays(lastSuccessAt);

    // Backup health: green if last success within 2 days; amber if within 7; red otherwise or null.
    let backupHealth = 'unknown';
    if (lastSuccessAgeDays !== null) {
      if (lastSuccessAgeDays <= 2) backupHealth = 'healthy';
      else if (lastSuccessAgeDays <= 7) backupHealth = 'warning';
      else backupHealth = 'critical';
    }

    return Response.json({
      generated_at: new Date().toISOString(),
      areas: {
        sales_leads: {
          total: counts.lead_total,
          new: counts.lead_New,
          in_progress: counts['lead_In Progress'],
          pending: counts.lead_Pending,
          on_hold: counts['lead_On Hold'],
          sold: counts.lead_Sold,
          lost: counts.lead_Lost,
          no_opportunity: counts['lead_No Opportunity'],
        },
        quotes_contracts: {
          total: counts.quote_total,
          new: counts.quote_New,
          pending: counts.quote_Pending,
          sent: counts.quote_Sent,
          sold: counts.quote_Sold,
          sold_paid_in_full: counts['quote_Sold Paid in Full'],
          merged: counts.quote_Merged,
          cancelled: counts.quote_Cancelled,
          pending_approval: counts.quote_pending_approval,
          approval_rejected: counts.quote_approval_rejected,
        },
        scheduling: {
          missing_start_date: counts.sched_missing_start,
          not_ready: counts.sched_not_ready,
          scope_change_flagged: counts.sched_scope_change,
        },
        purchasing_materials: {
          po_total: counts.po_total,
          po_incomplete: counts.po_incomplete,
          po_complete: counts.po_complete,
          material_requests_open: counts.material_request_open,
        },
        finance: {
          sold_outstanding: counts.finance_sold_outstanding,
          paid_in_full: counts.finance_paid_in_full,
          consultant_unpaid: counts.finance_consultant_unpaid,
        },
        qa: {
          bug_open: counts.qa_bug_open,
          bug_critical: counts.qa_bug_critical,
          bug_high: counts.qa_bug_high,
          bug_ready_retest: counts.qa_bug_ready_retest,
          tests_total: counts.qa_tests_total,
        },
        backups_recovery: {
          last_success_at: lastSuccessAt,
          last_success_age_days: lastSuccessAgeDays,
          health: backupHealth,
          runs_total: counts.backup_runs_total,
          runs_partial: counts.backup_runs_partial,
          runs_failed: counts.backup_runs_failed,
          latest_run_status: latestRun?.status || '',
          latest_run_at: latestRun?.started_at || latestRun?.created_date || '',
          latest_run_verified: !!latestRun?.verified,
          recovery_tests_total: counts.recovery_tests_total,
          recovery_tests_failed: counts.recovery_tests_failed,
          latest_recovery_status: latestRecovery?.status || '',
          latest_recovery_at: latestRecovery?.tested_at || '',
          restore_drills_total: counts.restore_drills_total,
          latest_drill_status: latestDrill?.status || '',
          latest_drill_at: latestDrill?.executed_at || '',
        },
        automations_alerts: {
          scheduled_email_pending: counts.scheduled_email_pending,
          scheduled_email_failed: counts.scheduled_email_failed,
          escalation_open: counts.escalation_open,
          job_issue_open: counts.job_issue_open,
          support_ticket_open: counts.support_ticket_open,
          recent_audit_warnings: recentAuditWarnings.map((log) => ({
            at: log.at,
            event: log.event,
            severity: log.severity,
            message: log.message,
          })),
          recent_failed_emails: recentFailedEmails.map((log) => ({
            at: log.sent_at || log.created_date,
            type: log.type,
            recipient: log.recipient_email,
            error: log.error_details,
          })),
          recent_open_bugs: recentOpenBugs.map((bug) => ({
            id: bug.bug_id,
            title: bug.title,
            severity: bug.severity,
            status: bug.status,
            module: bug.module,
            created_date: bug.created_date,
          })),
        },
      },
      warnings,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}