import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Fetch all pending log entries
    const pendingLogs = await base44.asServiceRole.entities.MaterialLineItemLog.filter({ email_pending: true });

    if (pendingLogs.length === 0) {
      return Response.json({ status: 'success', message: 'No pending material changes to summarize.' });
    }

    // Group by quote_id
    const byQuote = {};
    for (const log of pendingLogs) {
      if (!byQuote[log.quote_id]) byQuote[log.quote_id] = [];
      byQuote[log.quote_id].push(log);
    }

    // Fetch PO orderer recipients
    const recipients = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
    const emailTo = normalizeEmailList(recipients.map(u => u.email));

    if (emailTo.length === 0) {
      return Response.json({ status: 'skipped', message: 'No po_orderer recipients found.' });
    }

    const soldStatuses = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];
    let emailsSent = 0;

    for (const [quoteId, logs] of Object.entries(byQuote)) {
      const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      if (!quote || !soldStatuses.includes(quote.status)) {
        // Mark as sent anyway to avoid reprocessing
        await Promise.all(logs.map(l =>
          base44.asServiceRole.entities.MaterialLineItemLog.update(l.id, { email_pending: false, email_sent: true })
        ));
        continue;
      }

      const quoteNumber = quote.quote_number || quoteId;
      const customerName = quote.customer_name || '';

      // Build rows grouped by action
      const rowsHtml = logs.map((log, i) => {
        const actionColor = log.action === 'created' ? '#16a34a' : log.action === 'deleted' ? '#dc2626' : '#1B6CA8';
        const actionLabel = log.action === 'created' ? 'Added' : log.action === 'deleted' ? 'Removed' : 'Updated';
        const bgColor = i % 2 === 0 ? '#ffffff' : '#f9fafb';

        let changesHtml = '';
        if (log.changes) {
          try {
            const diffs = JSON.parse(log.changes);
            changesHtml = Object.entries(diffs).map(([field, { old: oldVal, new: newVal }]) =>
              `<div style="font-size:11px;color:#555;margin-top:2px;">
                <span style="color:#888;">${field}:</span>
                ${oldVal !== undefined && oldVal !== null && String(oldVal) !== '' ? `<span style="text-decoration:line-through;color:#aaa;margin-right:4px;">${oldVal}</span>` : ''}
                <span style="font-weight:600;">${newVal ?? '—'}</span>
              </div>`
            ).join('');
          } catch {}
        }

        return `
          <tr style="background:${bgColor};">
            <td style="padding:8px 12px;font-size:12px;font-weight:600;">${log.material_name}</td>
            <td style="padding:8px 12px;">
              <span style="background:${actionColor};color:white;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:700;">${actionLabel}</span>
            </td>
            <td style="padding:8px 12px;font-size:12px;color:#555;">
              ${log.description || ''}
              ${changesHtml}
            </td>
            <td style="padding:8px 12px;font-size:11px;color:#888;">${log.actor_name || log.actor_email || ''}</td>
          </tr>`;
      }).join('');

      const emailBody = `
        <div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;color:#1a1a1a;">
          <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
            <h2 style="color:white;margin:0;font-size:18px;">Material Changes Summary</h2>
            <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Sold Quote Digest — Tri Coast Renovations</p>
          </div>
          <div style="background:#f8f9fa;padding:14px 28px;border-bottom:1px solid #e5e7eb;">
            <span style="font-size:13px;color:#555;">Quote: <strong>${quoteNumber}</strong> — ${customerName}</span>
            <span style="margin-left:12px;background:#1B2A4A;color:white;padding:2px 10px;border-radius:12px;font-size:11px;">${logs.length} change${logs.length !== 1 ? 's' : ''}</span>
          </div>
          <div style="background:white;padding:20px 28px;">
            <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
              <thead>
                <tr style="background:#f1f5f9;">
                  <th style="padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#888;letter-spacing:0.5px;">Material</th>
                  <th style="padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#888;letter-spacing:0.5px;">Action</th>
                  <th style="padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#888;letter-spacing:0.5px;">Details</th>
                  <th style="padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#888;letter-spacing:0.5px;">By</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
          <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
            Tri Coast Renovations • Daily Material Changes Digest
          </div>
        </div>`;

      await Promise.all([
        ...emailTo.map(email =>
          base44.asServiceRole.integrations.Core.SendEmail({
            from_name: 'Tri Coast Renovations',
            to: email,
            subject: `[Material Changes] ${quoteNumber} — ${customerName} (${logs.length} update${logs.length !== 1 ? 's' : ''})`,
            body: emailBody,
          })
        ),
        ...logs.map(l =>
          base44.asServiceRole.entities.MaterialLineItemLog.update(l.id, { email_pending: false, email_sent: true })
        ),
      ]);

      emailsSent++;
    }

    return Response.json({ status: 'success', message: `Sent ${emailsSent} summary email(s) covering ${pendingLogs.length} change(s).` });

  } catch (error) {
    console.error('sendMaterialChangeSummary error:', error);
    return Response.json({ status: 'error', message: error.message }, { status: 500 });
  }
});