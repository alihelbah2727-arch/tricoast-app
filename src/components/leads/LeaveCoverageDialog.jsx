import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/components/ui/use-toast';
import { useAllUsers } from '@/lib/useAllUsers';
import { UserCog, Loader2, Store } from 'lucide-react';

const OPEN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Sent'];

export default function LeaveCoverageDialog({ rep, leaveStart, leaveEnd, onClose }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [coverageEmail, setCoverageEmail] = useState('');
  const [distributeMode, setDistributeMode] = useState(false);
  const [distribReps, setDistribReps] = useState([]);
  const [perStore, setPerStore] = useState({}); // { [store_number]: covering_rep_email }

  const { data: users = [] } = useAllUsers();
  const otherReps = users
    .filter(u => u.email && u.email !== rep?.email && (u.role === 'user' || u.role === 'consultant'))
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));

  const repNameOf = (email) => otherReps.find(u => u.email === email)?.full_name || email;

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leave-coverage-leads', rep?.email],
    queryFn: () => base44.entities.Lead.filter(
      { assigned_to_email: rep.email, status: { $in: OPEN_STATUSES } },
      '-created_date',
      500
    ),
    enabled: !!rep?.email,
  });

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

  const buildStoreCoverage = () => {
    if (repStores.length === 0) return [];
    if (distributeMode && distribReps.length > 0) {
      return repStores.map((s, i) => {
        const email = distribReps[i % distribReps.length];
        return { store_number: s.store_number, covering_rep_email: email, covering_rep_name: repNameOf(email) };
      });
    }
    return repStores.map(s => {
      const email = perStore[s.store_number] || coverageEmail;
      return { store_number: s.store_number, covering_rep_email: email, covering_rep_name: repNameOf(email) };
    });
  };

  const assignMutation = useMutation({
    mutationFn: async () => {
      const cov = otherReps.find(u => u.email === coverageEmail);
      const res = await base44.functions.invoke('assignLeaveCoverage', {
        rep_email: rep.email,
        coverage_rep_email: coverageEmail,
        coverage_rep_name: cov?.full_name || '',
        coverage_end_date: leaveEnd || null,
        store_coverage: buildStoreCoverage(),
      });
      return res?.data || res;
    },
    onSuccess: (data) => {
      toast({
        title: 'Coverage assigned',
        description: `${data?.reassigned_count ?? 0} lead(s) and ${data?.store_covered_count ?? 0} store(s) reassigned to ${coverageEmail} until ${leaveEnd || '—'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['leave-coverage-leads'] });
      queryClient.invalidateQueries({ queryKey: ['rep-capacity-leads'] });
      queryClient.invalidateQueries({ queryKey: ['rep-capacity-configs'] });
      queryClient.invalidateQueries({ queryKey: ['stores'] });
      queryClient.invalidateQueries({ queryKey: ['store-assignments'] });
      onClose();
    },
    onError: e => toast({ variant: 'destructive', title: 'Could not assign coverage', description: e?.message || 'Try again' }),
  });

  const toggleDistribRep = (email) =>
    setDistribReps(prev => prev.includes(email) ? prev.filter(e => e !== email) : [...prev, email]);

  const count = leads.length;
  const hasReassignable = count > 0 || repStores.length > 0;
  const labelParts = [];
  if (count > 0) labelParts.push(`${count} lead${count === 1 ? '' : 's'}`);
  if (repStores.length > 0) labelParts.push(`${repStores.length} store${repStores.length === 1 ? '' : 's'}`);
  const reassignLabel = labelParts.length ? `Reassign ${labelParts.join(' + ')}` : 'Reassign';

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserCog className="w-4 h-4 text-primary" /> Assign Leave Coverage</DialogTitle>
          <DialogDescription>
            {rep?.full_name || rep?.email} is on leave{leaveEnd ? ` until ${leaveEnd}` : ''}. Temporarily reassign their open leads and their stores to another rep — they revert automatically on the leave end date.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {isLoading
              ? 'Counting open leads…'
              : `${count} open lead${count === 1 ? '' : 's'} and ${repStores.length} store${repStores.length === 1 ? '' : 's'} will be reassigned.`}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Covering rep (for leads)</Label>
            <Select value={coverageEmail} onValueChange={setCoverageEmail}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select a rep to cover leads" /></SelectTrigger>
              <SelectContent>
                {otherReps.map(u => (
                  <SelectItem key={u.email} value={u.email}>{u.full_name || u.email}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {repStores.length > 0 && (
            <div className="border-t pt-3 space-y-3">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-muted-foreground" />
                <h4 className="text-xs font-semibold">Store coverage</h4>
              </div>
              <p className="text-[11px] text-muted-foreground -mt-2">
                Temporarily adds covering reps to {rep?.full_name || 'this rep'}'s stores so new store leads still route. Stores revert automatically when the leave ends.
              </p>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox checked={distributeMode} onCheckedChange={v => setDistributeMode(!!v)} />
                <span>Distribute stores among multiple reps (round-robin)</span>
              </label>

              {distributeMode ? (
                <div className="space-y-2">
                  <Label className="text-[11px] text-muted-foreground">Distribute among these reps</Label>
                  <div className="grid grid-cols-1 gap-0.5 max-h-40 overflow-y-auto border rounded p-1">
                    {otherReps.map(u => {
                      const checked = distribReps.includes(u.email);
                      return (
                        <label key={u.email} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-muted/40 cursor-pointer text-xs">
                          <Checkbox checked={checked} onCheckedChange={() => toggleDistribRep(u.email)} />
                          <span>{u.full_name || u.email}</span>
                        </label>
                      );
                    })}
                  </div>
                  {distribReps.length === 0 && (
                    <p className="text-[10px] text-red-600">Select at least one rep.</p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto border rounded-md p-1">
                  {repStores.map(s => (
                    <div key={s.id} className="flex items-center gap-2 px-1 py-1 text-xs">
                      <div className="flex-1 min-w-0">
                        <p className="font-mono font-semibold">{s.store_number}</p>
                        <p className="text-muted-foreground text-[11px] truncate">{s.store_name}</p>
                      </div>
                      <Select
                        value={perStore[s.store_number] || coverageEmail}
                        onValueChange={v => setPerStore(prev => ({ ...prev, [s.store_number]: v }))}
                      >
                        <SelectTrigger className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {otherReps.map(u => (
                            <SelectItem key={u.email} value={u.email}>{u.full_name || u.email}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {leaveEnd && (
            <div className="text-[11px] text-muted-foreground">
              Reverts to {rep?.full_name || rep?.email} on <strong>{leaveEnd}</strong>.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!coverageEmail || !hasReassignable || assignMutation.isPending || (distributeMode && distribReps.length === 0)}
            onClick={() => assignMutation.mutate()}
          >
            {assignMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
            {reassignLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}