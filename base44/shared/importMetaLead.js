import { getLeadAssignmentWatchers } from './leadAssignmentWatchers.ts';
import { resolveLeadRegion } from './provinceRegion.ts';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// Concise assignment email whose first callout states the lead came from Meta,
// so the rep knows which channel the customer used before they call.
function metaAssignmentEmailHtml(lead) {
  const rows = [
    ['Customer', lead.customer_name],
    ['Lead number', lead.lead_number],
    ['Email', lead.email],
    ['Phone', lead.phone],
    ['Address', [lead.address, lead.city, lead.postal_code].filter(Boolean).join(', ')],
    ['Region', lead.region],
    ['Store', lead.store_number ? `#${lead.store_number}${lead.store_name ? ' ' + lead.store_name : ''}` : ''],
    ['Project', lead.renovation_type],
  ].filter(([, value]) => value);
  return `<p>Hi ${esc(lead.assigned_to_name || lead.assigned_to_email)},</p>
<p style="border-left:4px solid #4f46e5;background:#eef2ff;color:#312e81;padding:12px 16px;margin:0 0 16px;">
  <strong>Facebook / Instagram lead (Meta)</strong><br />
  This customer submitted a Meta lead form, not a Home Depot email. Please follow up as soon as possible.
</p>
<table style="border-collapse:collapse;width:100%;max-width:600px;">
${rows.map(([label, value]) => `  <tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;width:150px;">${esc(label)}</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${esc(value)}</td></tr>`).join('\n')}
</table>
<p style="margin-top:16px;">Please contact this customer to book their site visit.</p>
<p><a href="https://tricoast-os.com/leads?leadId=${lead.id}" style="display:inline-block;padding:10px 20px;background-color:#f35f20;color:#000000;text-decoration:none;border-radius:10px;font-weight:bold;">Open the lead in Tri Coast OS</a></p>
<p>— ${esc(lead.company || 'Tri Coast Renovations')}</p>`;
}

export async function importMetaLead(req, { key, client, assign }) {
  const reply = (body, status = 200) => Response.json(body, { status });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (!key) return reply({ error: 'Meta import key is not configured' }, 503);
  const supplied = req.headers.get('x-integration-key') || '';
  const a = new TextEncoder().encode(supplied), b = new TextEncoder().encode(key);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
  if (diff) return reply({ error: 'Unauthorized' }, 401);
  let data;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 32768) return reply({ error: 'Payload too large' }, 413);
    data = JSON.parse(raw);
  } catch { return reply({ error: 'Invalid JSON' }, 400); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reply({ error: 'Expected an object' }, 400);
  const str = (field, max = 500) => typeof data[field] === 'string' ? data[field].trim().slice(0, max) : '';
  const metaId = str('meta_lead_id', 100);
  const name = str('full_name', 200);
  const email = str('email', 254).toLowerCase(), phone = str('phone', 80);
  if (!/^[0-9]+$/.test(metaId) || !name || (!email && !phone))
    return reply({ error: 'Require meta_lead_id (digits as a string), full_name, and email or phone' }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: 'Invalid email' }, 400);
  // Meta lead forms only ever capture tub-to-shower conversions, so every Meta
  // lead is recognized as that one lead type regardless of what the form sent.
  const renovation = 'Tub to Shower Conversion';
  const submitted = str('submitted_at', 80);
  if (submitted && !Number.isFinite(Date.parse(submitted))) return reply({ error: 'Invalid submitted_at' }, 400);
  try {
    const base44 = client(req);
    const entities = base44.asServiceRole.entities;
    const bookingId = 'META:' + metaId;
    const existing = await entities.Lead.filter({ booking_id: bookingId }, '-created_date', 1);
    if (existing.length) return reply({ success: true, duplicate: true, lead_id: existing[0].id });
    const address = str('address');
    const city = str('city', 100);
    const postal = str('postal_code', 30);
    // Meta forms send the province as a code ("ON") or not at all. Normalise it
    // to the app's region names, and fall back to the postal code's province, so
    // the lead — and every quote made from it — carries a region the pickers
    // actually recognise instead of showing blank.
    const region = resolveLeadRegion(str('region', 100), postal);
    // Meta leads carry no store number — the assigned rep is the one covering the
    // Home Depot store nearest the lead's geocoded city/postal code.
    const assignment = await assign(base44, {
      renovation_type: renovation, region, address, city, postal_code: postal,
    });
    const result = await base44.asServiceRole.functions.invoke('generateLeadNumber', {});
    const leadNumber = result?.data?.lead_number || result?.lead_number || '';
    const metadata = {};
    for (const field of ['form_id','ad_id','campaign_id','campaign_name','submitted_at']) {
      const value = str(field, 300);
      if (value) metadata[field] = value;
    }
    const notes = [str('notes', 4000), 'Meta lead ID: ' + metaId, JSON.stringify(metadata),
      data.form_answers ? 'Form answers: ' + JSON.stringify(data.form_answers).slice(0, 8000) : ''].filter(Boolean).join('\n');
    const lead = await entities.Lead.create({
      booking_id: bookingId, lead_number: String(leadNumber), customer_name: name,
      email, phone, address, city, postal_code: postal,
      region, lead_type: renovation, renovation_type: renovation,
      ...(assignment.store_number ? { store_number: assignment.store_number, store_name: assignment.store_name || '' } : {}),
      status: 'New', source: 'Meta', notes,
      date_lead_captured: (submitted ? new Date(submitted) : new Date()).toISOString().slice(0, 10),
      assigned_to_email: assignment.rep_email || '', assigned_to_name: assignment.rep_name || '',
      ...(assignment.rep_email ? { assigned_at: new Date().toISOString() } : {}),
    });
    let notification = 'unassigned';
    let email_status = 'not_sent';
    if (assignment.rep_email) {
      try {
        await entities.Notification.create({ user_email: assignment.rep_email, type: 'comment',
          message: 'New Facebook lead assigned: ' + name, mentioned_by_name: 'Facebook lead import' });
        notification = 'sent';
      } catch { notification = 'failed'; console.error('meta-import notification failed', lead.id); }
      // Emails the assigned rep and, only once the send succeeds, records the
      // send time Lead Intake reads to show 'Sent' instead of 'Pending'.
      // A failed send never undoes the imported lead.
      try {
        const sent = await base44.asServiceRole.integrations.Core.SendEmail({
          to: assignment.rep_email,
          subject: `New Meta Lead Assigned: ${name}`,
          body: metaAssignmentEmailHtml(lead),
        });
        if (sent && sent.success === false) throw new Error(sent.reason || 'send refused');
        email_status = 'sent';
        // Copy anyone who watches this rep's leads of this type (e.g. Tamara on
        // Benny's Tile leads). A failed copy never undoes the assignment email.
        try {
          const watchers = getLeadAssignmentWatchers(assignment.rep_email, {
            city, region, address, store_name: assignment.store_name,
            renovation_type: renovation, lead_type: renovation,
          });
          for (const watcherEmail of watchers) {
            if (watcherEmail === assignment.rep_email.toLowerCase()) continue;
            await base44.asServiceRole.integrations.Core.SendEmail({
              to: watcherEmail,
              subject: `[CC] New Meta Lead Assigned: ${name}`,
              body: metaAssignmentEmailHtml(lead),
            });
          }
        } catch (watchErr) { console.error('meta-import watcher copy failed', lead.id, watchErr?.message); }
        try { await entities.Lead.update(lead.id, { assignment_email_sent_at: new Date().toISOString() }); }
        catch (err) { console.error('meta-import could not mark email sent', lead.id, err?.message); }
      } catch (err) { email_status = 'failed'; console.error('meta-import assignment email failed', lead.id, err?.message); }
    }
    console.info('meta-import created', lead.id);
    return reply({ success: true, duplicate: false, lead_id: lead.id, assigned: !!assignment.rep_email, notification, email_status }, 201);
  } catch { console.error('meta-import processing failed'); return reply({ error: 'Import failed; retry with the same meta_lead_id' }, 500); }
}