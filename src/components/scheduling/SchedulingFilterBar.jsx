import React from 'react';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import {
  Search, LayoutList, CalendarDays, Calendar, Eye, Clock,
  CalendarCheck, CheckCircle2, BadgeCheck,
  SlidersHorizontal, ArrowUpDown,
} from 'lucide-react';
import { QUOTE_SORT_OPTIONS as SORT_OPTIONS } from '@/lib/quoteSortOptions';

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
  addOnFilter, setOnAddOnFilter,
  addOnCount,
  p1VerifiedFilter, setP1VerifiedFilter,
  p1VerifiedCount,
  search, setSearch,
  sortMode, setSortMode,
}) {
  const sortLabel = SORT_OPTIONS.find(o => o.value === sortMode)?.label || 'Sort';
  const activeFilters = (addOnFilter ? 1 : 0) + (p1VerifiedFilter ? 1 : 0);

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

      {/* Add-Ons Only toggle */}
      <button
        onClick={() => setOnAddOnFilter(!addOnFilter)}
        className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors ${addOnFilter ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Add-Ons</span>
        {addOnFilter && <span className="px-1 rounded bg-indigo-200 text-indigo-900 text-[10px] font-semibold">{addOnCount}</span>}
      </button>

      {/* P1 Verified Only toggle */}
      <button
        onClick={() => setP1VerifiedFilter(!p1VerifiedFilter)}
        className={`flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors ${p1VerifiedFilter ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
        title="Show only jobs with Payment 1 verified"
      >
        <BadgeCheck className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">P1 Verified</span>
        {p1VerifiedFilter && <span className="px-1 rounded bg-emerald-200 text-emerald-900 text-[10px] font-semibold">{p1VerifiedCount}</span>}
      </button>

      {/* Active filter clear-all */}
      {activeFilters > 0 && (
        <button
          onClick={() => { setOnAddOnFilter(false); setP1VerifiedFilter(false); setSearch(''); }}
          className="text-xs text-muted-foreground hover:text-primary px-1.5 h-8 flex items-center gap-1"
        >
          Clear all
        </button>
      )}
    </div>
  );
}