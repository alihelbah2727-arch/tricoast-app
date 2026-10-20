import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Lock, ShieldCheck, AlertTriangle, Loader2, PenLine, RefreshCw } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/quoteUtils';
import { summarizeContractChanges } from '@/lib/contractValueChanges';
import ContractValueCorrectionDialog from '@/components/quote/ContractValueCorrectionDialog';

const LOCK_TRIGGER_LABELS = {
  sold: 'marked Sold',
  signed: 'contract signed',
  manual: 'locked by an admin',
  reconciled: 'reconciled from the signed contract',
};

/**
 * "Contract Value Locked" indicator for a closed job: the original agreed value,
 * the approved changes and credits beside it, the revised value, the freeze
 * details and the correction history. Admin actions to lock a legacy contract,
 * reconcile existing contracts, or correct a value with an audit trail.
 */
export default function ContractValueLockPanel({ quote, lock, childAddOnQuotes = [], canManage = false, isAdmin = false, onChanged }) {
  const [correctOpen, setCorrectOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  if (!quote) return null;

  const locked = !!lock;
  const agreed = lock?.original || null;
  const changes = summarizeContractChanges(childAddOnQuotes, agreed?.total ?? quote.total ?? 0);
  const review = lock?.reconciliation_status === 'mismatch_review';
  const eligible = ['Sold', 'Sold Paid in Full'].includes(quote.status) || !!quote.customer_signature || !!quote.signed_contract_url;
  const corrections = lock?.corrections || [];

  const handleLockNow = async () => {
    setWorking(true);
    try {
      const res = await base44.functions.invoke('lockContractValue', { quote_id: quote.id });
      if (res?.data?.locked) {
        toast.success(`Contract value locked at ${formatCurrency(res.data.total)}`);
        onChanged?.();
      } else {
        toast.error(res?.data?.reason || res?.data?.error || 'Could not lock this contract');
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not lock this contract');
    } finally {
      setWorking(false);
    }
  };

  const handleReconcile = async () => {
    setReconciling(true);
    try {
      const res = await base44.functions.invoke('reconcileContractValueLocks', { limit: 25 });
      const data = res?.data || {};
      if (data.error) {
        toast.error(data.error);
      } else if (data.quote_id || data.reason === 'already_locked') {
        toast.success('This contract already has a locked value');
      } else {
        const flagged = data.review?.length || 0;
        toast.success(`Reconciled ${data.locked || 0} contract(s)${flagged ? ` — ${flagged} flagged for review` : ''}${data.remaining ? `, ${data.remaining} still to go (run again to continue)` : ''}`);
        onChanged?.();
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Reconciliation failed');
    } finally {
      setReconciling(false);
    }
  };

  return (
    <Card className={`p-5 ${locked ? 'border-emerald-200 bg-emerald-50/20' : ''}`}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${locked ? 'bg-emerald-500/10' : 'bg-muted'}`}>
            {locked ? <Lock className="w-4 h-4 text-emerald-600" /> : <ShieldCheck className="w-4 h-4 text-muted-foreground" />}
          </div>
          <div>
            <h3 className="text-sm font-semibold">Contract Value {locked ? 'Locked' : 'Lock'}</h3>
            <p className="text-xs text-muted-foreground">
              {locked
                ? `Frozen when the job was ${LOCK_TRIGGER_LABELS[lock.locked_trigger] || 'closed'} on ${lock.locked_at ? new Date(lock.locked_at).toLocaleDateString() : '—'}${lock.locked_by_name || lock.locked_by ? ` by ${lock.locked_by_name || lock.locked_by}` : ''}`
                : 'The agreed value is frozen automatically when this quote is marked Sold or its contract is signed, whichever comes first.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {review && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 text-amber-800 text-xs font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> Needs review
            </span>
          )}
          {!locked && eligible && canManage && (
            <Button size="sm" onClick={handleLockNow} disabled={working} className="gap-1.5 h-8 text-xs">
              {working ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
              Lock now
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={handleReconcile} disabled={reconciling} className="gap-1.5 h-8 text-xs">
              {reconciling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Reconcile existing contracts
            </Button>
          )}
        </div>
      </div>

      {locked && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-background p-3">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Original contract value</p>
              <p className="text-lg font-bold text-foreground">{formatCurrency(agreed?.total || 0)}</p>
            </div>
            <div className="rounded-lg border bg-background p-3">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Approved changes</p>
              <p className="text-lg font-bold text-emerald-700">+{formatCurrency(changes.approved_changes_amount)}</p>
              <p className="text-[11px] text-muted-foreground">{changes.change_orders.filter((c) => c.amount > 0).length} add-on / change order(s)</p>
            </div>
            <div className="rounded-lg border bg-background p-3">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Credits</p>
              <p className="text-lg font-bold text-amber-700">−{formatCurrency(changes.credits_amount)}</p>
              <p className="text-[11px] text-muted-foreground">{changes.change_orders.filter((c) => c.amount < 0).length} credit(s)</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-background p-3">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Revised contract value</p>
              <p className="text-lg font-bold text-emerald-700">{formatCurrency(changes.revised_value)}</p>
            </div>
          </div>

          <div className="mt-3 text-xs text-muted-foreground space-y-1">
            <p>
              Subtotal {formatCurrency(agreed?.subtotal || 0)} · Tax {formatCurrency(agreed?.tax_amount || 0)}
              {agreed?.management_fee ? ` · Management fee ${formatCurrency(agreed.management_fee)}` : ''}
              {agreed?.condo_charge ? ` · Condo charge ${formatCurrency(agreed.condo_charge)}` : ''}
            </p>
            <p>
              Snapshot scope: {lock.scope?.service_lines?.length || 0} service line(s), {lock.scope?.material_lines?.length || 0} material line(s).
              Line-item prices, discounts, surcharges, taxes and the total are frozen — further money moves through approved change orders, add-ons or credits, or a recorded correction.
            </p>
          </div>

          {review && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-800 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5" /> Flagged for review — the recorded value and the current scope disagree
              </p>
              <p className="text-xs text-amber-800">{lock.reconciliation_notes || 'The locked value was kept as recorded; verify it against the signed contract before proceeding.'}</p>
              <p className="text-[11px] text-amber-700">
                Recorded total {formatCurrency(agreed?.total || 0)} · line-sum estimate {formatCurrency(lock.recalculated_total || 0)}
                {lock.mismatch_amount ? ` · difference ${formatCurrency(lock.mismatch_amount)}` : ''}
              </p>
              {canManage && (
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setCorrectOpen(true)}>
                  <PenLine className="w-3.5 h-3.5" /> Confirm / correct value
                </Button>
              )}
            </div>
          )}

          {corrections.length > 0 && (
            <div className="mt-3 rounded-lg border bg-background p-3 space-y-1.5">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Correction history</p>
              {corrections.slice(-3).reverse().map((c, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{formatCurrency(c.old_values?.total || 0)} → {formatCurrency(c.new_values?.total || 0)}</span>
                  {' '}by {c.by_name || c.by} · {c.at ? new Date(c.at).toLocaleString() : ''} — {c.reason}
                </p>
              ))}
            </div>
          )}

          {canManage && !review && (
            <div className="mt-3">
              <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setCorrectOpen(true)}>
                <PenLine className="w-3.5 h-3.5" /> Authorized correction
              </Button>
            </div>
          )}

          <ContractValueCorrectionDialog
            open={correctOpen}
            onOpenChange={setCorrectOpen}
            quote={quote}
            lock={lock}
            onCorrected={onChanged}
          />
        </>
      )}
    </Card>
  );
}