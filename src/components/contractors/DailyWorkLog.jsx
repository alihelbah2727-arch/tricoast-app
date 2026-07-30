import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Clock, ChevronDown, ChevronUp, Plus, Trash2, Paperclip, Loader2, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Tile', 'Carpentry', 'General'];

export default function DailyWorkLog({ quoteId, quoteNumber, assignedTrades, contractorEmail, contractorName }) {
  const [open, setOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [form, setForm] = useState({
    work_date: new Date().toISOString().split('T')[0],
    title: '',
    trade: assignedTrades?.[0] || 'Labour',
    notes: '',
    attachment_url: '',
    attachment_name: '',
  });
  const queryClient = useQueryClient();

  const { data: logs = [] } = useQuery({
    queryKey: ['work-log', quoteId],
    queryFn: () => base44.entities.WorkLog.filter({ quote_id: quoteId }, '-work_date', 50),
    enabled: !!quoteId && open,
  });

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    setForm(f => ({ ...f, attachment_url: file_url, attachment_name: file.name }));
    setUploadingFile(false);
  };

  const handleSubmit = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    await base44.entities.WorkLog.create({
      quote_id: quoteId,
      quote_number: quoteNumber,
      contractor_email: contractorEmail,
      contractor_name: contractorName,
      work_date: form.work_date,
      title: form.title,
      trade: form.trade,
      notes: form.notes,
      attachment_url: form.attachment_url || undefined,
      attachment_name: form.attachment_name || undefined,
    });
    queryClient.invalidateQueries({ queryKey: ['work-log', quoteId] });
    setForm({ work_date: new Date().toISOString().split('T')[0], title: '', trade: assignedTrades?.[0] || 'Labour', notes: '', attachment_url: '', attachment_name: '' });
    setShowForm(false);
    setSaving(false);
  };

  const handleDelete = async (id) => {
    await base44.entities.WorkLog.delete(id);
    queryClient.invalidateQueries({ queryKey: ['work-log', quoteId] });
  };

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-600" />
          <span className="text-sm font-semibold text-indigo-800">Daily Work Log</span>
          {logs.length > 0 && (
            <span className="text-xs text-muted-foreground">({logs.length} entr{logs.length === 1 ? 'y' : 'ies'})</span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 bg-indigo-50/30">
          {/* Log entries */}
          {logs.length === 0 && !showForm ? (
            <p className="text-sm text-muted-foreground py-2">No activity logged yet for this job.</p>
          ) : (
            <div className="space-y-2 mb-3">
              {logs.map(log => (
                <div key={log.id} className="flex items-start justify-between gap-3 px-3 py-2.5 bg-white rounded-lg border border-border">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {log.title && <span className="text-sm font-semibold text-foreground">{log.title}</span>}
                      <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-medium">{log.trade}</span>
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(log.work_date), 'MMM d, yyyy')}
                      </span>
                    </div>
                    {log.notes && <p className="text-xs text-muted-foreground mt-0.5">{log.notes}</p>}
                    {log.attachment_url && (
                      <a
                        href={log.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline mt-1"
                      >
                        <Paperclip className="w-3 h-3" />
                        {log.attachment_name || 'Attachment'}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <button onClick={() => handleDelete(log.id)} className="text-muted-foreground hover:text-destructive transition-colors shrink-0 mt-0.5">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Add form */}
          {showForm ? (
            <div className="bg-white border border-indigo-200 rounded-lg p-4 space-y-3">
              <p className="text-sm font-semibold text-foreground">Log Today's Activity</p>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Title <span className="text-destructive">*</span></label>
                <input
                  type="text"
                  placeholder="e.g. Completed rough-in plumbing"
                  className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Date</label>
                  <input
                    type="date"
                    className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.work_date}
                    onChange={e => setForm(f => ({ ...f, work_date: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Trade</label>
                  <select
                    className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.trade}
                    onChange={e => setForm(f => ({ ...f, trade: e.target.value }))}
                  >
                    {TRADES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <textarea
                  className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                  rows={2}
                  placeholder="Describe work completed..."
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Attachment (optional)</label>
                {form.attachment_url ? (
                  <div className="flex items-center gap-2">
                    <Paperclip className="w-4 h-4 text-indigo-600" />
                    <span className="text-sm text-indigo-700 truncate flex-1">{form.attachment_name}</span>
                    <button
                      className="text-xs text-destructive hover:underline"
                      onClick={() => setForm(f => ({ ...f, attachment_url: '', attachment_name: '' }))}
                    >Remove</button>
                  </div>
                ) : (
                  <label className="cursor-pointer">
                    <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploadingFile} />
                    <div className="flex items-center gap-2 border border-dashed border-indigo-300 rounded-md px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-50 transition-colors">
                      {uploadingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                      {uploadingFile ? 'Uploading...' : 'Click to attach a file'}
                    </div>
                  </label>
                )}
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button size="sm" onClick={handleSubmit} disabled={saving || !form.title.trim() || uploadingFile}>
                  {saving ? 'Saving...' : 'Save Entry'}
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" className="gap-1.5 text-xs border-indigo-300 text-indigo-700 hover:bg-indigo-50" onClick={() => setShowForm(true)}>
              <Plus className="w-3.5 h-3.5" /> Log Today's Activity
            </Button>
          )}
        </div>
      )}
    </div>
  );
}