import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileStack, Link2, AlertTriangle, Wallet } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { soldJobRevenue } from '@/lib/kpiDefinitions';
import { buildJobFamilies, changeExclusionReason, summarizeFamilyPayments } from '@/lib/jobRollup';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import StatusPill from '@/components/StatusPill';
import ChangeOrderSummary from '@/components/quote/ChangeOrderSummary';
import AddOnReconciliationDialog from '@/components/quote/AddOnReconciliationDialog';

const EXCLUSION_LABELS = {
  not_signed: 'Not signed — not counted',
  cancelled: 'Cancelled — not counted',
  archived: 'Archived — not counted',
  deleted: 'Deleted — not counted',
};

/**
 * "Add-ons / Change Orders" section on the main job.
 *
 * Lists the separate add-on contracts linked to this job and the summary of the
 * job's value (original + approved changes − credits). Only signed add-ons are
 * counted; the contracts themselves keep their own documents, signatures and
 * status. Payments across the linked contracts are shown rolled up once.
 */
export default function JobChangeOrdersSection({ quote, addOnQuotes = [], isAdmin = false }) {
  const [reconcileOpen, setReconcileOpen] = useState(false);

  const family = useMemo(() => {
    if (!quote?.id) return null;
    const rows = [quote, ...(addOnQuotes || [])];
    return buildJobFamilies(rows).byJobId.get(quote.id) || null;
  }, [quote, addOnQuotes]);

  const contractIds = family?.contractIds || [];

  // One targeted read for the family's payment records; skipped for a job with
  // no add-ons and never one request per contract.
  const { data: reports = [] } = useQuery({
    queryKey: ['job-family-reports', contractIds.join(',')],
    queryFn: () => base44.entities.QuoteReport.filter({ quote_id: { $in: contractIds } }),
    enabled: contractIds.length > 1,
    staleTime: 60000,
  });

  if (!family) return null;

  const payments = summarizeFamilyPayments(reports);
  const showPayments = contractIds.length > 1 && payments.invoiced > 0;
  const excluded = family.excludedAddOns.filter((c) => c.is_deleted !== true);

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-blue-500/10">
            <FileStack className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Add-ons / Change Orders</h3>
            <p className="text-xs text-muted-foreground">
              {family.addOnCount === 0
                ? 'Separate add-on contracts linked to this job appear here. This job is counted once.'
                : `${family.addOnCount} linked contract${family.addOnCount === 1 ? '' : 's'} · counted once within this job`}
            </p>
          </div>
        </div>
        {isAdmin && (
          <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setReconcileOpen(true)}>
            <Link2 className="w-3.5 h-3.5" /> Find unlinked add-ons
          </Button>
        )}
      </div>

      <div className="mt-4">
        <ChangeOrderSummary family={family} />
      </div>

      {family.addOnCount > 0 && (
        <div className="mt-4 divide-y rounded-lg border">
          {family.children.map((child) => {
            const counted = family.committedAddOns.includes(child);
            const reason = changeExclusionReason(child);
            return (
              <div key={child.id} className="flex items-center gap-3 px-3 py-2">
                <Link to={`/quote/${child.id}`} className="font-mono text-xs text-primary hover:underline shrink-0">
                  {child.quote_number || 'Add-on'}
                </Link>
                <AddOnTypeBadge quote={child} />
                <span className="text-xs text-muted-foreground truncate flex-1">{child.renovation_type || 'Change order'}</span>
                <StatusPill status={child.status} />
                <span className="text-xs font-semibold tabular-nums w-24 text-right">{formatCurrency(soldJobRevenue(child))}</span>
                <span className={`text-[11px] w-36 text-right ${counted ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {counted ? 'Included in job value' : (EXCLUSION_LABELS[reason] || 'Not counted')}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {excluded.length > 0 && (
        <p className="mt-3 flex items-start gap-2 text-xs text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          {excluded.length} draft / unsigned / cancelled add-on{excluded.length === 1 ? '' : 's'} on this job {excluded.length === 1 ? 'is' : 'are'} excluded from the committed job value.
        </p>
      )}

      {showPayments && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg bg-muted/40 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Wallet className="w-3.5 h-3.5" /> Payments on this job
          </span>
          <span className="text-muted-foreground">Invoiced <span className="font-semibold text-foreground">{formatCurrency(payments.invoiced)}</span></span>
          <span className="text-muted-foreground">Verified paid <span className="font-semibold text-emerald-700">{formatCurrency(payments.paid)}</span></span>
          <span className="text-muted-foreground">Across {contractIds.length} contracts</span>
        </div>
      )}

      <AddOnReconciliationDialog open={reconcileOpen} onOpenChange={setReconcileOpen} quote={quote} />
    </Card>
  );
}