/**
 * Home Depot customer-care / escalation email exclusion.
 *
 * The lead-intake mailbox also receives Home Depot customer-service traffic
 * (customer care follow-ups, complaint resolutions, escalations, appliance
 * threads). Those carry a measure/booking number but no customer lead, so the
 * parser used to turn them into empty "Null" measure leads.
 *
 * A message is excluded when EITHER:
 *   - it comes from a known customer-care/escalation sender, or
 *   - it comes from a Home Depot address AND its subject reads like a
 *     customer-care / follow-up thread.
 *
 * Everything else (store lead emails, revised POs, customer replies) is
 * untouched and continues through normal lead parsing.
 */

export interface LeadEmailIdentity {
  fromEmail?: string | null;
  subject?: string | null;
}

export interface LeadEmailExclusionResult {
  excluded: boolean;
  reason?: string;
}

// Exact senders that are never leads.
const EXCLUDED_SENDERS = new Set([
  'customercare_canada@homedepot.com',
  'appliancescanada@homedepot.com',
  'astprime@homedepot.com',
  'resolutions_canada@homedepot.com',
]);

// Local parts (letters/digits only, lowercased) that mark a Home Depot
// mailbox as customer care rather than lead intake.
const EXCLUDED_LOCAL_PART_MARKERS = [
  'customercare',
  'customerservice',
  'customersupport',
  'customerrelations',
  'resolutions',
  'resolution',
  'escalation',
  'escalations',
  'complaints',
  'astprime',
  'appliancescanada',
];

// Subject patterns that identify a customer-care / follow-up thread.
const EXCLUDED_SUBJECT_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\bcustomer care\b/, reason: 'customer care subject' },
  { pattern: /\bcustomer service\b/, reason: 'customer service subject' },
  { pattern: /\bcustomer (follow ?up|feedback|satisfaction)\b/, reason: 'customer follow-up subject' },
  { pattern: /\bescalat/, reason: 'escalation subject' },
  { pattern: /\bcomplaint/, reason: 'complaint subject' },
  { pattern: /\bresolution/, reason: 'resolution subject' },
  { pattern: /\bcase (number|no\.?|#|id)\b/, reason: 'case number subject' },
  { pattern: /\bticket (number|no\.?|#|id)\b/, reason: 'ticket number subject' },
  { pattern: /\bsurvey\b/, reason: 'survey subject' },
  { pattern: /\bhow did we do\b/, reason: 'survey subject' },
  { pattern: /\bwe received your\b/, reason: 'acknowledgement subject' },
  { pattern: /\bthank you for (contacting|reaching out|your (email|message|patience|feedback))/, reason: 'acknowledgement subject' },
  { pattern: /\b(in regards to|regarding|response to) your (recent )?(contact|email|inquiry|request|experience|feedback|concern)/, reason: 'follow-up subject' },
  { pattern: /\bfollow ?up (on|regarding|to) your\b/, reason: 'follow-up subject' },
];

function normalizeText(value?: string | null): string {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isHomeDepotSender(email: string): boolean {
  return /@([a-z0-9-]+\.)*homedepot\.com$/.test(email);
}

/**
 * Decide whether an incoming email must be ignored as a lead.
 * Case-insensitive; whitespace in the subject is normalized.
 */
export function checkLeadEmailExclusion({ fromEmail, subject }: LeadEmailIdentity): LeadEmailExclusionResult {
  const sender = normalizeText(fromEmail).replace(/^.*<|>$/g, '').trim();
  const subjectText = normalizeText(subject);

  if (!sender) return { excluded: false };

  if (EXCLUDED_SENDERS.has(sender)) {
    return { excluded: true, reason: `customer-care sender ${sender}` };
  }

  if (isHomeDepotSender(sender)) {
    const localPart = sender.split('@')[0].replace(/[^a-z0-9]/g, '');
    const marker = EXCLUDED_LOCAL_PART_MARKERS.find((m) => localPart.includes(m));
    if (marker) {
      return { excluded: true, reason: `customer-care sender ${sender}` };
    }

    const hit = EXCLUDED_SUBJECT_PATTERNS.find((p) => p.pattern.test(subjectText));
    if (hit) {
      return { excluded: true, reason: `${hit.reason} ("${subjectText}")` };
    }
  }

  return { excluded: false };
}