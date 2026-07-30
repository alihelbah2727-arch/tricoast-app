import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { AlertTriangle, ChevronDown, ChevronUp, Plus, CheckCircle2, Clock, Circle } from 'lucide-react';

const CATEGORIES = [
  'Blocked Access',
  'Missing Information',
  'Material Issue',
  'Safety Concern',
  'Scope Change Needed',
  'Customer Not Available',
  'Other',
];

const PRIORITIES = ['Low', 'Medium', 'High'];

const PRIORITY_STYLES = {
  Low: 'bg-slate-100 text-slate-700',
  Medium: 'bg-amber-100 text-amber-700',
  High: 'bg-red-100 text-red-700',
};

const STATUS_ICON = {
  Open: <Circle className="w-3.5 h-3.5 text-red-500" />,
  'In Progress': <Clock className="w-3.5 h-3.5 text-amber-500" />,
  Resolved: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />,
};

const STATUS_STYLES = {
  Open: 'bg-red-50 border-red-200',
  'In Progress': 'bg-amber-50 border-amber-200',
  Resolved: 'bg-emerald-50 border-emerald-200',
};

export default function JobIssueReporter({ quoteId, quoteNumber, customerName, contractorEmail, contractorName }) {
  const [open, setOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ category: 'Blocked Access', priority: 'Medium', description: '' });
  const queryClient = useQueryClient();

  const { data: issues = [] } = useQuery({
    queryKey: ['job-issues-general', quoteId],
    queryFn: async () => {
      const all = await base44.entities.JobIssue.filter({ quote_id: quoteId }, '-created_date', 50);
      return all.filter(i => !i.is_walkthrough_deficiency);
    },
    enabled: !!quoteId && open,
  });

  const openCount = issues.filter(i => i.status !== 'Resolved').length;

  const handleSubmit = async () => {
    if (!form.description.trim()) return;
    setSaving(true);
    await base44.entities.JobIssue.create({
      quote_id: quoteId,
      quote_number: quoteNumber,
      customer_name: customerName,
      reported_by_name: contractorName,
      reported_by_email: contractorEmail,
      category: form.category,
      priority: form.priority,
      description: form.description.trim(),
      status: 'Open',
    });
    queryClient.invalidateQueries({ queryKey: ['job-issues', quoteId] });
    setForm({ category: 'Blocked Access', priority: 'Medium', description: '' });
    setShowForm(false);
    setSaving(false);
  };

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-orange-600" />
          <span className="text-sm font-semibold text-orange-800">Job Issues</span>
          {openCount > 0 && (
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-red-500 text-white text-xs font-bold">
              {openCount}
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 bg-orange-50/30 space-y-2">
          {/* Existing issues */}
          {issues.length === 0 && !showForm && (
            <p className="text-sm text-muted-foreground py-1">No issues reported for this job.</p>
          )}
          {issues.map(issue => (
            <div key={issue.id} className={`rounded-lg border px-3 py-2.5 ${STATUS_STYLES[issue.status] || 'bg-white border-border'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    {STATUS_ICON[issue.status]}
                    <span className="text-xs font-semibold text-foreground">{issue.category}</span>
                    {issue.trade && (
                      <span className="text-xs px-1.5 py-0.5 rounded-full border font-semibold bg-slate-100 text-slate-700 border-slate-300">
                        {issue.trade}
                      </span>
                    )}
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${PRIORITY_STYLES[issue.priority]}`}>
                      {issue.priority}
                    </span>
                    <span className="text-xs text-muted-foreground">{issue.status}</span>
                  </div>
                  <p className="text-sm text-foreground leading-snug">{issue.description}</p>
                  {issue.resolution_notes && (
                    <p className="text-xs text-emerald-700 mt-1 italic">Resolution: {issue.resolution_notes}</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-1">
                    Reported by {issue.reported_by_name || 'contractor'} · {new Date(issue.created_date).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                  </p>
                </div>
              </div>
            </div>
          ))}

          {/* Report form */}
          {showForm ? (
            <div className="bg-white border border-orange-200 rounded-lg p-4 space-y-3">
              <p className="text-sm font-semibold text-foreground">Report an Issue</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                  <select
                    className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.category}
                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Priority</label>
                  <select
                    className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.priority}
                    onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}
                  >
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <textarea
                  className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                  rows={3}
                  placeholder="Describe the issue in detail..."
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button size="sm" className="bg-orange-600 hover:bg-orange-700 text-white" onClick={handleSubmit} disabled={saving || !form.description.trim()}>
                  {saving ? 'Submitting...' : 'Submit Issue'}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs border-orange-300 text-orange-700 hover:bg-orange-50"
              onClick={() => setShowForm(true)}
            >
              <Plus className="w-3.5 h-3.5" /> Report Issue
            </Button>
          )}
        </div>
      )}
    </div>
  );
}