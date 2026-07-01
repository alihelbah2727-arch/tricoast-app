import React, { useMemo } from 'react';
import { format, parseISO, isValid } from 'date-fns';
import { Link } from 'react-router-dom';
import { Package, Clock, CheckCircle2, AlertTriangle, Truck } from 'lucide-react';

function parseDate(str) {
  if (!str) return null;
  const d = parseISO(str);
  return isValid(d) ? d : null;
}

// Group quotes by delivery month (using site_visit_date or quote_date or created_date)
function getTimelineDate(quote) {
  return parseDate(quote.site_visit_date) || parseDate(quote.quote_date) || parseDate(quote.created_date);
}

export default function MaterialOrdersTimeline({ quotes, groupedMaterials, payment1ByQuote }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);

  const grouped = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      const d = getTimelineDate(q);
      const key = d ? format(d, 'yyyy-MM') : 'Unknown';
      if (!map[key]) map[key] = { label: d ? format(d, 'MMMM yyyy') : 'Unknown Date', date: d, items: [] };
      map[key].items.push(q);
    });
    // Sort months descending
    return Object.entries(map)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([, v]) => v);
  }, [quotes]);

  const getStatus = (quote) => {
    const mats = groupedMaterials[quote.id] || [];
    const allReceived = mats.length > 0 && mats.every(m => m.received_on_site);
    const hasOverdueETA = mats.some(m => m.source === 'Online' && m.eta && new Date(m.eta) < today);
    const hasOnline = mats.some(m => m.source === 'Online');
    const p1 = payment1ByQuote[quote.id];

    if (allReceived) return { label: 'Received', color: 'emerald', icon: CheckCircle2 };
    if (hasOverdueETA) return { label: 'ETA Overdue', color: 'red', icon: AlertTriangle };
    if (hasOnline) return { label: 'Awaiting Delivery', color: 'amber', icon: Truck };
    if (p1?.payment_1_verified) return { label: 'P1 Verified', color: 'blue', icon: CheckCircle2 };
    return { label: 'Pending', color: 'slate', icon: Clock };
  };

  const colorMap = {
    emerald: { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', line: 'border-emerald-300' },
    red:     { dot: 'bg-red-500',     badge: 'bg-red-50 text-red-700 border-red-200',             line: 'border-red-300' },
    amber:   { dot: 'bg-amber-400',   badge: 'bg-amber-50 text-amber-700 border-amber-200',       line: 'border-amber-300' },
    blue:    { dot: 'bg-blue-500',    badge: 'bg-blue-50 text-blue-700 border-blue-200',           line: 'border-blue-300' },
    slate:   { dot: 'bg-slate-400',   badge: 'bg-slate-50 text-slate-700 border-slate-200',       line: 'border-slate-200' },
  };

  if (quotes.length === 0) {
    return (
      <div className="flex flex-col items-center py-20 text-muted-foreground">
        <Package className="w-12 h-12 mb-4 opacity-30" />
        <p>No orders to display in timeline</p>
      </div>
    );
  }

  return (
    <div className="relative">
      {grouped.map((group, gi) => (
        <div key={gi} className="mb-10">
          {/* Month header */}
          <div className="flex items-center gap-3 mb-5">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-widest px-3 py-1 bg-muted rounded-full">
              {group.label}
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Timeline entries */}
          <div className="relative pl-6">
            {/* Vertical line */}
            <div className="absolute left-2 top-0 bottom-0 w-px bg-border" />

            <div className="space-y-4">
              {group.items.map((quote, qi) => {
                const status = getStatus(quote);
                const c = colorMap[status.color];
                const StatusIcon = status.icon;
                const mats = groupedMaterials[quote.id] || [];
                const total = mats.reduce((s, m) => s + (m.total_allowance || 0), 0);
                const onlineMats = mats.filter(m => m.source === 'Online');
                const d = getTimelineDate(quote);

                return (
                  <div key={quote.id} className="relative">
                    {/* Dot */}
                    <div className={`absolute -left-4 top-3.5 w-3 h-3 rounded-full border-2 border-background ${c.dot} shadow-sm`} />

                    <div className={`border rounded-lg bg-card hover:shadow-sm transition-shadow`}>
                      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-4 py-3">
                        {/* Left info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Link to={`/material-order/${quote.id}`} className="text-sm font-semibold hover:text-primary transition-colors truncate">
                              {quote.customer_name}
                            </Link>
                            <Link to={`/quote/${quote.id}`} className="text-xs font-mono text-muted-foreground hover:text-primary transition-colors">
                              {quote.quote_number}
                            </Link>
                            {quote.renovation_type && (
                              <span className="text-xs bg-muted px-2 py-0.5 rounded hidden sm:inline">{quote.renovation_type}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                            {quote.store_name && (
                              <span className="text-xs text-muted-foreground">{quote.store_name}{quote.store_number ? ` #${quote.store_number}` : ''}</span>
                            )}
                            {d && (
                              <span className="text-xs text-muted-foreground">{format(d, 'MMM d, yyyy')}</span>
                            )}
                            {quote.customer_address && (
                              <span className="text-xs text-muted-foreground truncate max-w-xs hidden md:inline">{quote.customer_address}</span>
                            )}
                          </div>
                          {/* Material summary */}
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {mats.slice(0, 3).map((m, i) => (
                              <span key={i} className="text-xs bg-muted/60 px-2 py-0.5 rounded text-muted-foreground">
                                {m.material}{m.quantity > 1 ? ` ×${m.quantity}` : ''}
                              </span>
                            ))}
                            {mats.length > 3 && (
                              <span className="text-xs text-muted-foreground">+{mats.length - 3} more</span>
                            )}
                          </div>
                          {/* Online ETA pills */}
                          {onlineMats.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-1.5">
                              {onlineMats.map((m, i) => {
                                const eta = parseDate(m.eta);
                                const overdue = eta && eta < today;
                                return (
                                  <span key={i} className={`text-xs px-2 py-0.5 rounded border font-medium ${overdue ? 'bg-red-50 text-red-600 border-red-200' : 'bg-blue-50 text-blue-600 border-blue-200'}`}>
                                    {m.material}: {eta ? format(eta, 'MMM d') : 'No ETA'}{overdue ? ' ⚠' : ''}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Right: status + total */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${c.badge}`}>
                            <StatusIcon className="w-3 h-3" />
                            {status.label}
                          </span>
                          <span className="text-sm font-bold text-primary">${total.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          <span className="text-xs text-muted-foreground">{mats.length} item{mats.length !== 1 ? 's' : ''}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}