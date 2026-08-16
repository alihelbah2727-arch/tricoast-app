import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { secrets } from 'base44:runtime';

// Normalizes a phone string to E.164 (best-effort). Adds +1 for 10/11-digit North American numbers.
function normalizePhone(raw: string): string {
  const clean = (raw || '').trim().replace(/[^0-9+]/g, '');
  if (!clean) return '';
  if (clean.startsWith('+')) return clean;
  if (clean.length === 10) return '+1' + clean;
  if (clean.length === 11 && clean.startsWith('1')) return '+' + clean;
  return '+' + clean;
}

// Click-to-call: Twilio rings the rep first (at rep_phone), then when they answer it
// dials the client (lead.phone) using the Twilio number as callerId, connecting the two.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const leadId = body.lead_id;
    const repPhone = normalizePhone(body.rep_phone || (user as any).phone);
    if (!repPhone) {
      return Response.json({ error: 'No callback phone provided. Enter your phone number.' }, { status: 400 });
    }
    if (!leadId) return Response.json({ error: 'lead_id is required' }, { status: 400 });

    const lead = await base44.entities.Lead.get(leadId).catch(() => null);
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    const clientPhone = normalizePhone(body.client_phone || lead.phone);
    if (!clientPhone) {
      return Response.json({ error: 'This lead has no client phone number to call.' }, { status: 400 });
    }

    const accountSid = (secrets.get('TWILIO_ACCOUNT_SID') || '').trim();
    const authToken = (secrets.get('TWILIO_AUTH_TOKEN') || '').trim();
    const fromNumber = (secrets.get('TWILIO_FROM_NUMBER') || '').trim();
    if (!accountSid || !authToken || !fromNumber) {
      return Response.json({ error: 'Twilio credentials not configured' }, { status: 500 });
    }

    const twiml = `<Response><Dial callerId="${fromNumber}">${clientPhone}</Dial></Response>`;

    const params = new URLSearchParams();
    params.append('To', repPhone);
    params.append('From', fromNumber);
    params.append('Twiml', twiml);
    params.append('Timeout', '30');

    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + btoa(`${accountSid}:${authToken}`),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!res.ok) {
      const errText = await res.text();
      return Response.json({ error: `Twilio call failed: ${errText}` }, { status: 502 });
    }

    const data: any = await res.json();

    // Log a phone_call activity on the lead (best-effort; not critical to the call).
    base44.entities.LeadActivity.create({
      lead_id: leadId,
      type: 'phone_call',
      title: `Outbound call to ${lead.customer_name || 'client'}`,
      notes: `Call initiated via Twilio to ${clientPhone}.`,
      actor_email: user.email,
      actor_name: user.full_name,
    }).catch(() => {});

    return Response.json({
      ok: true,
      call_sid: data.sid,
      status: data.status,
      connecting: `${repPhone} → ${clientPhone}`,
    });
  } catch (error: any) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}