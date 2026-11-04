import React, { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import JobScopeAttachmentsContent from '@/components/scheduling/JobScopeAttachmentsContent';

/**
 * Read-only Scope & Documents viewer for a PM job. When the main job has
 * linked AFS / add-on quotes, a single-selection picker lets the project
 * manager look through one job at a time; the content itself is view only.
 */
export default function PMScopeAddOnViewer({ quote, childQuotes = [] }) {
  const options = [quote, ...(childQuotes || []).filter(c => c?.id && c.id !== quote?.id)]
    .filter(q => q?.id)
    .map((q, i) => ({ quote: q, isMain: i === 0 }));

  const [selectedId, setSelectedId] = useState(quote?.id);
  useEffect(() => { setSelectedId(quote?.id); }, [quote?.id]);

  if (options.length < 2) {
    return <JobScopeAttachmentsContent quote={quote} generalLabour showSummary />;
  }

  const selected = options.find(o => o.quote.id === selectedId)?.quote || quote;

  return (
    <>
      <div className="mb-2.5 shrink-0 rounded-lg border border-border bg-card px-2.5 py-2">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Scope &amp; documents for</p>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
            <Eye className="w-3 h-3" /> View only
          </span>
        </div>
        <Select value={selectedId} onValueChange={setSelectedId}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Select a job" />
          </SelectTrigger>
          <SelectContent>
            {options.map(({ quote: q, isMain }) => (
              <SelectItem key={q.id} value={q.id} className="text-xs">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono">{q.quote_number || '—'}</span>
                  <AddOnTypeBadge quote={q} />
                  <span className="text-muted-foreground truncate">
                    {isMain ? 'Main job' : (q.renovation_type || 'Add-on')}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <JobScopeAttachmentsContent key={selected.id} quote={selected} generalLabour showSummary />
      </div>
    </>
  );
}