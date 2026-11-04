import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Link2, Loader2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { soldJobRevenue } from '@/lib/kpiDefinitions';
import StatusPill from '@/components/StatusPill';
import { useCurrentUser } from '@/lib/useCurrentUser';

/**
 * Admin reconciliation for add-on contracts whose main-job link is missing.
 *
 * Only add-ons that are already flagged as unlinked are listed — linking one
 * sets Quote.parent_quote_id (the existing parent/child relationship) and
 * writes a history entry on the add-on. Nothing is merged, nothing is deleted,
 * and because the job rollup folds each contract once, re-linking can never
 * duplicate a financial entry.
 */
export default function AddOnReconciliationDialog({ open, onOpenChange, quote }) {
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const [workingId, setWorkingId] = useState(null);

  const { data: unlinked = [], isLoading } = useQuery({
    queryKey: ['unlinked-add-on-contracts'],
    queryFn: async () => {
      const page = await base44.entities.Quote.filter(
        { renovation_type: 'AFS Add-on', is_deleted: { $ne: true } },
        { sort: '-created_date', limit: 200 }
      );
      return (page.items || []).filter((q) => !q.parent_quote_id);
    },
    enabled: open,
    staleTime: 30000,
  });

  const rows = useMemo(() => {
    const email = (quote?.customer_email || '').toLowerCase();
    return [...unlinked].sort((a, b) => {
      const sa = email && (a.customer_email || '').toLowerCase() === email ? 1 : 0;
      const sb = email && (b.customer_email || '').toLowerCase() === email ? 1 : 0;
      return sb - sa;
    });
  }, [unlinked, quote?.customer_email]);

  const handleLink = async (child) => {
    setWorkingId(child.id);
    try {
      await base44.entities.Quote.update(child.id, { parent_quote_id: quote.id });
      await base44.entities.QuoteActivityLog.create({
        quote_id: child.id,
        quote_number: child.quote_number,
        actor_email: user?.email || '',
        actor_name: user?.full_name || '',
        action: 'quote_updated',
        description: `Linked to main job ${quote.quote_number || quote.id} — counted as a change order inside that job, not as a separate job.`,
        new_value: quote.quote_number || quote.id,
      });
      toast.success(`${child.quote_number || 'Add-on'} linked to ${quote.quote_number || 'this job'}`);
      await queryClient.invalidateQueries({ queryKey: ['unlinked-add-on-contracts'] });
      await queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', quote.id] });
    } catch (e) {
      toast.error(e?.message || 'Could not link this add-on');
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Unlinked add-ons</DialogTitle>
          <DialogDescription>
            These add-on contracts have no main job yet, so they are counted on their own. Link one to
            <span className="font-medium"> {quote?.quote_number || 'this job'}</span> to roll it into this job.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">Every add-on has a main job linked. Nothing to reconcile.</p>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto divide-y rounded-lg border">
            {rows.map((row) => {
              const sameCustomer = row.customer_email && quote?.customer_email
                && row.customer_email.toLowerCase() === quote.customer_email.toLowerCase();
              return (
                <div key={row.id} className="flex items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-primary">{row.quote_number || 'Add-on'}</span>
                      <StatusPill status={row.status} />
                      {sameCustomer && <Badge variant="secondary" className="text-[10px]">Same customer</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {row.customer_name || 'Unnamed'} · {row.renovation_type || 'Change order'}
                    </p>
                  </div>
                  <span className="text-xs font-semibold tabular-nums">{formatCurrency(soldJobRevenue(row))}</span>
                  <Button
                    size="sm"
                    className="gap-1.5 h-8 text-xs"
                    disabled={workingId === row.id}
                    onClick={() => handleLink(row)}
                  >
                    {workingId === row.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                    Link to this job
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}