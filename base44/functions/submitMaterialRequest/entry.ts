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
    const { quote_id, material_name, quantity, qty_unit, needed_by_date, notes } = body;

    if (!quote_id || !material_name || !String(material_name).trim()) {
      return Response.json({ error: 'quote_id and material_name are required' }, { status: 400 });
    }

    const qty = Number(quantity) || 1;
    const unit = ['Each', 'FT', 'SQFT'].includes(qty_unit) ? qty_unit : 'Each';

    const quote = await withRetry(() => base44.asServiceRole.entities.Quote.get(quote_id));
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const quoteNumber = quote.quote_number || quote_id;
    const customerName = quote.customer_name || '';

    // Find or create a MaterialOrder for this job so the requested line has a home.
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

    // Auto-convert: create a MaterialLineItem on the job's order, flagged as PM-requested.
    const descParts = ['PM-requested material'];
    if (notes && String(notes).trim()) descParts.push(String(notes).trim());
    if (needed_by_date) descParts.push(`Needed by ${needed_by_date}`);

    const lineItem = await withRetry(() =>
      base44.asServiceRole.entities.MaterialLineItem.create({
        quote_id,
        material_order_id: materialOrder.id,
        material: String(material_name).trim(),
        quantity: qty,
        qty_unit: unit,
        description: descParts.join(' — '),
        source: 'N/A',
      })
    );

    // Create the MaterialRequest record, linked to the line item + order.
    const request = await withRetry(() =>
      base44.asServiceRole.entities.MaterialRequest.create({
        quote_id,
        quote_number: quoteNumber,
        customer_name: customerName,
        requested_by_email: user.email,
        requested_by_name: user.full_name || user.email,
        material_name: String(material_name).trim(),
        quantity: qty,
        qty_unit: unit,
        needed_by_date: needed_by_date || null,
        notes: notes || '',
        status: 'pending',
        material_line_item_id: lineItem.id,
        material_order_id: materialOrder.id,
      })
    );

    // Notify purchasing (po_orderer) — in-app + email.
    const recipients = await withRetry(() => base44.asServiceRole.entities.User.filter({ role: 'po_orderer' }));
    const inAppMessage = `PM ${user.full_name || user.email} requested "${String(material_name).trim()}" (×${qty} ${unit}) for job ${quoteNumber} (${customerName})${needed_by_date ? `, needed by ${needed_by_date}` : ''}`;

    await Promise.all(
      (recipients || []).map(u =>
        withRetry(() =>
          base44.asServiceRole.entities.Notification.create({
            user_email: u.email,
            type: 'po_message',
            message: inAppMessage,
            quote_id,
            quote_number: quoteNumber,
            line_item_name: String(material_name).trim(),
            read: false,
          })
        ).catch(() => {})
      )
    );

    const subject = `[Material Request] Job ${quoteNumber} — ${customerName || 'New job'}`;
    const htmlBody = buildEmail({
      pmName: user.full_name || user.email,
      quoteNumber,
      customerName,
      material: String(material_name).trim(),
      qty,
      unit,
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
      message: 'Material request submitted and purchasing notified.',
      request,
      material_order_id: materialOrder.id,
      line_item_id: lineItem.id,
    });
  } catch (error) {
    console.error('submitMaterialRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

function buildEmail({ pmName, quoteNumber, customerName, material, qty, unit, neededBy, notes, renovationType, address }) {
  const rows = [
    ['Job', quoteNumber || '—'],
    ['Customer', customerName || '—'],
    ['Renovation Type', renovationType || '—'],
    ['Address', address || '—'],
    ['Requested By', pmName || '—'],
    ['Material', material || '—'],
    ['Quantity', `${qty} ${unit}`],
    ['Needed By', neededBy || '—'],
  ];
  if (notes) rows.push(['Notes', notes]);

  return `<div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
  <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
    <h2 style="color:white;margin:0;font-size:18px;">Material Request — Purchasing Action Needed</h2>
    <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Project Manager Request</p>
  </div>
  <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
    <p style="margin:0 0 16px;font-size:14px;color:#374151;">A project manager requested a material for a job. A line item has been added to the job's material order for your review.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
      ${rows.map((r, i) => `<tr style="${i % 2 ? 'background:#f9fafb;' : ''}"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">${r[0]}</td><td style="padding:8px 12px;">${r[1]}</td></tr>`).join('')}
    </table>
    <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.base44.app/material-orders" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Material Orders →</a></p>
  </div>
  <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">Tri Coast Renovations • Automated Notification</div>
</div>`;
}