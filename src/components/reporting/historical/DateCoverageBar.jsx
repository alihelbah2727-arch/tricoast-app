import React from 'react';
import { CalendarRange, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const fmt = (iso) => {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
};

// Compares the date span the imported workbooks cover with the range the report
// is filtered to, so an empty historical column is explained instead of puzzling.
export default function DateCoverageBar({ imports = [], from, to }) {
  const spans = imports.filter((i) => i.status === 'completed' && i.date_from && i.date_to);
  if (!spans.length) return null;

  const wbFrom = spans.reduce((min, i) => (i.date_from < min ? i.date_from : min), spans[0].date_from);
  const wbTo = spans.reduce((max, i) => (i.date_to > max ? i.date_to : max), spans[0].date_to);
  const overlaps = from && to ? from <= wbTo && to >= wbFrom : null;

  return (
    <div
      className={cn(
        'rounded-xl border px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2',
        overlaps === false ? 'border-amber-300 bg-amber-50' : 'bg-card',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        <div className="flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-muted-foreground" />
          <span className="text-muted-foreground">Workbook covers</span>
          <span className="font-semibold text-foreground">
            {fmt(wbFrom)} – {fmt(wbTo)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Report range</span>
          <span className="font-semibold text-foreground">
            {fmt(from)} – {fmt(to)}
          </span>
        </div>
      </div>
      {overlaps === true ? (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="w-4 h-4" /> Ranges overlap
        </span>
      ) : null}
      {overlaps === false ? (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
          <AlertTriangle className="w-4 h-4" />
          No overlap — no historical rows can match this range
        </span>
      ) : null}
    </div>
  );
}