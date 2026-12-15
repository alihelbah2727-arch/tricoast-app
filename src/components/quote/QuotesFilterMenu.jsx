import React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SlidersHorizontal, X } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

// New UI: every quote filter behind ONE "Filters" button, instead of three rows of
// buttons above the list. The filters that are set show as small chips beside the
// button, each with its own x, so nothing set is ever hidden.

const EXACT_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];
export const SORTS = [
  { value: '-created_date', label: 'Newest created' },
  { value: '-updated_date', label: 'Newest updated' },
  { value: 'quote_number', label: 'Quote number A–Z' },
  { value: 'customer_name', label: 'Customer A–Z' },
  { value: '-pinned', label: 'Pinned first' },
];

const selectCls = 'h-8 w-full rounded-md border border-input bg-background px-2 text-sm';

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

/** The filters that are set, as { key, text } — shown as chips and counted on the button. */
export function activeQuoteFilters(f, { tabIds = [] } = {}) {
  const out = [];
  if (f.statusFilter && f.statusFilter !== 'All' && !tabIds.includes(f.statusFilter)) out.push({ key: 'status', text: `Status: ${f.statusFilter}` });
  if (f.contractTypeFilter && f.contractTypeFilter !== 'All') out.push({ key: 'type', text: f.contractTypeFilter === 'AFS' ? 'AFS add-ons' : 'Regular quotes' });
  if (f.privateLeadFilter && f.privateLeadFilter !== 'All') out.push({ key: 'private', text: f.privateLeadFilter === 'Private' ? 'Private leads' : 'Not private' });
  if (f.siteVisitFilter && f.siteVisitFilter !== 'All') out.push({ key: 'visit', text: f.siteVisitFilter === 'Booked' ? 'Site visit booked' : 'No site visit' });
  if (f.salesRepFilter && f.salesRepFilter !== 'All') out.push({ key: 'rep', text: f.salesRepFilter });
  if (f.regionFilter && f.regionFilter !== 'All') out.push({ key: 'region', text: f.regionFilter });
  if (f.dateFrom || f.dateTo) out.push({ key: 'date', text: `${f.dateFrom || '…'} → ${f.dateTo || '…'}` });
  if (f.serverSort && f.serverSort !== '-created_date') out.push({ key: 'sort', text: `Sort: ${(SORTS.find((s) => s.value === f.serverSort) || {}).label || f.serverSort}` });
  return out;
}

export default function QuotesFilterMenu({ filters, set, tabIds = [], allSalesReps = [], allRegions = [], showRep, showRegion, hideStatus = false, onClear }) {
  const { label } = useLanguage();
  const active = activeQuoteFilters(filters, { tabIds });
  const clearOne = (key) => {
    if (key === 'status') set.statusFilter('All');
    if (key === 'type') set.contractTypeFilter('All');
    if (key === 'private') set.privateLeadFilter('All');
    if (key === 'visit') set.siteVisitFilter('All');
    if (key === 'rep') set.salesRepFilter('All');
    if (key === 'region') set.regionFilter('All');
    if (key === 'date') { set.dateFrom(''); set.dateTo(''); }
    if (key === 'sort') set.serverSort('-created_date');
  };
  const exactStatus = EXACT_STATUSES.includes(filters.statusFilter) ? filters.statusFilter : '';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" data-testid="quote-filters-btn"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${active.length ? 'border-primary/50 bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
            <SlidersHorizontal className="h-4 w-4" />
            {label('Filters')}{active.length ? ` (${active.length})` : ''}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(92vw,420px)] p-4" data-testid="quote-filters-panel">
          <div className="grid grid-cols-2 gap-3">
            {!hideStatus && (
              <Field label={label('Exact status')}>
                <select className={selectCls} value={exactStatus} onChange={(e) => set.statusFilter(e.target.value || 'All')} data-testid="filter-status">
                  <option value="">{label('Any (use the tabs)')}</option>
                  {EXACT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
                </select>
              </Field>
            )}
            <Field label={label('Sort')}>
              <select className={selectCls} value={filters.serverSort} onChange={(e) => set.serverSort(e.target.value)} data-testid="filter-sort">
                {SORTS.map((s) => <option key={s.value} value={s.value}>{label(s.label)}</option>)}
              </select>
            </Field>
            <Field label={label('Quote type')}>
              <select className={selectCls} value={filters.contractTypeFilter} onChange={(e) => set.contractTypeFilter(e.target.value)} data-testid="filter-type">
                <option value="All">{label('All Types')}</option>
                <option value="Regular">{label('Regular')}</option>
                <option value="AFS">{label('AFS')}</option>
              </select>
            </Field>
            <Field label={label('Private leads')}>
              <select className={selectCls} value={filters.privateLeadFilter} onChange={(e) => set.privateLeadFilter(e.target.value)} data-testid="filter-private">
                <option value="All">{label('All Leads')}</option>
                <option value="Private">{label('Private')}</option>
                <option value="Not Private">{label('Not Private')}</option>
              </select>
            </Field>
            <Field label={label('Site Visit')}>
              <select className={selectCls} value={filters.siteVisitFilter} onChange={(e) => set.siteVisitFilter(e.target.value)} data-testid="filter-visit">
                <option value="All">{label('All Site Visits')}</option>
                <option value="Booked">{label('Booked')}</option>
                <option value="Not Booked">{label('Not Booked')}</option>
              </select>
            </Field>
            {showRep && allSalesReps.length > 0 && (
              <Field label={label('Sales Rep')}>
                <select className={selectCls} value={filters.salesRepFilter} onChange={(e) => set.salesRepFilter(e.target.value)} data-testid="filter-rep">
                  <option value="All">{label('All Sales Reps')}</option>
                  {allSalesReps.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
            )}
            {showRegion && allRegions.length > 0 && (
              <Field label={label('Region')}>
                <select className={selectCls} value={filters.regionFilter} onChange={(e) => set.regionFilter(e.target.value)} data-testid="filter-region">
                  <option value="All">{label('All Regions')}</option>
                  {allRegions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
            )}
            <Field label={label('Quote date from')}>
              <input type="date" className={selectCls} value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(e) => set.dateFrom(e.target.value)} />
            </Field>
            <Field label={label('Quote date to')}>
              <input type="date" className={selectCls} value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(e) => set.dateTo(e.target.value)} />
            </Field>
          </div>
          {active.length > 0 && (
            <button type="button" onClick={onClear} className="mt-3 flex items-center gap-1 text-xs text-muted-foreground hover:text-primary">
              <X className="h-3 w-3" /> {label('Clear all')}
            </button>
          )}
        </PopoverContent>
      </Popover>
      {active.map((a) => (
        <span key={a.key} data-testid={`filter-chip-${a.key}`} className="inline-flex h-7 items-center gap-1 rounded-full border border-primary/30 bg-primary/5 pl-2.5 pr-1 text-xs font-medium text-foreground">
          {a.text}
          <button type="button" aria-label={`Remove ${a.text}`} onClick={() => clearOne(a.key)} className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {active.length > 1 && (
        <button type="button" onClick={onClear} className="text-xs text-muted-foreground hover:text-primary">{label('Clear all')}</button>
      )}
    </div>
  );
}
