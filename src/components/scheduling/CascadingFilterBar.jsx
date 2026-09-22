import React from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import {
  Filter, Layers, CalendarRange, MapPin, HardHat, Wrench, User,
  Boxes, Activity, AlertTriangle, X, RotateCcw,
} from 'lucide-react';

function FilterDropdown({ icon: Icon, label, allLabel, value, setValue, options, maxW = 'max-w-[180px]' }) {
  const selected = options.find(o => o.value === value);
  const display = !value || value === 'all' ? allLabel : (selected?.label || allLabel);
  const active = value && value !== 'all';
  // Only show options that have matching jobs (count > 0). "all" always shows.
  const visible = options.filter(o => o.value === 'all' || o.count > 0);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={`flex items-center gap-1.5 h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors ${maxW} ${
            active ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-border bg-card text-muted-foreground hover:bg-muted'
          }`}
        >
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{display}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60 max-h-[60vh] overflow-y-auto">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value || 'all'} onValueChange={setValue}>
          <DropdownMenuRadioItem value="all" className="text-xs">
            {allLabel}
          </DropdownMenuRadioItem>
          {visible.filter(o => o.value !== 'all').map(o => (
            <DropdownMenuRadioItem key={o.value} value={o.value} className="text-xs">
              <span className="truncate">{o.label}</span>
              <span className="ml-auto pl-2 text-[10px] text-muted-foreground font-semibold">{o.count}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function CascadingFilterBar({
  stageOptions, stage, setStage,
  startWeekOptions, startWeek, setStartWeek,
  territoryOptions, territory, setTerritory,
  pmOptions, pm, setPm,
  contractorOptions, contractor, setContractor,
  consultantOptions, consultant, setConsultant,
  projectTypeOptions, projectType, setProjectType,
  schedStatusOptions, schedStatus, setSchedStatus,
  conflictsOnly, setConflictsOnly,
  unassignedTradesOnly, setUnassignedTradesOnly,
  matchCount,
  onClear,
}) {
  const activeChips = [];
  const addChip = (label, onClear) => activeChips.push({ label, onClear });

  if (stage && stage !== 'all') {
    const o = stageOptions.find(x => x.value === stage);
    addChip(`Stage: ${o?.label || stage}`, () => setStage('all'));
  }
  if (startWeek && startWeek !== 'all') {
    const o = startWeekOptions.find(x => x.value === startWeek);
    addChip(`Start: ${o?.label || startWeek}`, () => setStartWeek('all'));
  }
  if (territory && territory !== 'all') {
    const o = territoryOptions.find(x => x.value === territory);
    addChip(`Territory: ${o?.label || territory}`, () => setTerritory('all'));
  }
  if (pm && pm !== 'all') {
    const o = pmOptions.find(x => x.value === pm);
    addChip(`PM: ${o?.label || pm}`, () => setPm('all'));
  }
  if (contractor && contractor !== 'all') {
    const o = contractorOptions.find(x => x.value === contractor);
    addChip(`Contractor: ${o?.label || contractor}`, () => setContractor('all'));
  }
  if (consultant && consultant !== 'all') {
    const o = consultantOptions.find(x => x.value === consultant);
    addChip(`Consultant: ${o?.label || consultant}`, () => setConsultant('all'));
  }
  if (projectType && projectType !== 'all') {
    const o = projectTypeOptions.find(x => x.value === projectType);
    addChip(`Type: ${o?.label || projectType}`, () => setProjectType('all'));
  }
  if (schedStatus && schedStatus !== 'all') {
    const o = schedStatusOptions.find(x => x.value === schedStatus);
    addChip(`Status: ${o?.label || schedStatus}`, () => setSchedStatus('all'));
  }
  if (conflictsOnly) addChip('Jobs With Conflicts', () => setConflictsOnly(false));
  if (unassignedTradesOnly) addChip('Unassigned Trades', () => setUnassignedTradesOnly(false));

  const anyActive = activeChips.length > 0;

  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/30 p-3 mb-4">
      <div className="flex items-center gap-1.5 mb-2.5 text-xs font-semibold text-teal-800">
        <Filter className="w-3.5 h-3.5" />
        Cascading Filters
      </div>

      {/* Row 1 — primary cascade (Stage → Start Week → Territory) */}
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <FilterDropdown icon={Layers} label="Project Stage" allLabel="All Stages"
          value={stage} setValue={setStage} options={stageOptions} />
        <FilterDropdown icon={CalendarRange} label="Start Week" allLabel="All Start Dates"
          value={startWeek} setValue={setStartWeek} options={startWeekOptions} maxW="max-w-[200px]" />
        <FilterDropdown icon={MapPin} label="Territory" allLabel="All Territories"
          value={territory} setValue={setTerritory} options={territoryOptions} />
      </div>

      {/* Row 2 — additional filters */}
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <FilterDropdown icon={HardHat} label="Project Manager" allLabel="All Project Managers"
          value={pm} setValue={setPm} options={pmOptions} />
        <FilterDropdown icon={Wrench} label="Contractor" allLabel="All Contractors"
          value={contractor} setValue={setContractor} options={contractorOptions} />
        <FilterDropdown icon={User} label="Consultant" allLabel="All Consultants"
          value={consultant} setValue={setConsultant} options={consultantOptions} />
        <FilterDropdown icon={Boxes} label="Project Type" allLabel="All Project Types"
          value={projectType} setValue={setProjectType} options={projectTypeOptions} />
        <FilterDropdown icon={Activity} label="Scheduling Status" allLabel="All Scheduling Statuses"
          value={schedStatus} setValue={setSchedStatus} options={schedStatusOptions} maxW="max-w-[200px]" />
        <Button
          variant={conflictsOnly ? 'default' : 'outline'}
          size="sm"
          className={`h-9 text-xs gap-1.5 ${conflictsOnly ? 'bg-amber-500 hover:bg-amber-600 text-white border-0' : ''}`}
          onClick={() => setConflictsOnly(!conflictsOnly)}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Conflicts
        </Button>
        <Button
          variant={unassignedTradesOnly ? 'default' : 'outline'}
          size="sm"
          className={`h-9 text-xs gap-1.5 ${unassignedTradesOnly ? 'bg-rose-500 hover:bg-rose-600 text-white border-0' : ''}`}
          onClick={() => setUnassignedTradesOnly(!unassignedTradesOnly)}
        >
          <Wrench className="w-3.5 h-3.5" />
          Unassigned Trades
        </Button>
      </div>

      {/* Row 3 — match count, active chips, clear */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-teal-200/60">
        <span className="text-xs font-semibold text-foreground">
          {matchCount} matching job{matchCount !== 1 ? 's' : ''}
        </span>
        {anyActive && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeChips.map((chip, i) => (
              <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-teal-200 text-[11px] text-teal-800 font-medium">
                {chip.label}
                <button onClick={chip.onClear} className="hover:text-teal-600" title="Remove filter">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground" onClick={onClear}>
              <RotateCcw className="w-3 h-3" />
              Clear Filters
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}