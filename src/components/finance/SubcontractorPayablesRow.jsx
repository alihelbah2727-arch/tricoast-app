import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, Mail } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { STATUS_COLORS, TRADE_COLORS } from '@/lib/subcontractorPayables';
import PayableJobRow from '@/components/finance/PayableJobRow';
import SendSubcontractorPaymentEmailDialog from '@/components/finance/SendSubcontractorPaymentEmailDialog';

export default function SubcontractorPayablesRow({ payable, isOpen, onToggle }) {
  const [emailOpen, setEmailOpen] = useState(false);

  return (
    <>
      <div className="rounded-lg border overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={onToggle}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } }}
          className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors text-left cursor-pointer"
        >
          {isOpen
            ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
            : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-medium truncate">{payable.name}</p>
              {payable.isActive === false && (
                <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">Inactive</Badge>
              )}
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
            {payable.totalExtras > 0 && (
              <p className="text-[10px] text-muted-foreground">
                Extras <span className="font-medium text-purple-600">{formatCurrency(payable.totalExtras)}</span>
              </p>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs shrink-0"
            title="Email this subcontractor their payment statement"
            onClick={(e) => { e.stopPropagation(); setEmailOpen(true); }}
          >
            <Mail className="w-3.5 h-3.5" /> Email
          </Button>
        </div>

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
                    <th className="pb-2 font-medium text-right" title="Balance still due for this trade on the whole job — the main contract plus every merged AFS / add-on contract, less recorded payouts and extras">Balance Due</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {payable.jobs.map((job) => (
                    <PayableJobRow
                      key={`${job.quoteId}-${job.trade}`}
                      job={job}
                      subcontractor={{ id: payable.subcontractorId, name: payable.name, email: payable.email }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <SendSubcontractorPaymentEmailDialog open={emailOpen} onOpenChange={setEmailOpen} payable={payable} />
    </>
  );
}