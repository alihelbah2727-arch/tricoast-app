import React from 'react';
import { Search, X, Clock, SlidersHorizontal } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/lib/LanguageContext';

const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity', 'Cancelled'];

const CANADIAN_REGIONS = ['Alberta','Calgary','Edmonton','Red Deer','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Manitoba','New Brunswick','Newfoundland and Labrador','Northwest Territories','Nova Scotia','Nunavut','Ontario','GTA','Ottawa','Prince Edward Island','Quebec','Montreal','Quebec City','Saskatchewan','Yukon'];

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
}) {
  const { label } = useLanguage();
  const filtersActive = search || statusFilter !== 'All' || renoFilter !== 'all' || leadTypeFilter !== 'all' || repFilter !== 'all' || regionFilter !== 'all' || dateFrom || dateTo || staleOnly;

  const clearAll = () => {
    setSearch('');
    if (!hideStatus) setStatusFilter('All'); // status is owned by the global strip when embedded
    setRenoFilter('all'); setLeadTypeFilter('all'); setRepFilter('all');
    setRegionFilter('all'); setDateFrom(''); setDateTo(''); setStaleOnly(false);
  };

  return (
    <Card className="px-3 py-2.5 mb-4 gap-2.5 flex flex-col">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span className="font-medium uppercase tracking-wide">{label('Global filters — applied to all views')}</span>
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
          <SelectTrigger className="w-full sm:w-44 h-8 text-xs shrink-0">
            <SelectValue placeholder={label('Lead Type')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{label('All Lead Types')}</SelectItem>
            {leadTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={renoFilter} onValueChange={setRenoFilter}>
          <SelectTrigger className="w-full sm:w-48 h-8 text-xs shrink-0">
            <SelectValue placeholder={label('Renovation Type')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{label('All Renovation Types')}</SelectItem>
            {renovationTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        {showAdminFilters && (
          <Select value={repFilter} onValueChange={setRepFilter}>
            <SelectTrigger className="w-full sm:w-40 h-8 text-xs shrink-0">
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
            <SelectTrigger className="w-full sm:w-40 h-8 text-xs shrink-0">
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
            className="h-8 w-full sm:w-32 text-xs border border-input rounded-md px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            max={dateTo || undefined}
          />
          <input
            type="date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            className="h-8 w-full sm:w-32 text-xs border border-input rounded-md px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            min={dateFrom || undefined}
          />
        </div>
      </div>

      {/* Row 2: status pills (hidden when embedded — the Sales dashboard's
          global filter strip is the single status control) + 48h toggle + clear */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {!hideStatus && (
          <div className="flex flex-wrap gap-1">
            {['All', ...LEAD_STATUSES].map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                  statusFilter === s
                    ? 'bg-secondary text-secondary-foreground shadow-sm'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {label(s)}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setStaleOnly(v => !v)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
              staleOnly
                ? 'bg-amber-100 text-amber-800 border border-amber-300 shadow-sm'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
            title="Show only leads with no activity in the last 48 hours"
          >
            <Clock className="w-3.5 h-3.5" /> {label('No activity 48h+')}
          </button>
          {filtersActive && (
            <button
              onClick={clearAll}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-3.5 h-3.5" /> {label('Clear filters')}
            </button>
          )}
        </div>
      </div>

      {/* Row 3: filter result count */}
      {filtersActive && (
        <p className="text-xs text-muted-foreground">
          {label('Showing')} <span className="font-semibold text-foreground">{filteredCount}</span> {label(filteredCount !== 1 ? 'leads matching your filters' : 'lead matching your filters')}
        </p>
      )}
    </Card>
  );
}