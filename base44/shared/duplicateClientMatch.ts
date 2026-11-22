/**
 * Duplicate-CLIENT detection for the lead-automation system.
 *
 * Unlike the narrow Booking-ID / email+store dedupe (which catches the SAME
 * lead re-arriving), this matcher identifies DIFFERENT leads that belong to
 * the SAME client / household — the cases called out in the lead-automation
 * requirements:
 *
 *   - Same or similar service address (incl. one lead having a unit # and the
 *     other not).
 *   - Same service address but different contact names (e.g. husband & wife).
 *   - Same contact name with a different phone number.
 *   - Same contact name with a different email address.
 *   - Same household / service address with different contact details.
 *   - Different Lead IDs submitted for the same client from different stores.
 *
 * Match precedence (strongest first):
 *   1. Same email address          — client reused the same email
 *   2. Same phone number            — same phone across leads
 *   3. Same service address        — address fingerprints match (unit-insensitive)
 *   4. Same name + different contact details — same contact name, different
 *      phone OR email, anchored by region/city/postal to avoid common-name false positives
 *
 * Returns the best existing lead match + a human reason, or null.
 *
 * Generic / placeholder addresses (info@homedepot.com, na@noname.com,
 * 123@email.com, ...) are never compared: they identify nobody, so two
 * unrelated leads carrying the same one are not the same client. The rule
 * lives in shared/genericEmail.ts so every duplicate path agrees.
 */

import { customerMatchEmail } from './genericEmail.ts';

export interface LeadLike {
  id?: string;
  customer_name?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  postal_code?: string | null;
  region?: string | null;
}

export interface DuplicateClientMatch {
  lead: LeadLike;
  reason: string;
  priority: number;
}

const norm = (s: string | null | undefined): string =>
  (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

const tokenSet = (s: string): Set<string> => new Set(norm(s).split(' ').filter(Boolean));

const similarity = (a: string, b: string): number => {
  const ta = tokenSet(a), tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  ta.forEach((t) => { if (tb.has(t)) inter++; });
  return inter / (ta.size + tb.size - inter);
};

const phoneDigits = (p: string | null | undefined): string => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
};

// Normalize a street suffix so "Street" / "St" compare equal, etc.
const STREET_SUFFIX: Record<string, string> = {
  street: 'st', avenue: 'ave', avenue: 'ave', boulevard: 'blvd', road: 'rd',
  drive: 'dr', lane: 'ln', court: 'ct', crescent: 'cres', place: 'pl',
  terrace: 'ter', highway: 'hwy', circle: 'cir',
};
function canonicalStreet(token: string): string {
  return STREET_SUFFIX[token] || token;
}

/**
 * Build an address fingerprint that is insensitive to unit numbers and street
 * suffix spelling, so "10 Main St Unit 5" and "10 Main Street" collide.
 * Requires a street number (a leading digit token) to avoid vague matches.
 */
function addressFingerprint(lead: LeadLike): { key: string; valid: boolean } {
  let a = norm(lead.address);
  // Strip unit/apartment/suite/room/ste blocks AND the token that follows them
  a = a.replace(/\b(uni[a-z]*|apts|apartments|suites|ste|rooms|rm|fl|dept|level)\s*#?\s*\w+\b/g, ' ');
  a = a.replace(/#?\s*\w+\s*(?=-\s*\d)/g, ' '); // "Unit5 -" style
  a = a.replace(/#(\w+)\b/g, ' ');              // "#5"
  // Drop Canadian postal codes that may be inline in the address line
  a = a.replace(/\b[a-z]\d[a-z]\s?\d[a-z]\d\b/g, ' ');
  const tokens = a.split(' ').filter(Boolean).map(canonicalStreet);
  const hasStreetNumber = /\d/.test(tokens.join(' '));
  const city = norm(lead.city);
  const key = [tokens.join(' '), city].filter(Boolean).join(' | ');
  return { key, valid: hasStreetNumber && tokens.length >= 2 };
}

function normalizedTokensMatch(a: string, b: string): boolean {
  const ta = tokenSet(a), tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0) return false;
  if (ta.size !== tb.size) return false;
  for (const t of ta) if (!tb.has(t)) return false;
  return true;
}

const REASONS = [
  'Same email address',
  'Same phone number',
  'Same service address',
  'Same name, different contact details',
] as const;

function reasonFor(lead: LeadLike, c: LeadLike): { reason: string; priority: number } | null {
  const cEmail = customerMatchEmail(c.email);
  const lEmail = customerMatchEmail(lead.email);
  if (cEmail && lEmail && cEmail === lEmail) return { reason: REASONS[0], priority: 0 };

  const cPhone = phoneDigits(c.phone);
  const lPhone = phoneDigits(lead.phone);
  if (cPhone && lPhone && cPhone === lPhone) return { reason: REASONS[1], priority: 1 };

  const cf = addressFingerprint(c);
  const lf = addressFingerprint(lead);
  if (cf.valid && lf.valid) {
    if (cf.key === lf.key) return { reason: REASONS[2], priority: 2 };
    if (similarity(cf.key, lf.key) >= 0.85) return { reason: REASONS[2], priority: 2 };
  }

  // Same contact name + different contact details, anchored by region/city/postal
  // to avoid matching two unrelated "John Smith" leads.
  const cName = norm(c.customer_name);
  const lName = norm(lead.customer_name);
  if (cName && lName && normalizedTokensMatch(cName, lName)) {
    const contactDiffers =
      (cEmail && lEmail && cEmail !== lEmail) ||
      (cPhone && lPhone && cPhone !== lPhone);
    // If one has no contact info on file, treat as still worth flagging.
    const contactMissing = !lEmail && !lPhone;
    const anchor =
      (c.region && lead.region && norm(c.region) === norm(lead.region)) ||
      (c.city && lead.city && norm(c.city) === norm(lead.city)) ||
      (c.postal_code && lead.postal_code && norm(c.postal_code) === norm(lead.postal_code)) ||
      (cf.valid && lf.valid && similarity(cf.key, lf.key) >= 0.4);
    if ((contactDiffers || contactMissing) && anchor) {
      return { reason: REASONS[3], priority: 3 };
    }
  }

  return null;
}

export function findDuplicateClient(
  candidate: LeadLike,
  existingLeads: LeadLike[]
): DuplicateClientMatch | null {
  let best: DuplicateClientMatch | null = null;
  for (const l of existingLeads) {
    if (!l || l.id === candidate.id) continue;
    const m = reasonFor(l, candidate);
    if (!m) continue;
    if (!best || m.priority < best.priority) {
      best = { lead: l, reason: m.reason, priority: m.priority };
    }
  }
  return best;
}

/**
 * Group leads into duplicate-CLIENT clusters (for the Duplicate Client Review
 * tab + the data-admin digest). Mirrors the single-pair matcher but produces
 * transitive groups so a 3-way client relationship shows as one cluster.
 */
export function findDuplicateClientGroups(leads: LeadLike[]) {
  const groups: { id: string; reason: string; leads: LeadLike[] }[] = [];
  const visited = new Set<string>();
  const byEmail = new Map<string, LeadLike[]>();
  const byPhone = new Map<string, LeadLike[]>();
  const byAddr = new Map<string, LeadLike[]>();

  const keyOf = (lead: LeadLike, field: 'email' | 'phone' | 'addr'): string | null => {
    if (field === 'email') return customerMatchEmail(lead.email) || null;
    if (field === 'phone') {
      const d = phoneDigits(lead.phone);
      return d || null;
    }
    const f = addressFingerprint(lead);
    return f.valid ? f.key : null;
  };

  leads.forEach((l) => {
    for (const field of ['email', 'phone', 'addr'] as const) {
      const k = keyOf(l, field);
      if (!k) continue;
      const map = field === 'email' ? byEmail : field === 'phone' ? byPhone : byAddr;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(l);
    }
  });

  const REASON_BY_FIELD: Record<string, string> = {
    email: 'Same email address',
    phone: 'Same phone number',
    addr: 'Same service address',
  };

  // Union-find for transitive grouping
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let cur = x;
    while (parent.get(cur) && parent.get(cur) !== cur) cur = parent.get(cur)!;
    return cur;
  };
  const union = (a: string, b: string) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const memberReason = new Map<string, string>(); // lead id -> highest-priority reason

  const applyGroup = (members: LeadLike[], reason: string, priority: number) => {
    if (members.length < 2) return;
    members.forEach((m) => {
      if (m.id) {
        union(members[0].id!, m.id);
        const cur = memberReason.get(m.id);
        if (cur === undefined || priority < (REASONS.indexOf(cur as any) >= 0 ? REASONS.indexOf(cur as any) : 99)) {
          memberReason.set(m.id, reason);
        }
      }
    });
  };

  byEmail.forEach((m) => applyGroup(m, 'Same email address', 0));
  byPhone.forEach((m) => applyGroup(m, 'Same phone number', 1));
  byAddr.forEach((m) => applyGroup(m, 'Same service address', 2));

  // Name + different contact details — pairwise O(n^2) over unvisited-by-strong-rule leads
  const named = leads.filter((l) => l.id && norm(l.customer_name));
  const nameGroups = new Map<string, LeadLike[]>();
  for (let i = 0; i < named.length; i++) {
    for (let j = i + 1; j < named.length; j++) {
      const a = named[i], b = named[j];
      if (normalizedTokensMatch(norm(a.customer_name), norm(b.customer_name))) {
        const contactDiffers =
          (customerMatchEmail(a.email) && customerMatchEmail(b.email) && customerMatchEmail(a.email) !== customerMatchEmail(b.email)) ||
          (phoneDigits(a.phone) && phoneDigits(b.phone) && phoneDigits(a.phone) !== phoneDigits(b.phone));
        const anchor =
          (a.region && b.region && norm(a.region) === norm(b.region)) ||
          (a.city && b.city && norm(a.city) === norm(b.city)) ||
          (a.postal_code && b.postal_code && norm(a.postal_code) === norm(b.postal_code)) ||
          (addressFingerprint(a).valid && addressFingerprint(b).valid && similarity(addressFingerprint(a).key, addressFingerprint(b).key) >= 0.4);
        if (contactDiffers && anchor) {
          union(a.id!, b.id!);
          [a.id, b.id].forEach((id) => { if (id && !memberReason.has(id)) memberReason.set(id, 'Same name, different contact details'); });
        }
      }
    }
  }

  // Collect groups by root, picking the best reason label
  const byRoot = new Map<string, LeadLike[]>();
  leads.forEach((l) => {
    if (!l.id) return;
    const r = find(l.id);
    if (!r) return;
    if (!byRoot.has(r)) byRoot.set(r, []);
    byRoot.get(r)!.push(l);
  });

  byRoot.forEach((members) => {
    if (members.length < 2) return;
    // Best reason = highest priority among member reasons present
    let best = 'Duplicate client';
    let bestP = 99;
    members.forEach((m) => {
      const r = m.id ? memberReason.get(m.id) : null;
      if (r) {
        const p = (REASONS as readonly string[]).indexOf(r);
        if (p >= 0 && p < bestP) { bestP = p; best = r; }
      }
    });
    const id = members.map((m) => m.id).filter(Boolean).sort().join('|');
    groups.push({ id, reason: best, leads: members });
  });

  return groups;
}