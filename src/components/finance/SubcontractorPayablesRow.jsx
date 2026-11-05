import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { STATUS_COLORS, TRADE_COLORS, safeFormatDate } from '@/lib/subcontractorPayables';

export default function SubcontractorPayablesRow({ payable, isOpen, onToggle }) {
  const navigate = useNavigate();

  return (
    <div className="rounded-lg border overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors text-left"
      >
        {isOpen
          ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-medium truncate">{payable.name}</p>
            <Badge className={`text-[10px] ${TRADE_COLORS[payable.trade] || 'bg-slate-50 text-slate-700'}`}>{payable.trade}</Badge>
            <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[payable.status]}`}>{payable.status}</Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">
            {payable.jobCount} job{payable.jobCount !== 1 ? 's' : ''}
            {payable.email ? ` · ${payable.email}` : ''}
            {payable.phone ? ` · ${payable.phone}` : ''}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs text-muted-foreground">Owed</p>
          <p className="text-sm font-bold text-amber-600">{formatCurrency(payable.totalOwed)}</p>
          <p className="text-[11px] text-muted-foreground">
            Paid <span className="font-medium text-emerald-600">{formatCurrency(payable.totalPaid)}</span>
          </p>
        </div>
      </button>

      {isOpen && (
        <div className="border-t bg-muted/20 px-4 py-3">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-muted-foreground border-b">
                  <th className="pb-2 font-medium">Quote #</th>
                  <th className="pb-2 font-medium">Customer</th>
                  <th className="pb-2 font-medium">Trade</th>
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium text-right" title="Overall job value: main contract plus any AFS / add-on contracts, net of credit-backs">Job Total</th>
                  <th className="pb-2 font-medium text-right" title="Balance due for this trade on the whole job — the main contract plus every merged AFS / add-on contract">Overall Due</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2"></th>
                </tr>
              </thead>
              <tbody>
                {payable.jobs.map((job) => (
                  <tr key={`${job.quoteId}-${job.trade}`} className="border-b last:border-0">
                    <td className="py-2 font-mono text-primary">{job.quoteNumber || '—'}</td>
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
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}