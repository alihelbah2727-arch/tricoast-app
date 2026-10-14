/**
 * POST /api/v1/home-depot/leads
 * Interface: MI_LeadCreateSAM_oa_OB (Inbound)
 *
 * Receives XML lead payloads from Home Depot, parses them,
 * creates/deduplicates Lead records, and returns ACK XML.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import {
  parseXml, validateApiKey, checkRateLimit, getSourceIp, getIdempotencyKey,
  safeGet, buildLeadAck, buildErrorAck
} from '../../shared/hdXmlUtils.ts';
import { autoAssignRep } from '../../shared/autoAssignRep.ts';
import { isLeadTypeAllowed, deriveCanonicalLeadType } from '../../shared/leadTypeIntake.ts';
import { isStorePaused } from '../../shared/storeIntake.ts';

const INTERFACE = 'MI_LeadCreateSAM_oa_OB';

const PROVINCE_MAP: Record<string, string> = {
  'ON': 'Ontario', 'BC': 'British Columbia', 'AB': 'Alberta',
  'MB': 'Manitoba', 'SK': 'Saskatchewan', 'NS': 'Nova Scotia',
  'NB': 'New Brunswick', 'NL': 'Newfoundland and Labrador',
  'PE': 'Prince Edward Island', 'YT': 'Yukon',
  'NT': 'Northwest Territories', 'NU': 'Nunavut', 'QC': 'Quebec',
};

const LEAD_TYPE_MAP: Record<string, string> = {
  '3PC BATHROOM': '3PC Bathroom', '4PC BATHROOM': '4 Piece Bathroom',
  'POWDER ROOM': 'Powder Room', 'BASEMENT BATH': 'Basement Bath New Build',
  'FULL KITCHEN': 'Full Kitchen Renovation', 'KITCHEN': 'Full Kitchen Renovation',
  'TUB TO SHOWER': 'Tub to Shower Conversion', 'TILE INSTALL': 'Tile Install',
  'TILE': 'Tile Install', 'MISCELLANEOUS': 'Miscellaneous Fees',
};

function normalizeProvince(raw: string) {
  const u = raw.trim().toUpperCase();
  return PROVINCE_MAP[u] || raw.trim();
}

function mapLeadType(raw: string) {
  const u = raw.trim().toUpperCase();
  return LEAD_TYPE_MAP[u] || raw.trim();
}

Deno.serve(async (req) => {
  const startMs = Date.now();
  const base44 = createClientFromRequest(req);
  const sourceIp = getSourceIp(req);
  let logId: string | null = null;
  let rawXml = '';

  // ── METHOD ────────────────────────────────────────────────────────────────
  if (req.method !== 'POST') {
    return new Response(buildErrorAck(INTERFACE, 'Method not allowed'), {
      status: 405, headers: { 'Content-Type': 'application/xml' }
    });
  }

  // ── AUTH ──────────────────────────────────────────────────────────────────
  const auth = validateApiKey(req);
  if (!auth.ok) {
    console.error(`[${INTERFACE}] Auth failed from ${sourceIp}: ${auth.error}`);
    return new Response(buildErrorAck(INTERFACE, auth.error!), {
      status: 401, headers: { 'Content-Type': 'application/xml' }
    });
  }

  // ── RATE LIMIT ────────────────────────────────────────────────────────────
  const rateCheck = checkRateLimit(sourceIp);
  if (!rateCheck.ok) {
    return new Response(buildErrorAck(INTERFACE, rateCheck.error!), {
      status: 429, headers: { 'Content-Type': 'application/xml' }
    });
  }

  try {
    rawXml = await req.text();
    if (!rawXml?.trim()) throw new Error('Empty request body');

    // ── PARSE XML ────────────────────────────────────────────────────────────
    let parsed: any;
    try {
      parsed = parseXml(rawXml);
    } catch (e) {
      console.error(`[${INTERFACE}] XML parse error:`, e);
      return new Response(buildErrorAck(INTERFACE, `Invalid XML: ${(e as Error).message}`), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    // Navigate to lead data — support both root-wrapped and direct structures
    const root = parsed['MI_LeadCreateSAM_oa_OB'] || parsed['LeadCreate'] || parsed;
    const header = root['Header'] || root['header'] || {};
    const body = root['Body'] || root['body'] || root;
    const lead = body['Lead'] || body['lead'] || body;

    // ── EXTRACT FIELDS ───────────────────────────────────────────────────────
    const hdLeadId = safeGet(lead, 'HDLeadID') || safeGet(lead, 'LeadID') || safeGet(header, 'LeadID');
    const customerName = [
      safeGet(lead, 'CustomerFirstName'),
      safeGet(lead, 'CustomerLastName')
    ].filter(Boolean).join(' ') || safeGet(lead, 'CustomerName');
    const email = safeGet(lead, 'CustomerEmail') || safeGet(lead, 'Email');
    const phone = safeGet(lead, 'CustomerPhone') || safeGet(lead, 'Phone') || safeGet(lead, 'CustomerPhoneNumber');
    const address = safeGet(lead, 'Address') || safeGet(lead, 'StreetAddress');
    const city = safeGet(lead, 'City');
    const province = normalizeProvince(safeGet(lead, 'Province') || safeGet(lead, 'State') || '');
    const postalCode = safeGet(lead, 'PostalCode') || safeGet(lead, 'ZipCode');
    const storeNumber = safeGet(lead, 'StoreNumber') || safeGet(lead, 'StoreID') || safeGet(header, 'StoreNumber');
    const storeName = safeGet(lead, 'StoreName');
    const rawLeadTypeStr = (safeGet(lead, 'LeadType') || '').trim();
    const leadType = mapLeadType(rawLeadTypeStr || safeGet(lead, 'ProjectType') || safeGet(lead, 'RenovationType') || '');
    const projectType = safeGet(lead, 'ServiceType') || 'Supply & Install';
    const notes = safeGet(lead, 'Notes') || safeGet(lead, 'Comments');
    const preferredDate = safeGet(lead, 'PreferredDate') || safeGet(lead, 'AppointmentDate');
    const preferredTime = safeGet(lead, 'PreferredTime') || safeGet(lead, 'AppointmentTime');
    const districtId = safeGet(lead, 'DistrictID') || safeGet(lead, 'District');
    const fullAddress = [address, city, province, postalCode].filter(Boolean).join(', ');

    // ── IDEMPOTENCY KEY ──────────────────────────────────────────────────────
    const idempotencyKey = getIdempotencyKey(req, hdLeadId || `${customerName}-${storeNumber}-${Date.now()}`);

    // ── INITIAL LOG ──────────────────────────────────────────────────────────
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

    // ── VALIDATE REQUIRED FIELDS ─────────────────────────────────────────────
    const missing: string[] = [];
    if (!hdLeadId) missing.push('HDLeadID');
    if (!customerName) missing.push('CustomerName');
    if (!storeNumber) missing.push('StoreNumber');

    if (missing.length > 0) {
      const err = `Missing required fields: ${missing.join(', ')}`;
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 400, error_message: err,
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildLeadAck(hdLeadId || '', 'Failure', err), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, { processing_status: 'Validated' });

    // ── IDEMPOTENCY CHECK ────────────────────────────────────────────────────
    const dupeLogs = await base44.asServiceRole.entities.HDIntegrationLog.filter({
      idempotency_key: idempotencyKey,
      processing_status: 'Processed',
    });
    const dupLog = dupeLogs.find((l: any) => l.id !== logId);
    if (dupLog) {
      console.log(`[${INTERFACE}] Duplicate detected via idempotency key: ${idempotencyKey}`);
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Duplicate', http_status: 200,
        internal_lead_id: dupLog.internal_lead_id,
        duration_ms: Date.now() - startMs,
      });
      return new Response(
        buildLeadAck(hdLeadId, 'Success', 'Duplicate — lead already processed', dupLog.internal_lead_id || ''),
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }

    // ── EXISTING LEAD CHECK (by HD Lead ID) ──────────────────────────────────
    let existingLeads = await base44.asServiceRole.entities.Lead.filter({ booking_id: hdLeadId });
    if (existingLeads.length === 0 && email) {
      existingLeads = await base44.asServiceRole.entities.Lead.filter({ email, store_number: storeNumber });
    }

    if (existingLeads.length > 0) {
      const existing = existingLeads[0];
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Duplicate', http_status: 200,
        internal_lead_id: existing.id, duration_ms: Date.now() - startMs,
      });
      return new Response(
        buildLeadAck(hdLeadId, 'Success', 'Lead already exists', existing.id),
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }

    // ── STORE INTAKE GATE ────────────────────────────────────────────────────
    // A store an admin has paused in Store Intake Controls holds ALL of its
    // leads out of intake. We still ACK success so Home Depot does not retry.
    if (await isStorePaused(base44, storeNumber)) {
      console.log(`[${INTERFACE}] Store "${storeNumber}" is paused — holding lead out of intake (HDLeadID ${hdLeadId})`);
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Paused', http_status: 200,
        error_message: `Store ${storeNumber} is paused in Store Intake Controls`,
        duration_ms: Date.now() - startMs,
      });
      return new Response(
        buildLeadAck(hdLeadId, 'Success', `Lead held out — Store ${storeNumber} paused`, ''),
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }

    // ── LEAD TYPE INTAKE GATE (allow-list) ───────────────────────────────────
    // Only Lead Types an admin has explicitly enabled in Lead Type Intake
    // Controls may enter intake. The canonical Lead Type is derived from the
    // payload's renovation_type and/or raw lead_type (so "Renos for Realtors",
    // which has no renovation subcategory, is still recognized). Anything not
    // on the allow-list is held out — no lead is created. We still ACK success
    // to Home Depot so it does not retry a held-out lead.
    const gateLeadType = deriveCanonicalLeadType(leadType, rawLeadTypeStr);
    if (!gateLeadType) {
      console.log(`[${INTERFACE}] Unrecognized Lead Type (raw "${leadType || rawLeadTypeStr || ''}") — holding lead out of intake (HDLeadID ${hdLeadId})`);
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Unrecognized', http_status: 200,
        error_message: `Unrecognized Lead Type${(leadType || rawLeadTypeStr) ? ` "${leadType || rawLeadTypeStr}"` : ''} — not in canonical map`,
        duration_ms: Date.now() - startMs,
      });
      return new Response(
        buildLeadAck(hdLeadId, 'Success', 'Lead held out — Lead Type not recognized', ''),
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }
    if (!(await isLeadTypeAllowed(base44, gateLeadType))) {
      console.log(`[${INTERFACE}] Lead Type "${gateLeadType}" is not enabled — holding lead out of intake (HDLeadID ${hdLeadId})`);
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Paused', http_status: 200,
        error_message: `Lead Type "${gateLeadType}" is not enabled in Lead Type Intake Controls`,
        duration_ms: Date.now() - startMs,
      });
      return new Response(
        buildLeadAck(hdLeadId, 'Success', `Lead held out — Lead Type "${gateLeadType}" not enabled`, ''),
        { status: 200, headers: { 'Content-Type': 'application/xml' } }
      );
    }

    // ── AUTO-ASSIGN REP (lead-automation system) ──────────────────────────────
    let assignedEmail = '', assignedName = '';
    try {
      const assignment = await autoAssignRep(base44, {
        renovation_type: leadType,
        store_number: storeNumber,
        store_name: storeName,
        region: province,
      });
      assignedEmail = assignment.rep_email || '';
      assignedName = assignment.rep_name || '';
      console.log(`[${INTERFACE}] Auto-assigned to ${assignedName} (${assignedEmail}) via rule=${assignment.matched_rule}`);
    } catch (e) {
      console.error(`[${INTERFACE}] Auto-assign error:`, e);
    }

    // ── GENERATE LEAD NUMBER ─────────────────────────────────────────────────
    let leadNumber = '';
    try {
      const numRes = await base44.asServiceRole.functions.invoke('generateLeadNumber', {});
      leadNumber = numRes?.lead_number || '';
    } catch (e) { console.error(`[${INTERFACE}] Lead number gen error:`, e); }

    // ── CREATE LEAD ──────────────────────────────────────────────────────────
    const newLead = await base44.asServiceRole.entities.Lead.create({
      booking_id: hdLeadId,
      lead_number: leadNumber,
      customer_name: customerName,
      email, phone,
      address: fullAddress, city,
      postal_code: postalCode,
      region: province,
      district: districtId,
      store_number: storeNumber,
      store_name: storeName,
      renovation_type: leadType,
      project_type: projectType,
      status: 'New',
      source: 'Home Depot API',
      notes: [
        notes,
        preferredDate ? `Preferred: ${preferredDate}${preferredTime ? ' at ' + preferredTime : ''}` : '',
      ].filter(Boolean).join('\n'),
      assigned_to_email: assignedEmail,
      assigned_to_name: assignedName,
    });

    // ── FINALIZE LOG ─────────────────────────────────────────────────────────
    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
      processing_status: 'Processed', http_status: 200,
      internal_lead_id: newLead.id, duration_ms: Date.now() - startMs,
    });

    console.log(`[${INTERFACE}] Lead created: ${newLead.id} for HDLeadID: ${hdLeadId} in ${Date.now() - startMs}ms`);

    return new Response(
      buildLeadAck(hdLeadId, 'Success', 'Lead created successfully', newLead.id),
      { status: 200, headers: { 'Content-Type': 'application/xml' } }
    );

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