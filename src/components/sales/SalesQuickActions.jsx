import React, { useState, useMemo, useEffect, Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Search, FileText, UserCheck, CalendarClock, Loader2, ArrowRight, X, FileSignature, Star } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { format, parseISO, addDays } from 'date-fns';
import { toast } from 'sonner';

// Lazy-load the heavy detail dialogs so the Sales Dashboard's always-rendered
// header stays light — the dialog code only downloads when a result is opened.
const LeadDetailDialog = lazy(() => import('@/components/leads/LeadDetailDialog'));
const QuotePreviewModal = lazy(() => import('@/components/sales/QuotePreviewModal'));

// A small, bounded page of matches — the search is filtered server-side ($regex)
// so only matching records are fetched, and only after the user types.
const SEARCH_LIMIT = 8;
const VISITS_LIMIT = 50;
const VISITS_DAYS = 7;

const SCOPES = [
  { key: 'quote', label: 'Quote', icon: FileText, placeholder: 'Search quotes by #, customer, rep…' },
  { key: 'lead', label: 'Lead', icon: UserCheck, placeholder: 'Search leads by #, name, phone…' },
];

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

const TAB_SCOPE = {
  leads: 'lead',
  performance: 'lead',
  winloss: 'lead',
  quotes: 'quote',
  contracts: 'quote',
  engagement: 'quote',
  commission: 'quote',
};

const QUICK_TABS = [
  { id: 'contracts',  label: 'Contracts',  icon: FileSignature },
  { id: 'engagement', label: 'Engagement', icon: Star },
];

export default function SalesQuickActions({ activeTab, scope: scopeProp, searchValue, onSearchChange, onScopeSelect, onTabSelect }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const role = user?.role;
  const isSalesRep = role === 'user';

  // When `searchValue` is provided, the search input is controlled by the
  // parent (SalesDashboard) so the term also filters the active tab's list.
  // The dropdown quick-jump behavior is preserved either way.
  const controlled = searchValue !== undefined;

  // Scope is owned by the parent (SalesDashboard) so it persists across
  // secondary-tab clicks; fall back to the tab-derived mapping for standalone use.
  const scope = scopeProp || TAB_SCOPE[activeTab] || 'quote';
  const [internalTerm, setInternalTerm] = useState('');
  const term = controlled ? (searchValue || '') : internalTerm;
  // Propagate every keystroke to the parent when controlled, and keep a local
  // copy for the uncontrolled (standalone) case.
  const setTerm = (v) => {
    if (controlled) onSearchChange?.(v);
    else setInternalTerm(v);
  };
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [activeLead, setActiveLead] = useState(null);     // full Lead record for the dialog
  const [activeQuoteId, setActiveQuoteId] = useState(null); // quote id for the inline preview modal
  const [visitsOpen, setVisitsOpen] = useState(false);

  // Debounce the search term so a finished search starts ONE read, not a read
  // per keystroke (same pattern as QuotesDashboard).
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 300);
    return () => clearTimeout(t);
  }, [term]);

  // Reset the dropdown + term when switching scope (i.e. crossing record-type
  // boundaries) so stale results don't show.
  useEffect(() => { setTerm(''); setDebounced(''); setOpen(false); }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const searchQuery = useMemo(() => {
    if (!debounced) return null;
    if (scope === 'quote') return quoteSearchQuery(debounced, user, isSalesRep);
    return leadSearchQuery(debounced, user, isSalesRep);
  }, [debounced, scope, user, isSalesRep]);

  const entity = scope === 'quote' ? 'Quote' : 'Lead';
  const sortOpts = '-created_date';

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['sales-quick-search', scope, debounced, user?.email],
    // filter() with an options object returns a page {items, ...}, not an array.
    queryFn: async () => {
      const page = await base44.entities[entity].filter(searchQuery, { sort: sortOpts, limit: SEARCH_LIMIT });
      return page?.items ?? [];
    },
    enabled: !!searchQuery && !!user,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  // Upcoming site visits (next 7 days) — a targeted query fired only when the
  // sheet opens, not on dashboard load.
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const weekEndStr = format(addDays(new Date(), VISITS_DAYS), 'yyyy-MM-dd');
  const visitsQuery = useMemo(() => {
    const q = { site_visit_date: { $gte: todayStr, $lte: weekEndStr } };
    if (isSalesRep) q.assigned_to_email = user.email;
    return q;
  }, [todayStr, weekEndStr, isSalesRep, user]);

  const { data: visits = [], isLoading: visitsLoading, isFetching: visitsFetching } = useQuery({
    queryKey: ['sales-quick-visits', user?.email, todayStr, weekEndStr],
    queryFn: async () => {
      const page = await base44.entities.Lead.filter(visitsQuery, { sort: 'site_visit_date', limit: VISITS_LIMIT });
      return page?.items ?? [];
    },
    enabled: visitsOpen && !!user,
    refetchOnWindowFocus: false,
  });

  function handleSelect(item) {
    setOpen(false);
    if (scope === 'quote') {
      // Open inline as a modal so the rep stays on the dashboard instead of
      // navigating to the full quote editor page.
      setActiveQuoteId(item.id);
      setTerm(''); setDebounced('');
    } else if (scope === 'lead') {
      // Load the full lead record only on selection — the search returned only
      // the minimal fields needed to pick a match.
      loadAndOpenLead(item.id);
    }
  }

  async function loadAndOpenLead(leadId) {
    try {
      const full = await base44.entities.Lead.get(leadId);
      setActiveLead(full);
    } catch (e) {
      toast.error('Could not open this lead.');
    }
  }

  function handleVisitOpen(leadId) {
    setVisitsOpen(false);
    loadAndOpenLead(leadId);
  }

  const activeScope = SCOPES.find(s => s.key === scope);
  const SearchIcon = activeScope.icon;

  return (
    <div className="rounded-[22px] border border-[#ddd4c7] bg-white shadow-[0_18px_50px_rgba(37,35,31,.12),0_0_0_4px_rgba(230,95,46,.14)]">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 p-3.5">
        {/* Scope toggle + search */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="flex items-center rounded-[14px] bg-[#f3ece0] p-1 shrink-0">
            {SCOPES.map(s => {
              const Icon = s.icon;
              const active = scope === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => onScopeSelect?.(s.key)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[11px] text-sm font-bold transition-[background-color,color,box-shadow] ${
                    active ? 'bg-[#e65f2e] text-white shadow-[0_3px_10px_rgba(230,95,46,.35)]' : 'text-[#6d675c] hover:text-[#25231f]'
                  }`}
                  title={`Search ${s.label.toLowerCase()}s`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* Quick secondary tabs — Signed Contracts + Quote Engagement,
              placed beside the Lead/Quote scope toggle by the search bar. */}
          <div className="flex items-center gap-1.5 shrink-0">
            {QUICK_TABS.map(t => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onTabSelect?.(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[11px] text-sm font-bold transition-[background-color,color,box-shadow] border ${
                    active
                      ? 'bg-[#25231f] text-white border-[#25231f] shadow-[0_3px_10px_rgba(37,35,31,.25)]'
                      : 'bg-white text-[#6d675c] border-[#ddd4c7] hover:text-[#25231f] hover:border-[#25231f]'
                  }`}
                  title={t.label}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 min-w-0">
            <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-[#e65f2e] pointer-events-none" />
            <Input
              value={term}
              onChange={e => { setTerm(e.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              placeholder={activeScope.placeholder}
              className="pl-12 pr-4 h-[52px] text-base font-semibold border-[#ddd4c7] bg-[#fffdf9] text-[#25231f] focus-visible:border-[#e65f2e] focus-visible:ring-[3px] focus-visible:ring-[rgba(230,95,46,.2)]"
              aria-label={`Search ${activeScope.label.toLowerCase()}s`}
            />
            {term && (
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => { setTerm(''); setDebounced(''); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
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
          </div>
        </div>

        {/* Upcoming visits quick action — targeted query fires only on open */}
        <Button variant="outline" onClick={() => setVisitsOpen(true)} className="gap-2 shrink-0 h-[52px] px-[18px] border-[#ddd4c7] hover:border-[#e65f2e] hover:text-[#e65f2e] hover:shadow-[0_4px_14px_rgba(230,95,46,.15)] active:bg-[#fdeee6] font-bold">
          <CalendarClock className="w-4 h-4 text-[#e65f2e]" />
          Upcoming visits
        </Button>
      </div>

      {/* Lead detail dialog (lazy) */}
      {activeLead && (
        <Suspense fallback={null}>
          <LeadDetailDialog
            lead={activeLead}
            open={!!activeLead}
            onClose={() => setActiveLead(null)}
            currentUser={user}
            onLeadUpdate={() => {
              queryClient.invalidateQueries({ queryKey: ['sales-quick-visits'] });
            }}
            allLeads={[]}
            initialTab="overview"
          />
        </Suspense>
      )}

      {/* Quote preview modal (lazy) — opens inline instead of leaving the dashboard */}
      {activeQuoteId && (
        <Suspense fallback={null}>
          <QuotePreviewModal quoteId={activeQuoteId} onClose={() => setActiveQuoteId(null)} />
        </Suspense>
      )}

      {/* Upcoming site visits sheet */}
      <Sheet open={visitsOpen} onOpenChange={setVisitsOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-primary" />
              Upcoming site visits
            </SheetTitle>
            <p className="text-sm text-muted-foreground">
              Next {VISITS_DAYS} days · {visits.length} visit{visits.length !== 1 ? 's' : ''}
            </p>
          </SheetHeader>

          {(visitsLoading || visitsFetching) && (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          )}

          {!visitsLoading && visits.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No site visits scheduled in the next {VISITS_DAYS} days.</p>
          )}

          <div className="space-y-2">
            {visits.map(lead => (
              <div
                key={lead.id}
                onClick={() => handleVisitOpen(lead.id)}
                className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/40 cursor-pointer transition-colors group"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{lead.customer_name}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                    {lead.lead_number && <span className="text-xs text-muted-foreground">#{lead.lead_number}</span>}
                    {lead.site_visit_date && <span className="text-xs text-amber-600 font-medium">{fmtDate(lead.site_visit_date)}</span>}
                    {lead.site_visit_time_window && <span className="text-xs text-muted-foreground capitalize">{lead.site_visit_time_window}</span>}
                    {lead.assigned_to_name && <span className="text-xs text-indigo-600">{lead.assigned_to_name}</span>}
                    {lead.renovation_type && <span className="text-xs text-muted-foreground">{lead.renovation_type}</span>}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0 ml-2 group-hover:text-foreground transition-colors" />
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}