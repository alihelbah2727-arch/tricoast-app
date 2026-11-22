import React from 'react';
import { cn } from '@/lib/utils';

export default function SubcontractorKpiCard({ label, value, sub, icon: Icon, color, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={active ? 'Click again to show all jobs' : 'Click to filter My Work'}
      className={cn(
        'group relative overflow-hidden rounded-2xl border bg-white p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-200/60',
        active
          ? 'border-slate-800 ring-2 ring-slate-800/15 shadow-lg'
          : 'border-slate-200/70 hover:border-slate-300'
      )}
    >
      <span
        className={cn(
          'block h-1 w-10 rounded-full mb-4 bg-gradient-to-r',
          active ? 'from-slate-800 to-slate-500' : 'from-orange-400 to-emerald-400'
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider truncate">{label}</p>
          <p className="text-2xl font-bold mt-2 leading-tight tracking-tight text-slate-800">{value}</p>
          {sub && <p className="text-xs text-slate-400 mt-2 truncate">{sub}</p>}
        </div>
        <div className={cn('p-2.5 rounded-xl shrink-0 ring-1 ring-inset ring-white/50', color)}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <span
        className={cn(
          'absolute bottom-3 right-4 text-[10px] font-bold uppercase tracking-wider transition-opacity',
          active ? 'text-slate-700 opacity-100' : 'text-slate-300 opacity-0 group-hover:opacity-100'
        )}
      >
        {active ? 'Filtering' : 'Filter'}
      </span>
    </button>
  );
}