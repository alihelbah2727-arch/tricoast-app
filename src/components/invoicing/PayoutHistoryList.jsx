import React from 'react';
import { Card } from '@/components/ui/card';
import { BadgeDollarSign, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';

function safeDate(value) {
  if (!value) return '—';
  const parsed = new Date(value.length <= 10 ? `${value}T12:00:00` : value);
  return isNaN(parsed.getTime()) ? String(value) : format(parsed, 'MMM d, yyyy');
}

export default function PayoutHistoryList({ payouts }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b">
        <BadgeDollarSign className="w-4 h-4 text-slate-500" />
        <span className="text-sm font-semibold text-slate-700">Payouts Received</span>
        {payouts.length > 0 && (
          <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{payouts.length}</span>
        )}
      </div>

      {payouts.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <BadgeDollarSign className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-600">No payouts released yet</p>
          <p className="text-xs text-muted-foreground mt-1">Payments Finance releases against your jobs appear here.</p>
        </div>
      ) : (
        <div className="divide-y">
          {payouts.map((p) => (
            <div key={p.id} className="flex items-start gap-3 px-5 py-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-primary">{p.quoteNumber || '—'}</span>
                  {p.trade && (
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{p.trade}</span>
                  )}
                  <span className="text-xs text-muted-foreground">{safeDate(p.date)}</span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 truncate">{p.customerName || '—'}</p>
                {p.note && <p className="text-xs text-muted-foreground truncate">{p.note}</p>}
                {p.extras > 0 && (
                  <p className={`text-xs mt-0.5 ${p.chargeType === 'material' ? 'text-blue-600' : 'text-purple-600'}`}>
                    {p.chargeType === 'material' ? 'Material' : 'Extras'} {formatCurrency(p.extras)}{p.extrasNote ? ` · ${p.extrasNote}` : ''}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-semibold text-emerald-600 tabular-nums">{formatCurrency(p.amount)}</p>
                {p.extras > 0 && (
                  <p className="text-[11px] text-muted-foreground tabular-nums">+{formatCurrency(p.extras)}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}