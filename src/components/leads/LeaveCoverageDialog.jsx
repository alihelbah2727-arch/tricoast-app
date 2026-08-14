import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { useAllUsers } from '@/lib/useAllUsers';
import { UserCog, Loader2 } from 'lucide-react';

const OPEN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Sent'];

export default function LeaveCoverageDialog({ rep, leaveStart, leaveEnd, onClose }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [coverageEmail, setCoverageEmail] = useState('');

  const { data: users = [] } = useAllUsers();
  const otherReps = users
    .filter(u => u.email && u.email !== rep?.email && (u.role === 'user' || u.role === 'consultant'))
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leave-coverage-leads', rep?.email],
    queryFn: () => base44.entities.Lead.filter(
      { assigned_to_email: rep.email, status: { $in: OPEN_STATUSES } },
      '-created_date',
      500
    ),
    enabled: !!rep?.email,
  });

  const assignMutation = useMutation({
    mutationFn: async () => {
      const cov = otherReps.find(u => u.email === coverageEmail);
      const res = await base44.functions.invoke('assignLeaveCoverage', {
        rep_email: rep.email,
        coverage_rep_email: coverageEmail,
        coverage_rep_name: cov?.full_name || '',
        coverage_end_date: leaveEnd || null,
      });
      return res?.data || res;
    },
    onSuccess: (data) => {
      toast({
        title: 'Coverage assigned',
        description: `${data?.reassigned_count ?? 0} lead(s) temporarily reassigned to ${coverageEmail} until ${leaveEnd || '—'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['leave-coverage-leads'] });
      queryClient.invalidateQueries({ queryKey: ['rep-capacity-leads'] });
      queryClient.invalidateQueries({ queryKey: ['rep-capacity-configs'] });
      onClose();
    },
    onError: e => toast({ variant: 'destructive', title: 'Could not assign coverage', description: e?.message || 'Try again' }),
  });

  const count = leads.length;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserCog className="w-4 h-4 text-primary" /> Assign Leave Coverage</DialogTitle>
          <DialogDescription>
            {rep?.full_name || rep?.email} is on leave{leaveEnd ? ` until ${leaveEnd}` : ''}. Temporarily reassign their open leads to another rep — they revert automatically on the leave end date.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {isLoading ? 'Counting open leads…' : `${count} open lead${count === 1 ? '' : 's'} will be reassigned.`}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Covering rep</Label>
            <Select value={coverageEmail} onValueChange={setCoverageEmail}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select a rep to cover" /></SelectTrigger>
              <SelectContent>
                {otherReps.map(u => (
                  <SelectItem key={u.email} value={u.email}>{u.full_name || u.email}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {leaveEnd && (
            <div className="text-[11px] text-muted-foreground">
              Reverts to {rep?.full_name || rep?.email} on <strong>{leaveEnd}</strong>.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!coverageEmail || count === 0 || assignMutation.isPending}
            onClick={() => assignMutation.mutate()}
          >
            {assignMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
            Reassign {count > 0 ? `${count} lead${count === 1 ? '' : 's'}` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}