/**
 * POST /api/v1/home-depot/leads/status
 * Interface: MI_LeadStatusSAM_oa_OB (Inbound)
 *
 * Receives XML lead status updates from Home Depot,
 * matches existing Lead records, and updates status + history.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import {
  parseXml, validateApiKey, checkRateLimit, getSourceIp, getIdempotencyKey,
  safeGet, buildStatusAck, buildErrorAck
} from '../../shared/hdXmlUtils.ts';

const INTERFACE = 'MI_LeadStatusSAM_oa_OB';

// Map HD status codes to Compass OS lead statuses
const STATUS_MAP: Record<string, string> = {
  'NEW': 'New',
  'INPROGRESS': 'In Progress',
  'IN_PROGRESS': 'In Progress',
  'ONHOLD': 'On Hold',
  'ON_HOLD': 'On Hold',
  'PENDING': 'Pending',
  'LOST': 'Lost',
  'SOLD': 'Sold',
  'CLOSED': 'Sold',
  'CANCELLED': 'No Opportunity',
  'CANCELED': 'No Opportunity',
  'NO_OPPORTUNITY': 'No Opportunity',
};

function mapStatus(raw: string): string {
  return STATUS_MAP[raw?.trim().toUpperCase()] || raw?.trim() || 'In Progress';
}

Deno.serve(async (req) => {
  const startMs = Date.now();
  const base44 = createClientFromRequest(req);
  const sourceIp = getSourceIp(req);
  let logId: string | null = null;
  let rawXml = '';

  if (req.method !== 'POST') {
    return new Response(buildErrorAck(INTERFACE, 'Method not allowed'), {
      status: 405, headers: { 'Content-Type': 'application/xml' }
    });
  }

  const auth = validateApiKey(req);
  if (!auth.ok) {
    console.error(`[${INTERFACE}] Auth failed from ${sourceIp}: ${auth.error}`);
    return new Response(buildErrorAck(INTERFACE, auth.error!), {
      status: 401, headers: { 'Content-Type': 'application/xml' }
    });
  }

  const rateCheck = checkRateLimit(sourceIp);
  if (!rateCheck.ok) {
    return new Response(buildErrorAck(INTERFACE, rateCheck.error!), {
      status: 429, headers: { 'Content-Type': 'application/xml' }
    });
  }

  try {
    rawXml = await req.text();
    if (!rawXml?.trim()) throw new Error('Empty request body');

    let parsed: any;
    try {
      parsed = parseXml(rawXml);
    } catch (e) {
      return new Response(buildErrorAck(INTERFACE, `Invalid XML: ${(e as Error).message}`), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    // Navigate payload
    const root = parsed['MI_LeadStatusSAM_oa_OB'] || parsed['LeadStatus'] || parsed;
    const header = root['Header'] || root['header'] || {};
    const body = root['Body'] || root['body'] || root;
    const statusData = body['LeadStatus'] || body['Status'] || body;

    const hdLeadId = safeGet(statusData, 'HDLeadID') || safeGet(statusData, 'LeadID') || safeGet(header, 'LeadID');
    const newStatus = safeGet(statusData, 'Status') || safeGet(statusData, 'LeadStatus');
    const statusReason = safeGet(statusData, 'Reason') || safeGet(statusData, 'StatusReason');
    const statusTimestamp = safeGet(statusData, 'StatusDate') || safeGet(statusData, 'Timestamp') || new Date().toISOString();
    const hdNotes = safeGet(statusData, 'Notes') || safeGet(statusData, 'Comments');

    const idempotencyKey = getIdempotencyKey(req, `${hdLeadId}-${newStatus}-${statusTimestamp}`);

    // Initial log
    const logEntry = await base44.asServiceRole.entities.HDIntegrationLog.create({
      interface_name: INTERFACE,
      direction: 'Inbound',
      processing_status: 'Received',
      raw_xml: rawXml.substring(0, 16000),
      parsed_json: JSON.stringify(parsed).substring(0, 8000),
      source_ip: sourceIp,
      hd_lead_id: hdLeadId,
      idempotency_key: idempotencyKey,
    });
    logId = logEntry.id;

    // Validate
    if (!hdLeadId) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 400, error_message: 'Missing HDLeadID',
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildStatusAck('', 'Failure', 'Missing HDLeadID'), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    if (!newStatus) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 400, error_message: 'Missing Status',
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildStatusAck(hdLeadId, 'Failure', 'Missing Status field'), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, { processing_status: 'Validated' });

    // Idempotency check
    const dupeLogs = await base44.asServiceRole.entities.HDIntegrationLog.filter({
      idempotency_key: idempotencyKey, processing_status: 'Processed',
    });
    if (dupeLogs.some((l: any) => l.id !== logId)) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Duplicate', http_status: 200, duration_ms: Date.now() - startMs,
      });
      return new Response(buildStatusAck(hdLeadId, 'Success', 'Duplicate status update — already processed'), {
        status: 200, headers: { 'Content-Type': 'application/xml' }
      });
    }

    // Find lead
    let leads = await base44.asServiceRole.entities.Lead.filter({ booking_id: hdLeadId });
    if (leads.length === 0) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 404,
        error_message: `Lead not found for HDLeadID: ${hdLeadId}`,
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildStatusAck(hdLeadId, 'Failure', `Lead not found: ${hdLeadId}`), {
        status: 404, headers: { 'Content-Type': 'application/xml' }
      });
    }

    const lead = leads[0];
    const mappedStatus = mapStatus(newStatus);

    // Append to lead notes as status history
    const historyEntry = `[${new Date(statusTimestamp).toLocaleDateString()}] HD Status → ${newStatus}${statusReason ? ` (${statusReason})` : ''}${hdNotes ? `: ${hdNotes}` : ''}`;
    const updatedNotes = lead.notes ? `${lead.notes}\n${historyEntry}` : historyEntry;

    await base44.asServiceRole.entities.Lead.update(lead.id, {
      status: mappedStatus,
      notes: updatedNotes,
    });

    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
      processing_status: 'Processed', http_status: 200,
      internal_lead_id: lead.id, duration_ms: Date.now() - startMs,
    });

    console.log(`[${INTERFACE}] Lead ${lead.id} status → ${mappedStatus} in ${Date.now() - startMs}ms`);

    return new Response(buildStatusAck(hdLeadId, 'Success', `Status updated to ${mappedStatus}`), {
      status: 200, headers: { 'Content-Type': 'application/xml' }
    });

  } catch (error: any) {
    console.error(`[${INTERFACE}] Unhandled error:`, error);
    if (logId) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 500,
        error_message: error.message, duration_ms: Date.now() - startMs,
      }).catch(() => {});
    }
    return new Response(buildErrorAck(INTERFACE, error.message), {
      status: 500, headers: { 'Content-Type': 'application/xml' }
    });
  }
});