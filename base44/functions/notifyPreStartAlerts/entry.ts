import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

// Countdown checkpoints, descending. For each active job the daily run fires
// exactly one — the lowest checkpoint the job has reached but not yet been
// alerted for — so a job whose start date is set late never gets a burst of
// back-alerts, and a reliable daily run hits each checkpoint once.
const THRESHOLDS = [28, 21, 14, 10, 7, 5, 0];

function todayStr() {
  // Today's date in the scheduling team's timezone (America/Toronto)
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
}

function daysUntil(startDateStr) {
  if (!startDateStr) return null;
  const start = new Date(startDateStr + 'T12:00:00');
  const today = new Date(todayStr() + 'T12:00:00');
  return Math.round((start.getTime() - today.getTime()) / 86400000);
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

// Focused pre-start readiness for a single job. Returns { missing: [], pct }.
// Mirrors the hard preconditions in src/lib/schedulingReadiness.js isReadyToStart,
// recomputed server-side from live records so the alert reflects current state.
function computeReadiness(quote, report, materialItems, scheduleTasks, serviceItems) {
  const checks = [];
  const missing = [];
  const add = (ok, label) => { checks.push(ok ? 1 : 0); if (!ok && label) missing.push(label); };

  const tc = quote.trade_contractors || {};
  const onlineItems = (materialItems || []).filter(m => m.source === 'Online');

  add(!!quote.project_manager_name, 'Project manager not assigned');

  // Unassigned applicable trades
  const scopes = new Set();
  (serviceItems || []).forEach(s => (s.assigned_scopes || []).forEach(sc => scopes.add(sc)));
  Object.keys(tc).forEach(t => scopes.add(t));
  (scheduleTasks || []).forEach(t => scopes.add(t.trade));
  if (scopes.has('Labour')) scopes.add('General');
  const unassigned = [];
  scopes.forEach(sc => {
    if (sc === 'General') { if (!tc['General'] && !tc['Labour']) unassigned.push('General'); }
    else if (!tc[sc]) unassigned.push(sc);
  });
  add(unassigned.length === 0, `Unassigned trade(s): ${[...new Set(unassigned)].join(', ')}`);

  add(!!quote.contractor_acceptance_verified, 'Contractor acceptance not verified');
  add(!!quote.job_accepted_by_contractor, 'Contractor has not accepted the job');

  const hasTradeStart = Object.values(quote.trade_start_dates || {}).some(Boolean);
  add(hasTradeStart, 'Trade start dates not set');

  const allArrived = onlineItems.length === 0 || onlineItems.every(m => m.received_on_site);
  add(onlineItems.length === 0 || allArrived, `${onlineItems.filter(m => !m.received_on_site).length} online material(s) not arrived on site`);

  const allEta = onlineItems.length === 0 || onlineItems.every(m => !!m.eta);
  add(allEta, `ETA missing for ${onlineItems.filter(m => !m.eta).length} online material(s)`);

  add(quote.permit_enabled ? !!quote.permit_amount : true, 'Permit amount not set');

  add(!!quote.called_confirmed_start, 'Customer has not confirmed the start date');
  add(!quote.scope_change_for_scheduling, 'Scope changed after scheduling — re-coordinate with trades');
  add(!!(quote.signed_contract_url || quote.customer_signature_date), 'Signed contract missing');

  add(!!report?.payment_1_verified, 'Deposit (P1) not verified');
  add((quote.scope_sent_trades || []).length > 0, 'Scope of work not sent to any contractor');
  add((scheduleTasks || []).length > 0, 'Construction schedule not generated');

  const pct = checks.length ? Math.round((checks.reduce((a, b) => a + b, 0) / checks.length) * 100) : 0;
  return { missing, pct };
}

function severityLabel(daysU) {
  if (daysU <= 0) return { tag: 'STARTS TODAY', color: '#dc2626' };
  if (daysU <= 5) return { tag: 'URGENT', color: '#dc2626' };
  if (daysU <= 10) return { tag: 'CRITICAL', color: '#ea580c' };
  if (daysU <= 14) return { tag: 'HIGH', color: '#d97706' };
  return { tag: 'WATCH', color: '#2563eb' };
}

function buildEmail(quote, T, daysU, readiness, baseUrl) {
  const sev = severityLabel(daysU);
  const countdownWord = daysU <= 0 ? 'starts TODAY' : `starts in ${daysU} day${daysU === 1 ? '' : 's'}`;
  const checkpointWord = T === 0 ? 'start-day' : `${T}-day`;
  const subject = `${sev.tag}: ${quote.customer_name || '—'} (${quote.quote_number || quote.id}) ${countdownWord}`;
  const link = `${baseUrl}/scheduling`;
  const missingHtml = readiness.missing.length
    ? `<div style="margin:14px 0;border:1px solid #fecaca;background:#fef2f2;border-radius:6px;padding:12px 14px;">
         <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#b91c1c;text-transform:uppercase;letter-spacing:0.5px;">⚠ Blocking items (${readiness.missing.length})</p>
         <ul style="margin:0;padding-left:18px;font-size:13px;color:#7f1d1d;line-height:1.6;">${readiness.missing.map(m => `<li>${m}</li>`).join('')}</ul>
       </div>`
    : `<div style="margin:14px 0;border:1px solid #bbf7d0;background:#f0fdf4;border-radius:6px;padding:12px 14px;font-size:13px;color:#166534;">✅ All pre-start checks pass — this job is ready to start.</div>`;

  const body = `
  <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
    <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
      <h2 style="color:white;margin:0;font-size:18px;">Pre-Start Readiness Alert</h2>
      <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — scheduling countdown</p>
    </div>
    <div style="background:${sev.color};padding:12px 28px;">
      <p style="margin:0;color:white;font-size:14px;font-weight:700;">${sev.tag} — Job ${countdownWord} (${formatDate(quote.job_start_date)}) <span style="opacity:0.8;font-weight:400;">· ${checkpointWord} readiness checkpoint</span></p>
    </div>
    <div style="background:white;padding:20px 28px;">
      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;width:40%;">Quote</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${quote.quote_number || quote.id}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;">Customer</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_name || '—'}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;">Start date</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${formatDate(quote.job_start_date)}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;">Project manager</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.project_manager_name || '—'}</td></tr>
        <tr><td style="padding:8px 12px;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;">Readiness</td><td style="padding:8px 12px;font-weight:600;">${readiness.pct}%</td></tr>
      </table>
      ${missingHtml}
      <p style="margin-top:16px;font-size:13px;"><a href="${link}" style="color:#E8632C;">Open the Scheduling Hub to resolve →</a></p>
    </div>
    <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">Tri Coast Renovations • Automated Pre-Start Readiness Alert</div>
  </div>`;
  return { subject, body };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    let body = {};
    try { body = await req.json(); } catch {}
    const dryRun = !!body.dry_run;
    const baseUrl = (typeof process !== 'undefined' && process.env && process.env.APP_BASE_URL) || 'https://tricoast-os.base44.app';

    // Eligible jobs: sold, active, with a firm job_start_date
    const allSold = await base44.asServiceRole.entities.Quote.filter({
      status: { $in: ['Sold', 'Sold Paid in Full'] },
      is_active: true,
    });
    const eligible = allSold.filter(q => !!q.job_start_date);

    // Recipients: scheduling + admin + the job's PM
    const [schedUsers, adminUsers] = await Promise.all([
      base44.asServiceRole.entities.User.filter({ role: 'scheduling' }),
      base44.asServiceRole.entities.User.filter({ role: 'admin' }),
    ]);
    const baseRecipients = [...schedUsers, ...adminUsers].map(u => u.email).filter(Boolean);
    const recipientSet = new Set(baseRecipients);

    const results = [];
    for (const quote of eligible) {
      const dU = daysUntil(quote.job_start_date);
      if (dU === null || dU < 0) continue; // already started

      // Dedup via PreStartAlertLog for this quote
      const sentLogs = await base44.asServiceRole.entities.PreStartAlertLog.filter({ quote_id: quote.id });
      const sent = new Set(sentLogs.map(l => l.threshold_days));

      const candidates = THRESHOLDS.filter(T => dU <= T && !sent.has(T));
      if (candidates.length === 0) continue;
      const T = Math.min(...candidates);

      // Readiness
      const [report, materialItems, scheduleTasks, serviceItems] = await Promise.all([
        base44.asServiceRole.entities.QuoteReport.filter({ quote_id: quote.id }).then(r => r[0] || null),
        base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quote.id }),
        base44.asServiceRole.entities.ScheduleTask.filter({ quote_id: quote.id }),
        base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quote.id }),
      ]);
      const readiness = computeReadiness(quote, report, materialItems, scheduleTasks, serviceItems);

      // Recipients (add PM)
      const emails = new Set(recipientSet);
      if (quote.project_manager_email) emails.add(quote.project_manager_email);
      const eligibleRecipients = await filterRecipientsByNotificationRule(base44, 'pre_start_alert', [...emails].map(e => ({ email: e })));

      results.push({
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        days_until: dU,
        threshold: T,
        readiness_pct: readiness.pct,
        missing: readiness.missing,
        recipients: eligibleRecipients.map(u => u.email),
      });

      if (dryRun) continue;

      if (eligibleRecipients.length === 0) continue;

      const { subject, body: emailBody } = buildEmail(quote, T, dU, readiness, baseUrl);
      const noteMsg = `${severityLabel(dU).tag}: ${quote.customer_name || '—'} (${quote.quote_number || quote.id}) ${dU <= 0 ? 'starts TODAY' : `starts in ${dU} day${dU === 1 ? '' : 's'}`} (${T === 0 ? 'start-day' : T + '-day'} checkpoint) — readiness ${readiness.pct}%${readiness.missing.length ? ` — missing: ${readiness.missing.join(', ')}` : ''}`;

      await Promise.all([
        ...eligibleRecipients.map(u =>
          base44.asServiceRole.integrations.Core.SendEmail({
            from_name: 'Tri Coast Renovations',
            to: u.email,
            subject,
            body: emailBody,
          })
        ),
        ...eligibleRecipients.map(u =>
          base44.asServiceRole.entities.Notification.create({
            user_email: u.email,
            quote_id: quote.id,
            quote_number: quote.quote_number,
            type: 'scheduling',
            message: noteMsg,
            read: false,
          })
        ),
        base44.asServiceRole.entities.PreStartAlertLog.create({
          quote_id: quote.id,
          quote_number: quote.quote_number,
          customer_name: quote.customer_name,
          job_start_date: quote.job_start_date,
          threshold_days: T,
          days_until: dU,
          readiness_pct: readiness.pct,
          missing_items: readiness.missing.join(', '),
          recipients: eligibleRecipients.map(u => u.email).join(', '),
          sent_at: new Date().toISOString(),
        }),
      ]);
    }

    return Response.json({
      success: true,
      dry_run: dryRun,
      evaluated: eligible.length,
      alerts: results,
      alert_count: results.length,
    });
  } catch (error) {
    console.error('[notifyPreStartAlerts] error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});