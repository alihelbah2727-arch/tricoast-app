import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Users, Eye, Link2, CheckCircle2, Phone, Mail, MapPin, Hash, Search } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { filterIntakeLeads } from '@/lib/leadIntakeScope';
import { customerMatchEmail } from '@/lib/genericEmail';
import { formatPersonName } from '@/lib/displayName';

// --- Duplicate-CLIENT helpers (mirror shared/duplicateClientMatch.ts) ---
const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const tokenSet = (s) => new Set(norm(s).split(' ').filter(Boolean));
const similarity = (a, b) => {
  const ta = tokenSet(a), tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  ta.forEach((t) => { if (tb.has(t)) inter++; });
  return inter / (ta.size + tb.size - inter);
};
const phoneDigits = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d; };

const STREET_SUFFIX = {
  street: 'st', avenue: 'ave', boulevard: 'blvd', road: 'rd', drive: 'dr',
  lane: 'ln', court: 'ct', crescent: 'cres', place: 'pl', terrace: 'ter', highway: 'hwy', circle: 'cir',
};
const canonStreet = (t) => STREET_SUFFIX[t] || t;

function addressFingerprint(l) {
  let a = norm(l.address);
  a = a.replace(/\b(uni[a-z]*|apts|apartments|suites|ste|rooms|rm|fl|dept|level)\s*#?\s*\w+\b/g, ' ');
  a = a.replace(/#(\w+)\b/g, ' ');
  a = a.replace(/\b[a-z]\d[a-z]\s?\d[a-z]\d\b/g, ' ');
  const tokens = a.split(' ').filter(Boolean).map(canonStreet);
  const hasStreetNumber = /\d/.test(tokens.join(' '));
  const city = norm(l.city);
  const key = [tokens.join(' '), city].filter(Boolean).join(' | ');
  return { key, valid: hasStreetNumber && tokens.length >= 2 };
}

function tokensMatch(a, b) {
  const ta = tokenSet(a), tb = tokenSet(b);
  if (ta.size === 0 || tb.size === 0 || ta.size !== tb.size) return false;
  for (const t of ta) if (!tb.has(t)) return false;
  return true;
}

const REASON_PRIORITY = [
  'Same email address',
  'Same phone number',
  'Same service address',
  'Same name, different contact details',
];

/**
 * Groups leads into duplicate-CLIENT clusters (transitive). A lead belongs to
 * a cluster when it shares an email, phone, or unit-insensitive service
 * address with another lead, or shares a contact name + different contact
 * details anchored by region/city/postal/weak address.
 */
export function findDuplicateGroups(leads) {
  const parent = new Map();
  const find = (x) => { let c = x; while (parent.has(c) && parent.get(c) !== c) c = parent.get(c); return c; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  const memberReason = new Map();
  const setReason = (id, r) => {
    const cur = memberReason.get(id);
    const cp = cur ? REASON_PRIORITY.indexOf(cur) : 99;
    const np = REASON_PRIORITY.indexOf(r);
    if (np >= 0 && (cur === undefined || np < cp)) memberReason.set(id, r);
  };

  // Email groups
  const byEmail = new Map();
  // Generic inboxes (info@homedepot.com, na@noname.com, 123@email.com) are
  // ignored so they never cluster unrelated leads together.
  leads.forEach((l) => { const k = customerMatchEmail(l.email); if (k) { if (!byEmail.has(k)) byEmail.set(k, []); byEmail.get(k).push(l); } });
  byEmail.forEach((m) => { if (m.length >= 2) m.forEach((x) => { if (x.id) { union(m[0].id, x.id); setReason(x.id, 'Same email address'); } }); });

  // Phone groups
  const byPhone = new Map();
  leads.forEach((l) => { const k = phoneDigits(l.phone); if (k) { if (!byPhone.has(k)) byPhone.set(k, []); byPhone.get(k).push(l); } });
  byPhone.forEach((m) => { if (m.length >= 2) m.forEach((x) => { if (x.id) { union(m[0].id, x.id); setReason(x.id, 'Same phone number'); } }); });

  // Service-address groups
  const byAddr = new Map();
  leads.forEach((l) => { const f = addressFingerprint(l); if (f.valid) { if (!byAddr.has(f.key)) byAddr.set(f.key, []); byAddr.get(f.key).push(l); } });
  byAddr.forEach((m) => {
    if (m.length < 2) return;
    m.forEach((x) => { if (x.id) { union(m[0].id, x.id); setReason(x.id, 'Same service address'); } });
  });
  // Near address (high similarity, e.g. suffix spelling handled by canon, but allow 0.85)
  const addrLeads = leads.map((l) => ({ l, f: addressFingerprint(l) })).filter((x) => x.f.valid);
  for (let i = 0; i < addrLeads.length; i++) {
    for (let j = i + 1; j < addrLeads.length; j++) {
      const a = addrLeads[i], b = addrLeads[j];
      if (a.l.id && b.l.id && similarity(a.f.key, b.f.key) >= 0.85) {
        union(a.l.id, b.l.id); setReason(a.l.id, 'Same service address'); setReason(b.l.id, 'Same service address');
      }
    }
  }

  // Same name + different contact details, anchored
  const allNamed = leads.filter((l) => l.id && norm(l.customer_name));
  for (let i = 0; i < allNamed.length; i++) {
    for (let j = i + 1; j < allNamed.length; j++) {
      const a = allNamed[i], b = allNamed[j];
      if (!tokensMatch(norm(a.customer_name), norm(b.customer_name))) continue;
      const ce = customerMatchEmail(a.email) && customerMatchEmail(b.email) && customerMatchEmail(a.email) !== customerMatchEmail(b.email);
      const cp = phoneDigits(a.phone) && phoneDigits(b.phone) && phoneDigits(a.phone) !== phoneDigits(b.phone);
      const anchor =
        (a.region && b.region && norm(a.region) === norm(b.region)) ||
        (a.city && b.city && norm(a.city) === norm(b.city)) ||
        (a.postal_code && b.postal_code && norm(a.postal_code) === norm(b.postal_code)) ||
        (addressFingerprint(a).valid && addressFingerprint(b).valid && similarity(addressFingerprint(a).key, addressFingerprint(b).key) >= 0.4);
      if ((ce || cp) && anchor) {
        union(a.id, b.id); setReason(a.id, 'Same name, different contact details'); setReason(b.id, 'Same name, different contact details');
      }
    }
  }

  const byRoot = new Map();
  leads.forEach((l) => { if (!l.id) return; const r = find(l.id); if (r) { if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(l); } });

  const groups = [];
  byRoot.forEach((members) => {
    if (members.length < 2) return;
    let best = 'Duplicate client', bestP = 99;
    members.forEach((m) => { const r = m.id ? memberReason.get(m.id) : null; if (r) { const p = REASON_PRIORITY.indexOf(r); if (p >= 0 && p < bestP) { bestP = p; best = r; } } });
    groups.push({ id: members.map((m) => m.id).sort().join('|'), reason: best, leads: members });
  });
  return groups;
}

export default function DuplicatesReview() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads'],
    queryFn: () => base44.entities.Lead.list('-updated_date', 2000),
  });
  const [search, setSearch] = useState('');
  const [reasonFilter, setReasonFilter] = useState('All');
  const [dismissed, setDismissed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dup-client-dismissed') || '{}'); }
    catch { return {}; }
  });

  const REASONS = ['All', 'Same email address', 'Same phone number', 'Same service address', 'Same name, different contact details'];

  const groupLatestDate = (g) => Math.max(...g.leads.map((l) => new Date(l.updated_date || l.created_date || 0).getTime() || 0));

  const parsedLeads = useMemo(() => filterIntakeLeads(leads), [leads]);

  const allGroups = useMemo(() => {
    const found = findDuplicateGroups(parsedLeads).filter((g) => !dismissed[g.id]);
    return found.sort((a, b) => groupLatestDate(b) - groupLatestDate(a));
  }, [parsedLeads, dismissed]);

  const byReason = useMemo(() => {
    const counts = {};
    REASONS.forEach((r) => r !== 'All' && (counts[r] = 0));
    allGroups.forEach((g) => { counts[g.reason] = (counts[g.reason] || 0) + 1; });
    return counts;
  }, [allGroups]);

  const totalLeadsFlagged = useMemo(() => allGroups.reduce((sum, g) => sum + g.leads.length, 0), [allGroups]);
  const totalClients = allGroups.length;

  const groups = useMemo(() => {
    return allGroups.filter((g) => {
      if (reasonFilter !== 'All' && g.reason !== reasonFilter) return false;
      if (!search.trim()) return true;
      return g.leads.some((l) =>
        (l.customer_name || '').toLowerCase().includes(search.toLowerCase()) ||
        (l.email || '').toLowerCase().includes(search.toLowerCase()) ||
        (l.address || '').toLowerCase().includes(search.toLowerCase())
      );
    });
  }, [allGroups, reasonFilter, search]);

  const persistDismiss = (next) => {
    setDismissed(next);
    localStorage.setItem('dup-client-dismissed', JSON.stringify(next));
  };

  const linkMutation = useMutation({
    mutationFn: async ({ parent, child }) => {
      await base44.entities.Lead.update(child.id, { parent_lead_id: parent.id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      toast({ title: 'Linked as child lead' });
    },
    onError: () => toast({ title: 'Failed to link', variant: 'destructive' }),
  });

  const dismiss = (g) => persistDismiss({ ...dismissed, [g.id]: true });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="w-4 h-4 text-primary" /> Duplicate Client Review
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Scans email-parsed leads to identify the SAME client across multiple lead records — same/similar service address (incl. unit-number differences), same email, same phone, or same name with different contact details. Linked leads keep the original rep. Admin-only.
            </p>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name, email, address…"
              className="h-9 w-full sm:w-64 pl-8 pr-3 text-sm border border-input rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isLoading && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Duplicate Clients', value: totalClients, tone: 'text-red-600 bg-red-50' },
                { label: 'Leads Flagged', value: totalLeadsFlagged, tone: 'text-amber-600 bg-amber-50' },
                { label: 'Email Matches', value: byReason['Same email address'] || 0, tone: 'text-blue-600 bg-blue-50' },
                { label: 'Address Matches', value: byReason['Same service address'] || 0, tone: 'text-teal-600 bg-teal-50' },
              ].map((card) => (
                <div key={card.label} className={`rounded-lg border p-3 ${card.tone}`}>
                  <div className="text-2xl font-semibold leading-none">{card.value}</div>
                  <div className="text-xs mt-1 opacity-80">{card.label}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => setReasonFilter(r)}
                  className={`h-7 px-2.5 text-xs rounded-md border transition-colors ${
                    reasonFilter === r
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground border-input hover:bg-muted'
                  }`}
                >
                  {r}
                  {r !== 'All' && <span className="ml-1.5 opacity-80">({byReason[r] || 0})</span>}
                </button>
              ))}
            </div>
          </>
        )}
        {isLoading ? (
          <div className="text-sm text-muted-foreground py-6 text-center">Scanning leads for duplicate clients…</div>
        ) : groups.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-4 py-3">
            <CheckCircle2 className="w-4 h-4" /> No duplicate clients detected. Nice work!
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.id} className="border rounded-lg p-3 space-y-2 bg-muted/30">
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="gap-1.5">
                  <Users className="w-3 h-3" /> {g.reason} · {g.leads.length} leads
                </Badge>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => dismiss(g)} className="h-7 text-xs">
                    Dismiss
                  </Button>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {g.leads.map((l, idx) => (
                  <div key={l.id} className="border rounded-md p-3 bg-card space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-sm">{l.customer_name}</div>
                      {l.lead_number && <Badge variant="secondary" className="text-xs">#{l.lead_number}</Badge>}
                    </div>
                    <div className="space-y-1 text-xs text-muted-foreground">
                      {l.email && <div className="flex items-center gap-1.5"><Mail className="w-3 h-3" /> {l.email}</div>}
                      {l.phone && <div className="flex items-center gap-1.5"><Phone className="w-3 h-3" /> {l.phone}</div>}
                      {l.address && <div className="flex items-start gap-1.5"><MapPin className="w-3 h-3 mt-0.5" /> {[l.address, l.city, l.postal_code].filter(Boolean).join(', ')}</div>}
                      {l.booking_id && <div className="flex items-center gap-1.5"><Hash className="w-3 h-3" /> {l.booking_id}</div>}
                      {l.store_number && <div className="text-foreground/70">Store #{l.store_number}</div>}
                      {l.assigned_to_name && <div className="text-foreground/70">Rep: {formatPersonName(l.assigned_to_name)}</div>}
                      {l.parent_lead_id && <div className="inline-flex items-center gap-1 text-emerald-700"><Eye className="w-3 h-3" /> Linked to another lead</div>}
                    </div>
                    {idx > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1.5 w-full"
                        disabled={linkMutation.isPending}
                        onClick={() => linkMutation.mutate({ parent: g.leads[0], child: l })}
                      >
                        <Link2 className="w-3 h-3" /> Link under {g.leads[0].customer_name}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
        {Object.keys(dismissed).length > 0 && (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => persistDismiss({})}
            >
              Restore dismissed groups
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}