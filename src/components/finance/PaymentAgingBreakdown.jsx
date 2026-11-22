import React from 'react';
import { formatCurrency } from '@/lib/quoteUtils';
import { AlertTriangle, Clock, CheckCircle2, AlertCircle } from 'lucide-react';

const BUCKETS = [
  { key: 'current',   label: 'Current',         desc: 'No overdue payments',  color: 'emerald', icon: CheckCircle2 },
  { key: '1-30',      label: '1–30 Days',        desc: 'Overdue',              color: 'amber',   icon: Clock },
  { key: '31-60',     label: '31–60 Days',       desc: 'Overdue',              color: 'orange',  icon: AlertTriangle },
  { key: '60+',       label: '60+ Days',         desc: 'Overdue',              color: 'red',     icon: AlertCircle },
];

const colorMap = {
  emerald: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', active: 'ring-2 ring-emerald-400', dot: 'bg-emerald-500' },
  amber:   { bg: 'bg-amber-50',   border: 'border-amber-200',   text: 'text-amber-700',   active: 'ring-2 ring-amber-400',   dot: 'bg-amber-400' },
  orange:  { bg: 'bg-orange-50',  border: 'border-orange-200',  text: 'text-orange-700',  active: 'ring-2 ring-orange-400',  dot: 'bg-orange-500' },
  red:     { bg: 'bg-red-50',     border: 'border-red-200',     text: 'text-red-700',     active: 'ring-2 ring-red-400',     dot: 'bg-red-500' },
};

export default function PaymentAgingBreakdown({ rows, activeAging, onAgingFilter }) {
  const buckets = BUCKETS.map(b => {
    const matching = rows.filter(r => r.agingBucket === b.key);
    return {
      ...b,
      count: matching.length,
      outstanding: matching.reduce((s, r) => s + Math.max(r.outstanding, 0), 0),
    };
  });

  return (
    <div>
      <h3 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Outstanding Payment Aging</h3>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {buckets.map(b => {
          const c = colorMap[b.color];
          const isActive = activeAging === b.key;
          const Icon = b.icon;
          return (
            <button
              key={b.key}
              onClick={() => onAgingFilter(isActive ? null : b.key)}
              className={`text-left p-4 rounded-xl border transition-all ${c.bg} ${c.border} ${isActive ? c.active : 'hover:shadow-md'}`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${c.dot}`} />
                  <span className={`text-xs font-semibold ${c.text}`}>{b.label}</span>
                </div>
                <Icon className={`w-4 h-4 ${c.text} opacity-70`} />
              </div>
              <p className={`text-xl font-bold ${c.text}`}>{b.count}</p>
              <p className={`text-xs mt-0.5 ${c.text} opacity-80`}>{b.desc}</p>
              {b.outstanding > 0 && (
                <p className={`text-xs font-semibold mt-1 ${c.text}`}>{formatCurrency(b.outstanding)}</p>
              )}
            </button>
          );
        })}
      </div>
      {activeAging && (
        <button onClick={() => onAgingFilter(null)} className="mt-2 text-xs text-primary hover:underline">
          ✕ Clear aging filter
        </button>
      )}
    </div>
  );
}