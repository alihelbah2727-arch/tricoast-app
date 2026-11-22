// RSVP tokens for virtual meeting invitations. One record per invitee holds an
// unguessable token and their Accept / Decline response; the same token is reused
// every time the meeting is re-sent, so responses survive a reschedule.

const FALLBACK_APP_URL = 'https://tricoast-os.base44.app';

export function appBaseUrl(): string {
  const configured = (Deno.env.get('APP_BASE_URL') || '').trim();
  const base = /^https?:\/\//i.test(configured) ? configured : FALLBACK_APP_URL;
  return base.replace(/\/+$/, '');
}

export function rsvpLinks(token: string): { page: string; accept: string; decline: string } {
  const page = `${appBaseUrl()}/rsvp/${token}`;
  return { page, accept: `${page}?r=accept`, decline: `${page}?r=decline` };
}

function newToken(): string {
  const rand = () => crypto.randomUUID().replace(/-/g, '');
  return `${rand()}${rand().slice(0, 8)}`;
}

// Every current invitee (organizer excluded) gets a token. Existing tokens and
// their responses are kept untouched. Returns email -> token.
export async function ensureMeetingRsvps(base44: any, meeting: any): Promise<Record<string, string>> {
  const organizer = String(meeting?.organizer_email || '').trim().toLowerCase();
  const invitees = Array.from(new Set(
    (Array.isArray(meeting?.invitee_emails) ? meeting.invitee_emails : [])
      .map((e: any) => String(e || '').trim().toLowerCase())
      .filter((e: string) => e && e !== organizer),
  ));

  const tokens: Record<string, string> = {};
  if (!invitees.length) return tokens;

  const absorb = (rows: any[]) => {
    (rows || []).forEach((r: any) => {
      const email = String(r?.invitee_email || '').trim().toLowerCase();
      if (email && r?.token) tokens[email] = r.token;
    });
  };

  absorb(await base44.asServiceRole.entities.MeetingRsvp.filter({ meeting_id: meeting.id }));

  const missing = invitees
    .filter((email) => !tokens[email])
    .map((email) => ({ meeting_id: meeting.id, invitee_email: email, token: newToken(), status: 'Pending' }));

  if (missing.length) {
    absorb(await base44.asServiceRole.entities.MeetingRsvp.bulkCreate(missing));
    // A bulk write that came back without usable rows: re-read so links still go out.
    if (invitees.some((email) => !tokens[email])) {
      absorb(await base44.asServiceRole.entities.MeetingRsvp.filter({ meeting_id: meeting.id }));
    }
  }

  return tokens;
}