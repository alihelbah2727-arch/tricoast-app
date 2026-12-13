import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const now = new Date();
    const cutoff48 = new Date(now.getTime() - 48 * HOUR);   // 48-hour threshold
    const cutoff3d = new Date(now.getTime() - 3 * DAY);      // 3-day threshold

    // New UI (test L24): a lead is untouched when nobody has CONTACTED the customer for 48 hours.
    // Saving the record does not count. Contact = a call, text or email logged on the lead;
    // with none, the clock runs from when the lead came in. Leads with no contact for more
    // than 30 days are left out, as on the Sales page (the app closes those by itself).
    const CONTACT = new Set(['phone_call', 'text', 'email']);
    const cutoff30d = new Date(now.getTime() - 30 * DAY);
    const openLeads = await base44.asServiceRole.entities.Lead.filter({
      status: { $nin: ['Lost', 'Sold', 'No Opportunity'] },
      assigned_to_email: { $exists: true, $ne: '' },
      created_date: { $lt: cutoff48.toISOString() },
    });
    const recentActivity = await base44.asServiceRole.entities.LeadActivity.filter(
      { created_date: { $gte: cutoff30d.toISOString() } }, '-created_date', 10000);
    const asDate = (v) => { const s = String(v || ''); return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z'); };
    const lastContact: Record<string, Date> = {};
    for (const a of recentActivity) {
      if (!a.lead_id || !CONTACT.has(a.type)) continue;
      const t = asDate(a.created_date);
      if (!lastContact[a.lead_id] || t > lastContact[a.lead_id]) lastContact[a.lead_id] = t;
    }
    const lastWorked = (l) => { const c = lastContact[l.id]; const born = asDate(l.created_date); return c && c > born ? c : born; };
    const eligible = openLeads.filter(l => { const t = lastWorked(l); return t < cutoff48 && t >= cutoff30d; });

    if (eligible.length === 0) {
      return Response.json({ message: 'No stale leads found', sent: 0 });
    }

    const repEmailSet = new Set(eligible.map(l => l.assigned_to_email).filter(Boolean));
    const candidateReps = repEmailSet.size > 0
      ? await base44.asServiceRole.entities.User.filter({ email: { $in: [...repEmailSet] } })
      : [];
    const eligibleReps = await filterRecipientsByNotificationRule(base44, 'stale_lad_reminder', candidateReps);
    const eligibleRepEmails = new Set(eligibleReps.map(u => u.email));

    // Two tiers: 48h (updated 48h–3d ago) and 3-day overdue (updated 3d+ ago)
    const tier1 = eligible.filter(l => lastWorked(l) >= cutoff3d);
    const tier2 = eligible.filter(l => lastWorked(l) < cutoff3d);

    const groupByRep = (list) => {
      const map = {};
      for (const lead of list) {
        const email = lead.assigned_to_email;
        if (!map[email]) map[email] = { name: lead.assigned_to_name || email, leads: [] };
        map[email].leads.push(lead);
      }
      return map;
    };

    const tier1ByRep = groupByRep(tier1);
    const tier2ByRep = groupByRep(tier2);

    let emailsSent = 0;

    const buildRows = (repLeads) => repLeads.map(lead => {
      const hoursSince = Math.max(1, Math.floor((now - lastWorked(lead)) / HOUR));
      const daysSince = Math.floor(hoursSince / 24);
      const ageLabel = daysSince >= 1 ? `${daysSince} day${daysSince !== 1 ? 's' : ''}` : `${hoursSince}h`;
      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 10px 12px; font-weight: 500;">${lead.customer_name}</td>
          <td style="padding: 10px 12px; color: #64748b;">${lead.renovation_type || '—'}</td>
          <td style="padding: 10px 12px; color: #64748b;">${lead.status}</td>
          <td style="padding: 10px 12px; color: #ef4444; font-weight: 600;">${ageLabel}</td>
        </tr>`;
    }).join('');

    const buildEmail = (heading, intro, repLeads) => `
      <div style="font-family: Inter, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; padding: 24px;">
        <div style="background: white; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <h2 style="margin: 0 0 8px; color: #1e293b; font-size: 20px;">${heading}</h2>
          <p style="margin: 0 0 24px; color: #64748b;">${intro}</p>
          <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <thead>
              <tr style="background: #f1f5f9;">
                <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Customer</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Renovation</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Status</th>
                <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Last Update</th>
              </tr>
            </thead>
            <tbody>${buildRows(repLeads)}</tbody>
          </table>
          <p style="margin: 24px 0 0; color: #94a3b8; font-size: 13px;">Log in to the Tri Coast app to update these leads and keep the pipeline moving.</p>
        </div>
      </div>`;

    const sendToRep = async (repEmail, subject, body) => {
      try {
        await base44.asServiceRole.integrations.Core.SendEmail({ to: repEmail, subject, body });
        emailsSent++;
      } catch (e) {}
    };

    // Tier 1: 48-hour reminder
    for (const [repEmail, { name, leads: repLeads }] of Object.entries(tier1ByRep)) {
      if (!eligibleRepEmails.has(repEmail)) continue;
      const body = buildEmail('Leads Needing Attention', `Hi ${name}, nobody has contacted these customers in 48+ hours (no call, text or email logged):`, repLeads);
      await sendToRep(repEmail, `⚠️ ${repLeads.length} Lead${repLeads.length !== 1 ? 's' : ''} Need${repLeads.length === 1 ? 's' : ''} Follow-Up (48h)`, body);
    }

    // Tier 2: 3-day overdue reminder
    for (const [repEmail, { name, leads: repLeads }] of Object.entries(tier2ByRep)) {
      if (!eligibleRepEmails.has(repEmail)) continue;
      const body = buildEmail('Leads Overdue for Follow-Up', `Hi ${name}, nobody has contacted these customers in 3+ days (no call, text or email logged):`, repLeads);
      await sendToRep(repEmail, `🚨 ${repLeads.length} Lead${repLeads.length !== 1 ? 's' : ''} Overdue (3+ days)`, body);
    }

    // Sales managers get a rollup of ALL stale leads — only on Monday (1) & Friday (5)
    const dow = now.getDay();
    let managersSent = 0;
    if (dow === 1 || dow === 5) {
      const managers = await base44.asServiceRole.entities.User.filter({
        role: { $in: ['sales_manager', 'admin'] },
        email: { $exists: true, $ne: '' },
      });
      const eligibleManagers = await filterRecipientsByNotificationRule(base44, 'stale_lad_reminder', managers);
      if (eligibleManagers.length > 0 && eligible.length > 0) {
        const mgrRows = eligible.map(lead => {
          const hoursSince = Math.max(1, Math.floor((now - lastWorked(lead)) / HOUR));
          const tier = lastWorked(lead) < cutoff3d ? '3d+' : '48h';
          return `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 10px 12px; font-weight: 500;">${lead.customer_name}</td>
              <td style="padding: 10px 12px; color: #64748b;">${lead.assigned_to_name || lead.assigned_to_email || '—'}</td>
              <td style="padding: 10px 12px; color: #64748b;">${lead.status}</td>
              <td style="padding: 10px 12px; color: #ef4444; font-weight: 600;">${hoursSince}h</td>
              <td style="padding: 10px 12px; color: #64748b;">${tier}</td>
            </tr>`;
        }).join('');

        const mgrBody = `
          <div style="font-family: Inter, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; padding: 24px;">
            <div style="background: white; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <h2 style="margin: 0 0 8px; color: #1e293b; font-size: 20px;">Stale Lead Rollup (${eligible.length})</h2>
              <p style="margin: 0 0 24px; color: #64748b;">The following leads haven't been updated in 48+ hours:</p>
              <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
                <thead>
                  <tr style="background: #f1f5f9;">
                    <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Customer</th>
                    <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Consultant</th>
                    <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Status</th>
                    <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Last Update</th>
                    <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Tier</th>
                  </tr>
                </thead>
                <tbody>${mgrRows}</tbody>
              </table>
              <p style="margin: 24px 0 0; color: #94a3b8; font-size: 13px;">Log in to the Tri Coast app to review consultant pipelines.</p>
            </div>
          </div>`;

        for (const mgr of eligibleManagers) {
          try {
            await base44.asServiceRole.integrations.Core.SendEmail({
              to: mgr.email,
              subject: `📋 Stale Lead Rollup: ${eligible.length} lead${eligible.length !== 1 ? 's' : ''} need follow-up`,
              body: mgrBody,
            });
            managersSent++;
          } catch (e) {}
        }
      }
    }

    return Response.json({
      message: `Reminders sent to ${emailsSent} rep(s)${managersSent > 0 ? ` and ${managersSent} manager(s)` : ''}`,
      sent: emailsSent,
      tier_48h: tier1.length,
      tier_3d: tier2.length,
      managers_sent: managersSent,
      stale_leads: eligible.length
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});