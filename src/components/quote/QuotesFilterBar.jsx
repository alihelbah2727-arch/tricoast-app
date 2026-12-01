import React from 'react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuLabel, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Search, Calendar, MapPin, User, CalendarClock, X, ChevronDown,
} from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

function Segmented({ children, className = '' }) {
  return (
    <div className={`inline-flex items-center rounded-lg border border-border overflow-hidden bg-card flex-wrap ${className}`}>
      {children}
    </div>
  );
}

function SegButton({ active, onClick, label, tone = 'primary' }) {
  const activeTone =
    tone === 'secondary' ? 'bg-secondary text-secondary-foreground' :
    tone === 'amber' ? 'bg-amber-500 text-white' :
    'bg-primary text-primary-foreground';
  return (
    <button
      onClick={onClick}
      className={`flex items-center px-2.5 h-8 text-xs font-medium transition-colors border-r last:border-r-0 ${active ? activeTone : 'bg-card text-muted-foreground hover:bg-muted'}`}
    >
      {label}
    </button>
  );
}

function FilterDropdown({ icon: Icon, label, value, children, active }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors max-w-[200px] ${active ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
          <span className="truncate">{label}</span>
          <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 max-h-[60vh] overflow-y-auto">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function QuotesFilterBar({
  search, setSearch,
  statusFilter, setStatusFilter, statuses,
  specialStatuses = [],
  contractTypeFilter, setContractTypeFilter,
  privateLeadFilter, setPrivateLeadFilter,
  siteVisitFilter, setSiteVisitFilter,
  salesRepFilter, setSalesRepFilter, allSalesReps,
  regionFilter, setRegionFilter, allRegions,
  dateFrom, setDateFrom, dateTo, setDateTo,
  showRep, showRegion,
  onClear, hasActiveFilters,
  hideSearch = false, // when embedded in the Sales dashboard, the top unified search covers text search
  hideStatus = false, // when embedded, the Sales dashboard's global filter strip covers status
}) {
  const { label } = useLanguage();
  const siteVisitLabel = label(siteVisitFilter === 'All' ? 'All Site Visits' : siteVisitFilter === 'Booked' ? 'Booked' : 'Not Booked');
  const repLabel = salesRepFilter === 'All' ? label('All Sales Reps') : salesRepFilter;
  const regionLabel = regionFilter === 'All' ? label('All Regions') : regionFilter;
  const dateLabel = (dateFrom || dateTo) ? `${dateFrom || '…'} → ${dateTo || '…'}` : label('Date Range');

  return (
    <div className="flex flex-col gap-2">
      {/* Row 1: status segmented bar. Hidden when embedded — the Sales
          dashboard's global filter strip is the single status control. */}
      {!hideStatus && (
        <Segmented>
          {statuses.map(s => (
            <SegButton
              key={s}
              active={statusFilter === s}
              onClick={() => setStatusFilter(s)}
              tone="secondary"
              label={label(s)}
            />
          ))}
        </Segmented>
      )}

      {/* Row 2: type + privacy segmented bars */}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented>
          <SegButton active={contractTypeFilter === 'All'} onClick={() => setContractTypeFilter('All')} label={label('All Types')} />
          <SegButton active={contractTypeFilter === 'Regular'} onClick={() => setContractTypeFilter('Regular')} label={label('Regular')} />
          <SegButton active={contractTypeFilter === 'AFS'} onClick={() => setContractTypeFilter('AFS')} label={label('AFS')} />
        </Segmented>

        <Segmented>
          <SegButton active={privateLeadFilter === 'All'} onClick={() => setPrivateLeadFilter('All')} tone="amber" label={label('All Leads')} />
          <SegButton active={privateLeadFilter === 'Private'} onClick={() => setPrivateLeadFilter('Private')} tone="amber" label={label('Private')} />
          <SegButton active={privateLeadFilter === 'Not Private'} onClick={() => setPrivateLeadFilter('Not Private')} tone="amber" label={label('Not Private')} />
        </Segmented>

        {specialStatuses.length > 0 && (
          <Segmented>
            {specialStatuses.map(s => (
              <SegButton
                key={s}
                active={statusFilter === s}
                onClick={() => setStatusFilter(statusFilter === s ? 'All' : s)}
                tone="secondary"
                label={label(s)}
              />
            ))}
          </Segmented>
        )}
      </div>

      {/* Row 3: search + dropdown filters + date + clear. The text search input
          is hidden when this bar lives inside the Sales dashboard, where the top
          unified search already finds records — the filters below still apply. */}
      <div className="flex flex-wrap items-center gap-2">
        {!hideSearch && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={label('Search by customer name...')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
        )}

        <FilterDropdown icon={CalendarClock} label={siteVisitLabel} active={siteVisitFilter !== 'All'}>
          <DropdownMenuLabel className="text-xs text-muted-foreground">{label('Site Visit')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={siteVisitFilter} onValueChange={setSiteVisitFilter}>
            <DropdownMenuRadioItem value="All" className="text-xs">{label('All Site Visits')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="Booked" className="text-xs">{label('Booked')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="Not Booked" className="text-xs">{label('Not Booked')}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </FilterDropdown>

        {showRep && allSalesReps.length > 0 && (
          <FilterDropdown icon={User} label={repLabel} active={salesRepFilter !== 'All'}>
            <DropdownMenuLabel className="text-xs text-muted-foreground">{label('Sales Rep')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={salesRepFilter} onValueChange={setSalesRepFilter}>
              <DropdownMenuRadioItem value="All" className="text-xs">{label('All Sales Reps')}</DropdownMenuRadioItem>
              {allSalesReps.map(r => <DropdownMenuRadioItem key={r} value={r} className="text-xs">{r}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </FilterDropdown>
        )}

        {showRegion && allRegions.length > 0 && (
          <FilterDropdown icon={MapPin} label={regionLabel} active={regionFilter !== 'All'}>
            <DropdownMenuLabel className="text-xs text-muted-foreground">{label('Region')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={regionFilter} onValueChange={setRegionFilter}>
              <DropdownMenuRadioItem value="All" className="text-xs">{label('All Regions')}</DropdownMenuRadioItem>
              {allRegions.map(r => <DropdownMenuRadioItem key={r} value={r} className="text-xs">{r}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </FilterDropdown>
        )}

        <Popover>
          <PopoverTrigger asChild>
            <button className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors ${(dateFrom || dateTo) ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
              <Calendar className="w-3.5 h-3.5" />
              <span className="truncate max-w-[160px]">{dateLabel}</span>
              <ChevronDown className="w-3 h-3 opacity-50" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-3">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted-foreground">{label('Quote Date Range')}</span>
              <div className="flex items-center gap-2">
                <div className="flex flex-col">
                  <span className="text-[10px] text-muted-foreground mb-0.5">{label('From')}</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={e => setDateFrom(e.target.value)}
                    className="h-9 w-40 text-sm border border-input rounded-md px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    max={dateTo || undefined}
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-muted-foreground mb-0.5">{label('To')}</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={e => setDateTo(e.target.value)}
                    className="h-9 w-40 text-sm border border-input rounded-md px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    min={dateFrom || undefined}
                  />
                </div>
              </div>
              {(dateFrom || dateTo) && (
                <button
                  onClick={() => { setDateFrom(''); setDateTo(''); }}
                  className="text-xs text-muted-foreground hover:text-foreground self-start flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> {label('Clear dates')}
                </button>
              )}
            </div>
          </PopoverContent>
        </Popover>

        {hasActiveFilters && (
          <button
            onClick={onClear}
            className="text-xs text-muted-foreground hover:text-primary px-1.5 h-8 flex items-center gap-1"
          >
            <X className="w-3 h-3" /> {label('Clear all')}
          </button>
        )}
      </div>
    </div>
  );
}