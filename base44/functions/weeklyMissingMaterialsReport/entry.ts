import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);

        // Fetch all sold quotes that are NOT yet ready for scheduling
        const allQuotes = await base44.asServiceRole.entities.Quote.list('-created_date', 500);
        const soldQuotes = allQuotes.filter(q =>
            q.status === 'Sold' || q.status === 'Sold Paid in Full'
        );

        if (soldQuotes.length === 0) {
            return Response.json({ status: 'success', message: 'No sold quotes found.' });
        }

        // Fetch all material line items in one go
        const allMaterials = await base44.asServiceRole.entities.MaterialLineItem.list('-created_date', 5000);

        // Group by quote_id
        const materialsByQuote = {};
        allMaterials.forEach(m => {
            if (!materialsByQuote[m.quote_id]) materialsByQuote[m.quote_id] = [];
            materialsByQuote[m.quote_id].push(m);
        });

        // Find quotes with missing materials
        const problemQuotes = [];

        for (const quote of soldQuotes) {
            const mats = materialsByQuote[quote.id] || [];

            if (mats.length === 0) {
                problemQuotes.push({
                    quote,
                    issue: 'no_materials',
                    incompleteMaterials: [],
                });
                continue;
            }

            const incomplete = mats.filter(m =>
                !m.material || m.material.trim() === '' ||
                !m.sku || m.sku.trim() === '' ||
                !(m.unit_price > 0)
            ).map(m => {
                const missing = [];
                if (!m.material || m.material.trim() === '') missing.push('name');
                if (!m.sku || m.sku.trim() === '') missing.push('SKU');
                if (!(m.unit_price > 0)) missing.push('unit price');
                return { name: m.material || '(unnamed)', missing };
            });

            if (incomplete.length > 0) {
                problemQuotes.push({
                    quote,
                    issue: 'incomplete_materials',
                    incompleteMaterials: incomplete,
                });
            }
        }

        if (problemQuotes.length === 0) {
            return Response.json({ status: 'success', message: 'All sold quotes have complete material information.' });
        }

        // Build email HTML
        const reportDate = new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Toronto' });

        const quoteRows = problemQuotes.map(({ quote, issue, incompleteMaterials }) => {
            const issueCell = issue === 'no_materials'
                ? `<span style="color:#dc2626;font-weight:600;">No materials added</span>`
                : incompleteMaterials.map(m =>
                    `<div style="margin-bottom:2px;"><strong>${m.name}</strong>: missing ${m.missing.join(', ')}</div>`
                ).join('');

            return `
            <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:10px 12px;font-size:13px;font-family:monospace;color:#ea580c;">${quote.quote_number || '—'}</td>
                <td style="padding:10px 12px;font-size:13px;font-weight:600;">${quote.customer_name || '—'}</td>
                <td style="padding:10px 12px;font-size:13px;color:#64748b;">${quote.sales_rep_name || '—'}</td>
                <td style="padding:10px 12px;font-size:13px;color:#64748b;">${quote.renovation_type || '—'}</td>
                <td style="padding:10px 12px;font-size:13px;">${issueCell}</td>
            </tr>`;
        }).join('');

        const emailBody = `
<!DOCTYPE html>
<html>
<body style="font-family:Inter,sans-serif;background:#f8fafc;padding:24px;margin:0;">
  <div style="max-width:800px;margin:0 auto;background:white;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
    <div style="background:#1e3a5f;padding:24px 32px;">
      <h1 style="color:white;margin:0;font-size:20px;">⚠️ Weekly Materials Status Report</h1>
      <p style="color:rgba(255,255,255,0.7);margin:6px 0 0;font-size:14px;">${reportDate}</p>
    </div>
    <div style="padding:32px;">
      <p style="font-size:14px;color:#475569;margin-bottom:24px;">
        The following <strong>${problemQuotes.length} sold quote${problemQuotes.length > 1 ? 's' : ''}</strong> 
        ${problemQuotes.length > 1 ? 'are' : 'is'} missing material information and cannot be moved to scheduling.
      </p>

      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;border-bottom:2px solid #e2e8f0;">Quote #</th>
            <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;border-bottom:2px solid #e2e8f0;">Customer</th>
            <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;border-bottom:2px solid #e2e8f0;">Sales Rep</th>
            <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;border-bottom:2px solid #e2e8f0;">Renovation Type</th>
            <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;border-bottom:2px solid #e2e8f0;">Missing Info</th>
          </tr>
        </thead>
        <tbody>${quoteRows}</tbody>
      </table>
    </div>
    <div style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;">
      This report is sent automatically every Monday by Tri Coast OS.
    </div>
  </div>
</body>
</html>`;

        // Get all admin users and email them
        const allUsersForReport = await base44.asServiceRole.entities.User.list();
        const admins = allUsersForReport.filter(u => u.role === 'admin' || u.role === 'finance');

        if (!admins || admins.length === 0) {
            return Response.json({ status: 'success', message: 'Report generated but no admin/finance users found to notify.' });
        }

        const resendKey = Deno.env.get('RESEND_API_KEY');
        if (!resendKey) {
            return Response.json({ status: 'error', message: 'RESEND_API_KEY not set.' }, { status: 500 });
        }

        for (const admin of admins) {
            if (!admin.email) continue;
            await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${resendKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: 'Tri Coast OS <notifications@tricoastrenovations.ca>',
                    to: admin.email,
                    subject: `Weekly Materials Report — ${problemQuotes.length} Quote${problemQuotes.length > 1 ? 's' : ''} Missing Info`,
                    html: emailBody,
                }),
            });
        }

        return Response.json({
            status: 'success',
            message: `Report sent to ${admins.length} admin(s). ${problemQuotes.length} quotes with missing materials.`,
            problemQuoteCount: problemQuotes.length,
        });

    } catch (error) {
        console.error('weeklyMissingMaterialsReport error:', error);
        return Response.json({ status: 'error', message: error.message }, { status: 500 });
    }
});