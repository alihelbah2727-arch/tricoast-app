import React from 'react';
import { Search, X, Clock, SlidersHorizontal, GitBranch } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/lib/LanguageContext';

const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity', 'Cancelled'];

const CANADIAN_REGIONS = ['Alberta','Calgary','Edmonton','Red Deer','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Manitoba','New Brunswick','Newfoundland and Labrador','Northwest Territories','Nova Scotia','Nunavut','Ontario','GTA','Ottawa','Prince Edward Island','Quebec','Montreal','Quebec City','Saskatchewan','Yukon'];

// New UI: a filter that is on must be obvious (owner, 2026-12-14: "I forgot it was filtering").
// Selected chips are solid orange; dropdowns and dates that are set get an orange outline.
const CHIP_ON = 'bg-primary text-primary-foreground shadow-sm ring-1 ring-primary';
const CHIP_OFF = 'bg-muted text-muted-foreground hover:bg-muted/80';
const SET = 'border-primary bg-primary/10 text-foreground font-semibold ring-1 ring-primary/60';

export default function LeadsGlobalFilters({
  search, setSearch,
  statusFilter, setStatusFilter,
  renoFilter, setRenoFilter,
  repFilter, setRepFilter,
  regionFilter, setRegionFilter,
  dateFrom, setDateFrom,
  dateTo, setDateTo,
  staleOnly, setStaleOnly,
  leadTypeFilter, setLeadTypeFilter,
  renovationTypes = [],
  leadTypes = [],
  repOptions = [], // array of [email, name]
  showAdminFilters = false,
  filteredCount,
  hideSearch = false, // when embedded in the Sales dashboard, the top unified search covers text search
  hideStatus = false, // when embedded, the Sales dashboard's global filter strip covers status
  statuses = LEAD_STATUSES, // status chips: a status name, or { id, label } for a combined one
  workChips = null, // New UI: on the Needs attention tab, what-to-do chips replace the status chips
  workChip = 'all',
  setWorkChip = () => {},
  repeatOnly = false, // New UI: only leads whose customer has more than one lead
  setRepeatOnly = null,
  repeatCount = 0,
}) {
  const { label } = useLanguage();
  const onWork = Array.isArray(workChips);

  // Every filter that is on, in words, each with its own way to turn it off.
  const statusText = (v) => { const x = statuses.find((t) => (typeof t === 'string' ? t : t.id) === v); return typeof x === 'object' ? x.label : v; };
  const repName = (email) => (repOptions.find(([e]) => e === email) || [])[1] || email;
  const active = [
    search && { key: 'search', text: `Search: "${search}"`, off: () => setSearch('') },
    onWork && workChip !== 'all' && { key: 'work', text: (workChips.find((c) => c.id === workChip) || {}).label || workChip, off: () => setWorkChip('all') },
    !onWork && !hideStatus && statusFilter !== 'All' && { key: 'status', text: `Status: ${statusText(statusFilter)}`, off: () => setStatusFilter('All') },
    leadTypeFilter !== 'all' && { key: 'type', text: `Lead type: ${leadTypeFilter}`, off: () => setLeadTypeFilter('all') },
    renoFilter !== 'all' && { key: 'reno', text: `Renovation: ${renoFilter}`, off: () => setRenoFilter('all') },
    repFilter !== 'all' && { key: 'rep', text: `Consultant: ${repName(repFilter)}`, off: () => setRepFilter('all') },
    regionFilter !== 'all' && { key: 'region', text: `Region: ${regionFilter}`, off: () => setRegionFilter('all') },
    dateFrom && { key: 'from', text: `Created from ${dateFrom}`, off: () => setDateFrom('') },
    dateTo && { key: 'to', text: `Created up to ${dateTo}`, off: () => setDateTo('') },
    !onWork && staleOnly && { key: 'stale', text: 'No activity 48h+', off: () => setStaleOnly(false) },
    repeatOnly && { key: 'repeat', text: 'Repeat customers', off: () => setRepeatOnly?.(false) },
  ].filter(Boolean);

  const clearAll = () => {
    setSearch('');
    if (!hideStatus) setStatusFilter('All'); // status is owned by the global strip when embedded
    setRenoFilter('all'); setLeadTypeFilter('all'); setRepFilter('all');
    setRegionFilter('all'); setDateFrom(''); setDateTo(''); setStaleOnly(false); setWorkChip('all'); setRepeatOnly?.(false);
  };

  return (
    <Card className="px-3 py-2.5 mb-4 gap-2.5 flex flex-col">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span className="font-medium uppercase tracking-wide">{label('Filters')}</span>
      </div>

      {/* Row 1: search + dropdowns — wraps so the search keeps a usable width
          and dropdown labels never truncate, even in a narrow column. The text
          search input is hidden when this filter bar lives inside the Sales
          dashboard, where the top unified search already finds records. */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:flex-wrap gap-2">
        {!hideSearch && (
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={label('Search by customer name, lead #, Booking ID or phone...')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        )}
        <Select value={leadTypeFilter} onValueChange={setLeadTypeFilter}>
          <SelectTrigger className={`w-full sm:w-44 h-8 text-xs shrink-0 ${leadTypeFilter !== 'all' ? SET : ''}`}>
            <SelectValue placeholder={label('Lead Type')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{label('All Lead Types')}</SelectItem>
            {leadTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={renoFilter} onValueChange={setRenoFilter}>
          <SelectTrigger className={`w-full sm:w-48 h-8 text-xs shrink-0 ${renoFilter !== 'all' ? SET : ''}`}>
            <SelectValue placeholder={label('Renovation Type')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{label('All Renovation Types')}</SelectItem>
            {renovationTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        {showAdminFilters && (
          <Select value={repFilter} onValueChange={setRepFilter}>
            <SelectTrigger className={`w-full sm:w-40 h-8 text-xs shrink-0 ${repFilter !== 'all' ? SET : ''}`}>
              <SelectValue placeholder={label('All Reps')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{label('All Reps')}</SelectItem>
              {repOptions.map(([email, name]) => (
                <SelectItem key={email} value={email}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {showAdminFilters && (
          <Select value={regionFilter} onValueChange={setRegionFilter}>
            <SelectTrigger className={`w-full sm:w-40 h-8 text-xs shrink-0 ${regionFilter !== 'all' ? SET : ''}`}>
              <SelectValue placeholder={label('All Regions')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{label('All Regions')}</SelectItem>
              {CANADIAN_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <div className="flex gap-1.5 shrink-0">
          <input
            type="date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            title="Created from"
            className={`h-8 w-full sm:w-32 text-xs border border-input rounded-md px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring ${dateFrom ? SET : ''}`}
            max={dateTo || undefined}
          />
          <input
            type="date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            title="Created up to"
            className={`h-8 w-full sm:w-32 text-xs border border-input rounded-md px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring ${dateTo ? SET : ''}`}
            min={dateFrom || undefined}
          />
        </div>
      </div>

      {/* Row 2: status pills (hidden when embedded — the Sales dashboard's
          global filter strip is the single status control) + 48h toggle + clear */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {onWork && (
          <div className="flex flex-wrap gap-1" data-testid="work-chips">
            {[{ id: 'all', label: 'All', count: null }, ...workChips].map((c) => (
              <button
                key={c.id}
                onClick={() => setWorkChip(c.id)}
                title={c.title}
                data-testid={`work-chip-${c.id}`}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  workChip === c.id ? (c.id === 'all' ? 'bg-secondary text-secondary-foreground shadow-sm' : CHIP_ON) : CHIP_OFF
                }`}
              >
                {c.label}{c.count != null ? ` (${c.count})` : ''}
              </button>
            ))}
          </div>
        )}
        {!hideStatus && !onWork && (
          <div className="flex flex-wrap gap-1" data-testid="status-chips">
            {['All', ...statuses].map(x => { const s = typeof x === 'string' ? x : x.id; const text = typeof x === 'string' ? x : x.label; return (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  statusFilter === s ? (s === 'All' ? 'bg-secondary text-secondary-foreground shadow-sm' : CHIP_ON) : CHIP_OFF
                }`}
                data-testid={`status-chip-${s}`}
              >
                {label(text)}
              </button>
            ); })}
          </div>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          {setRepeatOnly && (
            <button
              onClick={() => setRepeatOnly((v) => !v)}
              data-testid="repeat-filter"
              aria-pressed={repeatOnly}
              title="Only customers with more than one lead (same name and same email or phone, or linked by staff). Each customer's leads are listed together."
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                repeatOnly ? CHIP_ON : CHIP_OFF
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" /> {label('Repeat customers')} ({repeatCount})
            </button>
          )}
          {!onWork && <button
            onClick={() => setStaleOnly(v => !v)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
              staleOnly ? CHIP_ON : CHIP_OFF
            }`}
            title="Show only leads with no activity in the last 48 hours"
          >
            <Clock className="w-3.5 h-3.5" /> {label('No activity 48h+')}
          </button>}
        </div>
      </div>

      {/* Row 3: what is filtering the list, impossible to miss */}
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-3 py-2 text-xs" data-testid="active-filters" role="status">
          <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
          <span className="font-semibold text-foreground">
            {label('Filtered')}: {filteredCount} {label(filteredCount !== 1 ? 'leads shown' : 'lead shown')}
          </span>
          {active.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={a.off}
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-background px-2 py-0.5 font-medium text-foreground hover:border-primary"
              title="Turn this filter off"
              data-testid={`active-filter-${a.key}`}
            >
              {a.text} <X className="h-3 w-3" />
            </button>
          ))}
          <button type="button" onClick={clearAll} className="ml-auto font-semibold text-primary hover:underline" data-testid="clear-all-filters">
            {label('Clear all')}
          </button>
        </div>
      )}
    </Card>
  );
}