import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { useToast } from '@/components/ui/use-toast';
import { useAllUsers } from '@/lib/useAllUsers';
import { formatPersonName } from '@/lib/displayName';
import { UserCog, Loader2, Store, ChevronsUpDown } from 'lucide-react';

export default function LeaveCoverageDialog({ rep, leaveStart, leaveEnd, onClose }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // applyToAll: when true, the same set of covering reps is applied to every store.
  // Otherwise each store selects its own set of covering reps (multi-select).
  const [applyToAll, setApplyToAll] = useState(false);
  const [globalReps, setGlobalReps] = useState([]); // string[]
  // perStore: { [store_number]: string[] }
  const [perStore, setPerStore] = useState({});

  const { data: users = [] } = useAllUsers();
  const otherReps = users
    .filter(u => u.email && u.email !== rep?.email && (u.role === 'user' || u.role === 'consultant'))
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));

  const repNameOf = (email) => formatPersonName(otherReps.find(u => u.email === email)?.full_name) || email;

  const { data: stores = [] } = useQuery({
    queryKey: ['stores'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 1000),
  });

  const repStores = useMemo(() => {
    if (!rep?.email || !Array.isArray(stores)) return [];
    const k = rep.email.toLowerCase();
    return stores.filter(s =>
      (Array.isArray(s.representative_emails) ? s.representative_emails : [])
        .some(e => String(e).toLowerCase() === k)
    );
  }, [stores, rep]);

  const repsFor = (storeNumber) => (applyToAll ? globalReps : perStore[storeNumber] || []);

  const buildStoreCoverage = () => {
    const entries = [];
    for (const s of repStores) {
      for (const email of repsFor(s.store_number)) {
        entries.push({ store_number: s.store_number, covering_rep_email: email, covering_rep_name: repNameOf(email) });
      }
    }
    return entries;
  };

  const totalSelected = repStores.reduce((sum, s) => sum + repsFor(s.store_number).length, 0);

  const assignMutation = useMutation({
    mutationFn: async () => {
      const res = await base44.functions.invoke('assignLeaveCoverage', {
        rep_email: rep.email,
        coverage_end_date: leaveEnd || null,
        store_coverage: buildStoreCoverage(),
      });
      return res?.data || res;
    },
    onSuccess: (data) => {
      toast({
        title: 'Coverage assigned',
        description: `New leads from ${data?.store_covered_count ?? 0} store(s) will route to the covering rep(s) until ${leaveEnd || '—'}. Existing leads stay with ${formatPersonName(rep?.full_name) || rep?.email}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['stores'] });
      queryClient.invalidateQueries({ queryKey: ['store-assignments'] });
      queryClient.invalidateQueries({ queryKey: ['rep-capacity-configs'] });
      onClose();
    },
    onError: e => toast({ variant: 'destructive', title: 'Could not assign coverage', description: e?.message || 'Try again' }),
  });

  const toggleStoreRep = (storeNumber, email) =>
    setPerStore(prev => {
      const cur = prev[storeNumber] || [];
      return { ...prev, [storeNumber]: cur.includes(email) ? cur.filter(e => e !== email) : [...cur, email] };
    });

  const toggleGlobalRep = (email) =>
    setGlobalReps(prev => prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]);

  const disabled = assignMutation.isPending || totalSelected === 0;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserCog className="w-4 h-4 text-primary" /> Assign Leave Coverage</DialogTitle>
          <DialogDescription>
            {formatPersonName(rep?.full_name) || rep?.email} is on leave{leaveEnd ? ` until ${leaveEnd}` : ''}. Add covering rep(s) to their stores so new inbound leads route to them — existing leads stay with {formatPersonName(rep?.full_name) || rep?.email}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {repStores.length === 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {formatPersonName(rep?.full_name) || rep?.email} has no stores assigned, so there's nothing to cover.
            </div>
          ) : (
            <div className="border-t pt-3 space-y-3">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-muted-foreground" />
                <h4 className="text-xs font-semibold">Store coverage</h4>
              </div>
              <p className="text-[11px] text-muted-foreground -mt-2">
                Select one or more covering reps per store. New leads from each store round-robin among the selected reps; {formatPersonName(rep?.full_name) || rep?.email} is skipped while on leave. Stores revert automatically when the leave ends.
              </p>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox checked={applyToAll} onCheckedChange={v => setApplyToAll(!!v)} />
                <span>Apply the same covering reps to all stores</span>
              </label>

              {applyToAll ? (
                <div className="space-y-2">
                  <Label className="text-[11px] text-muted-foreground">Covering reps for all stores</Label>
                  <div className="grid grid-cols-1 gap-0.5 max-h-40 overflow-y-auto border rounded p-1">
                    {otherReps.map(u => {
                      const checked = globalReps.includes(u.email);
                      return (
                        <label key={u.email} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-muted/40 cursor-pointer text-xs">
                          <Checkbox checked={checked} onCheckedChange={() => toggleGlobalRep(u.email)} />
                          <span>{formatPersonName(u.full_name) || u.email}</span>
                        </label>
                      );
                    })}
                  </div>
                  {globalReps.length === 0 && <p className="text-[10px] text-red-600">Select at least one rep.</p>}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto border rounded-md p-1">
                  {repStores.map(s => {
                    const sel = perStore[s.store_number] || [];
                    return (
                      <div key={s.id} className="flex items-start gap-2 px-1 py-1 text-xs">
                        <div className="flex-1 min-w-0 pt-1">
                          <p className="font-mono font-semibold">{s.store_number}</p>
                          <p className="text-muted-foreground text-[11px] truncate">{s.store_name}</p>
                        </div>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" size="sm" className="h-8 text-xs gap-1">
                              {sel.length === 0 ? 'Select reps' : `${sel.length} rep${sel.length === 1 ? '' : 's'}`}
                              <ChevronsUpDown className="w-3 h-3 opacity-60" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="w-64 p-1 max-h-56 overflow-y-auto">
                            {otherReps.map(u => {
                              const checked = sel.includes(u.email);
                              return (
                                <label key={u.email} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted/40 cursor-pointer text-xs">
                                  <Checkbox checked={checked} onCheckedChange={() => toggleStoreRep(s.store_number, u.email)} />
                                  <span>{formatPersonName(u.full_name) || u.email}</span>
                                </label>
                              );
                            })}
                          </PopoverContent>
                        </Popover>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {leaveEnd && (
            <div className="text-[11px] text-muted-foreground">
              Reverts to {formatPersonName(rep?.full_name) || rep?.email} on <strong>{leaveEnd}</strong>.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={disabled} onClick={() => assignMutation.mutate()}>
            {assignMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
            {totalSelected > 0 ? `Assign coverage (${totalSelected})` : 'Assign coverage'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}