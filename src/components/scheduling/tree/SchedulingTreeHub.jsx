import React, { useState, useMemo, useEffect } from 'react';
import { Search, ChevronsUpDown, ChevronsDownUp } from 'lucide-react';
import { Input } from '@/components/ui/input';
import SchedulingJobTree from './SchedulingJobTree';
import SchedulingJobWorkspace from './SchedulingJobWorkspace';

const SEL_KEY = 'scheduling-tree-selected';

export default function SchedulingTreeHub({ jobs, quoteReports, completedSet }) {
  const [search, setSearch] = useState('');
  const [selectedJobId, setSelectedJobId] = useState(() => sessionStorage.getItem(SEL_KEY) || null);
  const [expandAllSignal, setExpandAllSignal] = useState(0);
  const [collapseAllSignal, setCollapseAllSignal] = useState(0);

  useEffect(() => { if (selectedJobId) sessionStorage.setItem(SEL_KEY, selectedJobId); }, [selectedJobId]);

  const reportMap = useMemo(() => {
    const m = {};
    (quoteReports || []).forEach(r => { if (r.quote_id) m[r.quote_id] = r; });
    return m;
  }, [quoteReports]);

  const filtered = useMemo(() => {
    if (!search) return jobs;
    const s = search.toLowerCase();
    return jobs.filter(q =>
      (q.customer_name || '').toLowerCase().includes(s) ||
      (q.quote_number || '').toLowerCase().includes(s) ||
      (q.renovation_type || '').toLowerCase().includes(s) ||
      (q.customer_address || '').toLowerCase().includes(s) ||
      (q.project_manager_name || '').toLowerCase().includes(s)
    );
  }, [jobs, search]);

  const selectedJob = useMemo(
    () => filtered.find(q => q.id === selectedJobId) || filtered[0] || null,
    [filtered, selectedJobId]
  );

  // Keep selectedJobId valid against the filtered set
  useEffect(() => {
    if (!selectedJob) { setSelectedJobId(null); return; }
    if (selectedJob.id !== selectedJobId) setSelectedJobId(selectedJob.id);
  }, [selectedJob, selectedJobId]);

  return (
    <div className="space-y-3">
      {/* Compact toolbar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search jobs..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
        </div>
        <button onClick={() => setExpandAllSignal(s => s + 1)} title="Expand all" className="h-9 px-2.5 rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
          <ChevronsUpDown className="w-4 h-4" />
        </button>
        <button onClick={() => setCollapseAllSignal(s => s + 1)} title="Collapse all" className="h-9 px-2.5 rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
          <ChevronsDownUp className="w-4 h-4" />
        </button>
        <span className="text-xs text-muted-foreground ml-1">{filtered.length} jobs</span>
      </div>

      {/* Two-pane split */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-3">
        {/* Tree (left) */}
        <div className="border border-border rounded-lg bg-card overflow-hidden flex flex-col" style={{ maxHeight: 'calc(100vh - 320px)' }}>
          <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30 shrink-0">
            <span className="text-sm font-semibold">Scheduling Tree</span>
          </div>
          <div className="overflow-y-auto p-1.5 flex-1">
            <SchedulingJobTree
              jobs={filtered}
              completedSet={completedSet}
              selectedJobId={selectedJob?.id || null}
              onSelectJob={(q) => setSelectedJobId(q.id)}
              search={search}
              expandAllSignal={expandAllSignal}
              collapseAllSignal={collapseAllSignal}
            />
          </div>
        </div>
        {/* Workspace (right) */}
        <div className="border border-border rounded-lg bg-card overflow-hidden" style={{ maxHeight: 'calc(100vh - 320px)' }}>
          <SchedulingJobWorkspace quote={selectedJob} report={selectedJob ? reportMap[selectedJob.id] : null} />
        </div>
      </div>
    </div>
  );
}