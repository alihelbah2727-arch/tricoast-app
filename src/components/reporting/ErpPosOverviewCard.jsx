import React, { useMemo } from 'react';
import { CreditCard } from 'lucide-react';
import OverviewSection from '@/components/reporting/OverviewSection';
import ReportDetailsPanel from '@/components/reporting/ReportDetailsPanel';
import ErpPosAnalyticsPanel from '@/components/reporting/ErpPosAnalyticsPanel';
import { formatCurrency } from '@/lib/reportingCurrency';
import { buildPosTransactions, summarizePosTransactions } from '@/lib/posTransactions';

/**
 * Reporting → Overview: the ERP & POS Analytics card. Summarises the POS sales
 * transactions of the sold jobs already in the reporting scope, and expands the
 * full analytics inline.
 */
export default function ErpPosOverviewCard({ soldQuotes = [], reportMap = {}, expanded, onToggle, onOpenTab }) {
  const summary = useMemo(
    () => summarizePosTransactions(buildPosTransactions(soldQuotes, reportMap)),
    [soldQuotes, reportMap],
  );

  const rows = [
    { label: 'POS transactions posted', value: summary.postedCount },
    { label: 'Amount collected', value: formatCurrency(summary.collected), tone: 'text-emerald-600' },
    { label: 'Avg transaction', value: formatCurrency(summary.avg) },
    {
      label: 'Declined payments',
      value: summary.declinedCount,
      tone: summary.declinedCount > 0 ? 'text-red-600' : '',
    },
    { label: 'Scheduled, not collected', value: formatCurrency(summary.scheduledAmount) },
  ];

  return (
    <>
      <OverviewSection
        title="ERP & POS Analytics"
        icon={CreditCard}
        rows={rows}
        action="View analytics"
        onAction={() => onOpenTab('erp-pos')}
        expanded={expanded}
        onToggle={onToggle}
      />
      {expanded && (
        <div className="col-span-1 md:col-span-2 xl:col-span-3">
          <ReportDetailsPanel
            title="ERP & POS Analytics"
            openLabel="View analytics"
            onClose={onToggle}
            onOpenFull={() => onOpenTab('erp-pos')}
          >
            <ErpPosAnalyticsPanel soldQuotes={soldQuotes} reportMap={reportMap} />
          </ReportDetailsPanel>
        </div>
      )}
    </>
  );
}