import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Copy, Eye, Link2, CheckCircle2, Phone, Mail, MapPin, Hash, Search, Trash2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = (s) => new Set(norm(s).split(' ').filter(Boolean));
// Jaccard similarity on token sets
const similarity = (a, b) => {
  const ta = tokens(a), tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  ta.forEach(t => { if (tb.has(t)) inter++; });
  return inter / (ta.size + tb.size - inter);
};

/**
 * Groups leads into potential duplicate clusters.
 * Match rules ( priority ):
 *   1. Exact booking_id
 *   2. Exact email (case-insensitive)
 *   3. Same phone digits
 *   4. Near name+address (name similarity >= 0.7 AND address similarity >= 0.5)
 */
function findDuplicateGroups(leads) {
  const groups = []; // { id, reason, leads: [] }
  const visited = new Set();
  const byBooking = new Map();
  const byEmail = new Map();
  const byPhone = new Map();

  leads.forEach(l => {
    if (l.booking_id) {
      const k = l.booking_id.trim();
      if (!byBooking.has(k)) byBooking.set(k, []);
      byBooking.get(k).push(l);
    }
    if (l.email) {
      const k = norm(l.email);
      if (!byEmail.has(k)) byEmail.set(k, []);
      byEmail.get(k).push(l);
    }
    if (l.phone) {
      const digits = l.phone.replace(/\D/g, '').slice(-10);
      if (digits.length >= 7) {
        if (!byPhone.has(digits)) byPhone.set(digits, []);
        byPhone.get(digits).push(l);
      }
    }
  });

  const addGroup = (key, reason, members) => {
    if (members.length < 2) return;
    const ids = new Set(members.map(m => m.id));
    // skip if every member already belongs to a group (avoid duplicate clusters)
    if ([...ids].every(id => visited.has(id))) return;
    groups.push({ id: key, reason, leads: members });
    ids.forEach(id => visited.add(id));
  };

  byBooking.forEach((members, k) => addGroup(`booking:${k}`, 'Booking ID', members));
  byEmail.forEach((members, k) => addGroup(`email:${k}`, 'Email', members));
  byPhone.forEach((members, k) => addGroup(`phone:${k}`, 'Phone', members));

  // Near name + address (skip already-visited leads to limit the O(n^2) cost)
  const unvisited = leads.filter(l => !visited.has(l.id)).filter(l => l.customer_name);
  for (let i = 0; i < unvisited.length; i++) {
    for (let j = i + 1; j < unvisited.length; j++) {
      const a = unvisited[i], b = unvisited[j];
      if (a.parent_lead_id === b.id || b.parent_lead_id === a.id) continue;
      const nameSim = similarity(a.customer_name, b.customer_name);
      const addrSim = similarity(a.address, b.address);
      if (nameSim >= 0.7 && addrSim >= 0.5) {
        const key = `near:${[a.id, b.id].sort().join('|')}`;
        if (!visited.has(a.id) || !visited.has(b.id)) {
          groups.push({ id: key, reason: 'Name + Address near-match', leads: [a, b] });
          visited.add(a.id); visited.add(b.id);
        }
      }
    }
  }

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
  const [dismissed, setDismissed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dup-dismissed') || '{}'); }
    catch { return {}; }
  });

  const groups = useMemo(() => {
    const all = findDuplicateGroups(leads);
    return all.filter(g => {
      if (dismissed[g.id]) return false;
      if (!search.trim()) return true;
      return g.leads.some(l =>
        (l.customer_name || '').toLowerCase().includes(search.toLowerCase()) ||
        (l.email || '').toLowerCase().includes(search.toLowerCase())
      );
    });
  }, [leads, dismissed, search]);

  const persistDismiss = (next) => {
    setDismissed(next);
    localStorage.setItem('dup-dismissed', JSON.stringify(next));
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

  const [pendingRemove, setPendingRemove] = useState(null);

  const removeDuplicatesMutation = useMutation({
    mutationFn: async (g) => {
      const [keep, ...dups] = g.leads;
      for (const d of dups) {
        await base44.entities.Lead.delete(d.id);
      }
      return { kept: keep, removed: dups.length, groupId: g.id };
    },
    onSuccess: ({ kept, removed, groupId }) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      persistDismiss({ ...dismissed, [groupId]: true });
      toast({ title: 'Duplicates removed', description: `${removed} duplicate lead${removed !== 1 ? 's' : ''} deleted · kept ${kept.customer_name || kept.lead_number || kept.id}` });
      setPendingRemove(null);
    },
    onError: () => toast({ title: 'Failed to remove duplicates', variant: 'destructive' }),
  });

  const dismiss = (g) => persistDismiss({ ...dismissed, [g.id]: true });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Copy className="w-4 h-4 text-primary" /> Duplicate Lead Review
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Potential duplicates flagged by booking ID, email, phone, or name + address near-match. Admin-only — no notifications are sent to reps.
            </p>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Filter groups..."
              className="h-9 w-full sm:w-56 pl-8 pr-3 text-sm border border-input rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="text-sm text-muted-foreground py-6 text-center">Scanning leads for duplicates...</div>
        ) : groups.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-4 py-3">
            <CheckCircle2 className="w-4 h-4" /> No duplicate groups detected. Nice work!
          </div>
        ) : (
          groups.map(g => (
            <div key={g.id} className="border rounded-lg p-3 space-y-2 bg-muted/30">
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="gap-1.5">
                  <Copy className="w-3 h-3" /> {g.reason} · {g.leads.length} leads
                </Badge>
                <div className="flex gap-2">
                  {g.id.startsWith('booking:') && g.leads.length > 1 && (
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 text-red-600 hover:text-red-700 border-red-200 hover:bg-red-50" onClick={() => setPendingRemove(g)}>
                      <Trash2 className="w-3 h-3" /> Remove duplicates
                    </Button>
                  )}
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
                      {l.address && <div className="flex items-start gap-1.5"><MapPin className="w-3 h-3 mt-0.5" /> {l.address}</div>}
                      {l.booking_id && <div className="flex items-center gap-1.5"><Hash className="w-3 h-3" /> {l.booking_id}</div>}
                      {l.assigned_to_name && <div className="text-foreground/70">Rep: {l.assigned_to_name}</div>}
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
        <ConfirmDeleteDialog
          open={!!pendingRemove}
          onCancel={() => setPendingRemove(null)}
          title="Remove duplicate leads?"
          description={
            pendingRemove ? (
              <>
                This will permanently delete the {pendingRemove.leads.length - 1} duplicate lead(s) sharing Booking ID{' '}
                <strong>{pendingRemove.id.replace('booking:', '')}</strong>, keeping the first lead
                ({pendingRemove.leads[0].customer_name || pendingRemove.leads[0].lead_number || pendingRemove.leads[0].id}).
                This action cannot be undone.
              </>
            ) : null
          }
          onConfirm={() => {
            if (pendingRemove) removeDuplicatesMutation.mutate(pendingRemove);
          }}
        />
      </CardContent>
    </Card>
  );
}