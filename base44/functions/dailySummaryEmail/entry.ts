import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { readAll } from '../../shared/readAll.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);

        // Only admin can trigger manually, but scheduled runs use service role
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayStr = today.toISOString().split('T')[0];

        // Fetch all admin users
        const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
        if (!admins || admins.length === 0) {
            return Response.json({ status: 'skipped', message: 'No admin users found.' });
        }

        const eligibleAdmins = await filterRecipientsByNotificationRule(base44, 'daily_summary', admins);
        if (eligibleAdmins.length === 0) {
            return Response.json({ status: 'skipped', message: 'Daily summary disabled by notification rules.' });
        }

        // Fetch pending custom line item approvals
        const pendingLines = await base44.asServiceRole.entities.ServiceLineItem.filter({
            is_custom: true,
            approval_status: 'Pending',
        });

        // Fetch all sold quotes + their reports to find overdue payments
        const soldQuotes = await base44.asServiceRole.entities.Quote.filter({});
        const filteredSold = soldQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');

        const { items: reports } = await readAll(base44.asServiceRole.entities.QuoteReport, {}); // L27: all schedules, not the newest 1,000
        const reportMap = {};
        reports.forEach(r => { reportMap[r.quote_id] = r; });

        // Build overdue payment rows
        const overdueRows = [];
        for (const q of filteredSold) {
            const r = reportMap[q.id];
            if (!r || !r.site_visit_date) continue;

            const siteVisit = new Date(r.site_visit_date);
            siteVisit.setHours(0, 0, 0, 0);
            const daysSince = Math.floor((today - siteVisit) / (1000 * 60 * 60 * 24));
            if (daysSince < 0) continue;

            const milestones = [
                { label: '1st Payment (40%)', amount: r.payment_1_amount, received: !!r.payment_1_date },
                { label: '2nd Payment (40%)', amount: r.payment_2_amount, received: !!r.payment_2_date },
                { label: '3rd Payment (20%)', amount: r.payment_3_amount, received: !!r.payment_3_date },
            ];

            for (const m of milestones) {
                if (m.amount > 0 && !m.received) {
                    overdueRows.push({
                        quoteNumber: q.quote_number || '—',
                        customerName: q.customer_name || '—',
                        salesRep: q.sales_rep_name || '—',
                        milestone: m.label,
                        amount: m.amount,
                        daysSince,
                    });
                }
            }
        }

        overdueRows.sort((a, b) => b.daysSince - a.daysSince);

        // Fetch sold quotes with active scheduling scope-change flags
        const scopeChangeRows = filteredSold.filter(q => q.scope_change_for_scheduling);

        // Fetch quote map for pending approvals
        const quoteIds = [...new Set(pendingLines.map(l => l.quote_id).filter(Boolean))];
        const quoteMap = {};
        for (const qid of quoteIds) {
            const q = await base44.asServiceRole.entities.Quote.get(qid);
            if (q) quoteMap[qid] = q;
        }

        // Build HTML email
        const formatCurrency = (n) => `$${(n || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        const pendingApprovalsSection = pendingLines.length === 0
            ? `<p style="color:#64748b;font-size:14px;">✅ No pending approvals.</p>`
            : `
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:8px;">
                <thead>
                    <tr style="background:#f1f5f9;">
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Line Item</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Customer</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Sales Rep</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:right;">Unit Price</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Quote #</th>
                    </tr>
                </thead>
                <tbody>
                    ${pendingLines.map(l => {
                        const q = quoteMap[l.quote_id] || {};
                        return `<tr>
                            <td style="padding:8px 12px;border:1px solid #e2e8f0;">${l.line_item_name || '—'}</td>
                            <td style="padding:8px 12px;border:1px solid #e2e8f0;">${q.customer_name || '—'}</td>
                            <td style="padding:8px 12px;border:1px solid #e2e8f0;">${q.sales_rep_name || l.created_by || '—'}</td>
                            <td style="padding:8px 12px;border:1px solid #e2e8f0;text-align:right;">${formatCurrency(l.unit_price)}</td>
                            <td style="padding:8px 12px;border:1px solid #e2e8f0;">${q.quote_number || '—'}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>`;

        const overdueSection = overdueRows.length === 0
            ? `<p style="color:#64748b;font-size:14px;">✅ No overdue payments.</p>`
            : `
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:8px;">
                <thead>
                    <tr style="background:#f1f5f9;">
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Quote #</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Customer</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Sales Rep</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Milestone</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:right;">Amount</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:center;">Days Since Site Visit</th>
                    </tr>
                </thead>
                <tbody>
                    ${overdueRows.map(row => `<tr>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-family:monospace;">${row.quoteNumber}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;">${row.customerName}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;">${row.salesRep}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;">${row.milestone}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;text-align:right;font-weight:600;">${formatCurrency(row.amount)}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;text-align:center;">
                            <span style="background:${row.daysSince === 0 ? '#fef3c7' : '#fee2e2'};color:${row.daysSince === 0 ? '#b45309' : '#b91c1c'};padding:2px 8px;border-radius:12px;font-size:12px;font-weight:600;">
                                ${row.daysSince === 0 ? 'Due Today' : `${row.daysSince}d overdue`}
                            </span>
                        </td>
                    </tr>`).join('')}
                </tbody>
            </table>`;

        const scopeChangeSection = scopeChangeRows.length === 0
            ? `<p style="color:#64748b;font-size:14px;">✅ No active scope changes.</p>`
            : `
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:8px;">
                <thead>
                    <tr style="background:#f1f5f9;">
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Quote #</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Customer</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Sales Rep</th>
                        <th style="padding:8px 12px;border:1px solid #e2e8f0;text-align:left;">Updated After Sold Notes</th>
                    </tr>
                </thead>
                <tbody>
                    ${scopeChangeRows.map(q => `<tr>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-family:monospace;">${q.quote_number || '—'}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;">${q.customer_name || '—'}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;">${q.sales_rep_name || '—'}</td>
                        <td style="padding:8px 12px;border:1px solid #e2e8f0;white-space:pre-wrap;max-width:320px;">${(q.scope_change_for_scheduling_note || q.after_sold_notes || '').slice(0, 300)}</td>
                    </tr>`).join('')}
                </tbody>
            </table>`;

        const totalOutstanding = overdueRows.reduce((s, r) => s + (r.amount || 0), 0);
        const dateLabel = today.toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

        const emailBody = `
<!DOCTYPE html>
<html>
<body style="font-family:Inter,sans-serif;background:#f8fafc;padding:24px;margin:0;">
  <div style="max-width:760px;margin:0 auto;background:white;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    
    <div style="background:#1e3a5f;padding:24px 32px;">
      <h1 style="color:white;margin:0;font-size:20px;">📊 Daily Operations Summary</h1>
      <p style="color:rgba(255,255,255,0.7);margin:6px 0 0;font-size:14px;">${dateLabel}</p>
    </div>

    <!-- KPI Strip -->
    <div style="display:flex;gap:0;border-bottom:1px solid #e2e8f0;">
      <div style="flex:1;padding:16px 24px;border-right:1px solid #e2e8f0;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:${pendingLines.length > 0 ? '#d97706' : '#10b981'};">${pendingLines.length}</div>
        <div style="font-size:12px;color:#64748b;margin-top:2px;">Pending Approvals</div>
      </div>
      <div style="flex:1;padding:16px 24px;border-right:1px solid #e2e8f0;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:${overdueRows.length > 0 ? '#dc2626' : '#10b981'};">${overdueRows.length}</div>
        <div style="font-size:12px;color:#64748b;margin-top:2px;">Overdue Milestones</div>
      </div>
      <div style="flex:1;padding:16px 24px;border-right:1px solid #e2e8f0;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:${scopeChangeRows.length > 0 ? '#be123c' : '#10b981'};">${scopeChangeRows.length}</div>
        <div style="font-size:12px;color:#64748b;margin-top:2px;">Scope Changes</div>
      </div>
      <div style="flex:1;padding:16px 24px;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:${totalOutstanding > 0 ? '#dc2626' : '#10b981'};">${formatCurrency(totalOutstanding)}</div>
        <div style="font-size:12px;color:#64748b;margin-top:2px;">Outstanding Balance</div>
      </div>
    </div>

    <div style="padding:32px;">

      <!-- Pending Approvals -->
      <h2 style="font-size:16px;color:#1e293b;margin:0 0 12px;display:flex;align-items:center;gap:8px;">
        🛡️ Pending Custom Line Approvals
        <span style="background:#fef3c7;color:#b45309;font-size:12px;font-weight:600;padding:2px 8px;border-radius:12px;">${pendingLines.length}</span>
      </h2>
      ${pendingApprovalsSection}

      <hr style="border:none;border-top:1px solid #e2e8f0;margin:28px 0;" />

      <!-- Overdue Payments -->
      <h2 style="font-size:16px;color:#1e293b;margin:0 0 12px;display:flex;align-items:center;gap:8px;">
        ⚠️ Overdue Payment Milestones
        <span style="background:#fee2e2;color:#b91c1c;font-size:12px;font-weight:600;padding:2px 8px;border-radius:12px;">${overdueRows.length}</span>
      </h2>
      ${overdueSection}

      <hr style="border:none;border-top:1px solid #e2e8f0;margin:28px 0;" />

      <!-- Scope Changes -->
      <h2 style="font-size:16px;color:#1e293b;margin:0 0 12px;display:flex;align-items:center;gap:8px;">
        📋 Scope Changes (After Sold Notes)
        <span style="background:#fce7f3;color:#be123c;font-size:12px;font-weight:600;padding:2px 8px;border-radius:12px;">${scopeChangeRows.length}</span>
      </h2>
      ${scopeChangeSection}

    </div>

    <div style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;">
      This is an automated daily summary from Tri Coast OS. Sent every morning at 8:00 AM.
    </div>
  </div>
</body>
</html>`;

        const resendKey = Deno.env.get('RESEND_API_KEY');
        const results = [];

        for (const admin of eligibleAdmins) {
            if (!admin.email) continue;
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${resendKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: 'Tri Coast OS <notifications@tricoastrenovations.ca>',
                    to: admin.email,
                    subject: `Daily Summary — ${pendingLines.length} Pending Approvals · ${overdueRows.length} Overdue Payments · ${todayStr}`,
                    html: emailBody,
                }),
            });
            results.push({ email: admin.email, status: res.status });
        }

        // Send to global CC emails
        const ccEmails = await getNotificationCCEmails(base44);
        for (const ccEmail of ccEmails) {
            if (!ccEmail) continue;
            const ccRes = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    from: 'Tri Coast OS <notifications@tricoastrenovations.ca>',
                    to: ccEmail,
                    subject: `[CC] Daily Summary — ${pendingLines.length} Pending Approvals · ${overdueRows.length} Overdue Payments · ${todayStr}`,
                    html: emailBody,
                }),
            });
            results.push({ email: ccEmail, status: ccRes.status, cc: true });
        }

        return Response.json({
            status: 'success',
            sent_to: results,
            pending_approvals: pendingLines.length,
            overdue_payments: overdueRows.length,
            scope_changes: scopeChangeRows.length,
        });

    } catch (error) {
        console.error('dailySummaryEmail error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});