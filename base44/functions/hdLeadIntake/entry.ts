import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isLeadTypeAllowed, deriveCanonicalLeadType } from '../../shared/leadTypeIntake.ts';
import { customerMatchEmail } from '../../shared/genericEmail.ts';
import { recordLeadAssignment } from '../../shared/leadAssignmentAudit.ts';

// Province name normalizer — maps abbreviations and common variations
const PROVINCE_MAP: Record<string, string> = {
  'ON': 'Ontario', 'ONTARIO': 'Ontario',
  'BC': 'British Columbia', 'BRITISH COLUMBIA': 'British Columbia',
  'AB': 'Alberta', 'ALBERTA': 'Alberta',
  'MB': 'Manitoba', 'MANITOBA': 'Manitoba',
  'SK': 'Saskatchewan', 'SASKATCHEWAN': 'Saskatchewan',
  'NS': 'Nova Scotia', 'NOVA SCOTIA': 'Nova Scotia',
  'NB': 'New Brunswick', 'NEW BRUNSWICK': 'New Brunswick',
  'NL': 'Newfoundland and Labrador', 'NEWFOUNDLAND': 'Newfoundland and Labrador',
  'PE': 'Prince Edward Island', 'PEI': 'Prince Edward Island',
  'YT': 'Yukon', 'YUKON': 'Yukon',
  'NT': 'Northwest Territories', 'NORTHWEST TERRITORIES': 'Northwest Territories',
  'NU': 'Nunavut', 'NUNAVUT': 'Nunavut',
  'QC': 'Quebec', 'QUEBEC': 'Quebec',
};

function normalizeProvince(raw: string): string {
  if (!raw) return '';
  const upper = raw.trim().toUpperCase();
  return PROVINCE_MAP[upper] || raw.trim();
}

// The User entity splits Alberta into "Calgary" and "Edmonton" (its region enum
// has no single "Alberta" value). Map a normalized province to the set of
// User.region values that belong to it, so intake can match reps in-province
// instead of falling through to an out-of-province rep.
const PROVINCE_REGIONS: Record<string, string[]> = {
  'Alberta': ['Calgary', 'Edmonton'],
  'British Columbia': ['British Columbia'],
  'Ontario': ['Ontario'],
  'Quebec': ['Quebec'],
  'Manitoba': ['Manitoba'],
  'Saskatchewan': ['Saskatchewan'],
};

function userRegionsForProvince(province: string): string[] {
  return PROVINCE_REGIONS[province] || (province ? [province] : []);
}

// Map HD lead type to our renovation_type enum
const LEAD_TYPE_MAP: Record<string, string> = {
  '3PC BATHROOM': '3PC Bathroom',
  '3PC': '3PC Bathroom',
  'BATHROOM 3 PIECE': '3PC Bathroom',
  '4PC BATHROOM': '4 Piece Bathroom',
  '4PC': '4 Piece Bathroom',
  'BATHROOM 4 PIECE': '4 Piece Bathroom',
  'POWDER ROOM': 'Powder Room',
  'BASEMENT BATH': 'Basement Bath New Build',
  'BASEMENT BATH NEW BUILD': 'Basement Bath New Build',
  'KITCHEN': 'Full Kitchen Renovation',
  'FULL KITCHEN': 'Full Kitchen Renovation',
  'TUB TO SHOWER': 'Tub to Shower Conversion',
  'TUB/SHOWER': 'Tub to Shower Conversion',
  'TILE': 'Tile Install',
  'TILE INSTALL': 'Tile Install',
  'MISC': 'Miscellaneous Fees',
  'MISCELLANEOUS': 'Miscellaneous Fees',
};

function mapLeadType(raw: string): string {
  if (!raw) return '';
  const upper = raw.trim().toUpperCase();
  return LEAD_TYPE_MAP[upper] || raw.trim();
}

Deno.serve(async (req) => {
  // Only accept POST
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const base44 = createClientFromRequest(req);
  let payload: any = null;
  let logId: string | null = null;

  try {
    // ─── AUTH: validate HD API key ─────────────────────────────────────────
    const authHeader = req.headers.get('Authorization') || '';
    const apiKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
    const validKey = Deno.env.get('HD_API_KEY') || '';

    if (!validKey || apiKey !== validKey) {
      console.error('[hdLeadIntake] Unauthorized — bad API key');
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const keyHint = apiKey.length >= 4 ? apiKey.slice(-4) : '????';
    const sourceIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';

    // ─── PARSE BODY ────────────────────────────────────────────────────────
    payload = await req.json();
    console.log('[hdLeadIntake] Received payload:', JSON.stringify(payload).substring(0, 500));

    // ─── INITIAL LOG (Received) ────────────────────────────────────────────
    const logEntry = await base44.asServiceRole.entities.HDLeadIntakeLog.create({
      intake_status: 'Received',
      booking_id: payload.booking_id || payload.bookingId || '',
      customer_name: payload.customer_name || payload.customerName || '',
      customer_email: payload.email || payload.customerEmail || '',
      customer_phone: payload.phone || payload.customerPhone || '',
      store_number: String(payload.store_number || payload.storeNumber || ''),
      store_name: payload.store_name || payload.storeName || '',
      region: normalizeProvince(payload.province || payload.region || ''),
      lead_type: payload.lead_type || payload.leadType || payload.renovation_type || '',
      raw_payload: JSON.stringify(payload).substring(0, 8000),
      source_ip: sourceIp,
      api_key_used: keyHint,
      preferred_appointment_date: payload.preferred_appointment_date || payload.preferredDate || '',
      preferred_appointment_time: payload.preferred_appointment_time || payload.preferredTime || '',
    });
    logId = logEntry.id;

    // ─── NORMALIZE FIELDS ──────────────────────────────────────────────────
    const bookingId = String(payload.booking_id || payload.bookingId || '').trim();
    const customerName = (payload.customer_name || payload.customerName || '').trim();
    const email = (payload.email || payload.customerEmail || '').trim().toLowerCase();
    // Generic inboxes (info@homedepot.com, na@noname.com, 123@email.com) are
    // never used to match or merge records — they identify no one.
    const matchEmail = customerMatchEmail(email);
    const phone = (payload.phone || payload.customerPhone || '').trim();
    const address = (payload.address || '').trim();
    const city = (payload.city || '').trim();
    const postalCode = (payload.postal_code || payload.postalCode || '').trim();
    const province = normalizeProvince(payload.province || payload.region || '');
    const storeNumber = String(payload.store_number || payload.storeNumber || '').trim();
    const storeName = (payload.store_name || payload.storeName || '').trim();
    const notes = (payload.notes || '').trim();
    const rawLeadTypeStr = (payload.lead_type || payload.leadType || '').trim();
    const leadType = mapLeadType(rawLeadTypeStr || payload.renovation_type || '');
    const projectType = (payload.project_type || payload.projectType || 'Supply & Install').trim();
    const preferredDate = payload.preferred_appointment_date || payload.preferredDate || '';
    const preferredTime = payload.preferred_appointment_time || payload.preferredTime || '';
    const fullAddress = [address, city, province, postalCode].filter(Boolean).join(', ');

    // ─── VALIDATE REQUIRED FIELDS ─────────────────────────────────────────
    const missing: string[] = [];
    if (!customerName) missing.push('customer_name');
    if (!bookingId) missing.push('booking_id');
    if (!storeNumber) missing.push('store_number');

    if (missing.length > 0) {
      const errMsg = `Missing required fields: ${missing.join(', ')}`;
      console.error('[hdLeadIntake] Validation failed:', errMsg);
      await base44.asServiceRole.entities.HDLeadIntakeLog.update(logId, {
        intake_status: 'Failed',
        error_message: errMsg,
      });
      return Response.json({ error: errMsg, missing }, { status: 400 });
    }

    // ─── DUPLICATE CHECK ──────────────────────────────────────────────────
    // Check by booking_id
    let existingLeads: any[] = [];
    if (bookingId) {
      existingLeads = await base44.asServiceRole.entities.Lead.filter({ booking_id: bookingId });
    }

    // If no booking_id match, check email+store or phone+store.
    // A generic inbox (info@homedepot.com, na@noname.com, 123@email.com) is not
    // used to match: it identifies no one, so only phone decides in that case.
    if (existingLeads.length === 0 && (email || phone) && storeNumber) {
      const emailMatches = matchEmail
        ? await base44.asServiceRole.entities.Lead.filter({ email: matchEmail, store_number: storeNumber })
        : [];
      const phoneMatches = phone
        ? await base44.asServiceRole.entities.Lead.filter({ phone, store_number: storeNumber })
        : [];
      existingLeads = [...emailMatches, ...phoneMatches];
    }

    if (existingLeads.length > 0) {
      const dupeId = existingLeads[0].id;
      console.log('[hdLeadIntake] Duplicate detected, existing lead:', dupeId);
      await base44.asServiceRole.entities.HDLeadIntakeLog.update(logId, {
        intake_status: 'Duplicate',
        duplicate_of_lead_id: dupeId,
        lead_id: dupeId,
      });
      return Response.json({
        status: 'duplicate',
        message: 'Lead already exists',
        existing_lead_id: dupeId,
        log_id: logId,
      });
    }

    // ─── LEAD TYPE INTAKE GATE (allow-list) ───────────────────────────────
    // Only Lead Types an admin has explicitly enabled in Lead Type Intake
    // Controls may enter intake. The canonical Lead Type is derived from the
    // payload's renovation_type and/or raw lead_type (so "Renos for Realtors",
    // which has no renovation subcategory, is still recognized). Anything not
    // on the allow-list is held out — no lead or customer is created.
    const gateLeadType = deriveCanonicalLeadType(leadType, rawLeadTypeStr);
    if (!gateLeadType) {
      console.log(`[hdLeadIntake] Unrecognized Lead Type (raw "${leadType || rawLeadTypeStr || ''}") — holding lead out of intake (booking ${bookingId})`);
      await base44.asServiceRole.entities.HDLeadIntakeLog.update(logId, {
        intake_status: 'Unrecognized',
        error_message: `Unrecognized Lead Type${(leadType || rawLeadTypeStr) ? ` "${leadType || rawLeadTypeStr}"` : ''} — not in canonical map`,
      });
      return Response.json({
        status: 'unrecognized',
        message: 'Lead Type not recognized — held out of intake',
        lead_type: leadType || rawLeadTypeStr || null,
        log_id: logId,
      });
    }
    if (!(await isLeadTypeAllowed(base44, gateLeadType, storeNumber))) {
      console.log(`[hdLeadIntake] Lead Type "${gateLeadType}" is not enabled for store ${storeNumber} — holding lead out of intake (booking ${bookingId})`);
      await base44.asServiceRole.entities.HDLeadIntakeLog.update(logId, {
        intake_status: 'Paused',
        error_message: `Lead Type "${gateLeadType}" is not enabled for store ${storeNumber} in Lead Type Intake Controls`,
      });
      return Response.json({
        status: 'paused',
        message: `Lead Type "${gateLeadType}" is not enabled for intake at store ${storeNumber}`,
        lead_type: gateLeadType,
        log_id: logId,
      });
    }

    // ─── AUTO-ASSIGN REP ──────────────────────────────────────────────────
    // Strategy: check AppSettings for store-specific last-assigned rep (round-robin), 
    // then fallback to region, then any user
    let assignedEmail = '';
    let assignedName = '';
    let assignmentFailed = false;

    try {
      const allUsers = await base44.asServiceRole.entities.User.list();
      const salesReps = allUsers.filter((u: any) => u.role !== 'admin' && u.is_active !== false);

      // Store-specific reps (those with assigned_stores containing this store)
      const storeReps = storeNumber
        ? salesReps.filter((r: any) => (r.assigned_stores || []).includes(storeNumber))
        : [];
      // In-province reps. Alberta is stored on users as "Calgary"/"Edmonton"
      // (not "Alberta"), so match the province against all of its user regions.
      const regionValues = userRegionsForProvince(province);
      const regionReps = regionValues.length > 0
        ? salesReps.filter((r: any) => regionValues.includes(r.region))
        : [];
      // Stay in-region: if no store rep and no in-province rep exists, do NOT
      // hand the lead to an out-of-province rep — mark assignment failed so an
      // admin assigns it manually. (This is what stopped Edmonton store 7248
      // leads from going to Ontario reps.)
      const eligibleReps = storeReps.length > 0 ? storeReps : regionReps;

      if (eligibleReps.length > 0) {
        // Load recent leads to pick the rep with fewest assigned
        const recentLeads = await base44.asServiceRole.entities.Lead.filter(
          { status: 'New' }, '-created_date', 200
        );
        const repCounts: Record<string, number> = {};
        eligibleReps.forEach((r: any) => { repCounts[r.email] = 0; });
        recentLeads.forEach((l: any) => {
          if (l.assigned_to_email && repCounts[l.assigned_to_email] !== undefined) {
            repCounts[l.assigned_to_email]++;
          }
        });

        const minRep = eligibleReps.reduce((prev: any, curr: any) =>
          (repCounts[curr.email] || 0) < (repCounts[prev.email] || 0) ? curr : prev
        );
        assignedEmail = minRep.email;
        assignedName = minRep.full_name;

        // Persist last-assigned for this store (for audit trail)
        const storeKey = `last_lead_rep_store_${storeNumber}`;
        const existing = await base44.asServiceRole.entities.AppSettings.filter({ key: storeKey });
        if (existing.length > 0) {
          await base44.asServiceRole.entities.AppSettings.update(existing[0].id, { value: assignedEmail });
        } else {
          await base44.asServiceRole.entities.AppSettings.create({ key: storeKey, value: assignedEmail });
        }
      } else {
        assignmentFailed = true;
        console.warn('[hdLeadIntake] No eligible reps found — routing to admin');
      }
    } catch (assignErr) {
      assignmentFailed = true;
      console.error('[hdLeadIntake] Assignment error:', assignErr);
    }

    // ─── UPSERT CUSTOMER ──────────────────────────────────────────────────
    let customerId = '';
    try {
      const existingCustomers = matchEmail
        ? await base44.asServiceRole.entities.Customer.filter({ email: matchEmail })
        : [];
      if (existingCustomers.length > 0) {
        customerId = existingCustomers[0].id;
        // Update with latest info
        await base44.asServiceRole.entities.Customer.update(customerId, {
          phone: phone || existingCustomers[0].phone,
          address: fullAddress || existingCustomers[0].address,
          region: province || existingCustomers[0].region,
          assigned_to_email: assignedEmail || existingCustomers[0].assigned_to_email,
          assigned_to_name: assignedName || existingCustomers[0].assigned_to_name,
        });
      } else {
        const newCustomer = await base44.asServiceRole.entities.Customer.create({
          name: customerName,
          email,
          phone,
          address: fullAddress,
          region: province,
          assigned_to_email: assignedEmail,
          assigned_to_name: assignedName,
        });
        customerId = newCustomer.id;
      }
    } catch (custErr) {
      console.error('[hdLeadIntake] Customer upsert error:', custErr);
    }

    // ─── GENERATE LEAD NUMBER ─────────────────────────────────────────────
    let leadNumber = '';
    try {
      const numRes = await base44.asServiceRole.functions.invoke('generateLeadNumber', {});
      leadNumber = numRes?.lead_number || '';
    } catch (e) {
      console.error('[hdLeadIntake] Lead number gen error:', e);
    }

    // ─── CREATE LEAD ──────────────────────────────────────────────────────
    const leadData: any = {
      booking_id: bookingId,
      lead_number: leadNumber,
      customer_name: customerName,
      email,
      phone,
      address: fullAddress,
      city,
      postal_code: postalCode,
      region: province,
      store_number: storeNumber,
      store_name: storeName,
      renovation_type: leadType,
      project_type: projectType,
      status: 'New',
      source: 'Home Depot API',
      notes: [
        notes,
        preferredDate ? `Preferred appointment: ${preferredDate}${preferredTime ? ' at ' + preferredTime : ''}` : '',
      ].filter(Boolean).join('\n'),
      assigned_to_email: assignedEmail,
      assigned_to_name: assignedName,
      customer_id: customerId || undefined,
    };

    if (assignmentFailed) {
      leadData.notes = (leadData.notes ? leadData.notes + '\n' : '') + 'AUTO-ASSIGNMENT FAILED — Needs manual assignment.';
    }

    const newLead = await base44.asServiceRole.entities.Lead.create(leadData);
    console.log('[hdLeadIntake] Lead created:', newLead.id);

    // Record the first owner for accountability (no alert — intake, not a reassignment).
    if (assignedEmail) {
      try {
        await recordLeadAssignment(base44, {
          lead: newLead,
          newEmail: assignedEmail,
          newName: assignedName,
          actorEmail: 'system',
          actorName: 'Lead intake',
          actorRole: 'system',
          source: 'Home Depot API',
          notify: false,
        });
      } catch (auditErr) {
        console.error('[hdLeadIntake] Assignment audit failed:', (auditErr as Error).message);
      }
    }

    // ─── UPDATE LOG (Assigned/Validated) ──────────────────────────────────
    await base44.asServiceRole.entities.HDLeadIntakeLog.update(logId, {
      intake_status: assignmentFailed ? 'Validated' : 'Assigned',
      lead_id: newLead.id,
      assigned_to_email: assignedEmail,
      assigned_to_name: assignedName,
      assignment_failed: assignmentFailed,
    });

    // ─── NOTIFY ASSIGNED REP (or admin if failed) ─────────────────────────
    try {
      const notifyEmail = assignmentFailed ? 'admin@tricoastrenos.com' : assignedEmail;
      const subject = assignmentFailed
        ? `[Action Required] New HD Lead Needs Assignment — ${customerName}`
        : `New Lead Assigned: ${customerName} — ${leadType || 'Renovation'}`;

      const body = assignmentFailed
        ? `A new Home Depot lead could not be auto-assigned and requires manual assignment.\n\nCustomer: ${customerName}\nBooking ID: ${bookingId}\nStore: ${storeNumber} ${storeName}\nRegion: ${province}\nLead Type: ${leadType}\n\nPlease log in and assign this lead manually.`
        : `Hi ${assignedName},\n\nYou have been assigned a new lead from Home Depot:\n\nCustomer: ${customerName}\nBooking ID: ${bookingId}\nStore: ${storeNumber} ${storeName}\nPhone: ${phone}\nEmail: ${email}\nAddress: ${fullAddress}\nLead Type: ${leadType}\n${preferredDate ? `Preferred Appointment: ${preferredDate}${preferredTime ? ' at ' + preferredTime : ''}\n` : ''}${notes ? `Notes: ${notes}\n` : ''}\nPlease follow up promptly.`;

      await base44.asServiceRole.integrations.Core.SendEmail({
        to: notifyEmail,
        subject,
        body,
      });

      // Send a copy of the assignment notification to any configured watchers
      // (e.g. Tamara Olmstead for Rick Wilson's Edmonton leads only — never his
      // Calgary leads) so they stay informed too.
      try {
        const { getLeadAssignmentWatchers } = await import('../../shared/leadAssignmentWatchers.ts');
        const watchers = assignmentFailed ? [] : getLeadAssignmentWatchers(assignedEmail, {
          city,
          region: province,
          address: fullAddress,
          store_name: storeName,
          store_number: storeNumber,
          renovation_type: leadType,
          lead_type: leadType,
        });
        for (const watcherEmail of watchers) {
          if (watcherEmail === notifyEmail) continue;
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: watcherEmail,
            subject: `[CC] ${subject}`,
            body,
          });
        }
      } catch (watcherErr) {
        console.error('[hdLeadIntake] Watcher copy notification error:', watcherErr);
      }
    } catch (emailErr) {
      console.error('[hdLeadIntake] Email notification error:', emailErr);
    }

    // ─── IN-APP NOTIFICATION ──────────────────────────────────────────────
    try {
      if (assignedEmail) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: assignedEmail,
          title: 'New HD Lead Assigned',
          message: `${customerName} — ${leadType || 'Renovation'} at Store ${storeNumber}`,
          type: 'lead_assigned',
          link: `/leads`,
          is_read: false,
        }).catch(() => {});
      }
    } catch (notifErr) {
      console.error('[hdLeadIntake] In-app notification error:', notifErr);
    }

    return Response.json({
      status: 'success',
      lead_id: newLead.id,
      lead_number: leadNumber,
      assigned_to: assignedEmail || null,
      assignment_failed: assignmentFailed,
      log_id: logId,
    });

  } catch (error) {
    console.error('[hdLeadIntake] Unexpected error:', error);
    if (logId) {
      try {
        const base44b = createClientFromRequest(req);
        await base44b.asServiceRole.entities.HDLeadIntakeLog.update(logId, {
          intake_status: 'Failed',
          error_message: error.message,
        });
      } catch (_) {}
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
});