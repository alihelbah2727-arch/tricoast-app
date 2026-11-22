import { base44 } from '@/api/base44Client';

// The three roles that must each acknowledge a job's scope review.
export const ACK_ROLES = [
  { key: 'scheduling', label: 'Scheduling', short: 'Scheduling', tone: 'blue' },
  { key: 'project_manager', label: 'Project Manager', short: 'PM', tone: 'purple' },
  { key: 'subcontractor', label: 'Subcontractor', short: 'Subcontractor', tone: 'emerald' },
];

export const ACK_TONE = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

/** Which acknowledgement role the signed-in user acts as (null for other roles). */
export function resolveAckRole(user) {
  const role = (user?.role || '').toLowerCase();
  if (role === 'scheduling') return 'scheduling';
  if (role === 'project_manager' || role === 'senior_project_manager') return 'project_manager';
  if (role === 'subcontractor') return 'subcontractor';
  return null;
}

export const ackKey = (quoteId, role) => `${quoteId}::${role}`;

export function indexAcks(acks = []) {
  const map = {};
  acks.forEach(a => {
    if (a?.quote_id && a?.role) map[ackKey(a.quote_id, a.role)] = a;
  });
  return map;
}

/** Role-by-role status for one job, plus whether all three have acknowledged. */
export function ackStatusFor(ackMap, quoteId) {
  const roles = ACK_ROLES.map(r => {
    const rec = ackMap[ackKey(quoteId, r.key)];
    return {
      ...r,
      acked: !!rec?.acknowledged,
      by: rec?.acknowledged_by_name || rec?.acknowledged_by_email || '',
      at: rec?.acknowledged_at || null,
    };
  });
  const done = roles.filter(r => r.acked).length;
  return { roles, done, complete: done === ACK_ROLES.length };
}

export async function fetchAcksForQuotes(quoteIds = []) {
  if (!quoteIds.length) return [];
  return base44.entities.ScopeReviewAck.filter({ quote_id: { $in: quoteIds.slice(0, 150) } }, '-created_date', 500);
}

export async function fetchAcksForQuote(quoteId) {
  if (!quoteId) return [];
  return base44.entities.ScopeReviewAck.filter({ quote_id: quoteId }, '-created_date', 20);
}

/** Records the signed-in user's acknowledgement for their role on this job. */
export async function saveScopeAck({ quote, role, user }) {
  if (!quote?.id || !role) throw new Error('Missing job or role');
  const existing = await base44.entities.ScopeReviewAck.filter({ quote_id: quote.id, role }, '-created_date', 1);
  const payload = {
    acknowledged: true,
    acknowledged_by_email: user?.email || '',
    acknowledged_by_name: user?.full_name || '',
    acknowledged_at: new Date().toISOString(),
  };
  if (existing[0]) return base44.entities.ScopeReviewAck.update(existing[0].id, payload);
  return base44.entities.ScopeReviewAck.create({
    quote_id: quote.id,
    quote_number: quote.quote_number || '',
    customer_name: quote.customer_name || '',
    role,
    ...payload,
  });
}