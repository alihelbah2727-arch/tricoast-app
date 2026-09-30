import React from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';

const QUICK_VIEWS = [
  { id: 'my_tasks', label: 'My Tasks' },
  { id: 'urgent', label: 'Urgent This Week' },
  { id: 'two_weeks', label: 'Starting Within 2 Weeks' },
  { id: 'waiting_approval', label: 'Waiting for Approval' },
  { id: 'vendor_missing', label: 'Vendor Confirmation Missing' },
  { id: 'delivery_risk', label: 'Delivery at Risk' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'complete', label: 'Purchasing Complete' },
];

export default function PurchasingTreeFilters({
  filters, setFilters, search, setSearch,
  consultants, projectManagers, contractors, vendors, territories,
  activeQuickView, setActiveQuickView,
}) {
  const set = (k, v) => setFilters(f => ({ ...f, [k]: v }));
  const selectCls = 'h-8 text-xs rounded-md border border-input bg-transparent px-2 py-1 text-sm shadow-sm focus:ring-1 focus:ring-ring max-w-[150px]';

  return (
    <div className="space-y-2.5">
      {/* Search + quick views */}
      <div className="flex flex-col gap-2.5">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search job #, customer, address, PO #, vendor…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10 h-9 text-sm"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {QUICK_VIEWS.map(qv => (
            <button
              key={qv.id}
              onClick={() => setActiveQuickView(activeQuickView === qv.id ? null : qv.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeQuickView === qv.id
                  ? 'bg-secondary text-secondary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {qv.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter dropdowns */}
      <div className="flex flex-wrap gap-2">
        <select className={selectCls} value={filters.stage} onChange={e => set('stage', e.target.value)}>
          <option value="">All Stages</option>
          {['Tentative','Confirmed','In Progress','Purchasing Complete','New'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className={selectCls} value={filters.startWeek} onChange={e => set('startWeek', e.target.value)}>
          <option value="">All Start Weeks</option>
          <option value="next_6_weeks">Within Next 6 Weeks</option>
          <option value="this_week">This Week</option>
          {['week_1','week_2','week_3','week_4','week_5','week_6'].map(w => <option key={w} value={w}>In {w.split('_')[1]} Week(s)</option>)}
          <option value="more_6">More Than 6 Weeks</option>
          <option value="none">No Start Date</option>
        </select>
        <select className={selectCls} value={filters.territory} onChange={e => set('territory', e.target.value)}>
          <option value="">All Territories</option>
          <option value="unassigned">Unassigned Territory</option>
          {territories.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className={selectCls} value={filters.consultant} onChange={e => set('consultant', e.target.value)}>
          <option value="">All Consultants</option>
          {consultants.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className={selectCls} value={filters.projectManager} onChange={e => set('projectManager', e.target.value)}>
          <option value="">All PMs</option>
          {projectManagers.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className={selectCls} value={filters.contractor} onChange={e => set('contractor', e.target.value)}>
          <option value="">All Contractors</option>
          {contractors.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className={selectCls} value={filters.vendor} onChange={e => set('vendor', e.target.value)}>
          <option value="">All Vendors</option>
          {vendors.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <select className={selectCls} value={filters.readiness} onChange={e => set('readiness', e.target.value)}>
          <option value="">Any Readiness</option>
          <option value="ready">Ready for Start</option>
          <option value="not_ready">Not Ready</option>
          <option value="high">75%+</option>
          <option value="mid">40–74%</option>
          <option value="low">Below 40%</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground px-2">
          <input type="checkbox" checked={filters.exceptionsOnly} onChange={e => set('exceptionsOnly', e.target.checked)} className="accent-primary" />
          Exceptions only
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground px-2">
          <input type="checkbox" checked={filters.needsApproval} onChange={e => set('needsApproval', e.target.checked)} className="accent-primary" />
          Needs approval
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground px-2">
          <input type="checkbox" checked={filters.overdueTasks} onChange={e => set('overdueTasks', e.target.checked)} className="accent-primary" />
          Overdue tasks
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground px-2">
          <input type="checkbox" checked={filters.p1Verified} onChange={e => set('p1Verified', e.target.checked)} className="accent-primary" />
          P1 Verified only
        </label>
        {(Object.values(filters).some(Boolean) || search || activeQuickView) && (
          <button
            onClick={() => { setFilters({}); setSearch(''); setActiveQuickView(null); }}
            className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium px-2 py-1 rounded-md hover:bg-primary/5 border border-primary/20"
          >
            <X className="w-3 h-3" /> Clear all filters
          </button>
        )}
      </div>
    </div>
  );
}