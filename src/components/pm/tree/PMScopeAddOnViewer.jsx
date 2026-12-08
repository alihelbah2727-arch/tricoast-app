import React, { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import JobScopeAttachmentsContent from '@/components/scheduling/JobScopeAttachmentsContent';
import PMAfsChangesPanel from './PMAfsChangesPanel';
import PMAfsQuoteList from './PMAfsQuoteList';
import { isAfsQuote } from '@/lib/jobAfsRollup';

const COMBINED = 'combined';

/**
 * Read-only Scope & Documents viewer for a PM job. The main job's scope is shown
 * together with the scope changes its AFS change orders brought in (labeled with
 * the change order each came from); the picker still allows looking through one
 * job at a time. The content itself is view only.
 */
export default function PMScopeAddOnViewer({ quote, childQuotes = [] }) {
  const others = (childQuotes || []).filter(c => c?.id && c.id !== quote?.id);
  const afsQuotes = others.filter(isAfsQuote);

  const [selectedId, setSelectedId] = useState(others.length > 0 ? COMBINED : quote?.id);
  useEffect(() => { setSelectedId(others.length > 0 ? COMBINED : quote?.id); }, [quote?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (others.length === 0) {
    return <JobScopeAttachmentsContent quote={quote} generalLabour />;
  }

  const isCombined = selectedId === COMBINED;
  const selected = others.find(q => q.id === selectedId) || quote;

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
            <SelectItem value={COMBINED} className="text-xs">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono">{quote?.quote_number || '—'}</span>
                <span className="text-muted-foreground">Main job + AFS changes</span>
              </span>
            </SelectItem>
            {[quote, ...others].filter(q => q?.id).map(q => (
              <SelectItem key={q.id} value={q.id} className="text-xs">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono">{q.quote_number || '—'}</span>
                  <AddOnTypeBadge quote={q} />
                  <span className="text-muted-foreground truncate">
                    {q.id === quote?.id ? 'Main job' : (q.renovation_type || 'Add-on')}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {afsQuotes.length > 0 && (
          <div className="mb-3">
            <PMAfsQuoteList afsQuotes={afsQuotes} />
          </div>
        )}
        {isCombined && afsQuotes.length > 0 && (
          <div className="mb-3">
            <PMAfsChangesPanel afsQuotes={afsQuotes} sections={['scope', 'materials']} title="AFS Changes" />
          </div>
        )}
        <JobScopeAttachmentsContent key={isCombined ? quote?.id : selected.id} quote={isCombined ? quote : selected} generalLabour />
      </div>
    </>
  );
}