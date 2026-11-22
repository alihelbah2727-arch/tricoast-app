import React from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Combobox } from '@/components/ui/combobox';

const QUICK_VIEWS = [
  { id: 'needs_action', label: 'Needs Action' },
  { id: 'ready_to_schedule', label: 'Ready to Schedule' },
  { id: 'conflicts', label: 'Conflicts' },
  { id: 'unassigned_trades', label: 'Unassigned Trades' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'scope_changed', label: 'Scope Changed' },
];

const STAGE_OPTIONS = [
  'New', 'Tentative', 'Confirmed',
];

const SELECT_CLS = 'h-8 rounded-md border border-input bg-transparent px-2 text-xs';

export default function SchedulingTreeFilters({
  filters, setFilters, search, setSearch,
  territories, pmOptions = [], consultantOptions = [], subcontractorOptions = [],
  activeQuickView, setActiveQuickView, matchCount,
}) {
  const update = (patch) => setFilters(f => ({ ...f, ...patch }));
  const clearAll = () => {
    setFilters({ startWeek: '', territory: '', stage: '', projectManager: '', consultant: '', subcontractor: '' });
    setActiveQuickView(null);
    setSearch('');
  };
  const hasActive = (filters.startWeek && filters.startWeek !== 'next_6_weeks') || filters.territory || filters.stage || filters.projectManager || filters.consultant || filters.subcontractor || search || activeQuickView;

  return (
    <div className="rounded-lg border border-border bg-card px-2 py-1.5 flex flex-col gap-1.5">
      {/* One horizontal toolbar — search + every dropdown side by side */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search customer, quote #, address, type…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>
        <select
          value={filters.stage || ''}
          onChange={e => update({ stage: e.target.value })}
          className={SELECT_CLS}
          style={{ borderColor: 'rgb(247 142 59)' }}
        >
          <option value="">All Stages</option>
          {STAGE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          value={filters.territory || ''}
          onChange={e => update({ territory: e.target.value })}
          className={SELECT_CLS}
        >
          <option value="">All Territories</option>
          <option value="unassigned">Unassigned Territory</option>
          {territories.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          value={filters.startWeek || ''}
          onChange={e => update({ startWeek: e.target.value })}
          className={SELECT_CLS}
        >
          <option value="">All Start Dates</option>
          <option value="next_6_weeks">Within Next 6 Weeks</option>
          <option value="overdue">Overdue / Already Started</option>
          <option value="this_week">Starting This Week</option>
          <option value="week_1">In 1 Week</option>
          <option value="week_2">In 2 Weeks</option>
          <option value="week_3">In 3 Weeks</option>
          <option value="week_4">In 4 Weeks</option>
          <option value="week_5">In 5 Weeks</option>
          <option value="week_6">In 6 Weeks</option>
          <option value="more_6">More Than 6 Weeks Out</option>
          <option value="none">No Start Date</option>
        </select>
        <div className="flex-1 min-w-[150px]">
          <Combobox
            options={pmOptions}
            value={filters.projectManager || ''}
            onValueChange={(v) => update({ projectManager: v })}
            placeholder="All Project Managers"
            searchPlaceholder="Search project managers…"
            emptyText="No project managers assigned."
            className="h-8 text-xs"
          />
        </div>
        <div className="flex-1 min-w-[150px]">
          <Combobox
            options={consultantOptions}
            value={filters.consultant || ''}
            onValueChange={(v) => update({ consultant: v })}
            placeholder="All Consultants"
            searchPlaceholder="Search consultants…"
            emptyText="No consultants assigned."
            className="h-8 text-xs"
          />
        </div>
        <div className="flex-1 min-w-[150px]">
          <Combobox
            options={subcontractorOptions}
            value={filters.subcontractor || ''}
            onValueChange={(v) => update({ subcontractor: v })}
            placeholder="All Subcontractors"
            searchPlaceholder="Search subcontractors…"
            emptyText="No subcontractors assigned."
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {QUICK_VIEWS.map(qv => (
          <button
            key={qv.id}
            onClick={() => setActiveQuickView(activeQuickView === qv.id ? null : qv.id)}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-all ${activeQuickView === qv.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            {qv.label}
          </button>
        ))}
        <span className="text-[11px] text-muted-foreground ml-auto">{matchCount} job{matchCount !== 1 ? 's' : ''}</span>
        {hasActive && (
          <button onClick={clearAll} className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted">
            <X className="w-3 h-3" /> Clear all
          </button>
        )}
      </div>
    </div>
  );
}