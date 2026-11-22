import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { getSettings } from '../../shared/aiCalling.ts';

/**
 * Returns a report of leads that came through intake but were NOT called by
 * the AI agent, with the specific reason for each (missing phone, do-not-call,
 * store not enabled, no consultant, enqueue failure / rate limit, routing
 * exception, call attempts failed, or queued waiting).
 *
 * Payload: { days?: number }  (default 14)
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'data_admin' && user.role !== 'sales_manager') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const days = Number(body.days) || 14;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const cutoffIso = cutoff.toISOString();

    // 1. Recent leads in eligible statuses (New / Pending).
    const leadRes = await base44.asServiceRole.entities.Lead.filter(
      { status: { $in: ['New', 'Pending'] }, created_date: { $gte: cutoffIso } },
      { sort: '-created_date', limit: 200 },
    );
    const leads = leadRes.items || leadRes;
    const leadIds = leads.map((l: any) => l.id);

    // 2. AICallQueue rows for these leads (batch by lead_id $in).
    const queueMap: Record<string, any[]> = {};
    if (leadIds.length) {
      const qRes = await base44.asServiceRole.entities.AICallQueue.filter(
        { lead_id: { $in: leadIds } },
        { limit: 500 },
      );
      const qRows: any[] = qRes.items || qRes;
      for (const q of qRows) {
        (queueMap[q.lead_id] ||= []).push(q);
      }
    }

    // 3. AICallLog entries for these leads (batch by lead_id $in).
    const callLogMap: Record<string, any[]> = {};
    if (leadIds.length) {
      const cRes = await base44.asServiceRole.entities.AICallLog.filter(
        { lead_id: { $in: leadIds } },
        { limit: 500 },
      );
      const cRows: any[] = cRes.items || cRes;
      for (const c of cRows) {
        (callLogMap[c.lead_id] ||= []).push(c);
      }
    }

    // 4. Settings (store allow-list, global toggle).
    const settings = await getSettings(base44);

    const SUCCESSFUL_OUTCOMES = ['Hot Lead', 'Qualified', 'Nurture'];
    const TERMINAL_QUEUE = ['completed', 'cancelled', 'do_not_call'];

    const report: any[] = [];
    for (const lead of leads) {
      const queueRows = queueMap[lead.id] || [];
      const callLogs = callLogMap[lead.id] || [];
      const activeQueue = queueRows.find((q) => !TERMINAL_QUEUE.includes(q.status));

      // Was the lead successfully called? Skip if so.
      const successfulCall = callLogs.find(
        (c) => c.call_status === 'answered' || c.call_status === 'transferred' ||
               SUCCESSFUL_OUTCOMES.includes(c.qualification_outcome),
      );
      if (successfulCall) continue;
      if (lead.ai_qualified_at) continue;

      // Determine the reason this lead was not called.
      let reason = '';
      let reasonCategory = '';
      let canEnqueue = false;

      if (!lead.phone) {
        reason = 'Missing phone number';
        reasonCategory = 'no_phone';
      } else if (lead.ai_do_not_call) {
        reason = 'Marked Do Not Call';
        reasonCategory = 'do_not_call';
      } else if (settings.store_filter_enabled) {
        const allowed: string[] = settings.allowed_store_numbers || [];
        const store = String(lead.store_number || '').trim();
        if (!store || !allowed.includes(store)) {
          reason = 'Store not enabled for AI calling';
          reasonCategory = 'store_not_enabled';
        }
      }

      if (!reason) {
        // Lead passes basic eligibility — the gap is in enqueue/calling.
        if (!lead.assigned_to_email) {
          reason = 'No consultant assigned';
          reasonCategory = 'no_consultant';
        } else if (activeQueue?.status === 'routing_exception') {
          reason = 'Routing exception — no consultant available';
          reasonCategory = 'routing_exception';
        } else if (callLogs.length > 0) {
          const last = callLogs[callLogs.length - 1];
          reason = `Call attempts failed (${callLogs.length} attempt${callLogs.length !== 1 ? 's' : ''}, last: ${last.call_status || 'unknown'})`;
          reasonCategory = 'call_attempts_failed';
        } else if (activeQueue) {
          reason = `Queued, waiting to be called (${activeQueue.status})`;
          reasonCategory = 'queued_waiting';
        } else {
          reason = 'Auto-enqueue failed (likely rate limit or workflow error)';
          reasonCategory = 'enqueue_failed';
          canEnqueue = true;
        }
      }

      report.push({
        lead_id: lead.id,
        lead_number: lead.lead_number,
        booking_id: lead.booking_id,
        customer_name: lead.customer_name,
        phone: lead.phone,
        email: lead.email,
        lead_type: lead.lead_type,
        renovation_type: lead.renovation_type,
        store_number: lead.store_number,
        region: lead.region,
        status: lead.status,
        assigned_to_email: lead.assigned_to_email,
        assigned_to_name: lead.assigned_to_name,
        created_date: lead.created_date,
        reason,
        reason_category: reasonCategory,
        can_enqueue: canEnqueue,
        queue_status: activeQueue?.status || null,
        call_attempts: callLogs.length,
      });
    }

    // Summary counts by reason category.
    const summary: Record<string, number> = {};
    for (const r of report) {
      summary[r.reason_category] = (summary[r.reason_category] || 0) + 1;
    }

    return Response.json({
      report,
      summary,
      total: report.length,
      settings: {
        automatic_calling_enabled: settings.automatic_calling_enabled,
        store_filter_enabled: settings.store_filter_enabled,
        allowed_store_numbers: settings.allowed_store_numbers,
      },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}