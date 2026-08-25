import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Allow scheduled (no user) or admin-triggered calls
    const user = await base44.auth.me().catch(() => null);
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Fetch data
    const [soldQuotes, restrictedInstallers, expiredCredentials, financeUsers] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500),
      base44.asServiceRole.entities.Installer.filter({ is_restricted: true }),
      base44.asServiceRole.entities.VendorCredential.filter({ status: 'Expired' }),
      base44.asServiceRole.entities.User.filter({ role: 'finance' }),
    ]);

    const activeQuotes = soldQuotes.filter(q => q.is_active !== false);
    const unsignedSold = activeQuotes.filter(q => !q.signed_contract_url && !q.customer_signature);
    const overdueQuotes = activeQuotes.filter(q => {
      if (!q.quote_date) return false;
      const daysSince = (Date.now() - new Date(q.quote_date).getTime()) / 86400000;
      return daysSince > 60;
    });
    const totalPipeline = activeQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
    const nonCompliant = restrictedInstallers.length + expiredCredentials.length;

    const eligibleFinanceUsers = await filterRecipientsByNotificationRule(base44, 'finance_weekly_digest', financeUsers);
    const recipientEmails = eligibleFinanceUsers.map(u => u.email).filter(Boolean);
    if (recipientEmails.length === 0) {
      return Response.json({ message: 'No finance users to notify (or finance_weekly_digest disabled by notification rules).' });
    }

    const formatCurrency = (n) => `$${n.toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

    const unsignedRows = unsignedSold.slice(0, 10).map(q => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;">${q.quote_number || '—'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;">${q.customer_name || '—'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;">${q.sales_rep_name || '—'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;">${formatCurrency(q.total || 0)}</td>
      </tr>`).join('');

    const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:Inter,sans-serif;background:#f8fafc;margin:0;padding:0;">
  <div style="max-width:620px;margin:32px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">
    <div style="background:#1e293b;padding:28px 32px;">
      <h1 style="color:#fff;margin:0;font-size:20px;font-weight:700;">Finance Weekly Digest</h1>
      <p style="color:#94a3b8;margin:4px 0 0;font-size:14px;">${new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
    </div>
    <div style="padding:28px 32px;">
      <h2 style="font-size:15px;font-weight:600;color:#0f172a;margin:0 0 16px;">Weekly Pulse</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:28px;">
        <div style="background:#f0fdf4;border-radius:10px;padding:16px;">
          <div style="font-size:22px;font-weight:700;color:#16a34a;">${formatCurrency(totalPipeline)}</div>
          <div style="font-size:13px;color:#15803d;margin-top:2px;">Active Sold Pipeline</div>
          <div style="font-size:12px;color:#4ade80;">${activeQuotes.length} sold jobs</div>
        </div>
        <div style="background:${unsignedSold.length > 0 ? '#fffbeb' : '#f0fdfa'};border-radius:10px;padding:16px;">
          <div style="font-size:22px;font-weight:700;color:${unsignedSold.length > 0 ? '#d97706' : '#0d9488'};">${unsignedSold.length}</div>
          <div style="font-size:13px;color:${unsignedSold.length > 0 ? '#b45309' : '#0f766e'};margin-top:2px;">Unsigned Contracts</div>
          <div style="font-size:12px;color:#94a3b8;">Sold jobs missing signature</div>
        </div>
        <div style="background:#fff1f2;border-radius:10px;padding:16px;">
          <div style="font-size:22px;font-weight:700;color:#e11d48;">${overdueQuotes.length}</div>
          <div style="font-size:13px;color:#be123c;margin-top:2px;">Overdue Jobs (&gt;60 days)</div>
          <div style="font-size:12px;color:#94a3b8;">Sold with no recent activity</div>
        </div>
        <div style="background:${nonCompliant > 0 ? '#fff1f2' : '#f8fafc'};border-radius:10px;padding:16px;">
          <div style="font-size:22px;font-weight:700;color:${nonCompliant > 0 ? '#e11d48' : '#64748b'};">${nonCompliant}</div>
          <div style="font-size:13px;color:${nonCompliant > 0 ? '#be123c' : '#475569'};margin-top:2px;">Non-Compliant Contractors</div>
          <div style="font-size:12px;color:#94a3b8;">Restricted or expired credentials</div>
        </div>
      </div>

      ${unsignedSold.length > 0 ? `
      <h2 style="font-size:15px;font-weight:600;color:#0f172a;margin:0 0 12px;">Unsigned Contracts (Top 10)</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:28px;">
        <thead>
          <tr style="background:#f8fafc;">
            <th style="padding:8px 12px;text-align:left;color:#64748b;font-weight:600;">Quote #</th>
            <th style="padding:8px 12px;text-align:left;color:#64748b;font-weight:600;">Customer</th>
            <th style="padding:8px 12px;text-align:left;color:#64748b;font-weight:600;">Sales Rep</th>
            <th style="padding:8px 12px;text-align:left;color:#64748b;font-weight:600;">Total</th>
          </tr>
        </thead>
        <tbody>${unsignedRows}</tbody>
      </table>` : ''}

      <p style="font-size:12px;color:#94a3b8;margin:24px 0 0;border-top:1px solid #f1f5f9;padding-top:16px;">
        This digest is automatically sent every Monday. Log in to the Finance Dashboard to take action.
      </p>
    </div>
  </div>
</body>
</html>`;

    const subject = `Finance Weekly Digest — ${new Date().toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}`;

    for (const email of recipientEmails) {
      await base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Finance Digest',
        to: email,
        subject,
        body: html,
      });
    }

    console.log(`Finance digest sent to: ${recipientEmails.join(', ')}`);
    return Response.json({ success: true, sent_to: recipientEmails });
  } catch (error) {
    console.error('financeWeeklyDigest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});