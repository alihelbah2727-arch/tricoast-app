import React, { useState, useMemo, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { schedulingErrorMessage } from '@/lib/schedulingGates';
import VirtualMeetingForm from '@/components/calendar/VirtualMeetingForm';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const MODES = [
  { k: 'follow_up', l: 'Follow-up' },
  { k: 'job_start', l: 'Job Start' },
  { k: 'trade_start', l: 'Trade Start' },
  { k: 'meeting', l: 'Virtual Meeting' },
];

export default function QuickAddDialog({ open, onClose, date, leads = [], quotes = [], onSaved, initialMode = 'follow_up' }) {
  const [mode, setMode] = useState(initialMode);
  const [leadId, setLeadId] = useState('');
  const [notes, setNotes] = useState('');
  const [quoteId, setQuoteId] = useState('');
  const [trade, setTrade] = useState('Labour');
  const [saving, setSaving] = useState(false);
  const [dateStr, setDateStr] = useState(date);

  useEffect(() => { setDateStr(date); }, [date]);
  useEffect(() => { if (open) setMode(initialMode || 'follow_up'); }, [open, initialMode]);

  const eligibleQuotes = useMemo(
    () => quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'),
    [quotes],
  );
  const selectedQuote = useMemo(() => quotes.find(q => q.id === quoteId), [quotes, quoteId]);
  const existingTrades = selectedQuote?.trade_start_dates && typeof selectedQuote.trade_start_dates === 'object'
    ? selectedQuote.trade_start_dates : {};
  const tradeOptions = useMemo(
    () => [...new Set([...TRADES, ...Object.keys(existingTrades)])],
    [existingTrades],
  );

  const reset = () => { setLeadId(''); setNotes(''); setQuoteId(''); setTrade('Labour'); };
  const close = () => { reset(); onClose && onClose(); };

  const save = async () => {
    if (saving || !dateStr) return;
    setSaving(true);
    try {
      if (mode === 'follow_up') {
        if (!leadId) throw new Error('Select a lead');
        await base44.entities.LeadActivity.create({ type: 'follow_up', lead_id: leadId, follow_up_date: dateStr, notes });
      } else if (mode === 'job_start') {
        if (!quoteId) throw new Error('Select a job');
        await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { job_start_date: dateStr } });
      } else {
        if (!quoteId) throw new Error('Select a job');
        const prev = selectedQuote?.trade_start_dates || {};
        const entry = prev[trade];
        const type = typeof entry === 'object' ? (entry?.type || 'tentative') : 'tentative';
        await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { trade_start_dates: { ...prev, [trade]: { date: dateStr, type } } } });
      }
      onSaved && onSaved({ mode, dateStr });
      close();
    } catch (e) {
      console.error(e);
      window.alert(schedulingErrorMessage(e, 'Failed to save'));
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className={mode === 'meeting' ? 'max-w-lg' : 'max-w-md'}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" /> Quick add — {dateStr ? new Date(dateStr + 'T00:00:00').toLocaleDateString() : ''}
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 mb-3 p-1 bg-muted/40 rounded-md">
          {MODES.map(m => (
            <button key={m.k} type="button" onClick={() => setMode(m.k)}
              className={`flex-1 text-xs px-1.5 py-1.5 rounded font-medium whitespace-nowrap ${mode === m.k ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {m.l}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div>
            <Label className="text-xs">{mode === 'meeting' ? 'Meeting date' : 'Date'}</Label>
            <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>

          {mode === 'meeting' ? (
            <VirtualMeetingForm
              date={dateStr}
              onDateChange={setDateStr}
              onCreated={(meeting) => onSaved && onSaved({ mode, dateStr, meeting })}
            />
          ) : mode === 'follow_up' ? (
            <>
              <div>
                <Label className="text-xs">Lead</Label>
                <Select value={leadId} onValueChange={setLeadId}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Select lead" /></SelectTrigger>
                  <SelectContent>
                    {leads.length === 0 ? <SelectItem value="_none" disabled>No leads available</SelectItem> :
                      leads.map(l => <SelectItem key={l.id} value={l.id}>{l.customer_name || 'Lead'}{l.renovation_type ? ` · ${l.renovation_type}` : ''}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Notes</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1" placeholder="Follow-up notes…" />
              </div>
            </>
          ) : (
            <>
              <div>
                <Label className="text-xs">Job / Quote</Label>
                <Select value={quoteId} onValueChange={setQuoteId}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Select job" /></SelectTrigger>
                  <SelectContent>
                    {eligibleQuotes.length === 0 ? <SelectItem value="_none" disabled>No sold quotes</SelectItem> :
                      eligibleQuotes.map(q => <SelectItem key={q.id} value={q.id}>{q.customer_name || q.quote_number}{q.quote_number ? ` · ${q.quote_number}` : ''}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {mode === 'trade_start' && (
                <div>
                  <Label className="text-xs">Trade</Label>
                  <Select value={trade} onValueChange={setTrade}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {tradeOptions.map(t => <SelectItem key={t} value={t}>{t}{existingTrades[t] ? ' (update)' : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={saving}>{mode === 'meeting' ? 'Close' : 'Cancel'}</Button>
          {mode !== 'meeting' && (
            <Button onClick={save} disabled={saving || !dateStr}>{saving ? 'Saving…' : 'Save'}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}