import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Sparkles, ChevronRight, ChevronDown, ArrowRight, X, Calendar } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getAddOnType, ADD_ON_TYPE_BADGES } from '@/lib/quoteUtils';
import { format, parseISO, differenceInDays } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

const TIME_FILTERS = [
  { id: 'all',  label: 'All time' },
  { id: '7',   label: 'Last 7 days' },
  { id: '30',  label: 'Last 30 days' },
  { id: '90',  label: 'Last 90 days' },
  { id: '365', label: 'Last 12 months' },
];

export default function NewAddOnAlertBanner() {
  const [open, setOpen] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [timeFilter, setTimeFilter] = useState('all');

  const { data: quotes = [] } = useQuery({
    queryKey: ['purchasing-new-addon-quotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 2000),
    staleTime: 60000,
  });

  const allAddOns = useMemo(() => {
    return quotes
      .filter(q => {
        const t = getAddOnType(q);
        if (!t || t === 'credit') return false;
        return true;
      })
      .sort((a, b) => new Date(b.created_date || 0) - new Date(a.created_date || 0));
  }, [quotes]);

  const newAddOns = useMemo(() => {
    if (timeFilter === 'all') return allAddOns;
    const days = parseInt(timeFilter, 10);
    const now = new Date();
    return allAddOns.filter(q => {
      if (!q.created_date) return false;
      const d = differenceInDays(now, parseISO(q.created_date));
      return d >= 0 && d <= days;
    });
  }, [allAddOns, timeFilter]);

  if (newAddOns.length === 0 || dismissed) return null;

  const counts = newAddOns.reduce((acc, q) => {
    const t = getAddOnType(q);
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});

  const timeLabel = TIME_FILTERS.find(t => t.id === timeFilter)?.label || 'All time';

  return (
    <div className="mb-5 rounded-xl border-2 border-orange-300 bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 text-left">
        <button className="flex items-center gap-3 flex-1 min-w-0" onClick={() => setOpen(o => !o)}>
          <div className="p-2 rounded-lg bg-orange-100 animate-pulse shrink-0">
            <Sparkles className="w-5 h-5 text-orange-600" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-orange-900 flex items-center gap-2">
              {newAddOns.length} Add-on / AFS Item{newAddOns.length !== 1 ? 's' : ''} — Needs Review
            </p>
            <p className="text-xs text-orange-700 mt-0.5 truncate">
              {timeLabel} ·{' '}
              {Object.entries(counts).map(([t, n]) => {
                const cfg = ADD_ON_TYPE_BADGES[t];
                return cfg ? `${n} ${cfg.label}${n !== 1 ? 's' : ''}` : `${n} ${t}`;
              }).join(' · ')}
            </p>
          </div>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <select
              value={timeFilter}
              onChange={(e) => { e.stopPropagation(); setTimeFilter(e.target.value); }}
              onClick={(e) => e.stopPropagation()}
              className="appearance-none text-xs font-medium pl-7 pr-7 py-1.5 rounded-md border border-orange-200 bg-white text-orange-800 hover:bg-orange-50 focus:outline-none focus:ring-2 focus:ring-orange-300 cursor-pointer"
              title="Filter by creation date"
            >
              {TIME_FILTERS.map(t => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            <Calendar className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-orange-500 pointer-events-none" />
            <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-orange-500 pointer-events-none" />
          </div>
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); setDismissed(true); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setDismissed(true); } }}
            className="p-1.5 rounded-md hover:bg-orange-100 text-orange-700 transition-colors"
            title="Dismiss for this session"
          >
            <X className="w-4 h-4" />
          </span>
          <button onClick={() => setOpen(o => !o)} className="p-1.5 rounded-md hover:bg-orange-100 text-orange-700 transition-colors">
            {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-orange-200 bg-white/60 backdrop-blur-sm">
          <div className="px-3 py-2 max-h-56 overflow-y-auto divide-y divide-orange-100">
            {newAddOns.map(q => {
              const t = getAddOnType(q);
              const cfg = ADD_ON_TYPE_BADGES[t] || {};
              return (
                <div key={q.id} className="flex items-center gap-2 py-2">
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[10px] font-semibold leading-none ${cfg.cls || 'bg-orange-50 text-orange-700 border-orange-200'}`}
                    title={cfg.title}
                  >
                    {cfg.label || t?.toUpperCase()}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {q.customer_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {q.quote_number} · {q.created_date ? format(parseISO(q.created_date), 'MMM d, yyyy') : '—'}
                      {q.sales_rep_name ? ` · ${formatPersonName(q.sales_rep_name)}` : ''}
                    </p>
                  </div>
                  <Link
                    to={`/quote/${q.id}`}
                    className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-orange-100 text-orange-800 hover:bg-orange-200 transition-colors shrink-0"
                  >
                    Review
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}