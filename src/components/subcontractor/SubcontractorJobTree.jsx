import React from 'react';
import { ChevronRight, MapPin, Inbox } from 'lucide-react';
import SubcontractorTreeRow from '@/components/subcontractor/SubcontractorTreeRow';

/**
 * Territory → Job tree for the Subcontractor Hub, mirroring the Scheduling
 * Hub's tree. Selecting a row opens that job in the workspace.
 */
export default function SubcontractorJobTree({
  tree = [],
  expanded = new Set(),
  toggleNode,
  expandAll = false,
  selectedJobId,
  onSelectJob,
  onViewGantt,
  tasks = [],
  contractorName,
  afsChangeQuoteIds,
  archivedIds = new Set(),
  emptyMessage = 'No jobs to show.',
}) {
  if (tree.length === 0) {
    return (
      <div className="px-3 py-10 text-center">
        <Inbox className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
        <p className="text-sm font-medium text-muted-foreground">{emptyMessage}</p>
      </div>
    );
  }

  const isOpen = (key) => expandAll || expanded.has(key);

  return (
    <div className="space-y-0.5">
      {tree.map(t => {
        const tKey = `t:${t.territory}`;
        const tOpen = isOpen(tKey);
        const jobCount = t.jobs.length;
        return (
          <div key={tKey}>
            <button
              type="button"
              onClick={() => toggleNode(tKey)}
              className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-muted/60 transition-colors"
            >
              <ChevronRight className={`w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform ${tOpen ? 'rotate-90' : ''}`} />
              <MapPin className="w-3.5 h-3.5 shrink-0 text-orange-500" />
              <span className="text-xs font-bold uppercase tracking-wide text-foreground truncate">{t.territory}</span>
              <span className="ml-auto text-[11px] text-muted-foreground shrink-0">{jobCount} job{jobCount !== 1 ? 's' : ''}</span>
            </button>

            {tOpen && (
              <div className="ml-4 border-l border-border/70 pl-1 space-y-0.5 pb-1">
                {t.jobs.map(job => (
                  <SubcontractorTreeRow
                    key={job.id}
                    quote={job}
                    tasks={tasks}
                    contractorName={contractorName}
                    afsChangeQuoteIds={afsChangeQuoteIds}
                    archivedIds={archivedIds}
                    active={job.id === selectedJobId}
                    onSelect={onSelectJob}
                    onViewGantt={onViewGantt}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}