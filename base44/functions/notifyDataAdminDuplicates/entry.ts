import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// --- duplicate detection (mirrors the client-side DuplicatesReview rules) ---
const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const tokenSet = (s) => new Set(norm(s).split(' ').filter(Boolean));
const similarity = (a, b) => {
  const ta = tokenSet(a), tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  ta.forEach(t => { if (tb.has(t)) inter++; });
  return inter / (ta.size + tb.size - inter);
};

function findDuplicateGroups(leads) {
  const groups = [];
  const visited = new Set();
  const byBooking = new Map();
  const byEmail = new Map();
  const byPhone = new Map();

  leads.forEach((l) => {
    if (l.booking_id) {
      const k = l.booking_id.trim();
      if (!byBooking.has(k)) byBooking.set(k, []);
      byBooking.get(k).push(l);
    }
    if (l.email) {
      const k = norm(l.email);
      if (!byEmail.has(k)) byEmail.set(k, []);
      byEmail.get(k).push(l);
    }
    if (l.phone) {
      const digits = String(l.phone).replace(/\D/g, '').slice(-10);
      if (digits.length >= 7) {
        if (!byPhone.has(digits)) byPhone.set(digits, []);
        byPhone.get(digits).push(l);
      }
    }
  });

  const addGroup = (key, reason, members) => {
    const ids = new Set(members.map((m) => m.id));
    if ([...ids].every((id) => visited.has(id))) return;
    groups.push({ id: key, reason, leads: members });
    ids.forEach((id) => visited.add(id));
  };

  byBooking.forEach((members, k) => addGroup(`booking:${k}`, 'Booking ID', members));
  byEmail.forEach((members, k) => addGroup(`email:${k}`, 'Email', members));
  byPhone.forEach((members, k) => addGroup(`phone:${k}`, 'Phone', members));

  const unvisited = leads.filter((l) => !visited.has(l.id) && l.customer_name);
  for (let i = 0; i < unvisited.length; i++) {
    for (let j = i + 1; j < unvisited.length; j++) {
      const a = unvisited[i], b = unvisited[j];
      if (a.parent_lead_id === b.id || b.parent_lead_id === a.id) continue;
      const nameSim = similarity(a.customer_name, b.customer_name);
      const addrSim = similarity(a.address, b.address);
      if (nameSim >= 0.7 && addrSim >= 0.5) {
        const key = `near:${[a.id, b.id].sort().join('|')}`;
        groups.push({ id: key, reason: 'Name + Address near-match', leads: [a, b] });
        visited.add(a.id); visited.add(b.id);
      }
    }
  }
  return groups;
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    const leads = await base44.asServiceRole.entities.Lead.list('-updated_date', 2000);
    const groups = findDuplicateGroups(leads);

    if (groups.length === 0) {
      return Response.json({ message: 'No duplicate groups found.', count: 0 });
    }

    const allUsers = await base44.asServiceRole.entities.User.list();
    // Data_Admin only — never consultants / sales reps
    const dataAdmins = allUsers.filter((u) => u.role === 'data_admin' && u.email);

    if (dataAdmins.length === 0) {
      return Response.json({ message: 'No data_admin users to notify.', groups: groups.length });
    }

    const totalLeads = groups.reduce((n, g) => n + g.leads.length, 0);

    const groupBlocks = groups.slice(0, 25).map((g) => {
      const rows = g.leads.map((l) => `
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 8px 12px; font-size: 13px;">${l.customer_name || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${l.lead_number || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${l.email || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${l.phone || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${l.address || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${l.booking_id || '—'}</td>
        </tr>`).join('');
      return `
        <div style="margin-bottom: 14px; border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden;">
          <div style="background: #f3f4f6; padding: 8px 12px; font-size: 12px; font-weight: 600; color: #374151;">
            ${g.reason} · ${g.leads.length} leads
          </div>
          <table style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr style="background: #fafafa;">
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Customer</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Lead #</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Email</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Phone</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Address</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Booking ID</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    }).join('');

    const emailBody = `
      <div style="font-family: Arial, sans-serif; max-width: 720px; color: #111;">
        <div style="background: #1B2A4A; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 18px;">🔁 Duplicate Lead Review</h2>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.8;">
            ${groups.length} potential duplicate group${groups.length > 1 ? 's' : ''} involving ${totalLeads} lead${totalLeads > 1 ? 's' : ''} detected.
          </p>
        </div>
        <div style="padding: 16px 0;">
          ${groupBlocks}
        </div>
        <p style="font-size: 12px; color: #9ca3af; margin-top: 16px; text-align: center;">
          Review and resolve duplicates in the Lead Automation page · Tri Coast OS · ${new Date().toLocaleDateString('en-CA', { dateStyle: 'long' })}
        </p>
      </div>`;

    const subject = `🔁 ${groups.length} Duplicate Lead Group${groups.length > 1 ? 's' : ''} Need Review`;

    await Promise.all(dataAdmins.map((u) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        to: u.email,
        subject,
        body: emailBody,
      })
    ));

    return Response.json({
      message: `Notified ${dataAdmins.length} data_admin user(s) about ${groups.length} duplicate group(s).`,
      group_count: groups.length,
      data_admins_notified: dataAdmins.map((u) => u.email),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}