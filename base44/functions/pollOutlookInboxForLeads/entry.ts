import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';

/**
 * Polling fallback for Outlook lead automation.
 *
 * The platform's auto-created Microsoft Graph webhook subscription for the
 * "Parse Incoming Lead Emails (Outlook)" workflow is not reliably created on
 * the connected mailbox. This function is invoked on a 5-minute schedule and
 * walks the inbox for messages that arrived in the last 15 minutes, feeding
 * each one into parseOutlookLeadEmail using the same synthetic notification
 * shape the webhook would have delivered.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    // Global Emergency Kill Switch — skip lead automation when armed.
    if (await isKillSwitchArmed(base44)) {
      console.warn('pollOutlookInboxForLeads skipped: emergency kill switch armed');
      return Response.json({ skipped: 'kill_switch_active' });
    }

    // Optional one-time backfill params (default behaviour unchanged):
    //   { lookback_hours: N }              — widen lookback from last 60 min to N hours
    //   { since_iso: "...Z", until_iso: "..." } — exact absolute window (UTC ISO strings)
    const body = await req.json().catch(() => ({}));
    let sinceIso: string | null = null;
    let untilIso: string | null = null;
    let lookbackHours = 1;
    if (body) {
      if (typeof body.lookback_hours === 'number' && body.lookback_hours > 0) lookbackHours = body.lookback_hours;
      if (typeof body.since_iso === 'string' && body.since_iso) sinceIso = body.since_iso;
      if (typeof body.until_iso === 'string' && body.until_iso) untilIso = body.until_iso;
    }

    // Shared platform Outlook connector (builder's shared lead-intake mailbox).
    // Scheduled runs have no calling app user, so the per-user connection can't be used here;
    // the builder must consent the Outlook shared connector once.
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');
    if (!accessToken) {
      return Response.json({ error: 'Outlook shared connector not authorized — the builder must consent the Outlook connector.' }, { status: 500 });
    }

    // Look back `lookbackHours` (default 60 min) unless an explicit since_iso is provided.
    const since = sinceIso || new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString();
    const untilFilter = untilIso ? ` and receivedDateTime le ${untilIso}` : '';
    const query = [
      '$top=100',
      '$orderby=receivedDateTime desc',
      '$select=id,subject,from,receivedDateTime',
      `$filter=receivedDateTime ge ${since} and isDraft eq false${untilFilter}`
    ].join('&');

    // Graph regularly answers 502/503/504 (and 429) during short upstream
    // outages. Retry those a few times before giving up, honoring Retry-After.
    const TRANSIENT = new Set([429, 500, 502, 503, 504]);
    let res: Response | null = null;
    let lastStatus = 0;
    let lastBody = '';
    for (let attempt = 0; attempt <= 3; attempt++) {
      res = await fetch(`https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?${query}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (res.ok) break;
      lastStatus = res.status;
      lastBody = await res.text();
      if (!TRANSIENT.has(res.status) || attempt === 3) break;
      const retryAfter = parseInt(res.headers.get('retry-after') || '', 10);
      const delayMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : 1500 * (attempt + 1);
      console.warn(`Graph list returned ${res.status}; retrying in ${delayMs}ms (attempt ${attempt + 1}/3)`);
      await new Promise((r) => setTimeout(r, delayMs));
    }

    if (!res || !res.ok) {
      // A short Graph outage is not a lead-intake failure: report it without
      // failing the run, so the 5-minute poll isn't auto-paused for blips.
      if (TRANSIENT.has(lastStatus)) {
        console.warn(`Graph list unavailable after retries (${lastStatus})`);
        return Response.json({ success: false, skipped: 'graph_unavailable', graph_status: lastStatus });
      }
      return Response.json({ error: `Graph list failed: ${lastStatus}`, details: lastBody }, { status: 502 });
    }
    const data = await res.json();
    const messages = data.value || [];

    const results = [];
    for (const msg of messages) {
      try {
        const r = await base44.functions.invoke('parseOutlookLeadEmail', {
          data: { value: [{ changeType: 'created', resourceData: { id: msg.id } }] }
        });
        results.push({ id: msg.id, subject: msg.subject, from: msg.from?.emailAddress?.address, received: msg.receivedDateTime, parse: r?.data || r });
      } catch (e) {
        results.push({ id: msg.id, error: e.message });
      }
    }

    return Response.json({ success: true, polled: messages.length, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}