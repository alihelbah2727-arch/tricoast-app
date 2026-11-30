import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ArrowRight, Search } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

function fmt(n) {
  return (n || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
}

function fmtDate(d) {
  if (!d) return '—';
  try { return format(parseISO(d), 'MMM d, yyyy'); } catch { return d; }
}

const QUOTE_TYPES = new Set(['quote', 'pendingQuotes', 'newQuotes', 'soldThisWeek', 'pendingApproval', 'flaggedQuotes', 'upcomingDates', 'scopeChanges']);

export default function BriefingItemsSheet({ open, onClose, title, items = [], type, onItemOpen }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  // Live filter across the visible text fields of each card.
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(item => {
      const haystack = [
        item.customer_name, item.name, item.quote_number, item.lead_number, item.order_number,
        item.sku, item.material, item.sales_rep_name, item.assigned_to_name,
        item.renovation_type, item.region, item.status,
      ].map(v => (v == null ? '' : String(v))).join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [items, search]);

  function handleItemClick(item) {
    if (onItemOpen && QUOTE_TYPES.has(type)) {
      onItemOpen(item);
      onClose();
      return;
    }
    if (QUOTE_TYPES.has(type)) {
      navigate(`/quote/${item.id}`);
      onClose();
    } else if (type === 'lead' || type === 'newLeadsToday' || type === 'siteVisitsToday' || type === 'staleLeads' || type === 'inProgressLeads') {
      navigate('/leads');
      onClose();
    } else if (type === 'materialOrder' || type === 'incompletePOs' || type === 'deliveriesToday' || type === 'editedQuotes') {
      navigate(`/material-order/${item.id}`);
      onClose();
    } else if (type === 'overdueLineItem') {
      // No direct page, navigate to materials status
      navigate('/purchasing');
      onClose();
    }
  }

  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader className="mb-4">
          <SheetTitle>{title}</SheetTitle>
          <p className="text-sm text-muted-foreground">{filteredItems.length} of {items.length} item{items.length !== 1 ? 's' : ''}</p>
        </SheetHeader>

        {items.length > 0 && (
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              autoFocus
              placeholder="Search by name, #, region, rep…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
          </div>
        )}

        {items.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">No items to display.</p>
        )}

        {items.length > 0 && filteredItems.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">No matches for “{search}”.</p>
        )}

        <div className="space-y-2">
          {filteredItems.map((item, i) => (
            <div
              key={item.id || i}
              className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/40 cursor-pointer transition-colors group"
              onClick={() => handleItemClick(item)}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">
                  {type === 'overdueLineItem'
                    ? (item.material || `Item #${i + 1}`)
                    : (item.customer_name || item.name || `Item #${i + 1}`)}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                  {type === 'overdueLineItem' ? (
                    <>
                      {item.sku && <span className="text-xs text-muted-foreground">SKU: {item.sku}</span>}
                      {item.eta && <span className="text-xs text-red-600">ETA: {fmtDate(item.eta)}</span>}
                      {item.quantity && <span className="text-xs text-muted-foreground">Qty: {item.quantity}</span>}
                      <Badge variant="outline" className="text-xs px-1.5 py-0 border-red-300 text-red-600">Overdue</Badge>
                    </>
                  ) : (
                    <>
                      {item.quote_number && <span className="text-xs text-muted-foreground">#{item.quote_number}</span>}
                      {item.lead_number && <span className="text-xs text-muted-foreground">#{item.lead_number}</span>}
                      {item.order_number && <span className="text-xs text-muted-foreground">PO #{item.order_number}</span>}
                      {item.status && <Badge variant="outline" className="text-xs px-1.5 py-0">{item.status}</Badge>}
                      {item.total != null && <span className="text-xs font-medium text-primary">{fmt(item.total)}</span>}
                      {(item.sales_rep_name || item.assigned_to_name) && (
                        <span className="text-xs text-indigo-600 font-medium">{formatPersonName(item.sales_rep_name || item.assigned_to_name)}</span>
                      )}
                      {item.site_visit_date && <span className="text-xs text-amber-600">Visit: {fmtDate(item.site_visit_date)}</span>}
                      {item.delivery_date && <span className="text-xs text-blue-600">Delivery: {fmtDate(item.delivery_date)}</span>}
                      {type === 'upcomingDates' && (
                        <>
                          {item.customer_delivery_date && <span className="text-xs text-amber-700 font-medium">Cust. Delivery: {fmtDate(item.customer_delivery_date)}</span>}
                          {item.job_start_date && <span className="text-xs text-teal-700 font-medium">Start: {fmtDate(item.job_start_date)}</span>}
                        </>
                      )}
                      {item.renovation_type && <span className="text-xs text-muted-foreground">{item.renovation_type}</span>}
                      {item.region && <span className="text-xs text-muted-foreground">{item.region}</span>}
                      {type === 'scopeChanges' && item.scope_change_for_scheduling_at && (
                        <span className="text-xs text-amber-700 font-medium">Flagged: {fmtDate(item.scope_change_for_scheduling_at)}</span>
                      )}
                      {type === 'flaggedQuotes' && (
                        <span className="text-xs text-red-600 font-medium">⚠ Missing a drawing or photo attachment</span>
                      )}
                      {type === 'flaggedQuotes' && item.commission_override_by_finance && (
                        <span className="text-xs text-emerald-600 font-medium">✓ Admin override enabled</span>
                      )}
                      {(item.status === 'Sold' || item.status === 'Sold Paid in Full') && (item.quote_date || item.created_date) && (
                        <span className="text-xs text-emerald-600">Sold: {fmtDate(item.quote_date || item.created_date)}</span>
                      )}
                    </>
                  )}
                </div>
                {type === 'scopeChanges' && item.scope_change_for_scheduling_note && (
                  <p className="text-xs text-amber-700/90 italic mt-1 line-clamp-2">
                    “{item.scope_change_for_scheduling_note}”
                  </p>
                )}
              </div>
              <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0 ml-2 group-hover:text-foreground transition-colors" />
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}