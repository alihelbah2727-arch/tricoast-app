import React from 'react';
import { ChevronRight, MapPin, CalendarDays, Inbox } from 'lucide-react';
import SubcontractorTreeRow from '@/components/subcontractor/SubcontractorTreeRow';

/**
 * Territory → Start Week → Job tree for the Subcontractor Hub, mirroring the
 * Scheduling Hub's tree. Selecting a row opens that job in the workspace.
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
        const jobCount = t.weeks.reduce((n, w) => n + w.jobs.length, 0);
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
              <div className="ml-4 border-l border-border/70 pl-1">
                {t.weeks.map(w => {
                  const wKey = `${tKey}|w:${w.value}`;
                  const wOpen = isOpen(wKey);
                  return (
                    <div key={wKey}>
                      <button
                        type="button"
                        onClick={() => toggleNode(wKey)}
                        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left hover:bg-muted/50 transition-colors"
                      >
                        <ChevronRight className={`w-3 h-3 shrink-0 text-muted-foreground transition-transform ${wOpen ? 'rotate-90' : ''}`} />
                        <CalendarDays className="w-3 h-3 shrink-0 text-muted-foreground" />
                        <span className="text-[11px] font-semibold text-muted-foreground">{w.label}</span>
                        <span className="ml-auto text-[10px] text-muted-foreground/70 shrink-0">{w.jobs.length}</span>
                      </button>

                      {wOpen && (
                        <div className="ml-3 space-y-0.5 pb-1">
                          {w.jobs.map(job => (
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
            )}
          </div>
        );
      })}
    </div>
  );
}