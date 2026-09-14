import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

// Retry transient rate-limit errors so bursts don't fail the request.
async function withRetry(fn, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === attempts - 1) throw e;
      const msg = (e?.message || '').toLowerCase();
      if (msg.includes('rate limit') || msg.includes('429') || msg.includes('too many requests')) {
        await new Promise(r => setTimeout(r, 200 * Math.pow(2, i)));
        continue;
      }
      throw e;
    }
  }
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { quote_id, needed_by_date, notes } = body;

    // Support both a `materials` array (multi) and a single `material_name` (legacy).
    let materials = Array.isArray(body.materials) && body.materials.length
      ? body.materials
      : (body.material_name ? [{ material_name: body.material_name, quantity: body.quantity, qty_unit: body.qty_unit }] : []);

    if (!quote_id || materials.length === 0 || !materials.every(m => m.material_name && String(m.material_name).trim())) {
      return Response.json({ error: 'quote_id and at least one material_name are required' }, { status: 400 });
    }

    // Normalize each entry.
    materials = materials.map(m => ({
      material_name: String(m.material_name).trim(),
      quantity: Number(m.quantity) || 1,
      qty_unit: ['Each', 'FT', 'SQFT'].includes(m.qty_unit) ? m.qty_unit : 'Each',
    }));

    const quote = await withRetry(() => base44.asServiceRole.entities.Quote.get(quote_id));
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const quoteNumber = quote.quote_number || quote_id;
    const customerName = quote.customer_name || '';

    // Find or create a MaterialOrder for this job so the requested lines have a home.
    let materialOrder = null;
    const existing = await withRetry(() => base44.asServiceRole.entities.MaterialOrder.filter({ quote_id }));
    if (existing && existing.length) materialOrder = existing[0];

    if (!materialOrder) {
      materialOrder = await withRetry(() =>
        base44.asServiceRole.entities.MaterialOrder.create({
          order_number: quoteNumber,
          quote_id,
          customer_name: customerName,
          customer_email: quote.customer_email || '',
          customer_phone: quote.customer_phone || '',
          customer_address: quote.customer_address || '',
          lead_id: quote.lead_id || null,
          status: 'Incomplete',
          po_status: 'Pending',
          order_date: new Date().toISOString().slice(0, 10),
        })
      );
    }

    // Auto-convert: create a MaterialLineItem + MaterialRequest per entry.
    const createdRequests = [];
    const createdLineItems = [];
    const descParts = ['PM-requested material'];
    if (notes && String(notes).trim()) descParts.push(String(notes).trim());
    if (needed_by_date) descParts.push(`Needed by ${needed_by_date}`);

    for (const m of materials) {
      const lineItem = await withRetry(() =>
        base44.asServiceRole.entities.MaterialLineItem.create({
          quote_id,
          material_order_id: materialOrder.id,
          material: m.material_name,
          quantity: m.quantity,
          qty_unit: m.qty_unit,
          description: descParts.join(' — '),
          source: 'N/A',
        })
      );
      createdLineItems.push(lineItem);

      const request = await withRetry(() =>
        base44.asServiceRole.entities.MaterialRequest.create({
          quote_id,
          quote_number: quoteNumber,
          customer_name: customerName,
          requested_by_email: user.email,
          requested_by_name: user.full_name || user.email,
          material_name: m.material_name,
          quantity: m.quantity,
          qty_unit: m.qty_unit,
          needed_by_date: needed_by_date || null,
          notes: notes || '',
          status: 'pending',
          material_line_item_id: lineItem.id,
          material_order_id: materialOrder.id,
        })
      );
      createdRequests.push(request);
    }

    // Notify purchasing (po_orderer) — in-app + email.
    const recipients = await withRetry(() => base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }));
    const summaryList = materials.map(m => `"${m.material_name}" (×${m.quantity} ${m.qty_unit})`).join(', ');
    const inAppMessage = `PM ${user.full_name || user.email} requested ${materials.length} material${materials.length > 1 ? 's' : ''} for job ${quoteNumber} (${customerName}): ${summaryList}${needed_by_date ? `, needed by ${needed_by_date}` : ''}`;

    await Promise.all(
      (recipients || []).map(u =>
        withRetry(() =>
          base44.asServiceRole.entities.Notification.create({
            user_email: u.email,
            type: 'po_message',
            message: inAppMessage,
            quote_id,
            quote_number: quoteNumber,
            line_item_name: materials.map(m => m.material_name).join(', '),
            read: false,
          })
        ).catch(() => {})
      )
    );

    const subject = `[Material Request${materials.length > 1 ? 's' : ''}] Job ${quoteNumber} — ${customerName || 'New job'}`;
    const htmlBody = buildEmail({
      pmName: user.full_name || user.email,
      quoteNumber,
      customerName,
      materials,
      neededBy: needed_by_date || null,
      notes: notes || '',
      renovationType: quote.renovation_type || '',
      address: quote.customer_address || '',
    });

    await Promise.all(
      (recipients || []).map(u =>
        withRetry(() =>
          base44.asServiceRole.integrations.Core.SendEmail({
            from_name: 'Tri Coast Renovations',
            to: u.email,
            subject,
            body: htmlBody,
          })
        ).catch(() => {})
      )
    );

    // CC configured purchasing/admin recipients.
    const ccEmails = await getNotificationCCEmails(base44);
    await Promise.all(
      (ccEmails || []).map(email =>
        withRetry(() =>
          base44.asServiceRole.integrations.Core.SendEmail({
            from_name: 'Tri Coast Renovations',
            to: email,
            subject: `[CC] ${subject}`,
            body: `<p>${inAppMessage}</p>${htmlBody}`,
          })
        ).catch(() => {})
      )
    );

    return Response.json({
      status: 'success',
      message: `${createdRequests.length} material request${createdRequests.length > 1 ? 's' : ''} submitted and purchasing notified.`,
      requests: createdRequests,
      material_order_id: materialOrder.id,
      line_item_ids: createdLineItems.map(li => li.id),
    });
  } catch (error) {
    console.error('submitMaterialRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

function buildEmail({ pmName, quoteNumber, customerName, materials, neededBy, notes, renovationType, address }) {
  const baseRows = [
    ['Job', quoteNumber || '—'],
    ['Customer', customerName || '—'],
    ['Renovation Type', renovationType || '—'],
    ['Address', address || '—'],
    ['Requested By', pmName || '—'],
    ['Needed By', neededBy || '—'],
  ];
  if (notes) baseRows.push(['Notes', notes]);

  const materialRowsHtml = materials.map((m, i) =>
    `<tr style="${i % 2 ? 'background:#f9fafb;' : ''}"><td style="padding:8px 12px;color:#1f2937;font-weight:500;">${m.material_name}</td><td style="padding:8px 12px;color:#374151;">${m.quantity} ${m.qty_unit}</td></tr>`
  ).join('');

  return `<div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
  <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
    <h2 style="color:white;margin:0;font-size:18px;">Material Request${materials.length > 1 ? 's' : ''} — Purchasing Action Needed</h2>
    <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Project Manager Request</p>
  </div>
  <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
    <p style="margin:0 0 16px;font-size:14px;color:#374151;">A project manager requested ${materials.length} material${materials.length > 1 ? 's' : ''} for a job. A line item has been added to the job's material order for each material for your review.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;margin-bottom:16px;">
      ${baseRows.map((r, i) => `<tr style="${i % 2 ? 'background:#f9fafb;' : ''}"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">${r[0]}</td><td style="padding:8px 12px;">${r[1]}</td></tr>`).join('')}
    </table>
    <p style="margin:0 0 8px;font-size:13px;font-weight:600;color:#1B2A4A;">Requested Materials</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
      <tr style="background:#1B2A4A;color:white;"><td style="padding:8px 12px;font-weight:600;">Material</td><td style="padding:8px 12px;font-weight:600;">Quantity</td></tr>
      ${materialRowsHtml}
    </table>
    <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.base44.app/material-orders" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Material Orders →</a></p>
  </div>
  <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">Tri Coast Renovations • Automated Notification</div>
</div>`;
}