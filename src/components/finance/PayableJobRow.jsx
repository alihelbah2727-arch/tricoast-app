import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { STATUS_COLORS, TRADE_COLORS, safeFormatDate } from '@/lib/subcontractorPayables';
import FinanceJobAfsDetails from '@/components/finance/FinanceJobAfsDetails';

/**
 * One trade row of a main job inside a subcontractor's payables. Expanding the
 * row reveals the AFS / add-on amounts and scope changes rolled into that job.
 */
export default function PayableJobRow({ job }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <tr className="border-b last:border-0">
        <td className="py-2 font-mono text-primary">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 hover:underline"
            title={expanded ? 'Hide AFS amounts and scope changes' : 'Show AFS amounts and scope changes'}
          >
            {expanded
              ? <ChevronDown className="w-3 h-3 text-muted-foreground" />
              : <ChevronRight className="w-3 h-3 text-muted-foreground" />}
            {job.quoteNumber || '—'}
          </button>
        </td>
        <td className="py-2">{job.customerName || '—'}</td>
        <td className="py-2">
          <Badge className={`text-[10px] ${TRADE_COLORS[job.trade] || 'bg-slate-50 text-slate-700'}`}>{job.trade}</Badge>
        </td>
        <td className="py-2 text-muted-foreground">{safeFormatDate(job.quoteDate)}</td>
        <td className="py-2 text-right text-muted-foreground">
          {formatCurrency(job.jobTotal)}
          {job.addOnCount > 0 && (
            <span className="block text-[10px] text-purple-600">
              incl. {job.addOnLabels?.join(' + ')}
            </span>
          )}
        </td>
        <td className="py-2 text-right font-semibold">
          {formatCurrency(job.amount)}
          {job.addOnCount > 0 && (
            <span className="block text-[10px] font-normal text-purple-600" title="AFS / add-on contracts merged into this job">
              incl. {(job.addOnQuotes || []).map(q => q.quoteNumber).filter(Boolean).join(', ') || job.addOnLabels?.join(' + ')}
              {job.addOnAmount > 0 ? ` (${formatCurrency(job.addOnAmount)})` : ''}
            </span>
          )}
        </td>
        <td className="py-2">
          <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[job.status]}`}>{job.status}</Badge>
        </td>
        <td className="py-2">
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => navigate(`/quote/${job.quoteId}`)}>
            <ExternalLink className="w-3 h-3" />
          </Button>
        </td>
      </tr>
      {expanded && (
        <tr className="border-b last:border-0">
          <td colSpan={8} className="p-0">
            <FinanceJobAfsDetails quoteId={job.quoteId} addOnQuotes={job.addOnQuotes || []} />
          </td>
        </tr>
      )}
    </>
  );
}