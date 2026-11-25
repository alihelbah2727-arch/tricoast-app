import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Hammer, ArrowUpRight, AlertTriangle, Table2 } from 'lucide-react';
import { format } from 'date-fns';
import ManualRoughApprovalButton from './ManualRoughApprovalButton';
import RoughMaterialsEditModal from '@/components/scheduling/RoughMaterialsEditModal';
import RoughMaterialReferenceTable from '@/components/roughmaterials/RoughMaterialReferenceTable';
import {
  ROUGH_DUE_WINDOWS, DEFAULT_ROUGH_WINDOW, roughMaterialsDueRows,
} from './pmRoughMaterials';

const TONE = {
  red: 'bg-red-100 text-red-700',
  amber: 'bg-amber-100 text-amber-700',
  green: 'bg-emerald-100 text-emerald-700',
};

const startDateLabel = (value) => {
  if (!value) return '—';
  const d = new Date(typeof value === 'string' && !value.includes('T') ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'MMM d, yyyy');
};

/**
 * Project Management tab: every job whose start date is inside the next
 * 14 / 21 / 28 days, with the state of its rough materials so the PM can see
 * what still needs generating or approval before the job begins.
 */
export default function PMRoughMaterialsPanel({ quotes = [], roughLists = [], myJobIds = new Set(), isAdmin = false }) {
  const queryClient = useQueryClient();
  const [windowDays, setWindowDays] = useState(DEFAULT_ROUGH_WINDOW);
  const [scope, setScope] = useState(isAdmin ? 'all' : 'mine');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeQuote, setActiveQuote] = useState(null);
  const [referenceOpen, setReferenceOpen] = useState(false);

  const scopedQuotes = useMemo(
    () => (scope === 'mine' ? quotes.filter(q => myJobIds.has(q.id)) : quotes),
    [quotes, myJobIds, scope]
  );

  const rows = useMemo(
    () => roughMaterialsDueRows(scopedQuotes, roughLists, windowDays),
    [scopedQuotes, roughLists, windowDays]
  );

  const counts = useMemo(() => ({
    all: rows.length,
    not_generated: rows.filter(r => r.rough.key === 'not_generated').length,
    awaiting: rows.filter(r => r.rough.key === 'awaiting').length,
    approved: rows.filter(r => r.rough.key === 'approved').length,
  }), [rows]);

  const visible = useMemo(
    () => (statusFilter === 'all' ? rows : rows.filter(r => r.rough.key === statusFilter)),
    [rows, statusFilter]
  );

  // Clicking a job opens its rough materials panel; the tab refreshes on close so
  // a generate/approve done inside the panel is reflected in the list.
  const closePanel = () => {
    setActiveQuote(null);
    queryClient.invalidateQueries({ queryKey: ['pm-dashboard-rough-lists'] });
  };

  const chips = [
    { id: 'all', label: 'All due', count: counts.all, cls: 'bg-slate-100 text-slate-700' },
    { id: 'not_generated', label: 'Not generated', count: counts.not_generated, cls: TONE.red },
    { id: 'awaiting', label: 'Awaiting approval', count: counts.awaiting, cls: TONE.amber },
    { id: 'approved', label: 'Approved', count: counts.approved, cls: TONE.green },
  ];

  return (
    <div className="border border-border rounded-lg bg-card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 justify-between px-3 py-2 border-b bg-muted/30">
        <div className="flex items-center gap-2">
          <Hammer className="w-4 h-4 text-amber-600" />
          <span className="text-sm font-semibold">Rough Materials Due</span>
          <span className="text-xs text-muted-foreground">Jobs starting within {windowDays} days</span>
        </div>
        <div className="flex items-center gap-1.5">
          {ROUGH_DUE_WINDOWS.map(d => (
            <button
              key={d}
              onClick={() => setWindowDays(d)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${windowDays === d ? 'bg-amber-600 text-white border-amber-600' : 'bg-card border-border text-muted-foreground hover:border-amber-400'}`}
            >
              {d} days
            </button>
          ))}
          <button
            onClick={() => setScope(s => (s === 'mine' ? 'all' : 'mine'))}
            className="ml-1 px-2.5 py-1 rounded-md text-xs font-medium border border-border bg-card text-muted-foreground hover:border-amber-400"
            title="Toggle between your jobs and every PM's jobs"
          >
            {scope === 'mine' ? 'My Jobs' : 'All Jobs'}
          </button>
          <button
            onClick={() => setReferenceOpen(true)}
            className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-border bg-card text-muted-foreground hover:border-amber-400"
            title="Import and edit the reference table the RM Agent builds lists from"
          >
            <Table2 className="w-3 h-3" /> Reference Table
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b">
        {chips.map(chip => (
          <button
            key={chip.id}
            onClick={() => setStatusFilter(chip.id)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all ${chip.cls} ${statusFilter === chip.id ? 'ring-2 ring-offset-1 ring-primary/40' : 'opacity-80 hover:opacity-100'}`}
          >
            {chip.label} ({chip.count})
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted-foreground">
          {rows.length === 0
            ? `No jobs starting within the next ${windowDays} days.`
            : 'No jobs match this status.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/20 text-xs text-muted-foreground">
              <tr>
                <th className="text-left font-semibold px-3 py-2">Job</th>
                <th className="text-left font-semibold px-3 py-2">Customer</th>
                <th className="text-left font-semibold px-3 py-2">Project Manager</th>
                <th className="text-left font-semibold px-3 py-2">Start</th>
                <th className="text-right font-semibold px-3 py-2">Items</th>
                <th className="text-left font-semibold px-3 py-2">Rough Materials</th>
                <th className="text-right font-semibold px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ quote, startDate, days, rough }) => {
                const urgent = rough.key !== 'approved' && days <= 7;
                return (
                  <tr
                    key={quote.id}
                    onClick={() => setActiveQuote(quote)}
                    className="border-t hover:bg-muted/20 cursor-pointer"
                  >
                    <td className="px-3 py-2">
                      <span className="font-mono text-xs font-bold text-primary">{quote.quote_number}</span>
                      <span className="block text-[11px] text-muted-foreground">{quote.renovation_type || '—'}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{quote.customer_name || '—'}</span>
                      <span className="block text-[11px] text-muted-foreground truncate max-w-[220px]">{quote.customer_address || ''}</span>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{quote.project_manager_name || 'Unassigned'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="text-xs">{startDateLabel(startDate)}</span>
                      <span className={`block text-[11px] font-medium ${urgent ? 'text-red-600' : 'text-muted-foreground'}`}>
                        {days === 0 ? 'Starts today' : `in ${days} day${days === 1 ? '' : 's'}`}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-xs">{rough.itemCount || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${TONE[rough.tone]}`}>
                        {urgent && <AlertTriangle className="w-3 h-3" />} {rough.label}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div
                        className="flex items-center justify-end gap-2 whitespace-nowrap"
                        onClick={e => e.stopPropagation()}
                      >
                        {rough.key !== 'approved' && <ManualRoughApprovalButton quote={quote} compact />}
                        <button
                          onClick={() => setActiveQuote(quote)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          {rough.latest ? 'View' : 'Generate'} <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeQuote && (
        <RoughMaterialsEditModal
          quote={activeQuote}
          open={!!activeQuote}
          onClose={closePanel}
        />
      )}

      <RoughMaterialReferenceTable open={referenceOpen} onClose={() => setReferenceOpen(false)} />
    </div>
  );
}