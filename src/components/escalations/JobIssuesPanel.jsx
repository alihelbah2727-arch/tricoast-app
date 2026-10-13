import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Wrench, CheckCircle2, Clock, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const ISSUE_STATUS_ICON = {
  Open: <Circle className="w-3.5 h-3.5 text-red-500" />,
  'In Progress': <Clock className="w-3.5 h-3.5 text-amber-500" />,
  Resolved: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />,
};

const ISSUE_PRIORITY_STYLES = {
  Low: 'bg-slate-100 text-slate-700',
  Medium: 'bg-amber-100 text-amber-700',
  High: 'bg-red-100 text-red-700',
};

export default function JobIssuesPanel() {
  const [statusFilter, setStatusFilter] = useState('Open');
  const [resolvingId, setResolvingId] = useState(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const queryClient = useQueryClient();

  const { data: issues = [], isLoading } = useQuery({
    queryKey: ['job-issues-all'],
    queryFn: () => base44.entities.JobIssue.list('-created_date', 200),
  });

  const filtered = issues.filter(i => statusFilter === 'All' || i.status === statusFilter);

  const updateStatus = async (issue, status) => {
    await base44.entities.JobIssue.update(issue.id, {
      status,
      ...(status === 'Resolved' ? { resolved_at: new Date().toISOString(), resolution_notes: resolutionNote } : {}),
    });
    queryClient.invalidateQueries({ queryKey: ['job-issues-all'] });
    setResolvingId(null);
    setResolutionNote('');
  };

  const openCount = issues.filter(i => i.status === 'Open').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        {['All', 'Open', 'In Progress', 'Resolved'].map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${statusFilter === s ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
            {s} {s === 'Open' && openCount > 0 && <span className="ml-1 bg-red-500 text-white text-xs rounded-full px-1.5">{openCount}</span>}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <Wrench className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-muted-foreground">No {statusFilter.toLowerCase()} issues from contractors</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(issue => (
            <Card key={issue.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    {ISSUE_STATUS_ICON[issue.status]}
                    <span className="text-xs font-semibold text-foreground">{issue.category}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${ISSUE_PRIORITY_STYLES[issue.priority]}`}>{issue.priority}</span>
                    {issue.quote_number && <span className="text-xs font-mono text-primary">{issue.quote_number}</span>}
                    {issue.customer_name && <span className="text-xs text-muted-foreground">· {issue.customer_name}</span>}
                  </div>
                  <p className="text-sm text-foreground leading-snug">{issue.description}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Reported by <strong>{issue.reported_by_name || 'contractor'}</strong> · {new Date(issue.created_date).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </p>
                  {issue.resolution_notes && (
                    <p className="text-xs text-emerald-700 mt-1 italic">Resolution: {issue.resolution_notes}</p>
                  )}

                  {resolvingId === issue.id && (
                    <div className="mt-3 space-y-2">
                      <textarea
                        className="w-full border rounded-md px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                        rows={2}
                        placeholder="Add resolution notes (optional)..."
                        value={resolutionNote}
                        onChange={e => setResolutionNote(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => updateStatus(issue, 'Resolved')}>Mark Resolved</Button>
                        <Button size="sm" variant="outline" onClick={() => setResolvingId(null)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                </div>
                {issue.status !== 'Resolved' && resolvingId !== issue.id && (
                  <div className="flex flex-col gap-2 shrink-0">
                    {issue.status === 'Open' && (
                      <Button size="sm" variant="outline" className="text-xs" onClick={() => updateStatus(issue, 'In Progress')}>
                        Mark In Progress
                      </Button>
                    )}
                    <Button size="sm" className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => { setResolvingId(issue.id); setResolutionNote(''); }}>
                      Resolve
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}