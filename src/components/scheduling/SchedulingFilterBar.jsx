import React, { useMemo } from 'react';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuLabel, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Search, LayoutList, CalendarDays, Calendar, Eye, Clock,
  CalendarCheck, CheckCircle2, BadgeCheck, Boxes, MapPin,
  SlidersHorizontal, Check, ArrowUpDown, User,
} from 'lucide-react';

const SORT_OPTIONS = [
  { value: 'updated_desc', label: 'Newest updated' },
  { value: 'updated_asc',  label: 'Oldest updated' },
  { value: 'created_desc', label: 'Newest created' },
  { value: 'created_asc',  label: 'Oldest created' },
  { value: 'sold_desc',    label: 'Newest sold' },
  { value: 'sold_asc',     label: 'Oldest sold' },
  { value: 'start_asc',    label: 'Soonest start' },
  { value: 'quote_asc',    label: 'Quote # A→Z' },
  { value: 'quote_desc',   label: 'Quote # Z→A' },
];

function Segmented({ children, className = '' }) {
  return (
    <div className={`inline-flex items-center rounded-lg border border-border overflow-hidden bg-card ${className}`}>
      {children}
    </div>
  );
}

function SegButton({ active, onClick, title, icon: Icon, label }) {
  return (
    <button
      onClick={onClick}
      title={title || label}
      className={`flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium transition-colors border-r last:border-r-0 ${
        active ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'
      }`}
    >
      {Icon && <Icon className="w-3.5 h-3.5" />}
      {label && <span>{label}</span>}
    </button>
  );
}

function StatusPill({ active, onClick, icon: Icon, label, count, tone }) {
  const tones = {
    all: active ? 'bg-slate-100 text-slate-800' : '',
    needs_action: active ? 'bg-amber-50 text-amber-800' : '',
    ready: active ? 'bg-teal-50 text-teal-800' : '',
    actioned: active ? 'bg-emerald-50 text-emerald-800' : '',
    completed: active ? 'bg-blue-50 text-blue-800' : '',
  };
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium transition-colors border-r last:border-r-0 ${
        active ? tones[tone] || 'bg-muted' : 'bg-card text-muted-foreground hover:bg-muted'
      }`}
    >
      {Icon && <Icon className="w-3.5 h-3.5" />}
      <span className="hidden sm:inline">{label}</span>
      <span className={`px-1 rounded text-[10px] font-semibold ${active ? 'bg-foreground/15' : 'bg-muted text-muted-foreground'}`}>{count}</span>
    </button>
  );
}

export default function SchedulingFilterBar({
  viewTab, setViewTab,
  actionFilter, setActionFilter,
  counts,
  viewMode, setViewMode,
  viewModeCounts,
  addOnFilter, setOnAddOnFilter,
  addOnCount,
  search, setSearch,
  regions, districts, stores,
  regionFilter, setRegionFilter,
  districtFilter, setDistrictFilter,
  storeFilter, setStoreFilter,
  consultants,
  consultantFilter, setConsultantFilter,
  sortMode, setSortMode,
}) {
  const scopeLabel = viewMode === 'p1_verified' ? 'P1 Verified' : 'All Sold';
  const sortLabel = SORT_OPTIONS.find(o => o.value === sortMode)?.label || 'Sort';
  const activeCount = (regionFilter !== 'All' ? 1 : 0) + (districtFilter !== 'All' ? 1 : 0) + (storeFilter !== 'All' ? 1 : 0) + (consultantFilter !== 'All' ? 1 : 0);
  const activeFilters = (addOnFilter ? 1 : 0) + activeCount;

  const locationLabel = activeCount === 0 ? 'All Locations' : [regionFilter, districtFilter, storeFilter].filter(v => v && v !== 'All').join(' · ');

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* View switch */}
      <Segmented>
        <SegButton active={viewTab === 'list'} onClick={() => setViewTab('list')} title="List View" icon={LayoutList} />
        <SegButton active={viewTab === 'gantt'} onClick={() => setViewTab('gantt')} title="Gantt Chart" icon={CalendarDays} />
        <SegButton active={viewTab === 'calendar'} onClick={() => setViewTab('calendar')} title="Calendar" icon={Calendar} />
      </Segmented>

      {/* Status segmented bar */}
      <Segmented>
        <StatusPill tone="all" active={actionFilter === 'all'} onClick={() => setActionFilter('all')} icon={Eye} label="All" count={counts.all} />
        <StatusPill tone="needs_action" active={actionFilter === 'needs_action'} onClick={() => setActionFilter('needs_action')} icon={Clock} label="Needs Action" count={counts.needsAction} />
        <StatusPill tone="ready" active={actionFilter === 'ready_to_schedule'} onClick={() => setActionFilter('ready_to_schedule')} icon={CalendarCheck} label="Ready" count={counts.readyToSchedule} />
        <StatusPill tone="actioned" active={actionFilter === 'actioned'} onClick={() => setActionFilter('actioned')} icon={CheckCircle2} label="Actioned" count={counts.actioned} />
        <StatusPill tone="completed" active={actionFilter === 'completed'} onClick={() => setActionFilter('completed')} icon={BadgeCheck} label="Completed" count={counts.completed} />
      </Segmented>

      {/* Search */}
      <div className="relative flex-1 min-w-[160px]">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder="Search jobs..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-8 text-sm" />
      </div>

      {/* Sort dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted text-xs font-medium transition-colors">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{sortLabel}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Sort rows by</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={sortMode} onValueChange={setSortMode}>
            {SORT_OPTIONS.map(o => (
              <DropdownMenuRadioItem key={o.value} value={o.value} className="text-xs">{o.label}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Scope dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors ${addOnFilter ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{scopeLabel}</span>
            {addOnFilter && <span className="px-1 rounded bg-indigo-200 text-indigo-900 text-[10px] font-semibold">Add-On</span>}
            <Check className="w-3 h-3 opacity-50" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="text-xs text-muted-foreground">View Scope</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={viewMode} onValueChange={setViewMode}>
            <DropdownMenuRadioItem value="p1_verified" className="text-xs">
              P1 Verified <span className="ml-auto text-[10px] text-muted-foreground">{viewModeCounts.p1Verified}</span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="all_sold" className="text-xs">
              All Sold Jobs <span className="ml-auto text-[10px] text-muted-foreground">{viewModeCounts.allSold}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked={addOnFilter} onCheckedChange={setOnAddOnFilter} className="text-xs">
            Add-Ons Only <span className="ml-auto text-[10px] text-muted-foreground">{addOnCount}</span>
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Location dropdown */}
      {(regions.length > 1 || districts.length > 1 || stores.length > 1) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors max-w-[200px] ${activeCount > 0 ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{locationLabel}</span>
              {activeCount > 0 && (
                <button
                  className="shrink-0 ml-0.5 hover:text-primary/70"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setRegionFilter('All'); setDistrictFilter('All'); setStoreFilter('All'); }}
                  title="Clear location"
                >
                  <span className="px-1 rounded bg-primary/15 text-[10px] font-semibold">{activeCount}</span>
                </button>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {regions.length > 1 && (
              <>
                <DropdownMenuLabel className="text-xs text-muted-foreground">Region</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={regionFilter} onValueChange={setRegionFilter}>
                  {regions.map(r => <DropdownMenuRadioItem key={r} value={r} className="text-xs">{r === 'All' ? 'All Regions' : r}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </>
            )}
            {districts.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">District</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={districtFilter} onValueChange={setDistrictFilter}>
                  {districts.map(d => <DropdownMenuRadioItem key={d} value={d} className="text-xs">{d === 'All' ? 'All Districts' : d}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </>
            )}
            {stores.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">Store</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={storeFilter} onValueChange={setStoreFilter}>
                  {stores.map(s => <DropdownMenuRadioItem key={s} value={s} className="text-xs">{s === 'All' ? 'All Stores' : s}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* Consultant dropdown */}
      {consultants.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors max-w-[200px] ${consultantFilter !== 'All' ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{consultantFilter === 'All' ? 'All Consultants' : consultantFilter}</span>
              {consultantFilter !== 'All' && (
                <button
                  className="shrink-0 ml-0.5 hover:text-primary/70"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setConsultantFilter('All'); }}
                  title="Clear consultant"
                >
                  <span className="px-1 rounded bg-primary/15 text-[10px] font-semibold">1</span>
                </button>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 max-h-[60vh] overflow-y-auto">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Consultant</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={consultantFilter} onValueChange={setConsultantFilter}>
              {consultants.map(c => <DropdownMenuRadioItem key={c} value={c} className="text-xs">{c === 'All' ? 'All Consultants' : c}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* Active filter clear-all */}
      {activeFilters > 0 && (
        <button
          onClick={() => { setOnAddOnFilter(false); setRegionFilter('All'); setDistrictFilter('All'); setStoreFilter('All'); setConsultantFilter('All'); setSearch(''); }}
          className="text-xs text-muted-foreground hover:text-primary px-1.5 h-8 flex items-center gap-1"
        >
          Clear all
        </button>
      )}
    </div>
  );
}