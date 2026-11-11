import React from 'react';
import { HardHat, FileText, CheckCircle2, Scale } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const CARDS = [
  { key: 'position', label: 'Job Value', sub: 'Your trade costs on assigned jobs', icon: HardHat, tone: 'bg-slate-50 border-slate-200 text-slate-700' },
  { key: 'invoiced', label: 'Invoiced', sub: 'Submitted against these jobs', icon: FileText, tone: 'bg-blue-50 border-blue-200 text-blue-700' },
  { key: 'paid', label: 'Paid Out', sub: 'Payouts released to you', icon: CheckCircle2, tone: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
  { key: 'balance', label: 'Balance Due', sub: 'Job value less payouts', icon: Scale, tone: 'bg-amber-50 border-amber-200 text-amber-700' },
];

export default function InvoicingKpis({ totals }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {CARDS.map(({ key, label, sub, icon: Icon, tone }) => (
        <div key={key} className={`rounded-xl border px-4 py-3 ${tone}`}>
          <div className="flex items-center gap-1.5">
            <Icon className="w-3.5 h-3.5 opacity-70" />
            <span className="text-xs font-medium opacity-80">{label}</span>
          </div>
          <p className="text-xl font-bold leading-tight mt-1">{formatCurrency(totals?.[key] || 0)}</p>
          <p className="text-[11px] opacity-60 leading-tight mt-0.5">{sub}</p>
        </div>
      ))}
    </div>
  );
}