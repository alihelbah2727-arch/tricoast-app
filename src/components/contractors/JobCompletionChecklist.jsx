import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, ClipboardList, AlertTriangle, CheckCircle2, Send, Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import CompletionFormUpload from '@/components/contractors/CompletionFormUpload';

const DEFAULT_STEPS = [
  { key: 'demo_complete', label: 'Demolition complete' },
  { key: 'rough_in_done', label: 'Rough-in done' },
  { key: 'inspection_passed', label: 'Inspection passed' },
  { key: 'fixtures_installed', label: 'Fixtures installed' },
  { key: 'tile_complete', label: 'Tile / flooring complete' },
  { key: 'finishing_done', label: 'Finishing & paint done' },
  { key: 'cleanup_done', label: 'Site cleanup done' },
];

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'General'];

const TRADE_COLORS = {
  Labour: 'bg-amber-100 text-amber-700 border-amber-300',
  Plumbing: 'bg-blue-100 text-blue-700 border-blue-300',
  Electrical: 'bg-yellow-100 text-yellow-700 border-yellow-300',
  HVAC: 'bg-emerald-100 text-emerald-700 border-emerald-300',
  General: 'bg-slate-100 text-slate-700 border-slate-300',
};

function WalkthroughDeficiencySection({ quoteId, quoteNumber, customerName, contractorEmail, contractorName, quote }) {
  const queryClient = useQueryClient();
  const [hasDeficiency, setHasDeficiency] = useState(null); // null | true | false
  const [deficiencies, setDeficiencies] = useState([{ trade: 'General', notes: '' }]);
  const [notifyEmails, setNotifyEmails] = useState('');
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Pre-fill recipient emails from quote
  const suggestedEmails = [
    quote?.project_manager_email,
    quote?.sales_rep_email,
  ].filter(Boolean).join(', ');

  const addDeficiency = () => setDeficiencies(d => [...d, { trade: 'General', notes: '' }]);
  const removeDeficiency = (i) => setDeficiencies(d => d.filter((_, idx) => idx !== i));
  const updateDeficiency = (i, field, val) => setDeficiencies(d => d.map((item, idx) => idx === i ? { ...item, [field]: val } : item));

  const handleSubmit = async () => {
    const valid = deficiencies.every(d => d.notes.trim());
    if (!valid) { toast.error('Please add notes for all deficiencies'); return; }
    setSending(true);
    const recipients = notifyEmails.split(',').map(e => e.trim()).filter(Boolean);
    for (const def of deficiencies) {
      await base44.entities.JobIssue.create({
        quote_id: quoteId,
        quote_number: quoteNumber,
        customer_name: customerName,
        reported_by_name: contractorName,
        reported_by_email: contractorEmail,
        trade: def.trade,
        category: 'Deficiency - Final Walkthrough',
        description: def.notes.trim(),
        is_walkthrough_deficiency: true,
        notified_emails: recipients,
        status: 'Open',
        priority: 'High',
      });
    }
    // Send notifications
    if (recipients.length > 0) {
      const defList = deficiencies.map(d => `• [${d.trade}] ${d.notes}`).join('\n');
      for (const email of recipients) {
        await base44.integrations.Core.SendEmail({
          to: email,
          subject: `Deficiency Report — ${customerName || quoteNumber}`,
          body: `A final walkthrough deficiency report has been submitted for Job #${quoteNumber || ''}.\n\nCustomer: ${customerName || ''}\nReported by: ${contractorName || contractorEmail}\n\nDeficiencies:\n${defList}\n\nPlease review and take action.`,
        }).catch(() => {});
      }
    }
    queryClient.invalidateQueries({ queryKey: ['job-issues-walkthrough', quoteId] });
    setSubmitted(true);
    setSending(false);
    toast.success('Deficiency report submitted' + (recipients.length ? ' and notifications sent' : ''));
  };

  if (submitted) {
    return (
      <div className="mt-4 px-4 py-3 bg-orange-50 border border-orange-200 rounded-lg flex items-center gap-2 text-sm text-orange-800 font-medium">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        Deficiency report submitted — team has been notified.
      </div>
    );
  }

  return (
    <div className="mt-4 border border-orange-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="bg-orange-50 px-4 py-3 border-b border-orange-200">
        <p className="text-sm font-semibold text-orange-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> Final Walkthrough — Deficiency Check
        </p>
      </div>

      <div className="p-4 space-y-4 bg-white">
        {/* Yes / No */}
        <div>
          <p className="text-sm text-foreground font-medium mb-2">Does a deficiency exist?</p>
          <div className="flex gap-2">
            <button
              onClick={() => setHasDeficiency(false)}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                hasDeficiency === false
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'bg-white text-muted-foreground border-border hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300'
              }`}
            >
              No — All Good
            </button>
            <button
              onClick={() => setHasDeficiency(true)}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                hasDeficiency === true
                  ? 'bg-red-500 text-white border-red-500'
                  : 'bg-white text-muted-foreground border-border hover:bg-red-50 hover:text-red-600 hover:border-red-300'
              }`}
            >
              Yes — Report Deficiency
            </button>
          </div>
        </div>

        {/* No deficiency — confirmed */}
        {hasDeficiency === false && (
          <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> No deficiencies — final walkthrough passed!
          </div>
        )}

        {/* Yes — deficiency form */}
        {hasDeficiency === true && (
          <div className="space-y-3">
            {deficiencies.map((def, i) => (
              <div key={i} className="border border-orange-200 rounded-lg p-3 space-y-2 bg-orange-50/30 relative">
                {deficiencies.length > 1 && (
                  <button onClick={() => removeDeficiency(i)} className="absolute top-2 right-2 text-muted-foreground hover:text-red-500">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                {/* Trade label */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Trade</label>
                  <div className="flex flex-wrap gap-1.5">
                    {TRADES.map(trade => (
                      <button
                        key={trade}
                        onClick={() => updateDeficiency(i, 'trade', trade)}
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors ${
                          def.trade === trade
                            ? TRADE_COLORS[trade]
                            : 'bg-white text-muted-foreground border-border hover:bg-muted/50'
                        }`}
                      >
                        {trade}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Notes */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Notes</label>
                  <textarea
                    className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none bg-white"
                    rows={2}
                    placeholder={`Describe the ${def.trade} deficiency...`}
                    value={def.notes}
                    onChange={e => updateDeficiency(i, 'notes', e.target.value)}
                  />
                </div>
              </div>
            ))}

            <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={addDeficiency}>
              <Plus className="w-3 h-3" /> Add Another Deficiency
            </Button>

            {/* Recipients */}
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Notify (comma-separated emails)</label>
              <input
                type="text"
                className="w-full border rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                placeholder={suggestedEmails || 'e.g. pm@company.com, sales@company.com'}
                value={notifyEmails}
                onChange={e => setNotifyEmails(e.target.value)}
                onFocus={e => { if (!notifyEmails && suggestedEmails) setNotifyEmails(suggestedEmails); }}
              />
              {suggestedEmails && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Suggested: {suggestedEmails}
                  {!notifyEmails && (
                    <button className="ml-1 text-primary hover:underline" onClick={() => setNotifyEmails(suggestedEmails)}>use</button>
                  )}
                </p>
              )}
            </div>

            <Button
              className="w-full bg-orange-600 hover:bg-orange-700 text-white gap-2"
              size="sm"
              onClick={handleSubmit}
              disabled={sending || deficiencies.every(d => !d.notes.trim())}
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {sending ? 'Submitting...' : 'Submit Deficiency Report'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function JobCompletionChecklist({ quoteId, quoteNumber, contractorEmail, contractorName, quote, customerName }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(null);
  const queryClient = useQueryClient();

  const { data: checklists = [] } = useQuery({
    queryKey: ['job-checklist', quoteId],
    queryFn: () => base44.entities.JobChecklist.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const checklist = checklists[0];
  const items = checklist?.items?.length ? checklist.items : DEFAULT_STEPS.map(s => ({ ...s, completed: false }));
  const completedCount = items.filter(i => i.completed).length;
  const pct = Math.round((completedCount / items.length) * 100);
  const allDone = pct === 100;

  const toggleItem = async (key) => {
    setSaving(key);
    const updatedItems = items.map(i =>
      i.key === key
        ? { ...i, completed: !i.completed, completed_at: !i.completed ? new Date().toISOString() : null }
        : i
    );
    if (checklist) {
      await base44.entities.JobChecklist.update(checklist.id, { items: updatedItems });
    } else {
      await base44.entities.JobChecklist.create({
        quote_id: quoteId,
        quote_number: quoteNumber,
        contractor_email: contractorEmail,
        items: updatedItems,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['job-checklist', quoteId] });
    setSaving(null);
  };

  const progressColor = allDone ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-400' : 'bg-blue-400';

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-purple-600" />
          <span className="text-sm font-semibold text-purple-800">Job Checklist</span>
          <span className="text-xs text-muted-foreground">({completedCount}/{items.length})</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2">
            <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all ${progressColor}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs font-medium text-muted-foreground">{pct}%</span>
          </div>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="px-5 pb-5 bg-purple-50/40">
          {/* Progress bar */}
          <div className="mb-4">
            <div className="flex justify-between text-xs text-muted-foreground mb-1">
              <span>Progress</span><span>{pct}% complete</span>
            </div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${progressColor}`} style={{ width: `${pct}%` }} />
            </div>
          </div>

          {/* Checklist steps */}
          <div className="space-y-2">
            {items.map(item => (
              <div
                key={item.key}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${item.completed ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-border'}`}
                onClick={() => !saving && toggleItem(item.key)}
              >
                <Checkbox
                  checked={!!item.completed}
                  disabled={saving === item.key}
                  onCheckedChange={() => toggleItem(item.key)}
                />
                <span className={`text-sm flex-1 ${item.completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                  {item.label}
                </span>
                {item.completed && item.completed_at && (
                  <span className="text-xs text-emerald-600 shrink-0 text-right">
                    <span className="block">{new Date(item.completed_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                    <span className="block opacity-75">{new Date(item.completed_at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit', hour12: true })}</span>
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Final Walkthrough Deficiency — always visible once open */}
          <WalkthroughDeficiencySection
            quoteId={quoteId}
            quoteNumber={quoteNumber}
            customerName={customerName}
            contractorEmail={contractorEmail}
            contractorName={contractorName}
            quote={quote}
          />

          {/* Completion Form — uploaded at the end of the checklist */}
          <CompletionFormUpload
            quoteId={quoteId}
            quoteNumber={quoteNumber}
            contractorEmail={contractorEmail}
            contractorName={contractorName}
            checklist={checklist}
            onChanged={() => queryClient.invalidateQueries({ queryKey: ['job-checklist', quoteId] })}
          />
        </div>
      )}
    </div>
  );
}