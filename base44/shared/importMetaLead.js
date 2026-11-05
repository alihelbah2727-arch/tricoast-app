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
  const allowed = ['3PC Bathroom','4 Piece Bathroom','Powder Room','Basement Bath New Build','Full Kitchen Renovation','Home Renos','Miscellaneous Fees','Tub to Shower Conversion','Tile Install'];
  const renovation = str('renovation_type', 100);
  if (renovation && !allowed.includes(renovation)) return reply({ error: 'Map renovation_type to an OS catalog value', allowed }, 400);
  const submitted = str('submitted_at', 80);
  if (submitted && !Number.isFinite(Date.parse(submitted))) return reply({ error: 'Invalid submitted_at' }, 400);
  try {
    const base44 = client(req);
    const entities = base44.asServiceRole.entities;
    const bookingId = 'META:' + metaId;
    const existing = await entities.Lead.filter({ booking_id: bookingId }, '-created_date', 1);
    if (existing.length) return reply({ success: true, duplicate: true, lead_id: existing[0].id });
    const region = str('region', 100);
    const address = str('address');
    const city = str('city', 100);
    const postal = str('postal_code', 30);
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
      region, ...(renovation ? { renovation_type: renovation } : {}),
      ...(assignment.store_number ? { store_number: assignment.store_number, store_name: assignment.store_name || '' } : {}),
      status: 'New', source: 'Meta', notes,
      date_lead_captured: (submitted ? new Date(submitted) : new Date()).toISOString().slice(0, 10),
      assigned_to_email: assignment.rep_email || '', assigned_to_name: assignment.rep_name || '',
      ...(assignment.rep_email ? { assigned_at: new Date().toISOString() } : {}),
    });
    let notification = 'unassigned';
    if (assignment.rep_email) {
      try {
        await entities.Notification.create({ user_email: assignment.rep_email, type: 'comment',
          message: 'New Facebook lead assigned: ' + name, mentioned_by_name: 'Facebook lead import' });
        notification = 'sent';
      } catch { notification = 'failed'; console.error('meta-import notification failed', lead.id); }
    }
    console.info('meta-import created', lead.id);
    return reply({ success: true, duplicate: false, lead_id: lead.id, assigned: !!assignment.rep_email, notification }, 201);
  } catch { console.error('meta-import processing failed'); return reply({ error: 'Import failed; retry with the same meta_lead_id' }, 500); }
}