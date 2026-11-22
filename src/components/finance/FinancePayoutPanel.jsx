import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, Wallet, Pencil, Trash2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { safeFormatDate } from '@/lib/subcontractorPayables';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import PayoutEntryDialog from '@/components/finance/PayoutEntryDialog';

/**
 * Payouts and extras recorded against one job + trade for a subcontractor.
 * Lives in the expanded job row of the Finance subcontractor payments view;
 * every save refreshes the payable totals above.
 */
export default function FinancePayoutPanel({ subcontractor, job }) {
  const queryClient = useQueryClient();
  const [entryOpen, setEntryOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const queryKey = ['finance-payouts', subcontractor?.id, job?.quoteId, job?.trade];

  const { data: payouts = [], isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const page = await base44.entities.SubcontractorPayout.filter(
        { subcontractor_id: subcontractor.id, quote_id: job.quoteId, trade: job.trade },
        { sort: '-payout_date', limit: 100 }
      );
      return page?.items || [];
    },
    enabled: !!subcontractor?.id && !!job?.quoteId,
    staleTime: 30000,
  });

  const totals = useMemo(() => payouts.reduce((acc, p) => {
    const charge = Number(p.extras_amount) || 0;
    const isMaterial = p.charge_type === 'material';
    return {
      payouts: acc.payouts + (Number(p.payout_amount) || 0),
      extras: acc.extras + (isMaterial ? 0 : charge),
      material: acc.material + (isMaterial ? charge : 0),
    };
  }, { payouts: 0, extras: 0, material: 0 }), [payouts]);

  function openNew() {
    setEditing(null);
    setEntryOpen(true);
  }

  function openEdit(payout) {
    setEditing(payout);
    setEntryOpen(true);
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await base44.entities.SubcontractorPayout.delete(deleteTarget.id);
      queryClient.invalidateQueries({ queryKey: ['finance-payouts'] });
      queryClient.invalidateQueries({ queryKey: ['subcontractor-payables'] });
      toast.success('Payout removed');
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error?.message || 'Could not remove the payout');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="bg-card px-4 py-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
          <Wallet className="w-3.5 h-3.5" /> Payouts &amp; Extras
        </p>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-muted-foreground">
            Paid <span className="font-semibold text-emerald-600">{formatCurrency(totals.payouts)}</span>
            {totals.extras > 0 && (
              <> · Extras <span className="font-semibold text-purple-600">{formatCurrency(totals.extras)}</span></>
            )}
            {totals.material > 0 && (
              <> · Material <span className="font-semibold text-blue-600">{formatCurrency(totals.material)}</span></>
            )}
          </span>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={openNew}>
            <Wallet className="w-3.5 h-3.5 mr-1" /> Record Payout
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading payouts…
        </div>
      ) : payouts.length === 0 ? (
        <p className="text-xs text-muted-foreground">No payouts recorded on this trade yet.</p>
      ) : (
        <div className="rounded-lg border overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground border-b bg-muted/40">
                <th className="px-2.5 py-1.5 font-medium">Date</th>
                <th className="px-2.5 py-1.5 font-medium text-right">Payout</th>
                <th className="px-2.5 py-1.5 font-medium text-right">Charge</th>
                <th className="px-2.5 py-1.5 font-medium">Charge For</th>
                <th className="px-2.5 py-1.5 font-medium">Reference</th>
                <th className="px-2.5 py-1.5"></th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((p) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="px-2.5 py-1.5 text-muted-foreground">{safeFormatDate(p.payout_date)}</td>
                  <td className="px-2.5 py-1.5 text-right font-semibold">{formatCurrency(Number(p.payout_amount) || 0)}</td>
                  <td className="px-2.5 py-1.5 text-right">
                    {(Number(p.extras_amount) || 0) > 0 ? (
                      <span className={`inline-flex items-center gap-1 font-medium ${p.charge_type === 'material' ? 'text-blue-600' : 'text-purple-600'}`}>
                        {formatCurrency(Number(p.extras_amount))}
                        <span className="text-[10px] uppercase tracking-wide opacity-70">
                          {p.charge_type === 'material' ? 'Mat' : 'Ext'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-1.5 text-muted-foreground">{p.extras_note || '—'}</td>
                  <td className="px-2.5 py-1.5 text-muted-foreground">{p.note || '—'}</td>
                  <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => openEdit(p)} title="Correct this payout">
                      <Pencil className="w-3 h-3" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-destructive" onClick={() => setDeleteTarget(p)} title="Remove this payout">
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PayoutEntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        payout={editing}
        subcontractor={subcontractor}
        job={job}
      />

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Remove this payout?"
        description="The payout and its extras will be removed and the balance due will go back up. This cannot be undone."
        itemName={deleteTarget ? `${formatCurrency(Number(deleteTarget.payout_amount) || 0)} on ${safeFormatDate(deleteTarget.payout_date)}` : ''}
      />
    </div>
  );
}