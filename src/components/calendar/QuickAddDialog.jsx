import React, { useState, useMemo, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

// Preset site-visit time windows (24h). Selecting one fills start/end.
const TIME_WINDOWS = [
  { key: 'morning',   label: 'Morning (9–12)',     start: '09:00', end: '12:00' },
  { key: 'afternoon', label: 'Afternoon (12–17)',  start: '12:00', end: '17:00' },
  { key: 'evening',   label: 'Evening (17–20)',     start: '17:00', end: '20:00' },
  { key: 'fullday',   label: 'Full Day (9–17)',      start: '09:00', end: '17:00' },
];

export default function QuickAddDialog({ open, onClose, date, leads = [], quotes = [], onSaved }) {
  const [mode, setMode] = useState('follow_up');
  const [leadId, setLeadId] = useState('');
  const [notes, setNotes] = useState('');
  const [quoteId, setQuoteId] = useState('');
  const [trade, setTrade] = useState('Labour');
  const [saving, setSaving] = useState(false);
  const [dateStr, setDateStr] = useState(date);
  const [windowKey, setWindowKey] = useState('');   // selected preset window
  const [timeStart, setTimeStart] = useState('');
  const [timeEnd, setTimeEnd] = useState('');

  useEffect(() => { setDateStr(date); }, [date]);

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

  const leadsWithoutVisit = useMemo(
    () => leads.filter(l => !l.site_visit_date),
    [leads],
  );

  const reset = () => {
    setLeadId(''); setNotes(''); setQuoteId(''); setTrade('Labour');
    setWindowKey(''); setTimeStart(''); setTimeEnd('');
  };
  const close = () => { reset(); onClose && onClose(); };

  const applyWindow = (key) => {
    const w = TIME_WINDOWS.find(w => w.key === key);
    setWindowKey(key);
    if (w) { setTimeStart(w.start); setTimeEnd(w.end); }
  };

  const save = async () => {
    if (saving || !dateStr) return;
    setSaving(true);
    try {
      if (mode === 'site_visit') {
        if (!leadId) throw new Error('Select a lead');
        const patch = { site_visit_date: dateStr };
        if (timeStart) patch.site_visit_time_start = timeStart;
        if (timeEnd) patch.site_visit_time_end = timeEnd;
        // Clear time window if no times provided
        if (!timeStart && !timeEnd) {
          patch.site_visit_time_start = '';
          patch.site_visit_time_end = '';
        }
        await base44.entities.Lead.update(leadId, patch);
      } else if (mode === 'follow_up') {
        if (!leadId) throw new Error('Select a lead');
        await base44.entities.LeadActivity.create({ type: 'follow_up', lead_id: leadId, follow_up_date: dateStr, notes });
      } else if (mode === 'job_start') {
        if (!quoteId) throw new Error('Select a job');
        await base44.entities.Quote.update(quoteId, { job_start_date: dateStr });
      } else {
        if (!quoteId) throw new Error('Select a job');
        const prev = selectedQuote?.trade_start_dates || {};
        const entry = prev[trade];
        const type = typeof entry === 'object' ? (entry?.type || 'tentative') : 'tentative';
        await base44.entities.Quote.update(quoteId, { trade_start_dates: { ...prev, [trade]: { date: dateStr, type } } });
      }
      onSaved && onSaved({ mode, dateStr });
      close();
    } catch (e) {
      console.error(e);
      window.alert(e.message || 'Failed to save');
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" /> Quick add — {dateStr ? new Date(dateStr + 'T00:00:00').toLocaleDateString() : ''}
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 mb-3 p-1 bg-muted/40 rounded-md flex-wrap">
          {[
            { k: 'site_visit', l: 'Site Visit' },
            { k: 'follow_up', l: 'Follow-up' },
            { k: 'job_start', l: 'Job Start' },
            { k: 'trade_start', l: 'Trade Start' },
          ].map(m => (
            <button key={m.k} type="button" onClick={() => setMode(m.k)}
              className={`flex-1 text-xs px-2 py-1.5 rounded font-medium ${mode === m.k ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {m.l}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div>
            <Label className="text-xs">Date</Label>
            <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>

          {mode === 'site_visit' ? (
            <>
              <div>
                <Label className="text-xs">Lead</Label>
                <Select value={leadId} onValueChange={setLeadId}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Select lead" /></SelectTrigger>
                  <SelectContent>
                    {leads.length === 0
                      ? <SelectItem value="_none" disabled>No leads available</SelectItem>
                      : (leadsWithoutVisit.length === 0
                          ? leads.map(l => <SelectItem key={l.id} value={l.id}>{l.customer_name || 'Lead'}{l.renovation_type ? ` · ${l.renovation_type}` : ''} (reschedule)</SelectItem>)
                          : leadsWithoutVisit.map(l => <SelectItem key={l.id} value={l.id}>{l.customer_name || 'Lead'}{l.renovation_type ? ` · ${l.renovation_type}` : ''}</SelectItem>)
                        )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Time window</Label>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  {TIME_WINDOWS.map(w => (
                    <button
                      key={w.key}
                      type="button"
                      onClick={() => applyWindow(w.key)}
                      className={`px-2 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        windowKey === w.key
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-muted-foreground hover:bg-muted/50'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Start (custom)</Label>
                  <Input
                    type="time"
                    value={timeStart}
                    onChange={(e) => { setWindowKey(''); setTimeStart(e.target.value); }}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">End (custom)</Label>
                  <Input
                    type="time"
                    value={timeEnd}
                    onChange={(e) => { setWindowKey(''); setTimeEnd(e.target.value); }}
                    className="mt-1"
                  />
                </div>
              </div>
              {(timeStart || timeEnd) && (
                <button
                  type="button"
                  onClick={() => { setWindowKey(''); setTimeStart(''); setTimeEnd(''); }}
                  className="text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Clear time window
                </button>
              )}
            </>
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
          <Button variant="outline" onClick={close} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !dateStr}>{saving ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}