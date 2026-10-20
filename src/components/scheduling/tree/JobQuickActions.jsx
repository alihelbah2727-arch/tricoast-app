import React, { useState, useRef, useEffect } from 'react';
import { CalendarPlus, Send, CheckCircle2, UserCog, X } from 'lucide-react';

// Row-level hover quick actions for the scheduling tree. Appears on hover/focus
// over a job row so common moves don't require opening the workspace.
// Props:
//  - job: the job object (has quote)
//  - pmOptions: [{value, label}]
//  - onSetStartDate(job, isoDate)  // '' to clear
//  - onSendScopes(job)
//  - onMarkScheduled(job)
//  - onAssignPM(job, email)
export default function JobQuickActions({ job, pmOptions, onSetStartDate, onSendScopes, onMarkScheduled, onAssignPM }) {
  const [open, setOpen] = useState(null); // 'date' | 'pm' | null
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(null); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const btn = (title, icon, onClick, accent) => (
    <button
      title={title}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`p-1 rounded-md border border-border bg-card shadow-sm hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors ${accent || 'text-muted-foreground'}`}
    >
      {icon}
    </button>
  );

  const q = job.quote;
  const today = new Date().toISOString().slice(0, 10);
  const [dateVal, setDateVal] = useState('');
  const [pmVal, setPmVal] = useState(q.project_manager_email || '');

  useEffect(() => { setPmVal(q.project_manager_email || ''); }, [q.project_manager_email]);

  return (
    <div
      ref={wrapRef}
      className="absolute right-1 top-1/2 -translate-y-1/2 z-20 flex items-center gap-1 px-1 py-0.5 rounded-md bg-card/95 backdrop-blur-sm border border-border shadow-sm"
      onClick={(e) => e.stopPropagation()}
    >
      {btn('Set start date', <CalendarPlus className="w-3.5 h-3.5" />, () => { setDateVal(q.job_start_date || today); setOpen(open === 'date' ? null : 'date'); })}
      {btn('Send scopes', <Send className="w-3.5 h-3.5" />, () => onSendScopes?.(job))}
      {btn('Mark scheduled', <CheckCircle2 className="w-3.5 h-3.5" />, () => onMarkScheduled?.(job), q.scheduling_ready ? 'text-emerald-600' : '')}
      {btn('Assign PM', <UserCog className="w-3.5 h-3.5" />, () => setOpen(open === 'pm' ? null : 'pm'))}

      {open === 'date' && (
        <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg p-2 flex items-center gap-2 z-30">
          <input
            type="date"
            value={dateVal}
            onChange={(e) => setDateVal(e.target.value)}
            className="h-8 text-xs rounded-md border border-input bg-transparent px-2"
          />
          <button
            onClick={(e) => { e.stopPropagation(); onSetStartDate?.(job, dateVal || ''); setOpen(null); }}
            className="h-8 px-2 text-xs rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
          >Save</button>
          {q.job_start_date && (
            <button
              onClick={(e) => { e.stopPropagation(); onSetStartDate?.(job, ''); setOpen(null); }}
              className="h-8 px-2 text-xs rounded-md border border-border hover:bg-muted"
            >Clear</button>
          )}
          <button onClick={(e) => { e.stopPropagation(); setOpen(null); }} className="p-1 text-muted-foreground hover:text-foreground"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {open === 'pm' && (
        <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg p-2 z-30 w-56">
          <select
            value={pmVal}
            onChange={(e) => { setPmVal(e.target.value); }}
            className="w-full h-8 text-xs rounded-md border border-input bg-transparent px-2 mb-2"
          >
            <option value="">— Unassigned —</option>
            {pmOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <div className="flex justify-end gap-1">
            <button
              onClick={(e) => { e.stopPropagation(); if (pmVal !== (q.project_manager_email || '')) onAssignPM?.(job, pmVal); setOpen(null); }}
              className="h-8 px-2 text-xs rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
            >Save</button>
            <button onClick={(e) => { e.stopPropagation(); setOpen(null); }} className="h-8 px-2 text-xs rounded-md border border-border hover:bg-muted">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}