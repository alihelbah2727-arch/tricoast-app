import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Sparkles, ChevronRight, ChevronDown, ArrowRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getAddOnType, ADD_ON_TYPE_BADGES } from '@/lib/quoteUtils';
import { format, parseISO, differenceInDays } from 'date-fns';

/**
 * Prominent automated flag at the top of the Purchasing Hub that highlights
 * newly created Add-on / AFS quotes so the purchasing team can review them
 * immediately. "Newly created" = add-on or AFS quote created within the last 7 days.
 */
const NEW_WINDOW_DAYS = 7;

export default function NewAddOnAlertBanner() {
  const [open, setOpen] = useState(true);
  const [dismissed, setDismissed] = useState(false);

  const { data: quotes = [] } = useQuery({
    queryKey: ['purchasing-new-addon-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full', 'Sent', 'Pending'] } }, '-created_date', 2000),
    staleTime: 60000,
  });

  const newAddOns = useMemo(() => {
    const now = new Date();
    return quotes
      .filter(q => {
        const t = getAddOnType(q);
        if (!t) return false;
        // Only AFS and Add-on (not credit-back) count as "newly created items" the
        // purchasing team must review for materials/PO setup
        if (t === 'credit') return false;
        if (!q.created_date) return false;
        const days = differenceInDays(now, parseISO(q.created_date));
        return days >= 0 && days <= NEW_WINDOW_DAYS;
      })
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  }, [quotes]);

  if (newAddOns.length === 0 || dismissed) return null;

  const counts = newAddOns.reduce((acc, q) => {
    const t = getAddOnType(q);
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="mb-5 rounded-xl border-2 border-orange-300 bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 shadow-sm overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-orange-100 animate-pulse">
            <Sparkles className="w-5 h-5 text-orange-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-orange-900 flex items-center gap-2">
              {newAddOns.length} New Add-on / AFS Item{newAddOns.length !== 1 ? 's' : ''} — Needs Review
            </p>
            <p className="text-xs text-orange-700 mt-0.5">
              Created in the last {NEW_WINDOW_DAYS} days ·{' '}
              {Object.entries(counts).map(([t, n]) => {
                const cfg = ADD_ON_TYPE_BADGES[t];
                return cfg ? `${n} ${cfg.label}${n !== 1 ? 's' : ''}` : `${n} ${t}`;
              }).join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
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
          {open ? <ChevronDown className="w-4 h-4 text-orange-700" /> : <ChevronRight className="w-4 h-4 text-orange-700" />}
        </div>
      </button>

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
                      {q.sales_rep_name ? ` · ${q.sales_rep_name}` : ''}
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