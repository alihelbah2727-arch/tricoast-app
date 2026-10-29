// Sales search — one search box with a quick-jump dropdown over leads or quotes.
// Lives directly above the list it filters (and still opens results inline).
import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Loader2, ArrowRight, X, UserCheck, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { lazyRetry as lazy } from '@/lib/lazyRetry';

const LeadDetailDialog = lazy(() => import('@/components/leads/LeadDetailDialog'));
const QuotePreviewModal = lazy(() => import('@/components/sales/QuotePreviewModal'));

const SEARCH_LIMIT = 8;

const SCOPES = {
  lead: { key: 'lead', label: 'Lead', icon: UserCheck, placeholder: 'Search leads by #, name, phone…' },
  quote: { key: 'quote', label: 'Quote', icon: FileText, placeholder: 'Search quotes by #, customer, rep…' },
};

function buildRegex(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { $regex: escaped, $options: 'i' };
}

function quoteSearchQuery(term, user, isSalesRep) {
  const re = buildRegex(term);
  const q = {
    is_active: true,
    is_deleted: { $ne: true },
    $or: ['customer_name', 'quote_number', 'customer_email', 'customer_phone', 'sales_rep_name', 'renovation_type', 'region'].map(f => ({ [f]: re })),
  };
  if (isSalesRep) q.sales_rep_email = user.email;
  return q;
}

function leadSearchQuery(term, user, isSalesRep) {
  const re = buildRegex(term);
  const q = {
    $or: ['customer_name', 'lead_number', 'email', 'phone', 'assigned_to_name', 'renovation_type', 'region'].map(f => ({ [f]: re })),
  };
  if (isSalesRep) q.assigned_to_email = user.email;
  return q;
}

function fmtMoney(n) {
  return (n || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
}

function fmtDate(d) {
  if (!d) return '—';
  try { return format(parseISO(d), 'MMM d'); } catch { return d; }
}

export default function SalesSearchField({ scope = 'quote', value = '', onChange }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesRep = user?.role === 'user';

  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [activeLead, setActiveLead] = useState(null);
  const [activeQuoteId, setActiveQuoteId] = useState(null);

  const activeScope = SCOPES[scope] || SCOPES.quote;

  // Debounce so a finished search starts ONE read, not a read per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setDebounced((value || '').trim()), 300);
    return () => clearTimeout(t);
  }, [value]);

  const searchQuery = useMemo(() => {
    if (!debounced) return null;
    if (scope === 'quote') return quoteSearchQuery(debounced, user, isSalesRep);
    return leadSearchQuery(debounced, user, isSalesRep);
  }, [debounced, scope, user, isSalesRep]);

  const entity = scope === 'quote' ? 'Quote' : 'Lead';

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['sales-quick-search', scope, debounced, user?.email],
    // filter() with an options object returns a page {items, ...}, not an array.
    queryFn: async () => {
      const page = await base44.entities[entity].filter(searchQuery, { sort: '-created_date', limit: SEARCH_LIMIT });
      return page?.items ?? [];
    },
    enabled: !!searchQuery && !!user,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  const clear = () => { onChange?.(''); setDebounced(''); };

  async function handleSelect(item) {
    setOpen(false);
    if (scope === 'quote') {
      setActiveQuoteId(item.id);
      clear();
      return;
    }
    try {
      const full = await base44.entities.Lead.get(item.id);
      setActiveLead(full);
    } catch (e) {
      toast.error('Could not open this lead.');
    }
  }

  return (
    <div className="relative w-full">
      <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-[#e65f2e] pointer-events-none" />
      <Input
        value={value || ''}
        onChange={e => { onChange?.(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={activeScope.placeholder}
        className="pl-12 pr-10 h-[46px] text-base font-semibold rounded-[14px] border-[#ddd4c7] bg-white shadow-[0_6px_18px_rgba(37,35,31,.06)] text-[#25231f] focus-visible:border-[#e65f2e] focus-visible:ring-[3px] focus-visible:ring-[rgba(230,95,46,.2)]"
        aria-label={`Search ${activeScope.label.toLowerCase()}s`}
      />
      {value && (
        <button
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={clear}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
          aria-label="Clear search"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {open && debounced && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border bg-popover shadow-lg overflow-hidden max-h-80 overflow-y-auto">
          {isFetching && (
            <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching…
            </div>
          )}
          {!isFetching && results.length === 0 && (
            <div className="px-3 py-3 text-xs text-muted-foreground">No {activeScope.label.toLowerCase()} matches.</div>
          )}
          {!isFetching && results.map(item => (
            <button
              key={item.id}
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => handleSelect(item)}
              className="w-full text-left px-3 py-2 hover:bg-muted/50 transition-colors border-b last:border-0 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-foreground truncate">
                  {item.name || item.customer_name}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  {item.quote_number && <span className="text-xs text-muted-foreground">#{item.quote_number}</span>}
                  {item.lead_number && <span className="text-xs text-muted-foreground">#{item.lead_number}</span>}
                  {item.status && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{item.status}</Badge>}
                  {scope === 'quote' && item.total != null && <span className="text-xs font-medium text-primary">{fmtMoney(item.total)}</span>}
                  {(item.sales_rep_name || item.assigned_to_name) && <span className="text-xs text-indigo-600">{item.sales_rep_name || item.assigned_to_name}</span>}
                  {item.site_visit_date && <span className="text-xs text-amber-600">Visit: {fmtDate(item.site_visit_date)}</span>}
                  {item.renovation_type && <span className="text-xs text-muted-foreground">{item.renovation_type}</span>}
                  {item.region && <span className="text-xs text-muted-foreground">{item.region}</span>}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
            </button>
          ))}
        </div>
      )}

      {activeLead && (
        <Suspense fallback={null}>
          <LeadDetailDialog
            lead={activeLead}
            open={!!activeLead}
            onClose={() => setActiveLead(null)}
            currentUser={user}
            onLeadUpdate={() => queryClient.invalidateQueries({ queryKey: ['sales-quick-visits'] })}
            allLeads={[]}
            initialTab="overview"
          />
        </Suspense>
      )}

      {activeQuoteId && (
        <Suspense fallback={null}>
          <QuotePreviewModal quoteId={activeQuoteId} onClose={() => setActiveQuoteId(null)} />
        </Suspense>
      )}
    </div>
  );
}