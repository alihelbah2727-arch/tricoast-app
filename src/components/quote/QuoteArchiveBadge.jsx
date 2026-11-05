import React from 'react';
import { Archive, Trash2 } from 'lucide-react';
import { getQuoteArchiveInfo, formatArchiveDate } from '@/lib/quoteArchiveState';

const TONES = {
  deleted: 'bg-orange-50 text-orange-700 border-orange-200',
  trashed: 'bg-orange-50 text-orange-700 border-orange-200',
  auto: 'bg-amber-50 text-amber-700 border-amber-200',
  manual: 'bg-slate-100 text-slate-700 border-slate-300',
  p3: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

// Marks a quote that matched a search while sitting in the archive, auto-archive,
// trash or a completed (P3) job — with the date it was archived when known.
export default function QuoteArchiveBadge({ quote, report, className = '' }) {
  const info = getQuoteArchiveInfo(quote, report);
  if (!info) return null;

  const isTrash = info.key === 'deleted' || info.key === 'trashed';
  const Icon = isTrash ? Trash2 : Archive;
  const date = formatArchiveDate(info.date);

  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border whitespace-nowrap ${TONES[info.key] || TONES.manual} ${className}`}
      title={date ? `${info.label} ${date}` : info.label}
    >
      <Icon className="w-3 h-3" />
      {info.label}
      {date && <span className="font-normal opacity-80">· {date}</span>}
    </span>
  );
}